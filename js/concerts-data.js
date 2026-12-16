// ============================================================
// concerts-data.js - TAEMIN concert dates (#concerts page)
//
// Tours come from the official tour site (CONCERTS_SOURCE). Other events
// (festivals, countdown shows, fan meetings...) need an official account or
// the organiser, or at least a reliable music outlet: put the link in url.
// Past dates move to the "Past concerts" section, so they stay here.
//
// Group: { name, short, dates }  - short is the label shown on each row
// Row: [date, endDate, city, country, venue, status, url]
//   date / endDate : 'YYYY-MM-DD' (endDate '' for a single day)
//   country        : ISO 3166 code, translated by the browser. It also sets
//                    the region filter (_CC_REGION_OF in concerts.js: add
//                    new countries there). City-states (SG, MO, HK) show
//                    only the city.
//   status         : 'on_sale' | 'sold_out' | 'soon' | 'free'
//   url            : https link ('' if none). 'on_sale' shows it as the
//                    Tickets button, the others as a small "Info" link
// ============================================================

const CONCERTS_SOURCE  = 'https://taemintour.com';
const CONCERTS_CHECKED = '2026-12-16';   // last time the dates were checked

const CONCERT_TOURS = [
  {
    name:  '2026-27 TAEMIN WORLD TOUR [LiMiNaL]',
    short: 'LiMiNaL World Tour',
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
      ['2026-12-06', '',           'Almaty',       'KZ', 'Almaty Arena',                        'sold_out', ''],
      ['2026-12-09', '',           'Tbilisi',      'GE', 'Palace of Sports',                    'sold_out', ''],
      ['2027-01-23', '',           'Singapore',    'SG', 'Arena @ EXPO',                        'on_sale',  'https://www.sistic.com.sg/events/taemin0127'],
      ['2027-01-30', '',           'Macau',        'MO', 'Studio City Event Center',            'soon',     ''],
      ['2027-02-09', '',           'Taipei',       'TW', 'Taipei Arena',                        'soon',     ''],
      ['2027-02-26', '',           'Melbourne',    'AU', 'The Plenary, MCEC',                   'soon',     ''],
      ['2027-02-28', '',           'Sydney',       'AU', 'TikTok Entertainment Centre',         'soon',     ''],
      ['2027-03-20', '',           'Bangkok',      'TH', 'BITEC Live',                          'soon',     ''],
      ['2027-03-27', '',           'Kuala Lumpur', 'MY', 'IDEA Live Arena',                     'soon',     ''],
      ['2027-04-14', '',           'Chicago',      'US', 'Wintrust Arena',                      'on_sale',  'https://www.ticketmaster.com/event/0700651587B4462D'],
      ['2027-04-16', '',           'New York',     'US', 'Infosys Theater at Madison Square Garden', 'on_sale',  'https://www.ticketmaster.com/event/3B0065827F3D1329'],
      ['2027-04-20', '',           'Grand Prairie', 'US', 'Texas Trust Credit Union Theatre',    'on_sale',  'https://www.axs.com/events/1575411/taemin-tickets'],
      ['2027-04-23', '',           'Las Vegas',    'US', 'Dolby Live at Park MGM',              'on_sale',  'https://www.ticketmaster.com/event/2E006583D5075C9C'],
      ['2027-04-24', '',           'Los Angeles',  'US', 'Shrine Auditorium',                   'on_sale',  'https://www.axs.com/events/1726761/taemin-tickets'],
      ['2027-04-26', '',           'San Francisco', 'US', 'The Theater at Bill Graham Civic Auditorium', 'on_sale',  'https://www.ticketmaster.com/event/1C0065780ECCE4E3'],
    ],
  },
  {
    // New Year's Eve countdown show, free entry (Bandwagon, 2026-12-07)
    name:  "Mediacorp Let's Celebrate 2027",
    short: "Mediacorp Let's Celebrate 2027",
    dates: [
      ['2026-12-31', '',           'Singapore',    'SG', 'Siloso Beach, Sentosa',               'free',     'https://bandwagon.asia/articles/taemin-headlines-free-sentosa-nye-countdown-with-benjamin-kheng-shazza-micappella-whylucas-more'],
    ],
  },
];
