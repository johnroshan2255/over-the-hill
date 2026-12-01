# PLAN — the game on a real phone, its power turned down to a ₹15k phone's (2026-12-01, not started)

The rule (CLAUDE.md): **60 fps on a ₹15k phone** (a Snapdragon 6-series). Nothing of the last weeks has been on a phone:
every number so far is a desktop's CPU slowed down (`docs/PERF.md`, `docs/NEXT_rest.md` §1). The user's phone — a
**POCO X8 Pro, 12 GB** — is much faster than the target, so it is run **slowed down to the target's speed**: its CPU
throttled by Chrome itself, its GPU given more pixels to draw. Its own browser, GPU driver, memory and heat stay real —
which no desktop test has.

## 0 · What the user does, once (5 minutes)

1. **Developer options**: Settings › About phone › tap *OS version* (HyperOS) / *Build number* 7 times.
2. Settings › Additional settings › Developer options: **USB debugging** on; **"Install via USB"** and
   **"USB debugging (Security settings)"** on too (HyperOS asks for these — without the second, input and port
   forwarding are refused).
3. **The screen at 60 Hz** for the runs (Settings › Display › Refresh rate › Standard): at 120 Hz a frame is 8.3 ms and
   "60 fps" reads differently. Brightness fixed (auto-brightness off), **battery saver and "performance mode" off**,
   the screen's sleep at 30 minutes.
4. Plugged into the Mac by USB (a data cable, not a charge-only one), unlocked, Chrome open; tap **Allow** for "Allow
   USB debugging?" (tick "Always allow from this computer").
5. Charged above 60 %, on the charger, out of the sun, no case — a phone that heats slows itself (see §6).

Then say "the phone is in" — the rest is done from the Mac.

## 1 · The connection (Claude, on the Mac)

- `~/Library/Android/sdk/platform-tools/adb devices` — the phone listed as `device` (not `unauthorized`).
- **The game and the server through the cable**: `adb reverse tcp:5200 tcp:5200` and `adb reverse tcp:5280
  tcp:5280` — the phone opens `http://localhost:5200/`: no Wi-Fi, no certificate (localhost is a secure context, so the
  game's APIs work as on a real site). The production build too: `adb reverse tcp:4174 tcp:4174`.
- **Chrome on the phone, driven from the Mac**: `adb forward tcp:9222 localabstract:chrome_devtools_remote`, then
  `puppeteer.connect({ browserURL: 'http://localhost:9222' })` — the same calls the harnesses make, on the phone's
  own tab.
- **Checked first**: that `Emulation.setCPUThrottlingRate` takes on the phone (a fixed JS loop timed at ×1 and ×3 —
  the ratio must come out ~3). If Android's Chrome ignores it, the CPU half falls back to §2's other way.
- **Harness work before any run** (~half a day): a shared `scripts/harness/device.mjs` — connect over adb, open the
  game in the phone's tab, set the throttle and the render scale, keep the screen awake; `DEVICE=adb` in
  `waytour.mjs`, `drivecam.mjs`, `abgpu.mjs`, `cooptouch.mjs` and `coopcost.mjs` (they launch their own Chrome now).

## 2 · Turning it down to the target — measured, not guessed

The target: **a ₹15k phone of 2025–26 — a Snapdragon 6 Gen 1 / 6s Gen 3 class** (the Redmi / Realme / Samsung M-series
at that price). The POCO's chip and the target's are compared by their own benchmark numbers, looked up — not from
memory — at the time of the test:

| what | how | gives |
|---|---|---|
| CPU | **Geekbench 6 single-core**: run on the POCO (the app), the target's from Geekbench's browser (the median of a dozen results of a phone with that chip) | the CPU throttle = POCO ÷ target (likely 2–3×) |
| GPU | **3DMark Wild Life Extreme** (or GFXBench Manhattan 3.1 offscreen): the POCO's run, the target's looked up | the GPU ratio |
| GPU in the game | the game's own GPU frame at a fixed view (`abgpu.mjs`'s `spawn`, `forest`, `lake`, `canyon`) at `scale=100` on the POCO | the POCO's own number to multiply |

- **The CPU**: `Emulation.setCPUThrottlingRate` = the GB6 ratio (Chrome's throttle slows the page's own threads —
  the game's main thread and its workers' — which is where a phone's CPU time goes).
- **The GPU**: Chrome can't slow a GPU. The POCO is made to draw **more pixels** instead — the game's `?scale=`
  (render scale %): a GPU N× faster at N× the pixels does the target's work, `scale = 100 × √N` on each side (N = 3 →
  `scale=173`). Checked: at that scale the fixed views' GPU frame ≈ the target's expected one (the POCO's at 100 × N).
  It is not perfect (memory bandwidth and the fill rate scale differently from the shader cores) — said so with every
  number.
- **The memory**: 12 GB can't be cut. The heap is read instead (`performance.memory`, `chrome://memory-internals` over
  adb) and held against a 6 GB phone's Chrome tab limit (~1–1.5 GB before Android kills the tab).
- Each run at **two settings**: the POCO as it is (its own tier — the game picks it), and **the target** (the throttle +
  the scale above, the tier the game would pick on the target: forced with `?tier=` if the POCO's GPU makes it pick
  higher).

## 3 · The runs, in order

Each on the production build (`npx vite build && npx vite preview --port 4174`), the machine free, the phone cool
between runs (§6). Every run once at full power, then at the target.

| # | run | what it says | pass at the target |
|---|---|---|---|
| 1 | **the load**: from the title's PLAY to driving; the outland's woods placed (`__oth.outlandPlaced`); the download (`download.mjs` numbers) | how long a phone waits, and whether the woods' placing shows | to driving < 25 s on 4G-speed (Chrome's network throttling too); no frame > 100 ms while the woods are placed |
| 2 | **`drivecam.mjs`** — driven (autopilot) / carried / the free camera, 45 s each, `PROF=1` | the car's own cost against the streaming, on a phone | driven **≥ 55 fps mean, p95 ≤ 20 ms**; frames > 50 ms: none from the streaming |
| 3 | **`waytour.mjs` SET=all** — every way, 185 km (~2 h — in two halves, the phone cooled between: `WAYS=`) | the drops place by place, on the device | < 0.05 % of frames over 70 ms; none that repeat at a place (`REPEAT=2` on the worst) |
| 4 | **fixed views' GPU frame** (`abgpu.mjs` spawn, forest, lake, cliff, canyon; LOW and the target's tier) | the heaviest sights, GPU alone | each ≤ 14 ms (60 fps with the CPU's share) |
| 5 | **weather and night**: the rain (`weather=rain`), night with the lamps, the drop race's gates, the convoy | the effects' costs on a phone | as 4 |
| 6 | **co-op, nine other cars in view**: the phone as one player, nine browsers on the Mac (`coopcost.mjs` with `N=9`, its camera on all of them) | what a full room costs a phone | ≥ 50 fps with nine in view |
| 7 | **touch, by hand**: the user plays 10 minutes — drive, the SAY panel, an event's card, ONLINE's kick / report (`cooptouch.mjs` sized them in emulation; never thumbed) | whether it plays | the user's word |
| 8 | **ten minutes of driving, heat**: one long `drivecam` run, the frame and the phone's temperature every 30 s (`adb shell dumpsys battery`, the thermal zones) | does it slow as it heats | the last minute's mean within 10 % of the first's |

## 4 · What each drop is put down to

As on the Mac (`docs/PERF.md`, 2026-12-01): the profiler's samples in each long frame (`waytour.mjs`); the main thread
IDLE in it → the GPU (then `abgpu.mjs`'s parts on and off at that view, `perfmarks.mjs why`); a shader made in play
(`warm.total` rising); a GC (`(garbage collector)`). Fixes picture-identical only (`pixcmp.mjs`) unless the user says
otherwise; each with its A/B on the phone at the target.

## 5 · What comes out

- A row a run in `docs/PERF.md`'s log (full power and the target, side by side), the fixes, what's left.
- `docs/NEXT_rest.md` §1 ("phones") answered or narrowed.
- The calibration (the benchmark numbers, the throttle, the scale) in this file, for the next time.

## 6 · What bites

- **Heat**: a phone drops its clocks within minutes of full load. Cool between runs (5 min, screen off); note the
  temperature with each number; a run whose phone was hot is run again.
- **120 Hz**: set the screen to 60 Hz (§0) — or every "fps" means something else.
- **HyperOS kills background tabs / the USB link** on long runs: the screen kept on (`adb shell svc power stayon usb`),
  Chrome's battery optimisation off for the run.
- **The throttle is the page's only**: the GPU process and the compositor run at full speed — the GPU half is §2's
  scale, not the throttle.
- **The tier**: the game picks its tier from the GPU it finds; the POCO's will pick higher than the target's — force
  the target's with `?tier=` (what the target picks: `quality.ts`, from its GPU's name).
- **The phone's Chrome version** may differ from the Mac's: note it (`chrome://version` over adb).
