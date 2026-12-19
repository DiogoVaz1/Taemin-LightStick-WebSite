// ============================================================
// viewer.js - Visualizador de Lightshows (modo leitura)
//
// FUNÇÃO:
//   Carrega um lightshow do Firestore e sincroniza as cores do
//   lightstick com o vídeo do YouTube em tempo real.
//
// FLUXO PRINCIPAL:
//   1. loadViewerShow(user, tlId) - carrega dados do Firestore
//   2. initViewerYT(videoUrl)    - cria o player do YouTube
//   3. vpTogglePlay()            - play/pause
//   4. startViewerSync()         - timer a 100ms → viewerSyncTick()
//   5. viewerSyncTick()          - encontra o keyframe activo e envia cor ao lightstick
//
// SINCRONIZAÇÃO BLE:
//   A cada 100ms, verifica qual keyframe está activo com base no
//   tempo actual do YouTube player. Quando muda de keyframe,
//   envia sendPacket(0x15, [effectId, 0x01]) ao lightstick.
// ============================================================

// ── Estado do viewer ──────────────────────────────────────────
let viewerKeyframes        = [];   // [{t, effectId, duration}] - cues de luz do lightshow
let viewerFades            = [];   // [{t, effectId, duration}] - fade-outs do lightshow
let viewerDuration         = 60;   // duração total em segundos
let vpViewStart            = 0;    // segundo inicial da janela de zoom visível
let vpViewWindow           = 15;   // quantos segundos a barra de zoom mostra
let viewerYTPlayer         = null; // instância do YouTube IFrame Player
let viewerRAF              = null; // requestAnimationFrame handle (para a UI)
let viewerSyncTimer        = null; // setInterval handle (para sincronização BLE)
let viewerLastKfIdx        = -1;   // índice do último keyframe enviado ao lightstick
let viewerLastFadeBright   = -1;   // brilho actual enviado durante um fade (-1 = nenhum fade activo)
let viewerPlaying          = false; // true quando o vídeo está a tocar

// ── Callback de autenticação ──────────────────────────────────
// Chamado pelo router quando o Firebase resolve o estado de login.
// Posts de comunidade não precisam de auth - já foram tratados por _viewerEnter().
function _viewerOnAuthReady(user) {
  // Se é um post de comunidade, já foi carregado em _viewerEnter - não fazer nada
  const postId = SPA.params().post;
  if (postId) return;

  // Lightshow próprio - precisa de auth
  const tlId = SPA.params().tl;
  if (!tlId) { showViewerError(t('viewer_no_show')); return; }
  if (!user) { showViewerError(t('viewer_login_req')); return; }
  loadViewerShow(user, tlId);
}

// ── Carregar lightshow do Firestore ───────────────────────────
async function loadViewerShow(user, id) {
  // Para qualquer reprodução anterior antes de carregar o novo
  stopViewerSync();
  stopViewerRAF();
  viewerLastKfIdx      = -1;
  viewerLastFadeBright = -1;
  viewerFades          = [];
  vpViewStart          = 0;

  try {
    // Lê o documento do Firestore
    const doc = await firebase.firestore()
      .collection('users').doc(user.uid)
      .collection('timelines').doc(id).get();

    if (!doc.exists) { showViewerError('Lightshow não encontrado.'); return; }

    const data = { id: doc.id, ...doc.data() };

    // Processa e ordena os keyframes por tempo (preserva brightness e animation)
    viewerKeyframes = (data.keyframes || [])
      .filter(isKfLike).map(cleanKf)
      .sort((a, b) => a.t - b.t);

    // Processa e ordena os fades por tempo (preserva type: 'in'|'out')
    viewerFades = (data.fades || [])
      .filter(f => Number.isFinite(f.t) && Number.isInteger(f.effectId) && f.effectId >= 0 && f.effectId < EFFECT_COUNT && Number.isFinite(f.duration))
      .map(f => ({ ...f, type: f.type || 'out' }))
      .sort((a, b) => a.t - b.t);

    viewerDuration  = data.duration || 60;
    vpViewWindow    = Math.min(15, viewerDuration); // janela máxima de 15s

    // Actualiza a interface
    document.getElementById('viewerTitle').textContent = data.title || 'LightShow';
    document.title = `${data.title || 'LightShow'} - LightStickWaves`;
    document.getElementById('vpTotalTime').textContent = formatTime(viewerDuration);
    document.getElementById('vpCurrentTime').textContent = formatTime(0);
    document.getElementById('vpPlayBtn').innerHTML = icon('play');

    // ── Barra de metadados ────────────────────────────────────
    // Mostra criador, duração, número de cues e data de actualização
    const creator = user.displayName
      ? user.displayName
      : (user.email ? '@' + user.email.split('@')[0] : '-');
    const updAt   = data.updatedAt?.toDate?.() ?? new Date();
    const updStr  = updAt.toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' });
    const cueCount = (data.keyframes?.length ?? 0);
    document.getElementById('viewerMetaCreator').textContent = creator;
    document.getElementById('viewerMetaDuration').textContent = formatTime(viewerDuration);
    document.getElementById('viewerMetaCues').textContent    = cueCount;
    document.getElementById('viewerMetaUpdated').textContent = updStr;

    // ── Botão Editar ──────────────────────────────────────────
    // Redireciona para o studio com o ID deste lightshow
    const editBtn = document.getElementById('viewerEditBtn');
    if (editBtn) {
      editBtn.href = '#';
      editBtn.onclick = (e) => { e.preventDefault(); SPA.navigate('studio', { tl: id }); };
      editBtn.style.display = '';
    }

    // ── Botão Público/Privado ─────────────────────────────────
    // Só visível para o dono (que é sempre o utilizador actual neste fluxo)
    _viewerSetVisibilityBtn(data.isPublic || false);
    document.getElementById('viewerVisibilityBtn').style.display = '';

    // ── Like ──────────────────────────────────────────────────
    // Only when the show is public (it has a post in the Community)
    _viewerLoadOwnLike(id, (data.isPublic && data.communityPostId) || null);

    // Mostra o conteúdo e esconde o loading
    document.getElementById('viewerLoading').style.display = 'none';
    document.getElementById('viewerContent').style.display = '';

    // Actualiza o URL com o ID do lightshow
    SPA.setParam('tl', id);

    // Renderiza a barra de zoom e o scrubber
    renderViewerTrack();
    renderVpRuler();
    renderVpScrubber();
    initScrubberDrag();
    _initVpRulerTouch();

    // ── YouTube Player ────────────────────────────────────────
    if (data.videoUrl) {
      if (_ytPlayerAlive()) {
        // Player ainda ligado ao DOM - troca o vídeo sem recriar
        viewerYTPlayer.cueVideoById(extractVideoId(data.videoUrl));
      } else {
        // Iframe desligado (SPA re-render) ou player nunca criado - recriar
        _destroyYTPlayer();
        initViewerYT(data.videoUrl);
      }
    } else {
      document.getElementById('viewerYTPlaceholder').style.display = '';
    }

  } catch(e) {
    showViewerError('Erro ao carregar: ' + e.message);
  }
}

// ── Dupla pista: cores (topo) + fades (baixo) ─────────────────
// Replica visualmente a timeline do studio mas em modo leitura.
// Zona superior (player-band): keyframes coloridos
// Zona inferior (player-fade-band): fades com gradiente cor→transparente
// A janela visível vai de vpViewStart até vpViewStart + vpViewWindow.
function renderViewerTrack() {
  const track = document.getElementById('vpTrack');
  if (!track) return;

  track.querySelectorAll('.player-band, .player-fade-band').forEach(el => el.remove());

  const viewEnd = vpViewStart + vpViewWindow;

  // ── Banda de cores (zona superior) ───────────────────────────
  viewerKeyframes.forEach(kf => {
    const dur = kf.duration ?? 2;
    const s   = Math.max(kf.t, vpViewStart);
    const e   = Math.min(kf.t + dur, viewEnd);
    if (s >= viewEnd || e <= vpViewStart) return;

    const leftPct  = ((s - vpViewStart) / vpViewWindow) * 100;
    const widthPct = ((e - s) / vpViewWindow) * 100;
    const color    = EFFECTS[kf.effectId]?.color ?? '#8b5cf6';

    const band = document.createElement('div');
    band.className = 'player-band';
    band.style.cssText = `left:${leftPct.toFixed(3)}%;width:${widthPct.toFixed(3)}%;background:${color};cursor:default;`;
    band.title = formatTime(kf.t) + ' · ' + dur.toFixed(1) + 's · ' + effectName(kf.effectId);

    // Animação visual (flicker / wave)
    if (kf.animation) band.classList.add('player-band-anim-' + kf.animation);

    // Badge de animação + brilho (só se o brilho estiver explicitamente definido)
    const label     = bandBadgeText(kf);
    if (label) {
      const badge = document.createElement('span');
      badge.className   = 'band-brightness-badge';
      badge.innerHTML   = label;
      band.appendChild(badge);
    }

    track.appendChild(band);
  });

  // ── Banda de fades (zona inferior) ───────────────────────────
  viewerFades.forEach(fade => {
    const s = Math.max(fade.t, vpViewStart);
    const e = Math.min(fade.t + fade.duration, viewEnd);
    if (s >= viewEnd || e <= vpViewStart) return;

    const leftPct  = ((s - vpViewStart) / vpViewWindow) * 100;
    const widthPct = ((e - s) / vpViewWindow) * 100;
    const color    = EFFECTS[fade.effectId]?.color ?? '#8b5cf6';
    const isFadeIn = fade.type === 'in';

    const band = document.createElement('div');
    band.className = 'player-fade-band' + (isFadeIn ? ' player-fade-band-in' : '');
    band.style.cssText = `left:${leftPct.toFixed(3)}%;width:${widthPct.toFixed(3)}%;cursor:default;` +
      `background:${isFadeIn ? `linear-gradient(to right,transparent,${color})` : `linear-gradient(to right,${color},transparent)`};`;
    band.title = `Fade ${isFadeIn ? 'In' : 'Out'} @ ` + formatTime(fade.t) + ' · ' + fade.duration.toFixed(1) + 's · ' + effectName(fade.effectId);
    track.appendChild(band);
  });
}

// ── Régua de tempo ────────────────────────────────────────────
// Mostra marcadores de tempo acima da dupla pista.
function renderVpRuler() {
  const ruler = document.getElementById('vpRuler');
  if (!ruler) return;
  ruler.innerHTML = '';
  const viewEnd = vpViewStart + vpViewWindow;
  const steps   = [0.5, 1, 2, 5, 10, 15, 30, 60];
  const step    = steps.find(s => vpViewWindow / s <= 7) || 60;
  let t = Math.ceil(vpViewStart / step) * step;
  while (t <= viewEnd + 0.01) {
    const pct = ((t - vpViewStart) / vpViewWindow) * 100;
    const lbl = document.createElement('div');
    lbl.className   = 'ruler-label' + rulerEdgeClass(pct);
    lbl.style.left  = pct + '%';
    lbl.textContent = formatTime(t);
    ruler.appendChild(lbl);
    t += step;
  }
}

// Clicar na pista salta o vídeo para esse tempo
function vpTrackClick(ev) {
  if (!viewerYTPlayer || typeof viewerYTPlayer.seekTo !== 'function') return;
  const track = document.getElementById('vpTrack');
  if (!track) return;
  const rect = track.getBoundingClientRect();
  const pct  = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
  const t    = vpViewStart + pct * vpViewWindow;
  viewerYTPlayer.seekTo(t, true);
  movePlayhead(t);
}

// ── Scrubber (mini-mapa da música completa) ───────────────────
// Mostra todos os keyframes em escala da duração total.
// O polegar (thumb) indica a posição da janela de zoom.
function renderVpScrubber() {
  const track = document.getElementById('vpScrubberTrack');
  if (!track || !viewerDuration) return;
  track.innerHTML = '';

  // ── Keyframes ─────────────────────────────────────────────────
  viewerKeyframes.forEach(kf => {
    const leftPct  = (kf.t / viewerDuration * 100).toFixed(3);
    const widthPct = ((kf.duration ?? 2) / viewerDuration * 100).toFixed(3);
    const color    = EFFECTS[kf.effectId]?.color ?? '#8b5cf6';
    const seg      = document.createElement('div');
    seg.className     = 'vp-scrubber-seg';
    seg.style.cssText = `position:absolute;left:${leftPct}%;width:${widthPct}%;background:${color};top:0;bottom:0;`;
    track.appendChild(seg);
  });

  // ── Fades: gradiente cor → preto no mini-mapa ─────────────────
  viewerFades.forEach(fade => {
    const leftPct  = (fade.t / viewerDuration * 100).toFixed(3);
    const widthPct = (fade.duration / viewerDuration * 100).toFixed(3);
    const color    = EFFECTS[fade.effectId]?.color ?? '#8b5cf6';
    const el       = document.createElement('div');
    el.className     = 'vp-scrubber-fade';
    el.style.cssText = `position:absolute;left:${leftPct}%;width:${widthPct}%;` +
                       `background:linear-gradient(to right,${color},#000);top:0;bottom:0;opacity:0.85;z-index:2;`;
    track.appendChild(el);
  });

  updateScrubberThumb();
}

// Actualiza a posição do polegar do scrubber
function updateScrubberThumb() {
  const thumb = document.getElementById('vpScrubberThumb');
  if (!thumb || !viewerDuration) return;
  const leftPct  = (vpViewStart / viewerDuration) * 100;
  const widthPct = (vpViewWindow / viewerDuration) * 100;
  thumb.style.left  = leftPct  + '%';
  thumb.style.width = widthPct + '%';
}

// Arrasto do polegar do scrubber para navegar na música
function initScrubberDrag() {
  const scrubber = document.getElementById('vpScrubber');
  const thumb    = document.getElementById('vpScrubberThumb');
  if (!scrubber || !thumb) return;

  // ── Mouse drag ─────────────────────────────────────────────
  thumb.addEventListener('mousedown', ev => {
    ev.preventDefault();
    const startX    = ev.clientX;
    const startView = vpViewStart;
    const rect      = scrubber.getBoundingClientRect();
    const secPerPx  = viewerDuration / rect.width;

    function onMove(mv) {
      const dx = mv.clientX - startX;
      vpViewStart = Math.max(0, Math.min(viewerDuration - vpViewWindow, startView + dx * secPerPx));
      renderViewerTrack();
      renderVpRuler();
      updateScrubberThumb();
    }
    function onUp() {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    }
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  });

  // ── Touch drag (mobile) ─────────────────────────────────────
  thumb.addEventListener('touchstart', ev => {
    ev.preventDefault();
    const startX    = ev.touches[0].clientX;
    const startView = vpViewStart;
    const rect      = scrubber.getBoundingClientRect();
    const secPerPx  = viewerDuration / rect.width;

    function onMove(mv) {
      const dx = mv.touches[0].clientX - startX;
      vpViewStart = Math.max(0, Math.min(viewerDuration - vpViewWindow, startView + dx * secPerPx));
      renderViewerTrack();
      renderVpRuler();
      updateScrubberThumb();
    }
    function onEnd() {
      document.removeEventListener('touchmove', onMove);
      document.removeEventListener('touchend', onEnd);
    }
    document.addEventListener('touchmove', onMove, { passive: false });
    document.addEventListener('touchend', onEnd);
  }, { passive: false });

  // Clique no scrubber (fora do thumb) → salta para essa posição
  scrubber.addEventListener('click', ev => {
    if (ev.target === thumb) return;
    const rect = scrubber.getBoundingClientRect();
    const pct  = (ev.clientX - rect.left) / rect.width;
    const t    = pct * viewerDuration;
    vpViewStart = Math.max(0, Math.min(viewerDuration - vpViewWindow, t - vpViewWindow / 2));
    renderViewerTrack();
    renderVpRuler();
    updateScrubberThumb();
    // Salta o vídeo para o centro da nova janela
    if (viewerYTPlayer && typeof viewerYTPlayer.seekTo === 'function') {
      viewerYTPlayer.seekTo(t, true);
    }
  });
}

// ── YouTube Player ────────────────────────────────────────────
// Cria o player do YouTube usando a IFrame API.
// O player é criado no elemento #viewerYTFrame.
function initViewerYT(url) {
  const videoId = extractVideoId(url);
  if (!videoId) return;
  document.getElementById('viewerYTPlaceholder').style.display = 'none';

  function createPlayer() {
    viewerYTPlayer = new YT.Player('viewerYTFrame', {
      videoId,
      playerVars: { autoplay: 0, controls: 1, rel: 0, modestbranding: 1 },
      events: {
        onReady: (e) => {
          // Quando o player está pronto, actualiza a duração com o valor real do vídeo
          const dur = e.target.getDuration();
          if (dur && dur > 0) {
            viewerDuration = dur;
            vpViewWindow   = Math.min(vpViewWindow, dur);
            document.getElementById('vpTotalTime').textContent = formatTime(dur);
            renderViewerTrack();
    renderVpRuler();
            renderVpScrubber();
          }
        },
        onStateChange: (e) => {
          // Detecta play/pause/stop e inicia/para a sincronização BLE
          viewerPlaying = e.data === YT.PlayerState.PLAYING;
          document.getElementById('vpPlayBtn').innerHTML = icon(viewerPlaying ? 'pause' : 'play');
          if (viewerPlaying) { startViewerSync(); startViewerRAF(); }
          else               { stopViewerSync();  stopViewerRAF();  }
        }
      }
    });
  }

  // YT API pode já estar carregada ou não
  if (window.YT && YT.Player) {
    createPlayer();
  } else {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { if (prev) prev(); createPlayer(); };
  }
}

// ── Controlos de reprodução ───────────────────────────────────
function vpTogglePlay() {
  if (!viewerYTPlayer) return;
  if (viewerPlaying) viewerYTPlayer.pauseVideo();
  else               viewerYTPlayer.playVideo();
}

function vpStop() {
  if (!viewerYTPlayer) return;
  viewerYTPlayer.pauseVideo();
  viewerYTPlayer.seekTo(0, true);
  vpViewStart = 0;
  renderViewerTrack();
  renderVpRuler();
  updateScrubberThumb();
  movePlayhead(0);
  document.getElementById('vpPlayBtn').innerHTML = icon('play');
  document.getElementById('vpCurrentTime').textContent = formatTime(0);
}

// ── Sincronização BLE (100ms) ─────────────────────────────────
// A cada 100ms verifica qual keyframe está activo e, se mudou,
// envia o novo efeito ao lightstick via BLE.
let _vWasFading = false;

function startViewerSync() {
  if (viewerSyncTimer) return;
  viewerLastKfIdx      = -1;
  viewerLastFadeBright = -1;
  _vWasFading          = false;
  viewerSyncTimer = setInterval(viewerSyncTick, 100);
}

function stopViewerSync() {
  if (viewerSyncTimer) { clearInterval(viewerSyncTimer); viewerSyncTimer = null; }
  // Se havia um fade activo, restaura o brilho ao máximo
  if (viewerLastFadeBright !== -1) {
    viewerLastFadeBright = -1;
    if (typeof sendPacket === 'function') sendPacket(0x13, [10]);
  }
}

async function viewerSyncTick() {
  if (!viewerYTPlayer || typeof viewerYTPlayer.getCurrentTime !== 'function') return;
  const t = viewerYTPlayer.getCurrentTime();
  const sp = typeof sendPacket === 'function';

  let activeIdx = -1;
  for (let i = 0; i < viewerKeyframes.length; i++) {
    const kf = viewerKeyframes[i];
    if (t >= kf.t - 0.05 && t < kf.t + (kf.duration ?? 2)) { activeIdx = i; break; }
  }

  let activeFade = null;
  for (const fade of viewerFades) {
    if (t >= fade.t && t < fade.t + fade.duration) { activeFade = fade; break; }
  }

  // ── Keyframe change ───────────────────────────────────────────
  if (activeIdx !== viewerLastKfIdx) {
    viewerLastKfIdx = activeIdx;
    if (activeIdx !== -1 && sp) {
      const kf = viewerKeyframes[activeIdx];
      await sendPacket(0x15, [kf.effectId, 0x01]);
      if (kf.animation === 'fade-in') {
        await sendPacket(0x13, [0]);
        viewerLastFadeBright = 0;
      } else if (kf.animation === 'fade-out') {
        await sendPacket(0x13, [kf.brightness ?? 10]);
        viewerLastFadeBright = kf.brightness ?? 10;
      } else if (!kf.animation && kf.brightness !== undefined) {
        await sendPacket(0x13, [kf.brightness]);
        viewerLastFadeBright = kf.brightness;
      }
    } else if (activeIdx === -1 && !activeFade && sp) {
      await sendPacket(0x12, []);
    }
  }

  // ── Fades ─────────────────────────────────────────────────────
  if (activeFade) {
    _vWasFading = true;
    const progress   = Math.max(0, Math.min(1, (t - activeFade.t) / activeFade.duration));
    const isFadeIn   = activeFade.type === 'in';
    const brightness = isFadeIn
      ? Math.min(10, Math.round(10 * progress))
      : Math.max(0,  Math.round(10 * (1 - progress)));
    if (brightness !== viewerLastFadeBright) {
      viewerLastFadeBright = brightness;
      if (progress < 0.12 && sp) {
        if (isFadeIn) await sendPacket(0x13, [0]);
        await sendPacket(0x15, [activeFade.effectId, 0x01]);
      }
      if (sp) await sendPacket(0x13, [brightness]);
    }
  } else if (_vWasFading) {
    _vWasFading          = false;
    viewerLastFadeBright = -1;
    if (sp) {
      if (activeIdx !== -1) {
        const kf = viewerKeyframes[activeIdx];
        await sendPacket(0x13, [kf.brightness ?? 10]);
      } else {
        await sendPacket(0x12, []);
      }
    }
  } else if (activeIdx !== -1 && !activeFade) {
    // ── Animações ──────────────────────────────────────────────
    const kf = viewerKeyframes[activeIdx];
    if (animIsAdjustable(kf) && sp) {
      const bright = animBrightness(kf, t - kf.t);
      if (bright !== viewerLastFadeBright) {
        viewerLastFadeBright = bright;
        await sendPacket(0x13, [bright]);
      }
    }
  }
}

// ── Loop de animação (RAF) ────────────────────────────────────
// Actualiza a interface visual (tempo, playhead) a cada frame.
// Usa requestAnimationFrame para suavidade (~60fps).
function startViewerRAF() {
  if (viewerRAF) cancelAnimationFrame(viewerRAF);
  function frame() { viewerTick(); viewerRAF = requestAnimationFrame(frame); }
  viewerRAF = requestAnimationFrame(frame);
}

function stopViewerRAF() {
  if (viewerRAF) { cancelAnimationFrame(viewerRAF); viewerRAF = null; }
}

function viewerTick() {
  if (!viewerYTPlayer || typeof viewerYTPlayer.getCurrentTime !== 'function') return;
  const t = viewerYTPlayer.getCurrentTime();

  // Actualiza o contador de tempo
  document.getElementById('vpCurrentTime').textContent = formatTime(t);

  // Auto-scroll da janela:
  // Se o cursor sair do intervalo [10%, 75%] da janela, recentra
  const ratio = (t - vpViewStart) / vpViewWindow;
  if (ratio > 0.75 || ratio < 0.1) {
    vpViewStart = Math.max(0, Math.min(viewerDuration - vpViewWindow, t - vpViewWindow * 0.25));
    renderViewerTrack();
    renderVpRuler();
    updateScrubberThumb();
  }

  // Move o playhead (linha vertical) na barra de zoom
  movePlayhead(t);
}

// Move o cursor vertical na pista para a posição de tempo t
function movePlayhead(t) {
  const cur = document.getElementById('vpCursor');
  if (!cur) return;
  const pct = ((t - vpViewStart) / vpViewWindow) * 100;
  if (pct < 0 || pct > 100) { cur.style.display = 'none'; return; }
  cur.style.display = '';
  cur.style.left    = pct + '%';
}

// ── Botão de visibilidade (Público/Privado) ───────────────────

// Actualiza o aspecto do botão de visibilidade
function _viewerSetVisibilityBtn(isPublic) {
  const btn = document.getElementById('viewerVisibilityBtn');
  if (!btn) return;
  btn.innerHTML   = iconText(isPublic ? 'globe' : 'lock', t(isPublic ? 'vis_public' : 'vis_private'));
  btn.title       = isPublic
    ? (typeof t === 'function' ? t('vis_public_tip')  : 'Public - click to make private')
    : (typeof t === 'function' ? t('vis_private_tip') : 'Private - click to make public');
  btn.className   = 'btn btn-sm vis-toggle-btn ' + (isPublic ? 'vis-public' : 'vis-private');
  btn.dataset.pub = isPublic ? '1' : '0';
}

// Alterna entre público e privado quando o botão é clicado
async function viewerToggleVisibility() {
  const btn      = document.getElementById('viewerVisibilityBtn');
  const tlId     = SPA.params().tl;
  if (!tlId || !btn) return;
  const isPublic = btn.dataset.pub === '1';
  btn.disabled   = true;
  try {
    await setShowVisibility(tlId, !isPublic); // definida em db.js
    _viewerSetVisibilityBtn(!isPublic);
    _viewerLoadOwnLike(tlId);
  } catch(e) { siteAlert(t('err_prefix') + e.message); }
  btn.disabled = false;
}

// ── Utilitários ───────────────────────────────────────────────

// Verifica se o player YouTube ainda está ligado ao DOM.
// Numa SPA, ao navegar para outro ecrã e voltar, o HTML é re-gerado e
// o iframe antigo fica desligado - é preciso recriar o player.
function _ytPlayerAlive() {
  if (!viewerYTPlayer) return false;
  try {
    const iframe = viewerYTPlayer.getIframe();
    return !!(iframe && document.body.contains(iframe));
  } catch(e) { return false; }
}

// Destrói o player YT se existir (para forçar recriação limpa)
function _destroyYTPlayer() {
  if (!viewerYTPlayer) return;
  try { viewerYTPlayer.destroy(); } catch(e) {}
  viewerYTPlayer = null;
}



// Mostra o estado de erro do viewer
function showViewerError(msg) {
  document.getElementById('viewerLoading').style.display = 'none';
  document.getElementById('viewerError').style.display  = '';
  document.getElementById('viewerErrorMsg').textContent = msg;
}

// ── Viewer de comunidade (post público, sem auth obrigatória) ──
//
// Carrega um post da colecção community/{postId}.
// Ao contrário de loadViewerShow(), este modo:
//   - Não requer autenticação para ver
//   - Mostra o botão de like em vez do botão de visibilidade
//   - Mostra o botão de editar só se o utilizador for o autor
async function loadCommunityViewerPost(postId) {
  stopViewerSync();
  stopViewerRAF();
  viewerLastKfIdx      = -1;
  viewerLastFadeBright = -1;
  viewerFades          = [];
  vpViewStart          = 0;

  // Garante que o UI está em estado de loading
  document.getElementById('viewerLoading').style.display = '';
  document.getElementById('viewerContent').style.display = 'none';
  document.getElementById('viewerError').style.display   = 'none';

  // Esconde botão de visibilidade (não aplicável em posts de comunidade)
  const visBtn = document.getElementById('viewerVisibilityBtn');
  if (visBtn) visBtn.style.display = 'none';

  try {
    const doc = await firebase.firestore().collection('community').doc(postId).get();
    if (!doc.exists) { showViewerError('Lightshow not found.'); return; }

    const data = { id: doc.id, ...doc.data() };

    // Processa keyframes (preserva brightness e animation)
    viewerKeyframes = (data.keyframes || [])
      .filter(isKfLike).map(cleanKf)
      .sort((a, b) => a.t - b.t);

    // Processa fades (preserva type: 'in'|'out')
    viewerFades = (data.fades || [])
      .filter(f => Number.isFinite(f.t) && Number.isInteger(f.effectId) && f.effectId >= 0 && f.effectId < EFFECT_COUNT && Number.isFinite(f.duration))
      .map(f => ({ ...f, type: f.type || 'out' }))
      .sort((a, b) => a.t - b.t);

    viewerDuration = data.duration || 60;
    vpViewWindow   = Math.min(15, viewerDuration);

    // Actualiza interface
    document.getElementById('viewerTitle').textContent      = data.title || 'LightShow';
    document.title                                          = `${data.title || 'LightShow'} - LightStickWaves`;
    document.getElementById('vpTotalTime').textContent      = formatTime(viewerDuration);
    document.getElementById('vpCurrentTime').textContent    = formatTime(0);
    document.getElementById('vpPlayBtn').innerHTML        = icon('play');

    // Barra de metadados
    const creator = data.authorName || '-';
    const updAt   = data.updatedAt?.toDate?.() ?? data.publishedAt?.toDate?.() ?? new Date();
    const updStr  = updAt.toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' });
    document.getElementById('viewerMetaCreator').textContent  = creator;
    document.getElementById('viewerMetaDuration').textContent = formatTime(viewerDuration);
    document.getElementById('viewerMetaCues').textContent     = data.keyframes?.length ?? 0;
    document.getElementById('viewerMetaUpdated').textContent  = updStr;

    // Botão Editar - só para o autor
    const editBtn = document.getElementById('viewerEditBtn');
    if (editBtn) {
      let _cu = null;
      try { _cu = firebase.auth().currentUser; } catch(e) {}
      if (_cu && _cu.uid === data.uid && data.tlId) {
        editBtn.href    = '#';
        editBtn.onclick = (e) => { e.preventDefault(); SPA.navigate('studio', { tl: data.tlId }); };
        editBtn.style.display = '';
      } else {
        editBtn.style.display = 'none';
      }
    }

    // Botão Like
    _viewerShowLikeBtn(postId, data.likesCount || 0);

    // Mostra conteúdo
    document.getElementById('viewerLoading').style.display = 'none';
    document.getElementById('viewerContent').style.display = '';

    // Persiste postId no URL (sem criar nova entrada no histórico)
    SPA.setParam('post', postId);

    renderViewerTrack();
    renderVpRuler();
    renderVpScrubber();
    initScrubberDrag();
    _initVpRulerTouch();

    // YouTube Player
    if (data.videoUrl) {
      if (_ytPlayerAlive()) {
        viewerYTPlayer.cueVideoById(extractVideoId(data.videoUrl));
      } else {
        _destroyYTPlayer();
        initViewerYT(data.videoUrl);
      }
    } else {
      document.getElementById('viewerYTPlaceholder').style.display = '';
    }

  } catch(e) {
    showViewerError('Error: ' + e.message);
  }
}

// ── Like no viewer (post de comunidade) ───────────────────────

// Actualiza o visual do botão de like no viewer
function _viewerSetLikeBtn(btn, liked, count) {
  btn.dataset.liked = liked ? '1' : '0';
  btn.dataset.count = count;
  btn.innerHTML     = icon('heart') + ' ' + count;
  btn.className     = 'btn btn-ghost btn-sm comm-like-btn viewer-like-btn' + (liked ? ' liked' : '');
  btn.title         = liked ? t('viewer_liked') : t('viewer_like');
}

// Shows the like button for a Community post with the user's like state.
// postId null hides it.
async function _viewerShowLikeBtn(postId, count) {
  const btn = document.getElementById('viewerLikeBtn');
  if (!btn) return;
  if (!postId) { btn.style.display = 'none'; delete btn.dataset.postId; return; }
  btn.dataset.postId = postId;
  let liked = false;
  let _cu = null;
  try { _cu = firebase.auth().currentUser; } catch(e) {}
  if (_cu) {
    try {
      const likeDoc = await firebase.firestore()
        .collection('users').doc(_cu.uid)
        .collection('communityLikes').doc(postId).get();
      liked = likeDoc.exists;
    } catch(e) {}
  }
  if (btn.dataset.postId !== postId) return; // another show was opened meanwhile
  _viewerSetLikeBtn(btn, liked, count || 0);
  btn.style.display = '';
}

// Like button for one of the user's own shows: shown only while the show is
// public. postId is the timeline's communityPostId (read again if not given,
// e.g. right after the visibility changed).
async function _viewerLoadOwnLike(tlId, postId) {
  const btn = document.getElementById('viewerLikeBtn');
  if (btn) { btn.style.display = 'none'; delete btn.dataset.postId; }
  try {
    const user = firebase.auth().currentUser;
    if (!user) return;
    if (postId === undefined) {
      const tlDoc = await firebase.firestore()
        .collection('users').doc(user.uid).collection('timelines').doc(tlId).get();
      postId = tlDoc.exists ? tlDoc.data().communityPostId : null;
    }
    if (!postId) return;
    const post = await firebase.firestore().collection('community').doc(postId).get();
    if (!post.exists || SPA.params().tl !== tlId) return;
    _viewerShowLikeBtn(postId, post.data().likesCount || 0);
  } catch(e) { /* no like button if it can't be read */ }
}

// Chamado pelo onclick do #viewerLikeBtn
async function viewerToggleLike() {
  const btn = document.getElementById('viewerLikeBtn');
  if (!btn) return;

  let _cu = null;
  try { _cu = firebase.auth().currentUser; } catch(e) {}
  if (!_cu) {
    if (await siteConfirm(t('comm_like_signin'), { okText: t('sign_in') })) openSignInModal();
    return;
  }

  const postId = btn.dataset.postId;
  const liked  = btn.dataset.liked === '1';
  const count  = parseInt(btn.dataset.count) || 0;

  btn.disabled = true;

  // Actualização optimista
  _viewerSetLikeBtn(btn, !liked, liked ? count - 1 : count + 1);

  try {
    const likeRef = firebase.firestore()
      .collection('users').doc(_cu.uid)
      .collection('communityLikes').doc(postId);
    const postRef = firebase.firestore().collection('community').doc(postId);

    // Like e contador no mesmo batch (as regras exigem os dois juntos)
    const batch = firebase.firestore().batch();
    if (liked) {
      batch.delete(likeRef);
      batch.update(postRef, { likesCount: firebase.firestore.FieldValue.increment(-1) });
    } else {
      batch.set(likeRef, { likedAt: firebase.firestore.FieldValue.serverTimestamp() });
      batch.update(postRef, { likesCount: firebase.firestore.FieldValue.increment(1) });
    }
    await batch.commit();
  } catch(e) {
    // Reverte em caso de erro
    _viewerSetLikeBtn(btn, liked, count);
    siteAlert(t('err_prefix') + e.message);
  }

  btn.disabled = false;
}

// ── Touch na régua do viewer (pan/seek) - init único ─────────
let _vpRulerTouchInited = false;
function _initVpRulerTouch() {
  if (_vpRulerTouchInited) return;
  _vpRulerTouchInited = true;
  const ruler = document.getElementById('vpRuler');
  if (!ruler) return;
  ruler.addEventListener('touchstart', e => {
    if (e.touches.length !== 1) return;
    const touch0    = e.touches[0];
    const startX    = touch0.clientX;
    const startView = vpViewStart;
    const rect      = ruler.getBoundingClientRect();
    const secPerPx  = vpViewWindow / rect.width;
    let   panned    = false;

    function onMove(mv) {
      const dx = mv.touches[0].clientX - startX;
      if (Math.abs(dx) > 4) {
        panned = true;
        vpViewStart = Math.max(0, Math.min(viewerDuration - vpViewWindow, startView - dx * secPerPx));
        renderViewerTrack();
        renderVpRuler();
        updateScrubberThumb();
      }
    }
    function onEnd(ev) {
      ruler.removeEventListener('touchmove',   onMove);
      ruler.removeEventListener('touchend',    onEnd);
      ruler.removeEventListener('touchcancel', onEnd);
      if (!panned && viewerYTPlayer && typeof viewerYTPlayer.seekTo === 'function') {
        const ct  = ev.changedTouches[0];
        const pct = Math.max(0, Math.min(1, (ct.clientX - rect.left) / rect.width));
        viewerYTPlayer.seekTo(vpViewStart + pct * vpViewWindow, true);
      }
    }
    ruler.addEventListener('touchmove',   onMove, { passive: true });
    ruler.addEventListener('touchend',    onEnd,  { passive: true });
    ruler.addEventListener('touchcancel', onEnd,  { passive: true });
  }, { passive: true });
}

// ── Régua arrastável (pan horizontal) ────────────────────────
function onVpRulerMouseDown(e) {
  if (e.button !== 0) return;
  const ruler     = document.getElementById('vpRuler');
  const rect      = ruler.getBoundingClientRect();
  const startX    = e.clientX;
  const startView = vpViewStart;
  const secPerPx  = vpViewWindow / rect.width;
  let   dragged   = false;

  function onMove(mv) {
    if (Math.abs(mv.clientX - startX) > 4) dragged = true;
    if (!dragged) return;
    vpViewStart = Math.max(0, Math.min(viewerDuration - vpViewWindow, startView - (mv.clientX - startX) * secPerPx));
    renderViewerTrack();
    renderVpRuler();
    updateScrubberThumb();
  }

  function onUp(ev) {
    document.removeEventListener('mousemove', onMove);
    document.removeEventListener('mouseup',   onUp);
    if (!dragged && viewerYTPlayer && typeof viewerYTPlayer.seekTo === 'function') {
      const pct = (ev.clientX - rect.left) / rect.width;
      viewerYTPlayer.seekTo(vpViewStart + pct * vpViewWindow, true);
    }
  }

  document.addEventListener('mousemove', onMove);
  document.addEventListener('mouseup',   onUp);
}

// ── Compatibilidade com modo standalone ───────────────────────
if (typeof SPA === 'undefined') {
  window.onAuthReady = _viewerOnAuthReady;
  if (typeof setStatus      === 'undefined') window.setStatus      = function(){};
  if (typeof log            === 'undefined') window.log            = function(){};
  if (typeof openManager    === 'undefined') window.openManager    = function(){};
  if (typeof closeManager   === 'undefined') window.closeManager   = function(){};
  if (typeof updateManagerUI=== 'undefined') window.updateManagerUI= function(){};
}
