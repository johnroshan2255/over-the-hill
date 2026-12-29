# Going live on CrazyGames — the check (2026-12-10)

The user: *"if we are going to make it live for CrazyGames, check all the things we need to do"*. Their rules read
that day (docs.crazygames.com — requirements: intro, technical, gameplay, quality, multiplayer, ads, account
integration, game covers; the SDK's game / data / user pages; sitelock; Basic Launch metrics) against the game as it
stands, measured where it could be. CrazyGames launches in two steps: **BASIC LAUNCH** (no ads, the SDK optional, 7–21
days, ≥ 500 plays, judged on play time, day-1 retention, conversion and — from 23 Nov 2026 — the cover's click-through)
and, if the numbers are good, **FULL LAUNCH** (the SDK in full, ads, accounts, cloud saves).

Measured: `scripts/harness/cgdownload.mjs` (the production build, a fresh browser, a stand-in SDK recording the calls —
what they measure), `scripts/harness/cgsizes.mjs` (their frame sizes at DPR 1: title, HUD, pause).

## Where it stands

| rule | where we are |
|---|---|
| initial download ≤ 50 MB (to the first `gameplayStart`) | **24.8 MB** ✓ (the title 19.9, PLAY → the film 23.0, the film's end — `gameplayStart` — 24.8) |
| ≤ 20 MB for the MOBILE HOMEPAGE | **✗ 4.8 MB over** — not eligible there till cut |
| total ≤ 250 MB, ≤ 1500 files | 120 MB, 295 files ✓ (26 MB of it the raw `valley/*.bin` the game never fetches — the `.pk` are read; leave them out of the upload) |
| relative paths | ✓ (`base: './'`, `paths.ts`) |
| SDK: loadingStart / Stop, gameplayStart / Stop | ✓ (`platform.ts`; `gameplayStart` after the film for a new game, at 93 s) |
| their mute setting | ✓ |
| their device detection, not touch | ✓ for the controls (`DeviceProfile.ts` reads `platform.device` first); ✗ three hints still read `(pointer: coarse)`: the film's "Hold to skip", the garage's "Swipe to rotate", Weapons (off) |
| no fullscreen button of ours | ✓ hidden on CrazyGames (`oth-fs-none`) |
| `user-select: none` on the body | ✓ |
| iOS audio resumed on a touch | ✓ (`Audio.ts`: touchend / pointerup / keydown) |
| the app's safe areas | ✓ the menus and HUD panels pad by `env(safe-area-inset-*)` — not seen in their app |
| physics the same at 144 / 165 Hz | ✓ by design (the physics a fixed 60 Hz step) — not run at 144 Hz |
| English | ✓ (no translations; their locale not needed) |
| PEGI 12 | ✓ the guns are OFF (`features.ts WEAPONS_ON`); left: fists (J / U) on foot, cars crashing and burning — fine for 12 |
| no cross-promotion, no external links or logins | ✓ none |
| original name and art | "Beyond the Ridge" — not searched against existing games yet; the key art is ours; every bought / free asset in `ASSETS.md` — its licences to be read once for commercial use |
| text legible at DPR 1 in 821×462 … 1080×607 | mostly; the smallest text 10–11 px ("OBJECTIVE", "HANK · ON THE RADIO", "THE VALLEY", "WITH FRIENDS", "0 ◆"); on 800×450 Hank's line runs off its card and the radio card covers the objective's |
| land in gameplay at once (full launch; ≤ 1 click) | ✓ since 2026-12-10 (latest): **the film OFF** (`features.ts FILM_ON`, its code not even fetched) — PLAY, then driving; 22.0 MB to `gameplayStart` (the music after it) |
| the multiplayer flows (room, invite link, instant multiplayer, join listener, usernames shown, `disableChat`, a chat filter) | ✓ built (`platform.ts`, `filter.rs`) — never run against their real SDK or their preview |
| lobby size | 4 (`MAX_ROOM`) — to be said when the build is uploaded |
| ads | none — right for Basic Launch ("no external ads") |
| progress saved to the account (full launch) | ✓ their Data module (2026-12-23, `src/store.ts`) |
| CrazyGames account → our co-op account (full launch) | ✗ the co-op account is a name we make; their username shown, their userId / token not used |
| privacy notice (we keep names, chat, reports, IPs for the rate limits) | ✗ none |
| covers: 1920×1080, 800×1200, 800×800, a preview video | ✗ to make (the title's key art the start — no words but the title, no borders, no logos) |

## What to do, in order

### Before BASIC LAUNCH (must)
1. **The server live** — co-op needs the box (`docs/NEXT_coop.md` §1: rent it, `backend/deploy/`, `OVERHILL_ORIGINS=https://*.crazygames.com`
   (their files come from `<game>.game-files.crazygames.com`; the iOS app embeds them, the game's own origin stays https),
   UDP 5290 open, an hour of load) and the build made with `VITE_SERVER=https://<the box>`. Without it: co-op hidden on
   CrazyGames, or it fails on every click.
2. **The film and "land in gameplay"** — the user's call: keep it (a new game's alone), cut it to ~20 s, make its skip a
   plain click / tap with a SKIP button always shown, or play it only after the first drive. A short skippable one is
   the safe way; play time and retention are what Basic Launch is judged on, and 85 s before the wheel is long.
3. **Legible at 800×450** — no text under 12 px; Hank's card and the objective's not on top of each other on a phone.
4. **The upload**: the production build without the `.bin` files; a check of the zip in **their Preview tool** (the SDK
   for real: `loadingStart` → `gameplayStart`, mute, the room / invite on their bar, `disableChat`).
5. **The covers and a 15–20 s preview video** (the film's best shots are most of it); the description and the controls
   for the form; the orientation: landscape.
6. **Licences** — read `docs/ASSETS.md` once for anything not free for commercial use; search the name.
7. **A privacy notice** — a line on the title / CO-OP screen with a link (what the server keeps: the name, the chat,
   reports, the IP for limits), as their user-consent rule asks of a game that keeps more than their SDK does.

### Should, for the numbers (play time, retention, conversion, click-through)
8. The **phone** — nothing has run on one (`docs/PLAN_phone_test.md`); their mobile players are most of the traffic.
9. **≤ 20 MB** to `gameplayStart` for the mobile homepage: 4.8 MB to find — what loads behind the title (19.9 MB:
   the map's grids, the car, the shaders, the music) looked through with `download.mjs`; `amb_pond.mp3` is fetched three
   times during the film (1.1 MB for one 0.46 MB file).
10. **Chromebooks with 4 GB** and **Safari** — CrazyGames turns a game off on either if it runs badly: a Safari run on
    the Mac (WebGPU there), the memory after an hour (`leakprof.mjs`).
11. Their device type for the three `(pointer: coarse)` hints; WASD shown as ZQSD on an AZERTY keyboard (the keys
    already work — the game reads physical keys).

### For FULL LAUNCH (after Basic Launch's numbers)
12. (DONE 2026-12-23, `src/store.ts`) **The SDK's Data module** (or their Automatic Progress Save, allowed — no purchases) for the journey, the journal,
    the regions, the cars' damage, the day's crates — the same keys `save.ts` writes.
13. **Their accounts**: `getUserToken()` checked on our server, the co-op account made from their userId, their
    username and avatar; guests still play; no logging out.
14. **Ads** through their SDK only: midgame at natural breaks (out of a garage, after an event's results — never while
    driving or in a count), rewarded for a bonus with a ◆ alternative (double a crate's pay, a free repair, a tow
    truck), the sound muted while one plays, the game going on when none comes or an ad-blocker is on.
15. Esc is fullscreen's own key on their page — a second pause key (P is the wipers: another) so no one is thrown out
    of fullscreen to pause.

## Done (2026-12-10, later — the user: "apart from the server do all the other things, make the images and videos, and
make a zip; the video must be eye-catching, all the unique things")

The upload is in `release/crazygames/` (committed; the combined zip not — over 100 MB): `beyond-the-ridge-game.zip`, `covers/`,
`video/`, `SUBMISSION.md` (the form's text, the controls), and all of it in `beyond-the-ridge-crazygames.zip`.

- **The film's SKIP** — a button always there from 1.2 s, one click or tap ends it; Space, Enter or Esc too (`Intro.ts`).
  No pointer lock while the film plays (a key took it and hid the cursor — `mouseLook.ts lookBlocked`, `oth-film`).
  `introcheck.mjs` clicks it.
- **Text ≥ 12 px** at every one of their frames (font sizes under 12 raised in `index.html`, `menu.css`,
  `garage.css`; `.oh-item small` `max(12px, .5em)`); on a phone Hank's card goes under the quest line, never over it
  (`Tour.place`). `cgsizes.mjs`.
- **Their device, not the pointer** — `body.touch` from `isMobileDevice()` at boot (`src/main.ts`); the film's skip,
  the garage's rotate hint and its CSS read it.
- **No CO-OP without a server** — `api.ts COOP_ON`: on `*.crazygames.com` with no `VITE_SERVER`, the title has no
  CO-OP, invites and instant multiplayer are ignored (`?coop=1` forces it). A build with the server brings it back.
- **Privacy & credits** — on the title (bottom left) and in How to play (`HowTo.about`): what is kept where, the CC BY
  recordings' authors (their licence), the rest credited.
- **A second pause key** — `` ` `` or Pause (Esc is the browser's own in their full screen).
- **The night bed** 320 → 128 kbps (11.7 → 4.6 MB). (The Ogg beds made MP3 too were put back: Chrome fetches a whole
  MP3 for a media element and only the part played of an Ogg — 30.5 MB to `gameplayStart` against 26.)
- **The name**: no other "Beyond the Ridge" found; CrazyGames has **Ridgebound** (off-road, "beyond the next ridge") —
  near enough to mention.
- **The covers** — the key art's own painted title cut out (keyed on its orange and cream, `title_lockup.png`) and set
  over crops of the art: landscape (the art itself), portrait, square.
- **The videos** — `scripts/harness/promo.mjs`: the game drawn on a VIRTUAL CLOCK (rAF, `performance.now`, `Date.now`
  the harness's: each frame exactly 1/30 s, smooth however slow headless Chrome is), the film whole at 1080p and
  extra scenes (a car burning and blowing up, the garage's turntable; the World Tree at night tried — too dark, the
  film's daytime shot used); `scripts/harness/promocut.py` cuts them: the cover 0.5 s, a 0.3 s dissolve, then the
  convoy, the rain from the driver's seat, the plane, the fire and the blast, the hilltop at sunset, the tow, the
  garage, the falls, the World Tree, the drive home — 16.9 s, landscape and a 2:3 portrait (the 16:9 frames' strip,
  placed per clip).
- **The zip checked as they serve it** — `scripts/harness/cgzip.mjs`: unpacked under a folder of a static server at a
  `*.crazygames.com` name, their SDK stood in for: the title with no CO-OP, PRIVACY & CREDITS, PLAY → the film → one
  click on SKIP → play and `gameplayStart`, no request to a server, nothing missing, no error — ALL PASS.

**The server (2026-12-12)**: live on the box, and every build names it (`vite.config.ts BOX`); the game's zip rebuilt
with it and `cgzip.mjs SERVER=…` ALL PASS — MULTIPLAYER on the title (docs/REST.md §00000). The combined upload zip
not rebuilt yet; the box's `OVERHILL_ORIGINS` to set to CrazyGames' (it answers any page now).

**Still open**: a phone, ≤ 20 MB for the mobile homepage
(25–26 MB now; the stream and wind beds streamed under the film are ~3.6 MB of it — playing the film without the
world's beds would bring it near, the user's call), Safari / a 4 GB Chromebook, the crash itself on video (the run-up
stalled on a boulder: only the fire and the blast are in), their Preview tool with the real SDK, and FULL LAUNCH's
Data module, accounts and ads.


## 2026-12-21 — the upload made again: every feature in the video, the server in the build

The user: "commit it and push and deploy it, make it ready for crazygames, make the videos and images needed … the video
must cover all things so that users will play the game … the plane, the events and all".

- **The game's zip** rebuilt from `main` (the snowland's steps 1–4 in it) and checked as they serve it
  (`cgzip.mjs SERVER=…`): ALL PASS — MULTIPLAYER on the title, PLAY → play, `gameplayStart`, nothing missing, no
  error. 309 files, 82 MB. **The `tech*.bin` must ship**: the technical districts' land (`mapPrep.techBakes`, since
  2026-12-17) reads them — the old recipe's "leave the .bin grids out" 404'd them (and read a 404 page as the land's
  lift). Only height / far / mask / mud / trail.bin are left out (their `.pk` is what loads).
- **The video, 17.4 s** (their cap 15–20 s, ≤ 50 MB: 34 and 23 MB), twelve shots — the plane over the lake, the lookout
  tower at dawn, four co-op cars racing up a hill, the rain from the driver's seat, the snowland, king of the hill, the
  winch tow, the WRECKER lifting a car, a BLIZZARD, the garage, the falls, the World Tree. `promo.mjs` runs on Windows
  now (its Chrome and ANGLE by platform) and has two new scenes: `snow` / `snow:blizzard` (the snowland's road at
  13:00, the car a minute under the fall first, then driven) and `wrecker` (the lift going up, then the tow, from
  beside the truck). The cut by ffmpeg alone — `promocut.mjs` with `promo_edit.json` (no Python on the laptop; the
  `.py` kept). The crash scene dropped: its car no longer catches fire from `shot` (weapons off), and the camera sat
  behind a tree.
- **Screenshots** — eleven 1920×1080 stills from the same footage (`screenshots/`).
- **The covers** kept: the key art with its own title, as their rules ask.
- **Found by the footage**: the snowland's roads threw the dirt's BROWN dust — now white powder (`Dust.ts`, by
  `snowCover` where the tyre rolls).

Still open: their Preview tool with the real SDK, the box's `OVERHILL_ORIGINS`, a real phone, ≤ 20 MB for the mobile
homepage, FULL LAUNCH's Data module / accounts / ads.
- **2026-12-22, afternoon**: the zip made again (99.6 MB, 321 files — the map prepared in the build, `ready.*.pk`, is 17.5 of
  it; every `.bin` but the valley's `tech*.bin` left out), `cgzip.mjs` against the box ALL PASS. Under GitHub's 100 MiB by ~5.
- **2026-12-22, evening — UNDER 20 MB**: 19.64 MB to `gameplayStart` (28.2 before): docs/REST.md's newest section. The zip made
  again (95.6 MB), `cgzip.mjs` against the box ALL PASS. The film stays off, every device.
- **2026-12-22, night**: the zip made again — 19.24 MB on a slow machine too (it was 20.40 there: the wind and the forest fetched before
  play), no fullscreen button of ours even with their SDK blocked: docs/REST.md's newest section. `cgzip.mjs` ALL PASS.
- **2026-12-23 — PROGRESS WITH THE PLAYER'S CRAZYGAMES ACCOUNT** (the user: "use theirs" — over our own server): all the player's
  keys go through `src/store.ts`: `localStorage` everywhere, their DATA MODULE on CrazyGames. Form: "Yes, using the Data Module".
  The page waits for the SDK before it reads anything (0.3–1 s with the real one; the script 8 s at most, then the account's
  data 12 s); too late, blocked or switched off: that visit is the browser's, the account's save NEVER written over. The
  device's own (graphics, sound, a shader fallback) stays in the browser. Saved every 6 s there (20 elsewhere): a closed tab's
  last save can't reach the account. Their limit is 1 MB: the fullest save there can be is under 600 KB (`test:store`).
  NOTHING imported by the page before the SDK may read a setting as it loads (`Damage.ts DAMAGE_ON`). A new key of the player's:
  `store`, never `localStorage`. `npm run test:store`; `cgsave.mjs` (a release build; their real SDK, one account on two
  computers, off, blocked, late). A real signed-in account checked
  in their Preview (Continue, the km and the ◆). **"PAGE UNRESPONSIVE" THERE** (the user, that night): their Preview writes a line
  in its log for every SDK call, and `gameParams()` asked the Data module each time — 28 000 elements in half a minute: the save
  is HELD in `store.ts` now, the SDK asked once at the start and told only of changes (`cgsave.mjs` counts the calls). The game
  open in two tabs: their page shows "Conflicting game progress" — theirs, as it should.

## LIVE — BASIC LAUNCH (2026-12-24)

https://www.crazygames.com/game/beyond-the-ridge — Basic Launch 2026-12-24 → 2027-01-14 (game id 270354), desktop only (their Preview
page says "desktop, mobile, tablet" whatever is ticked: the public page is the one to read). An update: "Submit new version", the
folder `release/crazygames/UPLOAD-THIS-FOLDER`; their FAQ says an update in Basic Launch goes live at once, the portal says their content team reviews it after the QA tool — test it first either way; never "Restart Basic Launch" for that.
Locked meanwhile: name, category, tags, the multiplayer options (submissions@crazygames.com). THE SERVER MUST STAY UP, its wire
in step with the version live there: a `proto/` change needs both, the server first.

The update made that day: the PRIVACY text alone (`HowTo.ts` — the performance report of `net/report.ts` and typed chat, both left
out before); every other file the same as the live build's but for names.

Found in that update's Preview: PRIVACY & CREDITS on the title could not be CLICKED (the hints' strip, `.oh-hints`, lay over it — in the
first live version too; `cgzip.mjs` had used `.click()`, which goes through anything), and with the longer text BACK was under the edge at
836×426. Both fixed (`menu.css`, `index.html`); `scripts/harness/titleclick.mjs` clicks the title and its screens with a real mouse at three sizes:
run it on every build before an upload.

## The second update (2026-12-25) — the client only, nothing of the server's

Why: the monitor's first day — median 1.5 min played, 29 % stayed 3 min, under 30 fps 20 % did (others 36 %); nobody seen with others.

- **Played as a newcomer** (keys only): W alone put the car in a tree at 0:15 with no way out. A tutorial drive is WATCHED (`Tutorial.watchDrive`):
  S when it comes in too fast, R BACK ON THE ROAD when stuck (off the road, or the pedals pressed and nothing come of it — `rescue`, `astray`);
  no DRIVING card over someone already driving; a crate rolled past sends you back to it (`cratepast.mjs`).
- **F dead up to 10 s after getting out with W held** (live since the first version): the turn to face along the car fought the walk and its cut
  never ended — half a second at most now (car and plane, `main.ts`). The ladder's reach 1.3 → 2.6 m.
- Hank within seconds in the lesson; the winch not on E before its lesson; the first race once down from the first tower and back at the wheel
  (`SoloRace.first`).
- **Graphics**: ULTRA for every PC; a small one only MSAA 2× and thinner grass (`pcGpuClass`). GAME FEELING SLOW? (`SlowCard.ts`): under 30 fps for
  10 s, the player's choice — 75 % resolution; `/` or LOOK on the top bar turns it back. A lost graphics device: the lighter way next load.
- **Co-op**: a host comes back where they were, a joiner always by the host; MULTIPLAYER second on the title; a dropped connection tried twice more
  (`api.ts AGAIN`: reads, a player made, a game made).
- Checked on the packed folder: `cgzip`, `cgsave`, `cgdownload` (19.0 MB to `gameplayStart`); `coopmenu`, `tutorial`, `coopplace`, `coophost`.
- OPEN: `firstlook.mjs` FAILS on this laptop (CPU ×4, ~15 fps the first seconds) — the version before the same, side by side; solo races over
  1 km not shown winnable; the world's build ~14 s of a slow PC's load.

## The upload made again (2026-12-28) — the client only, nothing of the server's

From `3e01228` (the short start, Hank at half damage) on top of 2026-12-27's start (the three cars, the 7-day bonus): 327 files, 95.2 MB
zipped, 19.57 MB gzipped to `gameplayStart`. On the packed folder: `cgzip`, `titleclick`, `cgsave` ALL PASS; on a test build of the same
source `startpick`, `daily` ALL PASS, the short start and the damage panel played by keys. `cgsave.mjs` takes a car and the bonus now
(nothing is saved before a car is taken). `dmgcall.mjs` still expects the panel of before (nothing under 60 %, never open by itself).

## Slow PCs, the first car, a goal after the first tower (2026-12-29) — the client only, nothing of the server's

From the launch's numbers (13 / 20, 14 needed; 39 % of games under 30 fps, 22 % under 15; 35 % past 3 minutes). The user's yes to all three, and
"if a system has power then must get high at 60 or ultra at 60".

- **THE RESOLUTION BY ITSELF** (`SlowCard.ts auto`; it was only ever asked): under 20 fps 67 %, then 50 %; a STRONG PC (`quality.ts strongPc`: its
  GPU's class ultra / high) short of 54 fps 90 %, then 75 %, its level never lowered. Only once the frame rate has settled, never where the processor
  is the limit; each step is checked, then the bigger picture put back 3 s — kept only where that is slower again (a slow processor speeds up by
  itself as the start's yard is left: 18 → 28 fps, and the resolution got the credit). LOOK · BEST (/), a card answered or a resolution set in
  SETTINGS: never again. 20–30 fps on a weak PC: asked, as before.
- **THE CAR TAKEN COMES IN ~3 s, not ~17** (CPU ÷ 4, 4 cores): fetched as its card opens, and nothing else goes on behind it (`breath.ts holdTurns`).
  The first 10 s of driving are NOT faster (~18–20 fps there): mostly the start's yard itself — driven back to later, 25 fps against 32 further out.
- **THE FIRST RACE** ends by the nearest garage (798 m, 3:10 from Fork Lookout; it was always the 5-minute kind there: every short course was refused
  for the slow hillside down from the tower). **THE NEXT CAR**: a thin bar under the money, green when it can be bought; said after the first tower
  and each race won (`main.ts nextCar / sayNext`).
- Cost: no draw, nothing a frame but a few sums; to `gameplayStart` 19.57 MB, as before.
- Checked: `levels.mjs` (fourteen systems, strong PC to entry phone: all pass; the ultra PC 137–143 fps at 1080p and 4K, untouched), graphics-limited
  (an 8K picture) 41 → 80–97 fps; the tower → car → race → next car played by keys; the zip: cgzip, cgsave, titleclick, cgdownload. NOT checked: a real
  weak PC, a real phone, co-op between players. No graphics card at all (software drawing): not playable, before or after.
- The first race driven for real from the tower by the autopilot: won with ~65 s left. `solorace.mjs` FAILS one step ("there in time") when its
  second offer is a 25-30 s sprint begun off the road (the autopilot does 8 km/h there) - the build before does the same; `dmgcall.mjs` still
  expects the damage panel as it was before 2026-12-28.

## The slow PC played by hand (2026-12-29, later) — the client only, nothing of the server's

The user: "reduce CPU and GPU and check … make sure the player won't think, oh, a low-res game". `9a677c2` played from PLAY to the first race in
a real browser, the processor ÷ 4 and a graphics card stood in for (a cost for each pixel drawn). Found and changed:

- **Never under 67 % by itself** (`SlowCard.ts`): at 50 % the car, its wheels and the trees show their pixels; at 75 % nothing is seen, at 67 % a
  little softer. Still under 20 fps at 67 %: ASKED (STILL SLOW? — FASTER 50 % / KEEP THIS LOOK).
- **GAME FEELING SLOW? came up in the middle of its own look** and held it at the full resolution (14 fps) till answered: it waits now.
- **A stale figure** (`breath.ts turnMs`): the last background job's time never cleared once the jobs were over — taken for the processor's, so the
  resolution was never tried. A turn is its own frame's now, cleared when there's nothing left to do. (Not in the version live: `3e01228`.)
- The message says "Smoother game on", not "Resolution lowered".
- Measured: 14 → 21–26 fps on the drive, the tower, the map, the race (won); a normal PC stays at 100 %. NOT checked: a real weak PC, a phone, co-op;
  `levels.mjs`, `slowcard.mjs` not run again since.
- The packed folder itself then played the same way, by keys (the crate, R when stuck, the tower, the map, damage at 67 % → Hank, the race's finish
  and pay): all fine at 22–28 fps. Seen, older and left: hairline gaps in the ground of the steep bank by the lake west of the start (~ −480, −300),
  at 100 % too — trees hidden, still there.
- **Checked again that evening** (a test build of `2dc548e`): the start played by keys, the first race driven by the autopilot (won, ~65 s left);
  `slowcard` 17/17; `stillslow.mjs` (new: STILL SLOW? — Y, N, no faster) ALL PASS; `levels.mjs`: 14 of 15 (no graphics card: unplayable, as before),
  the same fps as the build before (143 strong, 69 / 42 / 32 / 31 by class; phones 72 / 31 / 22). Fixed: 50 % no faster went back to 67 % but said
  "the best look is back". The upload made again: 327 files, 19.52 MB to `gameplayStart`; cgzip, cgsave, titleclick ALL PASS.
- A laptop gone slow (every figure halved for half an hour, `test:moto`'s 25 µs step at 65) read as a slower build: run the build before beside it.
