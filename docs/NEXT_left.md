# NEXT — what's left (2026-12-03, round 2: after the rest of the list)

**Start here.** Everything still open, in the order to do it. Round 2 (below) did everything on round 1's list that
didn't wait on the user or the phone. The older list is `NEXT_all.md` (2026-12-02, after the plane), carried here in
short, with pointers; that file and the ones it names keep the detail.

## Round 2 (2026-12-03, later): the rest of the list

| what | how | checked |
|---|---|---|
| **the companion "2.1 m behind"** (§2.1) | the harness, not him: YOUR car was knocked aside, turned and drove back into his (he'd been 17–29 m behind all along). The check knows that case now; it prints a trace when it fails (`COMPANION.md`) | `companion.mjs` |
| **z-fighting leftovers** (§2.2, §2.4) | `gear.py`: the jack's web, the light bar's bracket and the cross bar's lower box no longer in one plane with their neighbours. Every `.glb` swept: nothing left that shows (`ZFIGHT.md` "What's left") — the rails, the logs and the slivers are small and kept | `zfight.mjs`, vertex colours by hand (`gear.glb` has no materials, so `glbcol.mjs` can't read it) |
| **low range on a key** | **4** at a stop (refused when moving), and LOW RANGE on the action wheel for the cars that have it; a toast, the cockpit's range lever; the controls list | `mirecheck.mjs` (first part) |
| **another player's car's dials** | `Vehicle.ts RemoteCar`: the cockpit's needles, lever and handbrake drawn when your camera is within 7 m of it (a passenger's seat), from its speed: the gear guessed from its box's ratios | `coopsession.mjs` step 4 (`N=5`; `N=4` crashes the harness) |
| **the garage in your paint** | each car's `<id>.paint.jpg` (black over white, `garageshots.mjs`); `Menu.ts paintedPicture` composes the paint over it in linear light; tiles, side panel, and the Paint tab shows the swatch you're on | headless shots of the garage |
| **co-op's felled trees by number** (§9) | the client maps the server's tree number to its own by where it stands (`Gather.ts local`); the server, on a cut, clears a stump with that number that stands somewhere else (`world.rs cut_tree`, test `stale_stump_number`) | `cargo test` |
| **the turn events out in the outland** | `events.mjs`: the towers read from `Regions.ts` (15); a climb and a knoll per outland region; a hide ground by every tower, on ROOMY ground (Lookout Peak's first pick was a road ledge with 41–46° either side, so the cars slid out of the ring); the server calls one of the **three nearest** the room's middle (`rules.nearest`, test `a_turn_event_runs_near_the_room`) | `cargo test`, `events.mjs --check`, `coopevent.mjs` |
| **the mires' depth and spray** | the tyres sink in thick mud (up to 11 cm, 16 in the rain; noisy, so it ruts), more rolling resistance, a bow wave by the wheel's speed and the mud's suck on the body by the car's. Brown water off the tyres (`Dust.ts`) | `mirecheck.mjs`: in at 74 km/h, ~38 at the slowest, out the far side; from a stop in the middle it pulls out at ~19 |

Checked too, on a quiet machine: `npm test` (all), `npm run test:wire` (157), `cargo test` (golden too),
`events.mjs --check`, `coopevent.mjs` (81 / 81), `gathertest.mjs` (felling for two), `prodcheck.mjs` (23 / 23 clean),
`download.mjs` (§6). **Not committed** — round 2 is in the working tree on `companion`.

## Round 1 (2026-12-02 night → 12-03, branch `companion`, all pushed)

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

## 1 · The user's eye on round 1's fixes (waits on the user)
Headless can't show z-fighting (a still camera resolves it the same way every frame) — it needs a person moving.
- The houses near (the red barn's tin roof, the blue shed) and from 100 m out (solid now, not skeletons).
- The cockpit after a few dents (the red pan no longer through the dark trim).
- The companion after you get out of the car and walk off; into and out of the plane.
- The new key art / title and the thinner grass in play.
- Round 2's, by hand: a mire driven fast and slow (does it feel like mud, not a wall?), 4 for low range, the garage
  with a painted car, a passenger's view of the host's dials.

## 2 · Left from round 1
1. **The car-load cost** of `dropHidden`: +13–73 ms a car on the laptop, once, at load — measure it on the phone (§3);
   if it hitches, bake the cut in Blender instead.
2. **Z-fighting, small and kept** (`ZFIGHT.md`): the chassis rails (166 cm², under the car), the trapper's cabin's logs
   (tubes — want their ends trimmed), the slivers along a dented cabin's edges.

## 3 · The phone — first of the rest, because it can undo everything
Nothing since 2026-11-30 has been on one (`NEXT_all.md` §1, `PLAN_phone_test.md`): the drive, the outland woods, the
glade grass, the three-way paint; the fog over the whole country; **the plane** (its cost per tier, `kestrel.m.glb`,
flying by thumb, the cockpit's dials legible); nine other cars in view; car damage; **today's**: the cabin cut's load
time, the 70 % grass; **round 2's**: the mires' sink (one more force a wheel), the garage's paint composed on a
phone's CPU (a 640 × 360 loop, once a car and colour), another car's dials. Pass: 60 fps held (≤ 2 % of frames over 20 ms).

## 4 · Decisions waiting on the user (`NEXT_all.md` §3)
The plane's name and colours, whether flying over a place finds it, bought or free, who may fly another's plane, the
mouse flying it, repairs' and fuel's prices; the server's first region (India, Europe, US); the events' numbers.

## 5 · The server's box (waits on the user renting it)
`NEXT_coop.md` §1 / `NEXT_all.md` §4: the 4-core / 8 GB box, `backend/deploy/` (now `beyondtheridge` — never run on a
box), the hour's load test from another machine, `OVERHILL_ORIGINS`, one stranger over wss, `coopplane4.mjs` against it.

## 6 · CrazyGames
QA against the real SDK (`platform.ts`), the lobby size (10); the upload's name and art as **Beyond the Ridge**.
Done here (round 2, the production build on :4173): `prodcheck.mjs` — all 23 (every car, the bike, on foot) load clean.
`download.mjs` — **23.1 MB to PLAY** (74 requests; 16.0 MB fetched behind the title, 7.1 MB after PLAY; 22.9 MB if
the host gzips — most of it is already packed). CLAUDE.md's line says 16.5 MB (2026-11-18): it has grown since with the
whole country (the outland's `height.pk` 3.3 MB, `far.pk` 2.5 MB), the plane (`kestrel.glb` 0.7 MB, behind the title)
and the key art. Round 2 adds ~32 kB (the events' courses in `main.js`); the paint sheets are fetched only when a
painted car is shown. **Whether 23 MB is fine for CrazyGames is the user's call** (check their current
size rule before upload) — the outland's grids after PLAY, or the plane's model when first near it, would cut it.

## 7 · Not built (carried over, `NEXT_all.md` §6)
Claims in the outland (ground edits on the world's 8 m grid — large, `NEXT_rest.md`); the Wardens' secrets' rewards
(a design choice: a chest of ◆, a part, a paint?); later: a second region, friend requests, spectating, an event's
reward shown before it starts.

## 8 · The events played by people
Nobody has driven the numbers (race, convoy, drop race …) — a play-test each, the specs changed, `events.mjs`, `cargo test`.

## 9 · Small things seen and left (`NEXT_all.md` §8)
The canyon's rim's sawtooth; the glade's ~0.2 ms at ULTRA; 20 dead ends are lookouts; car damage's CCD off near another car; the plane's windscreen frame
and prop blur from inside by eye, its rear right seat in by the front right door.

---

## What bites (new in round 2)
- **A preview build reads `import.meta.glob` at build time** — new files under `src/assets/` (the paint sheets) are
  not there until `npx vite build` runs again.
- **`coopevent.mjs`'s convoy** ties Kai and Lin (same seconds together, through the last waypoint in one tick): the
  server keeps their join order then, so either may be first — the check takes both.
- **The moto's cost line** (`npm run test:moto`, ≤ 50 µs a step) fails when browsers run beside it — run it alone.
- **`mirecheck.mjs`** starts 25 m before the mire (from further, the car left the curving road); `MIRE_N`, `WET=1`.

## What bites (round 1)
- **Blender 5.2's glTF exporter** writes every material but the first with white vertex colours — call
  `assetkit.patch_gltf_vertex_colors()` before any export, then check with `glbcol.mjs` old against new.
- **ambientCG answers Python's default client with 403** — `ensure_tex` sends a browser User-Agent.
- **A collapse decimate makes twin faces** (same corners, facing both ways) of every thin box; the export keeps either
  one and back faces are culled — run `drop_covered` after any collapse (`far_lod` does).
- **Don't delete `compshots/` while `companion.mjs` runs** — it writes there and dies.
- **`tsc` in a chain**: check its exit code, not an echo after it — an `&& echo OK` style line printed OK over errors.
- From before: harnesses against a preview build, not the dev server; the server on :5280 for co-op harnesses;
  `?save=0` in the user's Chrome; nothing stretched; nothing in one plane; no fog in the world.
