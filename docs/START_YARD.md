# THE START: three cars in a yard (2026-12-27)

The user: "we need to change the starting place … a small base, big enough to handle 3 cars … from those 3 he can choose
one, once selected he can't select the other, he can only buy it … first a camera view only … when he touches a car it will
show its details … just the outer part, and once they select, the full things"; then a picture of the place to match.

- **Who sees it** (`pickDue.ts`): a new solo player only — no progress, nothing bought, no tower. A co-op game, a continued
  one, `?pick=0`, `?car=`, `?x=` … don't; under `?save=0` only with `?pick=1`.
- **The choosing** (`StartPick.ts`, `startpick.css`): BRONC, OVERLANDER, SIERRA K, their outside only (`scripts/oth/showcars.mjs`
  → `<id>.show.glb`, 220–317 KB each); drag / wheel / pinch (the drag turns as `ChaseCam`'s; held to the yard's open side), a
  car clicked → its card, TAKE THIS CAR → its full model behind a short black, set at `start.ts spawn` facing the way out,
  then the helper. `journal.starter` keeps which; the other two are the garage's to sell (the Overlander 800 too).
- **The place** (`start.ts base`): the yard levelled, its earth golden, its lane to the road (`mapPrep.startBase`), no tree in
  the camera's way and six pines behind the workshop (`Trees.ts`, after the box's own: no other tree moves). `StartYard.ts`:
  the open workshop, the banner, fences with lanterns, the signpost, boulders of flat broken faces with soft edges — one
  mesh, one draw, culled past the tier's reach. `?yard=0` without them; `?base=0` the ground as it was.
- **The Overlander's power** brought down to the others' (`specs.ts offroader`): 416 hp in 3.0 t → 190 hp in 2.4 t.
- **Hank from the front in the lesson** (`Hank.ts ahead`, `START_AHEAD`, `FRONT_GAP`): down the road before you as you look,
  stopped 12.5 m short, by your left front wheel. Every other call as it was (behind you, out of sight).

Checks: `startpick.mjs <url>` (`CAR=0|1|2`, `SIZE=WxH`), `newgame.mjs`, `tutorial.mjs` (`CAR=`), `placedcheck.mjs`.
The user decided: no far hill tower. Left out of the picture: the tyre tracks (no tyre marks anywhere — 2026-12-21).

**Costs** (2026-12-27): the yard 14 044 triangles, one draw; +21 ms once at the load (this laptop); a frame on LOW with the
CPU 4× slower: +0.09 ms, inside the noise (14 pairs, one page). To `gameplayStart` 19.5 MB (19.02 before) — the title's
warmed garage takes the start's cars' OUTSIDES for a new player: the whole one had made it 20.26 (`main.ts openMenuStage`).

## The 7-day bonus (2026-12-27)

The user: "a 7 day daily bonus … first day 50, second 100 and so on, on the 7th day a car … before the helper … a banner and
a button to claim, all gifts shown … once he closes it the helper will show … open it by a button on top right".

- `Daily.ts`, `daily.css`: ◆ 50 / 100 / 150 / 200 / 250 / 300, then a car — the Wayfarer, or the next of `PRIZES` not theirs
  yet; all theirs: ◆ 1000. One a calendar day (the player's own midnight); a day missed loses nothing; seven, then its button
  goes. Kept in `journal.daily` (store.ts: the CrazyGames account); a NEW GAME starts it again, as it does the money.
- By itself as a SOLO game starts with a gift to take (a new player: car taken → bonus → helper; a returning one: at once);
  else the button at the top (0, or Alt and a click: the mouse is the camera's in play) and the pause menu's DAILY BONUS.
- Never by itself under automation: `?daily=1` there; `?daily=0` none. Nothing of the server's; nothing runs a frame.
- Check: `daily.mjs` (`PART=new|week`, `SIZE=800x450`).

## The lesson's crate on the map (2026-12-27)

The user: "you can't see the crate, so you may drive to other places and the game gets stuck — show it in the map, the route to
there". Its task's target has `route: true`: the GPS's way and the pin (map and minimap) while it's to be reached, back
whenever it's left more than 40 m behind unopened (`Objectives.ts`, `main.ts gps keep`); 45 m the wrong way and Hank says so
(`Tutorial.ts nearest`). The mark is where the crate STANDS (`Crates.starterAt`): it was on the point asked for, up to 14 m off.
A waypoint the player sets is still theirs. Check: `cratemap.mjs`.
The lesson has no mouse part since that night (the user: "from helper remove the mouse part"): no "look around" step, no Mouse / Wheel on the DRIVING card.
