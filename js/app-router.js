// ============================================================
// app-router.js - Roteador SPA (Single Page Application)
//
// PORQUÊ EXISTE:
//   O Bluetooth desconecta se a página recarregar.
//   A solução é ter tudo num único HTML e mostrar/esconder
//   secções com display:none / display:block - nunca há
//   navegação real entre páginas.
//
// COMO FUNCIONA:
//   1. SPA.init() - lê o URL (#home, #studio, etc.) e mostra a view certa
//   2. SPA.navigate('view', params) - muda de view sem recarregar
//   3. _onEnter / _onLeave - chamados ao entrar/sair de cada view
//   4. onAuthReady(user) - despacha o estado de login para a view activa
// ============================================================

const SPA = (() => {
  // Lista de todas as views disponíveis.
  // Cada uma corresponde a um elemento #view-{nome} no HTML.
  const VIEWS = ['home', 'lightshows', 'studio', 'viewer', 'controller', 'community', 'profile', 'about', 'help', 'terms', 'admin', 'tickets', 'lab', 'game', 'concerts'];

  let _current = null;  // view actualmente visível
  let _params  = {};    // parâmetros da view (ex: { tl: 'abc123' })

  // Parte do URL depois do #: a Home fica sem # (lightstickwaves.com/)
  function _hashFor(view) { return view === 'home' ? '' : view; }

  // ── Navegar para uma view ──────────────────────────────────
  // Chamado em qualquer sítio com: SPA.navigate('studio', { tl: id })
  // Nunca recarrega a página: a ligação Bluetooth mantém-se.
  // fromHistory = true quando vem dos botões Anterior/Seguinte do browser
  // (aí o URL já mudou, não se acrescenta outra entrada ao histórico).
  function navigate(view, params, fromHistory) {
    if (!VIEWS.includes(view)) view = 'lightshows'; // fallback seguro
    params = params || {};
    _params  = params;

    // Esconde TODAS as views e os seus nav bars
    VIEWS.forEach(v => {
      const el    = document.getElementById('view-' + v);
      const navEl = document.getElementById('nav-' + v);
      if (el)    el.style.display    = 'none';
      if (navEl) navEl.style.display = 'none';
    });

    // Mostra apenas a view de destino e o seu nav bar
    const target = document.getElementById('view-' + view);
    const navEl  = document.getElementById('nav-'  + view);
    if (target) target.style.display = 'block'; // 'block' e não '' porque o CSS tem display:none na classe
    if (navEl)  navEl.style.display  = '';

    const prev = _current;
    _current = view;

    // Marca o item activo na sidebar
    setSidebarActive(view);

    // Injeta o footer no #mainContent (exceto Studio e Viewer que são full-screen)
    _injectFooter(view);

    // Pausa o vídeo se o utilizador sair do studio ou viewer
    _onLeave(prev);

    // Actualiza o título da aba do browser
    const titles = { home: 'Home', lightshows: 'My Lightshows', viewer: 'Viewer', studio: 'LightShow Studio', controller: 'Controller', community: 'Community', lab: 'Lightstick Lab', game: 'Guess the Song', concerts: 'Concerts', tickets: 'Tickets', profile: 'Profile', about: 'About', help: 'Help', terms: 'Terms of Use' };
    document.title = 'LightStickWaves - ' + (titles[view] || 'LightStickWaves');

    // Actualiza o URL sem recarregar a página
    // Ex: /?tl=abc123#studio
    try {
      const url = new URL(location.href);
      url.hash = _hashFor(view);
      if (params.tl)   url.searchParams.set('tl',   params.tl);
      else             url.searchParams.delete('tl');
      if (params.post) url.searchParams.set('post', params.post);
      else             url.searchParams.delete('post');
      const state = { view: view, params: params };
      if (fromHistory) history.replaceState(state, '', url.toString());
      else             history.pushState(state, '', url.toString());
    } catch(e) {}

    _onEnter(view, params, prev);

    // Vercel Analytics - track SPA page view
    window.va?.('pageview', { path: '/' + view });
  }

  // ── Actualizar apenas os parâmetros do URL ─────────────────
  // Usado pelo viewer para guardar o ID do lightshow sem mudar de view.
  // Usa replaceState (não pushState) para não criar entrada no histórico.
  function setParam(key, value) {
    _params[key] = value;
    try {
      const url = new URL(location.href);
      if (value) url.searchParams.set(key, value);
      else       url.searchParams.delete(key);
      url.hash = _hashFor(_current || 'lightshows');
      history.replaceState({ view: _current, params: _params }, '', url.toString());
    } catch(e) {}
  }

  // ── Ao SAIR de uma view: pausa vídeos ─────────────────────
  // Evita que o YouTube continue a tocar em background quando
  // o utilizador muda para outra view.
  function _onLeave(prev) {
    if (prev === 'studio') {
      if (typeof hideContextMenu === 'function') hideContextMenu(); // or the Bluetooth fab stays hidden
      try { if (typeof ytPlayer !== 'undefined' && ytPlayer && ytPlayer.pauseVideo) ytPlayer.pauseVideo(); } catch(e) {}
    }
    if (prev === 'viewer') {
      try { if (typeof viewerYTPlayer !== 'undefined' && viewerYTPlayer && viewerYTPlayer.pauseVideo) viewerYTPlayer.pauseVideo(); } catch(e) {}
    }
    if (prev === 'admin') {
      if (typeof destroyAdmin === 'function') destroyAdmin();
    }
    if (prev === 'tickets') {
      if (typeof destroyTickets === 'function') destroyTickets();
    }
    if (prev === 'lab') {
      if (typeof _labLeave === 'function') _labLeave();
    }
    if (prev === 'game') {
      if (typeof _sgLeave === 'function') _sgLeave();
    }
  }

  // ── Ao ENTRAR numa view: inicializa o seu conteúdo ────────
  function _onEnter(view, params, prev) {
    if (view === 'home') {
      if (typeof _homeEnter   === 'function') _homeEnter();
    } else if (view === 'lightshows') {
      if (typeof _mlsEnter    === 'function') _mlsEnter();
    } else if (view === 'viewer') {
      if (typeof _viewerEnter === 'function') _viewerEnter(params.tl || null);
    } else if (view === 'studio') {
      if (typeof _studioEnter === 'function') _studioEnter(params.tl || null);
    } else if (view === 'controller') {
      if (typeof _ctrlEnter   === 'function') _ctrlEnter();
    } else if (view === 'community') {
      if (typeof _communityEnter === 'function') _communityEnter();
    } else if (view === 'profile') {
      if (typeof _profileEnter === 'function') _profileEnter();
    } else if (view === 'admin') {
      if (typeof initAdmin === 'function') initAdmin(currentUser);
    } else if (view === 'tickets') {
      if (typeof initTickets === 'function') initTickets();
    } else if (view === 'lab') {
      if (typeof _labEnter === 'function') _labEnter();
    } else if (view === 'game') {
      if (typeof _sgEnter === 'function') _sgEnter();
    } else if (view === 'concerts') {
      if (typeof _ccEnter === 'function') _ccEnter();
    }
  }

  // ── Footer global ──────────────────────────────────────────
  // Injeta o footer no #mainContent como último filho.
  // O mainContent é flex-column com min-height:100vh, por isso
  // o footer com margin-top:auto fica sempre colado ao fundo.
  function _injectFooter(view) {
    document.querySelectorAll('.site-footer').forEach(el => el.remove());
    if (view === 'studio' || view === 'viewer' || view === 'admin' || view === 'tickets') return;
    const mc = document.getElementById('mainContent');
    if (!mc) return;
    const f = document.createElement('footer');
    f.className = 'site-footer';
    f.innerHTML =
      '<div class="site-footer-links">' +
        '<button class="site-footer-btn" onclick="SPA.navigate(\'about\')" data-i18n="footer_about">' + t('footer_about') + '</button>' +
        '<span class="site-footer-sep">·</span>' +
        '<button class="site-footer-btn" onclick="SPA.navigate(\'help\')" data-i18n="footer_help">' + t('footer_help') + '</button>' +
        '<span class="site-footer-sep">·</span>' +
        '<button class="site-footer-btn" onclick="SPA.navigate(\'terms\')" data-i18n="footer_terms">' + t('footer_terms') + '</button>' +
        '<span class="site-footer-sep">·</span>' +
        '<button class="site-footer-btn" onclick="openFeedbackModal()" data-i18n="footer_feedback">' + t('footer_feedback') + '</button>' +
      '</div>' +
      '<div class="site-footer-copy">' +
        '<span data-i18n="footer_copy">' + t('footer_copy') + '</span> &middot; ' +
        '<a href="https://ko-fi.com/vazinho" target="_blank" rel="noopener" class="site-footer-kofi" data-i18n="sb_kofi">' + t('sb_kofi') + '</a>' +
      '</div>';
    mc.appendChild(f);
  }

  // ── Inicialização (chamado uma vez no DOMContentLoaded) ────
  function init() {
    // Lê a view do hash do URL (#studio, #viewer, etc.)
    const hash   = (location.hash || '').replace('#', '') || 'home';
    const params = {};
    // Lê parâmetros do URL (?tl=abc123 ou ?post=abc123)
    const tl     = new URLSearchParams(location.search).get('tl');
    const post   = new URLSearchParams(location.search).get('post');
    if (tl)   params.tl   = tl;
    if (post) params.post = post;

    _params  = params;
    _current = VIEWS.includes(hash) ? hash : 'lightshows';

    // Mostra só a view inicial, esconde as restantes
    VIEWS.forEach(v => {
      const el    = document.getElementById('view-' + v);
      const navEl = document.getElementById('nav-'  + v);
      const show  = (v === _current);
      if (el)    el.style.display    = show ? 'block' : 'none';
      if (navEl) navEl.style.display = show ? '' : 'none';
    });

    // Marca o item activo na sidebar
    setSidebarActive(_current);

    // Injeta o footer no carregamento inicial
    _injectFooter(_current);

    // Suporte para os botões Anterior/Seguinte do browser
    // A primeira entrada também guarda a view, para o Anterior voltar a ela
    try { history.replaceState({ view: _current, params: params }, '', location.href); } catch(e) {}
    // Chegou-se aqui: a marca anti-ciclo do app.html já não é precisa
    try { sessionStorage.removeItem('lsw-app-redirect'); } catch(e) {}
    window.addEventListener('popstate', function(e) {
      if (e.state && e.state.view) { navigate(e.state.view, e.state.params || {}, true); return; }
      // Sem estado: o URL mudou só no # (link /#game colado ou clicado na
      // mesma página). Lê a view do próprio URL. Um "#" sozinho não conta.
      if (/#$/.test(location.href)) return;
      const view = (location.hash || '').replace('#', '') || 'home';
      if (!VIEWS.includes(view)) return;
      const q = new URLSearchParams(location.search), p = {};
      if (q.get('tl'))   p.tl   = q.get('tl');
      if (q.get('post')) p.post = q.get('post');
      navigate(view, p, true);
    });

    _onEnter(_current, params, null);
  }

  function current() { return _current; }
  function params()  { return _params;  }

  // API pública do router
  return { navigate: navigate, init: init, current: current, params: params, setParam: setParam };
})();

// ============================================================
// setStatus - actualiza TODOS os indicadores BLE no site
//
// Chamado pelo ble.js quando o estado da ligação muda.
// Como temos múltiplas views com indicadores BLE, actualizamos
// todos ao mesmo tempo - só o da view activa é visível.
//
// Estados: 'connected' | 'connecting' | '' (desligado)
// ============================================================
function setStatus(state, text) {
  // Pontos de status (pequeno círculo colorido) - usam data-ble-dot
  document.querySelectorAll('[data-ble-dot]').forEach(function(el) {
    el.className = 'status-dot' + (state ? ' status-' + state : '');
  });

  // Textos de status - usam data-ble-text. text can be a function (re-run
  // when the language changes, see _refreshDynamicI18n)
  window._bleStatusText = text;
  _renderBleStatusText();

  // Botão flutuante BLE (FAB no canto inferior direito)
  var fab = document.getElementById('bleFab');
  if (fab) {
    fab.classList.remove('ble-connected', 'ble-connecting');
    if (state === 'connected')  fab.classList.add('ble-connected');   // pulsa roxo
    if (state === 'connecting') fab.classList.add('ble-connecting');  // pisca amarelo
  }

  // Status dot of the viewer (the text is a data-ble-text label)
  const vDot = document.getElementById('viewerStatusDot');
  if (vDot) {
    vDot.className = 'viewer-connect-status';
    if (state === 'connected')  vDot.classList.add('viewer-status-connected');
    if (state === 'connecting') vDot.classList.add('viewer-status-connecting');
  }
}

function _renderBleStatusText() {
  var txt = window._bleStatusText;
  if (typeof txt === 'function') txt = txt();
  var notConnected = (typeof t === 'function') ? t('ctrl_not_connected') : 'Not connected';
  document.querySelectorAll('[data-ble-text]').forEach(function(el) {
    el.textContent = txt || notConnected;
  });
}

// Texts written by JS instead of data-i18n. Called by applyI18n (i18n.js)
// after a language change, so nothing stays in the previous language.
function _refreshDynamicI18n() {
  _renderBleStatusText();
  var mode = t('ctrl_mode_lbl');
  document.querySelectorAll('#colorSegments .color-seg').forEach(function(s) {
    var id = +s.id.slice(3);
    s.title = mode + ' ' + id + ' - ' + effectName(id);
  });
  document.querySelectorAll('.player-seg[data-id]').forEach(function(s) {
    s.title = s.dataset.id + ': ' + effectName(+s.dataset.id);
  });
  var hm = document.getElementById('hueMode'), cn = document.getElementById('selectedColorName');
  if (hm && cn && /^\d+$/.test(hm.textContent)) cn.textContent = effectName(+hm.textContent);
  var scanBtn = document.getElementById('scanBtn');
  if (scanBtn && typeof scanRunning !== 'undefined') scanBtn.innerHTML = iconText(scanRunning ? 'square' : 'play', t(scanRunning ? 'ctrl_scan_stop' : 'ctrl_scan_start'));
  if (typeof updateManagerUI === 'function') updateManagerUI();
  if (typeof updateSelectionHint === 'function') updateSelectionHint();
  if (typeof renderPlayerTimeline === 'function' && SPA.current() === 'studio') renderPlayerTimeline();
  var visBtn = document.getElementById('studioVisibilityBtn');
  if (visBtn && visBtn.dataset.pub && typeof _studioSetVisibilityBtn === 'function') _studioSetVisibilityBtn(visBtn.dataset.pub === '1');
  var vVisBtn = document.getElementById('viewerVisibilityBtn');
  if (vVisBtn && vVisBtn.dataset.pub && typeof _viewerSetVisibilityBtn === 'function') _viewerSetVisibilityBtn(vVisBtn.dataset.pub === '1');
  var vLikeBtn = document.getElementById('viewerLikeBtn');
  if (vLikeBtn && vLikeBtn.dataset.liked && typeof _viewerSetLikeBtn === 'function') _viewerSetLikeBtn(vLikeBtn, vLikeBtn.dataset.liked === '1', vLikeBtn.dataset.count);
  if (typeof renderThemePanel === 'function') renderThemePanel();
  if (typeof _ccRender === 'function' && SPA.current() === 'concerts') _ccRender();
  if (SPA.current() === 'home') {
    if (typeof _ccRenderHome === 'function') _ccRenderHome();
    if (typeof _sgRenderHome === 'function') _sgRenderHome();
  }
}

// ============================================================
// log - escreve mensagens no painel de log da view activa
//
// No studio → #playerLog (últimas 40 mensagens, mais recente no topo)
// Noutras views → #logBox (scroll para baixo)
// ============================================================
function log(msg, type) {
  var view  = SPA.current();
  var boxId = (view === 'studio') ? 'playerLog' : 'logBox';
  var box   = document.getElementById(boxId);
  if (!box) return;

  var d = document.createElement('div');
  d.className = 'log-line log-' + (type || 'info');

  if (view === 'studio') {
    var now = new Date();
    var ts  = now.getMinutes().toString().padStart(2,'0') + ':' + now.getSeconds().toString().padStart(2,'0');
    d.textContent = '[' + ts + '] ' + msg;
    box.prepend(d); // mais recente no topo
    while (box.children.length > 40) box.removeChild(box.lastChild); // limite de 40 linhas
  } else {
    var time = new Date().toLocaleTimeString('en',{hour12:false,hour:'2-digit',minute:'2-digit',second:'2-digit'});
    d.textContent = '[' + time + '] ' + msg;
    box.appendChild(d);
    box.scrollTop = box.scrollHeight; // auto-scroll para baixo
  }
}

// ============================================================
// onAuthReady - dispatcher do estado de autenticação Firebase
//
// Chamado por auth.js quando o Firebase resolve o estado de login.
// Acontece ao carregar a página (pode demorar ~0.5s).
// Dependendo da view activa, despacha para a função correcta.
// ============================================================
function onAuthReady(user) {
  var view = SPA.current();
  if (view === 'home'       && typeof _homeOnAuthReady     === 'function') _homeOnAuthReady(user);
  if (view === 'lightshows' && typeof _mlsOnAuthReady      === 'function') _mlsOnAuthReady(user);
  if (view === 'studio'     && typeof _dbOnAuthReady       === 'function') _dbOnAuthReady(user);
  if (view === 'viewer'     && typeof _viewerOnAuthReady   === 'function') _viewerOnAuthReady(user);
  if (view === 'profile'    && typeof _profileOnAuthReady  === 'function') _profileOnAuthReady(user);
  if (view === 'game'       && typeof _sgOnAuthReady       === 'function') _sgOnAuthReady(user);
  if (view === 'tickets'    && typeof _ticketsOnAuthReady  === 'function') _ticketsOnAuthReady(user);
  // Community: when opened directly (#community) the first load ran before
  // Firebase was set up; reload now (also refreshes the user's likes)
  if (view === 'community'  && typeof loadCommunityFeed    === 'function') loadCommunityFeed();
  // controller não precisa de autenticação
}

// ============================================================
// Utilitários partilhados - usados em vários ficheiros
// ============================================================

// Espera N milissegundos (usado no handshake BLE)
function delay(ms) { return new Promise(function(r) { setTimeout(r, ms); }); }

// Referência para a colecção de timelines de um utilizador no Firestore
function getTimelinesRef(uid) {
  return firebase.firestore().collection('users').doc(uid).collection('timelines');
}

// Escapa caracteres HTML perigosos para evitar XSS
// Icon from img/icons.svg (Lucide, ISC). `name` must be a literal from the code, never user data.
// Drawn with currentColor, so it follows the text/theme colour (.icon in css/style.css).
function icon(name, cls) {
  return '<svg class="icon' + (cls ? ' ' + cls : '') + '" aria-hidden="true"><use href="/img/icons.svg#' + name + '"/></svg>';
}
// Icon + translated text for a button/label (the text is escaped), to assign to innerHTML.
function iconText(name, text) {
  return icon(name) + (text ? ' ' + escapeHtml(text) : '');
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g,'&amp;').replace(/</g,'&lt;')
    .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// ── Site dialogs (instead of the browser's alert / confirm / prompt) ──
// The browser popups show the site address (e.g. the Vercel preview URL)
// and cannot be styled. These follow the theme and the language.
//   siteAlert(msg)                          → Promise<void>
//   siteConfirm(msg, { okText, danger })    → Promise<boolean>
//   sitePrompt(msg, value, { okText })      → Promise<string|null> (null = cancelled)
// Usage: if (!(await siteConfirm(t('...')))) return;
function siteAlert(msg) {
  return _siteDialog({ msg: msg });
}
function siteConfirm(msg, opts) {
  opts = opts || {};
  return _siteDialog({ msg: msg, cancel: true, okText: opts.okText, danger: !!opts.danger });
}
function sitePrompt(msg, value, opts) {
  opts = opts || {};
  return _siteDialog({ msg: msg, cancel: true, okText: opts.okText, input: value == null ? '' : String(value) });
}

function _siteDialog(o) {
  var tr = function(k, fb) { return typeof t === 'function' ? t(k) : fb; };
  return new Promise(function(resolve) {
    var prevFocus = document.activeElement;
    var ov = document.createElement('div');
    ov.className = 'site-dialog-overlay';
    ov.innerHTML =
      '<div class="site-dialog" role="alertdialog" aria-modal="true" aria-describedby="siteDialogMsg">' +
        '<p class="site-dialog-msg" id="siteDialogMsg"></p>' +
        (o.input !== undefined ? '<input class="site-dialog-input" type="text" maxlength="120">' : '') +
        '<div class="site-dialog-actions">' +
          (o.cancel ? '<button type="button" class="btn btn-ghost site-dialog-cancel"></button>' : '') +
          '<button type="button" class="btn ' + (o.danger ? 'btn-danger' : 'btn-primary') + ' site-dialog-ok"></button>' +
        '</div>' +
      '</div>';
    ov.querySelector('.site-dialog-msg').textContent = String(o.msg == null ? '' : o.msg);
    var okBtn     = ov.querySelector('.site-dialog-ok');
    var cancelBtn = ov.querySelector('.site-dialog-cancel');
    var input     = ov.querySelector('.site-dialog-input');
    okBtn.textContent = o.okText || tr('dlg_ok', 'OK');
    if (cancelBtn) cancelBtn.textContent = tr('dlg_cancel', 'Cancel');
    if (input) input.value = o.input;

    function close(ok) {
      document.removeEventListener('keydown', onKey, true);
      ov.remove();
      if (prevFocus && prevFocus.focus) { try { prevFocus.focus(); } catch(e) {} }
      if (input)       resolve(ok ? input.value.trim() || null : null);
      else if (o.cancel) resolve(!!ok);
      else             resolve();
    }
    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(false); }
      else if (e.key === 'Enter' && (document.activeElement === input || document.activeElement === okBtn || !ov.contains(document.activeElement))) {
        e.preventDefault(); e.stopPropagation(); close(true);
      } else if (e.key === 'Tab') {
        // Keep the focus inside the dialog
        var f = [input, cancelBtn, okBtn].filter(Boolean);
        var i = f.indexOf(document.activeElement);
        e.preventDefault();
        f[(i + (e.shiftKey ? f.length - 1 : 1)) % f.length].focus();
      }
    }
    okBtn.addEventListener('click', function() { close(true); });
    if (cancelBtn) cancelBtn.addEventListener('click', function() { close(false); });
    ov.addEventListener('click', function(e) { if (e.target === ov) close(false); });
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(ov);
    if (input) { input.focus(); input.select(); }
    else if (o.danger && cancelBtn) cancelBtn.focus();  // Enter must not delete by accident
    else okBtn.focus();
  });
}

// Formata uma data como "2 min ago", "3h ago", etc.
function formatTimeAgo(date) {
  var diff = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diff < 60)    return typeof t === 'function' ? t('time_just_now') : 'just now';
  if (diff < 3600)  return Math.floor(diff / 60)  + ' ' + (typeof t === 'function' ? t('time_min_ago') : 'min ago');
  if (diff < 86400) return Math.floor(diff / 3600) + (typeof t === 'function' ? t('time_h_ago') : 'h ago');
  return Math.floor(diff / 86400) + (typeof t === 'function' ? t('time_d_ago') : 'd ago');
}

// Extrai o ID de vídeo de um URL do YouTube
// Ex: "https://youtube.com/watch?v=ABC123" → "ABC123"
// Only a real 11-character YouTube id is returned: the id is used in HTML
// (thumbnail <img src>), so anything else from a URL typed by another user
// could inject markup. Returns null when the URL has no valid id.
function extractVideoId(url) {
  if (!url) return null;
  var id = null;
  try {
    var u = new URL(url);
    if (u.hostname.includes('youtu.be')) id = u.pathname.slice(1);       // youtu.be/ABC123
    else if (u.searchParams.has('v'))    id = u.searchParams.get('v');    // ?v=ABC123
    else { var p = u.pathname.match(/^\/(?:shorts|embed|live)\/([^/?#]+)/); if (p) id = p[1]; } // /shorts/ABC123
  } catch(e) {}
  if (!id) { var m = String(url).match(/[?&]v=([^&#]+)/); id = m ? m[1] : null; }
  return (id && /^[A-Za-z0-9_-]{11}$/.test(id)) ? id : null;
}

// ============================================================
// Callbacks de entrada em cada view
// Chamados pelo router quando se navega para uma view.
// ============================================================

// Home: carrega preview dos lightshows do utilizador.
// Limpa o cache da preview de comunidade para buscar posts frescos a cada visita.
function _homeEnter() {
  var user = null;
  try { user = firebase.auth().currentUser; } catch(e) {}
  var commGrid = document.getElementById('homeCommunityGrid');
  if (commGrid) { commGrid.dataset.built = ''; commGrid.innerHTML = ''; }
  if (typeof _homeOnAuthReady === 'function') _homeOnAuthReady(user);
  if (typeof _ccRenderHome === 'function') _ccRenderHome();
  if (typeof _sgRenderHome === 'function') _sgRenderHome();
}

// Community: carrega o feed de lightshows públicos
function _communityEnter() {
  if (typeof loadCommunityFeed === 'function') loadCommunityFeed();
}

// My Lightshows: carrega a grid de lightshows ou mostra "faz login"
function _mlsEnter() {
  var user = null;
  try { user = firebase.auth().currentUser; } catch(e) {}
  if (!user) {
    if (typeof showState === 'function') showState('signIn');
  } else {
    if (typeof loadShows === 'function') loadShows();
  }
}

// Viewer: mostra loading e decide entre post de comunidade ou lightshow próprio.
//
// FLUXO:
//   - Se params.post está definido → é um post de comunidade (sem auth)
//   - Se params.tl está definido   → é lightshow próprio (precisa de auth)
//   - Se nenhum          → mostra erro "nenhum lightshow especificado"
//
// NOTA: Para lightshows próprios, não mostra erro de login imediatamente porque
// o Firebase pode ainda não ter resolvido o estado de auth (~0.5s).
// _viewerOnAuthReady() trata do erro de login se necessário.
function _viewerEnter(tlId, _retried) {
  // A shared link opened directly: the router starts on DOMContentLoaded before
  // auth.js has set up Firebase (its listener runs right after), so wait a tick
  if (!_retried && typeof firebase !== 'undefined' && !firebase.apps.length) {
    setTimeout(function() { _viewerEnter(tlId, true); }, 0);
    return;
  }
  var loadingEl = document.getElementById('viewerLoading');
  var contentEl = document.getElementById('viewerContent');
  var errorEl   = document.getElementById('viewerError');
  if (loadingEl) loadingEl.style.display = '';
  if (contentEl) contentEl.style.display = 'none';
  if (errorEl)   errorEl.style.display   = 'none';

  // Esconde botão de like (só visível em posts de comunidade)
  var likeBtn = document.getElementById('viewerLikeBtn');
  if (likeBtn) likeBtn.style.display = 'none';

  // ── Post de comunidade (não precisa de auth) ──────────────
  var postId = SPA.params().post;
  if (postId) {
    if (typeof loadCommunityViewerPost === 'function') loadCommunityViewerPost(postId);
    return;
  }

  // ── Lightshow próprio ─────────────────────────────────────
  if (!tlId) {
    if (typeof showViewerError === 'function')
      showViewerError(typeof t === 'function' ? t('viewer_no_show') : 'No show selected');
    return;
  }
  var user = null;
  try { user = firebase.auth().currentUser; } catch(e) {}
  if (user) {
    // Auth já resolveu - carrega imediatamente
    if (typeof loadViewerShow === 'function') loadViewerShow(user, tlId);
  }
  // Se user=null: fica no loading, _viewerOnAuthReady() vai tratar disto
}

// Studio: move o #sharedPlayerBar para dentro do studio e carrega o lightshow.
//
// TRUQUE DO sharedPlayerBar:
//   O mesmo elemento DOM (#sharedPlayerBar) é partilhado entre studio e controller.
//   Em vez de duplicar, movemos fisicamente o elemento com appendChild().
//   Isto preserva todos os event listeners e estado do player.
function _studioEnter(tlId) {
  var bar = document.getElementById('sharedPlayerBar');
  var page = document.querySelector('#view-studio .player-page');
  if (bar && page && bar.parentNode !== page) page.appendChild(bar);

  if (tlId) {
    var user = null;
    try { user = firebase.auth().currentUser; } catch(e) {}
    if (user && typeof loadTimelineById === 'function') {
      loadTimelineById(tlId);
    } else {
      // Guarda o ID para carregar quando o auth resolver
      window._pendingTimelineId = tlId;
    }
  }
  // Re-renderiza os componentes visuais do studio
  if (typeof renderPlayerTimeline === 'function') renderPlayerTimeline();
  if (typeof renderBeatGrid       === 'function') renderBeatGrid();
  if (typeof renderTimeRuler      === 'function') renderTimeRuler();
  if (typeof renderPlayerScrubber === 'function') renderPlayerScrubber();
}

// Controller: move o #sharedPlayerBar para o controller e inicializa.
function _ctrlEnter() {
  var bar = document.getElementById('sharedPlayerBar');
  var container = document.querySelector('#view-controller .container');
  if (bar && container && bar.parentNode !== container) container.appendChild(bar);
  if (typeof _initController === 'function') _initController();
}

// ============================================================
// Bootstrap - arranca o router quando o DOM está pronto
// ============================================================
document.addEventListener('DOMContentLoaded', function() {
  SPA.init();
  // Restore sidebar collapsed state on desktop
  if (window.innerWidth > 768 && localStorage.getItem('sb-collapsed') === '1') {
    var sb = document.getElementById('sidebar');
    var mw = document.getElementById('mainWrapper');
    if (sb) sb.classList.add('sb-collapsed');
    if (mw) mw.style.marginLeft = '56px';
  }
});

// ============================================================
// Sidebar helpers
// ============================================================

// Mapeia cada view para o ID do botão na sidebar
var _sbMap = {
  home:       'sb-home',
  community:  'sb-community',
  controller: 'sb-controller',
  lightshows: 'sb-lightshows',
  studio:     'sb-lightshows',
  viewer:     'sb-lightshows',
  profile:    null,
  admin:      'sb-admin',
  tickets:    'sb-tickets',
  lab:        'sb-lab',
  game:       'sb-game',
  concerts:   'sb-concerts',
};

function setSidebarActive(view) {
  document.querySelectorAll('.sb-item').forEach(function(el) {
    el.classList.remove('sb-active');
  });
  var id = _sbMap[view];
  if (id) {
    var el = document.getElementById(id);
    if (el) el.classList.add('sb-active');
  }
}

// Toggle sidebar: no desktop colapsa (futuro), no mobile abre/fecha
function toggleSidebar() {
  var sb = document.getElementById('sidebar');
  if (!sb) return;
  if (window.innerWidth <= 768) {
    var isOpen = sb.classList.toggle('sb-open');
    var overlay = document.getElementById('sbOverlay');
    if (overlay) overlay.classList.toggle('sb-visible', isOpen);
  } else {
    var collapsed = sb.classList.toggle('sb-collapsed');
    document.getElementById('mainWrapper') && (document.getElementById('mainWrapper').style.marginLeft = collapsed ? '56px' : '220px');
    localStorage.setItem('sb-collapsed', collapsed ? '1' : '0');
  }
}

// Fecha sidebar em mobile (chamado ao clicar num item)
function closeSidebarMobile() {
  if (window.innerWidth > 768) return;
  var sb = document.getElementById('sidebar');
  var overlay = document.getElementById('sbOverlay');
  if (sb) sb.classList.remove('sb-open');
  if (overlay) overlay.classList.remove('sb-visible');
}
