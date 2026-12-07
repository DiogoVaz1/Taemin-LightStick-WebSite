// ============================================================
// concerts-data.js - TAEMIN concert dates (#concerts page)
//
// Source: the official tour site (CONCERTS_SOURCE). Only add dates
// that are announced there or by the official accounts.
// Past dates hide themselves on the page, so they can stay here.
//
// Row: [date, endDate, city, country, venue, status, ticketUrl]
//   date / endDate : 'YYYY-MM-DD' (endDate '' for a single day)
//   country        : ISO 3166 code, translated by the browser
//                    ('' for city-states: Singapore, Macau)
//   status         : 'on_sale' | 'sold_out' | 'soon'
//   ticketUrl      : https link, only shown while on sale ('' if none)
// ============================================================

const CONCERTS_SOURCE  = 'https://taemintour.com';
const CONCERTS_CHECKED = '2026-12-07';   // last time the dates were checked

const CONCERT_TOURS = [
  {
    name: '2026-27 TAEMIN WORLD TOUR [LiMiNaL]',
    dates: [
      ['2026-09-18', '2026-09-20', 'Seoul',        'KR', 'Jamsil Indoor Stadium',               'sold_out', ''],
      ['2026-10-28', '',           'Monterrey',    'MX', 'Arena Monterrey',                     'sold_out', ''],
      ['2026-10-30', '',           'Mexico City',  'MX', 'Fray Nano Stadium',                   'sold_out', ''],
      ['2026-11-02', '',           'Santiago',     'CL', 'Movistar Arena',                      'sold_out', ''],
      ['2026-11-06', '',           'Lima',         'PE', 'Arena Monumental',                    'sold_out', ''],
      ['2026-11-08', '',           'São Paulo',    'BR', 'Vibra',                               'sold_out', ''],
      ['2026-11-16', '',           'Paris',        'FR', 'Adidas Arena',                        'sold_out', ''],
      ['2026-11-18', '',           'Berlin',       'DE', 'Uber Eats Music Hall',                'sold_out', ''],
      ['2026-11-20', '',           'Frankfurt',    'DE', 'myticket Jahrhunderthalle Frankfurt', 'sold_out', ''],
      ['2026-11-22', '',           'London',       'GB', 'OVO Arena Wembley',                   'sold_out', ''],
      ['2026-11-24', '',           'Amsterdam',    'NL', 'AFAS Live',                           'sold_out', ''],
      ['2026-11-27', '',           'Istanbul',     'TR', 'Ülker Sports Arena',                  'sold_out', ''],
      ['2026-11-29', '',           'Łódź',         'PL', 'Atlas Arena',                         'sold_out', ''],
      ['2026-12-01', '',           'Helsinki',     'FI', 'Helsinki Ice Hall',                   'sold_out', ''],
      ['2026-12-03', '',           'Madrid',       'ES', 'Palacio Vistalegre',                  'sold_out', ''],
      ['2026-12-06', '',           'Almaty',       'KZ', 'Almaty Arena',                        'on_sale',  'https://parklive.world/shows/taemin-almaty'],
      ['2026-12-09', '',           'Tbilisi',      'GE', 'Palace of Sports',                    'on_sale',  'https://parklive.world/shows/taemin-tbilisi'],
      ['2027-01-23', '',           'Singapore',    '',   'Arena @ EXPO',                        'soon',     ''],
      ['2027-01-30', '',           'Macau',        '',   'Studio City Event Center',            'soon',     ''],
      ['2027-02-09', '',           'Taipei',       'TW', 'Taipei Arena',                        'soon',     ''],
      ['2027-02-26', '',           'Melbourne',    'AU', 'The Plenary, MCEC',                   'soon',     ''],
      ['2027-02-28', '',           'Sydney',       'AU', 'TikTok Entertainment Centre',         'soon',     ''],
      ['2027-03-20', '',           'Bangkok',      'TH', 'BITEC Live',                          'soon',     ''],
      ['2027-03-27', '',           'Kuala Lumpur', 'MY', 'IDEA Live Arena',                     'soon',     ''],
    ],
  },
];
