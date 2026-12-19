// ============================================================
// player.js - LightShow Studio page logic
// ============================================================

// ---- State ----
// In SPA mode, currentEffect is already declared in app.js.
// Use var so duplicate declarations don't throw a SyntaxError.
var currentEffect = 0;
// log, setStatus, delay are defined globally in app-router.js

function updateEffectHighlight(mode) {
  currentEffect = mode;
  document.querySelectorAll('.player-seg').forEach(el => {
    const active = (Number(el.dataset.id) === mode);
    el.style.opacity = active ? '1' : '0.52';
    el.classList.toggle('active-seg', active);
  });
}

// ============================================================
// YouTube IFrame API
// ============================================================
let ytPlayer = null;
let ytReady  = false;
let ytDuration = 0;

function onYouTubeIframeAPIReady() {
  ytReady = true;
}


function loadVideo() {
  const url = document.getElementById('ytUrl').value.trim();
  const vid = extractVideoId(url);
  if (!vid) { siteAlert(typeof t === 'function' ? t('player_invalid_url') : 'Invalid YouTube URL'); return; }

  document.getElementById('ytPlaceholder').style.display = 'none';

  if (ytPlayer) {
    ytPlayer.cueVideoById(vid); // carrega mas não inicia automaticamente
    return;
  }

  ytPlayer = new YT.Player('ytFrame', {
    videoId: vid,
    playerVars: { autoplay: 0, controls: 1, rel: 0, modestbranding: 1 },
    events: {
      onReady: onPlayerReady,
      onStateChange: onPlayerStateChange,
    },
  });
}

function onPlayerReady(e) {
  e.target.pauseVideo();
  ytDuration = e.target.getDuration();
  document.getElementById('playerDuration').value = Math.round(ytDuration) || 60;
  updateCursor();
}

function onPlayerStateChange(e) {
  const playing = e.data === YT.PlayerState.PLAYING;
  document.getElementById('playPauseBtn').innerHTML = icon(playing ? 'pause' : 'play');
  if (playing) { startSyncTick(); startCursorRaf(); }
  else          { stopSyncTick();  stopCursorRaf();  }
}

// ── Standalone playback (controller - no YouTube video) ──────
let _standaloneTime    = 0;
let _standaloneStart   = null;
let _standalonePlaying = false;

function getPlayerCurrentTime() {
  if (ytPlayer && typeof ytPlayer.getCurrentTime === 'function') {
    return ytPlayer.getCurrentTime();
  }
  if (_standalonePlaying && _standaloneStart !== null) {
    const dur = parseFloat(document.getElementById('playerDuration')?.value) || 60;
    return Math.min(_standaloneTime + (performance.now() - _standaloneStart) / 1000, dur);
  }
  return _standaloneTime;
}

function toggleVideoPlay() {
  if (ytPlayer) {
    const state = ytPlayer.getPlayerState();
    if (state === YT.PlayerState.PLAYING) ytPlayer.pauseVideo();
    else ytPlayer.playVideo();
  } else {
    // Standalone mode - timer-based playback, no video
    if (_standalonePlaying) {
      _standaloneTime    = getPlayerCurrentTime();
      _standaloneStart   = null;
      _standalonePlaying = false;
      stopSyncTick();
      stopCursorRaf();
      const btn = document.getElementById('playPauseBtn');
      if (btn) btn.innerHTML = icon('play');
    } else {
      const dur = parseFloat(document.getElementById('playerDuration')?.value) || 60;
      if (_standaloneTime >= dur) _standaloneTime = 0;
      _standaloneStart   = performance.now();
      _standalonePlaying = true;
      startSyncTick();
      startCursorRaf();
      const btn = document.getElementById('playPauseBtn');
      if (btn) btn.innerHTML = icon('pause');
    }
  }
}

// ============================================================
// Timeline - keyframes
// ============================================================
// Each kf: { t, effectId, duration, brightness?, animation?, animSpeed?, animMin? }
//   brightness: 0-10 (undefined = use global; the highest level for wave/flicker)
//   animation: undefined | 'flicker' | 'wave' | 'fade-out' | 'fade-in'
//   animSpeed / animMin: wave/flicker only (see animBrightness)
let playerKeyframes = [];
let syncTimer          = null;
let lastSentKfIdx      = -1;
let lastSentBrightness = -1;
let selectedKfIdx      = -1;
let _selectedKfSet     = new Set(); // multi-select
let _clipboard         = { kfs: [] }; // copy/paste
// Context menu state
let _ctxKfIdx   = -1;    // index do keyframe que foi right-clicked
let _ctxIsKf    = false; // true quando o menu é para um keyframe

// View / zoom state
let viewStart  = 0;   // first visible second in the track
let viewWindow = 10;  // how many seconds are visible at once

function formatTime(s, decimal = false) {
  const m = Math.floor(s / 60);
  if (!decimal) return `${m}:${Math.floor(s % 60).toString().padStart(2, '0')}`;
  return `${m}:${(s % 60).toFixed(1).padStart(4, '0')}`;
}

// Snap threshold em segundos: a que distância dois segmentos se colam automaticamente
const KF_SNAP_S = 0.15;

// Aplica snap-to-neighbor e previne overlap ao posicionar um keyframe.
// Mantém a duração do kf; só ajusta kf.t.
function snapKf(kf) {
  const idx  = playerKeyframes.indexOf(kf);
  const prev = playerKeyframes[idx - 1];
  const next = playerKeyframes[idx + 1];

  // Não pode começar antes de 0
  kf.t = Math.max(0, kf.t);

  // Snap/colisão com o anterior: kf não pode sobrepor prev
  if (prev) {
    const prevEnd = prev.t + (prev.duration ?? 0);
    if (kf.t < prevEnd) kf.t = prevEnd;                         // empurra para a direita
    else if (kf.t - prevEnd < KF_SNAP_S) kf.t = prevEnd;        // snap: cola ao fim do anterior
  }

  // Snap/colisão com o seguinte: kf não pode entrar dentro de next
  if (next) {
    const kfEnd = kf.t + (kf.duration ?? 0);
    if (kfEnd > next.t) kf.t = next.t - (kf.duration ?? 0);    // empurra para a esquerda
    else if (next.t - kfEnd < KF_SNAP_S) kf.t = next.t - (kf.duration ?? 0); // snap: cola ao início do seguinte
    kf.t = Math.max(prev ? prev.t + (prev.duration ?? 0) : 0, kf.t); // re-check prev após ajuste
  }
}

// Clippa a duração de cada keyframe ao gap até ao seguinte (evita overlap)
function recalcKfDurations() {
  for (let i = 0; i < playerKeyframes.length - 1; i++) {
    const gap = playerKeyframes[i + 1].t - playerKeyframes[i].t;
    if ((playerKeyframes[i].duration ?? 2) > gap) playerKeyframes[i].duration = gap;
  }
}

function addPlayerKf(t, effectId, duration) {
  if (duration === undefined || duration === null) duration = bpm > 0 ? 60 / bpm : 2;
  // Remove qualquer segmento que comece dentro de 0.15s
  playerKeyframes = playerKeyframes.filter(k => Math.abs(k.t - t) > 0.15);

  // Clipa a duração ao gap até ao próximo keyframe
  const nextKf = playerKeyframes.find(k => k.t > t);
  if (nextKf) duration = Math.min(duration, nextKf.t - t);

  playerKeyframes.push({ t, effectId: effectId ?? 0, duration });
  playerKeyframes.sort((a, b) => a.t - b.t);
  renderPlayerTimeline();
  log(`Segmento @ ${formatTime(t)} dur=${duration.toFixed(1)}s mode ${effectId}`, 'info');
}

function removePlayerKf(idx) {
  _selectedKfSet.delete(idx);
  const newSet = new Set();
  _selectedKfSet.forEach(i => { if (i < idx) newSet.add(i); else if (i > idx) newSet.add(i - 1); });
  _selectedKfSet = newSet;
  if (selectedKfIdx === idx) selectedKfIdx = -1;
  else if (selectedKfIdx > idx) selectedKfIdx--;
  playerKeyframes.splice(idx, 1);
  renderPlayerTimeline();
  updateSelectionHint();
}

function selectKf(idx) {
  selectedKfIdx = (selectedKfIdx === idx && _selectedKfSet.size <= 1) ? -1 : idx;
  _selectedKfSet.clear();
  if (selectedKfIdx !== -1) _selectedKfSet.add(selectedKfIdx);
  renderPlayerTimeline();
  updateSelectionHint();
  if (selectedKfIdx !== -1) {
    const kf = playerKeyframes[selectedKfIdx];
    updateEffectHighlight(kf.effectId);
    const bright = kf.brightness ?? playerBrightness;
    _setBrightnessBar(bright);
  } else {
    _setBrightnessBar(playerBrightness);
  }
}

function _ctrlToggleKf(idx) {
  if (_selectedKfSet.has(idx)) {
    _selectedKfSet.delete(idx);
    selectedKfIdx = _selectedKfSet.size > 0 ? [..._selectedKfSet][_selectedKfSet.size - 1] : -1;
  } else {
    _selectedKfSet.add(idx);
    selectedKfIdx = idx;
  }
  renderPlayerTimeline();
  updateSelectionHint();
}

// Helper: atualiza a barra de brilho visualmente (sem enviar BLE)
function _setBrightnessBar(level) {
  const pct = level / 10;
  const thumb = document.getElementById('playerBrightnessThumb');
  const val   = document.getElementById('playerBrightnessVal');
  if (thumb) {
    thumb.style.left = (pct * 100) + '%';
    const g = Math.round(pct * 255);
    thumb.style.background = `rgb(${g},${g},${g})`;
  }
  if (val) val.textContent = level;
}

// Animation label (Solid / Flicker / Wave / Fade Out / Fade In) in the current language
function _animLabel(a) {
  return t(a === 'flicker' ? 'anim_flicker' : a === 'wave' ? 'anim_wave' : a === 'fade-out' ? 'anim_fade_out' : a === 'fade-in' ? 'anim_fade_in' : 'anim_solid');
}

// Icon of an animation (Solid / Flicker / Wave / Fade Out / Fade In)
function _animIconName(a) {
  return a === 'flicker' ? 'zap' : a === 'wave' ? 'waves' : a === 'fade-out' ? 'sunset' : a === 'fade-in' ? 'sunrise' : 'square';
}

function updateSelectionHint() {
  const hint = document.getElementById('playerColorName');
  if (!hint) return;
  if (selectedKfIdx === -1) {
    const ef = EFFECTS[currentEffect];
    hint.textContent = `${t('ctrl_mode_lbl')} ${currentEffect} · ${effectName(currentEffect)}`;
    hint.style.color = '';
  } else {
    const kf    = playerKeyframes[selectedKfIdx];
    const ef    = EFFECTS[kf?.effectId ?? 0];
    const dur   = (kf?.duration ?? 2).toFixed(1);
    const bText = kf?.brightness !== undefined ? ` · ${icon('lightbulb')}${escapeHtml(String(kf.brightness))}` : '';
    const aIcon = kf?.animation ? ' · ' + escapeHtml(_animLabel(kf.animation)) : '';
    hint.innerHTML = `${icon('pencil')} ${escapeHtml(t('studio_seg'))} #${selectedKfIdx + 1} · ${escapeHtml(effectName(kf?.effectId ?? 0))} · ${dur}s${bText}${aIcon}${escapeHtml(t('studio_hint_edit'))}`;
    hint.style.color = 'var(--accent)';
  }
  // Mobile kf bar
  const mobileKfBar = document.getElementById('mobileKfBar');
  if (mobileKfBar) {
    if (selectedKfIdx !== -1) {
      mobileKfBar.style.display = '';  // let CSS media query decide (flex on mobile)
      const kf = playerKeyframes[selectedKfIdx];
      const animBtn = document.getElementById('mobileKfAnimBtn');
      if (animBtn) animBtn.innerHTML = iconText(_animIconName(kf?.animation), _animLabel(kf?.animation));
      const lbl = document.getElementById('mobileKfLabel');
      if (lbl) lbl.innerHTML = `<span class="mobile-bar-word">${escapeHtml(t('studio_seg'))}</span><span class="mobile-bar-num">&nbsp;#${selectedKfIdx + 1}</span>`;
    } else {
      mobileKfBar.style.display = 'none';
    }
  }
}

function _studioDur() {
  return parseFloat(document.getElementById('playerDuration')?.value) || 60;
}

// ── Auto-scroll at the timeline edges ────────────────────────
// While a segment is dragged or resized, a pointer near (or past) the left/
// right edge of the track pans the view slowly, faster the closer it gets.
// onScroll(x) re-applies the drag with the last pointer position.
const EDGE_ZONE_PX   = 48;    // distance from the edge where scrolling starts
const EDGE_MAX_SPEED = 0.4;   // view widths per second at (or past) the edge

function _edgeAutoScroll(onScroll) {
  let lastX = null, timer = null, lastTs = 0;
  function speedAt(x) {
    const r = document.getElementById('playerTrack').getBoundingClientRect();
    const zone = Math.min(EDGE_ZONE_PX, r.width / 6);
    if (x < r.left + zone)  return -Math.min(1, (r.left + zone - x) / zone);
    if (x > r.right - zone) return  Math.min(1, (x - (r.right - zone)) / zone);
    return 0;
  }
  function stopTimer() { if (timer) clearInterval(timer); timer = null; }
  function step() {
    const s = lastX === null ? 0 : speedAt(lastX);
    if (!s) { stopTimer(); return; }
    const now = performance.now();
    const dt  = Math.min(0.1, (now - lastTs) / 1000);
    lastTs = now;
    const dur    = _studioDur();
    const before = viewStart;
    viewStart = Math.max(0, Math.min(Math.max(0, dur - viewWindow), viewStart + s * EDGE_MAX_SPEED * viewWindow * dt));
    if (viewStart !== before) {
      onScroll(lastX);
      renderBeatGrid(); renderTimeRuler(); updatePlayerScrubberThumb(dur);
      updateCursor();
    }
  }
  return {
    update(x) {
      lastX = x;
      if (!timer && speedAt(x)) { lastTs = performance.now(); timer = setInterval(step, 30); }
    },
    stop() { lastX = null; stopTimer(); },
  };
}

// ── Wave / Flicker settings ──────────────────────────────────
// kf.brightness = highest light (default 10), kf.animMin = lowest (default 0),
// kf.animSpeed  = speed (default 1: wave = 1 cycle per second, flicker =
// 2.5 flashes per second). Used by the Studio and the Viewer, so a show plays
// the same for everyone. Speeds above 1.5 are too fast for flicker: the light
// gets a new level only every 100 ms.
const ANIM_SPEEDS      = [0.25, 0.5, 1, 1.5, 2];
const ANIM_SPEEDS_FLICKER_MAX = 1.5;

function animIsAdjustable(kf) { return kf && (kf.animation === 'wave' || kf.animation === 'flicker'); }

// Light level (0-10) of a wave/flicker segment, `elapsed` seconds after it starts
function animBrightness(kf, elapsed) {
  const hi    = kf.brightness ?? 10;
  const lo    = Math.min(kf.animMin ?? 0, hi);
  const speed = kf.animSpeed ?? 1;
  if (kf.animation === 'flicker') return Math.floor(elapsed * speed * 5) % 2 === 0 ? hi : lo;
  return Math.round(lo + (hi - lo) * (1 + Math.sin(elapsed * speed * 2 * Math.PI)) / 2);
}

// A keyframe from Firestore or an imported file: keeps every field, adds the
// default duration and keeps the light values in range. A show edited by hand
// could otherwise send bad bytes to the lightstick or flash it very fast.
const KF_ANIMATIONS = ['flicker', 'wave', 'fade-out', 'fade-in'];
// A keyframe worth loading at all: an object with a numeric time
function isKfLike(k) { return !!k && typeof k === 'object' && Number.isFinite(k.t); }
function cleanKf(k) {
  const kf  = { ...k };
  const d   = Number(k.duration ?? 2);
  kf.duration = Number.isFinite(d) && d > 0 ? d : 2;
  // effectId is the mode byte sent to the lightstick: only the known colours
  if (!(Number.isInteger(kf.effectId) && kf.effectId >= 0 && kf.effectId < EFFECT_COUNT)) kf.effectId = 0;
  const fit = (key, lo, hi, round) => {
    if (kf[key] === undefined) return;
    let v = Number(kf[key]);
    if (round) v = Math.round(v);
    if (Number.isFinite(v)) kf[key] = Math.max(lo, Math.min(hi, v));
    else delete kf[key];
  };
  if (kf.animation != null && !KF_ANIMATIONS.includes(kf.animation)) delete kf.animation;
  fit('brightness', 0, 10, true);
  fit('animMin',    0, 10, true);
  fit('animSpeed',  ANIM_SPEEDS[0], kf.animation === 'flicker' ? ANIM_SPEEDS_FLICKER_MAX : ANIM_SPEEDS[ANIM_SPEEDS.length - 1], false);
  return kf;
}

function _fmtSpeed(s) {
  const loc = { en: 'en-GB', pt: 'pt-PT', ko: 'ko-KR' }[typeof _lang !== 'undefined' ? _lang : 'en'] || 'en-GB';
  return s.toLocaleString(loc) + '×';
}

// Badge on a segment: animation icon (+ speed if not 1×) and light level(s). Returns HTML (icons), use innerHTML.
function bandBadgeText(kf) {
  const a    = kf.animation;
  const aic  = a ? icon(_animIconName(a)) : '';
  const adj  = animIsAdjustable(kf);
  const speed = adj && (kf.animSpeed ?? 1) !== 1 ? _fmtSpeed(kf.animSpeed) : '';
  let light = '';
  if (adj && (kf.animMin ?? 0) > 0) light = icon('lightbulb') + escapeHtml(String(kf.animMin)) + '–' + escapeHtml(String(kf.brightness ?? 10));
  else if (kf.brightness !== undefined) light = icon('lightbulb') + escapeHtml(String(kf.brightness));
  return [aic + speed, light].filter(Boolean).join(' ');
}

function renderPlayerTimeline() {
  const track = document.getElementById('playerTrack');
  if (!track) return;

  track.querySelectorAll('.player-kf, .player-band').forEach(el => el.remove());

  const viewEnd = viewStart + viewWindow;

  playerKeyframes.forEach((kf, idx) => {
    const dur        = kf.duration ?? 2;
    const endT       = kf.t + dur;
    const color      = EFFECTS[kf.effectId]?.color || '#fff';
    const isSelected = _selectedKfSet.has(idx);

    // Clip band to visible window
    const s = Math.max(kf.t, viewStart);
    const e = Math.min(endT, viewEnd);
    if (s >= viewEnd || e <= viewStart) return;

    const leftPct  = ((s - viewStart) / viewWindow) * 100;
    const widthPct = ((e - s) / viewWindow) * 100;

    const band = document.createElement('div');
    band.className = 'player-band' + (isSelected ? ' player-band-selected' : '');
    band.style.left       = leftPct  + '%';
    band.style.width      = widthPct + '%';
    band.style.background = kf.animation === 'fade-out' ? `linear-gradient(to right, ${color}, transparent)`
      : kf.animation === 'fade-in'  ? `linear-gradient(to right, transparent, ${color})`
      : color;
    band.title = formatTime(kf.t) + ' · ' + dur.toFixed(1) + 's · mode ' + kf.effectId;

    // Badge de brilho + animação (canto inferior direito)
    {
      const label = bandBadgeText(kf);
      if (label) {
        const badge = document.createElement('span');
        badge.className   = 'band-brightness-badge';
        badge.innerHTML   = label;
        band.appendChild(badge);
      }
    }

    // Right-click → context menu (não apaga imediatamente)
    band.addEventListener('contextmenu', ev => {
      ev.preventDefault(); ev.stopPropagation();
      _openKfMenu(idx, ev.clientX, ev.clientY);
    });

    // Indicador visual de animação
    if (kf.animation) band.classList.add('player-band-anim-' + kf.animation);

    // Drag body → move whole segment (keep duration); short click → select.
    // Near the left/right edge of the track the view scrolls slowly
    // (_edgeAutoScroll), so a segment can be taken past what is visible.
    function _startBandDrag(startClientX, kfRef) {
      const startX    = startClientX;
      const startT    = kfRef.t;
      const startView = viewStart;
      const rect2     = track.getBoundingClientRect();
      const secPerPx  = viewWindow / rect2.width;
      let   dragged   = false;
      let   lastFree  = false;
      const edge      = _edgeAutoScroll(x => apply(x, lastFree));
      function apply(clientX, freeMove) {
        kfRef.t = Math.max(0, startT + (clientX - startX) * secPerPx + (viewStart - startView));
        playerKeyframes.sort((a, b) => a.t - b.t);
        selectedKfIdx = playerKeyframes.indexOf(kfRef);
        if (!freeMove) snapKf(kfRef); // hold Ctrl to move freely (no snap/clip)
        renderPlayerTimeline();
        updateSelectionHint();
      }
      return {
        move(clientX, freeMove) {
          if (!dragged && Math.abs(clientX - startX) > 5) dragged = true;
          if (!dragged) return;
          lastFree = freeMove;
          apply(clientX, freeMove);
          edge.update(clientX);
        },
        end() { edge.stop(); },
        wasDragged() { return dragged; },
      };
    }

    band.addEventListener('mousedown', ev => {
      if (ev.target.classList.contains('player-band-handle')) return;
      if (ev.button !== 0) return;
      ev.stopPropagation(); ev.preventDefault();
      const ctrlHeld = ev.ctrlKey || ev.metaKey;
      const drag = _startBandDrag(ev.clientX, kf);
      function onMove(mv) { drag.move(mv.clientX, mv.ctrlKey || mv.metaKey); }
      function onUp() {
        drag.end();
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        if (!drag.wasDragged()) {
          if (ctrlHeld) _ctrlToggleKf(playerKeyframes.indexOf(kf));
          else { _selectedKfSet.clear(); selectKf(playerKeyframes.indexOf(kf)); }
        }
      }
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup',   onUp);
    });

    // On a narrow segment the two handles would cover it all, so a touch on a
    // handle goes to the segment (select, move, long-press menu); zoom in to resize it
    const handleTakesTouch = () => band.offsetWidth >= 42;

    band.addEventListener('touchstart', ev => {
      if (ev.target.classList.contains('player-band-handle') && handleTakesTouch()) return;
      if (ev.touches.length !== 1) return;
      ev.stopPropagation();
      ev.preventDefault(); // own the gesture - stops browser scroll
      const touch0 = ev.touches[0];
      const drag   = _startBandDrag(touch0.clientX, kf);

      // Long-press → open context menu (mobile right-click equivalent)
      let longPressTimer = setTimeout(() => {
        longPressTimer = null;
        _openKfMenu(playerKeyframes.indexOf(kf), touch0.clientX, touch0.clientY);
      }, 500);

      function onMove(mv) {
        mv.preventDefault();
        if (longPressTimer && drag.wasDragged()) { clearTimeout(longPressTimer); longPressTimer = null; }
        if (mv.touches[0]) drag.move(mv.touches[0].clientX, false);
      }
      function onEnd() {
        if (longPressTimer) { clearTimeout(longPressTimer); longPressTimer = null; }
        drag.end();
        band.removeEventListener('touchmove',   onMove);
        band.removeEventListener('touchend',    onEnd);
        band.removeEventListener('touchcancel', onEnd);
        if (!drag.wasDragged()) { _selectedKfSet.clear(); selectKf(playerKeyframes.indexOf(kf)); }
      }
      band.addEventListener('touchmove',   onMove, { passive: false });
      band.addEventListener('touchend',    onEnd,  { passive: true });
      band.addEventListener('touchcancel', onEnd,  { passive: true });
    }, { passive: false });

    // Resize handles (mouse + touch). makeApply() runs when the drag starts
    // and returns a function that gets the time under the pointer.
    function _handleDrag(handle, makeApply) {
      function begin(ev, isTouch) {
        ev.stopPropagation(); ev.preventDefault();
        const rect    = track.getBoundingClientRect();
        const timeAt  = x => viewStart + Math.max(0, Math.min(1, (x - rect.left) / rect.width)) * viewWindow;
        const applyAt = makeApply();
        const edge    = _edgeAutoScroll(x => applyAt(timeAt(x)));
        // Touch events keep going to the handle even after a re-render takes
        // it out of the page, so touch listeners go on the handle itself.
        const tgt     = isTouch ? handle : document;
        const moveEv  = isTouch ? 'touchmove' : 'mousemove';
        const endEvs  = isTouch ? ['touchend', 'touchcancel'] : ['mouseup'];
        function onMove(mv) {
          if (isTouch) mv.preventDefault();
          const x = isTouch ? mv.touches[0]?.clientX : mv.clientX;
          if (x === undefined) return;
          applyAt(timeAt(x));
          edge.update(x);
        }
        function onEnd() {
          edge.stop();
          tgt.removeEventListener(moveEv, onMove);
          endEvs.forEach(n => tgt.removeEventListener(n, onEnd));
        }
        tgt.addEventListener(moveEv, onMove, isTouch ? { passive: false } : undefined);
        endEvs.forEach(n => tgt.addEventListener(n, onEnd));
      }
      handle.addEventListener('mousedown',  ev => { if (ev.button === 0) begin(ev, false); });
      handle.addEventListener('touchstart', ev => { if (ev.touches.length === 1 && handleTakesTouch()) begin(ev, true); }, { passive: false });
    }

    // LEFT handle - move start time (the end stays where it is)
    if (kf.t >= viewStart - 0.01) {
      const lh = document.createElement('div');
      lh.className = 'player-band-handle';
      lh.title = t('studio_handle_start');
      _handleDrag(lh, () => {
        const origEnd = kf.t + (kf.duration ?? 2);
        return newT => {
          kf.duration = Math.max(0.1, origEnd - newT);
          kf.t        = origEnd - kf.duration;
          // No overlap with the previous segment
          const prev2 = playerKeyframes[playerKeyframes.indexOf(kf) - 1];
          if (prev2) {
            const prevEnd = prev2.t + (prev2.duration ?? 0);
            if (kf.t < prevEnd) { kf.t = prevEnd; kf.duration = origEnd - kf.t; }
          }
          if (kf.t < 0) { kf.t = 0; kf.duration = origEnd; }
          renderPlayerTimeline();
          updateSelectionHint();
        };
      });
      band.appendChild(lh);
    }

    // RIGHT handle - resize duration (up to the next segment / the end)
    if (endT <= viewEnd + 0.01) {
      const rh = document.createElement('div');
      rh.className = 'player-band-handle player-band-handle-right';
      rh.title = t('studio_handle_end');
      _handleDrag(rh, () => {
        const nextKf = playerKeyframes[playerKeyframes.indexOf(kf) + 1];
        const maxEnd = nextKf ? nextKf.t : _studioDur();
        return newEnd => {
          kf.duration = Math.max(0.1, Math.min(newEnd - kf.t, maxEnd - kf.t));
          renderPlayerTimeline();
          updateSelectionHint();
        };
      });
      band.appendChild(rh);
    }

    track.appendChild(band);
  });

  // Summary list
  const list = document.getElementById('playerKfList');
  if (list) {
    if (playerKeyframes.length === 0) {
      list.textContent = t('studio_no_segments');
    } else {
      list.textContent = playerKeyframes
        .map((k, i) => '#' + (i + 1) + ' ' + formatTime(k.t) + ' · ' + effectName(k.effectId))
        .join('  |  ');
    }
  }

  renderPlayerScrubber();
}

// Mousedown on ruler → drag to pan, click to seek
function onRulerMouseDown(e) {
  if (e.button !== 0) return;
  const ruler     = document.getElementById('playerRuler');
  const rect      = ruler.getBoundingClientRect();
  const startX    = e.clientX;
  const startView = viewStart;
  const secPerPx  = viewWindow / rect.width;
  let   dragged   = false;

  function onMove(mv) {
    if (Math.abs(mv.clientX - startX) > 4) dragged = true;
    if (!dragged) return;
    const dur = parseFloat(document.getElementById('playerDuration').value) || 60;
    viewStart = Math.max(0, Math.min(dur - viewWindow, startView - (mv.clientX - startX) * secPerPx));
    renderPlayerTimeline();
    renderBeatGrid();
    renderTimeRuler();
  }

  function onUp(ev) {
    document.removeEventListener('mousemove', onMove);
    document.removeEventListener('mouseup',   onUp);
    if (!dragged) {
      const pct = (ev.clientX - rect.left) / rect.width;
      seekTo(viewStart + pct * viewWindow);
    }
  }

  document.addEventListener('mousemove', onMove);
  document.addEventListener('mouseup',   onUp);
}

// Pan helper - shared by drag and wheel
function panView(deltaSeconds) {
  const dur = parseFloat(document.getElementById('playerDuration').value) || 60;
  viewStart = Math.max(0, Math.min(dur - viewWindow, viewStart + deltaSeconds));
  renderPlayerTimeline();
  renderBeatGrid();
  renderTimeRuler();
  updatePlayerScrubberThumb(dur);
}

// Seek helper
function seekTo(t) {
  const dur = parseFloat(document.getElementById('playerDuration').value) || 60;
  t = Math.max(0, Math.min(dur, t));
  if (ytPlayer && typeof ytPlayer.seekTo === 'function') ytPlayer.seekTo(t, true);
  updateCursor(t);
}

// Mousedown on track → drag to pan, click to seek
function onTrackMouseDown(e) {
  if (e.button !== 0) return;

  const track        = document.getElementById('playerTrack');
  const rect         = track.getBoundingClientRect();
  const startX       = e.clientX;
  const startView    = viewStart;
  const secPerPx     = viewWindow / rect.width;
  let   dragged      = false;

  function onMove(mv) {
    if (Math.abs(mv.clientX - startX) > 5) dragged = true;
    if (!dragged) return;
    // Negative delta because dragging right should move view left
    viewStart = Math.max(0, startView - (mv.clientX - startX) * secPerPx);
    const dur = parseFloat(document.getElementById('playerDuration').value) || 60;
    viewStart = Math.min(dur - viewWindow, viewStart);
    renderPlayerTimeline();
    renderBeatGrid();
    renderTimeRuler();
  }

  function onUp(ev) {
    document.removeEventListener('mousemove', onMove);
    document.removeEventListener('mouseup',   onUp);

    if (!dragged) {
      // Plain click → deselect + seek
      if (selectedKfIdx !== -1) {
        selectedKfIdx = -1;
        renderPlayerTimeline();
        updateSelectionHint();
      }
      const pct = (ev.clientX - rect.left) / rect.width;
      seekTo(viewStart + pct * viewWindow);
    }
  }

  document.addEventListener('mousemove', onMove);
  document.addEventListener('mouseup',   onUp);
}

// ============================================================
// Sync engine (polls every 100 ms)
// ============================================================
// RAF for smooth cursor (60 fps) - separate from BLE sync tick
let cursorRafId = null;

function startCursorRaf() {
  if (cursorRafId) return;
  function frame() {
    updateCursor(getPlayerCurrentTime());
    cursorRafId = requestAnimationFrame(frame);
  }
  cursorRafId = requestAnimationFrame(frame);
}

function stopCursorRaf() {
  if (cursorRafId) { cancelAnimationFrame(cursorRafId); cursorRafId = null; }
}

function startSyncTick() {
  if (syncTimer) return;
  lastSentKfIdx      = -1;
  lastSentBrightness = -1;
  syncTimer = setInterval(syncTick, 100);
}

function stopSyncTick() {
  if (syncTimer) { clearInterval(syncTimer); syncTimer = null; }
}

async function syncTick() {
  const t   = getPlayerCurrentTime();
  const dur = parseFloat(document.getElementById('playerDuration').value) || 60;

  // Auto-stop standalone
  if (!ytPlayer && _standalonePlaying && t >= dur) {
    _standaloneTime    = 0;
    _standaloneStart   = null;
    _standalonePlaying = false;
    stopSyncTick(); stopCursorRaf();
    const btn = document.getElementById('playPauseBtn');
    if (btn) btn.innerHTML = icon('play');
    updateCursor(0);
    return;
  }

  // Auto-scroll
  const ratio = (t - viewStart) / viewWindow;
  if (ratio > 0.75 || ratio < 0.1) {
    viewStart = Math.max(0, Math.min(dur - viewWindow, t - viewWindow * 0.25));
    renderPlayerTimeline(); renderBeatGrid(); renderTimeRuler();
  }

  document.getElementById('playerTimeDisplay').textContent = formatTime(t, true) + ' / ' + formatTime(dur, true);

  // Keyframe activo
  let activeIdx = -1;
  for (let i = 0; i < playerKeyframes.length; i++) {
    const kf = playerKeyframes[i];
    if (t >= kf.t - 0.05 && t < kf.t + (kf.duration ?? 2)) { activeIdx = i; break; }
  }

  // ── Keyframe change → envia cor e brilho base ────────────────
  if (activeIdx !== lastSentKfIdx) {
    lastSentKfIdx = activeIdx;
    if (activeIdx !== -1) {
      const kf = playerKeyframes[activeIdx];
      log(`▶ ${formatTime(t)} → mode ${kf.effectId} (${(kf.duration ?? 2).toFixed(1)}s)`, 'send');
      await sendPacket(0x15, [kf.effectId, 0x01]);
      // Brilho inicial imediato - evita flash antes do primeiro tick de animação
      if (kf.animation === 'fade-in') {
        await sendPacket(0x13, [0]);
        lastSentBrightness = 0;
      } else if (kf.animation === 'fade-out') {
        await sendPacket(0x13, [kf.brightness ?? 10]);
        lastSentBrightness = kf.brightness ?? 10;
      } else if (!kf.animation && kf.brightness !== undefined) {
        await sendPacket(0x13, [kf.brightness]);
        lastSentBrightness = kf.brightness;
      }
      updateEffectHighlight(kf.effectId);
    } else {
      log(`${formatTime(t)} → light off (gap)`, 'info');
      await sendPacket(0x12, []);
    }
  }

  if (activeIdx !== -1) {
    // ── Animações (flicker / wave) ──────────────────────────────
    const kf = playerKeyframes[activeIdx];
    if (animIsAdjustable(kf)) {
      const bright = animBrightness(kf, t - kf.t);
      if (bright !== lastSentBrightness) {
        lastSentBrightness = bright;
        await sendPacket(0x13, [bright]);
      }
    } else if (kf.animation === 'fade-out' || kf.animation === 'fade-in') {
      const progress = Math.max(0, Math.min(1, (t - kf.t) / (kf.duration ?? 2)));
      const base     = kf.brightness ?? 10;
      const bright   = Math.round(base * (kf.animation === 'fade-out' ? 1 - progress : progress));
      if (bright !== lastSentBrightness) {
        lastSentBrightness = bright;
        await sendPacket(0x13, [bright]);
      }
    }
  }
}

function updateCursor(t) {
  if (t === undefined || t === null) t = getPlayerCurrentTime();
  const pct = Math.max(0, Math.min(100, ((t - viewStart) / viewWindow) * 100));
  const cursor = document.getElementById('playerCursor');
  if (cursor) cursor.style.left = pct + '%';
  updatePlayerScrubberCursor(t);
  const dur = parseFloat(document.getElementById('playerDuration')?.value) || 60;
  const td = document.getElementById('playerTimeDisplay');
  if (td) td.textContent = formatTime(t, true) + ' / ' + formatTime(dur, true);
}

// ============================================================
// Color bar builder (28 segments)
// ============================================================
function buildPlayerColorBar() {
  const bar = document.getElementById('playerColorBar');
  if (!bar) return;
  bar.innerHTML = '';
  EFFECTS_BY_HUE.forEach(ef => {
    const seg = document.createElement('div');
    seg.className = 'player-seg';
    seg.dataset.id = ef.id;
    seg.style.cssText = `flex:1;background:${ef.color};opacity:0.52;`;
    seg.title = `${ef.id}: ${effectName(ef.id)}`;
    seg.addEventListener('click', () => selectPlayerEffect(ef.id));
    bar.appendChild(seg);
  });
}

function selectPlayerEffect(id) {
  // If a keyframe is selected, edit its color instead of sending to lightstick
  if (selectedKfIdx !== -1 && playerKeyframes[selectedKfIdx]) {
    playerKeyframes[selectedKfIdx].effectId = id;
    log(`Keyframe #${selectedKfIdx + 1} → mode ${id} (${EFFECTS[id]?.name})`, 'info');
    renderPlayerTimeline();
    updateEffectHighlight(id);
    updateSelectionHint();
    return;
  }

  // Normal mode - send to lightstick
  currentEffect = id;
  updateEffectHighlight(id);
  const nameEl = document.getElementById('playerColorName');
  if (nameEl) nameEl.textContent = `${t('ctrl_mode_lbl')} ${id} · ${effectName(id)}`;
  sendPacket(0x15, [id, 0x01]);
  log(`Color → mode ${id} (${EFFECTS[id]?.name})`, 'send');
}

// ============================================================
// Brightness bar
// ============================================================
let playerBrightness = 8;

function onPlayerBrightnessClick(e) {
  const bar  = document.getElementById('playerBrightnessBar');
  const rect = bar.getBoundingClientRect();
  const pct  = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
  const level = Math.round(pct * 10);
  _setBrightnessBar(level);

  // Se o menu de contexto está aberto para um keyframe, edita esse keyframe
  const kfIdx = (_ctxIsKf && _ctxKfIdx !== -1) ? _ctxKfIdx : selectedKfIdx;
  if (kfIdx !== -1 && playerKeyframes[kfIdx]) {
    // Aplica ao keyframe (sem enviar BLE agora)
    playerKeyframes[kfIdx].brightness = level;
    log(`Keyframe #${kfIdx + 1} brightness → ${level}`, 'info');
    updateSelectionHint();
  } else {
    // Controlo live
    playerBrightness = level;
    sendPacket(0x13, [playerBrightness]);
  }
}

// ============================================================
// Import / Export keyframes (JSON)
// ============================================================
function exportKf() {
  const videoUrl = document.getElementById('ytUrl')?.value?.trim() || '';
  const dur      = parseFloat(document.getElementById('playerDuration')?.value) || 60;
  const payload  = {
    videoUrl,
    keyframes:  playerKeyframes,
    bpm:        bpm || 0,
    beatOffset: beatOffset || 0,
    duration:   dur,
  };
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const a    = document.createElement('a');
  a.href     = URL.createObjectURL(blob);
  // Use a sanitised video URL as filename if possible
  const slug = videoUrl ? extractVideoId(videoUrl) || 'timeline' : 'timeline';
  a.download = `lightstick-${slug}.json`;
  a.click();
}

function importKf() {
  const input    = document.createElement('input');
  input.type     = 'file';
  input.accept   = '.json,application/json';
  input.onchange = async () => {
    try {
      const text = await input.files[0].text();
      const data = JSON.parse(text);

      // Support both old format (plain array) and new format (object with videoUrl)
      let kfs, videoUrl = '', dur = 60, importedBpm = 0, importedOffset = 0;
      if (Array.isArray(data)) {
        kfs = data;
      } else {
        kfs            = data.keyframes  || [];
        videoUrl       = data.videoUrl   || '';
        dur            = data.duration   || 60;
        importedBpm    = data.bpm        || 0;
        importedOffset = data.beatOffset || 0;
      }

      // Add default duration for old-format keyframes that don't have it
      playerKeyframes = kfs
        .filter(k => isKfLike(k) && typeof k.effectId === 'number')
        .map(cleanKf);
      playerKeyframes.sort((a, b) => a.t - b.t);
      recalcKfDurations(); // clip to edges ao importar

      // Restore duration
      const durInput = document.getElementById('playerDuration');
      if (durInput && dur) durInput.value = dur;

      // Restore BPM
      if (importedBpm) {
        bpm        = importedBpm;
        beatOffset = importedOffset;
        const bpmInput = document.getElementById('bpmInput');
        if (bpmInput) bpmInput.value = Math.round(bpm);
      }

      // Restore video URL and load video
      if (videoUrl) {
        const urlInput = document.getElementById('ytUrl');
        if (urlInput) urlInput.value = videoUrl;
        loadVideo();
      }

      renderPlayerTimeline();
      renderBeatGrid();
      renderTimeRuler();
      log(`Importado: ${playerKeyframes.length} keyframes${videoUrl ? ' + vídeo' : ''}`, 'info');
    } catch(e) {
      siteAlert((typeof t === 'function' ? t('player_import_error') : 'Import error: ') + e.message);
    }
  };
  input.click();
}

// ============================================================
// Beat grid - tap tempo
// ============================================================
let bpm        = 0;
let beatOffset = 0;   // video time (s) of the first tap
let tapTimes   = [];  // wall-clock timestamps of taps (performance.now() / 1000)
const MAX_TAPS = 8;

function tapBeat() {
  const wallNow  = performance.now() / 1000;
  const videoNow = ytPlayer ? ytPlayer.getCurrentTime() : 0;

  // Flash the button
  const btn = document.getElementById('tapBtn');
  btn.classList.add('tap-flash');
  setTimeout(() => btn.classList.remove('tap-flash'), 120);

  if (tapTimes.length === 0) {
    // First tap - record offset and wait for more
    beatOffset = videoNow;
    tapTimes.push(wallNow);
    document.getElementById('bpmInput').placeholder = '…';
    return;
  }

  // Reset if more than 3 s since last tap (user restarted)
  if (wallNow - tapTimes[tapTimes.length - 1] > 3) {
    tapTimes   = [wallNow];
    beatOffset = videoNow;
    document.getElementById('bpmInput').placeholder = '…';
    return;
  }

  tapTimes.push(wallNow);
  if (tapTimes.length > MAX_TAPS + 1) tapTimes.shift();

  // Average interval over all recorded taps
  const intervals = [];
  for (let i = 1; i < tapTimes.length; i++)
    intervals.push(tapTimes[i] - tapTimes[i - 1]);
  const avg = intervals.reduce((a, b) => a + b, 0) / intervals.length;
  bpm = 60 / avg;

  document.getElementById('bpmInput').value     = Math.round(bpm);
  document.getElementById('bpmInput').placeholder = '–';
  renderBeatGrid();
}

function onBpmInput(val) {
  const v = parseFloat(val);
  if (v >= 40 && v <= 300) { bpm = v; renderBeatGrid(); }
}

function clearBeats() {
  bpm = 0; beatOffset = 0; tapTimes = [];
  document.getElementById('bpmInput').value = '';
  document.getElementById('bpmInput').placeholder = '–';
  renderBeatGrid();
}

function renderBeatGrid() {
  const track = document.getElementById('playerTrack');
  if (!track) return;
  track.querySelectorAll('.player-beat').forEach(el => el.remove());
  if (bpm < 40) return;

  const beatInterval = 60 / bpm;
  const viewEnd      = viewStart + viewWindow;
  const phase        = ((beatOffset % beatInterval) + beatInterval) % beatInterval;

  // First beat at or before viewStart
  let t       = phase + Math.floor((viewStart - phase) / beatInterval) * beatInterval;
  let beatNum = Math.round((t - phase) / beatInterval);

  while (t <= viewEnd) {
    if (t >= viewStart) {
      const pct       = ((t - viewStart) / viewWindow) * 100;
      const isMeasure = beatNum % 4 === 0;
      const line = document.createElement('div');
      line.className = 'player-beat';
      line.style.cssText =
        `position:absolute;top:0;height:100%;left:${pct}%;` +
        `width:${isMeasure ? '2px' : '1px'};` +
        `background:rgba(var(--ink),${isMeasure ? '0.6' : '0.25'});` +
        `pointer-events:none;z-index:1;transform:translateX(-50%);`;
      track.appendChild(line);
    }
    t += beatInterval;
    beatNum++;
  }
}

// ============================================================
// Zoom & time ruler
// ============================================================
function setZoom(seconds) {
  viewWindow = seconds;
  document.querySelectorAll('.zoom-btn').forEach(b => {
    const active = parseInt(b.dataset.zoom) === seconds;
    b.classList.toggle('btn-primary', active);
    b.classList.toggle('btn-ghost',   !active);
  });
  renderPlayerTimeline();
  renderBeatGrid();
  renderTimeRuler();
  updatePlayerScrubberThumb();
}

// Extra class for a ruler label near an edge, so its text is not cut off
function rulerEdgeClass(pct) {
  return pct < 6 ? ' ruler-label-start' : pct > 94 ? ' ruler-label-end' : '';
}

function renderTimeRuler() {
  const ruler = document.getElementById('playerRuler');
  if (!ruler) return;
  ruler.innerHTML = '';
  const viewEnd   = viewStart + viewWindow;
  // Pick label interval so we get ~5-7 labels
  const steps     = [0.5, 1, 2, 5, 10, 15, 30, 60];
  const step      = steps.find(s => viewWindow / s <= 7) || 60;
  let t = Math.ceil(viewStart / step) * step;
  while (t <= viewEnd) {
    const pct = ((t - viewStart) / viewWindow) * 100;
    const lbl = document.createElement('div');
    lbl.className   = 'ruler-label' + rulerEdgeClass(pct);
    lbl.style.left  = pct + '%';
    lbl.textContent = formatTime(t);
    ruler.appendChild(lbl);
    t += step;
  }
}

// ============================================================
// UI helpers (not provided by app.js on this page)
// ============================================================
function toggleSection(bodyId, toggleEl) {
  const body = document.getElementById(bodyId);
  if (!body) return;
  body.classList.toggle('hidden');
  const icon = toggleEl ? toggleEl.querySelector('.toggle-icon') : null;
  if (icon) icon.textContent = body.classList.contains('hidden') ? '▼' : '▲';
}

// ============================================================
// Scrubber - full-song mini-map
// ============================================================
function renderPlayerScrubber() {
  const track = document.getElementById('playerScrubberTrack');
  if (!track) return;
  track.innerHTML = '';
  const dur = parseFloat(document.getElementById('playerDuration')?.value) || 60;

  // Color keyframes
  playerKeyframes.forEach(kf => {
    const leftPct  = ((kf.t / dur) * 100).toFixed(3);
    const widthPct = (((kf.duration ?? 2) / dur) * 100).toFixed(3);
    const color    = EFFECTS[kf.effectId]?.color ?? '#8b5cf6';
    const seg      = document.createElement('div');
    seg.className  = 'player-scrubber-seg';
    seg.style.cssText = `position:absolute;left:${leftPct}%;width:${widthPct}%;background:${color};top:0;bottom:0;`;
    track.appendChild(seg);
  });

  updatePlayerScrubberThumb(dur);
}

function updatePlayerScrubberThumb(dur) {
  const thumb = document.getElementById('playerScrubberThumb');
  if (!thumb) return;
  if (!dur) dur = parseFloat(document.getElementById('playerDuration')?.value) || 60;
  thumb.style.left  = ((viewStart / dur) * 100)  + '%';
  thumb.style.width = ((viewWindow / dur) * 100) + '%';
}

function updatePlayerScrubberCursor(t) {
  const cursor = document.getElementById('playerScrubberCursor');
  if (!cursor) return;
  const dur = parseFloat(document.getElementById('playerDuration')?.value) || 60;
  cursor.style.left = ((t / dur) * 100) + '%';
}

function initPlayerScrubberDrag() {
  const scrubber = document.getElementById('playerScrubber');
  const thumb    = document.getElementById('playerScrubberThumb');
  if (!scrubber || !thumb) return;

  // Drag thumb → pan the zoomed view
  thumb.addEventListener('mousedown', ev => {
    ev.preventDefault();
    ev.stopPropagation();
    const startX    = ev.clientX;
    const startView = viewStart;
    const dur       = parseFloat(document.getElementById('playerDuration')?.value) || 60;
    const rect      = scrubber.getBoundingClientRect();
    const secPerPx  = dur / rect.width;

    function onMove(mv) {
      const dx = mv.clientX - startX;
      viewStart = Math.max(0, Math.min(dur - viewWindow, startView + dx * secPerPx));
      renderPlayerTimeline();
      renderBeatGrid();
      renderTimeRuler();
      updatePlayerScrubberThumb(dur);
    }
    function onUp() {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup',   onUp);
    }
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup',   onUp);
  });

  // Click on track → jump view + seek video
  scrubber.addEventListener('click', ev => {
    if (ev.target === thumb) return;
    const dur  = parseFloat(document.getElementById('playerDuration')?.value) || 60;
    const rect = scrubber.getBoundingClientRect();
    const pct  = (ev.clientX - rect.left) / rect.width;
    const t    = pct * dur;
    viewStart  = Math.max(0, Math.min(dur - viewWindow, t - viewWindow / 2));
    seekTo(t);
    renderPlayerTimeline();
    renderBeatGrid();
    renderTimeRuler();
    updatePlayerScrubberThumb(dur);
  });
}

// ============================================================
// Context Menu
// ============================================================
let _ctxTime = 0;

function showContextMenu(x, y, timeAtClick) {
  _ctxTime = timeAtClick;
  const menu = document.getElementById('playerContextMenu');
  if (!menu) return;
  menu.style.display = 'block';
  document.body.classList.add('ctx-menu-open'); // hides the Bluetooth fab, which would cover the menu
  const vw = window.innerWidth, vh = window.innerHeight;
  // Usa a altura real do menu (depois de torná-lo visível) para o clamp
  const mh = menu.offsetHeight || 220;
  menu.style.left = Math.max(8, Math.min(x + 2, vw - (menu.offsetWidth || 190) - 8)) + 'px';
  menu.style.top  = Math.min(y + 2, vh - mh - 8) + 'px';
  _clampContextMenu();
}

function studioFileMenuClose() {
  const m = document.getElementById('studioFileMenu');
  if (m) m.open = false;
}

function hideContextMenu() {
  const menu = document.getElementById('playerContextMenu');
  if (menu) menu.style.display = 'none';
  document.body.classList.remove('ctx-menu-open');
}

function onTrackContextMenu(e) {
  e.preventDefault();
  const track = document.getElementById('playerTrack');
  const rect  = track.getBoundingClientRect();
  const pct   = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
  _ctxTime    = viewStart + pct * viewWindow;
  _ctxIsKf    = false;
  _ctxKfIdx   = -1;
  _updateContextMenuItems('track');
  showContextMenu(e.clientX, e.clientY, _ctxTime);
}

// Mostra/esconde os itens do menu consoante o contexto (track / keyframe)
// mode: 'track' | 'kf'
function _updateContextMenuItems(mode) {
  // suporta chamadas antigas com true/false (true = kf, false = track)
  if (mode === true)  mode = 'kf';
  if (mode === false) mode = 'track';
  document.getElementById('ctx-track-items').style.display = mode === 'track' ? '' : 'none';
  document.getElementById('ctx-kf-items').style.display    = mode === 'kf'    ? '' : 'none';
}

// Ações do menu de keyframe
function ctxKfChangeColor() {
  hideContextMenu();
  showColorPicker(true); // true = editar cor de kf existente
}

// Opens the segment menu (right-click, or long-press on a phone)
function _openKfMenu(idx, x, y) {
  const kf = playerKeyframes[idx];
  if (!kf) return;
  _ctxKfIdx = idx; _ctxIsKf = true;
  _ctxTime  = kf.t; // para caso de mudar cor via picker
  _updateContextMenuItems(true);
  _setBrightnessBar(kf.brightness ?? playerBrightness);
  _syncCtxAnim();
  showContextMenu(x, y, kf.t);
}

// Marks the segment's animation in the menu and shows the Wave/Flicker settings
function _syncCtxAnim() {
  const kf = playerKeyframes[_ctxKfIdx];
  if (!kf) return;
  document.querySelectorAll('#ctx-kf-items [data-anim]').forEach(b => {
    b.classList.toggle('ctx-menu-item-active', (b.dataset.anim || undefined) === kf.animation);
  });
  const adj  = animIsAdjustable(kf);
  const opts = document.getElementById('ctxAnimOpts');
  const row  = document.getElementById('ctxBrightRow');
  if (opts) opts.style.display = adj ? '' : 'none';
  if (row)  row.style.display  = adj ? 'none' : '';
  if (!adj) return;
  const speeds = kf.animation === 'flicker' ? ANIM_SPEEDS.filter(s => s <= ANIM_SPEEDS_FLICKER_MAX) : ANIM_SPEEDS;
  const sp  = document.getElementById('ctxAnimSpeed');
  const idx = Math.max(0, speeds.indexOf(kf.animSpeed ?? 1));
  sp.max   = speeds.length - 1;
  sp.value = idx;
  document.getElementById('ctxAnimSpeedVal').textContent = _fmtSpeed(speeds[idx]);
  document.getElementById('ctxAnimMin').value = kf.animMin ?? 0;
  document.getElementById('ctxAnimMinVal').textContent = kf.animMin ?? 0;
  document.getElementById('ctxAnimMax').value = kf.brightness ?? 10;
  document.getElementById('ctxAnimMaxVal').textContent = kf.brightness ?? 10;
}

// Keeps the open menu inside the window (it grows when the settings appear)
function _clampContextMenu() {
  const menu = document.getElementById('playerContextMenu');
  if (!menu || menu.style.display === 'none') return;
  const w = menu.offsetWidth, h = menu.offsetHeight;
  const left = parseFloat(menu.style.left) || 0, top = parseFloat(menu.style.top) || 0;
  menu.style.left = Math.max(8, Math.min(left, window.innerWidth  - w - 8)) + 'px';
  menu.style.top  = Math.max(8, Math.min(top,  window.innerHeight - h - 8)) + 'px';
}

function ctxKfSetAnimation(type) {
  const kf = playerKeyframes[_ctxKfIdx];
  if (_ctxKfIdx === -1 || !kf) { hideContextMenu(); return; }
  kf.animation = type || undefined;
  if (!animIsAdjustable(kf)) { delete kf.animSpeed; delete kf.animMin; }
  else if (kf.animation === 'flicker' && (kf.animSpeed ?? 1) > ANIM_SPEEDS_FLICKER_MAX) kf.animSpeed = ANIM_SPEEDS_FLICKER_MAX;
  log(`Keyframe #${_ctxKfIdx + 1} → ${type || 'solid'}`, 'info');
  renderPlayerTimeline();
  if (selectedKfIdx === _ctxKfIdx) updateSelectionHint();
  // Wave / Flicker: keep the menu open so their settings can be adjusted
  if (animIsAdjustable(kf)) { _syncCtxAnim(); _clampContextMenu(); }
  else hideContextMenu();
}

// Wave / Flicker settings: kind = 'speed' (slider index) | 'min' | 'max' (0-10)
function ctxAnimOpt(kind, value) {
  const kf = playerKeyframes[_ctxKfIdx];
  if (!animIsAdjustable(kf)) return;
  const v = Number(value);
  if (kind === 'speed') {
    const speeds = kf.animation === 'flicker' ? ANIM_SPEEDS.filter(s => s <= ANIM_SPEEDS_FLICKER_MAX) : ANIM_SPEEDS;
    kf.animSpeed = speeds[v] ?? 1;
  } else if (kind === 'min') {
    kf.animMin = v;
    if ((kf.brightness ?? 10) < v) kf.brightness = v;
  } else if (kind === 'max') {
    kf.brightness = v;
    if ((kf.animMin ?? 0) > v) kf.animMin = v;
  }
  if (kf.animSpeed === 1) delete kf.animSpeed;
  if (kf.animMin === 0)   delete kf.animMin;
  _syncCtxAnim();
  renderPlayerTimeline();
  if (selectedKfIdx === _ctxKfIdx) updateSelectionHint();
}

function ctxKfDelete() {
  hideContextMenu();
  if (_ctxKfIdx !== -1) { removePlayerKf(_ctxKfIdx); _ctxKfIdx = -1; }
}

// ============================================================
// Color Picker
// ============================================================
// editExisting=true → muda a cor do keyframe _ctxKfIdx
// editExisting=false → adiciona novo keyframe em _ctxTime
function showColorPicker(editExisting = false) {
  hideContextMenu();
  const grid = document.getElementById('colorPickerGrid');
  if (!grid) return;
  grid.innerHTML = '';
  const title = document.getElementById('colorPickerTitle');
  if (title) title.innerHTML = iconText('palette', t(editExisting ? 'ctx_change_color' : 'cp_choose'));
  EFFECTS_BY_HUE.forEach(ef => {
    const i = ef.id;
    const sw = document.createElement('button');
    sw.className        = 'color-swatch';
    sw.style.background = ef.color;
    sw.title            = effectName(ef.id);
    if (editExisting && _ctxKfIdx !== -1 && playerKeyframes[_ctxKfIdx]) {
      sw.onclick = () => {
        playerKeyframes[_ctxKfIdx].effectId = i;
        log(`Keyframe #${_ctxKfIdx + 1} → mode ${i} (${ef.name})`, 'info');
        renderPlayerTimeline();
        if (selectedKfIdx === _ctxKfIdx) { updateEffectHighlight(i); updateSelectionHint(); }
        hideColorPicker();
      };
    } else {
      sw.onclick = () => {
        const dur = bpm > 0 ? parseFloat((60 / bpm).toFixed(2)) : 2;
        addPlayerKf(_ctxTime, i, dur);
        hideColorPicker();
      };
    }
    grid.appendChild(sw);
  });
  document.getElementById('colorPickerOverlay').style.display = 'flex';
}

function hideColorPicker() {
  document.getElementById('colorPickerOverlay').style.display = 'none';
}

// ============================================================
// Mobile editor helpers
// ============================================================
function mobileAddColor() {
  _ctxTime  = getPlayerCurrentTime();
  _ctxIsKf  = false;
  _ctxKfIdx = -1;
  showColorPicker(false);
}

function mobileKfColor() {
  if (selectedKfIdx === -1) return;
  _ctxKfIdx = selectedKfIdx;
  _ctxIsKf  = true;
  _ctxTime  = playerKeyframes[selectedKfIdx]?.t ?? 0;
  showColorPicker(true);
}

function mobileKfCycleAnim() {
  if (selectedKfIdx === -1 || !playerKeyframes[selectedKfIdx]) return;
  const kf    = playerKeyframes[selectedKfIdx];
  const order = [undefined, 'flicker', 'wave', 'fade-out', 'fade-in'];
  const cur   = order.indexOf(kf.animation);
  kf.animation = order[(cur + 1) % order.length];
  renderPlayerTimeline();
  updateSelectionHint();
}

function mobileKfDelete() {
  if (selectedKfIdx === -1) return;
  removePlayerKf(selectedKfIdx);
}

// ============================================================
// Init
// ============================================================
document.addEventListener('DOMContentLoaded', () => {
  // _pendingTimelineId is set by _studioEnter in app-router.js (SPA mode)
  // or can still be set from URL params when opened standalone
  if (!window._pendingTimelineId) {
    window._pendingTimelineId = new URLSearchParams(location.search).get('tl') || null;
  }

  buildPlayerColorBar();
  updateEffectHighlight(0);
  renderPlayerTimeline();
  renderPlayerScrubber();
  renderTimeRuler();
  initPlayerScrubberDrag();

  // Close context menu (and the File menu) when clicking anywhere outside it
  document.addEventListener('click', e => {
    const menu = document.getElementById('playerContextMenu');
    if (menu && !menu.contains(e.target)) hideContextMenu();
    const file = document.getElementById('studioFileMenu');
    if (file && file.open && !file.contains(e.target)) file.open = false;
  });

  // File menu: the list opens towards the side with room (on phones the
  // button can be at either end of a row, depending on width and language)
  const fileMenu = document.getElementById('studioFileMenu');
  if (fileMenu) fileMenu.addEventListener('toggle', () => {
    if (!fileMenu.open) return;
    const list = fileMenu.querySelector('.peb-menu-list');
    const btn  = fileMenu.getBoundingClientRect();
    list.style.left = list.style.right = '';
    const roomRight = window.innerWidth - btn.left - 8;
    if (list.offsetWidth > btn.right - 8 && list.offsetWidth <= roomRight) { list.style.left = '0'; list.style.right = 'auto'; }
  });

  // YouTube IFrame API is loaded by the HTML page (app.html or player.html)

  // Long-press on track (mobile) → context menu at touch position
  {
    const track = document.getElementById('playerTrack');
    track.addEventListener('touchstart', e => {
      if (e.touches.length !== 1) return;
      const touch0    = e.touches[0];
      const startX    = touch0.clientX;
      const startView = viewStart;
      const rect      = track.getBoundingClientRect();
      const secPerPx  = viewWindow / rect.width;
      let   panned    = false;

      // Long-press → context menu at touch position
      const lpTimer = setTimeout(() => {
        if (panned) return;
        const pct   = Math.max(0, Math.min(1, (touch0.clientX - rect.left) / rect.width));
        _ctxTime    = viewStart + pct * viewWindow;
        _ctxIsKf    = false;
        _ctxKfIdx   = -1;
        _updateContextMenuItems('track');
        showContextMenu(touch0.clientX, touch0.clientY, _ctxTime);
      }, 500);

      function onMove(mv) {
        const t  = mv.touches[0];
        const dx = t.clientX - startX;
        if (Math.abs(dx) > 8) {
          if (!panned) { panned = true; clearTimeout(lpTimer); }
          const dur = parseFloat(document.getElementById('playerDuration').value) || 60;
          viewStart = Math.max(0, Math.min(dur - viewWindow, startView - dx * secPerPx));
          renderPlayerTimeline();
          renderBeatGrid();
          renderTimeRuler();
        }
      }
      function onEnd(ev) {
        clearTimeout(lpTimer);
        track.removeEventListener('touchmove',   onMove);
        track.removeEventListener('touchend',    onEnd);
        track.removeEventListener('touchcancel', onEnd);
        if (!panned) {
          // Plain tap → deselect + seek
          const ct = ev.changedTouches[0];
          if (selectedKfIdx !== -1) { selectedKfIdx = -1; renderPlayerTimeline(); updateSelectionHint(); }
          seekTo(viewStart + Math.max(0, Math.min(1, (ct.clientX - rect.left) / rect.width)) * viewWindow);
        }
      }
      track.addEventListener('touchmove',   onMove, { passive: true });
      track.addEventListener('touchend',    onEnd,  { passive: true });
      track.addEventListener('touchcancel', onEnd,  { passive: true });
    }, { passive: true });
  }

  // Touch on ruler → pan (drag) or seek (tap)
  {
    const ruler = document.getElementById('playerRuler');
    ruler.addEventListener('touchstart', e => {
      if (e.touches.length !== 1) return;
      const touch0    = e.touches[0];
      const startX    = touch0.clientX;
      const startView = viewStart;
      const rect      = ruler.getBoundingClientRect();
      const secPerPx  = viewWindow / rect.width;
      let   panned    = false;

      function onMove(mv) {
        const dx = mv.touches[0].clientX - startX;
        if (Math.abs(dx) > 4) {
          panned = true;
          const dur = parseFloat(document.getElementById('playerDuration').value) || 60;
          viewStart = Math.max(0, Math.min(dur - viewWindow, startView - dx * secPerPx));
          renderPlayerTimeline();
          renderBeatGrid();
          renderTimeRuler();
        }
      }
      function onEnd(ev) {
        ruler.removeEventListener('touchmove',   onMove);
        ruler.removeEventListener('touchend',    onEnd);
        ruler.removeEventListener('touchcancel', onEnd);
        if (!panned) {
          const ct = ev.changedTouches[0];
          seekTo(viewStart + Math.max(0, Math.min(1, (ct.clientX - rect.left) / rect.width)) * viewWindow);
        }
      }
      ruler.addEventListener('touchmove',   onMove, { passive: true });
      ruler.addEventListener('touchend',    onEnd,  { passive: true });
      ruler.addEventListener('touchcancel', onEnd,  { passive: true });
    }, { passive: true });
  }

  // Mouse wheel on track → horizontal scroll
  document.getElementById('playerTrack').addEventListener('wheel', e => {
    e.preventDefault();
    // deltaX for trackpad horizontal swipe, deltaY for mouse wheel
    const delta = e.deltaX !== 0 ? e.deltaX : e.deltaY;
    panView(delta * 0.003 * viewWindow);
  }, { passive: false });

  // Allow pressing Enter in URL field
  document.getElementById('ytUrl').addEventListener('keydown', e => {
    if (e.key === 'Enter') loadVideo();
  });

  // Keyboard shortcuts: Space, Delete, Ctrl+C, Ctrl+V
  document.addEventListener('keydown', e => {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    // Only while the studio is active (or standalone player.html, which has no SPA)
    if (typeof SPA !== 'undefined' && SPA.current && SPA.current() !== 'studio') return;

    // Space - play/pause the video
    if (e.key === ' ' || e.code === 'Space') {
      e.preventDefault();
      toggleVideoPlay();
      return;
    }

    // Ctrl+C - copy selected keyframes
    if ((e.ctrlKey || e.metaKey) && e.key === 'c') {
      const indices = _selectedKfSet.size > 0
        ? [..._selectedKfSet].sort((a, b) => playerKeyframes[a].t - playerKeyframes[b].t)
        : (selectedKfIdx !== -1 ? [selectedKfIdx] : []);
      if (!indices.length) return;
      const firstT   = playerKeyframes[indices[0]].t;
      _clipboard.kfs = indices.map(i => {
        const kf = playerKeyframes[i];
        const { t: kfT, ...rest } = kf;
        return { ...rest, duration: kf.duration ?? 2, relOffset: kfT - firstT };
      });
      log(`Copiado ${_clipboard.kfs.length} segmento(s)`, 'info');
      return;
    }

    // Ctrl+V - paste at playhead
    if ((e.ctrlKey || e.metaKey) && e.key === 'v') {
      if (!_clipboard.kfs.length) return;
      const baseT = getPlayerCurrentTime();
      _clipboard.kfs.forEach(entry => {
        const { relOffset, ...rest } = entry;
        playerKeyframes.push({ ...rest, t: baseT + relOffset });
      });
      playerKeyframes.sort((a, b) => a.t - b.t);
      // Select pasted kfs
      _selectedKfSet.clear();
      _clipboard.kfs.forEach(entry => {
        const t = baseT + entry.relOffset;
        const i = playerKeyframes.findIndex(k => k.t === t && k.effectId === entry.effectId);
        if (i !== -1) _selectedKfSet.add(i);
      });
      selectedKfIdx = _selectedKfSet.size > 0 ? [..._selectedKfSet][0] : -1;
      renderPlayerTimeline();
      renderPlayerScrubber();
      updateSelectionHint();
      log(`Colado ${_clipboard.kfs.length} segmento(s)`, 'info');
      return;
    }

    // Delete / Backspace - remove selected
    if (e.key !== 'Delete' && e.key !== 'Backspace') return;
    if (_selectedKfSet.size > 1) {
      e.preventDefault();
      const toDelete = [..._selectedKfSet].sort((a, b) => b - a); // high→low to keep indices valid
      toDelete.forEach(i => playerKeyframes.splice(i, 1));
      _selectedKfSet.clear();
      selectedKfIdx = -1;
      renderPlayerTimeline();
      renderPlayerScrubber();
      updateSelectionHint();
    } else if (selectedKfIdx !== -1) {
      e.preventDefault();
      removePlayerKf(selectedKfIdx);
    }
  });
});

// ── Standalone mode fallbacks (player.html without app-router.js) ─
if (typeof SPA === 'undefined') {
  if (typeof log === 'undefined') {
    window.log = function(msg, type) {
      const box = document.getElementById('playerLog');
      if (!box) return;
      const d = document.createElement('div');
      d.className = 'log-line log-' + (type || 'info');
      const now = new Date();
      const ts = now.getMinutes().toString().padStart(2,'0') + ':' + now.getSeconds().toString().padStart(2,'0');
      d.textContent = '[' + ts + '] ' + msg;
      box.prepend(d);
      while (box.children.length > 40) box.removeChild(box.lastChild);
    };
  }
  if (typeof setStatus === 'undefined') {
    window.setStatus = function(state, text) {
      const dot = document.getElementById('statusDot');
      const txt = document.getElementById('statusText');
      if (dot) dot.className = 'status-dot' + (state ? ' status-' + state : '');
      if (txt) txt.textContent = text || 'Not connected';
    };
  }
  if (typeof delay === 'undefined') {
    window.delay = function(ms) { return new Promise(function(r) { setTimeout(r, ms); }); };
  }
}
