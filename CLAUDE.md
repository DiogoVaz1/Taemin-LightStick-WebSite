# LightStickWaves — Claude Context

## Stack
- Framework-free static SPA (`index.html`, served at `/`). No npm/bundler. Firebase Auth + Firestore + AppCheck. Vercel deploy.
- Dev server: Python `http.server` port 5500 via `.claude/launch.json`
- Font: Space Grotesk. Design tokens in `css/style.css` `:root` + overridden at runtime by `js/themes.js`

## Key Files
- `index.html` — SPA shell (1600+ lines). All views here, shown/hidden via `display`. Address: `lightstickwaves.com/` for Home, `/#concerts`, `/?tl=…#viewer` etc. (`_hashFor` in app-router.js: Home has no `#`).
- `css/style.css` — ~3300 line design system
- `js/player.js` — LightShow Studio logic (keyframes, BLE sync, timeline)
- `js/db.js` — Firestore CRUD (save/load lightshows)
- `js/app-router.js` — SPA router. Contains global `extractVideoId(url)` and `escapeHtml(s)` — do not duplicate these in other files.
- `js/i18n.js` — translations. Supported languages: **EN, PT, KO**. All UI strings need `data-i18n` attr + key in all 3 langs.
  - Attributes: `data-i18n` (text), `data-i18n-html`, `data-i18n-ph` (placeholder), `data-i18n-title` (tooltip). Text written by JS uses `t()` and, if it stays on screen, is refreshed in `_refreshDynamicI18n()` (app-router.js), which `applyI18n` calls on a language change.
  - Colour names: always `effectName(id)` (effects.js, keys `color_0`…`color_27`), never `EFFECTS[id].name` (Portuguese fallback only).
  - BLE status: `setStatus(state, () => t(...))` — pass a function so the text follows the language. Never put `data-i18n` on `[data-ble-text]`.
- `js/themes.js` — theme system. Always update BOTH `style.css` `:root` AND `themes.js` when changing colors.

## SPA Views
`#view-home`, `#view-controller` (BLE), `#view-studio` (editor), `#view-viewer`, `#view-lightshows`, `#view-community`, `#view-about`, `#view-help`, `#view-terms`, `#view-game` (Guess the Song), `#view-concerts` (upcoming TAEMIN concerts)

## LightShow Studio — State & Architecture
- `playerKeyframes[]` — `{ t, effectId, duration, brightness?, animation? }`. `animation`: `undefined`=Solid, `'flicker'`, `'wave'`, `'fade-out'`, `'fade-in'`. Wave/flicker can also have `animSpeed` (×, default 1; flicker max 1.5 because BLE ticks every 100 ms) and `animMin` (0–10, default 0); `brightness` is the maximum. Brightness over time = `animBrightness(kf, elapsed)` (player.js, also used by viewer.js); badge text = `bandBadgeText(kf)`. Defaults are deleted, not stored.
- `_selectedKfSet` (Set) — multi-select. `selectedKfIdx` — last touched.
- `_clipboard = { kfs: [] }` — copy/paste
- `#playerTrack` — single-zone timeline (56px desktop / 65px mobile). `contextmenu`=add/edit; `mousedown`=seek/pan/drag
- `#playerRuler` — draggable (mouse + touch): drag=pan, click/tap=seek. Handler: `onRulerMouseDown`.
- `updateCursor(t)` — updates cursor + `#playerTimeDisplay` (even when paused)
- `syncTick()` — 100ms BLE loop. Handles all `kf.animation` types incl. fade-in/out brightness interpolation
- Dragging a segment or its handles near the timeline edge scrolls the view slowly (`_edgeAutoScroll`, `setInterval` not rAF so it keeps going in background tabs).
- Player bar buttons: ▶, 🌐/🔒 visibility pill (`#studioVisibilityBtn`, shown when a saved show is open), zoom, Tap/BPM, ✕ Beat, 📁 File menu (`#studioFileMenu`: Export/Import), 💾 Save. Mark, Clear and Manager were removed (the BLE fab connects the lightstick). The bar is shared with the Controller.
- Mobile toolbars: `.mobile-add-bar` (always visible ≤600px) + `#mobileKfBar` (JS-toggled when kf selected)
- Band touch events MUST be `{ passive: false }` + `preventDefault()` — prevents browser scroll hijack
- **Mobile band interaction**: short tap = select (mobileKfBar); long-press 500ms = context menu (color/effects/delete)

## Utility Functions — Global (app-router.js, loaded first)
- `extractVideoId(url)` — YouTube URL → video ID. Single canonical copy in `app-router.js`. Do NOT re-implement.
- `escapeHtml(s)` — XSS-safe HTML escaping. Single canonical copy in `app-router.js`. Do NOT re-implement as `_esc`, `_escHtml`, etc.
- `siteAlert(msg)`, `siteConfirm(msg, { okText, danger })`, `sitePrompt(msg, value)` — themed in-site dialogs (Promises). **Never use the browser's `alert`/`confirm`/`prompt`** (they show the site URL and can't be styled or translated). Use `if (!(await siteConfirm(...))) return;` inside an `async` function.
- `formatTime(s, decimal=false)` — "M:SS" format. In `player.js`. Pass `decimal=true` for "M:SS.S" (studio time display only).

## Security (other users' data)
- Everything written by users (titles, names, messages, URLs, ticket fields) goes through `escapeHtml` before `innerHTML`. Ids placed inside `onclick="fn('id')"` must be validated first (entity escaping does not protect JS inside an attribute): tickets are filtered with `_ticketSafe` and the type with `_ticketType` (admin.js). `extractVideoId` only returns a valid 11-char id, so never build a thumbnail/embed from anything else.
- Admin = Firebase Auth UID: `ADMIN_UID` in js/admin.js (`isAdmin(user)`) and `isAdmin()` in the Firestore rules. Change both together.
- Firestore rules live in the Firebase console (not in the repo, Vercel would serve the file). Main points: `users/{uid}/**` owner only; tickets (`feedback`) are public, so the author's email is in `ticketContacts/{ticketId}` (admin + author only), written in the same batch as the ticket; messages enforce `isAdmin == (sender is admin)`; `likesCount` only moves ±1 in the same batch as the user's `communityLikes` doc (so like/unlike code must use a batch). Any new field on a validated doc must also be added to its `keys().hasOnly([...])` rule.
- `app.html` (the old address of the SPA), `viewer.html`, `player.html`, `my-lightshows.html`, `controller.html` and `community.html` are only redirects to `/` (keep `location.search` and the `#view` so old `?tl=`/`?post=` links work). Do not put code back in them.
- **Bluetooth must stay connected across views:** moving between views must never reload the page. Use `SPA.navigate(view, { tl })`, never `location.href = ...` to an internal address (`tools/check.js` flags it). The browser Back/Forward buttons go through `navigate(..., fromHistory = true)`.

## db.js Rules
- Keyframes loaded from Firestore or a file (`applyTimeline(tl)`, `importKf()`, both loaders in viewer.js) go through `cleanKf(k)` (player.js): it keeps every field (`{ ...k }`), adds `duration ?? 2` and clamps `brightness`/`animMin` (0–10) and `animSpeed`, because other users' shows reach the lightstick. Never pick only `{ t, effectId, duration }` or `animation`/`brightness` is lost.
- `saveCurrentTimeline()` serializes `playerKeyframes` directly AND syncs community post if `window._activeCommunityPostId` is set (show is public).
- `window._activeCommunityPostId` — set in `applyTimeline()`, updated in `setShowVisibility()`. Used to keep community post in sync on save.

## Terminology
- Keyframe segments are called **"segments"** everywhere in the UI (EN: "segments", PT: "segmentos", KO: "세그먼트"). Do NOT use "cues" in UI strings. i18n key: `card_segments`.

## CSS — Mobile Touch
- `.player-track`, `.player-band`, `.player-ruler` all have `user-select: none; -webkit-user-select: none; -webkit-touch-callout: none` — prevents text selection / iOS callout on long-press.

## Themes
- 5 themes in `js/themes.js`: `black` (default, pure `#000` bg), `white` (pure `#fff` bg, the only light theme), `wave` (SHINee), `solar` (Taemin), `liminal`. Each sets `--bg/--card/--text/--muted/--accent*` plus `--tint-a/--tint-b` (the `#bgTint` page glow; `transparent` on black). `applyTheme()` also sets `--surface` and `--card-solid` from `--card` and the `theme-color` meta, so never hardcode navy/purple greys in CSS. Every theme must set `--ink` (`255,255,255` on dark themes via `DARK_BASE`, `0,0,0` on white), `--kofi` and the `--shadow-*` vars, because `applyTheme` only overwrites what the theme sets. For hover/border/fill overlays use `rgba(var(--ink), a)`, never `rgba(255,255,255,a)`; for text on accent use `var(--accent-fg)`, not `#fff`. The theme menu swatch is the theme's own `--bg` with an `--accent` chip (no hex codes shown).

## Home (`#view-home`)
- Dashboard order: hero → **Today** (two cards: "Song of the day" by `_sgRenderHome` in song-game.js, read-only from `localStorage[SG_STORE_KEY]`; "Next concert" by `_ccRenderHome`) → Community → My Lightshows (`#homePreviewSection`, index-preview.js) → **Explore the site** (the `.nav-tiles`, one per part of the site; on phones they are the main menu, so keep every section there). Both cards render from `_homeEnter` and on a language change (`_refreshDynamicI18n`).

## Wide screens (≥1000px)
- Every app page uses the whole content area (`max-width: none`, side padding `clamp(1.5rem, 3.5vw, 4rem)`): Home, Community, My Lightshows, Controller, Concerts (each month's rows become a grid of cards) and Tickets. Studio and Viewer also fill the area (padding `clamp(0.75rem, 2vw, 2rem)`). About/Help/Terms (reading, line length), Profile (form) and Guess the Song (`.sg-page` 1100px: at full width the result video is far too big) stay narrow on purpose.
- `.comm-page` is styled in the inline `<style>` of `index.html` (it loads after `style.css`), so overrides for it go there.

## Guess the Song (`#view-game`)
- `js/song-game.js` (logic) + `js/song-game-data.js` (`SONG_GAME_SONGS`: `[youtubeId, title, altTitle, album, daily]`). One song per day for everyone, day = `floor(Date.now()/864e5)` (UTC). Song #1 = 2026-12-06 (the number is not shown anywhere in the UI; full reset that day, the game had just been announced: `SG_START_DAY` moved, the browser key became `lsw-songgame-v2`, and the Firestore collections `songGameScores` and `songGamePlayers` were emptied in the console). To reset again: change both constants and empty both collections.
- Song ids are YouTube Music art tracks ("TAEMIN - Topic", audio only, no intro). The clip starts at a random moment, the same for everyone that day (`_sgClipStart()`, seeded by the day, needs `getDuration()`). Clips 1/2/4/7/11/16 s via a hidden 1px `YT.Player` (`.sg-yt`, never `display:none`). The video is only shown after the game ends. Right after a **win**, if Play was tapped (`_sgPlayed`), the hidden player is kept and shown as the result video (`_sgLive`, class `.sg-yt-live`, `controls: 1`) and carries on from where the clip was: iPhone (Safari/Bluefy) only lets a player a tap already started play sound again, a new embed with autoplay stays paused there. If Play was never tapped, a new embed autoplays instead (`_sgAutoplay`, used once). The result is four siblings in `.sg-game`: `#sgResult` (info), `#sgYTWrap` (live player), `#sgResultVideo` (embed), `#sgResultFoot`. Re-renders only rewrite info and foot, never move an iframe (taking an iframe out of the page reloads it), so a language change or server sync does not restart the music; `_sgLeave` destroys the live player / removes the embed so the music stops when leaving #game.
- The YouTube iframe publishes the song title to the OS media controls. The page hides it with its own media session plus a quiet looping tone (`_sgSilence`, ~-54 dB) that plays from the click, is restarted every second and right after YouTube is unmuted, and plays 0.6 s after the clip stops. YouTube starts 1 s early and muted (`SG_PREROLL`) so the moment its audio becomes audible is known. Remaining gap: Firefox can still show the title for ~30 ms at the unmute. Firefox/Zen shows the most recently *audible* frame, Chromium the top frame that plays. Do not remove this without testing the Windows media overlay.
- **Two audio engines** (song-game.js, `_sgEnsureAudio`). If today's song has an iTunes track id in `SONG_GAME_PREVIEWS` (song-game-data.js, `{ youtubeId: itunesTrackId }`; the value is `[id, 'JP']` for Japanese releases, which are not in the US store the lookup uses by default; all songs have one), the clip is the 30 s Apple preview played with the Web Audio API (`_sgLoadPreview` / `_sgPrevPlay`): `itunes.apple.com/lookup?id=` (CORS ok, fresh URL every time) -> `audio-ssl.itunes.apple.com` m4a -> `decodeAudioData`. No `<audio>`/iframe means no OS media popup, so none of the media-session masking below runs in this mode. The clip start is random inside the preview (`_sgClipStart` uses the buffer duration, 5-9 s for a 30 s preview). On iPhone `navigator.audioSession.type = 'playback'` is set while playing so the silent switch does not mute it. Any failure (offline, iTunes rate limit, no Web Audio) sets `_sgPrevFailed` and falls back to the YouTube engine described above, so a song without an id still works. After a win the YouTube result embed is NOT autoplayed in preview mode (nobody heard the video, so there is no position to continue from). The result shows an Apple Music link (`sg_apple`), kept for Apple's terms (previews are promotional, link to the store). **Never use JSONP / third-party scripts for the Deezer API**: it has no CORS header, and a script tag would run Deezer's code with full access to the page. To add a song's id: iTunes search `taemin <title>` (add `&country=JP` for Japanese releases), pick the track whose album matches the data file (not a remix, instrumental or other-language version), copy `trackId`.
- Daily order: until 2026-12-16 a seeded shuffle of the `daily: 1` songs (49) per cycle (`_sgSongForDayOld`); from `SG_ALL_FROM` (2026-12-17 UTC) **every** song can be the song of the day (`_sgSongForDay`): the first new cycle is all songs that were not the song of the day yet (99), later cycles all songs, each cycle shuffled with its own seed. Days before the cutoff keep their song (tested: 0 differences). The `daily` flag only exists to keep those days the same, do not remove it. Adding/removing songs changes future days, so only do it knowingly. If this ships after `SG_ALL_FROM`, move the constant to a later day, or the song of the day changes for people who already played.
- Firestore: `songGameScores/{day}_{uid}` (create-only result) + `songGamePlayers/{uid}` (leaderboard totals), written together in one transaction. Rules live in the Firebase console, not in this repo. Players without an account keep progress in `localStorage[SG_STORE_KEY]` (`lsw-songgame-v2`) and do not enter the leaderboard.
- Account deletion is self-service and runs in the browser (Spark plan, no Cloud Functions): Profile → Delete account → reauth with password → `_deleteMyData(uid)` in js/profile.js deletes likes (and decrements counts, same batch), community posts, tickets + messages (messages first) + `ticketContacts`, `songGamePlayers` then `songGameScores`, timelines and `users/{uid}`, then `user.delete()`. The Firestore rules (console) allow owners to delete exactly these. **Any new per-user data must be added to `_deleteMyData` and to the rules.**
- A connected lightstick reacts through `_sgLightshow(kind)` (song-game.js): every **wrong guess** blinks red twice (`'miss'`; a skip does nothing), a lost game blinks red twice (`'lose'`), a **win** runs a ~5 s colour wave round the hue wheel (`EFFECTS_BY_HUE`, no white, `SG_WAVE_LAPS` laps) (`'win'`). Every effect ends with the light **off** (`0x12`, `_sgLightOff`); the Controller does not get its colour back. A new effect cancels the running one (`_sgLightRun`); leaving #game aborts it and turns the light off.

## Concerts (`#view-concerts`)
- `js/concerts-data.js` (`CONCERT_TOURS`: groups `{ name, short, dates }`, one group per tour or per one-off event such as a festival/countdown show; rows `[date, endDate, city, country, venue, status, url]`) + `js/concerts.js` (one list in date order, grouped by month, each row labelled with the group's `short`). Tour dates come from the official tour site (`CONCERTS_SOURCE`, taemintour.com); other events from official accounts, the organiser, or at least a reliable music outlet (link in `url`). Update `CONCERTS_CHECKED` whenever they are checked. Dates that have passed (compared with the visitor's own day) move to the "Past concerts" section (`<details>`, most recent first), so they stay in the file. Region chips (All/Asia/Europe/Americas/Oceania, only the regions that have dates) filter both lists. The Home "Next concert" card is filled by `_ccRenderHome`.
- Country = ISO code, names/months/weekdays come from `Intl` in the site language (no i18n keys). City-states (`_CC_CITY_STATES`: SG, MO, HK) show only the city, in the site language (`_CC_CITY_STATE_NAMES`); other cities keep the name in the data. The country also sets the region filter (`_CC_REGION_OF` in concerts.js): **a new country must be added there**, or it only shows under "All". `status`: `on_sale` (url = ticket button) / `sold_out` / `soon` / `free`; for the others a url shows as a small "Info" link. https links only.
- "Suggest an event" (`ccSuggestEvent`) opens the normal feedback form as a `suggestion` prefilled with `cc_suggest_tpl` (`openFeedbackModal({ type, message })`), so it is a normal public ticket and needs no new Firestore rules. Check those tickets before adding an event.

## Design Rules
- No animated bg orbs (removed). Static `#bgTint` radial gradient only.
- No gradient text (`background-clip: text`). No `text-shadow` on hero. No glow `box-shadow` on buttons.
- No glassmorphism on cards (blur only for modals/overlays).
- `preview_screenshot` hangs on localhost (Firebase AppCheck). Use `preview_inspect` instead.

## Icons (no emojis in the UI)
- Icons are Lucide (ISC licence, `img/icons-LICENSE.txt`), one SVG sprite `img/icons.svg` (a `<symbol>` per icon, generated by `tools/build-icons.js` from the files at `https://unpkg.com/lucide-static@<version>/icons/<name>.svg`; to add one: download it into a folder with the others, run the script, never edit the sprite by hand). In HTML: `<svg class="icon" aria-hidden="true"><use href="/img/icons.svg#name"/></svg>`; in JS: `icon('name')` / `iconText('name', t('key'))` (app-router.js, escapes the text; assign to `innerHTML`). `.icon` (style.css) draws with `currentColor`, so it follows the theme. `themes.js`, `i18n.js` and `effects.js` load BEFORE app-router.js: they cannot call `icon()`.
- Translation strings carry **no** emoji and no icon: the icon sits next to the `data-i18n` element (`<svg/> <span data-i18n="key">`), because `applyI18n` replaces the text. Text set by JS uses `innerHTML = iconText(...)`, never `textContent` (it would erase the icon).
- Kept on purpose: the 🟩🟥⬜⬛ squares of the Guess the Song result (it is the text people share) and the typographic arrow `↗` of external links.

## DELETED — Do Not Re-Add
- `playerFades` array and entire fade track system (removed Jun 2026). Fade In/Out now live as `kf.animation` on keyframes.
- `renderFadeTrack`, `showFadePicker`, `hideFadePicker`, `confirmFade`, `selectedFadeIdx`, `_ctxIsFade`, `_ctxFadeIdx`, `_pendingFadeType` — all gone.
- `ctx-fade-items` menu section in index.html — gone.
- `fadePickerOverlay` in index.html — gone.
- Second timeline zone (`.player-fade-band`) — gone.
- Duplicate helpers: `fmtTime` (viewer.js), `_escapeHtml` (viewer.js), `_escHtml` (auth.js), `_esc` (admin.js), `colorStrip` (my-lightshows.js), `_commExtractId` (community.js), `_pvExtractId`/`_pvEsc` (index-preview.js), `_extractVideoId` (create-show-modal.js), `extractVid` (viewer.js), `_tEsc` (tickets.js) — all removed. Use globals from app-router.js.
- `_renderNavbarAuth` (auth.js, the nav of the old standalone pages) — gone.

## Checks, agents and review
- `node tools/check.js` — automatic checks (syntax, EN/PT/KO key parity, missing keys, native popups, untranslated colour names, removed helpers, CRLF). Exit code 1 = must fix. Only add checks that have no false positives.
- `.claude/agents/security-reviewer.md` and `.claude/agents/mobile-ux-reviewer.md` — read-only reviewers of the branch diff. `/revisao` (`.claude/skills/revisao/SKILL.md`) runs the script + both agents before a merge to main.
- **Test account (signed-in tests):** a normal (non-admin) account whose credentials are in `.claude/test-account.local.json` (gitignored, never committed, never shown in chat). Use it only on localhost:5500 and only when the change needs a session; sign in through the site modal. It writes to the real Firestore: delete what tests create, never leave posts in the Community. Never use the owner/admin account for automated tests.
- **App Check on localhost:** `firebase-config.js` sets `FIREBASE_APPCHECK_DEBUG_TOKEN = true` only on localhost; the token printed in the console must be registered in Firebase Console → App Check → Manage debug tokens. A new browser profile prints a new token (403 errors until registered). The token is a secret (it bypasses App Check from anywhere): never paste it in chat, commits or reports; if it leaks, delete it in that console list. The dev server binds to 127.0.0.1 only (`.claude/launch.json`), because it serves the whole repo, including the local credentials file.
- `.vercelignore` keeps `*.md`, `.claude/`, `.wolf/` and `tools/` off the public site. Anything internal added later must be covered there too.

## After Every Change — Mandatory
1. **Mobile**: layout works ≤600px. Touch targets ≥44px. No right-click-only flows.
2. **Translations**: new visible text → `data-i18n` attr + key in EN + PT + KO in `js/i18n.js`.
