// ============================================================
// song-game-data.js - Songs for the daily "Guess the Song" game
//
// Each entry: [youtubeId, title, altTitle, album, daily]
//   youtubeId - YouTube Music art track ("TAEMIN - Topic"), audio starts at 0:00
//   altTitle  - Korean / Japanese title, also matched by the search box ('' if none)
//   daily     - 1 = was in the original song-of-the-day list (until 2026-12-16), 0 = not.
//               From 2026-12-17 (SG_ALL_FROM in song-game.js) every song can be the
//               song of the day; the flag only keeps the earlier days' songs the same.
//
// Every song here can be picked as a guess, so keep one entry per song
// (no remixes, instrumentals or language versions of the same song).
//
// WARNING: the daily order is a seeded shuffle, so adding, removing or reordering
// songs changes which song falls on future days (and, for the `daily` flag, on the
// days before SG_ALL_FROM). Past results are not affected (scores store the song id).
// ============================================================
const SONG_GAME_SONGS = [
  ['xrOQ2GhJ2xc', 'Guilty',                         '',          'Guilty - The 4th Mini Album', 1],
  ['013fSQiQVPs', 'MOVE',                           '',          'MOVE - The 2nd Album', 1],
  ['yVH_-yuKoPk', 'Advice',                         '',          'Advice - The 3rd Mini Album', 1],
  ['AJzLTlG-p4Y', 'Criminal',                       '범죄자',     'Never Gonna Dance Again : Act 1', 1],
  ['gIpT5vP5hy4', 'Heaven',                         '',          'Never Gonna Dance Again : Act 2', 1],
  ['wHH2M5eHtaI', 'FLOAT',                          '',          'PHASE 1 : Soft Violence', 1],
  ['2iVIUk9PrVI', 'WANT',                           '',          'WANT - The 2nd Mini Album', 1],
  ['A0Su3ECL2nM', 'Gooey',                          '',          'PHASE 1 : Soft Violence', 1],
  ['hlR4KyZA9UA', 'Danger',                         '괴도',       "The 1st Mini Album 'ACE'", 1],
  ['cQJgjab0teo', 'IDEA',                           '이데아',     'Never Gonna Dance Again : Act 2', 1],
  ['KVfbwvThRb0', 'Frankenstein',                   '',          'PHASE 1 : Soft Violence', 0],
  ['uQiwJAUmoW8', 'Press Your Number',              '',          'Press It - The 1st Album', 1],
  ['biTBGlnqOnc', 'PARASITE',                       '',          'PHASE 1 : Soft Violence', 0],
  ['hYetPDsyClA', 'Sexy In The Air',                '',          'ETERNAL', 1],
  ['hw0Xm7_Lgk8', 'PERMISSION',                     '',          'PERMISSION', 1],
  ['qJe3CaOP2OY', 'This Is The End',                '',          'PHASE 1 : Soft Violence', 0],
  ['v-wQizOUv2s', 'SKIN',                           '',          'PHASE 1 : Soft Violence', 0],
  ['Bn3GBb3ieng', 'Sober',                          '',          'PHASE 1 : Soft Violence', 0],
  ['sPKQAHObqRE', 'Easy Loving You',                '',          'PHASE 1 : Soft Violence', 0],
  ['GgSGjBQBmp4', 'Let Me Be The One',              '',          'PHASE 1 : Soft Violence', 0],
  ['hslGx8jGmyQ', 'The Rizzness',                   '',          'Guilty - The 4th Mini Album', 1],
  ['04mXKTe6rL0', 'Deja Vu',                        '',          'ETERNAL', 0],
  ['iWmYa5kHFQc', '1004',                           '',          'PHASE 1 : Soft Violence', 0],
  ['nt6wyPTEsNk', 'Veil',                           '',          'Veil', 1],
  ['h9vtvFtNy28', 'Sayonara Hitori',                'さよならひとり', 'Sayonara Hitori', 1],
  ['vrQuQCvo_xA', '2 KIDS',                         '',          'Never Gonna Dance Again : Act 1', 1],
  ['sgBkhQW2ZbI', 'Blue',                           '',          'Guilty - The 4th Mini Album', 1],
  ['NuyziY0q1_o', 'Famous',                         '',          'Famous', 1],
  ['bQtykP25A-g', 'Long Way Home',                  '',          'Long Way Home', 1],
  ['RhDTau8bVkY', "I'm Crying",                     '',          'Flame Of Love', 0],
  ['7jXS31HrKBI', 'Drip Drop',                      '',          'Press It - The 1st Album', 1],
  ['AqpqRMPcsMI', 'Think Of You',                   '안아줄래',   'Never Gonna Dance Again : Act 2', 1],
  ['MU1V2PAMW00', 'If I could tell you (feat. TAEYEON)', '',     'Advice - The 3rd Mini Album', 1],
  ['B5lc_6vaU2o', 'Snow Flower',                    '눈꽃',       'MOVE-ing - The 2nd Album Repackage', 1],
  ['hQ0N2Ioqdek', 'SAD KIDS',                       '',          'Advice - The 3rd Mini Album', 0],
  ['F-Zl7XePJmE', 'Night Away',                     '오늘 밤',    'Guilty - The 4th Mini Album', 0],
  ['PlYJZZJonN4', 'Horizon',                        '',          'ETERNAL', 1],
  ['SzgkD7NObc8', 'Black Rose (feat. Kid Milli)',   '일식',       'Never Gonna Dance Again : Act 1', 1],
  ['Q32Qi_rlpos', 'Pretty Boy (feat. KAI)',         '',          "The 1st Mini Album 'ACE'", 1],
  ['ajGsmvs4J2Q', 'Shadow',                         '',          'WANT - The 2nd Mini Album', 1],
  ['T59BOj1aNjc', 'Thirsty',                        '',          'MOVE - The 2nd Album', 1],
  ['E5r9dVj-dVA', 'Sexuality',                      '',          'Press It - The 1st Album', 0],
  ['d6zYuthp5So', 'G.O.A.T',                        '',          'ETERNAL', 0],
  ['g5mo1_sT3_0', 'Flame Of Love',                  '',          'Taemin', 1],
  ['Np0EeiysPaA', 'Day and Night',                  '낮과 밤',    'MOVE-ing - The 2nd Album Repackage', 1],
  ['3ic9P-FNpYo', 'Under My Skin',                  '',          'Taemin', 1],
  ['sj8xA2eDGNE', 'Not Over You',                   '제자리',     'Guilty - The 4th Mini Album', 1],
  ['U84EykCUMcE', 'She Loves Me, She Loves Me Not', '',          'Guilty - The 4th Mini Album', 1],
  ['WJZaE9RGkko', 'Say Less',                       '',          'ETERNAL', 0],
  ['F7upwJVSvfA', 'Strings',                        '',          'Advice - The 3rd Mini Album', 1],
  ['jLyfvvmR0rE', 'Heart Stop (feat. SEULGI)',      '',          'MOVE - The 2nd Album', 1],
  ['86G_jIw-85Y', 'Ace',                            '',          "The 1st Mini Album 'ACE'", 1],
  ['ImbbExIuC34', 'Waiting For',                    '해몽',       'Never Gonna Dance Again : Act 1', 0],
  ['R5JQUCFPCNo', 'Be Your Enemy (feat. WENDY)',    '',          'Never Gonna Dance Again : Act 2', 1],
  ['inp80qCfOGw', 'Artistic Groove',                '',          'WANT - The 2nd Mini Album', 1],
  ['S6uYL_7ghuc', 'My Day',                         '',          'Navillera (Original Soundtrack, Part 1)', 1],
  ['X4NKicLbTzQ', 'Rise',                           '이카루스',   'MOVE - The 2nd Album', 1],
  ['T271Va9sSA8', 'Pansy',                          '',          'Never Gonna Dance Again : Act 2', 1],
  ['pXxeZpSUsZM', 'Exclusive',                      '',          'Famous', 1],
  ['P1WdWGzT9gA', 'Just Me And You',                '',          'Never Gonna Dance Again : Act 1', 1],
  ['G7NW70kOURQ', "I Think It's Love",              '사랑인 것 같아', 'Never Gonna Dance Again : Act 2', 0],
  ['A0z4pz5DIKI', 'The Unknown Sea',                '',          'ETERNAL', 0],
  ['ugOuLbAO75I', 'Crush',                          '',          'ETERNAL', 0],
  ['IFtNthiaftc', 'Identity',                       '',          'Never Gonna Dance Again : Act 2', 0],
  ['lY6Plb6Y6-Y', 'Love',                           '',          'MOVE - The 2nd Album', 1],
  ['XK7PZA5zC2s', 'Hypnosis',                       '최면',       'Press It - The 1st Album', 1],
  ['MT1wYxM4c9c', 'FINALE',                         '',          'Veil', 0],
  ['E8yk7JyqyWY', 'Guess Who',                      '',          'Press It - The 1st Album', 0],
  ['F9TTxneaktI', 'Mystery Lover',                  '',          'Press It - The 1st Album', 0],
  ['RI8PVUnYH_c', 'Impressionable',                 '유인',       'Never Gonna Dance Again : Act 2', 0],
  ['AzFx8awgryE', 'Light',                          '',          'Advice - The 3rd Mini Album', 0],
  ['C2mYC0NXhoE', 'Already',                        '벌써',       'Press It - The 1st Album', 0],
  ['vGnwnrKgOck', 'U',                              '너란 말야',  '아름다운 그대에게 OST', 0],
  ['iwqSAR49BwM', 'Soldier',                        '',          'Press It - The 1st Album', 1],
  ['azDriieGufY', 'Strangers',                      '',          'Never Gonna Dance Again : Act 1', 0],
  ['J_NiZ3IYhL0', 'Stone Heart',                    '미로',       'MOVE - The 2nd Album', 0],
  ['-gzYUc17ZtM', 'Eclipse',                        '',          'Taemin', 1],
  ['iZYnVIn4Evs', 'Nemo',                           '네모',       'Never Gonna Dance Again : Act 1', 0],
  ['3wQWOKQX8NE', 'One By One',                     '',          'Press It - The 1st Album', 0],
  ['MvUwvKN2OBI', 'Holy Water',                     '',          'Taemin', 1],
  ['ZiS0uDqCHks', 'Do It Baby',                     '',          'Flame Of Love', 0],
  ['VNePyjxcxLs', 'Door',                           '',          'Flame Of Love', 0],
  ['F3B_mxhIjWQ', 'Experience',                     '',          "The 1st Mini Album 'ACE'", 0],
  ['4FL-ogV62yU', 'Play Me',                        '소나타',     "The 1st Mini Album 'ACE'", 0],
  ['spR8ds26Pbs', 'Clockwork',                      '',          'Never Gonna Dance Again : Act 1', 0],
  ['vUvsnAHHfwc', 'Into The Rhythm',                '',          'Taemin', 0],
  ['Ep2h1FtyHb4', 'Truth',                          '',          'WANT - The 2nd Mini Album', 0],
  ['SYbpJmmY2WM', 'Tease',                          '',          'Famous', 0],
  ['4DJiGPkC2BM', "What's This Feeling",            '',          'Taemin', 0],
  ['w99eIkbyqxc', 'Mars',                           '',          'Taemin', 0],
  ['vRpOkp1Vt0E', 'Wicked',                         '거절할게',   "The 1st Mini Album 'ACE'", 0],
  ['DDXXhfj4pKI', 'Never Forever',                  '',          'WANT - The 2nd Mini Album', 0],
  ['usL_y3Qq2A4', 'Colours',                        '',          'Famous', 0],
  ['962BC4YVjuo', 'Crazy 4 U',                      '',          'MOVE - The 2nd Album', 0],
  ['BJqsmRbVwgQ', 'Back To You',                    '',          'MOVE - The 2nd Album', 0],
  ['ZSq1UPtp0eg', 'Monologue',                      '혼잣말',     'WANT - The 2nd Mini Album', 0],
  ['NO-qYRA06-g', 'Slave',                          '',          'Famous', 0],
  ['hnPhZtt-17Y', 'Until Today',                    '오늘까지만', 'Press It - The 1st Album', 0],
  ['oD8KhbPrdGA', "It's You",                       '',          'Famous', 0],
  ['e9c0CLNdPZg', 'Sekaide Ichiban Aishitahito',    '世界で一番愛した人', 'Sayonara Hitori', 0],
  ['y2B37teFLbk', 'Draw',                           '',          'Draw (No Office Romance! X TAEMIN)', 0],
  ['QBWVcsEHu24', 'Tiger',                          '',          'Sayonara Hitori', 0],
  ['V33yN2ld3ew', 'Better Man',                     '',          'Taemin', 0],
  ['1pSni-MYs78', 'Final Dragon',                   '',          'Sayonara Hitori', 0],
  ['busu_9DoGik', 'Itsuka Kokode',                  'いつかここで', 'Flame Of Love', 0],
  ['9g877ohLqXI', 'Steps',                          '발걸음',       'Prime Minister & I (Original Soundtrack)', 0],
  ['xtuJkuoWUxg', 'Named (with JONGHYUN)',          '그 이름',      'Who Are You : School 2015 (Original Soundtrack), Pt. 6', 0],
  ['07aFznODtVA', 'Pinocchio (with BewhY)',         '피노키오',      'The Call Project No.4', 0],
  ['L-VxaSAic1k', 'My Choice (with UV)',            '니가 내 기준',   'The Call FINAL Project', 0],
  ['YfAvjrHuZss', 'Bones',                          '',          'STAGE FIGHTER(STF) Original, Vol. 2.5', 0],
];

// iTunes track per song (every song has one): a number = US store, [id, 'JP'] = that
// store (Japanese releases are not in the US one): the 30 s Apple preview
// is the audio of the game (see song-game.js). A song without an id plays from
// YouTube. Match the id to the same version as the YouTube track (not a remix,
// instrumental or other-language version).
const SONG_GAME_PREVIEWS = {
  'xrOQ2GhJ2xc': 1713694333,   // Guilty
  '013fSQiQVPs': 1296637199,   // MOVE
  'yVH_-yuKoPk': 1567180787,   // Advice
  'AJzLTlG-p4Y': 1530317820,   // Criminal
  'gIpT5vP5hy4': 1538577810,   // Heaven
  'wHH2M5eHtaI': 6804629431,   // FLOAT
  '2iVIUk9PrVI': 1451783261,   // WANT
  'A0Su3ECL2nM': 6804629736,   // Gooey
  'hlR4KyZA9UA': 910085726,   // Danger
  'cQJgjab0teo': 1538577809,   // IDEA
  'uQiwJAUmoW8': 1085060700,   // Press Your Number
  'hYetPDsyClA': 1786293727,   // Sexy In The Air
  'hw0Xm7_Lgk8': 6770655487,   // PERMISSION
  'hslGx8jGmyQ': 1713694334,   // The Rizzness
  'nt6wyPTEsNk': 1838675545,   // Veil
  'vrQuQCvo_xA': 1525651711,   // 2 KIDS
  'sgBkhQW2ZbI': 1713694581,   // Blue
  'bQtykP25A-g': 1886843602,   // Long Way Home
  '7jXS31HrKBI': 1085060699,   // Drip Drop
  'AqpqRMPcsMI': 1538577813,   // Think Of You
  'MU1V2PAMW00': 1567180790,   // If I could tell you (feat. TAEYEON)
  'B5lc_6vaU2o': 1322925953,   // Snow Flower
  'PlYJZZJonN4': 1786293728,   // Horizon
  'SzgkD7NObc8': 1530317821,   // Black Rose (feat. Kid Milli)
  'Q32Qi_rlpos': 910085728,   // Pretty Boy (feat. KAI)
  'ajGsmvs4J2Q': 1451783488,   // Shadow
  'T59BOj1aNjc': 1296637204,   // Thirsty
  'Np0EeiysPaA': 1322925952,   // Day and Night
  'sj8xA2eDGNE': 1713694336,   // Not Over You
  'U84EykCUMcE': 1713694335,   // She Loves Me, She Loves Me Not
  'F7upwJVSvfA': 1567180792,   // Strings
  'jLyfvvmR0rE': 1296637202,   // Heart Stop (feat. SEULGI)
  '86G_jIw-85Y': 910085725,   // Ace
  'R5JQUCFPCNo': 1538577812,   // Be Your Enemy (feat. WENDY)
  'inp80qCfOGw': 1451783274,   // Artistic Groove
  'S6uYL_7ghuc': 1609200282,   // My Day
  'X4NKicLbTzQ': 1296637203,   // Rise
  'T271Va9sSA8': 1538577815,   // Pansy
  'P1WdWGzT9gA': 1530318246,   // Just Me And You
  'lY6Plb6Y6-Y': 1296637200,   // Love
  'XK7PZA5zC2s': 1085060708,   // Hypnosis
  'iwqSAR49BwM': 1085060701,   // Soldier
  'h9vtvFtNy28': [1440657555, 'JP'],   // Sayonara Hitori (Japanese store)
  '3ic9P-FNpYo': [1440028758, 'JP'],   // Under My Skin (Japanese store)
  '-gzYUc17ZtM': [1440028645, 'JP'],   // Eclipse (Japanese store)
  'MvUwvKN2OBI': [1440028780, 'JP'],   // Holy Water (Japanese store)
  'NuyziY0q1_o': [1472504130, 'JP'],   // Famous (Japanese store)
  'g5mo1_sT3_0': [1440028659, 'JP'],   // Flame Of Love (Japanese store)
  'pXxeZpSUsZM': [1472504135, 'JP'],   // Exclusive (Japanese store)
  'KVfbwvThRb0': 6804629754,   // Frankenstein
  'biTBGlnqOnc': 6804629753,   // PARASITE
  'qJe3CaOP2OY': 6804629757,   // This Is The End
  'v-wQizOUv2s': 6804629752,   // SKIN
  'Bn3GBb3ieng': 6804629747,   // Sober
  'sPKQAHObqRE': 6804629751,   // Easy Loving You
  'GgSGjBQBmp4': 6804629744,   // Let Me Be The One
  '04mXKTe6rL0': 1786293735,   // Deja Vu
  'iWmYa5kHFQc': 6804629750,   // 1004
  'RhDTau8bVkY': [1440881525, 'JP'],   // I'm Crying (Japanese store)
  'hQ0N2Ioqdek': 1567180793,   // SAD KIDS
  'F-Zl7XePJmE': 1713694580,   // Night Away
  'E5r9dVj-dVA': 1085060706,   // Sexuality
  'd6zYuthp5So': 1786293724,   // G.O.A.T
  'WJZaE9RGkko': 1786293737,   // Say Less
  'ImbbExIuC34': 1530317823,   // Waiting For
  'G7NW70kOURQ': 1538577996,   // I Think It's Love
  'A0z4pz5DIKI': 1786293731,   // The Unknown Sea
  'ugOuLbAO75I': 1786293732,   // Crush
  'IFtNthiaftc': 1538577997,   // Identity
  'MT1wYxM4c9c': 1838675546,   // FINALE
  'E8yk7JyqyWY': 1085060703,   // Guess Who
  'F9TTxneaktI': 1085060705,   // Mystery Lover
  'RI8PVUnYH_c': 1538577811,   // Impressionable
  'AzFx8awgryE': 1567180788,   // Light
  'C2mYC0NXhoE': 1085060702,   // Already
  'vGnwnrKgOck': 854922224,   // U
  'azDriieGufY': 1530317822,   // Strangers
  'J_NiZ3IYhL0': 1296637205,   // Stone Heart
  'iZYnVIn4Evs': 1530318247,   // Nemo
  '3wQWOKQX8NE': 1085060704,   // One By One
  'ZiS0uDqCHks': [1440881630, 'JP'],   // Do It Baby (Japanese store)
  'VNePyjxcxLs': [1440881637, 'JP'],   // Door (Japanese store)
  'F3B_mxhIjWQ': 910085727,   // Experience
  '4FL-ogV62yU': 910085730,   // Play Me
  'spR8ds26Pbs': 1530317825,   // Clockwork
  'vUvsnAHHfwc': [1440028647, 'JP'],   // Into The Rhythm (Japanese store)
  'Ep2h1FtyHb4': 1451783499,   // Truth
  'SYbpJmmY2WM': [1472504133, 'JP'],   // Tease (Japanese store)
  '4DJiGPkC2BM': [1440028779, 'JP'],   // What's This Feeling (Japanese store)
  'w99eIkbyqxc': [1440028777, 'JP'],   // Mars (Japanese store)
  'vRpOkp1Vt0E': 910085729,   // Wicked
  'DDXXhfj4pKI': 1451783511,   // Never Forever
  'usL_y3Qq2A4': [1472504142, 'JP'],   // Colours (Japanese store)
  '962BC4YVjuo': 1296637201,   // Crazy 4 U
  'BJqsmRbVwgQ': 1296637206,   // Back To You
  'ZSq1UPtp0eg': 1451783549,   // Monologue
  'NO-qYRA06-g': [1472504132, 'JP'],   // Slave (Japanese store)
  'hnPhZtt-17Y': 1085060707,   // Until Today
  'oD8KhbPrdGA': [1472504140, 'JP'],   // It's You (Japanese store)
  'e9c0CLNdPZg': [1440657704, 'JP'],   // Sekaide Ichiban Aishitahito (Japanese store)
  'y2B37teFLbk': 1718019599,   // Draw
  'QBWVcsEHu24': [1440657571, 'JP'],   // Tiger (Japanese store)
  'V33yN2ld3ew': [1440028768, 'JP'],   // Better Man (Japanese store)
  '1pSni-MYs78': [1440657579, 'JP'],   // Final Dragon (Japanese store)
  'busu_9DoGik': [1440881642, 'JP'],   // Itsuka Kokode (Japanese store)
  '9g877ohLqXI': 854925207,   // Steps
  'xtuJkuoWUxg': 1000552996,   // Named (with JONGHYUN)
  '07aFznODtVA': 1678469372,   // Pinocchio (with BewhY)
  'L-VxaSAic1k': 1616619304,   // My Choice (with UV)
  'YfAvjrHuZss': 1773703731,   // Bones
};
