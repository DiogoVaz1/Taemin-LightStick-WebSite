// ============================================================
// concerts.js - #concerts page: upcoming TAEMIN concerts
//
// Data in concerts-data.js. Only dates that have not ended yet are
// shown, grouped by month. Country names, months and weekdays come
// from the browser (Intl) in the site language, so they need no keys.
// ============================================================

const _CC_LOCALE = { en: 'en-GB', pt: 'pt-PT', ko: 'ko-KR' };

function _ccLocale() {
  return _CC_LOCALE[typeof _lang !== 'undefined' ? _lang : 'en'] || 'en-GB';
}

// 'YYYY-MM-DD' of the visitor's own day
function _ccToday() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

// Dates are calendar days at the venue: keep them in UTC so no time zone moves them
function _ccDate(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function _ccFmt(s, opts) {
  try {
    return new Intl.DateTimeFormat(_ccLocale(), { ...opts, timeZone: 'UTC' }).format(_ccDate(s));
  } catch (e) { return s; }
}

function _ccCountry(code) {
  if (!code) return '';
  try {
    return new Intl.DisplayNames([_ccLocale()], { type: 'region' }).of(code) || code;
  } catch (e) { return code; }
}

function _ccSafeUrl(u) {
  return /^https:\/\/[^\s"'<>]+$/.test(u || '') ? u : '';
}

// Upcoming concerts, sorted, as objects
function _ccUpcoming() {
  const today = _ccToday();
  const out = [];
  (typeof CONCERT_TOURS !== 'undefined' ? CONCERT_TOURS : []).forEach(tour => {
    tour.dates.forEach(([date, end, city, country, venue, status, url]) => {
      if ((end || date) < today) return;
      out.push({ tour: tour.short || tour.name, date, end, city, country, venue, status, url: _ccSafeUrl(url) });
    });
  });
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

// "Today" / "Tomorrow" / "In 5 days"
function _ccWhen(c) {
  const today = _ccToday();
  if (c.date <= today) return t('cc_today');
  const days = Math.round((_ccDate(c.date) - _ccDate(today)) / 864e5);
  if (days === 1) return t('cc_tomorrow');
  return t('cc_in_days').replace('{n}', days);
}

function _ccRowHtml(c) {
  const day = _ccFmt(c.date, { day: 'numeric' }).replace(/\D/g, '') +
              (c.end ? '–' + _ccFmt(c.end, { day: 'numeric' }).replace(/\D/g, '') : '');
  const mon = _ccFmt(c.date, { month: 'short' }).replace('.', '');
  const wd  = _ccFmt(c.date, { weekday: 'short' }).replace('.', '');

  const country = _ccCountry(c.country);
  const place = escapeHtml(c.city) +
    (country && country !== c.city ? '<span class="cc-country">, ' + escapeHtml(country) + '</span>' : '');

  let action;
  if (c.status === 'on_sale' && c.url) {
    action = '<a class="btn btn-primary cc-btn" href="' + escapeHtml(c.url) + '" target="_blank" rel="noopener">' +
             escapeHtml(t('cc_tickets')) + ' ↗</a>';
  } else {
    const key = { sold_out: 'cc_sold_out', on_sale: 'cc_on_sale', free: 'cc_free' }[c.status] || 'cc_soon';
    action = '<span class="cc-badge cc-badge-' + (c.status === 'sold_out' ? 'out' : c.status === 'free' ? 'free' : 'soon') + '">' + escapeHtml(t(key)) + '</span>';
    if (c.url) action += '<a class="cc-more" href="' + escapeHtml(c.url) + '" target="_blank" rel="noopener">' + escapeHtml(t('cc_info')) + ' ↗</a>';
  }

  return '<li class="cc-row' + (c.date <= _ccToday() ? ' cc-row-today' : '') + '">' +
    '<div class="cc-date" aria-hidden="true"><span class="cc-day">' + escapeHtml(day) + '</span>' +
      '<span class="cc-mon">' + escapeHtml(mon) + '</span><span class="cc-wd">' + escapeHtml(wd) + '</span></div>' +
    '<div class="cc-info">' +
      '<div class="cc-event">' + escapeHtml(c.tour) + '</div>' +
      '<div class="cc-city">' + place + '</div>' +
      '<div class="cc-venue">' + escapeHtml(c.venue) + '</div>' +
      '<div class="cc-when"><time datetime="' + escapeHtml(c.date) + '">' +
        escapeHtml(_ccFmt(c.date, { day: 'numeric', month: 'long', year: 'numeric' })) + '</time> · ' + escapeHtml(_ccWhen(c)) + '</div>' +
    '</div>' +
    '<div class="cc-act">' + action + '</div>' +
  '</li>';
}

function _ccRender() {
  const list = document.getElementById('ccList');
  if (!list) return;
  const items = _ccUpcoming();

  const checked = document.getElementById('ccChecked');
  if (checked && typeof CONCERTS_CHECKED !== 'undefined') {
    checked.textContent = t('cc_checked').replace('{d}', _ccFmt(CONCERTS_CHECKED, { day: 'numeric', month: 'long', year: 'numeric' }));
  }

  if (!items.length) {
    list.innerHTML = '<p class="cc-empty">' + escapeHtml(t('cc_empty')) + '</p>';
    return;
  }

  // One list in date order (tours and other events mixed), grouped by month;
  // each row shows the tour or event name
  let html = '', month = null;
  items.forEach(c => {
    const m = c.date.slice(0, 7);
    if (m !== month) {
      if (month !== null) html += '</ol>';
      month = m;
      html += '<h2 class="cc-month">' + escapeHtml(_ccFmt(c.date, { month: 'long', year: 'numeric' })) + '</h2><ol class="cc-list">';
    }
    html += _ccRowHtml(c);
  });
  html += '</ol>';
  list.innerHTML = html;
}

// Opens the feedback form as a suggestion with a template to fill in
// (same public ticket as any other suggestion, so no new Firestore rules)
function ccSuggestEvent() {
  if (typeof openFeedbackModal !== 'function') return;
  openFeedbackModal({ type: 'suggestion', message: t('cc_suggest_tpl') });
}

function _ccEnter() {
  _ccRender();
}
