// ============================================================
// song-game.js - "Guess the Song": daily TAEMIN song quiz
//
// HOW IT WORKS:
//   - One song per day, the same for everyone. The day changes at 00:00 UTC.
//   - The clip starts at a random moment of the song (the same moment for
//     everyone that day, see _sgClipStart). You hear 1 second; each wrong
//     guess or skip unlocks a longer clip (1, 2, 4, 7, 11, 16 s). Six tries.
//   - Points: 6 for the first try down to 1 for the sixth, 0 if you miss.
//   - Anyone can play (progress kept in localStorage). Signed-in players
//     also enter the global leaderboard.
//
// AUDIO: two engines, chosen per song:
//   1. "preview" (default when the song has an iTunes id in SONG_GAME_PREVIEWS):
//      the 30 s Apple preview is fetched (CORS allowed), decoded and played with
//      the Web Audio API. There is no <audio>/<video>/iframe, so the OS media
//      controls (Windows overlay, lock screen) never show the song title.
//   2. "yt" (fallback: no preview id, offline preview, no Web Audio): a hidden
//      YouTube IFrame player (art tracks, no intro video), with the media-session
//      masking further down.
//   Either way the YouTube video is only shown once the game is over.
//
// FIRESTORE (rules must allow these, see CLAUDE.md):
//   songGameScores/{day}_{uid}  - one result per player per day (create only)
//     { uid, day, songId, tries (0 = missed), points, guesses[], name, createdAt }
//   songGamePlayers/{uid}       - leaderboard totals, written with the score
//     { name, points, played, wins, streak, best, lastDay, updatedAt }
//
// Songs: js/song-game-data.js (SONG_GAME_SONGS)
// ============================================================

const SG_CLIPS      = [1, 2, 4, 7, 11, 16];          // seconds unlocked per try
const SG_MAX        = SG_CLIPS[SG_CLIPS.length - 1];
const SG_PREROLL    = 1;   // s played muted before the clip (hides the title, see _sgMediaStart)
// Full reset on 2026-12-06 (the game was announced that day): song #1 is that
// day, and the browser storage key changed so nobody keeps old progress.
const SG_START_DAY  = Math.floor(Date.UTC(2026, 11, 6) / 864e5); // song #1
const SG_STORE_KEY  = 'lsw-songgame-v2';
const SG_SITE_URL   = 'https://lightstickwaves.com/#game';

const _sgSongs = SONG_GAME_SONGS.map(([id, title, alt, album, daily]) => ({ id, title, alt, album, daily: !!daily }));
const _sgById  = Object.fromEntries(_sgSongs.map(s => [s.id, s]));

let _sgDay      = null;   // days since 1970-01-01 (UTC) of the game on screen
let _sgSong     = null;   // today's song
let _sgState    = null;   // { day, guesses: [id|null], done, won, saved }
let _sgSelected = null;   // song id picked in the search box
let _sgPlayer   = null;   // hidden YT.Player
let _sgReady    = false;
let _sgPlaying  = false;
let _sgLimit    = 0;      // seconds to play this time
let _sgStart    = null;   // where today's clip starts in the song (s), null until the duration is known
let _sgPreroll  = false;  // playing muted, before the clip start
let _sgRAF      = null;
let _sgTimer    = null;   // countdown interval
let _sgSaving   = false;
let _sgSilence  = null;   // near-silent <audio> that owns the media session (see _sgMediaStart)
let _sgHeardAt  = null;   // where the clip was when the winning guess was made (s)
let _sgAutoplay = null;   // after a win: start second for the result video, used once
let _sgPlayed   = false;  // the hidden player was started by a tap (Play)
let _sgLive     = false;  // after a win: the hidden player is shown as the result video
// Preview engine (Web Audio)
const SG_PREVIEWS = (typeof SONG_GAME_PREVIEWS !== 'undefined') ? SONG_GAME_PREVIEWS : {};
let _sgPrevMode   = false;  // today's audio is the Apple preview (no YouTube player)
let _sgPrevFailed = false;  // the preview could not be loaded today: use YouTube
let _sgPrevTok    = 0;      // bumped to cancel a load that is still running
let _sgCtx        = null;   // AudioContext
let _sgBuf        = null;   // decoded preview of today's song (~30 s)
let _sgSrc        = null;   // AudioBufferSourceNode while a clip plays
let _sgGain       = null;   // its fade in/out
let _sgT0         = 0;      // AudioContext time when the clip started
let _sgMaster     = null;   // volume (GainNode) of the preview engine
let _sgVol        = null;   // volume 0..1, kept in the browser (see _sgVolume)

// ── Day + song of the day ────────────────────────────────────
function _sgToday() { return Math.floor(Date.now() / 864e5); }

// Seeded PRNG (mulberry32) so everyone gets the same order
function _sgRand(seed) {
  return function() {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// Seeded shuffle (Fisher-Yates) so everyone gets the same order
function _sgShuffled(pool, seed) {
  const order = pool.slice();
  const rnd   = _sgRand(seed);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

// Until SG_ALL_FROM only the songs flagged `daily` in the data file could be the
// song of the day (49 of them, one shuffled cycle after another). From that day
// on every song can, so the days already played keep their song.
const SG_ALL_FROM = Math.floor(Date.UTC(2026, 11, 17) / 864e5);

function _sgSongForDayOld(day) {
  const pool  = _sgSongs.filter(s => s.daily);
  const n     = Math.max(0, day - SG_START_DAY);
  const cycle = Math.floor(n / pool.length);
  return _sgShuffled(pool, 0x7A3E1 + cycle)[n % pool.length];
}

let _sgPlayedBefore = null;   // ids of the songs of the days before SG_ALL_FROM

function _sgSongForDay(day) {
  if (day < SG_ALL_FROM) return _sgSongForDayOld(day);
  if (!_sgPlayedBefore) {
    _sgPlayedBefore = new Set();
    for (let d = SG_START_DAY; d < SG_ALL_FROM; d++) _sgPlayedBefore.add(_sgSongForDayOld(d).id);
  }
  // First cycle: every song that has not been the song of the day yet; the next
  // cycles: all songs, each cycle shuffled with its own seed
  let n = day - SG_ALL_FROM;
  let pool = _sgSongs.filter(s => !_sgPlayedBefore.has(s.id));
  let seed = 0x5B1D7;
  while (n >= pool.length) { n -= pool.length; pool = _sgSongs; seed++; }
  return _sgShuffled(pool, seed)[n];
}

// ── Local storage ────────────────────────────────────────────
// The key before the reset is no longer read: drop it
try { localStorage.removeItem('lsw-songgame'); } catch(e) {}

function _sgLoadStore() {
  try { return JSON.parse(localStorage.getItem(SG_STORE_KEY)) || {}; } catch(e) { return {}; }
}
function _sgSaveStore(store) {
  try { localStorage.setItem(SG_STORE_KEY, JSON.stringify(store)); } catch(e) {}
}
function _sgPersist() {
  const store = _sgLoadStore();
  store.game = _sgState;
  _sgSaveStore(store);
}

// Local stats (also for players without an account)
function _sgRecordStats() {
  const store = _sgLoadStore();
  const st = store.stats || { played: 0, wins: 0, streak: 0, best: 0, lastDay: null };
  if (st.lastDay === _sgDay) return;
  st.played++;
  if (_sgState.won) {
    st.wins++;
    st.streak = (st.lastDay === _sgDay - 1 && st.streak > 0) ? st.streak + 1 : 1;
    st.best   = Math.max(st.best, st.streak);
  } else {
    st.streak = 0;
  }
  st.lastDay  = _sgDay;
  store.stats = st;
  store.game  = _sgState;
  _sgSaveStore(store);
}

// ── Enter / leave ────────────────────────────────────────────
function _sgEnter() {
  const day = _sgToday();
  if (day !== _sgDay) {
    _sgDay  = day;
    _sgSong = _sgSongForDay(day);
    const saved = _sgLoadStore().game;
    _sgState = (saved && saved.day === day) ? saved : { day, guesses: [], done: false, won: false, saved: false };
    _sgSelected = null;
    _sgStart    = null;
    _sgPrevTok++;
    _sgPrevMode = false; _sgPrevFailed = false; _sgBuf = null;
    _sgDestroyPlayer();
  }
  _sgRender();
  _sgEnsureAudio();
  _sgLoadBoard();
  _sgSyncFromServer(typeof currentUser !== 'undefined' ? currentUser : null);
  clearInterval(_sgTimer);
  _sgTimer = setInterval(_sgTick, 1000);
}

function _sgLeave() {
  _sgStop();
  _sgMediaClear();
  _sgAutoplay = null;
  _sgLightAbort();
  if (_sgLive) _sgDestroyPlayer();   // stops the music; the next render shows a paused embed
  const vid = document.querySelector('#sgResultVideo iframe');
  if (vid) vid.remove();   // stops the music; the next render puts a paused one back
  clearInterval(_sgTimer);
  _sgTimer = null;
}

function _sgOnAuthReady(user) {
  _sgRenderBoardNote();
  _sgLoadBoard();   // opening #game directly loads it before Firebase is ready
  _sgSyncFromServer(user);
}

// Day rolled over while the page was open, or countdown refresh
function _sgTick() {
  if (_sgToday() !== _sgDay) { _sgEnter(); return; }
  const el = document.getElementById('sgCountdown');
  if (el) el.textContent = t('sg_next').replace('{time}', _sgTimeLeft());
}

function _sgTimeLeft() {
  const ms = (_sgDay + 1) * 864e5 - Date.now();
  const s  = Math.max(0, Math.floor(ms / 1000));
  const pad = n => String(n).padStart(2, '0');
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
}

// ── Volume (slider next to Play) ─────────────────────────────
function _sgVolume() {
  if (_sgVol === null) {
    const v = _sgLoadStore().vol;
    _sgVol = (typeof v === 'number' && v >= 0 && v <= 1) ? v : 1;
  }
  return _sgVol;
}

// Applies the volume to whichever engine is active. The slider is linear,
// the preview gain is squared (closer to how loudness is perceived).
function _sgApplyVolume() {
  const v = _sgVolume();
  if (_sgMaster && _sgCtx) {
    try { _sgMaster.gain.setTargetAtTime(v * v, _sgCtx.currentTime, 0.02); } catch(e) {}
  }
  try { if (_sgPlayer && _sgPlayer.setVolume) _sgPlayer.setVolume(Math.round(v * 100)); } catch(e) {}
}

function sgSetVolume(raw) {
  const v = Math.max(0, Math.min(100, Number(raw) || 0)) / 100;
  _sgVol = v;
  const store = _sgLoadStore();
  store.vol = v;
  _sgSaveStore(store);
  const volEl = document.getElementById('sgVolIcon');
  if (volEl) volEl.innerHTML = icon(v === 0 ? 'volume-x' : v < 0.5 ? 'volume-1' : 'volume-2');
  _sgApplyVolume();
}

// Apple track of a song: { id, cc } (cc = store, US unless the entry is [id, 'JP'])
function _sgPrevInfo(songId) {
  const p = SG_PREVIEWS[songId];
  if (!p) return null;
  return Array.isArray(p) ? { id: p[0], cc: p[1] } : { id: p, cc: 'US' };
}

// ── Audio engine ─────────────────────────────────────────────
function _sgEnsureAudio() {
  if (_sgState.done || _sgPrevMode) return;
  if (_sgPrevInfo(_sgSong.id) && !_sgPrevFailed) _sgLoadPreview();
  else _sgEnsurePlayer();
}

// ── Apple preview (Web Audio) ────────────────────────────────
// iTunes lookup (by track id, so always the right version) -> 30 s AAC ->
// decodeAudioData. Both Apple hosts allow cross-origin reads (CORS); the Deezer
// API does not, and a JSONP script would run third-party code in this page.
// Any failure (network, rate limit, no Web Audio) drops to the YouTube player.
async function _sgLoadPreview() {
  const tok = ++_sgPrevTok;
  const { id, cc } = _sgPrevInfo(_sgSong.id);
  _sgPrevMode = true;
  _sgReady    = false;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) throw new Error('no Web Audio');
    const lk = await fetch(`https://itunes.apple.com/lookup?id=${encodeURIComponent(id)}&entity=song&country=${encodeURIComponent(cc)}`);
    if (!lk.ok) throw new Error('lookup ' + lk.status);
    const hit = ((await lk.json()).results || []).find(r => r.trackId === id && r.previewUrl);
    if (!hit || !/^https:\/\/audio-ssl\.itunes\.apple\.com\//.test(hit.previewUrl)) throw new Error('no preview');
    const res = await fetch(hit.previewUrl);
    if (!res.ok) throw new Error('preview ' + res.status);
    const data = await res.arrayBuffer();
    if (!_sgCtx) _sgCtx = new AC();
    const buf = await _sgCtx.decodeAudioData(data);
    if (tok !== _sgPrevTok) return;
    _sgBuf   = buf;
    _sgReady = true;
    _sgRenderPlayer();
  } catch(e) {
    if (tok !== _sgPrevTok) return;
    _sgPrevMode = false; _sgPrevFailed = true; _sgBuf = null; _sgStart = null;
    _sgEnsurePlayer();
  }
}

// Play today's clip from the preview. Must run inside the Play tap
// (AudioContext.resume needs a user gesture on iPhone and Chrome).
function _sgPrevPlay() {
  if (!_sgBuf || !_sgCtx) return;
  _sgLimit = SG_CLIPS[Math.min(_sgState.guesses.length, SG_CLIPS.length - 1)];
  const at = _sgClipStart();
  if (at === null) return;
  _sgPlaying = true;
  _sgPlayed  = true;
  // iPhone: Web Audio is muted by the silent switch unless the page asks for playback
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch(e) {}
  _sgCtx.resume();
  const now = _sgCtx.currentTime;
  const g = _sgCtx.createGain();
  g.gain.setValueAtTime(0, now);
  g.gain.linearRampToValueAtTime(1, now + 0.01);
  g.gain.setValueAtTime(1, now + _sgLimit - 0.03);
  g.gain.linearRampToValueAtTime(0, now + _sgLimit);
  const src = _sgCtx.createBufferSource();
  src.buffer = _sgBuf;
  src.connect(g);
  if (!_sgMaster) { _sgMaster = _sgCtx.createGain(); _sgMaster.connect(_sgCtx.destination); }
  _sgMaster.gain.setValueAtTime(_sgVolume() * _sgVolume(), now);
  g.connect(_sgMaster);
  // The clip ends by itself even if the tab is in the background (no rAF there)
  src.onended = () => { if (_sgSrc === src) _sgStop(); };
  src.start(now, at, _sgLimit);
  _sgSrc  = src;
  _sgGain = g;
  _sgT0   = now;
  _sgRenderPlayer();
  _sgLoop();
}

function _sgPrevHalt() {
  const src = _sgSrc, g = _sgGain;
  _sgSrc = _sgGain = null;
  if (!src) return;
  src.onended = null;
  try {
    const now = _sgCtx.currentTime;
    g.gain.cancelScheduledValues(now);
    g.gain.setValueAtTime(g.gain.value, now);
    g.gain.linearRampToValueAtTime(0, now + 0.03);   // no click when stopped early
    src.stop(now + 0.04);
  } catch(e) { try { src.stop(); } catch(e2) {} }
  try { if (navigator.audioSession) navigator.audioSession.type = 'auto'; } catch(e) {}
}

// ── YouTube player (hidden while playing) ────────────────────
function _sgEnsurePlayer() {
  if (_sgPlayer || _sgState.done) return;
  if (!(window.YT && YT.Player)) {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { if (prev) prev(); if (SPA.current() === 'game') _sgEnsurePlayer(); };
    return;
  }
  const holder = document.getElementById('sgYT');
  if (!holder) return;
  _sgReady = false;
  _sgPlayer = new YT.Player('sgYT', {
    videoId: _sgSong.id,
    width: '100%', height: '100%',
    // controls: 1 because after a win this player is shown with its pause button
    playerVars: { controls: 1, disablekb: 1, playsinline: 1, rel: 0, fs: 0, iv_load_policy: 3 },
    events: {
      onReady: () => { _sgReady = true; _sgApplyVolume(); _sgRenderPlayer(); },
      onError: () => { _sgReady = false; _sgShowMsg(t('sg_yt_err'), 'err'); _sgRenderPlayer(); },
      onStateChange: e => {
        if (e.data === YT.PlayerState.PLAYING && _sgPlaying) {
          // Duration was unknown when Play was pressed: jump to today's start now
          if (_sgStart === null && _sgClipStart() !== null) _sgPlayer.seekTo(_sgPrerollAt(), true);
          _sgMediaReclaim();
          if (!_sgRAF) _sgLoop();
        }
        if (e.data === YT.PlayerState.ENDED) _sgStop();
      },
    },
  });
}

function _sgDestroyPlayer() {
  _sgStop();
  try { if (_sgPlayer && _sgPlayer.destroy) _sgPlayer.destroy(); } catch(e) {}
  _sgPlayer = null;
  _sgReady  = false;
  _sgPlayed = false;
  _sgLive   = false;
  // YT replaces #sgYT with its iframe; put a fresh holder back
  const wrap = document.getElementById('sgYTWrap');
  if (wrap) {
    wrap.innerHTML = '<div id="sgYT"></div>';
    wrap.classList.remove('sg-yt-live');
    wrap.setAttribute('aria-hidden', 'true');
  }
}

function sgTogglePlay() {
  if (_sgPlaying) { _sgStop(); return; }
  if (_sgPrevMode) { if (_sgReady && !_sgState.done) _sgPrevPlay(); return; }
  if (!_sgPlayer || !_sgReady || _sgState.done) return;
  _sgLimit   = SG_CLIPS[Math.min(_sgState.guesses.length, SG_CLIPS.length - 1)];
  _sgPlaying = true;
  _sgPreroll = true;
  _sgPlayed  = true;
  _sgMediaStart();
  _sgClipStart();
  // Start a moment early with YouTube muted; _sgLoop unmutes at the clip start
  _sgPlayer.mute();
  _sgPlayer.seekTo(_sgPrerollAt(), true);
  _sgPlayer.playVideo();
  _sgRenderPlayer();
}

// Today's clip start: a random moment of the song, the same for everyone
// (seeded by the day). Leaves room for the longest clip before the end.
function _sgClipStart() {
  if (_sgStart !== null) return _sgStart;
  const d = _sgPrevMode ? (_sgBuf ? _sgBuf.duration : 0)
          : (_sgPlayer && _sgPlayer.getDuration) ? _sgPlayer.getDuration() : 0;
  if (!d) return null;
  const lo = Math.min(5, d / 4);
  const hi = Math.max(lo, d - SG_MAX - 5);
  _sgStart = Math.floor(lo + _sgRand(_sgDay * 2654435761)() * (hi - lo));
  return _sgStart;
}

function _sgPrerollAt() { return Math.max(0, (_sgStart || 0) - SG_PREROLL); }

function _sgLoop() {
  const step = () => {
    if (_sgPrevMode) {
      if (!_sgPlaying || !_sgSrc) { _sgRAF = null; return; }
      const p = Math.max(0, _sgCtx.currentTime - _sgT0);
      _sgSetProgress(Math.min(p, _sgLimit));
      if (p >= _sgLimit) { _sgStop(); return; }
      _sgRAF = requestAnimationFrame(step);
      return;
    }
    if (!_sgPlaying || !_sgPlayer) { _sgRAF = null; return; }
    const cur = _sgPlayer.getCurrentTime ? _sgPlayer.getCurrentTime() : 0;
    // getCurrentTime() lags a little, so unmute just before the start
    if (_sgPreroll && cur >= (_sgStart || 0) - 0.08) {
      _sgPreroll = false;
      try { _sgPlayer.unMute(); } catch(e) {}
      _sgMediaUnmuted();
    }
    const pos = Math.max(0, cur - (_sgStart || 0));
    _sgSetProgress(pos);
    if (pos >= _sgLimit) { _sgStop(); return; }
    _sgRAF = requestAnimationFrame(step);
  };
  _sgRAF = requestAnimationFrame(step);
}

function _sgStop() {
  if (_sgRAF) cancelAnimationFrame(_sgRAF);
  _sgRAF = null;
  const was = _sgPlaying;
  _sgPlaying = false;
  _sgPreroll = false;
  _sgPrevHalt();
  if (was && _sgPlayer) {
    try { _sgPlayer.pauseVideo(); _sgPlayer.seekTo(_sgPrerollAt(), true); } catch(e) {}
  }
  if (was && !_sgPrevMode) _sgMediaPause();
  _sgSetProgress(0);
  _sgRenderPlayer();
}

function _sgSetProgress(sec) {
  const fill = document.getElementById('sgProgress');
  if (fill) fill.style.width = Math.min(100, (sec / SG_MAX) * 100) + '%';
  const el = document.getElementById('sgElapsed');
  if (el) el.textContent = '0:' + String(Math.floor(sec)).padStart(2, '0');
}

// ── Media session: hide the song title from the OS ───────────
// The YouTube iframe publishes its track title ("MOVE - TAEMIN - Topic")
// to the system media controls (Windows overlay, lock screen, phone
// notification), which would give the answer away. The page publishes its
// own neutral metadata and plays its own near-inaudible tone so the browser
// shows the page's session instead of the iframe's:
//   - Chromium routes to the playing frame closest to the top, and ignores
//     players shorter than 5 s (hence the 6 s loop).
//   - Firefox/Zen shows the frame that most recently became *audible*, so the
//     tone must not be pure silence and must (re)start after YouTube's audio
//     starts. YouTube's audio starts at an unknown moment after playVideo(),
//     which showed the title for ~0.2 s. So YouTube starts SG_PREROLL s
//     early and *muted* (muted = not audible); the tone plays meanwhile, and
//     right after the unmute the tone restarts (_sgMediaUnmuted) and keeps
//     restarting every second (_sgMediaReclaim).
//   - When the clip stops, the tone plays for a moment after YouTube pauses,
//     so the paused session left in the OS is the page's, not the song's
//     (tested in Firefox and Chromium with the Windows media controls).
function _sgQuietUrl() {
  const rate = 8000, n = rate * 6;                    // 6 s, 16-bit mono
  const buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const str = (o, x) => { for (let i = 0; i < x.length; i++) v.setUint8(o + i, x.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE');
  str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, n * 2, true);
  // 60 Hz sine at about -54 dBFS: counts as audible for the browser, not for people
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(65 * Math.sin(2 * Math.PI * 60 * i / rate)), true);
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
}

function _sgMediaStart() {
  // Start the tone inside the click (autoplay rules) and keep it playing: while
  // YouTube plays muted, the page must be the frame that plays (Chromium)
  try {
    if (!_sgSilence) { _sgSilence = new Audio(_sgQuietUrl()); _sgSilence.loop = true; }
    const p = _sgSilence.play();
    if (p && p.catch) p.catch(() => {});
  } catch(e) {}
  if (!('mediaSession' in navigator)) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title:  t('sg_title'),
      artist: 'LightStickWaves',
      artwork: [{ src: '/favicon.png', sizes: '192x192', type: 'image/png' }],
    });
    navigator.mediaSession.playbackState = 'playing';
    ['play', 'pause', 'stop'].forEach(a => {
      try { navigator.mediaSession.setActionHandler(a, () => { if (a === 'play' ? !_sgPlaying : _sgPlaying) sgTogglePlay(); }); } catch(e) {}
    });
    ['seekbackward', 'seekforward', 'seekto', 'previoustrack', 'nexttrack'].forEach(a => {
      try { navigator.mediaSession.setActionHandler(a, null); } catch(e) {}
    });
  } catch(e) {}
}

// Restart the tone so the page is again the most recent audible frame
function _sgToneRestart() {
  if (!_sgSilence) return;
  try {
    _sgSilence.pause();
    _sgSilence.currentTime = 0;
    const p = _sgSilence.play();
    if (p && p.catch) p.catch(() => {});
  } catch(e) {}
}

// YouTube started (still muted): restart the tone every second while the
// clip plays, in case YouTube became audible some other way.
function _sgMediaReclaim() {
  _sgMediaTimersClear();
  const again = () => {
    if (!_sgPlaying) return;
    _sgToneRestart();
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing';
  };
  _sgMediaReclaim._t = [];
  _sgMediaReclaim._iv = setInterval(again, 1000);
}

// YouTube was just unmuted at the clip start: take the session back at once
// (Firefox showed the title for ~30 ms with this, ~250 ms without the preroll)
function _sgMediaUnmuted() {
  const list = _sgMediaReclaim._t || (_sgMediaReclaim._t = []);
  [15, 30, 50, 80, 150, 300].forEach(ms => list.push(setTimeout(() => { if (_sgPlaying) _sgToneRestart(); }, ms)));
}

function _sgMediaTimersClear() {
  (_sgMediaReclaim._t || []).forEach(clearTimeout);
  clearInterval(_sgMediaReclaim._iv);
  clearTimeout(_sgMediaPause._t);
}

// Clip stopped: YouTube is already paused; play the tone a moment longer so
// the page's session is the one left in the OS media controls.
function _sgMediaPause() {
  _sgMediaTimersClear();
  if (_sgSilence) {
    _sgToneRestart();
    _sgMediaPause._t = setTimeout(() => { try { if (!_sgPlaying) _sgSilence.pause(); } catch(e) {} }, 600);
  }
  try { if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused'; } catch(e) {}
}

function _sgMediaClear() {
  _sgMediaTimersClear();
  try { if (_sgSilence) _sgSilence.pause(); } catch(e) {}
  if (!('mediaSession' in navigator)) return;
  try {
    navigator.mediaSession.metadata = null;
    navigator.mediaSession.playbackState = 'none';
    ['play', 'pause', 'stop'].forEach(a => { try { navigator.mediaSession.setActionHandler(a, null); } catch(e) {} });
  } catch(e) {}
}

// ── Guessing ─────────────────────────────────────────────────
function _sgNorm(s) {
  return (s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]+/gu, '');
}

function _sgMatches(q) {
  const n = _sgNorm(q);
  if (!n) return [];
  const starts = [], contains = [];
  for (const s of _sgSongs) {
    const a = _sgNorm(s.title), b = _sgNorm(s.alt);
    if (a.startsWith(n) || (b && b.startsWith(n))) starts.push(s);
    else if (a.includes(n) || (b && b.includes(n))) contains.push(s);
  }
  return starts.concat(contains).slice(0, 6);
}

function sgOnInput() {
  const input = document.getElementById('sgInput');
  _sgSelected = null;
  const exact = _sgSongs.find(s => _sgNorm(s.title) === _sgNorm(input.value));
  if (exact) _sgSelected = exact.id;
  _sgRenderSuggest(_sgMatches(input.value));
  _sgRenderActions();
}

function sgOnKey(e) {
  const list  = document.getElementById('sgSuggest');
  const items = list ? [...list.querySelectorAll('.sg-sug')] : [];
  let idx = items.findIndex(el => el.classList.contains('sg-sug-active'));
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    if (!items.length) return;
    e.preventDefault();
    idx = e.key === 'ArrowDown' ? (idx + 1) % items.length : (idx - 1 + items.length) % items.length;
    items.forEach((el, i) => el.classList.toggle('sg-sug-active', i === idx));
  } else if (e.key === 'Enter') {
    e.preventDefault();
    if (idx >= 0) sgPick(items[idx].dataset.id);
    else if (items.length === 1) sgPick(items[0].dataset.id);
    else if (_sgSelected) sgSubmit();
  } else if (e.key === 'Escape') {
    _sgRenderSuggest([]);
  }
}

function sgPick(id) {
  const s = _sgById[id];
  if (!s) return;
  _sgSelected = id;
  const input = document.getElementById('sgInput');
  if (input) input.value = s.title;
  _sgRenderSuggest([]);
  _sgRenderActions();
}

function sgSubmit() {
  if (!_sgSelected || _sgState.done) return;
  _sgAddGuess(_sgSelected);
}

function sgSkip() {
  if (_sgState.done) return;
  _sgAddGuess(null);
}

function _sgAddGuess(id) {
  _sgHeardAt = null;
  if (_sgPlaying && _sgPlayer && _sgPlayer.getCurrentTime) {
    try { _sgHeardAt = _sgPlayer.getCurrentTime(); } catch(e) {}
  }
  _sgStop();
  _sgState.guesses.push(id);
  if (id === _sgSong.id) {
    _sgState.done = true;
    _sgState.won  = true;
  } else if (_sgState.guesses.length >= SG_CLIPS.length) {
    _sgState.done = true;
  }
  _sgSelected = null;
  const input = document.getElementById('sgInput');
  if (input) input.value = '';
  _sgPersist();
  if (_sgState.done) _sgFinish();
  else {
    if (id !== null) _sgLightshow('miss');
    _sgRender();
  }
}

function _sgFinish() {
  _sgRecordStats();
  // Carry on from where the clip was, never before today's clip start
  // (a guess made during the muted pre-roll is still before the clip)
  const clip = _sgStart != null ? _sgStart : _sgClipStart();
  const at = Math.max(_sgHeardAt || 0, clip || 0);
  if (_sgState.won && _sgPlayer && _sgReady && _sgPlayed) {
    // Keep the hidden player and show it as the result video. iPhone only
    // lets a player that a tap already started play sound again; a new
    // embed with autoplay stays paused there.
    _sgLive = true;
    try { _sgPlayer.seekTo(at, true); _sgPlayer.unMute(); _sgPlayer.playVideo(); } catch(e) {}
  } else {
    // Never played (or a miss): a new embed, autoplaying after a win. With the
    // preview engine nobody heard the YouTube video, so there is no place to
    // carry on from: the embed stays paused.
    if (_sgState.won && !_sgPrevMode) _sgAutoplay = Math.max(0, Math.floor(at || 0));
    _sgDestroyPlayer();
  }
  _sgMediaClear();
  _sgRender();
  _sgLightshow(_sgState.won ? 'win' : 'lose');
  _sgSaveScore();
}

// ── Lightstick reactions (only when one is connected) ────────
//   'miss' (a wrong guess)    blinks red twice
//   'lose' (game over, lost)  blinks red twice
//   'win'                     colour wave for ~5 s
// Every effect ends with the light off (the Controller sets it again).
// Each effect starts a new run and cancels the one before it (_sgLightRun).
const SG_WAVE_MS   = 5000;   // length of the win wave
const SG_WAVE_LAPS = 2;      // times it goes round the colour wheel
const SG_BLINK_MS  = 250;    // red on / red off
let _sgLightRun  = 0;
let _sgLightBusy = false;

function _sgLightConnected() {
  return !!((typeof rxChar !== 'undefined' && rxChar) ||
            (typeof _extraDevices !== 'undefined' && _extraDevices.some(d => d.rxChar)));
}

function _sgSleep(ms) { return new Promise(r => setTimeout(r, ms)); }

// Light off (same packet the Studio uses for a gap between segments)
function _sgLightOff() {
  try { sendPacket(0x12, []); } catch(e) {}
}

// Leaving #game in the middle of an effect: stop it and turn the light off
function _sgLightAbort() {
  if (!_sgLightBusy) return;
  _sgLightRun++;
  _sgLightBusy = false;
  if (_sgLightConnected()) _sgLightOff();
}

async function _sgLightshow(kind) {
  try {
    if (!_sgLightConnected()) return;
    const run = ++_sgLightRun;
    const live = () => run === _sgLightRun;
    const send = async (cmd, p) => { if (live()) await sendPacket(cmd, p); };
    const colour = async id => { await send(0x15, [id, 0x01]); await send(0x13, [10]); };
    _sgLightBusy = true;

    if (kind === 'win') {
      // Round the colour wheel (no white), at full brightness
      const wheel = EFFECTS_BY_HUE.filter(e => e.id !== 0x00);
      const step  = SG_WAVE_MS / (wheel.length * SG_WAVE_LAPS);
      const t0 = Date.now();
      let last = -1;
      while (live() && Date.now() - t0 < SG_WAVE_MS) {
        const i = Math.floor((Date.now() - t0) / step) % wheel.length;
        if (i !== last) { last = i; await colour(wheel[i].id); }
        await _sgSleep(15);
      }
      if (live()) _sgLightOff();
    } else {
      for (let i = 0; i < 2; i++) {
        await colour(0x01);
        await _sgSleep(SG_BLINK_MS);
        await send(0x13, [0]);
        await _sgSleep(SG_BLINK_MS);
      }
      if (live()) _sgLightOff();
    }
    if (live()) _sgLightBusy = false;
  } catch(e) { _sgLightBusy = false; }
}

function _sgTries() { return _sgState.won ? _sgState.guesses.length : 0; }
function _sgPoints() { return _sgState.won ? 7 - _sgState.guesses.length : 0; }

// ── Firestore: save result + leaderboard ─────────────────────
function _sgPlayerName(user) {
  return (user.displayName || 'Fan').slice(0, 40);
}

async function _sgSaveScore() {
  const user = typeof currentUser !== 'undefined' ? currentUser : null;
  if (!user || !_sgState.done || _sgState.saved || _sgSaving) return;
  if (_sgState.day !== _sgToday() && _sgState.day !== _sgToday() - 1) return;
  _sgSaving = true;
  const db    = firebase.firestore();
  const day   = _sgState.day;
  const sRef  = db.collection('songGameScores').doc(day + '_' + user.uid);
  const pRef  = db.collection('songGamePlayers').doc(user.uid);
  const tries = _sgTries(), points = _sgPoints();
  try {
    await db.runTransaction(async tx => {
      const sSnap = await tx.get(sRef);
      if (sSnap.exists) return; // already saved (other tab / device)
      const pSnap = await tx.get(pRef);
      const p = pSnap.exists ? pSnap.data() : { points: 0, played: 0, wins: 0, streak: 0, best: 0, lastDay: null };
      const streak = tries > 0 ? ((p.lastDay === day - 1 && p.streak > 0) ? p.streak + 1 : 1) : 0;
      tx.set(sRef, {
        uid: user.uid, day, songId: _sgSong.id, tries, points,
        guesses: _sgState.guesses.map(g => g || ''),
        name: _sgPlayerName(user),
        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      });
      tx.set(pRef, {
        name: _sgPlayerName(user),
        points: (p.points || 0) + points,
        played: (p.played || 0) + 1,
        wins:   (p.wins || 0) + (tries > 0 ? 1 : 0),
        streak,
        best:   Math.max(p.best || 0, streak),
        lastDay: day,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
      });
    });
    _sgState.saved = true;
    _sgPersist();
    _sgShowMsg(t('sg_saved'), 'ok');
    _sgLoadBoard();
  } catch(e) {
    console.warn('[song-game] save failed', e);
    _sgShowMsg(t('sg_save_err'), 'err');
  } finally {
    _sgSaving = false;
  }
}

// Signed-in player who already played today on another device:
// restore that result instead of letting them play again.
async function _sgSyncFromServer(user) {
  if (!user || !_sgState) return;
  if (_sgState.done) { if (!_sgState.saved) _sgSaveScore(); return; }
  try {
    const snap = await firebase.firestore().collection('songGameScores').doc(_sgDay + '_' + user.uid).get();
    if (!snap.exists || _sgState.done) return;
    const d = snap.data();
    _sgState = {
      day: _sgDay,
      guesses: (d.guesses || []).map(g => g || null),
      done: true, won: d.tries > 0, saved: true,
    };
    _sgPersist();
    _sgRecordStats();
    _sgDestroyPlayer();
    _sgRender();
  } catch(e) { /* offline or rules not deployed: keep local state */ }
}

async function _sgLoadBoard() {
  const list = document.getElementById('sgBoard');
  if (!list) return;
  _sgRenderBoardNote();
  try {
    const snap = await firebase.firestore().collection('songGamePlayers')
      .orderBy('points', 'desc').limit(50).get();
    const me = typeof currentUser !== 'undefined' && currentUser ? currentUser.uid : null;
    const rows = snap.docs.map(d => ({ uid: d.id, ...d.data() }))
      .sort((a, b) => (b.points - a.points) || (b.wins - a.wins) || (a.played - b.played));
    if (!rows.length) { list.innerHTML = `<li class="sg-board-empty">${escapeHtml(t('sg_board_empty'))}</li>`; return; }
    list.innerHTML = rows.map((r, i) => `
      <li class="sg-board-row${r.uid === me ? ' sg-board-me' : ''}">
        <span class="sg-board-rank">${i + 1}</span>
        <span class="sg-board-name">${escapeHtml(r.name || 'Fan')}${r.uid === me ? ` <em>(${escapeHtml(t('sg_you'))})</em>` : ''}</span>
        <span class="sg-board-pts">${r.points || 0}</span>
        <span class="sg-board-sub">${r.wins || 0}/${r.played || 0}</span>
      </li>`).join('');
  } catch(e) {
    console.warn('[song-game] leaderboard failed', e);
    list.innerHTML = `<li class="sg-board-empty">${escapeHtml(t('sg_board_err'))}</li>`;
  }
}

// ── Rendering ────────────────────────────────────────────────
function _sgRender() {
  if (!_sgState || !document.getElementById('view-game')) return;
  const sub = document.getElementById('sgSub');
  if (sub) sub.textContent = t('sg_sub');
  _sgRenderGuesses();
  _sgRenderPlayer();
  _sgRenderActions();
  _sgRenderResult();
  _sgRenderStats();
  _sgRenderBoardNote();
}

function _sgRenderGuesses() {
  const ol = document.getElementById('sgGuesses');
  if (!ol) return;
  let html = '';
  for (let i = 0; i < SG_CLIPS.length; i++) {
    const g = _sgState.guesses[i];
    if (i >= _sgState.guesses.length) {
      html += `<li class="sg-guess${i === _sgState.guesses.length && !_sgState.done ? ' sg-guess-next' : ''}"></li>`;
    } else if (g === null) {
      html += `<li class="sg-guess sg-guess-skip">${escapeHtml(t('sg_skipped'))}</li>`;
    } else {
      const s = _sgById[g];
      const ok = g === _sgSong.id;
      html += `<li class="sg-guess ${ok ? 'sg-guess-ok' : 'sg-guess-bad'}"><span class="sg-guess-mark" aria-hidden="true">${icon(ok ? 'check' : 'x')}</span>${escapeHtml(s ? s.title : g)}</li>`;
    }
  }
  ol.innerHTML = html;
}

function _sgRenderPlayer() {
  const area = document.getElementById('sgPlayArea');
  if (!area) return;
  area.hidden = _sgState.done;
  if (_sgState.done) return;
  const unlocked = SG_CLIPS[Math.min(_sgState.guesses.length, SG_CLIPS.length - 1)];
  const lock = document.getElementById('sgUnlocked');
  if (lock) lock.style.width = (unlocked / SG_MAX) * 100 + '%';
  const marks = document.getElementById('sgMarks');
  if (marks && !marks.childElementCount) {
    marks.innerHTML = SG_CLIPS.slice(0, -1).map(s => `<i style="left:${(s / SG_MAX) * 100}%"></i>`).join('');
  }
  const btn = document.getElementById('sgPlayBtn');
  if (btn) {
    btn.disabled = !_sgReady;
    btn.innerHTML   = icon(_sgPlaying ? 'square' : 'play');
    btn.setAttribute('aria-label', t(_sgPlaying ? 'sg_stop' : 'sg_play'));
    btn.classList.toggle('sg-play-on', _sgPlaying);
  }
  const vol = document.getElementById('sgVol');
  if (vol) {
    const pct = String(Math.round(_sgVolume() * 100));
    if (vol.value !== pct) vol.value = pct;
    vol.setAttribute('aria-label', t('sg_volume'));
    vol.title = t('sg_volume');
    const volEl = document.getElementById('sgVolIcon');
    if (volEl) volEl.innerHTML = icon(_sgVolume() === 0 ? 'volume-x' : _sgVolume() < 0.5 ? 'volume-1' : 'volume-2');
  }
  const hint = document.getElementById('sgPlayHint');
  if (hint) hint.textContent = _sgReady ? t('sg_clip_len').replace('{s}', unlocked) : t('sg_loading');
}

function _sgRenderActions() {
  const area = document.getElementById('sgInputArea');
  if (!area) return;
  area.hidden = _sgState.done;
  if (_sgState.done) return;
  const skip = document.getElementById('sgSkipBtn');
  const left = SG_CLIPS.length - _sgState.guesses.length;
  if (skip) {
    const next = SG_CLIPS[_sgState.guesses.length + 1];
    skip.textContent = left <= 1 ? t('sg_give_up') : t('sg_skip').replace('{s}', next - SG_CLIPS[_sgState.guesses.length]);
  }
  const submit = document.getElementById('sgSubmitBtn');
  if (submit) submit.disabled = !_sgSelected;
}

function _sgRenderSuggest(items) {
  const list  = document.getElementById('sgSuggest');
  const input = document.getElementById('sgInput');
  if (!list) return;
  if (!items.length) {
    const q = input ? input.value.trim() : '';
    list.innerHTML = q && !_sgSelected ? `<li class="sg-sug-none">${escapeHtml(t('sg_no_match'))}</li>` : '';
    list.hidden = !list.innerHTML;
    if (input) input.setAttribute('aria-expanded', String(!list.hidden));
    return;
  }
  list.innerHTML = items.map(s => `
    <li class="sg-sug" role="option" data-id="${escapeHtml(s.id)}" onmousedown="event.preventDefault();sgPick(this.dataset.id)">
      <span class="sg-sug-title">${escapeHtml(s.title)}</span>
      ${s.alt ? `<span class="sg-sug-alt">${escapeHtml(s.alt)}</span>` : ''}
    </li>`).join('');
  list.hidden = false;
  if (input) input.setAttribute('aria-expanded', 'true');
}

// Home page card "Song of the day": read-only, from the saved game of today
function _sgRenderHome() {
  const main = document.getElementById('homeGameMain');
  if (!main) return;
  const sub = document.getElementById('homeGameSub');
  const emo = document.getElementById('homeGameEmojis');
  const btn = document.getElementById('homeGameBtn');

  const today = _sgToday();
  const store = _sgLoadStore();
  const g     = store.game && store.game.day === today ? store.game : null;
  const st    = store.stats || {};
  const streak = (st.lastDay === today || st.lastDay === today - 1) ? (st.streak || 0) : 0;
  const tries = g ? g.guesses.length : 0;
  const state = !g || (!g.done && !tries) ? 'new' : !g.done ? 'mid' : g.won ? 'won' : 'lost';

  if (state === 'new') {
    main.textContent = t('home_game_q');
    sub.textContent  = streak ? t('home_game_keep').replace('{n}', streak) : t('home_game_new');
    btn.textContent  = t('home_game_play');
  } else if (state === 'mid') {
    main.textContent = t('home_game_mid').replace('{n}', tries).replace('{max}', SG_CLIPS.length);
    sub.textContent  = '';
    btn.textContent  = t('home_game_continue');
  } else {
    main.textContent = state === 'won' ? t('home_game_won').replace('{n}', tries) : t('home_game_lost');
    sub.innerHTML    = state === 'won' ? (streak ? escapeHtml(t('home_game_streak').replace('{n}', streak)) + ' ' + icon('flame') : '') : escapeHtml(t('home_game_tomorrow'));
    btn.textContent  = t('home_game_result');
  }
  sub.hidden = !sub.textContent;

  // Same squares as the share text (the last guess of a win is the right one)
  if (g && g.done) {
    emo.textContent = Array.from({ length: SG_CLIPS.length }, (_, i) =>
      i >= tries ? '⬜' : g.guesses[i] === null ? '⬛' : (g.won && i === tries - 1) ? '🟩' : '🟥').join('');
    emo.hidden = false;
  } else {
    emo.hidden = true;
  }
}

function _sgEmojis() {
  return Array.from({ length: SG_CLIPS.length }, (_, i) => {
    if (i >= _sgState.guesses.length) return '⬜';
    const g = _sgState.guesses[i];
    return g === null ? '⬛' : g === _sgSong.id ? '🟩' : '🟥';
  }).join('');
}

function _sgRenderResult() {
  const box   = document.getElementById('sgResult');
  const video = document.getElementById('sgResultVideo');
  const foot  = document.getElementById('sgResultFoot');
  const wrap  = document.getElementById('sgYTWrap');
  if (!box || !video || !foot) return;
  const done = _sgState.done;
  const live = done && _sgLive;
  box.hidden = foot.hidden = !done;
  video.hidden = !done || live;
  if (wrap) {
    wrap.classList.toggle('sg-yt-live', live);
    wrap.setAttribute('aria-hidden', String(!live));
  }
  if (!done) { video.textContent = ''; return; }
  const s = _sgSong;
  const head = _sgState.won
    ? t('sg_won').replace('{n}', _sgState.guesses.length)
    : t('sg_lost');
  const pts = _sgPoints();
  // The video is left alone when it already holds today's song: taking an
  // iframe out of the page reloads it, which would restart (or un-pause) the
  // music on a language change or server sync.
  if (live) video.textContent = '';
  else if (!video.querySelector(`iframe[data-id="${s.id}"]`)) {
    video.textContent = '';
    video.appendChild(_sgResultVideo(s));
  }
  box.innerHTML = `
    <p class="sg-result-head ${_sgState.won ? 'sg-win' : 'sg-loss'}">${escapeHtml(head)}</p>
    <p class="sg-result-label">${escapeHtml(t('sg_answer'))}</p>
    <p class="sg-result-song">${escapeHtml(s.title)}${s.alt ? ` <span>${escapeHtml(s.alt)}</span>` : ''}</p>
    <p class="sg-result-album">${escapeHtml(s.album)}</p>
    ${_sgPrevInfo(s.id) ? `<p class="sg-result-am"><a href="https://music.apple.com/${encodeURIComponent(_sgPrevInfo(s.id).cc.toLowerCase())}/song/${encodeURIComponent(_sgPrevInfo(s.id).id)}" target="_blank" rel="noopener">${escapeHtml(t('sg_apple'))} ↗</a></p>` : ''}
    <p class="sg-result-emoji" aria-hidden="true">${_sgEmojis()}</p>
    ${_sgState.won ? `<p class="sg-result-pts">${escapeHtml(t('sg_points').replace('{p}', pts))}</p>` : ''}`;
  foot.innerHTML = `
    <div class="sg-result-actions">
      <button class="btn btn-primary" onclick="sgShare(this)">${escapeHtml(t('sg_share'))}</button>
    </div>
    <p class="sg-countdown" id="sgCountdown">${escapeHtml(t('sg_next').replace('{time}', _sgTimeLeft()))}</p>`;
}

// YouTube embed of today's song. Right after a win it autoplays from where the
// clip was (the guess click allows sound); the YouTube pause button stops it.
function _sgResultVideo(s) {
  const f = document.createElement('iframe');
  let src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(s.id)}?rel=0&playsinline=1`;
  if (_sgAutoplay !== null) { src += `&autoplay=1&start=${_sgAutoplay}`; _sgAutoplay = null; }
  else f.loading = 'lazy';
  f.src = src;
  f.dataset.id = s.id;
  f.title = s.title;
  f.allow = 'autoplay; encrypted-media; picture-in-picture';
  f.allowFullscreen = true;
  return f;
}

function _sgRenderStats() {
  const el = document.getElementById('sgStats');
  if (!el) return;
  const st = _sgLoadStore().stats || { played: 0, wins: 0, streak: 0, best: 0 };
  const pct = st.played ? Math.round((st.wins / st.played) * 100) : 0;
  const cell = (v, k) => `<div class="sg-stat"><b>${v}</b><span>${escapeHtml(t(k))}</span></div>`;
  el.innerHTML = cell(st.played, 'sg_st_played') + cell(pct, 'sg_st_winpct') + cell(st.streak, 'sg_st_streak') + cell(st.best, 'sg_st_best');
}

function _sgRenderBoardNote() {
  const note = document.getElementById('sgBoardNote');
  if (!note) return;
  const user = typeof currentUser !== 'undefined' ? currentUser : null;
  note.innerHTML = user ? '' :
    `${escapeHtml(t('sg_board_signin'))} <button class="btn btn-ghost btn-sm" onclick="openSignInModal()">${escapeHtml(t('sg_signin'))}</button>`;
  note.hidden = !!user;
}

function _sgShowMsg(text, kind) {
  const el = document.getElementById('sgMsg');
  if (!el) return;
  el.textContent = text;
  el.className = 'sg-msg' + (kind ? ' sg-msg-' + kind : '');
}

async function sgShare(btn) {
  const text = `LightStickWaves · ${t('sg_title')}\n🔊${_sgEmojis()}\n${SG_SITE_URL}`;
  try {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      await navigator.share({ text });
      return;
    }
    await navigator.clipboard.writeText(text);
    if (btn) {
      const old = btn.textContent;
      btn.textContent = t('sg_copied');
      setTimeout(() => { btn.textContent = old; }, 1600);
    }
  } catch(e) { /* share cancelled */ }
}
