# PLAN — the opening film: a new solo game starts with a film, not a menu (2026-12-04, a plan — nothing built)

The user: *"when a new game is started in Far Cry or any other game, first they show an animated video-like thing —
first the birds in the sky, our camera beneath the birds, moving to the nature's beauty, and a car driving, and cut
scenes, and events in co-op and all — so it is like a proper animation video when a new player starts in solo mode."*

**The rules (the user, 2026-12-04, settled):**
- **Solo only.** It plays as Far Cry's opening does.
- **A new game only.** Every NEW solo game starts with it. A continued or loaded game never shows it.
- **Skippable.** The player can skip it at any moment.
- **Co-op: no film, ever.** If it is the player's first game, only the helper shows (the tour, `Tour.ts`, as today).

So: when a player starts a **new solo game**, they see a short film of about 50 seconds before they drive.
It starts with the camera flying beneath a flock of birds high over the valley. It comes down over the land to its
beauty, follows a car driving the back roads, and cuts to what co-op is: a drop race, a convoy, a tow, the plane. It
ends by coming down over the lake to the player's own car at the outpost. There the camera settles into the chase
camera and play begins with no cut.

---

## 1 · The choice: drawn live by the game, not a video file

| | a video file (.mp4 / .webm) | **drawn live in the game (recommended)** |
|---|---|---|
| download | 60 s at 1080p ≈ **30–40 MB**. That is twice the whole game's 16.5 MB to PLAY (CLAUDE.md), and CrazyGames counts it | **~0.3 MB**: the camera's path, the recorded co-op cars (§5), and a bird model |
| the look | frozen on the day it was made; never matches the player's tier or the game after a change to the grass, sky or cars | **it is the game**: the same grass, light and cars, and it stays true as the game changes |
| the player's car | can't be theirs | the last shot is **their car**, in its paint, in its bay |
| the hand-off to play | a cut from a video to the game, which shows the jump | **no cut**: the film's last camera *is* the chase camera |
| what it hides | nothing | **the load**: the outland's trees are placed while it plays (`World.outlandJob`) |
| the risk | none at run time | **the frame rate** while the camera flies fast (§7), and **streaming** where it cuts far (§6) |

The video file is ruled out by the download budget alone. Everything below is the live film.

---

## 2 · The film, shot by shot (≈ 50 s)

Places are given as they exist today. The start frame and the outpost are in `start.ts`, the towers in `Regions.ts`,
and the airstrips in `AIRSTRIPS.md`. The time of day runs from **morning (8:00) to the start's noon (12:00)** over the
film. The sun climbs as the camera comes down, and the last shot is the hour the game starts at (`main.ts`
`atmos.hour = 12`). A new slow sweep is driven by the film's clock; `Atmosphere.sweepTo` is capped at 4.5 s, so it
can't be used for this.

| # | s | the shot | what it shows | built from |
|---|---|---|---|---|
| **0** | 0–3 | **black**, the wind first, then a bird's call. *BEYOND THE RIDGE* fades in small and fades out | the sound before the picture | `Audio`, `GAME_NAME` |
| **1** | 3–12 | **THE BIRDS**: the picture fades up inside a V of birds ~110 m over the valley. The camera flies just **beneath and behind** them, banks with them as they turn, and their wingbeats fill the top of the frame. The land below is in morning haze and the ridges stand far off | the scale: the whole country from the air | a **hero flock** (§4) near the camera; the sky's own `Birds` further off |
| **2** | 12–18 | **DOWN**: the flock peels off and the camera drops away from them. It dives toward the big lake and levels out low over the water, its reflection under it | the lake, the light on it | the camera path; `Water` |
| **3** | 18–24 | **THE LAND, CLOSE**: three slow shots of 2 s each. Grass and a clump of wildflowers moving in the wind, low and close. A fall's white water. A fire tower (**Fork Lookout**, 250 m from the start) against the sky | the beauty in the small things | `Grass`, `Flowers`, `Falls`, `Landmarks` |
| **4** | 24–33 | **THE DRIVE**: a 4×4 comes over a rise on a muddy track. The camera, low by the wheel, sees mud and spray thrown from a mire. Then a wide drone shot pulls up and back as it goes on into the trees | driving: the game's heart | a **recorded drive** (§5) played back; `Dust`, the mires' spray |
| **5** | 33–44 | **TOGETHER**, cut on the music's beats, ~2 s each: **a drop race** with cars through the gates, *RACE WON!*. **A convoy** nose to tail over a ridge. **The tow**: one car hauling another out of a bog by the rope. **The plane** lifting off Stillwater Field. **King of the hill**: four cars on the summit | what co-op holds: events, ropes, the plane | **recorded co-op sessions** (§5) through `Remotes`; `DropGates`, `Winch`, `Plane` |
| **6** | 44–50 | **HOME**: back high over the lake; the camera comes down over the shore road to the outpost's tower and camp. The **player's car** is in bay 0, in its own paint. The camera slows, swings round behind it and becomes **the chase camera**. The bars slide away, the HUD fades in, and the engine starts | where you are; the hand-off | `start.ts`, `ChaseCam` |
| | 50 → | **play**. The tour (`Tour.ts`) starts as it does today | | |

Shots 1–3 are **one unbroken flight** with no cuts. Shot 4 cuts in on a whip. Shot 5 is cut to the music. Shot 6 is
one move into play. The rhythm is a long breath, then quick, then landing.

**On screen**: thin **letterbox bars** (2.39 : 1) that slide in at the start and away at the end. No HUD, no
minimap, no prompts. The only text is the title at 0 s, plus *HOLD ⎵ TO SKIP* (*HOLD TO SKIP* on a phone), which
shows for 3 s at the first key or touch and again whenever one is pressed. Optional title cards for shot 5 are in §9.

---

## 3 · How it is played: the director (`Intro.ts`)

- **The camera's path**: keyframes of position, a point looked at, FOV and roll, joined by a **centripetal
  Catmull-Rom** spline (no loops or overshoot at sharp keys). Speed is eased along the path's length, not its
  keyframes, so the camera never jumps between close keys.
  - The camera never goes into the ground. It stays **≥ 2 m over it** on the path (`map.height`), and the build
    checks this (§8).
  - Roll comes only from banking with the birds in shot 1. Anywhere else a tilted horizon looks wrong.
- **The shots in data**: `src/oth/intro.json` holds each shot's keys, its time, its cut (cut / whip / fade), the hour,
  what plays in it (the flock, a recording), and its sounds. The places are given in **the start's frame** (metres
  ahead and right, as `start.ts` does). If the start moves, the last shot moves with it.
- **Authoring** (`?intro=edit`): the free camera (`FlyCam`) flies the shot. **K** drops a key where the camera is,
  **⌫** removes one, **[ ]** scrub, and **P** plays the shot. The keys are written out as JSON to paste into
  `intro.json`. A shot is framed by eye in the game, not by numbers in an editor.
- **The world while it plays**: the player's car is parked and its physics asleep. No input reaches the game except
  the skip. The HUD, the minimap and the objectives are hidden. The companion is held back until shot 6.
- **When**: **every NEW solo game**, before the tour (the user's rule, top of this file).
  - **Never on a continued or loaded game**, and **never in co-op**: joining a room goes straight to play. On a
    player's first game in co-op, the **helper alone** shows (the tour, `Tour.ts`, as today: `Tour.due`, kept once
    played or skipped).
  - No replay from the pause menu and no setting: the new game is the only way in, and skip is the only way out.
  - Not on a harness's `?save=0` run unless `?intro=1`; `?intro=0` turns it off for a developer.
- **Skip**: a **hold** of 0.6 s (on a phone, a held touch), so a stray key doesn't skip it.
  - A skip fades through black in 0.4 s and lands in shot 6's last frame: the player's car, the chase camera, play.
  - A skip is always available, from the first frame.
- **CrazyGames**: `gameplayStart()` is called when the player gets control, at the film's end or the skip, not
  before. `loadingStop()` is called when the film starts, because the player is watching and not waiting.

---

## 4 · The birds up close: the hero flock

The sky's birds (`Birds.ts`) are 8 triangles each, about 60 of them, moved in the vertex shader. They are made to be
seen far off and small, and are **ULTRA on a PC only** today. Under the camera in shot 1 they fill the frame, so they
need more:

- **A hero flock of 9 birds** (a V of 7 and two stragglers), **only for the film**, made in **Blender**
  (`scripts/oth/bird.py` → `bird.glb`, like the other models).
  - A real body, head and tail, and wings with primary feathers: ~600 triangles a bird.
  - Its **flap and glide** are cut as clips, in the same way as `fight.py`: a wingbeat of 0.9 s, the glide's small
    corrections, and a bank.
  - Each bird runs its own phase and a little drift in place, so the V breathes.
- **A dark silhouette against the light**: the camera is beneath them, so we see their undersides against a bright
  sky. That is the look. The light is the game's, and nothing new is needed in the sky.
- **The sky's birds on every tier while the film plays** (one draw, cheap), so the sky beyond the hero flock is alive
  too. After the film they go back to their tier's rule.
- **Their sound**: the flock's wingbeats (whooshes, timed to the clip) and a call or two. These are CC0 sounds, each a
  row in `ASSETS.md`.
- Built as every model is: `zfight.mjs bird.glb` (nothing in one plane), its vertex colours checked (`glbcol.mjs`),
  and nothing stretched.

---

## 5 · The cars in it: recorded, not driven live

A car driven live in the film by the autopilot or a bot lands somewhere different each time. Physics on a slower
machine, the grass's step, or a rock nudged all move it, and the framing is lost. Shots 4 and 5 therefore **play back
recordings**:

- **Recorded once, by a harness** (`scripts/harness/introrec.mjs`).
  - It runs the real game and the real server with bots in a room, through each event: a drop race, a convoy, a tow,
    King of the Hill, the plane's take-off.
  - It records each car's **poses** from the wire, as `Remotes` already receives them, at 30 a second: position,
    rotation, wheels, steering, lamps, the rope, damage.
  - The cars are driven by the autopilot (`Autopilot.ts`) along each event's course (`proto/events.json`), and by
    hand where a moment needs it (the tow).
  - The good takes are kept as `public/assets/intro/*.poses.bin`: a few seconds a shot, quantised, **≈ 20–40 KB a
    shot**.
- **Played back through `Remotes`**: a fake session feeds the recording to the same code that draws other players.
  The cars, their dust, spray and dents, the rope, and the plane are all drawn exactly as in co-op. Nothing new draws
  a car.
- **The events' screen moments** (the drop race's *RACE WON!*, the gates lit) are played by their own code from
  the recording's clock.
- **No name tags** over the cars in the film; it isn't a lobby. The cars are painted in the garage's colours, a
  different paint each.
- **Re-recorded when they go stale**: a map bake that moves a track, or a change to an event's course, makes a
  recording drive through a new tree. `introrec.mjs --check` replays each recording against the ground and the trees
  and says which one is stale. This is the `events.mjs --check` habit (CLAUDE.md).

---

## 6 · Where the film can go: streaming

The world is drawn and built **round the camera**: the ground's tiles, the grass, the trees near, and the physics
circle round the car. A camera that flies 3 km in a second arrives where nothing is built yet, and the player sees it
pop in. So:

- **The unbroken flight (shots 1–3) stays within ~1.5 km of the start**: the valley, the big lake, the Fork's tower.
  It flies high where the land is far (the haze and the far trees, `Horizon`, cover it) and comes low only where the
  world is built. The camera's speed along the path is capped by what the stream can keep up with. That cap is
  measured, not guessed (§8).
- **Cuts may go far** (the airstrips are in the outland's corners). Behind the shot playing, the next shot's place
  is **built ahead**, the way the drive builds ahead of the car (`PLAN_perf_drive.md`: the grid and the budgeted
  queue). A whip or a cut lands only when its place is ready.
  - If the place is still not ready, that shot is **dropped**, not waited for, and the film goes on without it.
  - On a phone, shot 5 may be shorter for this reason.
- **Memory**: the far places' builds are released after their shot, as the garage releases the cars it isn't
  showing (`garagemem.mjs`'s habit). The film must leave no growth behind (§8).
- **The loading hidden**: the film starts as soon as **the start's surroundings** are ready. The outland's trees and
  bushes are still being placed behind it (`World.outlandJob`, budgeted per frame). The first 50 seconds of a new
  game's load are spent watching, not waiting.

---

## 7 · The cost

The rule is unchanged: **60 fps on a ₹15k phone** (CLAUDE.md), measured per tier. The film is heavier than driving
in two ways:

| what | why | what's done |
|---|---|---|
| **the camera moving fast** | the grass, the ground tiles and the trees near are rebuilt round a camera that moves 10× faster than a car | the path's speed is capped where the camera is low. High up the grass is out of reach anyway (it is culled with distance). Measured per shot: frame times through each shot on each tier and with the phone's throttle (`PLAN_phone_test.md`) |
| **far views** | shot 1 sees the whole country at once | it is what the far camera already draws (the haze, `Horizon`, the far trees' impostors); no new far drawing |
| **the hero flock** | 9 × ~600 triangles, skinned | ~5 400 triangles in one or two draws; nothing next to a frame's cost |
| **the recordings** | up to 4 cars and their effects drawn as remote players | the same cost as co-op with 4 in a room, which is measured already |
| **the download** | the flock, the recordings, the camera's JSON, 2–3 sounds | **≈ 0.3 MB**, loaded **after** PLAY (lazily, while the start loads), never in the first download |

A shot that can't hold 60 on the phone's tier is changed: its camera slowed, flown higher, or the shot cut. The
picture is never lowered behind the player's back (memory: perf work does not change the look without the user's
say).

---

## 8 · The checks (harnesses)

- **`introcheck.mjs`** plays the film headless on each tier and checks:
  - frame times per shot (the 99th percentile; frames over 70 ms, as `longframes.mjs` reports them);
  - **no pop-in**: each shot's frames compared with the same frame played a second time with the world fully built
    (`pixcmp`), and a difference over a threshold fails it;
  - **the camera never under ground**, and never inside a tree or rock;
  - **the hand-off**: the film's last frame and the first frame of play are the same picture (a seamless join);
  - **skip at any second** lands in play with the car in bay 0, the HUD up, and input working;
  - **memory**: the heap after the film equals the heap of a skipped film (no growth left behind).
- **`introshots.mjs`**: a contact sheet, one frame a second, for the user's eye. That is how a shot is judged.
- **`introrec.mjs --check`**: the recordings still fit the map (§5).
- **The phone**, as `PLAN_phone_test.md` runs it: the film through on the POCO throttled to the target, every shot at
  60.

---

## 9 · What the user decides (before it's built)

Settled already (top of this file): solo only, every new game, always skippable, co-op none (only the helper on a
first game). Still open:

| question | the options | the recommendation |
|---|---|---|
| **length** | 30 s / **50 s** / 90 s (Far Cry's length) | **~50 s**. A browser game's player leaves at a long wait; skip is always there |
| **text in it** | none but the title / **three short cards in shot 5**: *EXPLORE · DRIVE · TOGETHER* / a narrator | **the title only**. The pictures say it; cards are easy to add after |
| **music** | the game's own tracks (*Etirwer*, *In the middle of nowhere*, `ASSETS.md`) / **a new track cut to the film** (CC0 / CC-BY, found to fit the 50 s) | **a new track**: shot 5 is cut to its beats, so the music decides the cuts |
| **the cars in shot 4** | **the player's own new car** / a different car from the garage each time / always the same hero 4×4 | **a car from the roster that isn't theirs yet**: the garage is something to want |
| **the plane in shot 5** | in / out | **in**: the player can find it, and it's the biggest surprise in the game |
| **the hour** | **morning → noon** / noon all the way / golden evening (then the start's hour changes too) | **morning → noon**: the light warms as the camera comes down, and play starts at the noon chosen for the start |

---

## 10 · The order to build

1. **The director and the camera path** (`Intro.ts`, `intro.json`, `?intro=edit`, the letterbox, the skip, the
   hand-off to the chase camera). Shot 6 is built first, because it is the hardest join, and then shots 1–3 are flown
   by hand. `introcheck.mjs` covers the camera, the skip and the hand-off.
2. **The stream's limit**: measured flying the path; the speed cap, and the build-ahead for cuts (§6).
3. **The hero flock**: `bird.py` → `bird.glb`, its clips; zfight and glbcol checks; its sounds.
4. **The recordings**: `introrec.mjs`, the fake session through `Remotes`, shots 4–5, `--check`.
5. **The music and the cut**: shot 5 fitted to its beats; the world's sound mixed under it.
6. **The costs on each tier and on the phone**. Shots changed until each holds 60.
7. **The user's eye**: the contact sheet and the film played once. This is the gate before it goes on for everyone.

## What bites (expected)

- **The world near is built for a car's speed.** The film's camera is the first thing to move faster than a car near
  the ground, so pop-in is the first risk to measure.
- **Recordings go stale** with every map bake that moves a track or a tree. The `--check` is part of the bake's
  routine, as `events.mjs --check` is.
- **The last shot depends on the start**: the bays and the outpost (`start.ts`). It is given in the start's frame so
  it follows, but a changed camp layout can put the tower in the camera's path. `introcheck.mjs` checks the camera
  against the props.
- **CrazyGames' time to gameplay**: the film comes after PLAY, and `gameplayStart()` is not called until the player
  has control.
