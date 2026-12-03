# The screen kept clear, the start learned by doing, the rules, the announcer (2026-12-03)

The user: *"even in mobile and lap/desktop screen is filled with lot of things that prevent our views, make sure all
compact and allow users see game properly. Even when starting game helpers need to be clear and concise, not just some
text in a box, players won't read most of the time; also when a game starts it must tell the rules right, must be
skippable. And in race or when start, we need a proper voice like "let's go" kind thing like in any game. Make it
realistic, and synced across server / co-op."*

Not committed.

## What the HUD covers (measured: `scripts/harness/hudshots.mjs`)

The share of the screen under what is shown: every fixed or absolute element that is visible and solid or has text,
not the canvas and not the touch pads. `hudshots.mjs [outDir]` runs its own server on :5280 against the preview
(:5200). It covers a DESK (1280×720) and a PHONE (Pixel 5 landscape, touch). It plays the tutorial through as a player
would, then two players in co-op: driving, an event called, the count, GO, running.

| | before | after |
|---|---|---|
| desk, driving (co-op) | 15.4 % | 10.2 % |
| desk, an event called | 20.8 % | 12.6 % |
| desk, the tutorial | 19.9 % (a dimmed slide) | 12–14.6 % through it (the game undimmed); 10.8 % after |
| phone, driving (co-op) | 22 % | 15.3 % |
| phone, an event called | 32.7 % | 19.2 % |
| phone, the tutorial | 36.3 % (a dimmed slide) | 20–25 % through it (the game undimmed); 18.5 % after |

What changed:
- **The call's banner is gone.** "RACE TO THE TOWER · … — DRIVE INTO THE RING TO JOIN" ran across the whole width and
  said what the event card (top right) already says. A chime remains.
- **The co-op chip** is now `CO-OP 4/10 5 ms`. The session's name and code are in the pause menu's ONLINE tab and the
  invite (`Coop.writeChip`).
- **The minimap** is 204×136 on desk (was 240×160) and 124×84 on a phone (was 150×100). The phone's compass is 300 px
  wide (was 420).
- **The objective line** is ONE line: its label inline with the goal (`OBJECTIVE  EXPLORE THE FORK ›`). Its detail
  ("0/2 places · 3/15% land") shows for 8 s when the goal changes, then folds away; hovering or the quest log brings
  it back (`Objectives FRESH_S`). The "tap here: details" / "J: quest details" suffix is dropped: the `›` says it.
- **The desk's key strip** at the bottom shows for 12 s when what you're in changes (car, bike, on foot, plane), then
  fades. It's hidden while the tutorial runs. The pause menu's CONTROLS lists every key.
- **While the rules are up** (the count), the objective line and the target's pill are hidden; on a phone the event
  card is too (the big count says how long).
- Kept: the 8 px GPU / GL2 badge (the user asked for it, 2026-11-05).

## The start, learned by doing (`Tour.ts`)

The 15 slides of text (12 on a phone) became:
1. **A GLANCE**, 3.5 s, on its own. Each part of the HUD is outlined, with its word on its edge: MAP, HEADING, QUEST,
   ◆ MONEY, SPEED, and MENU on a phone. The game is not dimmed.
2. **DO steps**, as Genshin Impact's: the KEYS big (lit while held, a bar filling for a hold), ONE word for what they
   do, and a hint of three words at most. Desk: DRIVE (W) · STEER (A D) · BRAKE · REVERSE (S) · MAP (Tab) · CLOSE MAP ·
   QUESTS (J) · CLOSE. Phone: HOLD GAS · STEER ◀ ▶ · BRAKE · REVERSE · TAP: QUESTS · CLOSE.
   - Desk: a low strip under the car.
   - Phone: just over the pad it's about.
   - The gate stays (the user, 2026-11-29): only the step's keys reach the game until it's done.
3. **FOLLOW ♜**, 3 s, over the quest line; it goes by itself.

Dots show how far along you are; SKIP ✕ ends it at any time.

The TIP line no longer says "Drive — W A S D" (the tour teaches it): the tips start on the way, at "Tip 1 / 4 · Drive
to <the first tower>".

`__oth.tour.step` gives `{ i, n, word, auto }` for the harness.

## The rules at the start (`EventRules.ts`)

Through an event's count (5 s, every entrant's car held), a strip under the compass shows the event's name and
**three tiles**, each a picture (our own 24×24 strokes) and at most four words. The numbers come from
`proto/events.json`.

| event | the three |
|---|---|
| Race to the tower | ◎ Every checkpoint, in order · ladder: Out, up the tower · trophy: First on top wins |
| Hill climb | Get as high as you can · Drive, then on foot · 2 min · highest wins |
| King of the hill | Hold the ring, in your car · Two in it: push them out · 3 min · longest wins |
| Hide & seek — the hider | 45 s head start · Stay in the area · 3 min unfound: you win |
| Hide & seek — a seeker | Wait 45 s · Search the area · Within 8 m: tagged |
| Convoy | Drive it together · Keep within 40 m · All in: +60 ◆ each |
| Drop race | Through every box · First to <the place> · Winner +300 ◆ — after its title, once the cars are on the grid |

It goes at GO, or sooner: a tap on it, or any key that isn't driving. W A S D, the arrows, Space and Shift are held
through a count, so they don't throw it away. `events.rules.last` (`{ how: 'skip' | 'go' | 'time' }`) is for the
harness.

## The announcer (`Audio.say`)

A real voice: Kenney's Voiceover Pack (CC0, `docs/ASSETS.md`), a man's or a woman's. SETTINGS › AUDIO › ANNOUNCER:
Male / Female / Off (`?voice=`).

| when | says |
|---|---|
| an event's count, its last three | "Three", "two", "one" (5 and 4 keep the tick) |
| it runs | "Go!"; the hider "Go, go, go!"; a seeker waits in silence |
| 15 s from its end, still out there (not king / hide) | "Hurry up!" |
| the result | first: "You win!"; first with another: "It's a tie"; placed: "Congratulations"; no place: "Time over" |
| a region surveyed (yours or the crew's, solo too) | "Objective achieved" |

- **Synced.** What calls it is the server's clock. The numbers are timed from the event end the server sends (each
  page converts it to its own clock as the message arrives); GO is the server's word that it runs. Every player hears
  each line within their ping of the others. `coopevent.mjs` checks it on three screens: "three" 13 ms
  apart from the first screen to the last, "one" 14 ms, "go" 0 ms (one machine; over a real line add the difference
  in the players' pings).
- **Realistic.** The world dips under the line (the master −5 dB, back in 0.25 s after it), as a broadcast does. The
  voice is on its own bus, never ducked, and muted with the rest (M, SETTINGS, CrazyGames' mute).
- **Off:** the count ticks and GO chimes, as before.
- **The cost:** 11 clips a voice, about 110 KB, fetched when the sound starts (the first key or tap — never on the way
  to PLAY), decoded once (~1.9 MB of float samples). It's played with the Web Audio API: no frame cost. The HUD changes
  are fewer DOM boxes, not more.

## Checked

- `hudshots.mjs`: the tables above; both tutorials played through to the end; no page errors.
- `coopevent.mjs`: the rules on three screens, one tapped away; W leaves them up; gone at GO. "3, 2, 1, go" heard
  together; at the end, "you win" for the winner and "congratulations" for the others. No banner at the call.
- `coopstrangers.mjs`: the new chip (`4/10`).

## Left

- **The user's eye and ear:** the voice (male or female as the default?), the tile words, the glance's 3.5 s.
- **A phone in the hand:** a real phone's sizes (Pixel 5 emulated here); the prompt above the pads steps aside of GET OUT.
- **Cockpit / first person:** the rules strip under the compass hasn't been seen from the cockpit.
