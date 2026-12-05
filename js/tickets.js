// ============================================================
// tickets.js - Public Tickets View
//
// SECURITY: tickets are written by other users. Everything shown is
// escaped (escapeHtml), the type goes through _ticketType() (known values
// only) and tickets whose id is not a plain Firestore id are skipped
// (_ticketSafe), because ids are placed inside onclick="...('id')".
// The helpers live in admin.js, which is loaded first.
// ============================================================

let _ticketsData     = [];
let _ticketsFilter   = 'all';
let _ticketsUnsub    = null;
let _ticketsExpanded = new Set();
let _ticketsState    = 'loading';   // 'loading' | 'ready' | 'error'

// Conversation (chat) - only one open at a time
let _ticketsChatId   = null;  // ticket id whose conversation is open
let _ticketsMsgUnsub = null;  // messages subcollection listener
let _ticketsMsgCache = [];    // cached messages for the open conversation

// ── Lifecycle ─────────────────────────────────────────────
function initTickets() {
  _ticketsFilter   = 'all';
  _ticketsExpanded = new Set();
  _setActiveFilter('all');
  // Opening #tickets directly runs before Firebase is set up:
  // _ticketsOnAuthReady() subscribes once it is
  if (typeof firebase !== 'undefined' && firebase.apps.length) _ticketsSubscribe();
  else { _ticketsState = 'loading'; _ticketsRender(); }
}

// Called by the router when auth resolves: the delete / reply buttons
// depend on who is signed in
function _ticketsOnAuthReady() {
  if (!_ticketsUnsub) _ticketsSubscribe();
  else _ticketsRender();
}

function destroyTickets() {
  if (_ticketsUnsub) { _ticketsUnsub(); _ticketsUnsub = null; }
  _ticketsCloseChat();
}

// ── Realtime listener ──────────────────────────────────────
function _ticketsSubscribe() {
  if (_ticketsUnsub) _ticketsUnsub();
  _ticketsState = 'loading';
  _ticketsRender();

  _ticketsUnsub = firebase.firestore()
    .collection('feedback')
    .orderBy('createdAt', 'desc')
    .onSnapshot(snap => {
      _ticketsData  = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(_ticketSafe);
      _ticketsState = 'ready';
      _ticketsRender();
    }, err => {
      console.error('[Tickets]', err);
      _ticketsState = 'error';
      _ticketsRender();
    });
}

// ── Filter ─────────────────────────────────────────────────
function ticketsSetFilter(f) {
  _ticketsFilter = f;
  _setActiveFilter(f);
  _ticketsRender();
}

function _setActiveFilter(f) {
  document.querySelectorAll('.tickets-filter-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.filter === f);
  });
}

function _ticketsFiltered() {
  return _ticketsData.filter(t => {
    if (_ticketsFilter === 'all')      return true;
    if (_ticketsFilter === 'open')     return t.status !== 'resolved';
    if (_ticketsFilter === 'resolved') return t.status === 'resolved';
    return _ticketType(t.type) === _ticketsFilter;
  });
}

// ── Render ─────────────────────────────────────────────────
function _ticketsRender() {
  const list = document.getElementById('ticketsList');
  if (!list) return;

  if (_ticketsState === 'loading') { list.innerHTML = `<div class="tickets-loading">${escapeHtml(t('tk_loading'))}</div>`; return; }
  if (_ticketsState === 'error')   { list.innerHTML = `<div class="tickets-empty">${escapeHtml(t('tk_load_err'))}</div>`; return; }

  const tickets = _ticketsFiltered();
  if (!tickets.length) {
    list.innerHTML = `<div class="tickets-empty">${escapeHtml(t('tk_empty'))}</div>`;
    return;
  }

  list.innerHTML = tickets.map(tk => {
    const date      = tk.createdAt ? formatTimeAgo(tk.createdAt.toDate()) : '-';
    const expanded  = _ticketsExpanded.has(tk.id);
    const isCreator = currentUser && currentUser.uid && tk.userUid && currentUser.uid === tk.userUid;
    const chatOpen  = _ticketsChatId === tk.id;
    const canReply  = !!currentUser && (isAdmin(currentUser) || (tk.userUid && currentUser.uid === tk.userUid));
    const message   = String(tk.message || '');
    const canExpand = message.length > 200;
    const shown     = expanded || !canExpand ? message : message.slice(0, 200) + '…';
    const type      = _ticketType(tk.type);

    return `
      <div class="ticket-card ${tk.status === 'resolved' ? 'ticket-resolved' : ''}">
        <div class="ticket-card-top">
          <span class="admin-tag admin-tag-${type}">${escapeHtml(t('tk_' + type))}</span>
          ${tk.status === 'resolved'
            ? `<span class="admin-resolved-badge">${escapeHtml(t('tk_resolved'))}</span>`
            : `<span class="ticket-open-badge">${escapeHtml(t('tk_open'))}</span>`}
          ${_newReplyBadgeHTML(tk)}
          <span class="ticket-meta">${escapeHtml(tk.name || t('tk_anon'))} · ${escapeHtml(date)}</span>
        </div>
        <div class="ticket-message ${expanded ? 'expanded' : ''}">${escapeHtml(shown).replace(/\n/g, '<br>')}</div>
        <div class="ticket-card-footer">
          <div class="ticket-footer-left">
            ${canExpand
              ? `<button class="ticket-expand-btn" onclick="ticketToggleExpand('${tk.id}')">${escapeHtml(t(expanded ? 'tk_show_less' : 'tk_read_more'))}</button>`
              : ''}
            <button class="ticket-chat-btn" onclick="ticketToggleChat('${tk.id}')">
              ${escapeHtml(t(chatOpen ? 'tk_conv_hide' : 'tk_conv'))}
            </button>
          </div>
          ${isCreator
            ? `<button class="ticket-delete-btn" onclick="ticketDelete('${tk.id}')">${escapeHtml(t('tk_delete'))}</button>`
            : ''}
        </div>
        ${chatOpen ? `
          <div class="chat-section ticket-chat-section">
            <div class="chat-thread" id="ticketChatThread"><div class="chat-loading">${escapeHtml(t('tk_loading'))}</div></div>
            ${canReply
              ? `<div class="chat-input-row">
                   <textarea id="ticketReplyInput" class="chat-input" rows="3" placeholder="${escapeHtml(t('tk_reply_ph'))}"
                             oninput="_chatAutosize(this)" onkeydown="ticketReplyKeydown(event, '${tk.id}')"></textarea>
                   <button class="btn btn-sm btn-primary" onclick="ticketsSendReply('${tk.id}')">${escapeHtml(t('tk_send'))}</button>
                 </div>`
              : `<div class="chat-readonly">${escapeHtml(t('tk_readonly'))}</div>`}
          </div>` : ''}
      </div>`;
  }).join('');

  // Re-attach the open conversation thread after the list is rebuilt
  if (_ticketsChatId) _ticketsRenderThread();
}

// ── Actions ────────────────────────────────────────────────
function ticketToggleExpand(id) {
  if (_ticketsExpanded.has(id)) _ticketsExpanded.delete(id);
  else _ticketsExpanded.add(id);
  _ticketsRender();
}

// Deletes the ticket and its conversation (messages first: the rule that
// lets the author delete a message reads the ticket to check the author)
async function ticketDelete(id) {
  if (!currentUser) return;
  const tk = _ticketsData.find(x => x.id === id);
  if (!tk || tk.userUid !== currentUser.uid) return;
  if (!(await siteConfirm(t('tk_delete_confirm'), { okText: t('dlg_delete'), danger: true }))) return;
  try {
    const ref  = firebase.firestore().collection('feedback').doc(id);
    const msgs = await ref.collection('messages').get();
    await Promise.all(msgs.docs.map(d => d.ref.delete()));
    await firebase.firestore().collection('ticketContacts').doc(id).delete().catch(() => {});
    await ref.delete();
  } catch (e) {
    console.error('[Ticket delete]', e);
    siteAlert(t('tk_delete_err'));
  }
}

// ── Conversation (chat) ────────────────────────────────────
function ticketToggleChat(id) {
  if (_ticketsChatId === id) { _ticketsCloseChat(); return; }
  _ticketsChatId   = id;
  _ticketsMsgCache = [];
  const tk = _ticketsData.find(x => x.id === id);
  _markTicketSeen(id, tk && tk.lastMsgAt ? _msgMillis(tk.lastMsgAt) : Date.now());
  _persistTicketSeen(id, tk);
  _ticketsSubscribeMessages(id);
  _ticketsRender();
}

function _ticketsCloseChat() {
  if (_ticketsMsgUnsub) { _ticketsMsgUnsub(); _ticketsMsgUnsub = null; }
  const wasOpen = _ticketsChatId !== null;
  _ticketsChatId   = null;
  _ticketsMsgCache = [];
  if (wasOpen) _ticketsRender();
}

function _ticketsSubscribeMessages(id) {
  if (_ticketsMsgUnsub) { _ticketsMsgUnsub(); _ticketsMsgUnsub = null; }
  _ticketsMsgUnsub = firebase.firestore()
    .collection('feedback').doc(id).collection('messages')
    .orderBy('createdAt', 'asc')
    .onSnapshot(snap => {
      if (_ticketsChatId !== id) return; // conversation was closed meanwhile
      _ticketsMsgCache = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      // Conversation is open → keep it marked as read
      const maxTs = _ticketsMsgCache.reduce((mx, m) => Math.max(mx, _msgMillis(m.createdAt)), 0);
      if (maxTs) _markTicketSeen(id, maxTs);
      _persistTicketSeen(id, _ticketsData.find(x => x.id === id));
      _ticketsRenderThread();
    }, err => {
      console.error('[Tickets chat]', err);
      const el = document.getElementById('ticketChatThread');
      if (el) el.innerHTML = `<div class="chat-empty" style="color:var(--danger)">${escapeHtml(t('tk_conv_err'))}</div>`;
    });
}

function _ticketsRenderThread() {
  const el = document.getElementById('ticketChatThread');
  if (!el) return;
  if (!_ticketsMsgCache.length) {
    el.innerHTML = `<div class="chat-empty">${escapeHtml(t('tk_no_replies'))}</div>`;
    return;
  }
  el.innerHTML = _ticketsMsgCache.map(_chatMsgHTML).join('');
  el.scrollTop = el.scrollHeight;
}

function ticketReplyKeydown(ev, id) {
  if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); ticketsSendReply(id); }
}

async function ticketsSendReply(id) {
  if (!currentUser) return;
  const tk = _ticketsData.find(x => x.id === id);
  const admin = isAdmin(currentUser);
  if (!tk || (!admin && !(tk.userUid && currentUser.uid === tk.userUid))) return;

  const input = document.getElementById('ticketReplyInput');
  if (!input) return;
  const text = input.value.trim().slice(0, 5000);
  if (!text) return;
  input.disabled = true;
  try {
    await firebase.firestore()
      .collection('feedback').doc(id).collection('messages').add({
        text,
        senderUid:  currentUser.uid,
        senderName: String(window._userName || currentUser.displayName || (admin ? 'Support' : (tk.name || 'User'))).slice(0, 60),
        isAdmin:    admin,
        createdAt:  firebase.firestore.FieldValue.serverTimestamp(),
      });
    input.value = '';
    _chatAutosize(input);
    // Denormalise onto the ticket so the "New reply" badge updates in realtime
    firebase.firestore().collection('feedback').doc(id).update({
      lastMsgAt:      firebase.firestore.FieldValue.serverTimestamp(),
      lastMsgByAdmin: admin,
    }).catch(e => console.warn('[Ticket reply] ticket update failed', e));
  } catch (e) {
    console.error('[Ticket reply]', e);
    siteAlert(t('tk_send_err'));
  }
  input.disabled = false;
  input.focus();
}
