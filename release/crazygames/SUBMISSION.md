# Beyond the Ridge — CrazyGames submission (2026-12-29; first made 2026-12-10)

## Files
- `beyond-the-ridge-game.zip` — the game (index.html at the root; relative paths; 327 files, ~105 MB unpacked, 95 MB
  zipped; unpacked in `UPLOAD-THIS-FOLDER`; the big `.bin` grids left out — the game reads their packed `.pk`; the `tech*.bin` KEPT, the game reads them).
  Built WITH the server (`vite.config.ts BOX`): MULTIPLAYER is on the title. Checked as CrazyGames serves it
  (`scripts/harness/cgzip.mjs`, `SERVER=…`): ALL PASS.
- `covers/` — landscape 1920×1080, portrait 800×1200, square 800×800 (PNG; the key art; only the title as text).
- `video/` — preview videos, 17.4 s, H.264, 30 fps, no sound, the cover as the first frame:
  `landscape_1920x1080.mp4` (16:9, 34 MB) and `portrait_1080x1620.mp4` (2:3, 23 MB). The shots: the plane over the
  lake · the lookout tower at dawn · four co-op cars racing up a hill · rain from the driver's seat · the snowland ·
  king of the hill · the winch tow · the wrecker lifting a car · a blizzard · the garage · the falls · the World Tree.
  (`scripts/harness/promo.mjs` the footage on a virtual clock, `promocut.mjs` + `promo_edit.json` the cut.)
- `screenshots/` — eleven 1920×1080 stills from the same footage, for the description or anywhere else.

## Form
- **Name**: Beyond the Ridge
- **Genre / tags**: Driving · Off-road · Open world · Exploration · Multiplayer · 3D · Casual
- **Orientation**: landscape
- **Platforms**: desktop (mobile: not yet tested on a real phone)
- **SDK**: HTML5 SDK v3 — loadingStart / loadingStop, gameplayStart / gameplayStop, happytime, muteAudio, device type.
- **Multiplayer**: yes — co-op, up to 4 a room (public, invite-only, friends; CrazyGames' room and invite link).
- **Progress save**: pick **"Yes, using the Data Module from the CrazyGames SDK"** (since 2026-12-23: `src/store.ts`). Then check
  it once in their Preview tool: play, close, open again — Continue.
- **Ads**: none.

## Description (suggested)
Drive a battered 4×4 into a wild valley and see what's beyond the ridge. Climb muddy back roads, cross rivers and
broken bridges, and push on into the snow country at Long Mere — where the snow settles on your truck and a blizzard
can swallow the road. Reach the lookout towers to lift the fog off the map, find waterfalls, an island in the lake and
a giant World Tree. Play with up to three friends: convoys, hill climbs, races and king of the hill. Winch a friend out
of the mud, tow their wreck home with the tow truck, or take the bush plane up. Pick from 19 off-roaders, repair and
upgrade them in the garage, and watch your fuel — or call Hank. Crash hard and the truck shows it. Rain, snow, sunsets
and night all come and go.

## Controls
- W A S D / arrows — drive · Space — handbrake · F — get out / in (a car, the plane, the tow truck)
- E — winch (point at a tree, a stump or a friend's car), open a crate · I — the tow truck's lift
- Mouse — look · M — map · J — notes · Q — action wheel · L — lights · P — wipers
- Esc or ` — pause
- Touch: ◀ ▶ steer, GAS / BRAKE, drag to look, the door button to get out

## Update notes (2026-12-29)
- Smoother on slower computers: the game lowers its resolution by itself where that helps. Press / for the best look.
- Your first car is ready sooner after you choose it.
- After your first tower: a short first race to Hank's garage.
- A bar under your money shows how close you are to the next car.
