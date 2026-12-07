// ============================================================
// concerts.js - #concerts page: TAEMIN concerts and events
//
// Data in concerts-data.js. Upcoming dates (not ended yet, compared with
// the visitor's own day) are listed by month; dates that have passed go
// in a "Past concerts" section that opens on tap. A region filter covers
// both. The Home page shows the next date (_ccRenderHome).
// Country names, months and weekdays come from the browser (Intl) in the
// site language, so they need no translation keys.
// ============================================================

const _CC_LOCALE = { en: 'en-GB', pt: 'pt-PT', ko: 'ko-KR' };

// City-states: the city already says it all, so the country is not shown
const _CC_CITY_STATES = ['SG', 'MO', 'HK'];
// ...and their names in the site language (others keep the data's name)
const _CC_CITY_STATE_NAMES = {
  SG: { pt: 'Singapura', ko: '싱가포르' },
  MO: { pt: 'Macau',     ko: '마카오' },
  HK: { pt: 'Hong Kong', ko: '홍콩' },
};

// Country -> region for the filter. A country that is missing falls in 'other'.
const _CC_REGIONS = ['asia', 'europe', 'americas', 'oceania'];
const _CC_REGION_OF = {
  KR: 'asia', JP: 'asia', CN: 'asia', HK: 'asia', MO: 'asia', TW: 'asia', SG: 'asia', TH: 'asia',
  MY: 'asia', ID: 'asia', PH: 'asia', VN: 'asia', IN: 'asia', KZ: 'asia', AE: 'asia', SA: 'asia', QA: 'asia',
  GB: 'europe', FR: 'europe', DE: 'europe', NL: 'europe', BE: 'europe', ES: 'europe', PT: 'europe',
  IT: 'europe', PL: 'europe', FI: 'europe', SE: 'europe', NO: 'europe', DK: 'europe', AT: 'europe',
  CH: 'europe', CZ: 'europe', HU: 'europe', IE: 'europe', TR: 'europe', GE: 'europe',
  US: 'americas', CA: 'americas', MX: 'americas', BR: 'americas', CL: 'americas', PE: 'americas',
  AR: 'americas', CO: 'americas',
  AU: 'oceania', NZ: 'oceania',
};

let _ccRegion   = 'all';   // filter chip that is on
let _ccPastOpen = false;   // keeps "Past concerts" open across re-renders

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
  if (!code || _CC_CITY_STATES.includes(code)) return '';
  try {
    return new Intl.DisplayNames([_ccLocale()], { type: 'region' }).of(code) || code;
  } catch (e) { return code; }
}

function _ccCity(c) {
  const names = _CC_CITY_STATE_NAMES[c.country];
  const lang  = typeof _lang !== 'undefined' ? _lang : 'en';
  return (names && names[lang]) || c.city;
}

function _ccSafeUrl(u) {
  return /^https:\/\/[^\s"'<>]+$/.test(u || '') ? u : '';
}

// Every date as an object, sorted by date
function _ccAll() {
  const out = [];
  (typeof CONCERT_TOURS !== 'undefined' ? CONCERT_TOURS : []).forEach(tour => {
    tour.dates.forEach(([date, end, city, country, venue, status, url]) => {
      out.push({
        tour: tour.short || tour.name, date, end, city, country, venue, status,
        url: _ccSafeUrl(url), region: _CC_REGION_OF[country] || 'other',
      });
    });
  });
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

function _ccIsUpcoming(c, today) { return (c.end || c.date) >= today; }

// "Today" / "Tomorrow" / "In 5 days"
function _ccWhen(c) {
  const today = _ccToday();
  if (c.date <= today) return t('cc_today');
  const days = Math.round((_ccDate(c.date) - _ccDate(today)) / 864e5);
  if (days === 1) return t('cc_tomorrow');
  return t('cc_in_days').replace('{n}', days);
}

function _ccPlace(c) {
  const country = _ccCountry(c.country);
  const city    = _ccCity(c);
  return escapeHtml(city) +
    (country && country !== city ? '<span class="cc-country">, ' + escapeHtml(country) + '</span>' : '');
}

function _ccRowHtml(c, past) {
  const day = _ccFmt(c.date, { day: 'numeric' }).replace(/\D/g, '') +
              (c.end ? '–' + _ccFmt(c.end, { day: 'numeric' }).replace(/\D/g, '') : '');
  const mon = _ccFmt(c.date, { month: 'short' }).replace('.', '');
  const wd  = _ccFmt(c.date, { weekday: 'short' }).replace('.', '');
  const longDate = escapeHtml(_ccFmt(c.date, { day: 'numeric', month: 'long', year: 'numeric' }));

  let action = '';
  if (!past) {
    if (c.status === 'on_sale' && c.url) {
      action = '<a class="btn btn-primary cc-btn" href="' + escapeHtml(c.url) + '" target="_blank" rel="noopener">' +
               escapeHtml(t('cc_tickets')) + ' ↗</a>';
    } else {
      const key = { sold_out: 'cc_sold_out', on_sale: 'cc_on_sale', free: 'cc_free' }[c.status] || 'cc_soon';
      action = '<span class="cc-badge cc-badge-' + (c.status === 'sold_out' ? 'out' : c.status === 'free' ? 'free' : 'soon') + '">' + escapeHtml(t(key)) + '</span>';
      if (c.url) action += '<a class="cc-more" href="' + escapeHtml(c.url) + '" target="_blank" rel="noopener">' + escapeHtml(t('cc_info')) + ' ↗</a>';
    }
  }

  const cls = 'cc-row' + (past ? ' cc-row-past' : '') + (!past && c.date <= _ccToday() ? ' cc-row-today' : '');
  return '<li class="' + cls + '">' +
    '<div class="cc-date" aria-hidden="true"><span class="cc-day' + (c.end ? ' cc-day-range' : '') + '">' + escapeHtml(day) + '</span>' +
      '<span class="cc-mon">' + escapeHtml(mon) + '</span><span class="cc-wd">' + escapeHtml(wd) + '</span></div>' +
    '<div class="cc-info">' +
      '<div class="cc-event">' + escapeHtml(c.tour) + '</div>' +
      '<div class="cc-city">' + _ccPlace(c) + '</div>' +
      '<div class="cc-venue">' + escapeHtml(c.venue) + '</div>' +
      '<div class="cc-when"><time datetime="' + escapeHtml(c.date) + '">' + longDate + '</time>' +
        (past ? '' : ' · ' + escapeHtml(_ccWhen(c))) + '</div>' +
    '</div>' +
    (action ? '<div class="cc-act">' + action + '</div>' : '') +
  '</li>';
}

// Rows grouped under month headings (items already in the wanted order)
function _ccMonthsHtml(items, past, tag) {
  let html = '', month = null;
  items.forEach(c => {
    const m = c.date.slice(0, 7);
    if (m !== month) {
      if (month !== null) html += '</ol>';
      month = m;
      html += '<' + tag + ' class="cc-month">' + escapeHtml(_ccFmt(c.date, { month: 'long', year: 'numeric' })) + '</' + tag + '><ol class="cc-list">';
    }
    html += _ccRowHtml(c, past);
  });
  return html + (month !== null ? '</ol>' : '');
}

function _ccFiltersHtml(all) {
  const present = _CC_REGIONS.filter(r => all.some(c => c.region === r));
  if (present.length < 2) return '';   // nothing to filter
  if (_ccRegion !== 'all' && !present.includes(_ccRegion)) _ccRegion = 'all';
  return ['all', ...present].map(r =>
    '<button type="button" class="cc-chip" aria-pressed="' + (r === _ccRegion) + '" onclick="ccSetRegion(\'' + r + '\')">' +
      escapeHtml(t('cc_region_' + r)) + '</button>'
  ).join('');
}

function ccSetRegion(r) {
  if (r !== 'all' && !_CC_REGIONS.includes(r)) return;
  _ccRegion = r;
  _ccRender();
}

function _ccRender() {
  const list = document.getElementById('ccList');
  if (!list) return;

  const checked = document.getElementById('ccChecked');
  if (checked && typeof CONCERTS_CHECKED !== 'undefined') {
    checked.textContent = t('cc_checked').replace('{d}', _ccFmt(CONCERTS_CHECKED, { day: 'numeric', month: 'long', year: 'numeric' }));
  }

  const all   = _ccAll();
  const today = _ccToday();

  const filters = document.getElementById('ccFilters');
  if (filters) {
    filters.innerHTML = _ccFiltersHtml(all);
    filters.hidden = !filters.innerHTML;
  }

  const inRegion = all.filter(c => _ccRegion === 'all' || c.region === _ccRegion);
  const upcoming = inRegion.filter(c => _ccIsUpcoming(c, today));
  const past     = inRegion.filter(c => !_ccIsUpcoming(c, today)).reverse();   // most recent first

  let html = upcoming.length
    ? _ccMonthsHtml(upcoming, false, 'h2')
    : '<p class="cc-empty">' + escapeHtml(t(_ccRegion === 'all' ? 'cc_empty' : 'cc_empty_region')) + '</p>';

  if (past.length) {
    html += '<details class="cc-past"' + (_ccPastOpen ? ' open' : '') + ' ontoggle="_ccPastOpen=this.open">' +
      '<summary>' + escapeHtml(t('cc_past').replace('{n}', past.length)) + '</summary>' +
      _ccMonthsHtml(past, true, 'h3') +
    '</details>';
  }
  list.innerHTML = html;
}

// Home page card "Next concert"
function _ccRenderHome() {
  const main = document.getElementById('homeConcertMain');
  if (!main) return;
  const sub  = document.getElementById('homeConcertSub');
  const tour = document.getElementById('homeConcertTour');
  const today = _ccToday();
  const next  = _ccAll().find(c => _ccIsUpcoming(c, today));
  if (!next) {
    main.textContent = t('cc_empty');
    sub.textContent = tour.textContent = '';
    return;
  }
  const country = _ccCountry(next.country);
  const city    = _ccCity(next);
  main.textContent = city + (country && country !== city ? ', ' + country : '');
  sub.textContent  = _ccFmt(next.date, { weekday: 'long', day: 'numeric', month: 'long' }) + ' · ' + _ccWhen(next);
  tour.textContent = next.tour;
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
