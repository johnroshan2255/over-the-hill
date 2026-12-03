# NEXT — what's left (2026-12-03, after the z-fighting fix)

**Start here.** Everything still open after this session's work (2026-12-02 night → 12-03), in the order to do it.
The older list is `NEXT_all.md` (2026-12-02, after the plane) — its items are carried here in short, with pointers;
that file and the ones it names keep the detail.

## What was done this session (branch `companion`, all pushed)

| commit | what |
|---|---|
| `f66edc5` | the whole country locked: fifteen regions, the fog over all of it, the plane on the map, the minimap lean |
| `519fb46` | **Beyond the Ridge**: the new key art, the game renamed to its title (`GAME_NAME`, `Menu.fitTitle`) |
| `f983ec5` | the deploy files renamed `beyondtheridge`; the grass at 70 % of what it was |
| `a365b9a` | the companion and the plane: in by its door and clip, waits when you fly off without him; his car never brought in view, never stuck in yours (`COMPANION.md` round 6) |
| `f00073b` | **nothing in one plane** (`ZFIGHT.md`): the cars' cabins cut over their bodies under a dent (`underCabin.ts`), the houses' and the kit's laps held apart in Blender (`assetkit.separate_coplanar`), far houses solid (were see-through skeletons), the light bar; Blender 5.2's exporter colour bug patched; the companion no longer held for good after you get out |

Checked: `npm test`, `npm run test:wire`, `cargo test`, `damagetest.mjs`, `coopblink.mjs`, `mapfog.mjs`,
`planetest.mjs`, `companion.mjs` (keeps up 9 / 9), `zfight.mjs` / `zfightscene.mjs`, `houseflick.mjs`, `glbcol.mjs`.
fps at ULTRA unchanged (mean 3.997 → 4.005 ms; the car's view 6.78 → 6.63 ms — `PERF.md` 2026-12-03).

---

## 1 · The user's eye on today's fixes (waits on the user)
Headless can't show z-fighting (a still camera resolves it the same way every frame) — it needs a person moving.
- The houses near (the red barn's tin roof, the blue shed) and from 100 m out (solid now, not skeletons).
- The cockpit after a few dents (the red pan no longer through the dark trim).
- The companion after you get out of the car and walk off; into and out of the plane.
- The new key art / title and the thinner grass in play.

## 2 · Left from today
1. **The companion's car 2.1 m behind yours** — once in ~25 `companion.mjs` runs, "his car follows" (wants 5–80 m; the
   drive keeps 10 m). In the driving step, not touched today. Run it in a loop (`companion.mjs`, `(he: …)` prints his
   state), find what closes the gap, fix in `Companion.ts`.
2. **Z-fighting leftovers** (`ZFIGHT.md` "What's left"):
   - every car's chassis rails overlap each other by 166 cm² (`body.0xx[steel]`) — under the car, rarely seen; in the
     cars' Blender build, or by `dropHidden` on the steel;
   - the trapper's cabin's logs (tubes): 18 pairs; the stone ruins: 3 each — `separate_coplanar` only layers flat
     faces; tubes want their ends trimmed;
   - the car's slivers (< 6 mm wide) along the cabin's edges under a dent;
   - far pieces moved whole after the collapse by 2–10 cm (about a pixel at 70 m).
3. **The car-load cost** of `dropHidden`: +13–73 ms a car on the laptop, once, at load (more triangles for Damage's
   per-vertex dent too) — measure it on the phone (§3); if it hitches, bake the cut in Blender instead.
4. **The other models never checked for z-fighting**: run `node scripts/oth/zfight.mjs` over every `.glb` under
   `src/assets/models/` (the cars' own glbs, the plane, the gather / debris items, the towers) and fix what's over
   ~0.1 m².

## 3 · The phone — first of the rest, because it can undo everything
Nothing since 2026-11-30 has been on one (`NEXT_all.md` §1, `PLAN_phone_test.md`): the drive, the outland woods, the
glade grass, the three-way paint; the fog over the whole country; **the plane** (its cost per tier, `kestrel.m.glb`,
flying by thumb, the cockpit's dials legible); nine other cars in view; car damage; **today's**: the cabin cut's load
time, the 70 % grass. Pass: 60 fps held (≤ 2 % of frames over 20 ms).

## 4 · Decisions waiting on the user (`NEXT_all.md` §3)
The plane's name and colours, whether flying over a place finds it, bought or free, who may fly another's plane, the
mouse flying it, repairs' and fuel's prices; the server's first region (India, Europe, US); the events' numbers.

## 5 · The server's box (waits on the user renting it)
`NEXT_coop.md` §1 / `NEXT_all.md` §4: the 4-core / 8 GB box, `backend/deploy/` (now `beyondtheridge` — never run on a
box), the hour's load test from another machine, `OVERHILL_ORIGINS`, one stranger over wss, `coopplane4.mjs` against it.

## 6 · CrazyGames
QA against the real SDK (`platform.ts`), the lobby size (10); `download.mjs` against the first-download budget with the
plane and the new key art; `prodcheck.mjs` for the new model paths; the upload's name and art as **Beyond the Ridge**.

## 7 · Not built (carried over, `NEXT_all.md` §6)
Claims in the outland; the crew's survey and the turn events out there; the Wardens' secrets' rewards; the mires' depth
and spray; another player's car's dials; the garage's pictures in the car's own paint; a key for low range; later — a
second region, friend requests, spectating, an event's reward shown before it starts.

## 8 · The events played by people
Nobody has driven the numbers (race, convoy, drop race …) — a play-test each, the specs changed, `events.mjs`, `cargo test`.

## 9 · Small things seen and left (`NEXT_all.md` §8)
The canyon's rim's sawtooth; the glade's ~0.2 ms at ULTRA; HIDE has no ground by Lookout Peak and Ridge Lookout; co-op's
felled trees by number; 20 dead ends are lookouts; car damage's CCD off near another car; the plane's windscreen frame
and prop blur from inside by eye, its rear right seat in by the front right door.

---

## What bites (new today)
- **Blender 5.2's glTF exporter** writes every material but the first with white vertex colours — call
  `assetkit.patch_gltf_vertex_colors()` before any export, then check with `glbcol.mjs` old against new.
- **ambientCG answers Python's default client with 403** — `ensure_tex` sends a browser User-Agent.
- **A collapse decimate makes twin faces** (same corners, facing both ways) of every thin box; the export keeps either
  one and back faces are culled — run `drop_covered` after any collapse (`far_lod` does).
- **Don't delete `compshots/` while `companion.mjs` runs** — it writes there and dies.
- **`tsc` in a chain**: check its exit code, not an echo after it — an `&& echo OK` style line printed OK over errors.
- From before: harnesses against a preview build, not the dev server; the server on :5280 for co-op harnesses;
  `?save=0` in the user's Chrome; nothing stretched; nothing in one plane; no fog in the world.
