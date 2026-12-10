# Beyond the Ridge — CrazyGames submission (2026-12-10)

## Files
- `beyond-the-ridge-game.zip` — the game (index.html at the root; relative paths; 290 files, ~86 MB unpacked).
  Built WITHOUT a server address: CO-OP is hidden on CrazyGames until a build is made with
  `VITE_SERVER=https://<the server> npx vite build` (then re-zip — see docs/CRAZYGAMES.md).
- `covers/` — landscape 1920×1080, portrait 800×1200, square 800×800 (PNG; only the title as text).
- `video/` — preview videos, 16.9 s, H.264, 30 fps, no sound, the cover as the first frame:
  `landscape_1920x1080.mp4` (16:9) and `portrait_1080x1620.mp4` (2:3).

## Form
- **Name**: Beyond the Ridge
- **Genre / tags**: Driving · Off-road · Open world · Exploration · 3D · Casual
- **Orientation**: landscape
- **Platforms**: desktop (mobile: not yet tested on a phone)
- **SDK**: HTML5 SDK v3 — loadingStart / loadingStop, gameplayStart / gameplayStop, happytime, muteAudio, device type.
- **Multiplayer**: not in this build (co-op returns with the server; lobby size then: 4).
- **Progress save**: in the browser (localStorage) — no Data module yet.
- **Ads**: none.

## Description (suggested)
Drive a battered 4×4 into a wild valley and see what's beyond the ridge. Climb muddy back roads, cross rivers and
broken bridges, reach the lookout towers to lift the fog off the map, and find hidden places — waterfalls, an island
in the lake, a giant World Tree. Earn coins from crates and discoveries, repair and upgrade your truck in the garage,
pick from 19 off-roaders, winch yourself out when you're stuck, or take the bush plane up. Crash hard and the truck
shows it. Rain, sunsets and night all come and go.

## Controls
- W A S D / arrows — drive · Space — handbrake · F — get out / in · E — winch, open a crate
- Mouse — look · Tab — map · J — notes · Q — action wheel · L — lights · P — wipers
- Esc or ` — pause · Space / click SKIP — skip the opening film
- Touch: ◀ ▶ steer, GAS / BRAKE, drag to look, the door button to get out
