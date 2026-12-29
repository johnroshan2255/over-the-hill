import { store } from '../store'
import * as GFX from './gfx'
import { DailyCrate } from './dailyCrate'
import { Hints } from './Hints'
import { Crates } from './Crates'
import { isMobileDevice } from '../rendering/quality/DeviceProfile'
import { gameplayStart, gameplayStop, happytime, initPlatform, inviteLink, loadingStop, platform } from '../platform'
import { CAN, carPrice, CHUTE_BUY, KIT, loadJournal, owns, REWARD, saveJournal } from '../journal'
import { Owned } from './Owned'
import { CHEAT_MONEY, cheatOf, PURSE_MAX, type Cheat } from './cheats'
import { VEHICLES } from '../gameplay/vehicle/catalogue'
import { FUEL, fillPrice } from '../gameplay/vehicle/fuel'
import { SECRET } from './Wardens'
import { type Camp, continueRequested, lastPlace, loadCoopPlace, loadDamage, loadFuel, loadProgress, requestContinue, saveCoopPlace, saveDamage, saveFuel, saveProgress } from '../save'
import { gameParams, loadSettings, saveSettings, type Settings } from '../settings'
import { MapFog } from './MapFog'
import { Survey } from './Survey'
import { SurveyNote } from './SurveyNote'
import { Objectives } from './Objectives'
import { HowTo } from './HowTo'
import { QuestLog } from './QuestLog'
import { Tour } from './Tour'
import { Tutorial } from './Tutorial'
import { Menu } from '../ui/Menu'
import { carPicture, Garage, type GarageHost } from '../ui/Garage'
import { GarageCam, restoreLight, studioLight } from './GarageSet'
import { GarageRoom, TABLE } from './GarageRoom'
import { bakeGently, bakeHurry, carDetailFor, loadVehicle, releaseVehicles, vehiclesKept } from '../assets/loadModels'
import { Atmosphere, LOOK } from './Atmosphere'
import { LampShadow } from './LampShadow'
import { Bike, MotoBike } from './Bike'
import { Plane, type PlaneCopy } from './Plane'
import motoUrl from '../assets/models/vehicles/moto.glb?url'
import riderUrl from '../assets/models/human/rider.glb?url'
import { MotoSim } from '../gameplay/vehicle/MotoSim'
import { Character, type ClipName } from './Character'
import charUrl from '../assets/models/human/character.glb?url'
import fightUrl from '../assets/models/human/fight.glb?url'
import climbUrl from '../assets/models/human/climb.glb?url'
import planeClipsUrl from '../assets/models/human/plane.glb?url'
import chuteClipsUrl from '../assets/models/human/chute.glb?url'
import restClipsUrl from '../assets/models/human/rest.glb?url'
import { Benches } from './Benches'
import type { Seat } from './benchSeats'
import { campSeatsAt } from './Landmarks'
import { burnAt, Regions, type RegionDef } from './Regions'
import { Shops, type Shop } from './Shops'
import { type Pump, Pumps } from './Pumps'
import { Climb, ladderFoot } from './Climb'
import { type Foot, StandingPlaces, type Spot, footGap, freeSpot } from './freeSpot'
import { SHOP } from './Locations'
import type { Landmark } from './MapData'
import { OthAudio } from './Audio'
import { Dust } from './Dust'
import DAMAGE from '../../../proto/damage.json'
import { cleanDamageLog, DAMAGE_ON, DamageFx, type DamageLog } from './Damage'
import { ChaseCam } from './ChaseCam'
import { Chart } from './Chart'
import { PassMist } from './PassMist'
import { Cloud } from './Cloud'
import { FlyCam } from './FlyCam'
import { Edge, EDGE_ON, type EdgeMode } from './Edge'
import { MapData } from './MapData'
import { MapView } from './MapView'
import { Guide, Obstacles, RoadGraph } from './Nav'
import { Autopilot } from './Autopilot'
import { OthPhysics } from './Physics'
import { group, Groups } from '../physics/PhysicsWorld'
import { createPaintTexture, paintData } from './noiseTex'
import { prepareLeafTextures } from './leafTexture'
import { Rain } from './Rain'
import { Snowfall } from './Snowfall'
import { carSnowKeep } from './CarSnow'
import { pickTier } from './quality'
import { Radar } from './Radar'
import { Sky } from './Sky'
import { startShadowWorker, TerrainShadow } from './TerrainShadow'
import { TREE_STRIDE } from './Trees'
import { carSolid, factoryPaint, type Foreign, RemoteCar, Vehicle } from './Vehicle'
import { isleOf, isleWayUp } from './isle'
// (the film's code fetched only when it plays — features.ts FILM_ON: off for players)
import type { Intro, IntroHost } from './Intro'
import { COMP_SID, type TowCar, Winch } from './Winch'
import { Wrecker, WRECKER } from './Wrecker'
import { Hank, HankGhost } from './Hank'
import { Pilot, PILOT_BOARD, PILOT_FEE, PILOT_GONE, PILOT_SID } from './Pilot'
import { stripYard as pilotYard } from './Airstrips'
import { ActionWheel, ICONS, iconSvg } from './Wheel'
import { Say } from './Say'
import { Chat } from './Chat'
import { CoopEvents } from './Events'
import { SoloRace } from './SoloRace'
import { SlowCard } from './SlowCard'
import { Daily, dailyState } from './Daily'
import { Bench } from './Bench'
import { PlaceMarks } from './PlaceMarks'
import { gpuName } from '../rendering/quality/DeviceProfile'
import { reloadFor, startReports } from '../net/report'
import { PUSH_ON, TITLE_NAMES, remotePlane, type PlaneGone, type SeatHost } from './Remotes'
import EVENTS from '../../../proto/events.json'
import { PHRASES } from '../net/phrases'
import { liveMap, nextTask, World, type WorldEnv, type WorldId, WORLDS } from './World'
import { holdTurns, openTask, playOn, playTurn, turnMs } from './breath'
import { onceIn } from '../later'
import { Fsr } from './Fsr'
import { initMouseLook, lockMouse, lookBlocked, lookBy, mouseLocked, onMouseLook, releaseMouse } from './mouseLook'
import { PerfMarks, type PerfSnap } from './PerfMarks'
import { carKind, Coop, type Local } from './Coop'
import { DEFAULT_VEHICLE, vehicleDef } from '../gameplay/vehicle/catalogue'
import { Gather } from './Gather'
import { GroundEdits } from './GroundEdits'
import type { Trailer } from './Trailer'
import { Bot } from './Bot'
import { accountSlot, COOP_ON, coopKind, coopRequested, defaultName, findPublic, joinWorld, loadAccount, myRewards, requestCoop, signIn } from '../net/api'
import { DOOR_TIMES, doorStand, firstFree, headingOf, SeatMove, type SeatSpot, seatsOf, seatWorld, sitAt } from './Seats'
import { colourOf } from '../net/Session'
import type { OnlineInfo } from '../ui/Menu'
import { Kind, SIT_ROLL } from '../net/pose'
import { SPEEDO } from '../gameplay/vehicle/speed'
import { Session } from '../net/Session'
import { Companion, type CompanionKind } from './Companion'
import type RAPIER_NS from '@dimforge/rapier3d-compat'
type RapierBody = RAPIER_NS.RigidBody
import { CHUTE, ChuteFlight, ChuteRig, ChuteShops, type ChuteShop } from './Chute'
import { Arsenal, FPP_ARMED_FOV, Pickups, type WeaponId, weaponMaterial } from './Weapons'
import { FILM_ON, MOTO_ON, WEAPONS_ON } from './features'
import { earlyShaders } from './earlyShaders'
import { aimLodEye, lodEye } from './LodEye'
import { DRIVE, type Ev, type SkySet, type WireWeapon } from '../net/wire'
import { Builder, coplanarFocus, coplanarNear, coplanarSettled } from './Bridges'
import { START_SPOTS } from './start'
import { PICK_CARS, pickDue } from './pickDue'
import { StartPick } from './StartPick'
import { setGodRays } from './Glow'
import { coplanarLog } from '../assets/loadModels'
import { DEV_TOOLS, GFX_API, urlParams } from '../devtools'

/**
 * OVERHILL — the game: its own world and renderer. Boot: tier → map data → paint texture → atmosphere, terrain, grass,
 * sky → the loop. Loaded by the title screen (../main.ts) when the player starts; `window.__oth` drives it from the
 * headless shot harness (scripts/shot.mjs).
 *
 * Switches (settings.ts `gameParams`: the menus' settings, under the page's URL): ?tier=low|medium|high|ultra
 *      ?car=offroader (g500 | e30: the shelved models) ?paint=rrggbb ?gearbox=auto|manual ?aids=off|standard|full ?offroad=0|1 ?aa=0 ?scale=50…100
 *      ?sound=0 ?drive=0 (start in the free camera) ?x= &z= (m) ?h= (m above the ground) ?yaw= ?pitch= (rad) ?hour=
 *      ?tm=neutral|agx|aces ?exp= (exposure) ?stats=1 ?weather=clear|cloudy|rain
 *      ?save=0 (a test session: the journey and the journal never written)
 * Keys: drive W A S D, Space handbrake, Shift boost, X / Z gears (manual), R reset, 1 / 2 the car, V free camera ⇄ the
 *      car, F3 stats, Esc pause.
 */
const q = gameParams()
/** ?save=0: a session that never writes the journey or the journal (tests in a real browser: a test drive must not
 *  overwrite the player's saved progress — 2026-11-02, it did) */
const saving = q.get('save') !== '0'
const num = (k: string, d: number) => (q.has(k) ? Number(q.get(k)) : d)
const tier = pickTier()
const status = document.getElementById('status')!
/** BEHIND THE TITLE (2026-11-28, the loading pass — the user: "make sure loading is lightning fast, because crazygames
 *  needs that"): src/main.ts starts the game while the title screen is up — the map, the world, the car, every shader
 *  made while the player reads it; PLAY (CONTINUE, CO-OP) only lets it in — `titleGate`. Till then nothing is saved,
 *  no key reaches the game (the title's own come first), no sound plays, and the title is drawn over all of it
 *  (body.oth-behind). */
const titleGate = (window as unknown as { __othGate?: Promise<void> }).__othGate ?? null
let behindTitle = !!titleGate
/** (PLAY / CONTINUE already pressed — the title's garage can't be opened now: its warm-up skipped, 2026-12-17, the load) */
let gateOpened = false
void titleGate?.then(() => { gateOpened = true })
if (behindTitle) {
  const block = (e: Event) => { if (behindTitle) e.stopImmediatePropagation() }
  window.addEventListener('keydown', block, true)
  window.addEventListener('keyup', block, true)
}
/** CHAT'S KEYS (Chat.ts): while its line is open every keydown is its own — the first listener the game has, so none
 *  of the game's own (W, the camp's C, the tour's gate) ever sees a letter typed */
let chatKeys: ((e: KeyboardEvent) => boolean) | null = null
window.addEventListener('keydown', (e) => { chatKeys?.(e) }, true)
/** THE TOUR'S GATE (Tour.ts — the first game's tutorial): every key asked first; while it teaches, only the keys it
 *  asks for reach the game */
let keyGate: ((e: KeyboardEvent) => boolean) | null = null
for (const t of ['keydown', 'keyup']) window.addEventListener(t, (e) => { if (keyGate && !keyGate(e as KeyboardEvent)) { e.stopImmediatePropagation(); e.preventDefault() } }, true)

async function boot() {
  // (THE GPU PROCESS LET CATCH UP while the game loads — gfx/scene.ts gpuBehind: off at the warm-up's end)
  GFX.warm.catchUp = true
  // (the platform's word — CrazyGames' device type, its mute — in before anything is built on it: at once when not
  //  framed, else the SDK begun at the page's start, ~a second ago)
  await initPlatform()
  // THE RENDERER (docs/MIGRATION.md): PlayCanvas, through the game's graphics layer (gfx/) — WebGPU on a desktop, WebGL2
  // on phones (2026-11-03, the user), on a weak GPU (quality.ts: an Intel UHD / Mali Chromebook — its WebGPU drivers
  // the least tried, WebGL2 the phones' path) and wherever the browser has no WebGPU; ?api=webgl2 / webgpu forces one.
  // An OPAQUE canvas (2026-11-02, the user: "in the morning, evening and night a border of light on all trees"): the
  // leaf cards' alpha-to-coverage leaves alpha < 1 at their edges — the page's peach background showed through there.
  // Standard depth (PlayCanvas has no reversed-Z): 24-bit, the near plane 0.3 m.
  const antialias = tier.msaa
  const canvas = document.createElement('canvas')
  const renderer = await GFX.WebGLRenderer.create(canvas, { antialias, samples: tier.msaaSamples, api: urlParams().get('api') === 'webgl2' ? 'webgl2' : urlParams().get('api')?.startsWith('webgpu') ? 'webgpu' : GFX_API === 'webgl2' ? 'webgl2' : q.get('api') === 'webgl2' ? 'webgl2' : q.get('api')?.startsWith('webgpu') ? 'webgpu' : isMobileDevice() || tier.weakGpu ? 'webgl2' : 'webgpu', powerPreference: 'high-performance' })
  // (?scale=: the Resolution setting, a fixed share of the full pixel ratio)
  renderer.setPixelRatio(Math.min(devicePixelRatio, num('maxdpr', tier.dpr)) * num('scale', 100) / 100)
  renderer.setSize(innerWidth, innerHeight)
  // (the tone map: Neutral with a hue-keeping toe — gfx/material.ts OTH_OUTPUT_GLSL; ?tm=none: off, linear → sRGB only)
  renderer.toneMapping = q.get('tm') === 'none' ? GFX.NoToneMapping : GFX.CustomToneMapping
  renderer.toneMappingExposure = num('exp', 1.0)
  renderer.info.autoReset = false
  document.body.appendChild(renderer.domElement)
  earlyShaders(renderer, tier)   // (Direct3D: the three big ones compiling while the map loads)

  // THE WORLD to start in (World.ts): the valley, or where the saved journey was (CONTINUE), or ?world=
  // CO-OP (docs/MULTIPLAYER.md — the title's CO-OP screen, or ?coop=<world>): joined below, once the world is built
  // (behind the title: read again at PLAY)
  let coopWorld = coopRequested()
  let saved = continueRequested() && !coopWorld ? loadProgress() : null
  /** THE START'S CAR STILL TO BE CHOSEN (StartPick.ts — a new solo game's): three outsides on the base, the car ours only
   *  once one is taken; nothing saved till then */
  let picking = !coopWorld && !saved && pickDue()
  let startPick: StartPick | null = null
  let pickCars: RemoteCar[] = []
  const settingsAtLoad = loadSettings()
  setGodRays(settingsAtLoad.godRays)   // (SETTINGS › GRAPHICS › God rays — Glow.ts; live after: applySettings)
  if (!behindTitle) requestContinue(false)
  // (the one world since 2026-11-18 — the desert removed, the user: "delete the desert and the path to desert"; a
  //  journey saved there starts again in the valley)
  const startId: WorldId = 'valley'
  // ONE BAR from PLAY to playable (2026-11-17, the user: "why showing 2 loadings"): it read 100 % when the map's files
  // were in, sat there through the world's build, then began again at 0 for the 4×4 and the shaders. Now: the map
  // 0–40 %, the world's build 40–80 %, the 4×4 to 85 %, the shaders' warm-up to 100 % — one label, only forward.
  // (2026-12-04 — the user: "just showing Loading…, no other text": what it's doing named too — the title's bar shows it)
  let shown = 0, step = 'the map'
  const loading = (f: number, what?: string) => { if (what) step = what; shown = Math.max(shown, Math.min(1, f)); status.textContent = `Loading ${WORLDS[startId].name} · ${step}… ${Math.round(shown * 100)}%` }
  loading(0)
  startShadowWorker() // (up while the map loads: TerrainShadow)
  // THE TEXTURES MADE FROM CODE ALONE made while the map's worker works (2026-12-06, the load profiled: the main thread
  // idle 1.7 s waiting on the map, then ~0.5 s painting the paint noise and the leaves) — once the worker has said it's
  // running (a worker waits on this thread to start: TerrainShadow's)
  let madeAhead = false
  // (the leaves' atlases in a worker from the start — leafTexture.ts prepareLeafTextures: ~3 s of this thread at a 6× slower
  //  CPU; World.build waits for them)
  void prepareLeafTextures()
  // (the paint noise in the map's own worker since 2026-12-22 — MapData.fresh: here only where that never came)
  const makeAhead = () => { if (madeAhead) return; madeAhead = true; paintData() }
  bakeHurry(true)   // (the car's bake goes on between the build's steps, not a frame at a time — off as play begins)
  // (… and asked for now: the title asks before this, a game started without it — CONTINUE, an invite — did only once the world was built)
  carDetailFor(tier)
  if (picking) for (const id of PICK_CARS) void loadVehicle(id, undefined, true).catch(() => {})
  else void loadVehicle(q.get('car') ?? DEFAULT_VEHICLE).catch(() => {})
  performance.mark('oth:map-start')
  // (the hero's file fetched and unpacked meanwhile — Character.prefetch; parsed at hero.load below)
  Character.prefetch(charUrl)
  const first = await MapData.load(WORLDS[startId].path, tier.terrainLeaf, (f) => loading(f * 0.4))
  makeAhead()
  // (the map fog's noise volume begun in its own worker, alongside the world's making — MapFog.ts)
  void MapFog.prepare().catch(() => {})
  if (q.get('mapfog') !== '0') { const t0 = performance.now(); MapFog.early(); performance.measure('oth:mapfog-early', { start: t0 }) }
  const noise = createPaintTexture()
  const atmos = new Atmosphere(noise)
  atmos.uniforms.uFogRange.value.set(tier.fogNear, tier.haze)
  atmos.hazeLen = tier.haze
  // (a NEW GAME starts at 17:00, GOLDEN HOUR — 2026-12-05, the user: "when a new game starts it's noon; make it the
  //  time where we have god rays, like evening or near evening" (it was noon since 12-04): the sun ~16° up in the west —
  //  long warm light; its shafts (Glow.ts: a low sun in front, among the trees) as soon as you turn west — the start
  //  faces the lake, north. CONTINUE puts back the journey's own hour, below; ?hour= over both)
  // (since 2026-12-09 — the user's screenshot: a new game at 06:57 (06:33 at first), the low morning sun over the haze — start.ts
  //  spawn.hour)
  atmos.hour = num('hour', START_SPOTS[startId]?.spawn?.hour ?? 17)
  // ?time=0 stops the clock (the shot harness); [ / ] an hour back / on, T stops / starts it
  if (q.get('time') === '0') atmos.dayMinutes = 0
  // ?freeze=1 (pixdiff.mjs): the shaders' clock held still — the wind, the water, the leaves the same in every capture,
  // so two builds' frames can be compared pixel for pixel (the physics and the day keep their own clocks)
  const FREEZE = q.get('freeze') === '1'
  const runMinutes = num('day', 24)
  if (atmos.dayMinutes) atmos.dayMinutes = runMinutes
  // (co-op: the hour and the weather are the world's — a change here is told to the server, which tells everyone;
  //  set once joined: `skyNet.set`)
  //  THE HOST'S (2026-11-28 — GTA Online's): a guest can't change it — `guest` says who hosts, null when it's ours)
  const skyNet: { set?: (hour: number | null, weather: SkySet, wait: boolean) => void; guest?: () => string | null } = {}
  const skyLocked = (): boolean => {
    const h = skyNet.guest?.()
    if (h) toast(`Only the host (${h}) can change the time and the weather`)
    return !!h
  }
  // THE HOUR SET BY HAND (2026-11-27, the user: "it changes so suddenly … make it work like Genshin Impact's"): the
  // clock RUNS to the hour asked (Atmosphere.sweepTo — the day going by in a few seconds, onward; an hour's step the
  // short way), a DIAL showing it turn (`clockHud`); in co-op the world's clock is told, and runs there for everyone
  const clockHud = timeDial()
  const runSun = new GFX.Vector3()
  const timeTo = (hour: number, way: 'on' | 'near' = 'on') => {
    if (skyLocked()) return
    const h = ((hour % 24) + 24) % 24
    atmos.sweepTo(h, way)
    skyNet.set?.(h, 'keep', false)
    clockHud.show()
  }
  // (TIME AND WEATHER by hand — [ ] G Shift+G K and solo's T: a developer's tool — devtools.ts; the user 2026-12-13)
  window.addEventListener('keydown', (e) => {
    if (!DEV_TOOLS) { if (e.code === 'KeyT' && !e.repeat && atmos.followed) openSay(); return }
    // ([ / ]: an hour back / on — from the hour it is running to, so the key held or tapped again steps on)
    if (e.code === 'BracketRight') timeTo(atmos.hourAsked + 1, 'near')
    if (e.code === 'BracketLeft') timeTo(atmos.hourAsked - 1, 'near')
    // (T: solo — the clock stopped / run; in co-op the clock is the world's, and T is SAY: the quick phrases)
    if (e.code === 'KeyT' && !e.repeat) { if (atmos.followed) openSay(); else atmos.dayMinutes = atmos.dayMinutes ? 0 : runMinutes }
    if (e.code === 'KeyK' && !skyLocked()) { toast(`Weather: ${atmos.stepWeather()}`); skyNet.set?.(null, atmos.weather, false) }
    // G: the next time of day (morning → noon → evening → night); Shift + G: the next weather (2026-11-02, the user)
    if (e.code === 'KeyG') {
      if (e.shiftKey) { if (!skyLocked()) { toast(`Weather: ${atmos.stepWeather()}`); skyNet.set?.(null, atmos.weather, false) } }
      else {
        // (the next from the hour it is running to: pressed again on the way, it runs on to the one after)
        const P = [6.5, 12, 17.5, 21.5]
        timeTo(P.find((t) => t > atmos.hourAsked + 0.25) ?? P[0])
      }
    }
  })
  // ?weather=clear|cloudy|rain pins the weather (settled at once: the shot harness)
  const wq = q.get('weather')
  if (wq === 'clear' || wq === 'cloudy' || wq === 'rain') atmos.weather = wq
  let settled = false

  const camera = new GFX.PerspectiveCamera(55, innerWidth / innerHeight, 0.3, num('far', tier.far)) // (?far= m: cost tests)
  const scene = new GFX.Scene()
  // (REAL HEADLIGHTS with shadows where the machine holds 150 fps with them — decided at the load's end: LampShadow.ts)
  const lampShadow = new LampShadow(renderer, atmos)
  const shadow = new TerrainShadow(first)
  let shadowReady = false
  shadow.onBaked = () => { shadowReady = true; (window as unknown as { __shadowAt?: number }).__shadowAt ??= performance.now() }
  // THE LAND'S SHADOW BAKED FROM HERE (2026-12-06 — the user: "make sure loading is too fast"): its worker marches the
  // sun over the ground — ~9 s on a PC — and it was first asked by the frame loop, after the world, the car and the
  // shaders: the loading waited on it at the end (startup.mjs: the shadow in 9 ms before the game was shown). Asked
  // now, for the hour the journey starts at, it bakes while the world is built; the forests' shade follows on its own.
  if (saved && !q.has('hour')) atmos.hour = saved.hour
  atmos.update(camera.position, 0)
  shadow.update(atmos.uniforms.uSunDir.value)
  const sky = new Sky(atmos, false)
  const rain = new Rain(atmos, tier)
  // THE SNOWLAND'S SNOWFALL (Snowfall.ts — docs/PLAN_snowland.md §5): round Long Mere and on the way in
  const snowfall = new Snowfall(atmos, tier)
  const journal = loadJournal()
  const keepJournal = () => { if (saving) saveJournal(journal) }
  const env: WorldEnv = {
    renderer, camera, scene, atmos, tier, shadow,
    farGrid: new GFX.Vector4(),
    // BIRDS in the sky: ULTRA on a PC only, for now (the user, 2026-11-02); ?birds=1 / 0 forces them
    birds: q.get('birds') === '1' || (q.get('birds') !== '0' && tier.name === 'ultra' && !isMobileDevice()),
    // OCCLUSION CULLING: what the hills hide is skipped; ?occlusion=0 turns it off
    occlusion: q.get('occlusion') !== '0',
  }
  loading(0.4, 'the land, trees and rivers')
  performance.mark('oth:world-start')
  // THE SHADERS WARMED WHILE THE WORLD IS BUILT (2026-12-20 — the user: "only load needed things … render things in
  // the background"): each piece into the hidden scene as it's made, a frame only to warm every ~100 ms between the
  // steps — the GPU process compiles what will be seen while the main thread builds the rest; the warm-up after the
  // build has what's left (?stagewarm=0: as before)
  const stageWarm = q.get('stagewarm') !== '0' && renderer.backend !== 'webgpu'
  let lastWarm = 0
  if (stageWarm) {
    scene.visible = false
    GFX.warm.perFrame = 100000
    GFX.warm.onlyVisible = true
    GFX.warm.hiddenMs = 4
    const stage = new GFX.Group()
    scene.add(stage)
    env.stage = (o) => stage.add(o)
  }
  let lastOpen = 0
  const buildPace = async () => {
    if (stageWarm && performance.now() - lastWarm > 100) { lastWarm = performance.now(); renderer.warmFrame(scene, camera) }
    // (the workers' answers let in every 10 ms — breath.ts openTask)
    if (performance.now() - lastOpen > 10) { await openTask(); lastOpen = performance.now() } else await nextTask()
  }
  // (the overlap passes nearest where the game starts first — Bridges.cpQueue)
  { const sp = saved ?? START_SPOTS[startId]?.spawn; if (sp) coplanarFocus(sp.x, sp.z) }
  let world = await World.build(startId, env, buildPace, (f) => loading(0.4 + 0.4 * f), first)
  env.stage = undefined
  // what lasts across worlds reads the current one's map through this
  const map = liveMap(() => world.map)
  const enterWorld = (w: World) => {
    w.landmarks.onDiscover = (l, n, total, fresh) => {
      // (PAID when it is new to OUR OWN finds, or a friend found it while we were in the session; a place of ours reached
      //  again in a room that hadn't it — the host's map shows there, not ours: found for the crew, nothing paid twice)
      const pay = fresh || foundByFriend ? (l.kind === 'camp' ? REWARD.camp : l.kind === 'falls' || l.kind === 'meadow' ? REWARD.hidden : REWARD.place) : 0
      // (co-op: found together — the others get it too, Session.unlock)
      if (coop && !foundByFriend) { crewFound.add(l.id); coop.session.unlock(1, l.id) }
      if (pay) {
        journal.coins += pay
        keepJournal()
        readouts.coins(journal.coins, pay)
      }
      toast(foundByFriend ? `${foundByFriend} found ${l.name}   +${pay} ◆` : !pay ? `${l.name} · found for your crew   ${n} / ${total}` : `${SECRET.has(l.style ?? '') ? 'Secret place found' : 'Discovered'} · ${l.name}   +${pay} ◆   ${n} / ${total}`, 4200)
      audio.chime()
      // (a place visited: a line of a region's survey note — done now?)
      survey.check()
      // A BEACON reached: its crystal wakes (Wardens.light) — "light the chain"; the last one pays for them all
      if (l.kind === 'warden' && l.style === 'tower' && w.wardens) {
        w.wardens.light([l.id])
        const [lit, all] = w.wardens.beacons()
        setTimeout(() => {
          toast(lit < all ? `Beacon lit · ${lit} / ${all}` : `The last beacon burns — the chain is whole${fresh ? `   +${REWARD.place * 10} ◆` : ''}`, 5200)
          audio.chime()
          if (lit === all && fresh) { journal.coins += REWARD.place * 10; keepJournal(); readouts.coins(journal.coins, REWARD.place * 10) }
        }, 4400)
      }
    }
    // (a Warden vault's door fallen / standing: the physics re-streams the props' boxes)
    if (w.wardens) w.wardens.onColliders = () => physics.propsDirty()
    // (a pinned ?weather= settled at once)
    if (wq && !settled) { settled = true; atmos.settleWeather() }
    // (each world's own counts: the title screen's journal shows both)
    journal.totals = { ...journal.totals, [w.id]: { places: w.places.length } }
    keepJournal()
    scene.add(w.group)
  }
  enterWorld(world)
  // THE EXPLORER'S VALLEY (2026-11-28 — docs/PLAN_explore.md): the REGIONS under fog — the valley's five, the outland's
  // ten (2026-12-02: the whole country locked) — each unlocked by climbing its tower (Regions.ts, Climb.ts); the four
  // REPAIR SHOPS (Shops.ts) — on the map once their region is open
  const regions = new Regions(world.map, world.places, saving)
  // THE SURVEY NOTES (Survey.ts, SurveyNote.ts — docs/PLAN_explore.md): a region surveyed from its tower only once its
  // note is done — its land explored, its places visited
  // (its grid the regions' — the whole country played, 2026-12-02; a save of the box's alone carried in)
  const survey = new Survey(regions, () => world.places, (l) => world.landmarks.found.has(l.id), regions.half, world.map.meta.id, saving, world.map.half)
  const note = new SurveyNote()
  // (where you've been: the fog thins there — Regions.seen, MapFog)
  regions.seen = survey.cells
  regions.seenRev++
  survey.onSeen = (i, j) => regions.seenCell(i, j)
  // (a session joined: the cells that show are the room's — another array; the fog reads it again)
  survey.onView = () => { regions.seen = survey.cells; regions.seenRev++ }
  const shops = new Shops(world.places, atmos, shadow, tier, env.farGrid, (x, z) => world.map.height(x, z))
  scene.add(shops.group)
  // THE PETROL PUMPS (docs/PLAN_fuel_chute.md §5.3 — Pumps.ts): the stations' and the shops' yellow circles
  const pumps = new Pumps(world.places, (x, z) => world.map.height(x, z))
  scene.add(pumps.group)
  world.landmarks.hide = (l) => regions.hides(l)
  world.landmarks.noFind = (l) => !!regions.ofTower(l.id)
  /** (a place told by a co-op friend — their name: found here too — paid, said as theirs, not sent back) */
  let foundByFriend: string | null = null
  /** THE CREW'S (co-op — docs/NEXT_coop.md §4): the places and regions the ROOM has — what we have that it hasn't is
   *  told as we pass it (an old hand's finds count for the crew), a region surveyed again from its tower for them. */
  const crewFound = new Set<number>(), crewRegions = new Set<number>()
  scene.add(sky.mesh, rain.mesh, snowfall.mesh)

  // THE 4×4: the game's vehicle physics on this map's ground and rocks
  loading(0.82, 'your car') // (the 4×4)
  performance.mark('oth:world-built')
  const physics = await OthPhysics.create(world.map, world.rocks)
  performance.mark('oth:physics')
  physics.trees = world.trees
  // (the places' boxes streamed round the car with the props' — OthPhysics.landmarksAsProps; ?lmstream=0 all fixed, as before)
  if (gameParams().get('lmstream') === '0') physics.addLandmarks(world.landmarks.colliders)
  else world.props.colliders.push(...OthPhysics.landmarksAsProps(world.landmarks.colliders))
  physics.addPropColliders(world.props.colliders)
  const car = new Vehicle(map, physics, atmos, shadow, tier, env.farGrid)
  // (each car's garage upgrades — docs/GARAGE.md: its sheet as fitted, every time it's built)
  car.upgradesOf = (id) => journal.upgrades?.[id]
  // PETROL (docs/PLAN_fuel_chute.md §5): each car's tank, the player's — save.ts (a new player's car full)
  const fuelLevels: Record<string, number> = saving ? loadFuel() : {}
  car.fuelOf = (id) => fuelLevels[id] ?? 1
  car.fuelLeft = (id, v) => { fuelLevels[id] = v }
  if (q.get('paint')) car.paint = '#' + q.get('paint')!.replace('#', '')
  // THE EVENTS' GEAR we wear (Gear.ts — docs/events/REWARDS.md): our account's, asked once (solo — in a session the
  // room tells us our own look); GARAGE › RANGER changes it. ?gear=rack,lightbar: worn whatever the account (the shots)
  let myGear: string[] = q.get('gear')?.split(',').filter(Boolean) ?? []
  if (!q.get('gear')) { const a = loadAccount(); if (a) void myRewards(a).then((f) => { myGear = f.gear }, () => {}) }
  // the GARAGE's driving settings
  car.driving = {
    manual: q.get('gearbox') === 'manual',
    aids: q.get('aids') === 'off' || q.get('aids') === 'standard' ? q.get('aids') as 'off' | 'standard' : 'full',
    offroadAssist: q.get('offroad') !== '0',
  }
  // CONTINUE (the title screen, APPLY & RESTART): back where the journey was saved, at its time of day
  if (saved && saved.map === map.meta.id) {
    car.spawnAt = { x: saved.x, z: saved.z, heading: saved.heading }
    if (!q.has('hour')) atmos.hour = saved.hour
  }
  // ?x=&z= (and ?yaw=): THE CAR STARTS THERE when you drive (it moved only the free camera — the user, 2026-12-02: "it's
  // not teleporting me there"); ?at=plane: beside the Kestrel on Stillwater Field; ?at=tree: ~235 m from the World Tree,
  // facing it (2026-12-10); ?at=bank: on the main track at THE GREY BANK's near end (bluff.ts), facing along it — its
  // wall ahead on the left (2026-12-19). Over a save's spot.
  if (q.get('at') === 'plane') car.spawnAt = { x: 5150, z: -1668, heading: (70 * Math.PI) / 180 + Math.PI }
  else if (q.get('at') === 'tree') car.spawnAt = { x: 3830, z: 4810, heading: 2.26 }
  else if (q.get('at') === 'bank') car.spawnAt = { x: -196.6, z: -1032, heading: -0.33 }
  else if (q.get('drive') !== '0' && q.has('x') && q.has('z')) car.spawnAt = { x: num('x', 0), z: num('z', 0), heading: num('yaw', 0) }
  // (the cars left damaged: still damaged — a reload mends nothing; since 2026-12-10 the player's, in solo and in
  //  co-op alike — save.ts `loadDamage`; an older save's own list where none is kept yet)
  //  (behind the title the car is built whole, as ever — its damage put on it at PLAY, below: once)
  if (saving && !titleGate) car.keepLogs(loadDamage() ?? saved?.damage)
  await car.setCar(q.get('car') ?? DEFAULT_VEHICLE, picking)
  performance.mark('oth:car')
  // (the cars cost ◆ now — docs/PLAN_explore.md §6: the one a journey was already in is kept, bought or not)
  if (car.id && !owns(journal, car.id)) { journal.cars = [...(journal.cars ?? []), car.id]; keepJournal() }
  scene.add(car.root, car.shadowMesh)
  // THE MOUNTAIN BIKE (Bike.ts): carried on the car, taken out with B
  // THE MOTORBIKE (MotoSim.ts, the same Bike drawing): taken out with F (GTA's key) — 2026-11-05
  const moto = new MotoBike(map, physics, atmos, shadow, env.farGrid)
  moto.makeSim = (ph) => new MotoSim(ph.pw)
  // (fetched and made AFTER the load — 2026-11-28, the loading pass: ~1 s of it for what's only taken out by hand;
  //  warmed hidden, then on the car: no stall as it shows)
  let motoReady = false
  // (MOTO_ON off — features.ts: never fetched, never taken out)
  if (MOTO_ON) void moto.load(motoUrl, riderUrl).then(async () => {
    await renderer.compileAsync(moto.root, camera, scene)
    scene.add(moto.root, moto.shadowMesh)
    motoReady = true
  })
  performance.mark('oth:moto')
  // (the two-wheeler: the MOTORBIKE — the bicycle taken out of the game, 2026-11-05, the user: "remove the cycle, we
  //  only need cars and the bike")
  const twos = [moto]
  /** On a two-wheeler (B the bicycle, H the motorbike) — the car parked where it was left; `two` the one ridden. */
  let riding = false
  // THE KESTREL (Plane.ts — docs/PLANE.md, 2026-12-02): the four-seat bush plane, parked on Stillwater Field — F by its
  // left door to fly it (the car stays where you left it); its flight model FlightSim.ts. ?plane=0: none.
  const plane = new Plane(map, physics, atmos, shadow, tier, env.farGrid, {
    burst: (k, x, y, z, vx, vy, vz, n) => damageFx?.burst(k, x, y, z, vx, vy, vz, n, 1.4),
    puff: (x, y, z, r, n, col) => dust.puff(x, y, z, r, n, col),
    explode: (x, y, z) => damageFx?.explode(x, y, z, null),
    fire: (x, y, z, r, n, m, k) => damageFx?.fire(x, y, z, r, n, m, k),
    sound: (k, v) => audio.impact(k, v),
    toast: (m, ms) => toast(m, ms),
    trees: () => world.trees,
    wind: () => { const w = atmos.uniforms.uWind.value as GFX.Vector2; return { x: w.x, z: w.y } },
    wet: () => atmos.uniforms.uWet.value as number,
    rain: () => atmos.uniforms.uRain.value as number,
    // (damp air — carb ice: the rain, or the ground mist lying low at dawn and dusk)
    humid: () => Math.max(atmos.uniforms.uRain.value as number, (atmos.uniforms.uHazeLow.value as GFX.Vector3).x > 1e-7 ? 0.6 : 0),
    lamps: () => atmos.uniforms.uLamps.value as number,
    // (the warnings spoken — PULL UP: the browser's own voice, low and quick, a GPWS's)
    say: (m) => {
      if (audio.muted || typeof speechSynthesis === 'undefined') return
      try { const u = new SpeechSynthesisUtterance(m); u.rate = 1.15; u.pitch = 0.7; u.volume = 0.9; speechSynthesis.cancel(); speechSynthesis.speak(u) } catch { /* (no voice) */ }
    },
    coins: () => journal.coins,
    // (the cars' rule: what it costs, or all you have)
    pay: (cost) => { const c = Math.min(cost, journal.coins); if (c > 0) { journal.coins -= c; keepJournal(); readouts.coins(journal.coins, -c) } return c },
  })
  {
    const a = q.get('flightaids')
    if (a === 'off' || a === 'standard') plane.aids = a
  }
  // (the plane behind the title, not after the start — 2026-12-13: loaded a moment into play, its compile froze the
  //  game 3.5–4 s on WebGPU and WebGL2 alike — _planelate.mjs; here the loading hides it)
  const loadPlane = () => void plane.load().then(async () => { await renderer.compileAsync(plane.root, camera, scene); scene.add(plane.root); remotePlane.make = () => plane.copy(); remotePlane.seats = () => plane.seats(); remotePlane.pilot = () => plane.pilotSpot(); remotePlane.hulls = plane.hullPoints; remotePlane.ours = () => plane.pos }).catch((e) => console.warn('the plane', e))
  if (q.get('plane') !== '0' && map.meta.id === 'valley') loadPlane()
  /** In the plane, its pilot (Plane.ts) — the car parked where it was left. */
  let flying = false
  let two: Bike = moto
  /** (the thrown rider's body, for the camera) */
  const bailAt = new GFX.Vector3()
  // THE CHARACTER ON FOOT (Character.ts — 2026-11-05): F gets out of the car (the driver's door opens) or off a bike,
  // and back in / on
  const hero = new Character(map, physics, atmos, shadow, env.farGrid)
  await hero.load(charUrl)
  performance.mark('oth:hero')
  // (the tower's ladder, its top, the survey — Climb.ts: fight.py SET=climb)
  void hero.loadClips(climbUrl)
  // (the Kestrel's door — up its step and in, down and out: fight.py SET=plane; after his own skeleton is in, as these)
  void hero.loadClips(planeClipsUrl)
  void hero.loadClips(chuteClipsUrl)
  void onceIn().then(() => hero.loadClips(restClipsUrl))   // (no bench is reached before: the download — later.ts)
  // (its feet on what's solid under them: the terrain or a slab's top)
  // (from the terrain's own height: the slab's top if one stands there, else the terrain — asked from above, it
  //  answered with the height it was asked from)
  // (from the hips down: the first solid thing under the foot)
  hero.ground = (x, z, y0) => physics.surface(x, z, map.height(x, z), y0)
  scene.add(hero.root, hero.shadowMesh)
  let onFoot = false
  /** (?chardraw=0: the character never drawn — the cost A/B) */
  const charHidden = q.get('chardraw') === '0'
  /** A scripted moment (getting in or out of the car): run each frame until it clears itself. */
  let cut: ((dt: number) => void) | null = null
  /** Where the driver's door is going (0 shut, 1 open) — eased each frame. */
  let doorTo = 0
  /** The CAMERA while getting in or out (GTA's): outside the driver's door, a little behind it, looking at the door —
   *  the chase camera, following the character in the seat, was stopped by the car's body and sat inside it. */
  let doorCam = 0
  const doorCamFrom = new GFX.Vector3(), doorCamLook = new GFX.Vector3()
  // FIRST PERSON (V): the eye in the head — the driver's in the car (his hands on the wheel in view), the rider's on a
  // bike, the character's on foot; the mouse (or a finger's drag) looks round (in a vehicle it eases back ahead a moment after)
  let fpp = false, fppClass = false
  const look ={ yaw: 0, pitch: 0, idle: 9, footYaw: 0 }
  {
    let dragId = -1, lx = 0, ly = 0
    // (the mouse: just moving it — mouseLook.ts; a finger drags)
    onMouseLook((dx, dy) => {
      if (!fpp) return
      // (in the scope: slower by the lens's share — a hand's move covers the same of the glass)
      const k = 0.0035 * (arsenal.scopeFov ?? 55) / 55
      // (a passenger looks round from the seat, as the driver does: the car's turn and the look's)
      if (onFoot && !seatedNow()) look.footYaw -= dx * k; else look.yaw = Math.atan2(Math.sin(look.yaw - dx * k), Math.cos(look.yaw - dx * k))
      look.pitch = Math.max(-1.2, Math.min(1.5, look.pitch - dy * k))
      look.idle = 0
    })
    renderer.domElement.addEventListener('pointerdown', (e) => { if ((e.target as HTMLElement).closest?.('.oth-touch') || e.pointerType === 'mouse') return; dragId = e.pointerId; lx = e.clientX; ly = e.clientY })
    window.addEventListener('pointerup', (e) => { if (e.pointerId === dragId) dragId = -1 })
    window.addEventListener('pointermove', (e) => {
      if (!fpp || e.pointerId !== dragId) return
      const k = 0.0045
      if (onFoot && !seatedNow()) look.footYaw -= (e.clientX - lx) * k; else look.yaw -= (e.clientX - lx) * k
      look.pitch = Math.max(-1.2, Math.min(1.5, look.pitch - (e.clientY - ly) * k))
      look.idle = 0
      lx = e.clientX; ly = e.clientY
    })
  }
  const qYaw = new GFX.Quaternion(), qPitch = new GFX.Quaternion(), UP = new GFX.Vector3(0, 1, 0), RIGHT = new GFX.Vector3(1, 0, 0), eye = new GFX.Vector3()
  const eyeOff = new GFX.Vector3(), eyeAvg = new GFX.Vector3()
  let eyeAvgOn = false
  const FPP_TILT = num('fpptilt', 0.24), FPP_FOV = num('fppfov', 62), FPP_NEAR = num('fppnear', 0.15)
  let nearHeld: number | null = null   // (a harness's near plane — zstep.mjs)
  const fppOff = new GFX.Vector3(0, 1.66, -0.05)
  const placeFpp = (dt: number) => {
    if (!onFoot) eyeAvgOn = false
    look.idle += dt
    if ((!onFoot || seatedNow()) && look.idle > 1.2) { const k = Math.min(1, dt * 3); look.yaw -= look.yaw * k; look.pitch -= look.pitch * k }
    // (a jolt, in first person: the view rattled a degree or two, dying away)
    let jp = 0, jy = 0
    if (fppJolt > 0.004) { fppJoltT += dt; jp = Math.sin(fppJoltT * 67) * 0.03 * fppJolt; jy = Math.sin(fppJoltT * 53 + 1.7) * 0.025 * fppJolt; fppJolt *= Math.exp(-dt * 9) } else fppJolt = 0
    qPitch.setFromAxisAngle(RIGHT, look.pitch + jp)
    const pax = seatedNow() ? passengerHost() : null
    if (pax) {
      // A PASSENGER IN FIRST PERSON (2026-11-28 — the user: "one saw the other inside the car in first person, the other
      // didn't"): from their own eyes in the seat, turned with the car they sit in — the driver beside them at the wheel
      hero.headWorld(eye)
      const root = pax.car.root, inv = root.quaternion.clone().invert(), lo = eye.clone().sub(root.position).applyQuaternion(inv)
      lo.y = Math.min(lo.y, (pax.roof ?? lo.y + 0.2) - 0.2)
      eye.copy(lo).applyQuaternion(root.quaternion).add(root.position)
      qYaw.setFromAxisAngle(UP, look.yaw + jy)
      qPitch.setFromAxisAngle(RIGHT, look.pitch + jp - FPP_TILT * 0.5)
      camera.quaternion.copy(root.quaternion).multiply(qYaw).multiply(qPitch)
    } else if (flying) {
      // THE PILOT'S EYES (Plane.ts — the model's eye_0): turned with the plane, the panel and the yoke in the bottom of
      // the view, the windscreen's frame round it
      // (his own head's — as the car's driver's: his arms to the yoke where they should be; the model's eye_0 if he isn't sat)
      // (kept under the cabin's roof — the high wing sits on it: his head 6 cm higher put the eye in the wing — and never
      //  further forward than the model's eye: the panel stays in front of it)
      if (hero.seated) { hero.headWorld(eye); plane.clampEye(eye) } else plane.eye(eye)
      qYaw.setFromAxisAngle(UP, look.yaw + jy)
      // (tipped down as the car's driver's — the same lens: the panel and the yoke in the bottom of the view)
      qPitch.setFromAxisAngle(RIGHT, look.pitch + jp - FPP_TILT)
      camera.quaternion.copy(plane.root.quaternion).multiply(qYaw).multiply(qPitch)
    } else if (onFoot) {
      // (his eyes — with the stride's bob and sway steadied as GTA's: 25 % of the head's swing round its 0.6 s
      //  average; a run's head bobs 16 cm)
      hero.headWorld(eye)
      eyeOff.copy(eye).sub(hero.pos)
      if (!eyeAvgOn) { eyeAvg.copy(eyeOff); eyeAvgOn = true }
      eyeAvg.lerp(eyeOff, Math.min(1, dt / 0.6))
      eye.copy(hero.pos).add(eyeAvg).addScaledVector(eyeOff.sub(eyeAvg), 0.25)
      qYaw.setFromAxisAngle(UP, look.footYaw + jy)
      hero.camYaw = look.footYaw
      camera.quaternion.copy(qYaw).multiply(qPitch)
    } else if (riding) {
      // (the rider's own eyes — the skinned character's head, leant with him; the view tipped down, as a rider looks
      // over the bars to the trail: the bars and his hands in the bottom of the frame)
      // (he sits up in first person — Character's FPP_SIT_UP — his eye behind the bars; with the 70° lens the view is
      //  tipped down to put the grips three-quarters of the way to its bottom edge: ~22° on the motorbike, more on the
      //  bicycle, whose bars sit lower under the eye)
      let tilt = 0.38
      if (hero.ridingOn(two.root) && !two.sim?.crashed) {
        hero.headWorld(eye)
        const lo = eye.clone().sub(two.root.position).applyQuaternion(two.root.quaternion.clone().invert()), g = two.riderT.grips[0]
        tilt = Math.max(0.3, Math.min(0.6, Math.atan2(lo.y - g[1], Math.max(0.05, lo.z - g[2])) - 0.75 * (35 * Math.PI) / 180))
      } else two.headWorld(eye)
      qYaw.setFromAxisAngle(UP, two.heading + look.yaw)
      qPitch.setFromAxisAngle(RIGHT, look.pitch - tilt)
      camera.quaternion.copy(qYaw).multiply(qPitch)
    } else {
      if (hero.seated) hero.headWorld(eye)
      else { const d = car.driverDoor; eye.copy(d ? d.seat : new GFX.Vector3(-0.4, 1.5, 0)).setY((d ? d.seat.y : 1.5) + 0.62).applyQuaternion(car.root.quaternion).add(car.root.position) }
      // (the eye kept under the roof lining: car space, clamped, back)
      const inv = car.root.quaternion.clone().invert(), lo = eye.clone().sub(car.root.position).applyQuaternion(inv)
      lo.y = Math.min(lo.y, car.roofY - 0.2)
      eye.copy(lo).applyQuaternion(car.root.quaternion).add(car.root.position)
      qYaw.setFromAxisAngle(UP, look.yaw)
      // (THE DRIVER'S VIEW TIPPED DOWN — 2026-11-16, the user: "in first person … no speedometer, nothing": the eye
      //  looked level, the top third of the frame the roof's lining and the dash wholly under it. Tipped ~14° — with
      //  the wider lens below — the wheel and the instruments behind it sit in the bottom of the view, the road still
      //  in its middle. `?fpptilt=` rad, `?fppfov=` °.)
      qPitch.setFromAxisAngle(RIGHT, look.pitch - FPP_TILT)
      camera.quaternion.copy(car.root.quaternion).multiply(qYaw).multiply(qPitch)
    }
    camera.position.copy(eye)
    camera.updateMatrixWorld()
    // (on foot: the eye from his feet — what he holds in first person is placed from it as he's posed next, Weapons.ts)
    if (onFoot) fppOff.copy(eye).sub(hero.pos)
  }
  /** The driver in his seat (the character seen through the windows — and his hands on the wheel in first person): his
   *  hips set from the steering wheel (behind and under its hub), his hands at ten to two on its rim, turning with it. */
  let seatedIn = ''
  const shiftHand = new GFX.Vector3()
  /** the driver's hips in car space — where he sits (and where the get-in clip ends: 2026-12-14, the user's video — the
   *  clip ended on the door's guess, in the WRECKER's high cab his head through its roof, then dropped into the seat) */
  const seatHips = (): GFX.Vector3 | null => {
    const rim = car.wheelRim, d = car.driverDoor
    // (under the roof: a low car — the E30 — sits the driver lower, his head clear of it)
    // (his hips in the SEAT: the kit's cars say where — `seatHip`: their wheel sits lower than the seat was once measured
    //  from; else under the hub, as it was)
    const hipY = vehicleDef(car.id).seatHip ?? (rim ? rim.hub.y - 0.36 : 0)
    return rim ? new GFX.Vector3(rim.hub.x, Math.min(hipY, car.roofY - 0.92), rim.hub.z + 0.5) : d ? d.seat.clone() : null
  }
  const seatDriver = () => {
    const hips = seatHips()
    if (!hips) return
    hero.sitIn(car.root, hips, () => {
      const r = car.wheelRim
      if (!r) return null
      const a = r.axis, up = new GFX.Vector3(0, 1, 0).addScaledVector(a, -a.y).normalize(), right = new GFX.Vector3().crossVectors(a, up).normalize()
      const turn = Math.max(-1.4, Math.min(1.4, car.steerWheel))
      const hands = [150, 30].map((deg) => {
        const t = (deg * Math.PI) / 180 - turn
        return r.hub.clone().addScaledVector(right, Math.cos(t) * r.r).addScaledVector(up, Math.sin(t) * r.r)
      }) as [GFX.Vector3, GFX.Vector3]
      // THE GEAR CHANGE (2026-11-16, Cockpit.ts): his right hand leaves the wheel for the lever's knob as the box
      // shifts — down on it while it goes through the gate — and comes back
      const gr = car.shiftGrip
      if (gr && gr.k > 0.001) { const k = gr.k * gr.k * (3 - 2 * gr.k); hands[1].lerp(shiftHand.copy(gr.pos).setY(gr.pos.y + 0.02), k) }
      return hands
    })
    seatedIn = car.id
  }
  const placeDoorCam = (dt: number) => {
    const d = car.driverDoor
    if (!d && !planeCut) return false
    // (the Kestrel's door — up its step, down it: the door at a man's chest, framed from 5 m out and 3.5 m aft, under
    //  the wing's line)
    const host = planeCut ? plane.root : car.root
    const at = planeCut ? plane.doorOutside(new GFX.Vector3()) : new GFX.Vector3(d!.hinge.x, d!.hinge.y + 0.2, d!.hinge.z + d!.length * 0.6).applyQuaternion(car.root.quaternion).add(car.root.position)
    if (planeCut) at.y += 1.25
    const out = new GFX.Vector3(-1, 0, 0).applyQuaternion(host.quaternion), back = new GFX.Vector3(0, 0, 1).applyQuaternion(host.quaternion)
    if (planeCut) { out.y = 0; out.normalize(); back.y = 0; back.normalize() }
    const want = at.clone().addScaledVector(out, planeCut ? 5.6 : 3.6).addScaledVector(back, planeCut ? 3.6 : 2.2)
    want.y = Math.max(want.y + 0.6, map.height(want.x, want.z) + 1.4)
    doorCam = Math.min(1, doorCam + dt / 0.5)
    const k = doorCam * doorCam * (3 - 2 * doorCam)
    camera.position.lerpVectors(doorCamFrom, want, k)
    doorCamLook.copy(at); doorCamLook.y -= 0.2
    camera.lookAt(doorCamLook)
    camera.updateMatrixWorld()
    return true
  }
  /** (co-op) A PASSENGER in player `to`'s car at `spot` (Seats.ts — below): walking to its door, getting in, sat,
   *  getting out; where the seat is and how the car goes while sat. */
  let passenger: { to: number; spot: SeatSpot; phase: 'walk' | 'in' | 'seated' | 'out'; move: SeatMove | null; hostId?: string; wait?: number; epoch?: number } | null = null
  const passengerAt = new GFX.Vector3()
  /** (sat) the car's own place — the chase camera frames it as its driver's does */
  const passengerCar = new GFX.Vector3()
  const passengerSim = { heading: 0, speed: 0 }
  const TMPV = new GFX.Vector3()
  const seatedNow = () => passenger?.phase === 'seated'
  /** (a passenger) the drawn car we sit in — Character.sitIn's parent */
  let sittingIn: GFX.Object3D | null = null
  /** (getting in or out of the Kestrel by its door's clip: the door camera at its door, not the car's) */
  let planeCut = false
  /** INTO (1) OR OUT OF (2) THE DRIVER'S SEAT — the car's or the plane's — its clip playing now (2026-12-12, the user:
   *  "A gets out of his car and gets in: on his screen the animation shows, on B's it doesn't"): told to the others as
   *  Kind.Door, who play the same clip at our door (Remotes.ts doorStep). When it began: never told for more than 4 s. */
  let doorClip: 0 | 1 | 2 = 0, doorClipAt = 0
  const doorOn = (w: 1 | 2) => { doorClip = w; doorClipAt = performance.now() }
  /** WHAT THE PLAYER IS ON — the car, or the bike while riding: the cameras, the map and the GPS, the
   *  pickups, the camp, the saved spot follow it. */
  const ride = {
    // (thrown off the bike: the camera follows the rider's body, not the bike — GTA's)
    // (a PASSENGER in another's car: the car they sit in — Seats.ts)
    get pos(): GFX.Vector3 { if (seatedNow()) return passengerCar; if (flying) return plane.pos; const bl = riding ? two.sim?.bail : null; return onFoot ? hero.drawn : bl ? bailAt.set(bl.x, bl.y - 0.9, bl.z) : riding ? two.pos : car.pos },
    get sim() { if (seatedNow()) return passengerSim; if (flying) return plane.chaseSim; return onFoot ? hero.sim : riding ? two.sim : car.sim },
    get heading(): number { if (seatedNow()) return passengerSim.heading; if (flying) return plane.heading; return onFoot ? hero.heading : riding ? two.heading : car.sim?.heading ?? 0 },
    /** (the chase camera) the car's heading as drawn this frame — interpolated; on foot, the bike, a passenger: theirs */
    get yaw(): number | undefined { if (flying) return plane.drawnHeading; if (onFoot && !seatedNow()) return hero.drawnHeading; return seatedNow() || riding || !car.sim ? undefined : car.smoothHeading },
    get speedKmh(): number { if (seatedNow()) return passengerSim.speed * 3.6; if (flying) return plane.speedKmh; return onFoot ? hero.speed * 3.6 : riding ? two.speedKmh : car.speedKmh },
    /** (the speedometer — speed.ts: a car's shows SPEEDO × its speed; the plane, the bike, on foot as they are) */
    get speedShown(): number { const v = this.speedKmh; if (seatedNow()) return passenger && (passenger.to === PILOT_SID || (coop && coop.remotes.kindOf(passenger.to) === Kind.Plane)) ? v : v * SPEEDO; return flying || onFoot || riding ? v : v * SPEEDO },
    get gear(): string { return onFoot || flying ? '' : riding ? two.gear : car.gear },
    // (a passenger: the car they sit in — the camera's rays leave it out, as the driver's leave out his own)
    get body() { if (passenger && coop) return (coop.remotes.solidOf(passenger.to) ?? undefined) as typeof car.sim.body | undefined; if (flying) return (plane.body ?? undefined) as typeof car.sim.body | undefined; return onFoot ? (hero.rigid as typeof car.sim.body | undefined) : riding ? two.sim?.body : car.sim?.body },
    /** (the chase camera follows a plane's pitch a little) */
    get pitch(): number | undefined {
      if (flying) return plane.drawnPitch
      const h = seatedNow() ? passengerHost() : null
      if (h?.id !== 'kestrel') return undefined
      const f = TMPV.set(0, 0, -1).applyQuaternion(h.car.root.quaternion)
      return Math.asin(Math.max(-1, Math.min(1, f.y)))
    },
    grounded: (): boolean => (flying ? plane.grounded : onFoot ? hero.isGrounded() : riding ? two.grounded() : car.grounded()),
  }
  // (B in solo play: building is co-op's — a world on the server holds the land)
  addEventListener('keydown', (e: KeyboardEvent) => { if (DEV_TOOLS && e.code === 'KeyB' && e.shiftKey && !e.repeat && !coop && !pause && !document.querySelector('.oh-front')) toast('Building needs a co-op world — CO-OP on the title screen', 3500) })
  // CO-OP: the session (null: playing alone), and what we are this frame for it — Coop.ts
  let coop: Coop | null = null
  // THE GAME'S REPORT (net/report.ts → the server's /monitor): started at the title (or at play, without one)
  // (the level as drawn — and ' auto' when Quality AUTO chose it: a phone's by its GPU's class, quality.ts — so the
  //  monitor tells a level the game picked from one the player did)
  const reports = () => startReports({ tier: tier.name + (q.get('tier') ? '' : ' auto'), api: renderer.backend, gpu: gpuName() || 'unknown', context: () => ({ mode: behindTitle ? 'title' : coop ? 'coop' : 'solo', players: coop ? 1 + coop.remotes.count : undefined, car: car.id }),
    // (a FREEZE's where — report.ts: the place, the speed, on foot / in the car, a wetland's water or a river under it, a cut)
    where: () => { const p = onFoot ? hero.pos : car.pos, m = world.map; return `(${Math.round(p.x)}, ${Math.round(p.z)}) ${onFoot ? 'on foot' : Math.round(Math.abs(car.speedKmh ?? 0)) + ' km/h'}${m && m.wetLevel(p.x, p.z, -0.5) !== null ? ' · wetland' : ''}${m && m.waterLevel(p.x, p.z) !== null ? ' · water' : ''}${cut ? ' · cut' : ''}` } })
  // THE DAILY CRATE on the lake's island (dailyCrate.ts — docs/CRATE.md): ◆ 200 a day — solo, once a day for this player;
  // co-op, once a day for the room (the server's word), never twice a day for anyone
  const dailyCrate = new DailyCrate({
    saving, isle: () => world.isle, session: () => coop?.session ?? null, pos: () => ride.pos,
    idle: () => behindTitle || !!pause,
    pay: (n) => { journal.coins += n; keepJournal(); readouts.coins(journal.coins, n) },
    toast: (m, ms) => toast(m, ms), chime: () => audio.chime(),
  })
  /** THE ROOM'S EVENTS (Events.ts — docs/EVENTS.md): shown and joined; made with the session. */
  let coopEvents: CoopEvents | null = null
  /** THE SOLO TIME RACE (SoloRace.ts — 2026-12-06): offered now and then in solo play; made once the tour is (below) */
  let soloRace: SoloRace | null = null
  let slowCard: SlowCard | null = null
  let daily: Daily | null = null
  const dailyFirst = (then: () => void) => { if (daily && !coop && !coopWorld && (q.get('daily') === '1' || (saving && !navigator.webdriver))) daily.first(then); else then() }
  /** (its waypoint — the GPS's while one runs: set, given back) */
  let soloWp: object | null = null
  const eventPays: number[] = []
  /** WHAT HOLDS OUR CAR ON ITS BRAKES — an event's count, a seeker's wait, the repair kit, a shop's bay: each its own
   *  hold, the car held while any is (one flag shared, the first to let go let go for all — a kit used in a count) */
  const carHolds = new Set<string>()
  const holdCar = (why: string, on: boolean) => { if (on) carHolds.add(why); else carHolds.delete(why); car.held = carHolds.size > 0 }
  /** SETTINGS › CO-OP › EVENTS (kept here: asked every frame) */
  let eventsOn = settingsAtLoad.events !== false
  /** (co-op) hooks our car's damage to the wire — again whenever the car is changed (a new car, a new CarDamage). */
  let coopTellDamage: (() => void) | null = null
  /** (co-op) s left till our car is set down clear of the others' (everyone starts on one track: the last to come stood
   *  in the others' cars) — once their poses are in. */
  let coopSpread = 0
  /** CO-OP: A NEWCOMER SET DOWN BY THE HOST (2026-12-09 — the user: "in multiplayer he will spawn near the host, in
   *  public or in private"; it was the start's four bays by the lake): our car near the host's — or by them on foot —
   *  ON A FREE PLACE OF OUR OWN (2026-12-15 — the user: "wherever they spawn in co-op make sure all spawn at a free
   *  space, not inside a tree or rock … with proper distance with other players — wherever in the whole map; do a
   *  proper algorithm for that": `freeSpot.ts` — the map's standing places, each player's own by the server's `bay`,
   *  so four arriving at once are never given one; dry, gentle, clear of trees, rocks, walls and everyone seen).
   *  Before it (2026-12-11): a short list of places round the host, each newcomer from its own first — on the road
   *  under Fork Lookout, a hillside, three arriving at once all went on to the one that would do, and the cars were
   *  thrown 10–80 m (`coophost.mjs` 1b).
   *  byHost: true once there's nothing more to do (we host, or we're set down — or nowhere was free: left where we
   *  are); false while the host's place isn't known yet. */
  /** THE MAP'S STANDING PLACES (freeSpot.ts) — made when first asked: along every road, a lattice over the rest. */
  let standing: StandingPlaces | null = null
  const standingPlaces = () => (standing ??= new StandingPlaces([...map.meta.trails.lines, ...(map.meta.outland?.trails?.lines ?? [])]))
  /** A FREE PLACE FOR OUR CAR at or near (x, z), facing about `heading` — one of OUR OWN places (`set`: our bay), clear
   *  of everyone seen (`min`: no nearer the middle than that — the host's car there may not be seen yet). Null: none. */
  const freeSpotFor = (x: number, z: number, heading: number, min: number, set = coop?.session.bay ?? 0, others?: Foot[], reach?: number): Spot | null => {
    const half = car.half
    const seen: Foot[] = others ?? [...(coop && !coop.session.closed ? coop.remotes.occupied() : [])]
    if (!others) {
      const cc = companion?.car
      if (cc?.root.visible && cc.model) seen.push({ x: cc.root.position.x, z: cc.root.position.z, r: Math.hypot(cc.half.x, cc.half.z) })
      if (plane.root.visible) seen.push({ x: plane.root.position.x, z: plane.root.position.z, r: 7 })
    }
    return freeSpot({
      places: standingPlaces(), play: map.play,
      height: (px, pz) => map.height(px, pz),
      wet: (px, pz) => map.waterAt(px, pz) !== null || map.drowned(px, pz),
      tree: (px, pz, r) => world.trees.nearestIndex(px, pz, r, 0) >= 0,
      // (what's near made solid first — the rocks, the trunks, the props within the physics' urgent reach; then the
      //  COLUMN over its box and SPOT_ROOM round it asked of them, of the walls, the places' own solids and the decks,
      //  of the others' cars as they stand: nothing in it from 0.3 m over the land up — Physics.columnFree)
      solid: (px, pz, h, hx, hz) => { physics.follow(px, pz); return !physics.columnFree(px, pz, h, hx + SPOT_ROOM, hz + SPOT_ROOM) },
      // (a garage — its shed, its apron's circle, its pump, the wrecker parked by it — and a filling station's circle)
      keepOff: (px, pz) => shops.list.some((sh) => (sh.l.x - px) ** 2 + (sh.l.z - pz) ** 2 < 24 * 24) || pumps.list.some((pm) => (pm.x - px) ** 2 + (pm.z - pz) ** 2 < 8 * 8),
    }, { x, z, heading, hx: half.x, hz: half.z, set, others: seen, min, reach })
  }
  /** how far a place's car stands clear of every rock, wall, trunk and prop (m) */
  const SPOT_ROOM = 0.6
  /** EVERY TELEPORT BY THE ONE SEARCH (2026-12-16 — the user: "when each accepts [an event] they must teleport to that
   *  place, with our algorithm to not collide / overlap; all teleports should work like that"): where our car goes near
   *  (x, z) — the event's ring, a tower, beside us on foot — one of OUR OWN standing places (freeSpot.ts: by the room's
   *  `bay`, so two players sent to one place at once are never given one spot), dry, gentle, clear of trees, rocks,
   *  walls and everyone seen; within `reach` first, then out to 90 and 250 m. `exact`: a place already ours alone (a
   *  drop race's grid slot) taken as it is if it's free — box to box 1 m from everyone, nothing solid in it. */
  const teleportSpot = (x: number, z: number, heading: number, o: { reach?: number; min?: number; others?: Foot[]; exact?: boolean } = {}): Spot | null => {
    if (o.exact) {
      const half = car.half, me: Foot = { x, z, r: Math.hypot(half.x, half.z), h: heading, hx: half.x, hz: half.z }
      const seen = o.others ?? (coop && !coop.session.closed ? coop.remotes.occupied() : [])
      physics.follow(x, z)
      if (map.waterAt(x, z) === null && seen.every((f) => footGap(me, f) >= 1) && physics.columnFree(x, z, heading, half.x + SPOT_ROOM, half.z + SPOT_ROOM)) return { x, z, heading, d: 0, steep: false, road: false }
    }
    return (o.reach !== undefined ? freeSpotFor(x, z, heading, o.min ?? 0, undefined, o.others, o.reach) : null) ?? freeSpotFor(x, z, heading, o.min ?? 0, undefined, o.others)
  }
  /** (co-op) our car put on the free place found, the camera with it; the spread's look a moment later */
  const setDown = (s: Spot) => {
    car.placeAt(s.x, s.z, s.heading)
    lastPos.copy(car.pos)
    chase.snap()
    // (and once more when the others' poses are in — one already standing there whom we hadn't seen yet: a second
    //  apart by bay, so two never move at once)
    coopSpread = 1.5 + Math.max(0, coop?.session.bay ?? 0)
  }
  /** (byHost) where we were last set down — "driven off since" is measured from there —, and whether we've been stood
   *  aside from where a game starts while the host's place isn't known */
  let hostFrom: { x: number; z: number } | null = null, hostAside = false, hostSetAt = 0
  const byHost = (): boolean => {
    if (!coop) return true
    const S = coop.session
    if (!S.host) return false
    if (S.host === S.me.sid) return true
    if (!car.sim || onFoot || riding || flying || cut || passenger) return true
    // (3 s on and they're still in a garage or in the air: by the garage, on the land under them — never left at the start)
    const h = coop.remotes.whereIs(S.host) ?? (hostAside && performance.now() - hostSetAt > 3000 ? coop.remotes.whereIs(S.host, true) : null)
    if (!h) {
      // THE HOST'S PLACE NOT KNOWN YET (their first pose not in; or they fly, or are in a garage): everyone who comes
      // starts on one spot — where a game starts — and the host may be standing on it: at once onto a place of our own
      // by it, so no two cars are ever drawn in one another while we wait (then by the host, when they're found).
      if (!hostAside) {
        hostAside = true
        const s = freeSpotFor(car.pos.x, car.pos.z, car.sim.heading, 8)
        // (from the place itself — car.pos is still the old one till the next frame, and "5 m from there" read as driven off)
        if (s) { setDown(s); hostFrom = { x: s.x, z: s.z }; hostSetAt = performance.now() }
      }
      return false
    }
    const s = freeSpotFor(h.x, h.z, h.heading, 8)
    if (s) setDown(s)
    return true
  }
  /** OUT OF ANOTHER'S WAY (a moment after we were set down, and after joining: the others' poses are in now) — our box
   *  within a metre of someone's: onto the nearest free place of our own. */
  const spreadOut = () => {
    if (!coop || !car.sim || onFoot || riding || flying || cut || car.speedKmh > 3) return
    const half = car.half, me: Foot = { x: car.pos.x, z: car.pos.z, r: Math.hypot(half.x, half.z), h: car.sim.heading, hx: half.x, hz: half.z }
    if (coop.remotes.occupied().every((o) => footGap(me, o) >= 1)) return
    const s = freeSpotFor(me.x, me.z, me.h!, 0)
    if (s) { car.placeAt(s.x, s.z, s.heading); lastPos.copy(car.pos); chase.snap() }
  }
  /** THE COMPANION (Companion.ts — SETTINGS › PLAY, off by default; `?companion=friend|enemy`): an NPC, solo play
   *  only — a FRIEND who walks with you, rides with you or follows in his own car, or an ENEMY who fights you on foot
   *  and rams your car. Made below, once getting in and out is. */
  let companion: Companion | null = null
  /** THE WEAPONS lying in the ruins (Weapons.ts — made below, with what's in your hands). */
  let pickups: Pickups | null = null
  /** Gathering on foot (Gather.ts) — a co-op world's. */
  let gather: Gather | null = null
  let ground: GroundEdits | null = null
  const coopQ = new GFX.Quaternion(), coopUp = new GFX.Vector3(0, 1, 0), coopQ2 = new GFX.Quaternion(), coopX = new GFX.Vector3(1, 0, 0), coopZ = new GFX.Vector3(0, 0, 1)
  const coopLocal: Local = { kind: Kind.Jeep, p: new GFX.Vector3(), q: new GFX.Quaternion(), parked: null, trailer: null }
  /** Our trailer (Trailer.ts) — a co-op world's: hauling what's gathered. */
  let trailer: Trailer | null = null
  /** THE TRAILER SET DOWN BEHIND THE CAR ONCE THE CAR STANDS (`trailerDue`, how long it has stood: `trailerStill`). The
   *  car is placed in the air and drops (Vehicle.placeAt), and the tow ball is found from the ground under it
   *  (Trailer.ensureBall): set down while the car still fell — the second player's, placed along the track as its
   *  trailer loaded — the ball was 0.6 m low in the car, the coupler forced into the ground as it landed: the pair
   *  thrown up a metre and the car rolled over, 2 joins in 5 (scripts/harness/spawnprobe.mjs, 2026-11-24 — "the
   *  joiner's car rocks", MULTIPLAYER.md §7). Again whenever the car is put somewhere else hitched (it was dragged
   *  there by the joint). */
  let trailerDue: Trailer | null = null, trailerStill = 0
  /** THE HELPER BOT (Bot.ts — SETTINGS › CO-OP, ?bot=1): a second player from this tab, in a co-op world in the valley.
   *  (?botspeed=N: everything N times faster — the harness; ?botlog=1: what he does, in the console) */
  let bot: Bot | null = null
  const startBot = () => {
    if (bot || !coop || coop.session.closed) return
    const log = q.get('botlog') === '1' ? (m: string) => console.info(m) : undefined
    bot = new Bot({ owner: coop.session, world: () => ({ map: world.map, trees: world.trees, rocks: world.rocks }), near: () => ride.pos, speed: num('botspeed', 1), first: num('botfirst', -1), log })
  }
  const stopBot = () => { void bot?.stop(); bot = null }
  let towCam = false
  const coopParked = { kind: Kind.Jeep as Kind, p: new GFX.Vector3(), q: new GFX.Quaternion() }
  // (WHILE WE HAVE A WRECKER — 2026-12-13, the user: "I took the wrecker, my car was somewhere else … for my friend his car
  //  disappeared from my PC"): our own car left standing is told in the parked slot, the wrecker as we stand out of it in
  //  the trailer's (kind Jeep), and the ride "wrecker_<our car>" says which car that is (Session.rideOf)
  let wreckerRef: Wrecker | null = null
  const coopWreck = { kind: Kind.Jeep as Kind, p: new GFX.Vector3(), q: new GFX.Quaternion(), hitched: false }
  const coopPlane = { get p() { return plane.pos }, get q() { return plane.root.quaternion } }
  const localNow = (): Local => {
    const L = coopLocal
    const out = onFoot || riding || flying
    L.chute = 0
    // (which car is ours: the others draw that one — sent when it changes, and to each who joins: Session.ride)
    const left = car.id === WRECKER ? wreckerRef?.own ?? null : null
    if (left) coop?.session.ride(`wrecker_${left.id}`, left.paint ?? '')
    else if (car.id) { const rc = rideCar(); coop?.session.ride(rc.id, rc.paint) }
    // (on foot with the gun up: the others raise it on our walker, at our aim's pitch — the rotation's)
    L.aim = onFoot && !cut && arsenal.aiming && arsenal.aimK > 0.5
    // (a passenger — getting in, sat, getting out: SEATED, at the seat, turned as the car is; which car, the `seat` event)
    if (passenger && passenger.phase !== 'walk') { L.kind = Kind.Seat; L.aim = false; L.p.copy(seatedNow() ? passengerAt : hero.pos); const h = passengerHost(); L.q.copy(h ? h.car.root.quaternion : coopQ.setFromAxisAngle(coopUp, hero.heading)) }
    // (on a tower's ladder: CLIMBING — the others play the ladder on us)
    else if (onFoot && climb?.onRungs) { L.kind = Kind.Climb; L.aim = false; L.p.copy(hero.pos); L.q.copy(coopQ.setFromAxisAngle(coopUp, hero.heading)) }
    // (UNDER A PARACHUTE — falling or open: the others draw the fall and the canopy — Coop.ts's flags)
    else if (onFoot && chute) { L.kind = Kind.Foot; L.aim = false; L.chute = chute.phase === 'fall' ? 1 : 2; L.p.copy(hero.pos); L.q.copy(coopQ.setFromAxisAngle(coopUp, hero.heading)) }
    // (getting into or out of the driver's seat: the others play the clip at our door)
    else if (onFoot && doorClip && performance.now() - doorClipAt < 4000) { L.kind = Kind.Door; L.door = doorClip; L.aim = false; L.p.copy(hero.pos); L.q.copy(coopQ.setFromAxisAngle(coopUp, hero.heading)) }
    else if (onFoot) {
      L.kind = Kind.Foot; L.p.copy(hero.pos); L.q.copy(coopQ.setFromAxisAngle(coopUp, hero.heading))
      if (L.aim) L.q.multiply(coopQ2.setFromAxisAngle(coopX, arsenal.aimPitch))
      // (SAT ON A BENCH — Benches.ts: said as a roll about the way he faces, which the heading and the aim never have —
      //  their screens seat him: Remotes. Nothing new on the wire.)
      else if (benches?.seated) L.q.multiply(coopQ2.setFromAxisAngle(coopZ, SIT_ROLL))
    }
    else if (riding) { L.kind = Kind.Moto; L.p.copy(two.root.position); L.q.copy(two.root.quaternion) }
    // (flying: the plane — its CG, turned as it flies; the others draw the Kestrel there — Remotes.ts)
    else if (flying) { L.kind = Kind.Plane; L.p.copy(plane.pos); L.q.copy(plane.root.quaternion) }
    else { L.kind = carKind(car.id); L.p.copy(car.root.position); L.q.copy(car.root.quaternion) }
    // (our plane where it stands while we aren't in it, once flown or moved off its bay — the others draw it there)
    L.plane = !flying && !handing && plane.ready && plane.awayFromBay ? coopPlane : null
    if (left && !left.trail && left.rc.model) { coopParked.kind = carKind(left.id); coopParked.p.copy(left.rc.root.position); coopParked.q.copy(left.rc.root.quaternion); L.parked = coopParked }
    else if (left) L.parked = null
    else if (out && car.sim && (!car.stowed || car.ghost) && !borrow?.own) { coopParked.kind = carKind(car.id); coopParked.p.copy(car.root.position); coopParked.q.copy(car.root.quaternion); L.parked = coopParked }
    else L.parked = null
    // (DRIVING ANOTHER'S CAR: our own where we left it, in the parked slot; theirs, stood while we walk to its door, in
    //  the trailer's — kind Jeep, as a wrecker's: the ride says which car is ours, the `drive` whose this one is)
    if (borrow?.own) {
      const o = borrow.own
      if (o.rc) { coopParked.kind = carKind(o.id); coopParked.p.copy(o.rc.root.position); coopParked.q.copy(o.rc.root.quaternion); L.parked = coopParked } else L.parked = null
    }
    L.trailer = trailer?.pose() ?? null
    // (out of our wrecker: it, where it stands — a trailer of ours out somewhere goes first)
    if (left && out && car.sim && !L.trailer) { coopWreck.p.copy(car.root.position); coopWreck.q.copy(car.root.quaternion); L.trailer = coopWreck }
    //  (… and while we get out of it, and till its owner's copy is drawn where we left it — a passenger in it sits on)
    if (borrow?.own && (borrow.phase === 'walk' || borrow.phase === 'in' || borrow.phase === 'back') && out && car.sim && !L.trailer) { coopWreck.p.copy(car.root.position); coopWreck.q.copy(car.root.quaternion); L.trailer = coopWreck }
    L.placed = car.placed
    return L
  }
  // the tyres' dust and the exhaust smoke
  const dust = new Dust(map, atmos, tier)
  scene.add(dust.mesh)
  // CAR DAMAGE (Damage.ts — docs/DAMAGE.md; SETTINGS › PLAY, `?damage=0`): what a crash throws off, the engine's smoke,
  // the fire — the cars' own state is theirs (Vehicle.damage, the companion's car's)
  const damageFx = DAMAGE_ON ? new DamageFx(scene, map, atmos, shadow, env.farGrid, dust) : null
  // (no TYRE MARKS — 2026-12-21, the user: "when we drive we create a tire mark, remove that from the game, we can save
  //  cost by that": TyreTracks.ts removed whole)
  // (the start's trial SNOW PATCH — SnowPatch.ts, 2026-12-20 — removed 2026-12-21 at the user's word once the snowland had
  //  its own fall: "remove the snow in the starting location which we added for testing"; its grooves are in git, c3fdb54)
  // THE WINCH AND ITS TOW ROPE (Winch.ts — 2026-12-10: from the seat — E, the pointer a circle, a click on a tree, a
  // stump or another player's car; before it, 2026-11-25, carried by hand)
  let coopWinch: { carOf: (sid: number) => TowCar | null } | null = null
  let crates: Crates | null = null
  const winch = new Winch({
    car, camera, canvas: renderer.domElement, map: () => world.map,
    // (a crate in reach: E opens it — Crates.ts — the winch's pointer waits)
    inCar: () => driving && !onFoot && !riding && !flying && !cut && !pause && !garage && !film && !mapView.isOpen && !!car.sim && !crates?.near && !tutorial?.noWinch,
    session: () => (coop && !coop.session.closed ? coop.session : null),
    // (the companion's car too — solo: Companion.towCar; COMP_SID)
    carOf: (sid) => (sid === COMP_SID ? companion?.towCar ?? null : coopWinch?.carOf(sid) ?? null),
    comp: () => { const c = companion, t = c?.towCar; return c && t ? { car: t, towed: (l, f, len, k, dt, o) => c.towed(l, f, len, k, dt, o) } : null },
    trees: () => world.trees,
    stumps: (x, z, r, out) => world.clutter?.stumpsNear(x, z, r, out) ?? ((out.length = 0), out),
    toast: (m, ms) => toast(m, ms),
    // THE SEALED VAULTS' KEYSTONES (Wardens.ts): what else the hook goes on — pulled out, the vault's door falls
    extra: () => (world.wardens?.keystones() ?? []).filter((k) => (k.x - car.root.position.x) ** 2 + (k.z - car.root.position.z) ** 2 < 60 * 60).map((k) => ({
    x: k.x, y: k.y, z: k.z, what: 'the keystone',
    onPulled: () => {
      const w = world.wardens
      if (!w?.openVault(k.site)) return
      physics.propsDirty()
      const pay = REWARD.place * 4, [n, all] = w.vaultCount
      journal.coins += pay
      keepJournal()
      readouts.coins(journal.coins, pay)
      toast(`The keystone comes free — ${k.name} stands open   +${pay} ◆   ${n} / ${all}`, 6000)
      audio.chime()
    },
  })),
  })
  // THE CRATES BY THE ROADS (Crates.ts — 2026-12-10): today's small finds, ◆ 20–60 each — within 4 m a button over the
  // crate: E, a click, or a tap. ?crates=0: none.
  if (q.get('crates') !== '0') crates = new Crates({
    scene, camera, map, atmos, shadow, tier, farGrid: env.farGrid, horizon: () => world.horizon, saving,
    pos: () => ride.pos,
    idle: () => behindTitle || !driving || !!pause || !!film || !!cut || !!garage || !!camHold || flying || !!passenger || mapView.isOpen || winch.attached || winch.aiming,
    tree: (x, z, r) => !!world.trees.nearest(x, z, r),
    rock: (x, z, r) => !!world.rocks.biggestNear(x, z, r),
    boxFree: (x, z, rot, hx, hz, hy) => physics.boxFree(x, z, rot, hx, hz, hy),
    solid: (x, y, z, rot, hx, hy, hz) => physics.solidBox(x, y, z, rot, hx, hy, hz),
    pay: (n) => { journal.coins += n; keepJournal(); readouts.coins(journal.coins, n) },
    toast: (m, ms) => toast(m, ms), chime: () => audio.chime(),
    puff: (x, y, z) => dust.puff(x, y, z, 1.1, 14, [0.42, 0.33, 0.2]),
    touch: () => document.body.classList.contains('touch'),
  })
  // SIT AND REST ON A BENCH (Benches.ts — 2026-12-14): every bench and log seat the places built; on foot within
  // reach a button — E, a click, a tap; sat, the controls held (its cut) till he stands. ?benches=0: none.
  const benches = q.get('benches') !== '0' ? new Benches({
    camera, hero, seats: () => world.landmarks.seats, map: { height: (x, z) => world.map.height(x, z) },
    ground: (x, z, from) => physics.surface(x, z, world.map.height(x, z), from),
    room: (x, z, y) => physics.standFree(x, z, y),
    keys: () => driving && !pause && !behindTitle && !film && !garage && !mapView.isOpen && !questLog.isOpen && !howTo.isOpen && !note.isOpen,
    free: () => onFoot && !behindTitle && hero.state === 'move' && !cut && !pause && !film && !garage && !camHold && !passenger && !climb && !chute && !mapView.isOpen,
    hold: (f) => { cut = f },
    holds: (f) => cut === f,
    others: () => coop?.remotes.occupied().filter((o) => o.r < 1) ?? [],
    rival: (x, z) => { const me = coop?.session.me.sid; return me !== undefined && !!coop && coop.remotes.sitters().some((o) => o.sid < me && (o.x - x) ** 2 + (o.z - z) ** 2 < 0.3 * 0.3) },
    touch: () => document.body.classList.contains('touch'),
  }) : null
  // THE PLACES' CIRCLES (PlaceMarks.ts — 2026-12-10, the user: "do that in all the places we discover, so to discover
  // you need to go into that circle"): a place still to be found has the garage's yellow circle; in it, it's found.
  // ?placemarks=0: found by coming near, as before
  const placeMarks = q.get('placemarks') !== '0' ? new PlaceMarks({
    scene, map: () => world.map, landmarks: () => world.landmarks, horizon: () => world.horizon,
    pos: () => ride.pos,
    idle: () => behindTitle || !driving || !!pause || !!film || !!cut || !!garage || !!camHold || mapView.isOpen,
    climbed: (l) => !!world.landmarks.noFind?.(l),
    near: (x, z, r, trees, rocks) => physics.near(x, z, r, trees, rocks),
    boxFree: (x, z, rot, hx, hz, hy) => physics.boxFree(x, z, rot, hx, hz, hy),
  }) : null
  winch.setLook(weaponMaterial(atmos, shadow, env.farGrid))
  scene.add(winch.group)
  // THE WRECKER (Wrecker.ts — docs/WRECKER.md, 2026-12-12): one parked by every garage, anyone's — F by its door to
  // drive it (your car left where it stands), I its wheel lift; your car brought in on it is delivered to the garage.
  // ?wrecker=0: none.
  const wrecker = new Wrecker({
    car, scene, map: () => world.map, physics, atmos, shadow, farGrid: env.farGrid,
    compile: (o) => renderer.compileAsync(o, camera, scene),
    shops: () => (q.get('wrecker') === '0' || map.meta.id !== 'valley' ? null : shops),
    onFoot: () => (onFoot && hero.state === 'move' && !cut && !passenger && !climb ? { x: hero.pos.x, z: hero.pos.z } : null),
    free: () => driving && !onFoot && !riding && !flying && !cut && !pause && !garage && !film && !camHold && !mapView.isOpen && !!car.sim,
    session: () => (coop && !coop.session.closed ? coop.session : null),
    carOf: (sid) => coop?.remotes.carOf(sid) ?? null,
    paintOf: (id) => loadSettings().paints[id] ?? null,
    hitched: () => !!trailer?.hitched,
    inGarage: () => !!garage,
    toast: (m, ms) => toast(m, ms),
    sound: (secs) => audio.hydraulic(secs),
  })
  scene.add(wrecker.group)
  wreckerRef = wrecker
  // CALL HANK (Hank.ts — docs/PLAN_hank.md, 2026-12-12 — the user: "if no garage is near … we call Hank: he comes with
  // that car and repairs our car; petrol the same; it costs the same"): the wheel calls him (no garage within
  // HANK_FAR), he drives a wrecker out by the roads, and at your bonnet his card offers a garage's and a pump's things
  // at their prices (hankCard, below). Nothing exists while he isn't called.
  const hankV = new GFX.Vector3()
  const yawOf = (o: GFX.Object3D) => { hankV.set(0, 0, -1).applyQuaternion(o.quaternion); return Math.atan2(-hankV.x, -hankV.z) }
  /** (Hank.ts) the cars he must not drive through: the companion's, the room's */
  const hankOthers: { x: number; z: number; r: number }[] = []
  const hank = new Hank({
    map: () => world.map, physics, atmos, shadow, farGrid: env.farGrid, charUrl,
    graph: () => RoadGraph.of(world.map.meta),
    target: () => (car.model && car.id !== WRECKER && !wrecker.driving ? { x: car.pos.x, z: car.pos.z, heading: yawOf(car.root), hz: car.bodyBox.hz } : null),
    eye: () => camera.position,
    seen: (x, y, z) => {
      if (camera.position.distanceTo(hankV.set(x, y, z)) > 520) return false
      hankV.project(camera)
      return hankV.z < 1 && Math.abs(hankV.x) < 1.2 && Math.abs(hankV.y) < 1.2
    },
    others: () => {
      hankOthers.length = 0
      if (companion?.carShown) { const p = companion.car.root.position; hankOthers.push({ x: p.x, z: p.z, r: 2.6 }) }
      if (coop) for (const o of coop.remotes.cars()) hankOthers.push({ x: o.pos.x, z: o.pos.z, r: 2.6 })
      return hankOthers
    },
  })
  scene.add(hank.group)
  /** (co-op) the others' Hanks, by whose they are */
  const hankGhosts = new Map<number, HankGhost>()
  // THE MAP, THE RADAR and THE GPS (Nav.ts: the waypoint and the fastest way there — it lasts across worlds; the
  // chart, the map and the radar are each world's)
  const guide = new Guide()
  /** The last waypoint the GPS arrived at (and let go of itself) — not one the player cleared. */
  let arrivedWp: object | null = null
  // (what an off-road leg must go round: this world's trunks and big boulders)
  // (the big boulders; and the PLACES — the cabins, the ruins, the towers, the camps: an off-road leg goes round a
  //  building, not through it — 2026-11-11, the autopilot drove the route into the Old Hut's wall)
  const obstacleRest = (w: World, o: Obstacles) => {
    w.rocks.each((k) => { if (k.s > 1.3) o.add(k.x, k.z, 0.55 * k.s) })
    for (const l of w.places) if (l.r > 0) o.add(l.x, l.z, Math.min(14, l.r * 0.8 + 1))
  }
  // (all of it at once — a world set; the game's own start gathers it a slice a frame instead: Nav.adopt, below)
  const obstacles = (w: World) => () => {
    const o = new Obstacles(), d = w.trees.data
    for (let i = 0; i < w.trees.count; i++) o.add(d[i * TREE_STRIDE], d[i * TREE_STRIDE + 2], 0.6)
    obstacleRest(w, o)
    return o
  }
  guide.setWorld(world.id, world.map, obstacles(world))
  // (the objective's own waypoint arrives quietly — its line says what's next; an "Arrived" toast there buried "your
  //  notes are done")
  guide.onArrive = (w) => { arrivedWp = w; if (w === myMark) tellMark(null); if (w === objWp || w === soloWp || w === eventWp) return; toast(`Arrived · ${w.name}`, 3200); audio.chime() }
  // THE AUTOPILOT (Autopilot.ts — 2026-11-11, the user: "an option to turn on autopilot and off, so it will safely go
  // there"): it drives the 4×4 along the GPS's route; O, the action wheel, the button over the speed. The player's
  // hands on the controls take it back
  const autopilot = new Autopilot(guide, physics.pw, (x, z) => world.map.height(x, z))
  autopilot.onMessage = (m) => toast(m, 2600)
  car.pilot = (dt, sim, manual, up) => autopilot.drive(dt, sim, manual, up)
  // (its reset — the R key's: back on its wheels where it is, on what's under it — facing along the route)
  // (set down as R does it — tilted to the ground, at its standing height, faced up or down a steep hillside: Vehicle.reset)
  autopilot.resetCar = (heading) => car.reset(heading)
  const toggleAutopilot = () => {
    if (!autopilot.on && (!driving || riding || onFoot)) { toast('Autopilot drives the 4×4 — get in first'); return }
    autopilot.toggle()
  }
  window.addEventListener('keydown', (e) => { if (DEV_TOOLS && e.code === 'KeyO' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !pause) toggleAutopilot() })
  const chartSize = isMobileDevice() ? 768 : 1024
  /** (the game has begun: the title closed, the first frames steady) */
  let playStarted = false
  /** (the outland's woods and bushes placed — World.outlandJob, after the start) */
  let outlandPlaced = false
  const outlandDir = new GFX.Vector3()
  /** Who and what the map and the minimap mark: the others (co-op) or the companion, the weapons' places — one list,
   *  filled again each time it's asked for (every frame, by the minimap: no new arrays). */
  const CAR_MARK = '#f0a020'
  const othersOut: { x: number; z: number; heading: number; colour: string; name: string; site?: boolean }[] = []
  const others = () => {
    othersOut.length = 0
    const who = coop?.remotes.list ?? companion?.list, marks = pickups?.marks()
    if (who) for (const o of who) othersOut.push(o)
    // (co-op: the room's event — its start ring, then its own place: a diamond on the map and the minimap)
    coopEvents?.marks(othersOut)
    soloRace?.marks(othersOut)
    if (marks) for (const o of marks) if (regions.open(o.x, o.z)) othersOut.push(o)
    // (YOUR CAR where you left it — 2026-12-13, the user: "once I took the wrecker I don't know where my car is, it's not on the
    //  map": while you drive a wrecker, or walk away from it)
    { const left = car.id === WRECKER ? wreckerRef?.own ?? null : null
      if (left && !left.trail) { const p = left.rc.root.position; othersOut.push({ x: p.x, z: p.z, heading: yawOf(left.rc.root), colour: CAR_MARK, name: 'Your car' }) }
      else if (borrow?.own?.rc) { const p = borrow.own.rc.root.position; othersOut.push({ x: p.x, z: p.z, heading: yawOf(borrow.own.rc.root), colour: CAR_MARK, name: 'Your car' }) }
      else if (lent) { const l = lent.last; if (l) { const q = coopQ.set(l.q[0], l.q[1], l.q[2], l.q[3]), f = new GFX.Vector3(0, 0, -1).applyQuaternion(q); othersOut.push({ x: l.p[0], z: l.p[2], heading: Math.atan2(-f.x, -f.z), colour: CAR_MARK, name: `Your car · ${nameOf(lent.to)}` }) } }
      else if (onFoot && car.sim && car.model && !passenger) othersOut.push({ x: car.pos.x, z: car.pos.z, heading: car.sim.heading, colour: CAR_MARK, name: car.id === WRECKER ? 'Wrecker' : 'Your car' }) }
    return othersOut
  }
  /** YOUR PLANE where it stands, for the map and the minimap (not while you fly it: you're the arrow then) */
  const planeAt = { x: 0, z: 0, heading: 0 }
  const planeMark = () => {
    if (!plane.ready || flying) return null
    const p = plane.pos
    planeAt.x = p.x; planeAt.z = p.z; planeAt.heading = plane.sim.heading
    return planeAt
  }
  // THE MARKS SHARED IN CO-OP (2026-12-16 — the user: "all co-op users can mark it and can see the marked place and
  // direction, not removed for other users"): each player's own mark set on the map told to the room (`mark` on the
  // wire), drawn by everyone in that player's colour beside their own (the map, the minimap, the compass) — never
  // replacing anyone's; gone when its player clears it, reaches it or leaves
  const markBy = new Map<number, { x: number; z: number }>()
  let myMark: object | null = null
  const marksOut: { sid: number; x: number; z: number; colour: string; name: string }[] = []
  const sharedMarks = () => {
    marksOut.length = 0
    if (!coop || !markBy.size) return marksOut
    for (const p of coop.remotes.players()) { const m = markBy.get(p.sid); if (m) marksOut.push({ sid: p.sid, x: m.x, z: m.z, colour: p.colour, name: p.name }) }
    return marksOut
  }
  const tellMark = (w: { world: string; x: number; z: number } | null) => {
    myMark = w
    coop?.session.mark(w && w.world === world.id ? { x: w.x, z: w.z } : null)
  }
  const charts = (w: World) => {
    const chart = new Chart(w.map, chartSize)
    chart.farGo = playStarted
    const o = { regions, world: w.id, lm: w.landmarks, meta: w.map.meta, chart, guide, camera, carPos: () => ride.pos, carHeading: () => ride.heading, myCamp: () => myCamp, perfMarks: () => (perf.on ? perf.marks : []), others, claims: () => coop?.claims.list ?? [],
      marks: sharedMarks, onMark: tellMark,
      plane: planeMark,
      teleport: (l: Landmark) => teleportTower(l),
      flight: () => (flying ? { track: plane.track, path: guide.waypoint && guide.waypoint.world === world.id ? plane.wayTo(guide.waypoint.x, guide.waypoint.z) : null } : null) }
    const mapView = new MapView(o)
    return { chart, mapView, radar: q.get('radar') === '0' ? null : new Radar({ ...o, openMap: () => mapView.toggle(), onMinimize: () => setRadar(false), onRestore: () => setRadar(true) }) }
  }
  let { chart, mapView, radar } = charts(world)
  // THE MAP BUTTON (2026-11-03, the user: "move the map on top side with an icon — if I click, the map shows; else no
  // need to show the minimap"): the minimap stays hidden until the round map button (top left) or N shows it, beside
  // the buttons; tapping the minimap opens the full map (Tab too). ?radar=1 starts with it shown (the nav harnesses
  // read its plate), ?radar=0 builds none — the button then opens the full map.
  // (2026-11-29, the user: "always show the minimap unless it's turned off by the user, or give an option to minimize
  //  it so clicking on it will show the minimap"): SHOWN from the start now; its corner's — (or N, or the wheel's
  //  Minimap) tucks it away to a small MINIMAP tab in its place, the tab tapped brings it back — the choice kept in this
  //  browser (`oth.radar`). ?radar=1 shows it whatever was chosen; ?radar=0 builds none.
  const RADAR_KEY = 'oth.radar'
  let radarOn = q.get('radar') === '1' || (() => { try { return localStorage.getItem(RADAR_KEY) !== '0' } catch { return true } })()
  const setRadar = (on: boolean) => {
    radarOn = on
    try { localStorage.setItem(RADAR_KEY, on ? '1' : '0') } catch { /* (private mode: for this visit) */ }
  }
  const toggleRadar = () => {
    if (!radar) { mapView.toggle(); return }
    setRadar(!radarOn)
  }
  window.addEventListener('keydown', (e) => { if (e.code === 'KeyN' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) toggleRadar() })
  const chase = new ChaseCam(camera, map, ride, renderer.domElement)
  // (the chase camera stops in front of the rock: a ray from the car out to it, against the slab stacks, formations,
  //  ramps and bridges — StaticMesh — never the car itself)
  {
    let ray: InstanceType<typeof physics.pw.R.Ray> | null = null
    // (and the cars: on foot the camera stops in front of the 4×4 too — its own body is left out while driving)
    const camGroups = group(0xffff, Groups.StaticMesh | Groups.VehicleMesh | Groups.Place)
    // (ON FOOT the ground too — 2026-11-29, the on-foot camera: on a slope it was lifted over the walker by the ground
    //  behind and looked straight down; now it comes in front of the hillside, as a wall)
    const footGroups = group(0xffff, Groups.StaticMesh | Groups.VehicleMesh | Groups.Place | Groups.Terrain | Groups.TerrainMesh)
    const staticGroups = group(0xffff, Groups.Static)
    chase.obstruct = (ox, oy, oz, dx, dy, dz, len) => {
      ray ??= new physics.pw.R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 })
      ray.origin.x = ox; ray.origin.y = oy; ray.origin.z = oz
      ray.dir.x = dx; ray.dir.y = dy; ray.dir.z = dz
      // (solid false: a ray starting in rock finds where it leaves it, not 0)
      const hit = physics.pw.world.castRay(ray, len, false, undefined, onFoot ? footGroups : camGroups, undefined, ride.body)
      // (THE PLANE too, when it isn't what's followed — its hulls are Static, the trunks' group, not the camera's: on
      //  foot beside it the camera stood in its wing and drew it cut open — 2026-12-05; its body alone, so no trunk)
      const pb = plane.body
      const hp = pb && pb !== ride.body ? physics.pw.world.castRay(ray, len, false, undefined, staticGroups, undefined, undefined, (c) => c.parent() === pb) : null
      const t = Math.min(hit ? hit.timeOfImpact : Infinity, hp ? hp.timeOfImpact : Infinity)
      return t < Infinity ? t : null
    }
  }
  chase.snap()
  // (the haze's floor — the frame loop, before atmos.update)
  const mistHs = new Float64Array(25)
  /** The grade's strength (`?grade=`, 1 the default). */
  const GRADE_K = num('grade', 1)
  let mistInit = false
  let driving = q.get('drive') !== '0'

  // THE BIKE ⇄ THE CAR (B): off the car onto the bike (taken off it, stood beside it), back in by the car — or, far from
  // it, the car brought to you (as in GTA). Where a vehicle goes: beside the other, on dry ground clear of trunks.
  const clearAt = (x: number, z: number, r: number): boolean => {
    if (map.waterAt(x, z) !== null || !map.inBox(x, z)) return false
    // (the trees' 64 m tiles — every tree scanned was 390 000 since the outland's woods came in)
    if (world.trees.nearestIndex(x, z, r, 0) >= 0) return false
    // (not on a slope steeper than ~30 %)
    const h = map.height(x, z)
    return Math.abs(map.height(x + r, z) - h) < 0.3 * r && Math.abs(map.height(x, z + r) - h) < 0.3 * r
  }
  /** A spot beside (x, z) facing h: offsets [right, back] tried in turn (m). */
  const besides = (x: number, z: number, h: number, offs: [number, number][], r: number): { x: number; z: number } | null => {
    for (const [sx, sz] of offs) {
      const px = x + Math.cos(h) * sx + Math.sin(h) * sz, pz = z - Math.sin(h) * sx + Math.cos(h) * sz
      if (clearAt(px, pz, r)) return { x: px, z: pz }
    }
    return null
  }
  /** The car brought beside the bike (parked: keep — false while riding on; true: taken at once). */
  const bringCar = (unpark: boolean) => bringCarTo(two.pos.x, two.pos.z, two.heading, unpark)
  const bringCarTo = (px: number, pz: number, h: number, unpark: boolean) => {
    const p = { x: px, z: pz }, half = car.half
    const at = besides(p.x, p.z, h, [[half.x + 1.6, 0], [-(half.x + 1.6), 0], [0, half.z + 2], [0, -(half.z + 2)]], half.x + 0.4) ?? { x: p.x + Math.cos(h) * 4, z: p.z - Math.sin(h) * 4 }
    if (unpark) car.unpark({ x: at.x, z: at.z, heading: h })
    else car.placeAt(at.x, at.z, h)
  }
  const NAME = (_b: Bike) => 'motorbike'
  /** Onto `which` from the car (it parks), straight across from the other two-wheeler (left where it stood), or back
   *  in the car from it (the car brought to you from > 15 m away). */
  const toggleRide = (which: Bike = moto) => {
    if (!car.sim || !which.makeSim || cut) return
    if (which === moto && !MOTO_ON) return
    if (which === moto && !motoReady) { toast('The motorbike is on its way — a moment', 2000); return }
    if (onFoot) {
      // on foot: onto it where it's parked (near), or off the car beside you (it's carried on it)
      const pk = which.parkedAt
      const near = pk && Math.hypot(pk.x - hero.pos.x, pk.z - hero.pos.z) < 2.6
      const carNear = Math.hypot(car.pos.x - hero.pos.x, car.pos.z - hero.pos.z) < 14
      if (!near && !carNear) { toast(`The ${NAME(which)} is ${pk ? 'parked where you left it' : 'on the car'}`); return }
      const at = near ? pk! : besides(hero.pos.x, hero.pos.z, hero.heading, [[1.0, 0], [-1.0, 0], [0, -1.4]], 0.7) ?? { x: hero.pos.x, z: hero.pos.z, heading: hero.heading }
      hero.hide(); onFoot = false; winch.keysOn = false
      which.mount(at.x, at.z, near ? pk!.heading : hero.heading)
      two = which
      riding = true
      chase.frame(which === moto ? 6.2 : 5.2, which === moto ? 1.4 : 1.25)
      chase.snap()
      return
    }
    if (riding && two !== which) {
      if (two.speedKmh > 8) { toast(`Stop to change to the ${NAME(which)}`); return }
      const h = two.heading, p = two.pos
      const at = besides(p.x, p.z, h, [[1.2, 0], [-1.2, 0], [0, 1.6]], 0.7) ?? { x: p.x, z: p.z }
      two.dismount()
      which.mount(at.x, at.z, h)
      two = which
      chase.frame(which === moto ? 6.2 : 5.2, which === moto ? 1.4 : 1.25)
      chase.snap()
      return
    }
    if (!riding) {
      if (car.speedKmh > 8) { toast(`Stop the car to take the ${NAME(which)}`); return }
      const h = car.sim.heading, p = car.pos, half = car.half
      const at = besides(p.x, p.z, h, [[half.x + 1.1, 0], [-(half.x + 1.1), 0], [0, half.z + 1.6], [0, -(half.z + 1.6)]], 0.9)
      if (!at) { toast(`No room here for the ${NAME(which)}`); return }
      car.park()
      hero.hide() // (out of the driver's seat: the bike has its own rider)
      which.mount(at.x, at.z, h)
      two = which
      riding = true
      chase.frame(which === moto ? 6.2 : 5.2, which === moto ? 1.4 : 1.25)
      chase.snap()
    } else {
      const far = Math.hypot(two.pos.x - car.pos.x, two.pos.z - car.pos.z) > 15
      if (far) bringCar(true)
      else car.unpark()
      two.dismount()
      riding = false
      chase.frame(9, 1.6)
      chase.snap()
      winch.keysOn = true
      toast(far ? 'Your 4×4 is brought to you' : 'Back in the 4×4')
    }
  }
  const smooth = (x: number) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k) }
  const toWorld = (v: GFX.Vector3) => v.clone().applyQuaternion(car.root.quaternion).add(car.root.position)
  /** Model space (heading h) → world offset along the ground. */
  const rot = (x: number, z: number, h: number): [number, number] => [x * Math.cos(h) + z * Math.sin(h), -x * Math.sin(h) + z * Math.cos(h)]
  const footCam = () => { chase.frame(4.2, 1.45); chase.snap(); look.footYaw = hero.heading }
  /** F: OUT of the car (stopped — the driver's door opens, the character climbs out) or off the bike (parked there). */
  const getOut = (then?: () => void) => {
    if (flying && !cut) { leavePlane(); return }
    if (cut || onFoot || !car.sim) return
    if (riding) {
      if (two.speedKmh > 8) { toast('Slow down to get off'); return }
      const h = two.heading, p = two.pos.clone()
      two.park()
      riding = false
      const at = besides(p.x, p.z, h, [[-0.85, 0], [0.85, 0], [0, 1.2]], 0.35) ?? { x: p.x - Math.cos(h) * 0.85, z: p.z + Math.sin(h) * 0.85 }
      hero.appear(at.x, at.z, h, undefined, p.y + 1.5)
      onFoot = true
      footCam()
      then?.()
      return
    }
    if (car.speedKmh > 5) { toast('Stop the car to get out'); return }
    car.park()
    winch.keysOn = false
    const d = car.driverDoor, h = car.sim.heading
    if (!d || !hero.has('car_exit')) {
      const p = car.pos, half = car.half
      const at = besides(p.x, p.z, h, [[-(half.x + 0.8), 0], [half.x + 0.8, 0]], 0.4) ?? { x: p.x - Math.cos(h) * (half.x + 0.8), z: p.z + Math.sin(h) * (half.x + 0.8) }
      hero.appear(at.x, at.z, h, undefined, p.y + 1.5); onFoot = true; footCam(); then?.(); return
    }
    // the clip starts seated: its hips put on the driver's seat; it climbs out to the left (out of the door)
    const seat = toWorld(d.seat), [hx, hy, hz] = hero.hipsAt('car_exit', 0)
    const [ox, oz] = rot(hx, hz, h), x0 = seat.x - ox, z0 = seat.z - oz, y0 = seat.y - hy
    const e = hero.hipsAt('car_exit', 1), [ex, ez] = rot(e[0], e[2], h)
    const gy = physics.surface(x0 + ex, z0 + ez, map.height(x0 + ex, z0 + ez), car.pos.y + 1.5)
    hero.stage(x0, y0, z0, h)
    onFoot = true
    chase.frame(4.8, 1.4)
    doorOn(2)
    hero.play('car_exit', { fade: 0, rate: 1.3, then: () => {
      doorClip = 0
      const tr = hero.travel(), [tx, tz] = rot(tr.dx, tr.dz, h)
      hero.appear(x0 + tx, z0 + tz, h + tr.yaw, undefined, car.pos.y + 1.5)
      doorTo = car.doorOpen = 0
      // (then he turns to face along the car — GTA's: the camera comes round behind him down its flank, never into it)
      // (HALF A SECOND AT MOST — 2026-12-25: with W already held the walk turned him the other way and the two fought:
      //  the cut never ended, and F at a ladder, a car's door, a bench did nothing for ten seconds)
      let turnT = 0
      cut = (dt) => {
        let dh = h - hero.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh))
        hero.heading += Math.max(-dt * 7, Math.min(dt * 7, dh))
        if (Math.abs(dh) < 0.02 || (turnT += dt) > 0.5) { cut = null; then?.() }
      }
    } })
    // IN STEP WITH THE CLIP (the left hand's path in it — 2026-11-05, the user: "the door and the animation aren't
    // synced"): the hand pushes the door open over 7–27 % of it, the body leaves the seat over 34–55 % (the clip's car
    // is lower than the 4×4: the step down to the ground there), the hand pushes it shut from outside over 62–74 %
    cut = () => {
      // (THE CLIP CUT OFF — 2026-12-20: put somewhere else meanwhile (a teleport, a set-down: Character.appear plays idle),
      //  its end never came and this cut held you idle for good — no place found, no key. Out where you stand.)
      if (hero.playing !== 'car_exit') { doorClip = 0; doorTo = car.doorOpen = 0; cut = null; then?.(); return }
      const p = hero.progress
      doorTo = car.doorOpen = smooth((p - 0.07) / 0.2) * (1 - smooth((p - 0.62) / 0.12))
      hero.pos.y = y0 + (gy - y0) * smooth((p - 0.34) / 0.21)
    }
  }
  /** F by the Kestrel's left door: into the pilot's seat (the door opened and shut behind you) — the car stays where
   *  it is; the chase camera framed for a plane (further back). */
  const boardPlane = (instant = false) => {
    cut = null
    doorTo = car.doorOpen = 0
    clearFallen()
    const seated = () => {
      cut = null
      doorClip = 0
      planeCut = false
      onFoot = false
      flying = true
      winch.keysOn = false
      hero.sitIn(plane.root, plane.seatHips(), () => plane.hands())
      plane.board()
      plane.doorTo = 0
      look.yaw = look.pitch = 0
      chase.frame(17, 1.0)
    }
    if (instant || !hero.has('plane_enter')) { seated(); plane.doorTo = 1; setTimeout(() => { plane.doorTo = 0 }, 700); chase.snap(); return }
    // UP THE STEP AND IN (fight.py SET=plane): the clip starts facing the plane's left side by its door and ends
    // seated — its end put on the pilot's seat; a few steps to its start first, as to the car's door
    const h = plane.heading, hs = h - Math.PI / 2, seat = plane.root.localToWorld(plane.seatHips()), e = hero.hipsAt('plane_enter', 1)
    const [ex, ez] = rot(e[0], e[2], hs), x0 = seat.x - ex, z0 = seat.z - ez
    const gy = physics.surface(x0, z0, map.height(x0, z0)), y1 = seat.y - e[1]
    const fx = hero.pos.x, fz = hero.pos.z, fh = hero.heading
    hero.stage(fx, hero.pos.y, fz, fh)
    hero.play('walk', { fade: 0.15 })
    let t = 0
    const walkT = Math.max(0.25, Math.hypot(x0 - fx, z0 - fz) / 1.7), go = Math.atan2(-(x0 - fx), -(z0 - fz))
    const [a, b, c, d, e0, e1] = DOOR_TIMES.plane.enter
    planeCut = true
    cut = (dt) => {
      t += dt
      const k = smooth(t / walkT), q = smooth((t / walkT - 0.6) / 0.4)
      const wrap = (v: number) => Math.atan2(Math.sin(v), Math.cos(v))
      hero.pos.set(fx + (x0 - fx) * k, gy, fz + (z0 - fz) * k)
      const h1 = Math.hypot(x0 - fx, z0 - fz) > 0.3 ? go : fh
      hero.heading = fh + wrap(h1 - fh) * Math.min(1, t / 0.25) + wrap(hs - h1) * q
      if (t < walkT) return
      hero.heading = hs
      planeCut = true
      doorOn(1)
      hero.play('plane_enter', { fade: 0.2, rate: 1.25, then: seated })
      // (the door with the clip's hand; the body carried up with its climb — the plane's tail-down seat over the clip's)
      cut = () => {
        const p = hero.progress
        plane.doorTo = smooth((p - a) / (b - a)) * (1 - smooth((p - c) / (d - c)))
        plane.setDoor(0, plane.doorTo)
        hero.pos.y = gy + (y1 - gy) * smooth((p - e0) / (e1 - e0))
      }
    }
  }
  /** TAKING THE CONTROLS of a plane whose pilot dropped out in the air (co-op — seatedCut): our own Kestrel put where
   *  theirs was, flying as it flew (its velocity, its damage), us in its pilot's seat. */
  const takeOverPlane = (g: PlaneGone, jumped = false) => {
    coop?.remotes.release(g.sid)
    passenger?.move?.cancel()
    passenger = null
    cut = null
    exitWanted = false
    clearFallen()
    plane.takeOver(g.p, g.q, g.v, g.dmg)
    onFoot = false
    flying = true
    winch.keysOn = false
    hero.sitIn(plane.root, plane.seatHips(), () => plane.hands())
    plane.board()
    look.yaw = look.pitch = 0
    chase.frame(17, 1.0)
    chase.snap()
    toast(`The pilot ${jumped ? 'jumped' : 'dropped out'} — YOU HAVE THE CONTROLS`, 4500)
  }
  // ------------------------------------------------------------------------------------------ THE PARACHUTE
  // (docs/PLAN_fuel_chute.md §6 — Chute.ts): only one who carries a parachute leaves a plane in flight; the pilot's
  // controls go to one of those aboard (the server's pick — `pilot`); the companion jumps with you
  let chute: ChuteFlight | null = null
  const chuteMat = weaponMaterial(atmos, shadow, env.farGrid)
  const chuteRig = new ChuteRig(chuteMat), compRig = new ChuteRig(chuteMat)
  scene.add(chuteRig.canopy, chuteRig.pack, compRig.canopy, compRig.pack)
  const chuteKeys = new Set<string>(), chuteIn = { turn: 0, fwd: 0, open: false }, chuteSpine = new GFX.Matrix4()
  /** (the pilot jumped with others aboard: our plane flown on here till the new pilot's shows, then sent home) */
  let handing = 0
  window.addEventListener('keydown', (e: KeyboardEvent) => { if (!chute) return; chuteKeys.add(e.code); if (e.code === 'Space') e.preventDefault() })
  window.addEventListener('keyup', (e: KeyboardEvent) => { chuteKeys.delete(e.code) })
  const noChute = () => toast(`No parachute — nobody gets out of a plane in flight without one. Buy one at an airstrip (${CHUTE_BUY.price} ◆)`, 4200)
  /** OUT OF THE DOOR IN FLIGHT: from `at` (where the door is, world), at the plane's velocity, facing its way. */
  const startChute = (at: GFX.Vector3, v: GFX.Vector3, heading: number) => {
    journal.chutes = Math.max(0, (journal.chutes ?? 0) - 1); keepJournal(); readouts.chutes(journal.chutes)
    chute = new ChuteFlight()
    chute.start(at, v, heading)
    chuteCam = chute
    chuteOff.x = NaN
    chuteKeys.clear()
    onFoot = true
    hero.unseat()
    hero.stage(at.x, at.y, at.z, heading)
    hero.play('chute_fall', { fade: 0.15 })
    audio.chime()
    toast(isMobileDevice() ? 'Free fall — JUMP opens the parachute (it opens by itself at 150 m)' : 'Free fall — SPACE opens the parachute (by itself at 150 m) · A / D turn · W forward', 4000)
    cut = chuteCut
  }
  /** THE PILOT JUMPS (F in flight, or the wheel's JUMP): with a parachute only. */
  const jumpFromPlane = (): boolean => {
    if ((journal.chutes ?? 0) <= 0) { noChute(); return false }
    const r = plane.root, at = r.localToWorld(plane.seatHips().add(TMPV.set(-1.7, -1.1, 0)))
    const v = new GFX.Vector3(plane.sim.v.x, plane.sim.v.y, plane.sim.v.z), h = plane.heading
    // (others aboard — co-op: the server picks who flies it on, the same on every screen; our plane flown on here
    //  meanwhile, then home to its bay)
    let aboard = 0
    if (coop) for (const st of coop.session.seats.values()) if (st.to === coop.session.me.sid) aboard++
    if (aboard && coop) { coop.session.pilot(0); handing = performance.now() }
    plane.leave()
    flying = false
    // (the companion beside you in it: he jumps too — out of his own door)
    if (companion) { const cat = r.localToWorld(plane.seatHips().add(TMPV.set(2.3, -1.1, 0.4))); companion.jump(cat, v, h) }
    startChute(at, v, h)
    return true
  }
  /** A PASSENGER IN ANOTHER'S PLANE IN FLIGHT jumps (co-op): out of our seat — the plane flies on with its pilot. */
  const jumpFromSeat = (host: SeatHost): boolean => {
    if ((journal.chutes ?? 0) <= 0) { noChute(); return false }
    const p = passenger
    if (!p || (!coop && p.to !== PILOT_SID)) return false
    coop?.session.seat(0, 0).catch(() => {})
    p.move?.cancel()
    passenger = null
    exitWanted = false
    const q = host.car.root.quaternion, f = TMPV.set(0, 0, -1).applyQuaternion(q), sp = host.speed
    const v = new GFX.Vector3(f.x * sp, f.y * sp, f.z * sp), side = p.spot.seat === 1 || p.spot.seat === 3 ? 1 : -1
    const at = passengerAt.clone().add(TMPV.set(side * 1.8, -1.1, 0).applyQuaternion(q))
    startChute(at, v, Math.atan2(-f.x, -f.z))
    return true
  }
  /** THE JUMP'S CAMERA: behind him and over — further back under the canopy, the canopy in view — held through the
   *  landing's steps (`chuteCam` the flight it follows); its offset eased, its place on him each frame (at 50 m/s an
   *  eased place trails by metres). */
  let chuteCam: ChuteFlight | null = null
  const chuteOff = new GFX.Vector3(NaN, 0, 0), chuteLook = new GFX.Vector3()
  const placeChuteCam = (dt: number) => {
    const c = chuteCam
    if (!c) return
    const p = c.phase === 'landed' ? hero.pos : c.p, hd = c.heading, o = c.open
    // (near the ground under the canopy: in close behind him — among trees a camera 12 m back was in their crowns)
    const agl = c.phase === 'landed' ? 0 : p.y - map.height(p.x, p.z), low = c.phase === 'fall' ? 0 : Math.max(0, Math.min(1, (30 - agl) / 20))
    let back = (6.5 + 5.5 * o) * (1 - 0.6 * low), up = (2.2 + 3.2 * o) * (1 - 0.55 * low)
    if (low > 0 && world.trees.nearest(p.x + Math.sin(hd) * back, p.z + Math.cos(hd) * back, 4)) { back *= 0.6; up *= 0.8 }
    const want = TMPV.set(Math.sin(hd) * back, up, Math.cos(hd) * back)
    if (Number.isNaN(chuteOff.x)) chuteOff.copy(want); else chuteOff.lerp(want, 1 - Math.exp(-dt * 2.5))
    // (rock between him and the camera: in front of it)
    const L = chuteOff.length(), hit = L > 0.1 ? chase.obstruct?.(p.x, p.y + 1.2, p.z, chuteOff.x / L, chuteOff.y / L, chuteOff.z / L, L) ?? null : null
    camera.position.copy(p).addScaledVector(chuteOff, hit !== null ? Math.max(0.15, (hit - 0.4) / L) : 1)
    const g = map.height(camera.position.x, camera.position.z) + 1.2
    if (camera.position.y < g) camera.position.y = g
    chuteLook.set(p.x, p.y + 0.8 + 2.6 * o, p.z)
    camera.lookAt(chuteLook)
    camera.updateMatrixWorld()
  }
  /** (each frame, as the cut) the fall, the canopy, the landing. */
  const chuteCut = (dt: number) => {
    const c = chute
    if (!c) { cut = null; return }
    const k = chuteKeys, T = hero.touch
    chuteIn.turn = Math.max(-1, Math.min(1, (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) + T.mx)) * -1
    chuteIn.fwd = Math.max(-1, Math.min(1, (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) + T.my))
    chuteIn.open = k.has('Space') || T.hop > 0
    const ground = physics.surface(c.p.x, c.p.z, map.height(c.p.x, c.p.z), c.p.y + 1), wl = map.waterAt(c.p.x, c.p.z)
    // (deep enough to swim: a wetland's pool, under half a metre, is landed in and waded out of — MapData.wetLevel)
    const wet = wl !== null && wl > ground + 0.6
    const was = c.phase
    c.step(dt, chuteIn, wet ? wl : ground)
    if (was === 'fall' && c.phase === 'open') { hero.play('chute_hang', { fade: 0.6 }); audio.chime() }
    if (c.phase !== 'landed') {
      hero.pos.copy(c.p)
      hero.heading = c.heading
      return
    }
    // DOWN: in water — swum ashore; too fast — down hard; else the landing's steps
    chute = null
    chuteRig.hide()
    const x0 = c.p.x, z0 = c.p.z, hd = c.heading
    if (wet) {
      let at: [number, number] = [x0, z0]
      const dry = (x: number, z: number) => { const w = map.waterAt(x, z); return w === null || w < map.height(x, z) + 0.2 }
      outer: for (let r = 6; r <= 400; r += 6) for (let a = 0; a < 24; a++) { const x = x0 + Math.cos((a / 24) * Math.PI * 2) * r, z = z0 + Math.sin((a / 24) * Math.PI * 2) * r; if (dry(x, z)) { at = [x, z]; break outer } }
      cut = null
      chuteCam = null
      hero.appear(at[0], at[1], hd, undefined, map.height(at[0], at[1]) + 1.5)
      footCam()
      toast('Splash — you swim ashore', 2600)
      return
    }
    if (c.impact > CHUTE.hard) {
      cut = null
      chuteCam = null
      hero.appear(x0, z0, hd, undefined, c.p.y + 1.5)
      footCam()
      hero.knockdown(1.6 + Math.min(2, (c.impact - CHUTE.hard) / 8))
      toast(c.open > 0.5 ? 'A hard landing — opened too low' : 'Down hard — the parachute never opened', 3200)
      return
    }
    hero.stage(x0, c.p.y, z0, hd)
    hero.play('chute_land', { fade: 0.15, then: () => {
      const tr = hero.travel(), [tx, tz] = rot(tr.dx, tr.dz, hd)
      cut = null
      chuteCam = null
      hero.appear(x0 + tx, z0 + tz, hd + tr.yaw, undefined, c.p.y + 1.5)
      footCam()
    } })
    cut = () => {}
  }
  /** (each frame) the canopies drawn — ours and the companion's — and our plane home once another flies it on. */
  const chuteDraw = (dt: number) => {
    const c = chute
    // (the companion's own fall — on after we're down: his landing is his)
    companion?.chuteStep(dt, c && c.phase !== 'landed' ? c : null)
    if (c) chuteRig.place(c.p, c.heading, c.bank, c.open, hero.boneWorld('Spine2', chuteSpine) ? chuteSpine : null)
    else if (chuteRig.canopy.visible || chuteRig.pack.visible) chuteRig.hide()
    const cc = companion?.chuting ? companion.chute : null
    if (cc && cc.phase !== 'landed') compRig.place(cc.p, cc.heading, cc.bank, cc.open, companion!.hero.boneWorld('Spine2', chuteSpine) ? chuteSpine : null)
    else if (compRig.canopy.visible || compRig.pack.visible) compRig.hide()
    if (handing) {
      const to = coop?.remotes.pickOf(coop.session.me.sid) ?? null
      const shown = to !== null && coop?.remotes.kindOf(to) === Kind.Plane
      if (shown || performance.now() - handing > 6000 || !coop) { handing = 0; if (!flying) plane.park(plane.bay) }
    }
  }
  /** F in the plane, stopped on the ground: out by the left door — or THROWN CLEAR of a wreck. */
  const leavePlane = (thrown = false) => {
    // (IN FLIGHT: a parachute, or nobody gets out — docs/PLAN_fuel_chute.md §6.2)
    if (!thrown && !plane.grounded && !plane.sim.inWater) { jumpFromPlane(); return }
    if (!thrown && !plane.canLeave && !(plane.sim.inWater && plane.sim.speed < 4)) { toast(plane.grounded ? 'Stop the plane to get out' : "Land first — a door won't open in the slipstream", 2600); return }
    const d = plane.doorOutside(new GFX.Vector3())
    // (DITCHED in a lake: out through the door and SWUM ashore — the nearest dry ground; he doesn't swim in the game)
    if (plane.sim.inWater && !thrown) {
      const p = plane.pos, dry = (x: number, z: number) => { const wl = map.waterAt(x, z); return wl === null || wl < map.height(x, z) + 0.2 }
      let at: [number, number] | null = null
      for (let r = 6; r <= 400 && !at; r += 6) for (let a = 0; a < 24; a++) { const x = p.x + Math.cos((a / 24) * Math.PI * 2) * r, z = p.z + Math.sin((a / 24) * Math.PI * 2) * r; if (dry(x, z)) { at = [x, z]; break } }
      if (at) { d.set(at[0], map.height(at[0], at[1]), at[1]); toast('You swim ashore', 2500) }
    }
    if (thrown) {
      // (clear of the wreck: 7 m out to its left, on dry ground if there's any)
      const h = plane.heading, x = plane.pos.x - Math.cos(h) * 7, z = plane.pos.z + Math.sin(h) * 7
      d.set(x, map.height(x, z), z)
    }
    // DOWN THE STEP (fight.py SET=plane — on the ground, stopped, dry): the clip starts seated facing the nose, its hips
    // put on the pilot's seat; it ends stood beside the door
    if (!thrown && !plane.sim.inWater && hero.has('plane_exit')) {
      const h = plane.heading, seat = plane.root.localToWorld(plane.seatHips())
      const [hx, hy, hz] = hero.hipsAt('plane_exit', 0), [ox, oz] = rot(hx, hz, h)
      const x0 = seat.x - ox, z0 = seat.z - oz, y0 = seat.y - hy
      const e = hero.hipsAt('plane_exit', 1), [ex2, ez2] = rot(e[0], e[2], h)
      const gy = physics.surface(x0 + ex2, z0 + ez2, map.height(x0 + ex2, z0 + ez2))
      plane.leave()
      flying = false
      onFoot = true
      hero.unseat()
      hero.stage(x0, y0, z0, h)
      planeCut = true
      const [a, b, c, dd, e0, e1] = DOOR_TIMES.plane.exit
      doorOn(2)
      hero.play('plane_exit', { fade: 0, rate: 1.25, then: () => {
        doorClip = 0
        const tr = hero.travel(), [tx, tz] = rot(tr.dx, tr.dz, h)
        hero.appear(x0 + tx, z0 + tz, h + tr.yaw, undefined, gy + 1.5)
        plane.doorTo = 0; plane.setDoor(0, 0)
        planeCut = false
        // (then turned to face along it, toward the nose — the camera comes round behind him down its flank, as from
        //  the car; never into the wing)
        chase.frame(4.2, 1.45)
        let turnT = 0 // (half a second at most, as from the car)
        cut = (dt) => {
          let dh = h - hero.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh))
          hero.heading += Math.max(-dt * 6, Math.min(dt * 6, dh))
          if (Math.abs(dh) < 0.02 || (turnT += dt) > 0.55) { cut = null; look.footYaw = hero.heading }
        }
      } })
      cut = () => {
        const p = hero.progress
        plane.doorTo = smooth((p - a) / (b - a)) * (1 - smooth((p - c) / (dd - c)))
        plane.setDoor(0, plane.doorTo)
        hero.pos.y = y0 + (gy - y0) * smooth((p - e0) / (e1 - e0))
      }
      return
    }
    hero.unseat()
    plane.leave()
    flying = false
    // (facing the plane — thrown clear, the wreck in front of the camera)
    hero.appear(d.x, d.z, thrown ? Math.atan2(-(plane.pos.x - d.x), -(plane.pos.z - d.z)) : plane.heading + Math.PI / 2, undefined, d.y + 2)
    onFoot = true
    if (!thrown) { plane.doorTo = 1; setTimeout(() => { plane.doorTo = 0 }, 900) }
    footCam()
  }
  /** F on foot: onto a parked bike close by, else INTO the car from its driver's door (walk up to it). */
  const getIn = (far = false, carOnly = false) => {
    if (cut || !onFoot || hero.state !== 'move' || !car.sim) return
    // (our car out with another — DRIVE: not here to get into)
    if (car.stowed && !carOnly) {
      // (our car with another at its wheel, here: a free seat in it — ours to ask the wheel back from, Y)
      if (lent && coop) { const h = coop.remotes.seatHost(lent.to); if (h && Math.hypot(h.car.root.position.x - hero.pos.x, h.car.root.position.z - hero.pos.z) < 9 && boardOther(lent.to)) return }
      if (lent) toast(`${nameOf(lent.to)} is driving your car`, 2400)
      return
    }
    // (a friend's car just taken — DRIVE: its door, nothing else near)
    if (!carOnly) {
      const fb = fallenNear()
      if (fb) { pickUp(fb); return }
      if (plane.canBoard(hero.pos)) { boardPlane(); return }
      for (const b of twos) if (b.parkedAt && Math.hypot(b.parkedAt.x - hero.pos.x, b.parkedAt.z - hero.pos.z) < 2.3) { clearFallen(); toggleRide(b); return }
    }
    const d = car.driverDoor, h = car.sim.heading
    const doorAt = d ? toWorld(new GFX.Vector3(d.hinge.x - 0.4, d.hinge.y, d.hinge.z + d.length * 0.5)) : car.pos
    // (far: a wrecker just set down beside another player's — Wrecker.take — its door a few metres on)
    if (Math.hypot(doorAt.x - hero.pos.x, doorAt.z - hero.pos.z) > (far ? 18 : d ? 3.2 : 4.5)) return
    clearFallen()
    if (!d || !hero.has('car_enter')) { hero.hide(); onFoot = false; car.unpark(); winch.keysOn = true; chase.frame(9, 1.6); chase.snap(); return }
    // the clip starts facing the car's side and ends seated: its end put on the driver's seat
    const hs = h - Math.PI / 2, seat = toWorld(seatHips() ?? d.seat), e = hero.hipsAt('car_enter', 1)
    const [ex, ez] = rot(e[0], e[2], hs), x0 = seat.x - ex, z0 = seat.z - ez
    const gy = physics.surface(x0, z0, map.height(x0, z0)), y1 = seat.y - e[1]
    // a few steps to the start, then the clip
    const fx = hero.pos.x, fz = hero.pos.z, fh = hero.heading
    hero.stage(fx, hero.pos.y, fz, fh)
    hero.play('walk', { fade: 0.15 })
    let t = 0
    const walkT = Math.max(0.25, Math.hypot(x0 - fx, z0 - fz) / 1.7)
    // (walking there facing the way it goes, turned to the car on the last steps)
    const go = Math.atan2(-(x0 - fx), -(z0 - fz))
    cut = (dt) => {
      t += dt
      const k = smooth(t / walkT), q = smooth((t / walkT - 0.6) / 0.4)
      const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
      hero.pos.set(fx + (x0 - fx) * k, gy, fz + (z0 - fz) * k)
      const h1 = Math.hypot(x0 - fx, z0 - fz) > 0.3 ? go : fh
      hero.heading = fh + wrap(h1 - fh) * Math.min(1, t / 0.25) + wrap(hs - h1) * q
      if (t < walkT) return
      hero.heading = hs
      doorOn(1)
      hero.play('car_enter', { fade: 0.2, rate: 1.3, then: () => {
        doorClip = 0
        onFoot = false; doorTo = car.doorOpen = 0; cut = null
        seatDriver()
        car.unpark(); winch.keysOn = true
        chase.frame(9, 1.6); chase.snap()
      } })
      // in step with the clip: the hand pulls the door open over 12–30 %, the body climbs up and sits over 36–55 %,
      // the hand pulls it shut over 60–75 %
      cut = () => {
        // (the clip cut off — moved meanwhile, as getOut's: not in, on foot where you stand)
        if (hero.playing !== 'car_enter') { doorClip = 0; doorTo = car.doorOpen = 0; cut = null; return }
        const p = hero.progress
        doorTo = car.doorOpen = smooth((p - 0.12) / 0.18) * (1 - smooth((p - 0.6) / 0.15))
        hero.pos.y = gy + (y1 - gy) * smooth((p - 0.36) / 0.19)
      }
    }
  }
  /** THE BAIL (2026-11-05, GTA's): thrown off, the rider tumbles with the crash's body (Character follows it); come to
   *  rest, he GETS UP — off his back or his front, as he lies (Mixamo's get-ups: the lying start laid where the body
   *  lies, his head where its head is) — and you're on foot, the bike lying where it fell (F by it: back on). */
  let bailT = 0, bailSlow = 0, rising = false
  const bailPrev = new GFX.Vector3()
  const watchBail = (dt: number) => {
    const bl = riding && !cut ? two.sim?.bail : null
    if (!bl) { bailT = bailSlow = 0; return }
    const v = bailT > 0 ? Math.hypot(bl.x - bailPrev.x, bl.y - bailPrev.y, bl.z - bailPrev.z) / Math.max(1e-3, dt) : 9
    bailPrev.set(bl.x, bl.y, bl.z)
    bailT += dt
    bailSlow = v < 0.8 ? bailSlow + dt : 0
    if ((bailT > 0.9 && bailSlow > 0.35) || bailT > 4) getUp(bl)
  }
  const getUp = (bl: { x: number; y: number; z: number; qx: number; qy: number; qz: number; qw: number }) => {
    const q = new GFX.Quaternion(bl.qx, bl.qy, bl.qz, bl.qw)
    const face = new GFX.Vector3(0, 0, -1).applyQuaternion(q), head = new GFX.Vector3(0, 1, 0).applyQuaternion(q)
    const name: ClipName = face.y > 0 ? 'getup_back' : 'getup_front'
    if (!hero.has(name)) { two.reset(); return }
    // (the clips' lying still before they move, and their standing after: the middle of each, played quicker)
    const t0 = name === 'getup_back' ? 1.9 : 1.25, t1 = 6.3
    const lie = hero.lieOf(name, t0)
    const h = Math.hypot(head.x, head.z) > 0.25 ? Math.atan2(-head.x, -head.z) - lie.headYaw : two.heading
    const [ox, oz] = rot(lie.hips[0], lie.hips[2], h)
    const x0 = bl.x - ox, z0 = bl.z - oz, y0 = physics.surface(x0, z0, map.height(x0, z0), bl.y + 1.5)
    riding = false
    onFoot = true
    rising = true
    winch.keysOn = false
    hero.stage(x0, y0, z0, h)
    const done = () => {
      if (!rising) return
      rising = false
      cut = null
      const tr = hero.travel(), [tx, tz] = rot(tr.dx, tr.dz, h)
      hero.appear(x0 + tx, z0 + tz, h + tr.yaw, undefined, bl.y + 1.5)
      look.footYaw = hero.heading
      chase.frame(4.2, 1.45)
    }
    hero.play(name, { fade: 0, at: t0, rate: 1.8, then: done })
    const endP = t1 / Math.max(1e-3, hero.clipLength(name))
    cut = () => { if (hero.progress >= endP || hero.playing !== name) done() }
  }
  /** Back on a bike lying where it fell (F by it, on foot): stood up, ridden off. */
  const pickUp = (b: Bike) => {
    const p = b.pos.clone(), h = b.heading
    hero.hide(); onFoot = false; winch.keysOn = false
    b.mount(p.x, p.z, h)
    two = b; riding = true
    chase.frame(b === moto ? 6.2 : 5.2, b === moto ? 1.4 : 1.25); chase.snap()
  }
  const fallenNear = (): Bike | null => twos.find((b) => !!b.sim?.crashed && Math.hypot(b.pos.x - hero.pos.x, b.pos.z - hero.pos.z) < 2.6) ?? null
  /** A bike left lying (you went off in something else): stood where it lies, parked. */
  const clearFallen = (keep?: Bike) => { for (const b of twos) if (b !== keep && b.sim?.crashed && !(riding && two === b)) b.park() }
  /** THE GARAGE's pick taken where you are (2026-11-05, the user: "car to bike must be chosen where we choose the jeep
   *  and the BMW"): the car (another model swapped in; you're put in it — it's brought to you if it's far), or a
   *  two-wheeler (taken off the car beside you — on foot, beside you; the car parked where it is). */
  /** A car whose model wouldn't load (the network, the server): said — we stay in the car we're in; asked for again,
   *  it's fetched again (loadModels forgets a failed load). */
  const carFailed = (id: string) => {
    toast(`Couldn't load the ${vehicleDef(id).name} — try again in a moment`, 4500)
    // (the garage's pick saved as the car driven: put back to the one we're in — the garage, the title and a Continue
    //  agree with what we drive; picked again, it's tried again)
    const st = loadSettings()
    if (car.id && st.car !== car.id && (st.ride ?? 'car') === 'car') { st.car = car.id as Settings['car']; saveSettings(st) }
  }
  const applyRide = async (r: 'car' | 'moto', carId: string) => {
    if (cut || !car.sim) return
    if (flying) { toast('Land and get out of the plane first'); return }
    // (the motorbike off — features.ts: a pick of it, from an old save or menu, is the car)
    if (r === 'moto' && !MOTO_ON) r = 'car'
    clearFallen(r === 'moto' ? moto : undefined)
    if (r === 'car') {
      // (each car its own paint — settings `paints`; none: its factory colour)
      if (car.id !== carId) {
        car.paint = loadSettings().paints[carId] ?? null
        try { await car.setCar(carId) } catch (e) { console.error('the car would not load', e); carFailed(carId); car.paint = loadSettings().paints[car.id] ?? null }
      }
      if (riding) { toggleRide(two); return }
      if (onFoot) {
        const p = hero.pos.clone(), h = hero.heading
        hero.hide(); onFoot = false
        if (Math.hypot(car.pos.x - p.x, car.pos.z - p.z) > 15) bringCarTo(p.x, p.z, h, true)
        else car.unpark()
        winch.keysOn = true
        chase.frame(9, 1.6); chase.snap()
      }
      return
    }
    const which = moto
    if (riding && two === which) return
    if (onFoot) {
      const at = besides(hero.pos.x, hero.pos.z, hero.heading, [[1.0, 0], [-1.0, 0], [0, -1.4]], 0.7) ?? { x: hero.pos.x, z: hero.pos.z }
      hero.hide(); onFoot = false; winch.keysOn = false
      which.mount(at.x, at.z, hero.heading)
      two = which; riding = true
      chase.frame(which === moto ? 6.2 : 5.2, which === moto ? 1.4 : 1.25); chase.snap()
      return
    }
    toggleRide(which)
  }
  /** What F would do now (null: nothing) — the touch screen's DOOR button and, on foot, the prompt. */
  // ---- A PASSENGER IN ANOTHER PLAYER'S CAR (co-op — Seats.ts; 2026-11-28, the user: "sit in other players' cars: open
  // the door; if there's a seat in the back the back door, the back left taken then the back right — like GTA")
  // (the hired pilot's plane — Pilot.ts — is a host as another player's is: no player's number, no server's seat)
  const passengerHost = (): SeatHost | null => (!passenger ? null : passenger.to === PILOT_SID ? pilot?.host ?? null : coop ? coop.remotes.seatHost(passenger.to) : null)
  const surf = (x: number, z: number, above: number) => physics.surface(x, z, map.height(x, z), above)
  /** The nearest other player's car you could get in (its door within reach) — and its player. */
  const otherCarNear = (): { sid: number; name: string; d: number } | null => {
    if (!coop || !onFoot) return null
    for (const sid of coop.remotes.carsNear(hero.pos.x, hero.pos.z, 9)) {
      const host = coop.remotes.seatHost(sid)
      if (!host) continue
      const p = host.car.root.position, d = Math.hypot(p.x - hero.pos.x, p.z - hero.pos.z)
      return { sid, name: coop.session.remotes.get(sid)?.name ?? 'them', d }
    }
    return null
  }
  /** F by a friend's car (its middle d m off) rather than our own: within 6 m and NEARER than our car — both measured to
   *  the car's middle, ours by half a metre's grace (2026-12-05 — it was "nearer than our door + 1 m", the friend's middle
   *  against our door: parked side by side after an event, F at our own car put us in theirs; coopall.mjs). */
  //  (our car LENT — another drives it, ours hidden where they took it —: not here to be nearer; their car, ours, ridden
  //  in — 2026-12-20, the user: "it says the other guy is driving … if a seat is available you should get in")
  const friendFirst = (d: number): boolean => d < 6 && (!car.sim || car.stowed || d < Math.hypot(car.pos.x - hero.pos.x, car.pos.z - hero.pos.z) - 0.5)
  /** Our own car's driver's door, how far. */
  const ownDoorD = (): number => {
    if (!car.sim || car.stowed) return Infinity
    const d = car.driverDoor, at = d ? toWorld(new GFX.Vector3(d.hinge.x - 0.4, d.hinge.y, d.hinge.z + d.length * 0.5)) : car.pos
    return Math.hypot(at.x - hero.pos.x, at.z - hero.pos.z)
  }
  /** F by another player's car: into its first free seat (1 the front passenger's, then the back left, the back right) —
   *  walked to its door, the door opened by the hand, sat; the camera on their car. */
  const boardOther = (sid: number): boolean => {
    if (!coop || cut || !onFoot || hero.state !== 'move') return false
    const S = coop.session, host = coop.remotes.seatHost(sid)
    if (!host) return false
    const name = S.remotes.get(sid)?.name ?? 'Their'
    const what = host.id === 'kestrel' ? 'plane' : 'car'
    if (!host.seats.length) { toast(`${name}'s ${what} has no seat for a passenger`); return true }
    if (host.speed > 2) { toast(`Wait for ${name} to stop`); return true }
    const taken = new Set<number>()
    for (const [p, st] of S.seats) if (st.to === sid && p !== S.me.sid) taken.add(st.seat)
    const spot = firstFree(host.seats, taken)
    if (!spot) { toast(`${name}'s ${what} is full`); return true }
    clearFallen()
    const at = doorStand(hero, host.car, spot)
    const fx = hero.pos.x, fz = hero.pos.z, fh = hero.heading
    // THE WAY TO THE DOOR (GTA's): straight to it on its own side; a door on the far side — round the end of the car
    // nearer it (two corners, clear of the body)
    const way: [number, number][] = [[fx, fz]]
    {
      const R = host.car.root, h = headingOf(R), c = Math.cos(h), sn = Math.sin(h)
      const local = (x: number, z: number): [number, number] => { const dx = x - R.position.x, dz = z - R.position.z; return [dx * c - dz * sn, dx * sn + dz * c] }
      const world = (lx: number, lz: number): [number, number] => [R.position.x + lx * c + lz * sn, R.position.z - lx * sn + lz * c]
      const [hx, hz] = local(fx, fz), [, dz] = local(at.x, at.z)
      if (Math.sign(hx) !== spot.side) {
        const ex = host.half.x + 0.9, ez = (host.half.z + 0.9) * (Math.abs(dz - (host.half.z + 0.9)) < Math.abs(dz + host.half.z + 0.9) ? 1 : -1)
        way.push(world(Math.sign(hx || -spot.side) * ex, ez), world(spot.side * ex, ez))
        void hz
      }
    }
    way.push([at.x, at.z])
    const legs = way.slice(1).map((p, i) => Math.hypot(p[0] - way[i][0], p[1] - way[i][1]))
    const L = legs.reduce((a, b) => a + b, 0)
    // (a few steps: walked; further: jogged)
    const pace = L > 4 ? 3.4 : 1.7
    hero.stage(fx, hero.pos.y, fz, fh)
    hero.play(L > 4 ? 'run' : 'walk', { fade: 0.15 })
    let t = 0
    const walkT = Math.max(0.25, L / pace)
    const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
    /** Where along the way at distance s, and the way's heading there. */
    const along = (s: number): [number, number, number] => {
      let i = 0
      while (i < legs.length - 1 && s > legs[i]) { s -= legs[i]; i++ }
      const a = way[i], b = way[i + 1], f = legs[i] > 1e-4 ? Math.min(1, s / legs[i]) : 1
      return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, legs[i] > 0.3 ? Math.atan2(-(b[0] - a[0]), -(b[1] - a[1])) : fh]
    }
    let hNow = fh
    const P: NonNullable<typeof passenger> = { to: sid, spot, phase: 'walk', move: null, hostId: host.id }
    passenger = P
    const giveUp = (why: string) => {
      P.move?.cancel()
      if (passenger === P) passenger = null
      cut = null
      hero.appear(hero.pos.x, hero.pos.z, hero.heading, undefined, hero.pos.y + 1.5)
      footCam()
      toast(why)
    }
    cut = (dt) => {
      const h2 = coop?.remotes.seatHost(sid)
      if (!h2 || h2.speed > 2.5) { if (P.phase === 'in') coop?.session.seat(0, 0).catch(() => {}); giveUp(`${name} drove off`); return }
      t += dt
      // (eased in and out over the whole way; turned along it, and to the car's side on the last steps)
      const k = smooth(t / walkT), q = smooth((t / walkT - 0.75) / 0.25)
      const [x, z, hw] = along(k * L)
      hero.pos.set(x, surf(x, z, hero.pos.y + 1), z)
      hNow += wrap(hw - hNow) * Math.min(1, dt * 10)
      hero.heading = hNow + wrap(at.heading - hNow) * q
      if (t < walkT) return
      // at the door: the seat asked for (the server may say no — taken meanwhile) and the clip begun
      P.phase = 'in'
      S.seat(sid, spot.seat).catch((err) => { if (passenger === P) giveUp(err instanceof Error ? err.message : 'That seat is taken') })
      const move = (P.move = new SeatMove(hero, h2.car, spot, 'enter', surf, () => {
        P.move = null
        P.phase = 'seated'
        cut = seatedCut
        // (a plane: the chase camera further back, as its pilot's)
        if (what === 'plane') chase.frame(17, 1.0); else chase.frame(9, 1.6)
        chase.snap()
        toast(what === 'plane' ? `In ${name}'s plane — F to get out once it's landed and stopped` : `In ${name}'s car — F to get out`, 3000)
      }))
      cut = () => {
        const h3 = coop?.remotes.seatHost(sid)
        if (!h3 || h3.speed > 3) { coop?.session.seat(0, 0).catch(() => {}); giveUp(`${name} drove off`); return }
        move.step()
      }
    }
    return true
  }
  /** Sat: the car's place and speed kept for the camera and the map; their car gone — out where we sat. */
  /** (a passenger pressed F with the car moving: out when it slows) */
  let exitWanted = false
  const seatedCut = (dt: number) => {
    const p = passenger
    if (!p) { cut = null; exitWanted = false; return }
    // THE PILOT DROPPED IN THE AIR (PLANE.md §9.3 — 2026-12-02): the plane coasts on (Remotes.gone) and the first seat
    // aboard still here takes the controls — the co-pilot's (seat 1), else the back left, the back right: their own
    // plane put where it was, flying as it flew, its damage as it was; the rest moved into it, in the seats they had
    if (p.hostId === 'kestrel' && p.to !== PILOT_SID && coop && (!coop.session.remotes.has(p.to) || coop.remotes.gone(p.to))) {
      const g = coop.remotes.gone(p.to), S = coop.session
      if (g) {
        // (THE SERVER'S PICK — docs/PLAN_fuel_chute.md §6.2: two aboard, the other; three or four, one at random — the
        //  same on every screen; it has moved our seat already. None heard in 2.5 s (an older server): the lowest seat)
        const pick = coop.remotes.pickOf(p.to)
        let taker = pick ?? -1
        if (pick === null && performance.now() - g.at > 2500) { let best = 9; for (const [sid, seat] of g.seats) if ((sid === S.me.sid || S.remotes.has(sid)) && seat < best) { best = seat; taker = sid } }
        const jumped = S.remotes.has(p.to)
        if (taker === S.me.sid) { takeOverPlane(g, jumped); return }
        const nh = taker > 0 ? coop.remotes.seatHost(taker) : null
        if (nh && nh.id === 'kestrel' && coop.remotes.kindOf(taker) === Kind.Plane) {
          const sp = nh.seats.find((s) => s.seat === p.spot.seat) ?? p.spot
          p.to = taker; p.spot = sp
          if (pick === null) S.seat(taker, sp.seat).catch(() => leaveSeat(true))
          sitAt(hero, nh.car, sp)
          toast(`The pilot ${jumped ? 'jumped' : 'dropped out'} — ${S.remotes.get(taker)?.name ?? 'another'} has the controls`, 3500)
        }
      }
    }
    // (THE CAR CHANGED HANDS under us — DRIVE: the server sat us in its new driver's — the same car, ours to follow; till
    //  theirs is drawn here, we sit on where we are)
    if (coop && p.to !== PILOT_SID && p.hostId !== 'kestrel') {
      const st = coop.session.seats.get(coop.session.me.sid)
      if (st && st.to !== p.to && st.to !== PILOT_SID) { p.to = st.to; p.wait = performance.now() + 12000 }
    }
    // (OUR CONNECTION CAME BACK — Session.rejoin: everyone drawn here made again, their cars a moment later; our seat
    //  sent again by the session itself — we sit on till theirs is drawn, never told "out" in between: coopsession 6)
    if (coop && p.epoch !== coop.session.epoch) { if (p.epoch !== undefined) p.wait = Math.max(p.wait ?? 0, performance.now() + 8000); p.epoch = coop.session.epoch }
    const host = passengerHost()
    // (… its new driver walking to its door, their copy of it not drawn yet — or drawn as their own car still: we sit on)
    const settling = !!p.wait && performance.now() < p.wait
    // (put out by what we see — their car gone: the server told too, else it keeps us sat in it for everyone else)
    if (!host) { if (settling) return; coop?.session.seat(0, 0).catch(() => {}); leaveSeat(true); return }
    if (settling && p.hostId && host.id !== p.hostId) return
    if (p.wait && !settling) p.wait = undefined
    // (their vehicle changed under us — the pilot got out of the plane, and their parked car is what they'd offer now:
    //  out where we sat, never moved into it)
    if (p.hostId && host.id !== p.hostId) { coop?.session.seat(0, 0).catch(() => {}); leaveSeat(true); return }
    // (the hired pilot's plane stopped after its landing: said once)
    if (p.to === PILOT_SID) pilotRide()
    if (exitWanted && p.phase === 'seated' && host.speed <= 3) { leaveSeat(); return }
    const sp = host.seats.find((s) => s.seat === p.spot.seat) ?? p.spot
    p.spot = sp
    // (the car as drawn is another object now — DRIVE: it changed hands, its new driver's copy of it: sat in that one)
    if (p.phase === 'seated' && sittingIn !== host.car.root) { sitAt(hero, host.car, sp); sittingIn = host.car.root }
    seatWorld(host.car, sp, passengerAt)
    passengerCar.copy(host.car.root.position)
    passengerSim.heading = headingOf(host.car.root)
    passengerSim.speed += (host.speed - passengerSim.speed) * Math.min(1, dt * 6)
  }
  /** (a passenger) sat in a plane in the air — more than 6 m over the ground, moving */
  const inAir = () => { const h = passenger ? passengerHost() : null; return !!h && h.id === 'kestrel' && h.speed > 3 && passengerAt.y - map.height(passengerAt.x, passengerAt.z) > 6 }
  /** F sat in their car: out by our door (stopped); `forced` — put out (their car went, the server said): out now. */
  const leaveSeat = (forced = false) => {
    const p = passenger
    if (!p || (!coop && p.to !== PILOT_SID)) return
    if (p.phase === 'out') return
    if ((p.phase === 'walk' || p.phase === 'in') && !forced) return
    const host = passengerHost()
    // (IN ANOTHER'S PLANE IN FLIGHT: a parachute — out; without one, nobody gets out: ridden down)
    // (in the air: out with a parachute — without one, sat on: out once it has landed and stopped, the press kept)
    if (!forced && host && p.phase === 'seated' && inAir()) {
      if ((journal.chutes ?? 0) > 0) { jumpFromSeat(host); return }
      if (!exitWanted) toast(`No parachute — you stay aboard, out once it has landed. A parachute: ${CHUTE_BUY.price} ◆ at an airstrip`, 4200)
      exitWanted = true; return
    }
    // (moving: out as soon as it slows — GTA's: the press is kept, not refused)
    if (!forced && host && host.speed > 3) { if (!exitWanted) toast(host.id === 'kestrel' ? 'Getting out once the plane has landed and stopped' : 'Getting out when the car slows'); exitWanted = true; return }
    exitWanted = false
    if (!forced) coop?.session.seat(0, 0).catch(() => {})
    p.move?.cancel()
    p.phase = 'out'
    const done = (x: number, z: number, h: number, y?: number) => {
      if (passenger === p) passenger = null
      cut = null
      hero.appear(x, z, h, undefined, y ?? passengerAt.y + 1.5)
      footCam()
    }
    if (host && hero.seated && (!p.hostId || host.id === p.hostId)) {
      const move = (p.move = new SeatMove(hero, host.car, p.spot, 'exit', surf, (at) => done(at?.x ?? hero.pos.x, at?.z ?? hero.pos.z, at?.heading ?? hero.heading, hero.pos.y + 1.5)))
      cut = () => move.step()
    } else {
      // (their car isn't drawn any more: out beside where we sat)
      const h = passengerSim.heading + Math.PI / 2
      done(passengerAt.x - Math.sin(h) * 1.4, passengerAt.z - Math.cos(h) * 1.4, passengerSim.heading)
    }
  }
  // ---- DRIVING ANOTHER PLAYER'S CAR (co-op — docs/BUGS_1215.md §3, 2026-12-16; the user: "every one can drive other car
  // in coop, we don't have that now but we need that feature"): AN EMPTY CAR — anyone may drive it, F at its driver's
  // door, no asking; A CAR WITH A DRIVER — a passenger may ASK TO SWITCH (Y): the driver's card, Y / N; yes — the two
  // change places. DRIVING IT NEVER MAKES IT YOURS: its paint, upgrades, damage and petrol are its owner's (handed over
  // with the car — Vehicle.handOver / swap, the `drive` message's keys); out of it, it's left standing where it is, its
  // owner's again. Your own car while another drives it isn't here (Vehicle.stow): X won't bring it.
  /** WE DRIVE ANOTHER'S CAR: whose (`owner` 0: they've gone — the car goes with them once we're out), how far it's got
   *  (`keys` asked for, `walk` to its door, `in` it, `back` left standing — drawn till its owner's is), our own car —
   *  left standing where we left it (drawn here, solid: `rc`), or out with another (`rc` null). */
  let borrow: { owner: number; name: string; phase: 'keys' | 'walk' | 'in' | 'back' | 'gone'; at: number; own: { id: string; paint: string | null; rc: RemoteCar | null; solid: RAPIER_NS.RigidBody | null } | null } | null = null
  /** ANOTHER DRIVES OUR CAR: who; `shown` once their copy of it is drawn here (ours hidden then — till then still drawn,
   *  nothing meeting it); `last` where it was last seen (the map; where it stands if their game is lost). */
  let lent: { to: number; shown: boolean; at: number; last: { p: [number, number, number]; q: [number, number, number, number] } | null } | null = null
  /** a passenger asked to drive our car (the card: Y / N) */
  let asked: { sid: number; name: string; at: number } | null = null
  /** (we drive another's car) its OWNER sat in it wants it back — no asking: handed over as soon as it stands */
  let ownerBack: { sid: number; at: number; told: boolean } | null = null
  /** we gave a passenger the wheel: who, the seat we take (theirs), what our car was — waiting for theirs to be drawn */
  let handing2: { to: number; seat: number; at: number } | null = null
  let askedAt = 0, lentCheckAt = 0, driveEpoch = -1
  /** (the passenger given the wheel) on our way from the seat to it — the seat's emptying is no "put out" */
  let swapping = false
  const nameOf = (sid: number) => coop?.session.remotes.get(sid)?.name ?? 'Your friend'
  /** the car we tell the others is ours (the ride): our own, wherever it stands */
  const rideCar = (): { id: string; paint: string } => borrow?.own ? { id: borrow.own.id, paint: borrow.own.paint ?? '' } : { id: car.id, paint: car.paint ?? '' }
  type Keys = { upgrades?: import('../gameplay/vehicle/upgrades').Upgrades; fuel?: number; dmg?: unknown; x?: number; y?: number; z?: number; q?: [number, number, number, number] }
  const readKeys = (s: string): Keys | null => {
    if (!s) return null
    try { const k = JSON.parse(s) as Keys; return k && typeof k === 'object' ? k : null } catch { return null }
  }
  const posed = (k: Keys | null): k is Keys & { x: number; y: number; z: number; q: [number, number, number, number] } =>
    !!k && [k.x, k.y, k.z].every((v) => typeof v === 'number' && Number.isFinite(v)) && Array.isArray(k.q) && k.q.length === 4 && k.q.every((v) => typeof v === 'number' && Number.isFinite(v))
  /** OUR OWN CAR LEFT STANDING (we drive another's): drawn where it is — its paint, its dents — and solid. */
  const standOwn = async (id: string, paint: string | null, p: [number, number, number], q: [number, number, number, number], dmg: DamageLog | null) => {
    const rc = new RemoteCar(map, atmos, shadow, env.farGrid)
    rc.damageOn = !!car.damage
    await rc.setCar(id, paint ?? loadSettings().paints[id] ?? factoryPaint(id))
    if (dmg && rc.damage) rc.damage.replay(dmg)
    scene.add(rc.root, rc.shadow)
    rc.pose(p, q, 0, 0)
    rc.root.userData.on = true
    let solid: RAPIER_NS.RigidBody | null = null
    if (rc.shape) {
      const pw = physics.pw, R = pw.R
      solid = pw.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(p[0], p[1], p[2]).setRotation({ x: q[0], y: q[1], z: q[2], w: q[3] }))
      for (const d of carSolid(R, rc.shape)) pw.world.createCollider(d, solid)
    }
    return { rc, solid }
  }
  const dropOwn = (o: { rc: RemoteCar | null; solid: RAPIER_NS.RigidBody | null }) => {
    if (o.solid) physics.pw.world.removeRigidBody(o.solid)
    o.solid = null
    if (o.rc) { scene.remove(o.rc.root, o.rc.shadow); o.rc.dispose() }
    o.rc = null
  }
  /** our own car's damage, wherever it is (the one driven, or as it was left) */
  const ownLog = (id: string): DamageLog | null => {
    if (car.id === id && !car.foreign) return car.damage?.log() ?? null
    const d = car.dented.get(id)
    return d ? { told: d.told, engine: d.engine, burn: d.burn } : null
  }
  /** (a car just made — Vehicle.swap: its body new, live — or one just put somewhere) standing there: live till it settles */
  const standCar = () => { if (car.parked) car.unpark(); car.park() }
  /** (the others draw the car we drive now whole, then its blows as they're told again — tellDamage, the next frame) */
  const dentsAfresh = () => coop?.session.dent(0, 0, 0, 0, 0, 0, 0, 'repair')
  /** ANOTHER'S CAR MADE OURS TO DRIVE (their keys): our own left standing where it is (or out with another), the car we
   *  drive made theirs — its model, paint, upgrades, petrol, damage — and stood where theirs was. */
  const takeOver = async (owner: number, carId: string, paint: string, k: Keys & { x: number; y: number; z: number; q: [number, number, number, number] }): Promise<boolean> => {
    const own: NonNullable<NonNullable<typeof borrow>['own']> = borrow?.own ?? { id: car.id, paint: car.paint, rc: null, solid: null }
    if (!borrow?.own && !car.stowed && car.sim) {
      const p = car.root.position, q = car.root.quaternion
      const o = await standOwn(car.id, car.paint, [p.x, p.y, p.z], [q.x, q.y, q.z, q.w], car.damage?.log() ?? null)
      own.rc = o.rc; own.solid = o.solid
    }
    try {
      const f: Foreign = { upgrades: k.upgrades, fuel: typeof k.fuel === 'number' ? k.fuel : 1, dmg: cleanDamageLog(k.dmg) }
      await car.swap(carId || 'offroader', paint || null, f)
    } catch (e) {
      console.warn('their car', e)
      if (!borrow?.own) dropOwn(own)
      return false
    }
    // (theirs as drawn from their poses: not here while ours is — Remotes.hideCar)
    coop?.remotes.hideCar(owner, 'parked', 8000)
    car.setPose(k.x, k.y, k.z, k.q)
    standCar()
    dentsAfresh()
    if (borrow) borrow.own = own
    return true
  }
  /** BACK IN OUR OWN CAR's model (out of another's): where we left it standing — or, out with another, not here. */
  const ownAgain = async (own: NonNullable<NonNullable<typeof borrow>['own']>) => {
    car.stow(true)
    for (let i = 0; i < 3; i++) {
      try { await car.swap(own.id, own.paint, null); break } catch (e) { console.warn('our car', e); await new Promise((r) => setTimeout(r, 600)) }
    }
    if (own.rc) {
      const p = own.rc.root.position, q = own.rc.root.quaternion
      car.setPose(p.x, p.y, p.z, [q.x, q.y, q.z, q.w])
      standCar()
    } else if (lent) car.stow(true)
    dropOwn(own)
    dentsAfresh()
  }
  /** On foot by another player's EMPTY car: its driver's door within reach — whose, how far. */
  const emptyNear = (): { sid: number; name: string; d: number } | null => {
    if (!coop || !onFoot || passenger || borrow || handing2 || cut || hero.state !== 'move') return null
    const e = coop.remotes.emptyCars(hero.pos.x, hero.pos.z, 3.2)[0]
    return e ? { sid: e.sid, name: nameOf(e.sid), d: e.door } : null
  }
  /** F at another's empty car's driver's door: theirs to drive — their game hands us the keys. */
  const takeCar = async (sid: number) => {
    const S = coop?.session
    if (!S || borrow || handing2 || !car.sim) return
    if (car.id === WRECKER) { toast('Take the wrecker back to its garage first — F by your own car'); return }
    if (trailer?.hitched) { toast('Unhitch your trailer first'); return }
    if (winch.attached) { toast('Unhook the winch first'); return }
    const name = nameOf(sid)
    borrow = { owner: sid, name, phase: 'keys', at: performance.now(), own: null }
    try { await S.drive(sid, DRIVE.TAKE) } catch (e) {
      if (borrow?.owner === sid && borrow.phase === 'keys') borrow = null
      toast((e instanceof Error && e.message) || `Can't take ${name}'s car`, 3000); return
    }
  }
  /** THEIR KEYS (the owner's game): the car ours to drive — made so, then walked to and got in. */
  const keysIn = async (e: Extract<Ev, { t: 'drive' }>) => {
    const b = borrow, k = readKeys(e.data)
    if (!b || b.owner !== e.sid || b.phase !== 'keys') return
    if (!posed(k) || !(await takeOver(e.sid, e.car, e.paint, k))) {
      coop?.session.drive(e.sid, DRIVE.BACK).catch(() => {})
      if (borrow === b) borrow = null
      toast(`Couldn't take ${b.name}'s car — try again`, 3000); return
    }
    if (borrow !== b) return
    b.phase = 'walk'; b.at = performance.now()
    lastPos.copy(car.pos)
    toast(`${b.name}'s car — drive it, it stays theirs. Out of it: left where it stands, theirs again`, 4200)
    getIn(true, true)
  }
  /** OUT OF ANOTHER'S CAR: left standing where it is — told to its owner with its petrol and damage; ours again once
   *  theirs is drawn here (till then it stands here, nothing meeting it). */
  const giveBack = () => {
    const S = coop?.session, b = borrow
    if (!S || !b || (b.phase !== 'in' && b.phase !== 'walk')) return
    car.park()
    const k = car.handOver()
    S.drive(b.owner, DRIVE.BACK, car.id, car.paint ?? '', JSON.stringify(k)).catch(() => {})
    b.phase = 'back'; b.at = performance.now()
    car.stow(true, true)
    if (b.owner && S.remotes.has(b.owner)) toast(`${b.name}'s car is left here — theirs again`, 2600)
  }
  const finishBack = async () => {
    const b = borrow
    if (!b || b.phase !== 'back') return
    b.phase = 'gone'
    if (b.own) await ownAgain(b.own)
    if (borrow === b) borrow = null
    if (!b.owner || !coop?.session.remotes.has(b.owner)) toast(`${b.name} has left — their car went with them`, 3200)
  }
  /** (the owner) can our car be lent now — null: yes; else why not (told to the one who asked) */
  const lendNot = (): string | null => {
    if (borrow?.own) return borrow.own.rc ? null : 'it is out with someone'
    if (!car.sim || !car.model || car.stowed) return 'not now'
    if (!onFoot && !flying && !riding && !passenger) return 'they are in it'
    if (garage) return 'it is in a garage'
    if (car.id === WRECKER) return 'it is a wrecker'
    if (trailer?.hitched) return 'a trailer is hitched to it'
    if (winch.attached) return 'its winch is hooked'
    if (doorClip && performance.now() - doorClipAt < 4000) return 'they are getting in'
    return null
  }
  /** ANOTHER TAKES OUR EMPTY CAR (their F at its door): the keys handed — its state, where it stands —, ours hidden
   *  once theirs is drawn. */
  const lendTo = (to: number) => {
    const S = coop?.session
    if (!S) return
    const why = lendNot()
    if (why) { S.drive(to, DRIVE.REFUSE, '', '', why).catch(() => {}); return }
    const o = borrow?.own
    let k: Keys, id: string, paint: string
    if (o?.rc) {
      const p = o.rc.root.position, q = o.rc.root.quaternion
      k = { upgrades: journal.upgrades?.[o.id], fuel: fuelLevels[o.id] ?? 1, dmg: ownLog(o.id), x: p.x, y: p.y, z: p.z, q: [q.x, q.y, q.z, q.w] }
      id = o.id; paint = o.paint ?? ''
    } else {
      car.park()
      k = car.handOver(); id = car.id; paint = car.paint ?? ''
    }
    S.drive(to, DRIVE.KEYS, id, paint, JSON.stringify(k)).catch(() => {})
    lent = { to, shown: false, at: performance.now(), last: posed(k) ? { p: [k.x, k.y, k.z], q: k.q } : null }
    if (o) { if (o.solid) { physics.pw.world.removeRigidBody(o.solid); o.solid = null } } else car.stow(true, true)
    toast(`${nameOf(to)} is taking your car — it's still yours`, 3200)
  }
  /** OUR CAR BACK (its driver got out — or left the room, or never took it): where they left it, its petrol and damage. */
  const backIn = (e: Extract<Ev, { t: 'drive' }>) => {
    if (!lent) return
    const k = readKeys(e.data), at = posed(k) ? { p: [k.x, k.y, k.z] as [number, number, number], q: k.q } : lent.last
    const fuel = typeof k?.fuel === 'number' && Number.isFinite(k.fuel) ? Math.max(0, Math.min(1, k.fuel)) : null
    const dmg = k && 'dmg' in k ? cleanDamageLog(k.dmg) : undefined
    const who = nameOf(e.sid), was = lent.shown
    lent = null
    const o = borrow?.own
    if (o) {
      // (we drive another's: ours stood where they left it — drawn, solid)
      if (fuel !== null) fuelLevels[o.id] = fuel
      if (dmg !== undefined) { if (dmg) car.dented.set(o.id, dmg); else car.dented.delete(o.id) }
      dropOwn(o)
      if (at) void standOwn(o.id, o.paint, at.p, at.q, dmg ?? ownLog(o.id)).then((r) => { if (borrow?.own === o && !o.rc) { o.rc = r.rc; o.solid = r.solid } else dropOwn(r) })
    } else {
      car.stow(false)
      if (at && was) car.setPose(at.p[0], at.p[1], at.p[2], at.q)
      if (fuel !== null) car.fuel = fuel
      const dm = car.damage
      if (dm && dmg !== undefined) { dm.repair(); if (dmg) dm.replay(dmg); dm.retell() }
      car.park()
    }
    coop?.remotes.hideCar(e.sid, 'driven', 1500)
    if (was && at) { const d = Math.hypot(at.p[0] - hero.pos.x, at.p[2] - hero.pos.z); toast(`${who} left your car ${d < 1000 ? `${Math.round(d)} m` : `${(d / 1000).toFixed(1)} km`} away`, 3200) }
  }
  /** A PASSENGER ASKS TO DRIVE (Y sat in a friend's car — the driver says Y / N) */
  const askToDrive = () => {
    const p = passenger, S = coop?.session
    if (!p || !S || p.phase !== 'seated' || p.to === PILOT_SID || p.hostId === 'kestrel') return
    const k = coop!.remotes.kindOf(p.to)
    if (k !== Kind.Jeep && k !== Kind.E30) { toast('Nobody is at the wheel — get out and take it (F at its driver\'s door)', 3200); return }
    const own = lent?.to === p.to
    if (performance.now() - askedAt < 6000) { toast(own ? `Your car — ${nameOf(p.to)} hands it over as they stop` : `Asked — wait for ${nameOf(p.to)}'s answer`); return }
    askedAt = performance.now()
    // (OUR OWN CAR, another at its wheel: the wheel ours again, nobody asked — 2026-12-20, the user: "if you are the owner you
    //  can switch back to driver without asking"; theirs, the borrower's game, hands it over as soon as it stands)
    S.drive(p.to, DRIVE.ASK).then(() => toast(own ? (coop!.remotes.seatHost(p.to)?.speed ?? 0) > 1.2 ? `Your car back — as ${nameOf(p.to)} stops` : 'Your car back' : `Asked ${nameOf(p.to)} to let you drive`, 2600)).catch((e) => toast((e instanceof Error && e.message) || "Can't ask now", 2600))
  }
  /** (the driver) Y: the asker takes the wheel, we take their seat — the car stopped first */
  const letDrive = () => {
    const a = asked, S = coop?.session
    if (!a || !S) return
    if (Math.abs(car.speedKmh) > 4) { toast('Stop the car first'); return }
    const st = S.seats.get(a.sid)
    asked = null
    if (!st || st.to !== S.me.sid || onFoot || flying || riding || !car.sim) { toast(`${a.name} isn't in your car any more`); return }
    if (car.id === WRECKER) { toast('The wrecker stays with you'); S.drive(a.sid, DRIVE.NO, '', '', 'wrecker').catch(() => {}); return }
    car.park()
    const k = car.handOver()
    handing2 = { to: a.sid, seat: st.seat, at: performance.now() }
    car.stow(true, true)
    S.drive(a.sid, DRIVE.SWAP, car.id, car.paint ?? '', JSON.stringify(k)).catch((e) => {
      if (handing2?.to !== a.sid) return
      handing2 = null
      car.stow(false); car.unpark()
      toast((e instanceof Error && e.message) || "Couldn't hand over the wheel", 2600)
    })
  }
  const sayNo = () => { const a = asked; asked = null; if (a) coop?.session.drive(a.sid, DRIVE.NO).catch(() => {}) }
  /** (the driver who said yes) their copy of the car is drawn here: we're in it, at the seat they had */
  const finishHand = async () => {
    const h = handing2, S = coop?.session
    if (!h || !S) return
    handing2 = null
    const b = borrow
    if (b) { borrow = null; if (b.own) await ownAgain(b.own) }
    else { car.stow(true); lent = { to: h.to, shown: true, at: performance.now(), last: null } }
    const host = coop?.remotes.seatHost(h.to)
    onFoot = true; winch.keysOn = false; doorTo = car.doorOpen = 0
    if (host) {
      const spot = host.seats.find((s) => s.seat === h.seat) ?? host.seats[0]
      sitAt(hero, host.car, spot)
      passenger = { to: h.to, spot, phase: 'seated', move: null, hostId: host.id }
      cut = seatedCut
      chase.frame(9, 1.6); chase.snap()
      toast(lent?.to === h.to ? `${nameOf(h.to)} drives your car — Y to take the wheel back` : `${nameOf(h.to)} drives — you're in their seat. Y to ask for the wheel back`, 3400)
    } else {
      S.seat(0, 0).catch(() => {})
      const p = car.pos
      hero.appear(p.x + 2, p.z, hero.heading, undefined, p.y + 1.5)
      footCam()
    }
  }
  /** (the passenger who asked) yes: the car ours to drive — at once from our seat to the wheel */
  const swapIn = async (e: Extract<Ev, { t: 'drive' }>) => {
    swapping = true
    try { await swapIn2(e) } finally { swapping = false }
  }
  const swapIn2 = async (e: Extract<Ev, { t: 'drive' }>) => {
    const S = coop?.session, k = readKeys(e.data)
    if (!S || !posed(k)) return
    const mine = !S.drives.has(S.me.sid)
    const p = passenger
    if (mine) {
      // (our own car, back to us)
      lent = null
      car.stow(false)
      car.setPose(k.x, k.y, k.z, k.q)
      if (typeof k.fuel === 'number') car.fuel = Math.max(0, Math.min(1, k.fuel))
      const dm = car.damage, dmg = cleanDamageLog(k.dmg)
      if (dm) { dm.repair(); if (dmg) dm.replay(dmg); dm.retell() }
      coop?.remotes.hideCar(e.sid, 'driven', 8000)
    } else {
      const owner = S.drives.get(S.me.sid)!.owner
      borrow = { owner, name: nameOf(owner), phase: 'keys', at: performance.now(), own: borrow?.own ?? null }
      if (!(await takeOver(e.sid, e.car, e.paint, k))) { giveBackNow(); return }
      coop?.remotes.hideCar(e.sid, 'driven', 8000)
      borrow.phase = 'in'
    }
    // (out of our seat into the driver's, at once)
    if (p) p.move?.cancel()
    if (passenger === p) passenger = null
    cut = null; exitWanted = false
    hero.unseat()
    onFoot = false
    car.unpark(); winch.keysOn = true
    seatDriver()
    chase.frame(9, 1.6); chase.snap()
    lastPos.copy(car.pos)
    toast(mine ? 'Your car again — you drive' : `Driving ${nameOf(borrow?.owner ?? 0)}'s car — it stays theirs`, 3200)
  }
  /** (a car of another's we can't drive on — its model failed, a reconnect): handed back where it is, at once */
  const giveBackNow = () => {
    const b = borrow, S = coop?.session
    if (!b) return
    if (S && b.phase !== 'back' && b.phase !== 'gone') S.drive(b.owner, DRIVE.BACK, car.id, car.paint ?? '', JSON.stringify(car.handOver())).catch(() => {})
    b.phase = 'back'
    if (!onFoot) {
      const p = car.pos, h = car.sim?.heading ?? 0
      hero.appear(p.x - Math.cos(h) * 2, p.z + Math.sin(h) * 2, h, undefined, p.y + 1.5); onFoot = true; footCam()
    }
    void finishBack()
  }
  /** what the `drive` messages say to us */
  const driveHeard = (e: Extract<Ev, { t: 'drive' }>) => {
    const S = coop?.session
    if (!S) return
    const me = S.me.sid
    if (e.state === DRIVE.KEYS && e.to === me) void keysIn(e)
    else if (e.state === DRIVE.REFUSE && e.to === me && borrow && borrow.owner === e.sid && borrow.phase === 'keys') { borrow = null; toast(`${nameOf(e.sid)}'s car can't be taken now${e.data ? ` — ${e.data}` : ''}`, 3000) }
    else if (e.state === DRIVE.TAKE && e.to === me && e.sid !== me) lendTo(e.sid)
    else if (e.state === DRIVE.BACK && e.to === me && e.sid !== me) backIn(e)
    else if (e.state === DRIVE.ASK && e.to === me) {
      if (onFoot || !car.sim) { S.drive(e.sid, DRIVE.NO).catch(() => {}); return }
      // (the car's OWNER asks — sat in their own car we drive: theirs, no card; handed over once it stands — driveWatch)
      if (borrow?.owner === e.sid && borrow.phase === 'in') { ownerBack = { sid: e.sid, at: performance.now(), told: false }; asked = null; return }
      asked = { sid: e.sid, name: nameOf(e.sid), at: performance.now() }; driveTxt = ''
      audio.chime()
    } else if (e.state === DRIVE.NO && e.to === me) toast(`${nameOf(e.sid)} keeps the wheel`, 2600)
    else if (e.state === DRIVE.SWAP && e.to === me) void swapIn(e)
    else if (e.state === DRIVE.IS) {
      if (e.sid === me && borrow) { borrow.owner = e.to; if (e.to) borrow.name = nameOf(e.to) }
      if (e.to === me && e.sid !== me && !lent) { lent = { to: e.sid, shown: true, at: performance.now(), last: null }; car.stow(true) }
    }
  }
  // (the card: a passenger asks to drive — Y lets them, N keeps the wheel)
  const driveCard = document.createElement('div'), dcAskWho = document.createElement('em'), dcAskLine = document.createElement('span'), dcAskActs = document.createElement('div')
  driveCard.className = 'oth-event offer oth-pump oth-solo'
  { const t = document.createElement('b'); t.textContent = 'Co-op'; dcAskActs.className = 'oth-event-acts'; driveCard.append(t, dcAskWho, dcAskLine, dcAskActs) }
  document.body.append(driveCard)
  let driveTxt = ''
  {
    const yes = document.createElement('button'), no = document.createElement('button')
    yes.className = 'yes'; yes.innerHTML = '<kbd>Y</kbd>Let them drive'; no.innerHTML = '<kbd>N</kbd>Keep the wheel'
    yes.addEventListener('click', (e) => { e.stopPropagation(); letDrive() })
    no.addEventListener('click', (e) => { e.stopPropagation(); sayNo() })
    for (const b of [yes, no]) b.addEventListener('pointerdown', (e) => e.stopPropagation())
    dcAskActs.append(yes, no)
  }
  window.addEventListener('keydown', (e) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement)?.tagName === 'INPUT') return
    // (an event's offer card up: its Y / N first — a passenger's Y went to "may I drive?" and a race offer could never
    // be taken from a seat (2026-12-16, eventplay.mjs); the swap's own buttons still take a click, Y asks again after)
    if (coopEvents?.offering) return
    if (asked && !pause && !passenger && (e.code === 'KeyY' || e.code === 'KeyN')) { e.stopImmediatePropagation(); e.preventDefault(); if (e.code === 'KeyY') letDrive(); else sayNo(); return }
    if (e.code === 'KeyY' && passenger?.phase === 'seated' && passenger.to !== PILOT_SID && passenger.hostId !== 'kestrel' && !pause) { e.stopImmediatePropagation(); askToDrive() }
  }, true)
  /** Every frame: the cars changing hands. */
  const driveWatch = () => {
    const S = coop && !coop.session.closed ? coop.session : null
    const now = performance.now()
    if (!S) {
      // (out of the room: another's car we drove gone with it, ours back where it was)
      if (borrow && borrow.phase !== 'gone') giveBackNow()
      if (lent) { lent = null; car.stow(false); car.park() }
      asked = null; handing2 = null; ownerBack = null
      driveCard.classList.remove('on')
      return
    }
    // (A RECONNECT: a new number — the car we drove went back to its owner as we dropped; ours, lent, told again by
    //  the server — not told in 3 s, it was left while we were away: where it was last seen)
    if (driveEpoch !== S.epoch) {
      if (driveEpoch >= 0) {
        if (borrow && borrow.phase !== 'gone') { borrow.phase = 'back'; giveBackNow() }
        asked = null
        if (handing2) { handing2 = null; car.stow(false); car.unpark() }
        if (lent) lentCheckAt = now + 3000
      }
      driveEpoch = S.epoch
    }
    if (lent && lentCheckAt && now > lentCheckAt) {
      lentCheckAt = 0
      if (!S.driverOf(S.me.sid)) { const l = lent.last; lent = null; car.stow(false); if (l) car.setPose(l.p[0], l.p[1], l.p[2], l.q); car.park() }
    }
    if (borrow) {
      const b = borrow
      if (b.phase === 'keys' && now - b.at > 7000) { S.drive(b.owner, DRIVE.BACK).catch(() => {}); borrow = null; toast(`${b.name}'s car can't be taken now`, 2600) }
      else if (b.phase === 'walk') { if (!onFoot) { b.phase = 'in'; b.at = now } else if (!cut && hero.state === 'move' && now - b.at > 1200) giveBack() }
      else if (b.phase === 'in' && onFoot && !cut && !handing2 && hero.state === 'move') giveBack()
      else if (b.phase === 'back') {
        // (theirs drawn here now where ours stands — or not coming: they've gone, or 3 s)
        const tp = b.owner ? coop!.remotes.carPose(b.owner) : null
        if (!b.owner || !S.remotes.has(b.owner) || now - b.at > 3000 || (tp && Math.hypot(tp.p[0] - car.pos.x, tp.p[2] - car.pos.z) < 3)) void finishBack()
      }
      // (our own car where we left it: solid near us only — as the others' are)
      const o = borrow?.own
      if (o?.rc && o.solid && Math.hypot(o.rc.root.position.x - ride.pos.x, o.rc.root.position.z - ride.pos.z) > 400) { physics.pw.world.removeRigidBody(o.solid); o.solid = null }
    }
    if (lent) {
      const d = S.driverOf(S.me.sid)
      if (d && d !== lent.to) lent.to = d
      if (!lent.shown && (coop!.remotes.carShown(lent.to) || now - lent.at > 8000)) {
        lent.shown = true
        const o = borrow?.own
        if (o) dropOwn(o); else car.stow(true)
      }
      const cp = coop!.remotes.carPose(lent.to)
      if (cp && lent.shown) lent.last = { p: cp.p, q: cp.q }
    }
    if (handing2) {
      const k = coop!.remotes.kindOf(handing2.to)
      if (((k === Kind.Jeep || k === Kind.E30) && coop!.remotes.carShown(handing2.to)) || now - handing2.at > 6000) void finishHand()
    }
    // (the card: asked to give up the wheel — gone after 20 s, or once they're out)
    if (ownerBack) {
      const ob = ownerBack
      if (!borrow || borrow.owner !== ob.sid || borrow.phase !== 'in' || onFoot || S.seats.get(ob.sid)?.to !== S.me.sid) ownerBack = null
      else if (!handing2 && Math.abs(car.speedKmh) <= 4) { ownerBack = null; asked = { sid: ob.sid, name: nameOf(ob.sid), at: now }; letDrive() }
      else if (!ob.told) { ob.told = true; toast(`${nameOf(ob.sid)} wants their car back — stop and it's theirs`, 3200) }
    }
    if (asked && (now - asked.at > 20000 || S.seats.get(asked.sid)?.to !== S.me.sid || onFoot)) { if (now - asked.at > 20000) sayNo(); else asked = null }
    const on = !!asked && !pause && !mapView.isOpen && !behindTitle
    driveCard.classList.toggle('on', on)
    if (!on) { driveTxt = ''; return }
    const moving = Math.abs(car.speedKmh) > 4, key = `${asked!.sid}|${moving}`
    if (key === driveTxt) return
    driveTxt = key
    dcAskWho.textContent = `${asked!.name} asks to drive`
    dcAskLine.textContent = moving ? 'Stop the car, then let them — you take their seat.' : 'Let them drive — you take their seat. It stays your car.'
  }
  /** F: out of a passenger seat; else into another's car by it (nearer than ours) — else ours (getIn), or out of ours. */
  const pressF = () => {
    if (passenger) { leaveSeat(); return }
    if (climb) { if (climb.atTop && !camHold) climb.down(); return }
    if (onFoot) {
      const t = towerNear()
      if (t) { startClimb(t); return }
      if (pilotNear()) { pilotTalk = !pilotTalk; pilotTxt = ''; return }
      if (pilotRideNear()) { if (!pilotBusy) { pilotBusy = true; void pilotBoard().finally(() => { pilotBusy = false }) } return }
      // (ANOTHER'S EMPTY CAR, at its driver's door — nearer than ours: theirs to drive)
      { const en = emptyNear(); if (en && en.d < ownDoorD() - 0.3) { void takeCar(en.sid); return } }
      const o = otherCarNear()
      // (a friend's car first — unless a wrecker's door (a garage's, or our own car's while we drive one) is nearer)
      const wk = wrecker.action() ? wrecker.doorD() : Infinity
      if (o && friendFirst(o.d) && !(wk < o.d) && boardOther(o.sid)) return
      // (THE WRECKER — Wrecker.ts: a garage's, by its door; or, driving one, our own car by its door — nearer than the car
      //  we have now: taken, then climbed into)
      if (wrecker.action() && wrecker.doorD() < ownDoorD()) {
        if (lent || borrow) { toast(lent ? `Your car is out with ${nameOf(lent.to)} — the wrecker once it's back` : 'Not now', 3000); return }
        if (wrecker.nearOwn()) void wrecker.back(getIn)
        else { const b = wrecker.near(); if (b) void wrecker.take(b, getIn) }
        return
      }
      getIn()
    } else getOut()
  }

  const actionNow = (): string | null => {
    if (passenger) return passenger.phase === 'seated' && passengerSim.speed < 3 ? 'Get out' : passenger.phase === 'seated' && inAir() && (journal.chutes ?? 0) > 0 ? 'Jump' : null
    if (climb) return climb.atTop && !camHold ? 'Climb down' : null
    if (cut || !car.sim || !driving) return null
    if (onFoot) {
      if (hero.state !== 'move') return null
      { const t = towerNear(); if (t) return `Climb ${t.name}` }
      if (pilotNear()) return 'Talk to the pilot'
      if (pilotRideNear()) return 'Ride with the pilot'
      { const en = emptyNear(); if (en && en.d < ownDoorD() - 0.3) return `Drive ${en.name}'s car` }
      { const o = otherCarNear(), wk = wrecker.action() ? wrecker.doorD() : Infinity; if (o && friendFirst(o.d) && !(wk < o.d)) return `Ride with ${o.name}` }
      if (fallenNear()) return 'Get on'
      if (plane.canBoard(hero.pos)) return 'Fly the Kestrel'
      { const w = wrecker.action(); if (w && wrecker.doorD() < ownDoorD()) return w }
      for (const b of twos) if (b.parkedAt && Math.hypot(b.parkedAt.x - hero.pos.x, b.parkedAt.z - hero.pos.z) < 2.3) return 'Get on'
      if (car.stowed) return null
      const d = car.driverDoor
      const at = d ? toWorld(new GFX.Vector3(d.hinge.x - 0.4, d.hinge.y, d.hinge.z + d.length * 0.5)) : car.pos
      return Math.hypot(at.x - hero.pos.x, at.z - hero.pos.z) < (d ? 3.2 : 4.5) ? 'Get in' : null
    }
    if (riding) return two.speedKmh < 8 ? 'Get off' : null
    if (flying) return plane.canLeave ? 'Get out' : plane.sim.inWater && plane.sim.speed < 4 ? 'Swim ashore' : !plane.grounded && (journal.chutes ?? 0) > 0 ? 'Jump' : null
    return car.speedKmh < 5 ? 'Get out' : null
  }
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || !driving || pause) return
    // (F — GTA's: out of / into what's nearest. Which vehicle you have is chosen in the GARAGE — 2026-11-05, the user)
    if (e.code === 'KeyF') pressF()
    if (e.code === 'KeyR' && riding) two.reset()
    if (e.code === 'KeyR' && flying) plane.reset()
    // (H: call the companion — to you on foot, into your car when you're stopped; J / U: a punch / a kick — the enemy's game)
    if (e.code === 'KeyH') companion?.call()
    if (e.code === 'KeyJ' && onFoot && !cut && !arsenal.current) companion?.attack('punch')
    if (e.code === 'KeyU' && onFoot && !cut && !arsenal.current) companion?.attack('kick')
    // (4: the transfer case's LOW RANGE, "4L" — 2026-12-03: the drivetrain had it, and its lever in the cockpit, but no key)
    if (e.code === 'Digit4' && !onFoot && !riding && !flying && !passenger && !cut) toggleLowRange()
  })
  /** Low range in or out (only near a stop; a part-time 4WD's centre locked with it — Drivetrain.toggleLow). */
  function toggleLowRange(): void {
    const D = car.sim?.drivetrain
    if (!D || D.R.drive.low <= 1) { toast('This car has no low range', 1800); return }
    if (!D.toggleLow(car.sim.speed)) { toast('Slow to a stop for low range', 1800); return }
    toast(D.lowRange ? `LOW RANGE · ${D.R.drive.low.toFixed(2)} : 1` : 'HIGH RANGE', 1800)
  }
  /** Your car's PASSENGER seat (the companion's): the driver's mirrored across the car — his hips (car space) and the
   *  spot outside its door (world). */
  const yourBox = { x: 0, z: 0, hx: 1, hz: 2.2, yaw: 0 }, carBox = { x: 0, z: 0, hx: 1, hz: 2.2, yaw: 0 }
  const STILL = { x: 0, y: 0, z: 0 }
  // (no fights — features.ts: an "enemy" asked for, by an old setting or the URL, is no companion at all)
  const companionKind = (v: string | null | undefined): CompanionKind | null => (v === 'enemy' ? (WEAPONS_ON ? 'enemy' : null) : v === 'friend' || v === '1' ? 'friend' : null)
  /** The companion as the setting says: made, changed (friend ↔ enemy) or sent away. Never in a co-op world. */
  const setCompanion = (kind: CompanionKind | null) => {
    if (!kind || coop || coopWorld) { companion?.dispose(); companion = null; return }
    if (companion) { companion.setKind(kind); return }
    companion = new Companion({
      onFoot: () => onFoot,
      riding: () => riding,
      playing: () => driving && !pause,
      pos: () => ride.pos,
      heading: () => ride.heading,
      speed: () => Math.abs(ride.speedKmh) / 3.6,
      // (in the plane: no car of yours — your parked one is not where you are: 2026-12-03, he sat in it as you flew)
      car: () => (car.sim && !flying ? { id: car.id, root: car.root } : null),
      // (your vehicle's passenger seats — the same as a co-op passenger is given: the plane's while you're in it)
      seats: () => {
        if (onFoot || riding) return null
        if (flying) return plane.ready ? { car: { root: plane.root, setDoor: (k: number, v: number) => plane.setDoor(k, v) }, seats: plane.seats(), speed: plane.sim.speed, id: 'kestrel', plane: true, grounded: plane.grounded } : null
        if (!car.sim || !car.model) return null
        return { car: { root: car.root, setDoor: (k: number, v: number) => car.setDoor(k, v) }, seats: seatsOf(car.model, vehicleDef(car.id).seatHip), speed: Math.abs(car.speedKmh) / 3.6, id: car.id, plane: false, grounded: true }
      },
      toast: (m) => toast(m),
      jolt: (k, x, y, z) => jolt(k, x, y, z),
      you: () => hero,
      // (your vehicle's own box: the car's body about its root, turned as it stands; the bike a man's width)
      box: () => {
        const o = yourBox, h = ride.heading
        if (riding) { o.x = ride.pos.x; o.z = ride.pos.z; o.hx = 0.4; o.hz = 1.0 }
        else if (flying) { o.x = plane.pos.x; o.z = plane.pos.z; o.hx = 1.4; o.hz = 3.9 }
        else { const b = car.bodyBox, c = Math.cos(h), s = Math.sin(h); o.x = car.pos.x + c * b.cx + s * b.cz; o.z = car.pos.z - s * b.cx + c * b.cz; o.hx = b.hx; o.hz = b.hz }
        o.yaw = h
        return o
      },
      // (your CAR's body, wherever you are — parked while you fly: he's put out of it, never left stuck inside)
      carBox: () => {
        if (!car.sim) return null
        const o = carBox, b = car.bodyBox, h = car.sim.heading, c = Math.cos(h), s = Math.sin(h)
        o.x = car.pos.x + c * b.cx + s * b.cz; o.z = car.pos.z - s * b.cx + c * b.cz; o.hx = b.hx; o.hz = b.hz; o.yaw = h
        return o
      },
      // (rammed, pushed: the body shoved on — a ram's a little up too, and spun about its height — by its own mass;
      //  a ram on the car: where it lands, for the damage — Vehicle.hitHint)
      shove: (dx, dz, dv, spin, at, by) => {
        const b = onFoot ? null : (ride.body as RapierBody | undefined)
        if (!b) return
        const m = b.mass()
        if (at && !riding) car.hitHint(at.x, at.y, at.z, by ?? null)
        // (a ram: the blow where his car met it — off its middle, it turns the car as such a blow does; a third of
        //  the way from its centre of mass's height to there: it does not stand it on its nose)
        if (at) { const c = b.worldCom(); b.applyImpulseAtPoint({ x: dx * dv * m, y: 0.06 * dv * m, z: dz * dv * m }, { x: at.x, y: c.y + (at.y - c.y) * 0.3, z: at.z }, true) }
        else b.applyImpulse({ x: dx * dv * m, y: 0, z: dz * dv * m }, true)
        if (spin) b.applyTorqueImpulse({ x: 0, y: spin * m * 1.5, z: 0 }, true)
      },
      // (his car on a body that is not what you're on — your parked car: live again for it, the blow placed there for
      //  its damage; anything else that can move: pushed)
      knock: (b, dx, dz, dv, at, by) => {
        if (car.sim && b.handle === car.sim.body.handle) { car.knocked(); car.hitHint(at.x, at.y, at.z, by) }
        if (!b.isDynamic()) return
        const m = b.mass(), c = b.worldCom()
        b.applyImpulseAtPoint({ x: dx * dv * m, y: 0.06 * dv * m, z: dz * dv * m }, { x: at.x, y: c.y + (at.y - c.y) * 0.3, z: at.z }, true)
      },
      vel: () => { const b = onFoot ? null : (ride.body as { linvel(): { x: number; y: number; z: number } } | undefined); return b ? b.linvel() : STILL },
      body: () => (onFoot ? null : ((ride.body as RapierBody | undefined) ?? null)),
    }, scene, map, physics, atmos, shadow, env.farGrid, charUrl, fightUrl, kind, planeClipsUrl, chuteClipsUrl)
  }
  setCompanion(companionKind(q.get('companion')))
  // THE WEAPONS (Weapons.ts — docs/WEAPONS.md): what you've found, the one in your hands; `?weapons=all` has them all
  // for a test — nothing of it kept
  const arsenal = new Arsenal({
    onFoot: () => onFoot && !cut,
    playing: () => driving && !pause,
    // (co-op: the others on foot — a hit goes to the server; solo: the enemy)
    targets: () => (coop && !coop.session.closed ? coop.remotes.targets(hero.pos) : companion?.targets() ?? []),
    shot: (w, from, dir) => coop?.session.shot(w, from, dir),
    armed: (id) => coop?.session.arm(id ?? 'fists'),
    kick: (up, side) => { if (fpp) { look.pitch = Math.max(-1.2, Math.min(1.5, look.pitch + up)); look.footYaw += side } else chase.kick(up, side) },
    fpp: () => fpp && onFoot && !cut,
    lookYaw: () => look.footYaw,
    lookPitch: () => look.pitch,
    eye: () => fppOff,
    toast: (m) => toast(m),
    // (where a bullet stops: the dust it knocks out of the ground, the rock, the tree)
    impact: (x, y, z, who) => dust.puff(x, y, z, 0.22, who ? 2 : 4, who ? HIT_DUST : SHOT_DUST),
    // (a round that stops on a car — yours, his: Damage.ts)
    struck: (body, x, y, z, dx, dy, dz) => {
      if (car.sim && body === car.sim.body.handle) car.shot(x, y, z, dx, dy, dz)
      else if (companion?.carBody?.handle === body) companion.carBlow(x, y, z, dx, dy, dz, 0, true)
    },
    // (nothing in the hands: the phone's FIRE / AIM are a punch and a kick — the enemy's game)
    fists: (what) => { if (onFoot && !cut) companion?.attack(what === 'fire' ? 'punch' : 'kick') },
    fistsOn: () => companion?.kind === 'enemy',
  }, hero, camera, scene, map, physics, atmos, shadow, env.farGrid, saving && q.get('weapons') !== 'all')
  if (WEAPONS_ON && q.get('weaponsites') !== '0') pickups = new Pickups(arsenal, {
    onFoot: () => onFoot && !cut,
    pos: () => ride.pos,
    toast: (m, ms) => toast(m, ms),
    surface: (x, z) => physics.surface(x, z, map.height(x, z), map.height(x, z) + 8),
  }, world.landmarks.list, map.meta.spawn, map.half, world.id, scene, atmos, shadow, env.farGrid, saving && q.get('weapons') !== 'all')
  if (WEAPONS_ON && q.get('weapons') === 'all') {
    for (const id of ['pistol', 'ak47', 'sniper'] as WeaponId[]) arsenal.give(id)
  }
  const landH = (x: number, z: number): number => map.height(x, z)
  /** A JOLT felt — a ram, a blow that lands, a bolt (Companion.ts, Weapons.ts): the view shaken by k (0 … 1) — the chase
   *  camera's own shake; first person's a kick of the view that comes back — and the dust knocked up where it was. */
  let fppJolt = 0, fppJoltT = 0
  const jolt = (k: number, x: number, y: number, z: number) => {
    chase.shake(k)
    fppJolt = Math.max(fppJolt, k)
    if (k > 0.2) dust.puff(x, y, z, 0.5 + k, Math.round(3 + k * 6), SHOT_DUST)
  }
  const HIT_DUST: [number, number, number] = [0.42, 0.2, 0.17], SHOT_DUST: [number, number, number] = [0.5, 0.46, 0.4]
  // ------------------------------------------------------------------------------------------ car damage (Damage.ts)
  // YOUR CAR'S CRASH: felt — the view jolts by how hard, the thud —, and when it was against the companion's car (or
  // his ram on you) his car takes the same blow, the other way
  car.onCrash = (c) => {
    const k = Math.min(1, c.dv / 14)
    // (his ram has given its own jolt)
    if (!onFoot && !riding && !flying && !(companion && performance.now() / 1000 - companion.rammedAt < 0.15)) jolt(Math.max(0.25, k), c.x, c.y, c.z)
    audio.impact('crash', k)
    const his = companion?.carBody
    if (companion && his && (c.other?.handle === his.handle || performance.now() / 1000 - companion.rammedAt < 0.15)) companion.carBlow(c.x, c.y, c.z, -c.dx, -c.dy, -c.dz, c.dv)
  }
  /** THROWN OUT of your car as it goes up: on the ground beside it, down. */
  const blownOut = () => {
    if (onFoot || riding || flying || cut || !car.sim) return
    car.park()
    winch.keysOn = false
    const p = car.pos, h = car.sim.heading, half = car.half
    const at = besides(p.x, p.z, h, [[-(half.x + 1.8), 0], [half.x + 1.8, 0]], 0.4) ?? { x: p.x - Math.cos(h) * (half.x + 1.8), z: p.z + Math.sin(h) * (half.x + 1.8) }
    hero.appear(at.x, at.z, h, undefined, p.y + 1.5)
    onFoot = true
    footCam()
    hero.knockdown(2.4)
  }
  if (damageFx) damageFx.onEvent = (dm, e, x, y, z) => {
    const mine = dm === car.damage
    if (e.kind === 'glass' || e.kind === 'lamp') audio.impact('glass', e.kind === 'lamp' ? 0.4 : 0.9)
    else if (e.kind === 'tyre') audio.impact('crash', 0.5)
    else if (e.kind === 'explode') {
      // THE BLAST: heard and felt; who is in the car is thrown out of it; what stands near takes it — the other car,
      // you on foot, him on foot
      audio.impact('boom')
      jolt(1, x, y, z)
      const R = DAMAGE.explosion.radius, X = DAMAGE.explosion
      const near = (px: number, pz: number) => Math.max(0, 1 - Math.hypot(px - x, pz - z) / R)
      if (mine) {
        blownOut()
        // (the shell thrown up a little, turning)
        const b = car.sim?.body
        if (b && !car.parked) { const m = b.mass(); b.applyImpulse({ x: 0, y: m * 3.5, z: 0 }, true); b.applyTorqueImpulse({ x: m * 0.8, y: m * 0.5, z: 0 }, true) }
        const cp = companion?.carShown ? companion.car.root.position : null
        if (companion && cp && near(cp.x, cp.z) > 0) { const d = Math.hypot(cp.x - x, cp.z - z) || 1; companion.carBlow(x + (cp.x - x) * 0.6, y, z + (cp.z - z) * 0.6, (cp.x - x) / d, 0.1, (cp.z - z) / d, X.pushDv * near(cp.x, cp.z)) }
      } else {
        companion?.carBlown()
        // (your car beside his: shoved off — its own crash watch makes the dent of it)
        const k = near(car.pos.x, car.pos.z), b = car.sim?.body
        if (k > 0 && b && !car.parked) { const d = Math.hypot(car.pos.x - x, car.pos.z - z) || 1, m = b.mass(); b.applyImpulse({ x: ((car.pos.x - x) / d) * m * X.pushDv * k, y: m * 1.5 * k, z: ((car.pos.z - z) / d) * m * X.pushDv * k }, true) }
      }
      companion?.blast(x, z, R, X.hurt)
      if (onFoot) {
        const k = near(hero.pos.x, hero.pos.z)
        if (k > 0.15) { hero.knockdown(1.6 + k); if (companion?.kind === 'enemy') companion.yours = Math.max(1, companion.yours - X.hurt * k) }
      }
    }
    if (!mine) return
    // (2026-11-30, the user: "texts that lack meaning, shown at random" — every part's blow was said: "Axle bent" a few
    //  seconds into a new game. Now only what you must act on; the rest the speedometer's spanner shows, and "badly
    //  damaged — use a repair kit" is said once when it matters)
    const say = e.kind === 'dead' ? 'The engine is dead' : e.kind === 'fire' ? 'The engine is on fire — get out!'
      : e.kind === 'explode' ? 'The car is wrecked' : null
    if (say) toast(say, e.kind === 'fire' || e.kind === 'explode' ? 4200 : 3000)
  }
  const yourWheel = () => car.wheelPart, hisWheel = () => companion?.car.wheelPart ?? null
  let deadHint = 0
  let edgeHint = 0
  /** (the car badly hurt — said once till it's mended: a repair kit, or the tow) */
  let hurtSaid = false
  /** THE REPAIR KIT (2026-11-29 — the user: "when the car is damaged too much the user can buy a repair kit and use
   *  it"): the wheel's — one carried is used (none: the wheel's KIT buys one into the boot first — useKit); the car held while the spanners
   *  work, then whole again — anywhere, as a shop's mending (dents, glass and all: a repair is one thing on the wire).
   *  Not on a burning car, nor a burnt-out shell (the tow). `buyOnly`: one more for the boot (up to KIT.carry). */
  let kitBusy = false
  /** A KIT USED ON A FRIEND'S CAR (co-op — 2026-11-29, the user: "others can use their repair kit for another"): one
   *  carried — none, no repair; their game mends it (the `fix` intent) and tells everyone the repair. */
  const fixFriend = (sid: number, name: string) => {
    const session = coop?.session
    if (!session || session.closed || kitBusy) return
    const n = journal.kits ?? 0
    // (a kit carried, or no repair: bought first, in the wheel — 2026-11-30)
    if (n <= 0) { noKit(); return }
    journal.kits = n - 1; keepJournal(); readouts.kits(journal.kits)
    kitBusy = true
    audio.toolwork(2.2)
    toast(`Repairing ${name}'s car…`, 2300)
    setTimeout(() => { kitBusy = false; session.fix(sid); audio.chime(); toast(`${name}'s car repaired with your kit`, 3200) }, 2300)
  }
  /** THE SPANNER OVER A CAR (on foot — 2026-11-29, the user: "when you get out of the car a spanner icon shows on the
   *  car, which you can click to repair it"): over the nearest hurt car within 30 m — ours, or a friend's in co-op —
   *  clicked or tapped: a repair kit used on it. Placed each frame from the car's roof to the screen. */
  const fixBtn = document.createElement('button')
  fixBtn.className = 'oth-fixbtn'
  fixBtn.innerHTML = (isMobileDevice() ? '' : '<kbd>R</kbd>') + `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.7 6.3a4 4 0 0 0-5.4 5.2L3.5 17.3a1.8 1.8 0 0 0 2.6 2.6l5.8-5.8a4 4 0 0 0 5.2-5.4l-2.4 2.4-2.3-.4-.4-2.3z"/></svg><span></span>`
  document.body.appendChild(fixBtn)
  let fixTarget: { sid: number; name: string; can?: boolean } | null = null, fixTxt = '', fixOn = false, fixCan = false
  const fixPath = fixBtn.querySelector('path') as SVGPathElement, FIX_D = fixPath.getAttribute('d') ?? ''
  const fixAt = new GFX.Vector3()
  const fixGo = () => {
    if (!fixTarget) return
    if (fixTarget.can) fuelFriend(fixTarget.sid, fixTarget.name)
    else if (fixTarget.sid < 0) useKit()
    else fixFriend(fixTarget.sid, fixTarget.name)
  }
  fixBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); fixGo() })
  // (a keyboard: R — walking, the mouse is held by the view and the button can't be clicked; on foot R is free: the
  //  car's reset is R inside it)
  window.addEventListener('keydown', (e) => { if (e.code === 'KeyR' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && onFoot && fixOn) { e.preventDefault(); fixGo() } })
  // (FROM THE SEAT — 2026-12-11, the user: "even from inside the car users can repair their car, no need to come
  //  outside": the same button over the car once it's stopped, U — R in the car is its reset)
  window.addEventListener('keydown', (e) => { if (e.code === 'KeyU' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !onFoot && fixOn) { e.preventDefault(); fixGo() } })
  const fixKey = fixBtn.querySelector('kbd')
  const fixMark = () => {
    let best: { sid: number; name: string; pos: GFX.Vector3 } | null = null, bd = 30
    // (in our own car, stopped: our car's — from the seat)
    const seat = !onFoot && driving && !riding && !flying && !passenger && !cut && !kitBusy && !mapView.isOpen && !pause && Math.abs(car.speedKmh) < 5
    if (seat) { const dm = car.damage; if (dm && !dm.whole && !dm.wrecked && !dm.burning) best = { sid: -1, name: '', pos: car.pos } }
    if (fixKey) { const k = onFoot ? 'R' : 'U'; if (fixKey.textContent !== k) fixKey.textContent = k }
    if (onFoot && !cut && driving && !kitBusy && !mapView.isOpen) {
      const p = hero.pos, dm = car.damage
      if (dm && !dm.whole && !dm.wrecked && car.root.visible) { const d = Math.hypot(car.pos.x - p.x, car.pos.z - p.z); if (d < bd) { bd = d; best = { sid: -1, name: '', pos: car.pos } } }
      if (coop) for (const h of coop.remotes.hurtCars()) { if (h.wrecked) continue; const d = Math.hypot(h.pos.x - p.x, h.pos.z - p.z); if (d < bd) { bd = d; best = h } }
    }
    // (PETROL FOR A FRIEND — docs/PLAN_fuel_chute.md §5.4: on foot by another's car, a can carried and no repair to do:
    //  the button pours one into it)
    let can = false
    if (!best && coop && onFoot && !cut && driving && !canBusy && !mapView.isOpen && (journal.cans ?? 0) > 0) {
      const p = hero.pos
      let cd = 8 // (from its middle: ~5 m from its side)
      for (const o of coop.remotes.cars()) { const d = Math.hypot(o.pos.x - p.x, o.pos.z - p.z); if (d < cd) { cd = d; best = o; can = true } }
    }
    if (can !== fixCan) { fixCan = can; fixPath.setAttribute('d', can ? ICONS.can : FIX_D) }
    let show = false
    // (2026-12-12 — kits are no longer bought here: over our own car with none, nothing to offer; and never over Hank's
    //  card — he mends it)
    if (best && best.sid < 0 && !can && (journal.kits ?? 0) === 0) best = null
    if (best && hankCard.classList.contains('on')) best = null
    // (… nor over our own car while the panel's REPAIR offers the kit — dmgCall, from 60 %: one way, not two side by side)
    if (best && best.sid < 0 && !can && dmgCall.classList.contains('on') && dcRepairOn()) best = null
    if (best) {
      fixAt.set(best.pos.x, best.pos.y + 2.4, best.pos.z).project(camera)
      if (fixAt.z < 1 && Math.abs(fixAt.x) < 0.95 && Math.abs(fixAt.y) < 0.95) {
        show = true
        fixBtn.style.transform = `translate(${((fixAt.x + 1) / 2 * innerWidth).toFixed(0)}px, ${((1 - fixAt.y) / 2 * innerHeight).toFixed(0)}px) translate(-50%, -100%)`
        const n = journal.kits ?? 0
        const t = can ? `Petrol for ${best.name} · can (${journal.cans ?? 0})` : (best.sid < 0 ? 'Repair' : `Repair ${best.name}'s car`) + (n > 0 ? ` · kit (${n})` : ' · no kit')
        if (t !== fixTxt) { fixTxt = t; (fixBtn.querySelector('span') as HTMLElement).textContent = t }
      }
    }
    fixTarget = show && best ? { sid: best.sid, name: best.name, can } : null
    if (show !== fixOn) { fixOn = show; fixBtn.classList.toggle('on', show) }
  }
  /** THE MAP'S FOG IN THE SKY'S COLOUR (Regions.tone): Atmosphere's haze (linear light) to display values; at night held
   *  to a blue-grey (the haze goes near black — the fog on a map must still read as fog); its tops toward the horizon's
   *  colour (golden, pink at dusk). Twice a second. */
  let fogToneT = 0
  const fogTone = () => {
    const u = atmos.uniforms, d = (v: number) => Math.min(1, Math.max(0, v) ** (1 / 2.2))
    const f = u.uFogColor.value, h = u.uSkyHorizon.value, FLOOR = [0.2, 0.23, 0.3]
    const c = [d(f.r), d(f.g), d(f.b)].map((v, i) => Math.max(v, FLOOR[i]))
    const hz = [d(h.r), d(h.g), d(h.b)]
    regions.tone = { c, lit: c.map((v, i) => Math.min(1, v * 1.08 + (hz[i] - v) * 0.35)) }
  }
  /** HOW TO PLAY (HowTo.ts): the pause menu's, and the first game's */
  const howTo = new HowTo(() => isMobileDevice())
  /** WHAT TO DO NOW (Objectives.ts) — the tips only for a real first game (a harness's ?save=0 run: ?tips=1) */
  let objWp: object | null = null
  /** (a drop race's waypoint — the next box: Events.ts sets it, gives it back) */
  let eventWp: object | null = null
  /** The mark the event's took over (ours, set on the map) — put back when the event lets the GPS go. */
  let eventPrev: NonNullable<typeof guide.waypoint> | null = null, eventHandsOff = false
  /** THE FIRST GAME'S TUTORIAL (Tutorial.ts — 2026-12-15, Genshin's way): solo, a new game's; made below */
  let tutorial: Tutorial | null = null
  const objectives = new Objectives({
    lesson: () => tutorial?.lesson() ?? null,
    camera, regions, survey, places: () => world.places, isFound: (l) => world.landmarks.found.has(l.id),
    pos: () => ride.pos, height: (x, z) => world.map.height(x, z), onFoot: () => onFoot, foot: (l) => ladderFoot(l),
    touch: isMobileDevice(),
    // (the GPS: only ever a waypoint of ours replaced — one the player set is theirs)
    gps: (t) => {
      if (guide.waypoint && guide.waypoint !== objWp) return
      if (!t) { if (guide.waypoint && guide.waypoint === objWp) guide.set(null); objWp = null; return }
      if (t.keep) {
        // (asked again while it's the target: its way stands, or it's near — the guide lets go at 25 m —, or the way's made)
        if ((guide.waypoint && guide.waypoint === objWp && objWp && Math.hypot(guide.waypoint.x - t.x, guide.waypoint.z - t.z) < 1) || Math.hypot(t.x - ride.pos.x, t.z - ride.pos.z) < 40) return
        guide.set({ world: world.id, x: t.x, z: t.z, name: t.name }, ride.pos)
        objWp = guide.waypoint
        return
      }
      // (already there — no route to plan: the marker says it)
      if (Math.hypot(t.x - ride.pos.x, t.z - ride.pos.z) < 60) { if (guide.waypoint === objWp && objWp) guide.set(null); objWp = null; return }
      guide.set({ world: world.id, x: t.x, z: t.z, name: t.name }, ride.pos)
      objWp = guide.waypoint
    },
    openQuests: () => questLog.open(),
    // (HANK says what's next as the first game's tips move on — Tour.say)
    tip: (stage, at) => tour.say(stage === 'notes' ? `This is ${at.region}. Find the places marked ? on your way — they fill in your survey notes.`
      : stage === 'climb' ? (isMobileDevice() ? `Notes are done. Get out and climb ${at.tower}.` : `Notes are done. Get out — F — and climb ${at.tower}.`)
      : `There — the fog's lifting off ${at.region}. Pick the next tower on your map.`),
  }, saving || q.get('tips') === '1')
  /** THE QUESTS (QuestLog.ts — Genshin's quest menu): J, the objective line clicked (Alt: the cursor) or tapped */
  const questLog = new QuestLog({
    regions, survey, places: () => world.places, isFound: (l) => world.landmarks.found.has(l.id),
    now: () => objectives.current, tracked: () => objectives.trackedRegion, track: (id) => objectives.track(id),
    reward: REWARD.tower,
    onOpen: () => { releaseMouse(); note.close() },
    onClose: () => {},
  })
  /** THE FIRST GAME's HELPER (Tour.ts — 2026-12-09): Hank on the radio, a checklist ticked as it's done — the game
   *  never held back */
  const tour = new Tour({
    touch: isMobileDevice(), mapOpen: () => mapView.isOpen, paused: () => !!pause,
    busy: () => !!garage || !!cut || !!film || behindTitle || howTo.isOpen || questLog.isOpen,
    moved: () => chase.moved,
    speed: () => Math.abs(ride.sim?.speed ?? 0),
    tower: () => objectives.firstTower(),
    quest: () => objectives.flash(),
    sound: (k) => { if (k === 'tick') audio.tick(); else audio.radio() },
    onEnd: (completed) => { if (completed) objectives.taught() },
  })
  keyGate = (e) => startPick ? startPick.key(e) : (tutorial ? tutorial.gate(e) : true) && tour.gate(e)
  // (its state: the region taught and its tower, the GPS's way there from where it began, Hank called near — the harness's alone)
  let tutHank = false, tutRegion = -1
  let tutTower: { name: string; x: number; z: number } | null = null
  let tutWay: { pts: ArrayLike<number>; cum: number[] } | null = null
  const tutFirst = () => {
    const p = ride.pos
    let best: (typeof regions.list)[number] | null = null, bd = Infinity
    for (const r of regions.list) { if (regions.unlocked.has(r.id)) continue; const t = regions.towerAt(r), d = Math.hypot(t.x - p.x, t.z - p.z); if (d < bd) { bd = d; best = r } }
    if (!best) { let d0 = Infinity; for (const r of regions.list) { const t = regions.towerAt(r), d = Math.hypot(t.x - p.x, t.z - p.z); if (d < d0) { d0 = d; best = r } } }
    const l = best ? world.landmarks.list.find((q) => q.id === best!.tower) : undefined
    if (!best || !l) return false
    const f = ladderFoot(l)
    tutRegion = best.id
    tutTower = { name: l.name, x: f.x, z: f.z }
    const r = RoadGraph.of(world.map.meta).route(p.x, p.z, f.x, f.z, world.map)
    const cum = [0]
    for (let i = 2; i < r.pts.length; i += 2) cum.push(cum[cum.length - 1] + Math.hypot(r.pts[i] - r.pts[i - 2], r.pts[i + 1] - r.pts[i - 1]))
    tutWay = r.pts.length >= 4 ? { pts: r.pts, cum } : null
    return true
  }
  tutorial = new Tutorial({
    touch: isMobileDevice(),
    paused: () => !!pause,
    busy: () => !!garage || !!film || behindTitle || howTo.isOpen || questLog.isOpen,
    mapOpen: () => mapView.isOpen,
    wheelOpen: () => document.body.classList.contains('oth-wheel-open'),
    speed: () => Math.abs(ride.sim?.speed ?? 0),
    car: () => ({ x: car.pos.x, z: car.pos.z }),
    onFoot: () => onFoot,
    me: () => ({ x: hero.pos.x, z: hero.pos.z }),
    crateNear: () => !!crates?.near,
    cratesOpened: () => crates?.startersOpened ?? 0,
    climb: () => (climb ? (climb.atTop ? 2 : 1) : 0),
    unlocked: () => tutRegion >= 0 && regions.unlocked.has(tutRegion),
    tower: () => tutTower ?? { name: 'the tower', x: car.pos.x, z: car.pos.z },
    along: (d) => {
      const w = tutWay
      if (!w) return { x: car.pos.x, z: car.pos.z }
      let i = 1
      while (i < w.cum.length - 1 && w.cum[i] < d) i++
      const a = w.cum[i - 1], b = w.cum[i], k = b > a ? Math.min(1, Math.max(0, (d - a) / (b - a))) : 0
      return { x: w.pts[2 * i - 2] + (w.pts[2 * i] - w.pts[2 * i - 2]) * k, z: w.pts[2 * i - 1] + (w.pts[2 * i + 1] - w.pts[2 * i - 1]) * k }
    },
    // (the world's trees — the physics' reach only so far round the car; a few calls at the lesson's start)
    tree: (x, z, r) => { const t = world.trees.nearest(x, z, r); return t ? { x: t.x, z: t.z } : null },
    height: (x, z) => world.map.height(x, z),
    crate: (x, z) => crates?.starter([[x, z, 50]]),
    crateSpot: () => crates?.starterAt ?? null,
    rescue: (before) => {
      const w = tutWay
      if (!w || !car.sim) { car.reset(); return }
      const n = w.pts.length / 2, near = (x: number, z: number) => { let b = 0, bd = Infinity; for (let i = 0; i < n; i++) { const d = Math.hypot(w.pts[2 * i] - x, w.pts[2 * i + 1] - z); if (d < bd) { bd = d; b = i } } return { i: b, d: bd } }
      // (the way's nearest point — 18 m short of what's driven to, if that lies by the way: it's in front again)
      let i = near(car.pos.x, car.pos.z).i
      if (before) { const b = near(before.x, before.z); if (b.d < 25) while (i > 0 && w.cum[i] > w.cum[b.i] - 18) i-- }
      const j = Math.min(n - 1, i + 1), h = j > i ? Math.atan2(-(w.pts[2 * j] - w.pts[2 * i]), -(w.pts[2 * j + 1] - w.pts[2 * i + 1])) : car.sim.heading
      car.placeAt(w.pts[2 * i], w.pts[2 * i + 1], h)
      lastPos.copy(car.pos)
      chase.snap()
    },
    astray: () => {
      if (car.sim && car.sim.axesUp() < 0.6) return true
      const w = tutWay
      if (!w) return false
      for (let i = 0; i < w.pts.length; i += 2) if (Math.hypot(w.pts[i] - car.pos.x, w.pts[i + 1] - car.pos.z) < 5) return false
      return true
    },
    sound: (k) => { if (k === 'tick') audio.tick(); else audio.radio() },
    quest: () => objectives.flash(),
    onEnd: (completed) => { if (completed) { objectives.finish(); setTimeout(sayNext, 1500) } },
  })
  /** the tutorial's run: solo, the valley's world; false — not here (the tour instead) */
  const startTutorial = (): boolean => {
    if (coop || world.id !== 'valley' || !tutFirst()) return false
    note.close(); tour.skip()
    tutorial!.start()
    return true
  }
  // THE SOLO TIME RACE (SoloRace.ts): offered while we drive our own car in solo play, nothing else on (not the tour,
  // a menu, the map, the garage, a ladder, the plane); its place the GPS's waypoint while it runs — set over the
  // objective's or the player's own (it was accepted), given back after
  soloRace = new SoloRace({
    map: () => world.map, camera, scene, pos: () => ride.pos,
    garage: () => { const g = nearestGarage(ride.pos.x, ride.pos.z); return g ? { name: g.s.l.name ?? 'the garage', x: g.at.x, z: g.at.z } : null },
    canOffer: () => !daily?.isOpen && !slowCard?.phase.match(/ask|done/) && !coop && !behindTitle && !pause && driving && !onFoot && !flying && !passenger && !garage && !cut && !climb && !tour.isOpen && !tutorial?.isOpen && !mapView.isOpen && !questLog.isOpen && !howTo.isOpen && !note.isOpen,
    live: () => !coop && !behindTitle,
    driving: () => !onFoot && !flying && !chute && !passenger,
    broken: () => !onFoot && !flying && stranded(),
    toast, chime: () => audio.chime(), tick: () => audio.tick(),
    say: (l) => { if (audio.announcer) audio.say(l); else if (/^[123]$/.test(l)) audio.tick(); else if (l !== 'hurry_up') audio.chime() },
    pay: (n) => { journal.coins += n; keepJournal(); readouts.coins(journal.coins, n); setTimeout(sayNext, 4400) },
    gps: (t) => {
      if (!t) { if (soloWp && guide.waypoint === soloWp) guide.set(null); soloWp = null; if (!guide.waypoint) objectives.gpsAgain(); return }
      if (guide.waypoint === objWp) objWp = null
      guide.set({ world: world.id, x: t.x, z: t.z, name: t.name }, ride.pos)
      soloWp = guide.waypoint
    },
    left: () => (soloWp && guide.waypoint === soloWp && guide.route ? guide.remaining : null),
  })
  // THE NEXT CAR (2026-12-29 — launch: 35 % past 3 minutes, 9 % past 10: nothing said what the money was for): the cheapest one
  // not owned, how far the purse is from it — a bar under the money, and said after the first tower and each race won
  const nextCar = () => {
    let id = '', p = Infinity
    for (const v of VEHICLES) if (!owns(journal, v.id) && carPrice(v.id) < p) { p = carPrice(v.id); id = v.id }
    return id ? { name: vehicleDef(id).name, price: p } : null
  }
  let nextT = 0
  const nextBar = () => { const n = nextCar(); readouts.next(n ? Math.min(1, journal.coins / n.price) : -1) }
  const sayNext = () => {
    const n = nextCar()
    if (!n || coop || behindTitle) return
    if (camHold || mapView.isOpen) { setTimeout(sayNext, 1000); return } // (a tower's film, the map: after it)
    const g = nearestGarage(ride.pos.x, ride.pos.z), left = n.price - journal.coins
    toast(left > 0 ? `Next car: ${n.name} — ${left} ◆ to go` : `You can buy the ${n.name} now — ${g ? `garage ${g.d < 1000 ? `${Math.round(g.d / 10) * 10} m` : `${(g.d / 1000).toFixed(1)} km`} away, on the map` : 'in any garage'}`, 5000)
  }
  // A KEY WHEN IT'S NEEDED (Hints.ts): the winch or the reset, when stuck
  const carUp = new GFX.Vector3()
  const hints = new Hints({
    touch: isMobileDevice(),
    blocked: () => !!pause || behindTitle || !!garage || !!cut || !!film || onFoot || riding || flying || !!passenger || !driving || !car.sim || stranded() || !!daily?.isOpen || !!startPick || mapView.isOpen || howTo.isOpen || questLog.isOpen || tour.isOpen || !!tutorial?.isOpen || document.body.classList.contains('oth-wheel-open'),
    pedal: () => car.pedalHeld,
    speed: () => Math.abs(car.speedKmh) / 3.6,
    over: () => carUp.set(0, 1, 0).applyQuaternion(car.root.quaternion).y < 0.35,
    tree: () => !!world.trees.nearest(car.pos.x, car.pos.z, 22),
    winch: () => ({ state: winch.state, reel: winch.reel }),
  }, saving)
  const startTour = () => { note.close(); tour.start() }
  /** THE NOTE'S MOMENTS (twice a second): the tracker for the region you're in while its note's open; a locked region's
   *  tower reached — however you came, car, bike or on foot — its note shown, the first time each visit (40 m). */
  const noteShownAt = new Set<number>()
  survey.onDone = (id) => {
    const s = survey.state(id)
    toast(`${s.name}: your survey notes are done — climb ${s.tower} to survey the land`, 5200)
    audio.chime()
    if (note.isOpen) note.show(s)
  }
  note.onTick = () => audio.tick()
  note.onStamp = () => audio.chime()
  // J: the quests (open: QuestLog's own key shuts them)
  window.addEventListener('keydown', (e) => { if (e.code === 'KeyJ' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !pause && !behindTitle && !mapView.isOpen && !questLog.isOpen) questLog.open() })
  const surveyTick = () => {
    if (behindTitle || !driving) return
    const p = ride.pos
    // (not over an event we're in: a race ends at a tower — its card and its ladder are what matter there)
    if (cut || climb || mapView.isOpen || note.isOpen || coopEvents?.mine) return
    for (const r of regions.list) {
      // (the tutorial's tower: its lesson is the climb — the notes' "visit places first" not shown over it)
      if (regions.unlocked.has(r.id) || (tutorial?.isOpen && r.id === tutRegion)) continue
      const t = regions.towerAt(r), d = Math.hypot(t.x - p.x, t.z - p.z)
      if (d > 60) noteShownAt.delete(r.id)
      // (only once you're slow or on foot: popped up at speed it covered the road — and a phone's pads)
      else if (d < 40 && !noteShownAt.has(r.id) && (onFoot || Math.abs(ride.speedKmh) < 15)) { noteShownAt.add(r.id); note.show(survey.state(r.id), true) }
    }
  }
  const kitLabel = () => {
    const n = journal.kits ?? 0, dm = car.damage
    // (used, never bought here — 2026-12-12: kits are sold at a garage and by Hank, docs/PLAN_hank.md)
    return n > 0 && dm && !dm.whole ? `Use a repair kit (${n} left)` : `Repair kits · ${n}/${KIT.carry}`
  }
  /** A PETROL CAN POURED (docs/PLAN_fuel_chute.md §5.3): a quarter tank, the car stopped, ~1.5 s of pouring. Bought at
   *  a pump (`pumpCard`) — none carried, where the nearest is. */
  let canBusy = false
  const nearestPumpTxt = () => { const p = pumps?.nearest(ride.pos.x, ride.pos.z); return p ? ` — the nearest pump ${p.d < 1000 ? `${Math.round(p.d / 10) * 10} m` : `${(p.d / 1000).toFixed(1)} km`}` : '' }
  const useCan = () => {
    if (canBusy || cut || !car.sim) return
    if (passenger) { toast('You are riding in a friend\'s car — pour it into yours by it, or into theirs on foot', 3200); return }
    const n = journal.cans ?? 0
    if (n <= 0) { toast(`No petrol can — buy them at a pump (${CAN.price} ◆)${nearestPumpTxt()}`, 3800); return }
    if (car.fuel >= 0.98) { toast('The tank is full', 2200); return }
    if (car.speedKmh > 5) { toast('Stop the car to pour a can', 2400); return }
    journal.cans = n - 1; keepJournal(); readouts.cans(journal.cans)
    canBusy = true
    holdCar('can', true)
    audio.toolwork(1.4)
    setTimeout(() => {
      canBusy = false
      holdCar('can', false)
      car.fuel = Math.min(1, car.fuel + CAN.share)
      fuelWarned = car.fuel <= FUEL.lowAt
      // (SOLO: the companion's car fills whenever yours does — he never strands you)
      audio.chime()
      toast(`A can poured — the tank ${Math.round(car.fuel * 100)} %${journal.cans ? ` · ${journal.cans} can${journal.cans > 1 ? 's' : ''} left` : ''}`, 3000)
    }, 1400)
  }
  /** A CAN POURED INTO A FRIEND'S CAR (co-op — §5.4, as the repair kit's fixFriend): one of ours; their game fills it. */
  const fuelFriend = (sid: number, name: string) => {
    const session = coop?.session
    if (!session || session.closed || canBusy) return
    const n = journal.cans ?? 0
    if (n <= 0) { toast(`No petrol can — buy them at a pump (${CAN.price} ◆)${nearestPumpTxt()}`, 3800); return }
    journal.cans = n - 1; keepJournal(); readouts.cans(journal.cans)
    canBusy = true
    audio.toolwork(1.4)
    toast(`Pouring petrol into ${name}'s car…`, 1500)
    setTimeout(() => { canBusy = false; session.fuel(sid); audio.chime(); toast(`${name}'s car got a can of your petrol`, 3000) }, 1400)
  }
  /** THE PUMP'S CARD (docs/PLAN_fuel_chute.md §5.3 — the user: "the car drives to the circle, then it shows the option to
   *  buy petrol"): stopped in a pump's circle — in the car or on foot — FILL THE TANK (by the litre: what's missing, or
   *  what the money buys — Y) and BUY A CAN (N, up to CAN.carry). The event card's look (index.html .oth-event). */
  let pumpAt: Pump | null = null, pumpBusy = false, pumpTxt = ''
  const pumpCard = document.createElement('div'), pumpPct = document.createElement('em'), pumpWhere = document.createElement('small'), pumpLine = document.createElement('span'), pumpActs = document.createElement('div')
  pumpCard.className = 'oth-event offer oth-pump oth-solo'   // (oth-solo: not the room's event card — the co-op harnesses tell theirs apart)
  { const t = document.createElement('b'); t.textContent = 'Petrol'; pumpActs.className = 'oth-event-acts'; pumpCard.append(t, pumpPct, pumpWhere, pumpLine, pumpActs) }
  const pumpFillB = document.createElement('button'), pumpCanB = document.createElement('button')
  pumpFillB.className = 'yes'
  pumpActs.append(pumpFillB, pumpCanB)
  document.body.append(pumpCard)
  const pumpInCar = () => driving && !onFoot && !riding && !flying && !passenger && !cut && !!car.sim
  /** (what filling costs now, and the share it buys — what's missing, or what the money buys) */
  const pumpFill = () => { const want = Math.max(0, 1 - car.fuel), share = Math.min(want, journal.coins / FUEL.pricePerTank); return { share, cost: share >= want ? fillPrice(car.fuel) : Math.floor(share * FUEL.pricePerTank) } }
  const pumpFillGo = () => {
    if (!pumpAt || pumpBusy) return
    if (!pumpInCar()) { toast('Drive your car into the circle to fill its tank — or buy a can', 3000); return }
    const { share, cost } = pumpFill()
    if (car.fuel >= 0.99) { toast('The tank is full', 2000); return }
    if (share < 0.01) { toast(`Not enough ◆ — a full tank is ${FUEL.pricePerTank} ◆`, 2800); return }
    pumpBusy = true
    holdCar('pump', true)
    audio.toolwork(1 + share * 2)
    toast(`Filling… ${cost} ◆`, 1000 + share * 2000)
    setTimeout(() => {
      pumpBusy = false
      holdCar('pump', false)
      journal.coins -= cost; keepJournal(); readouts.coins(journal.coins, -cost)
      car.fuel = Math.min(1, car.fuel + share)
      fuelWarned = car.fuel <= FUEL.lowAt
      audio.chime()
      toast(`The tank ${Math.round(car.fuel * 100)} % — ${cost} ◆`, 2600)
      pumpTxt = ''
    }, 1000 + share * 2000)
  }
  const pumpCanGo = () => {
    if (!pumpAt || pumpBusy) return
    const n = journal.cans ?? 0
    if (n >= CAN.carry) { toast(`You carry ${CAN.carry} cans already`, 2200); return }
    if (journal.coins < CAN.price) { toast(`A can is ${CAN.price} ◆ — you have ${journal.coins}`, 2600); return }
    journal.coins -= CAN.price; journal.cans = n + 1; keepJournal(); readouts.coins(journal.coins, -CAN.price); readouts.cans(journal.cans)
    audio.chime()
    toast(`Petrol can bought — ${journal.cans} carried`, 2200)
    pumpTxt = ''
  }
  for (const [btn, go] of [[pumpFillB, pumpFillGo], [pumpCanB, pumpCanGo]] as const) {
    btn.addEventListener('click', (e) => { e.stopPropagation(); go() })
    btn.addEventListener('pointerdown', (e) => e.stopPropagation())
  }
  // (Y / N while the card is up — caught before the other cards' Y / N: a capture listener)
  window.addEventListener('keydown', (e) => {
    if (!pumpAt || e.repeat || (e.code !== 'KeyY' && e.code !== 'KeyN')) return
    e.stopImmediatePropagation(); e.preventDefault()
    if (e.code === 'KeyY') pumpFillGo(); else pumpCanGo()
  }, true)
  const pumpWatch = (_dt: number) => {
    const inCar = pumpInCar()
    const pos = inCar ? car.pos : onFoot && driving && !cut ? hero.pos : null
    let p = pos && !pause && !behindTitle && !mapView.isOpen && !garage && !camHold ? pumps.markAt(pos.x, pos.z) : null
    if (p && inCar && car.speedKmh > 8 && !pumpBusy) p = null
    if (p !== pumpAt) { pumpAt = p; pumpCard.classList.toggle('on', !!p); pumpTxt = '' }
    if (!p) return
    const pct = Math.round(car.fuel * 100), n = journal.cans ?? 0, f = pumpFill()
    const key = `${p.name}|${pct}|${n}|${journal.coins}|${inCar}`
    if (key === pumpTxt) return
    pumpTxt = key
    pumpPct.textContent = `${pct} %`
    pumpWhere.textContent = p.name
    pumpLine.textContent = inCar ? (pct >= 99 ? 'The tank is full.' : `Fill by the litre — ${FUEL.pricePerTank} ◆ a tank, cheaper than cans.`) : 'On foot: cans only — your car fills in the circle.'
    const kb = !document.body.classList.contains('touch')
    pumpFillB.innerHTML = (kb ? '<kbd>Y</kbd>' : '') + (pct >= 99 ? 'Full' : `Fill · ${f.cost} ◆`)
    pumpCanB.innerHTML = (kb ? '<kbd>N</kbd>' : '') + (n >= CAN.carry ? `Cans ${n}/${CAN.carry}` : `Can · ${CAN.price} ◆ (${n}/${CAN.carry})`)
    pumpFillB.disabled = !inCar || pct >= 99
  }
  /** THE PARACHUTE'S CARD (docs/PLAN_fuel_chute.md §6.1): in the yellow circle by an airstrip's yard — on foot or in
   *  the car — or in the plane stopped in its yard: BUY A PARACHUTE (Y), one carried. */
  const chuteShops = new ChuteShops(world.map, (x, z) => world.map.height(x, z))
  scene.add(chuteShops.group)
  let chuteAt: ChuteShop | null = null, chuteTxt = ''
  const chuteCard = document.createElement('div'), chuteWhere = document.createElement('small'), chuteLine = document.createElement('span'), chuteActs = document.createElement('div'), chuteBuyB = document.createElement('button')
  chuteCard.className = 'oth-event offer oth-pump oth-solo'   // (oth-solo: not the room's event card — the co-op harnesses tell theirs apart)
  { const t = document.createElement('b'); t.textContent = 'Parachute'; chuteActs.className = 'oth-event-acts'; chuteBuyB.className = 'yes'; chuteActs.append(chuteBuyB); chuteCard.append(t, chuteWhere, chuteLine, chuteActs) }
  document.body.append(chuteCard)
  const chuteBuy = () => {
    if (!chuteAt) return
    if ((journal.chutes ?? 0) >= CHUTE_BUY.carry) { toast('You carry a parachute already', 2200); return }
    if (journal.coins < CHUTE_BUY.price) { toast(`A parachute is ${CHUTE_BUY.price} ◆ — you have ${journal.coins}`, 2600); return }
    journal.coins -= CHUTE_BUY.price; journal.chutes = 1; keepJournal(); readouts.coins(journal.coins, -CHUTE_BUY.price); readouts.chutes(1)
    audio.chime()
    toast(companion ? "Parachute bought — your companion has his own. F in flight jumps" : 'Parachute bought — F in flight jumps', 3200)
    chuteTxt = ''
  }
  chuteBuyB.addEventListener('click', (e) => { e.stopPropagation(); chuteBuy() })
  chuteBuyB.addEventListener('pointerdown', (e) => e.stopPropagation())
  window.addEventListener('keydown', (e) => {
    if (!chuteAt || e.repeat || e.code !== 'KeyY') return
    e.stopImmediatePropagation(); e.preventDefault()
    chuteBuy()
  }, true)
  const chuteWatch = () => {
    const free = !pause && !behindTitle && !mapView.isOpen && !garage && !camHold && driving && !cut
    let s: ChuteShop | null = null
    if (free && flying && plane.yard && plane.canLeave) s = chuteShops.list.find((c) => c.strip === plane.yard) ?? null
    else if (free && !flying) { const p = pumpInCar() && car.speedKmh < 8 ? car.pos : onFoot ? hero.pos : null; s = p ? chuteShops.markAt(p.x, p.z) : null }
    if (s !== chuteAt) { chuteAt = s; chuteCard.classList.toggle('on', !!s); chuteTxt = '' }
    if (!s) return
    const n = journal.chutes ?? 0, key = `${s.name}|${n}|${journal.coins}`
    if (key === chuteTxt) return
    chuteTxt = key
    chuteWhere.textContent = s.strip.name
    chuteLine.textContent = n ? 'You carry one — F in flight jumps.' : 'Only a parachute gets you out of a plane in flight.'
    chuteBuyB.innerHTML = (document.body.classList.contains('touch') ? '' : '<kbd>Y</kbd>') + (n ? 'Carried 1/1' : `Parachute · ${CHUTE_BUY.price} ◆`)
    chuteBuyB.disabled = n > 0
  }
  /** (the low-fuel warning said — again once it's been filled past it) */
  let fuelWarned = false, dryHint = 0
  /** No kit in the boot: said — and how to get one. */
  const noKit = () => toast(`No repair kit — drive to a garage, or call Hank (the wheel): he comes in the wrecker`, 3800)
  /** A KIT IN THE BOOT, USED (2026-11-30 — the user: "I can repair the car without having a repair kit"). A repair
   *  takes a kit carried; none is bought here (2026-12-12 — the user: "we can easily … buy a repair kit": they are sold
   *  at a garage and by Hank — docs/PLAN_hank.md). */
  const useKit = () => {
    const dm = car.damage
    if (!dm || kitBusy || cut) return
    if (passenger) { toast('You are riding in a friend\'s car — get out by yours to use a kit on it', 3200); return }
    const n = journal.kits ?? 0
    if (dm.whole) { toast('Nothing to repair', 2000); return }
    if (dm.burning) { toast('The engine is on fire — get out!', 2600); return }
    if (dm.wrecked) { toast('A burnt-out shell — no kit mends that: call Hank (the wheel), he tows it to a garage', 3800); return }
    if (car.speedKmh > 5) { toast('Stop the car to use the repair kit', 2400); return }
    if (n <= 0) { noKit(); return }
    journal.kits = n - 1; keepJournal(); readouts.kits(journal.kits)
    // the work: the car held, the spanners heard, then mended
    kitBusy = true
    holdCar('kit', true)
    toast('Repairing…', 2300)
    audio.toolwork(2.2)
    setTimeout(() => {
      kitBusy = false
      holdCar('kit', false)
      if (car.damage !== dm) return
      dm.repair()
      hurtSaid = false
      audio.chime()
      toast(`Car repaired with a kit${journal.kits ? ` — ${journal.kits} left` : ''}`, 3200)
    }, 2300)
  }
  /** REPAIR (the wheel; a rest at camp mends it for nothing): the car as it left the works, for what it costs — or
   *  for what you have. */
  const repairCar = () => {
    const dm = car.damage
    if (!dm || dm.whole) { toast('Nothing to repair'); return }
    if (car.speedKmh > 5) { toast('Stop the car to repair it'); return }
    const cost = Math.min(dm.cost, journal.coins)
    dm.repair()
    if (cost > 0) { journal.coins -= cost; keepJournal(); readouts.coins(journal.coins, -cost) }
    toast(cost > 0 ? `Car repaired   −${cost} ◆` : 'Car repaired')
  }
  // ============================================================================ THE EXPLORER'S VALLEY (docs/PLAN_explore.md)
  /** The camera held by a cut scene (the sweep round a tower, a repair shop's door) — the chase camera put back after. */
  let camHold: ((dt: number) => void) | null = null
  /** THE OPENING FILM playing (Intro.ts) — null: none; the outland planted first round */
  let film: Intro | null = null
  let filmFocus: { x: number; z: number } | null = null
  /** (the harness) the film's clock held — seek draws a second of it */
  let filmPaused = false
  /** the film made, held on its first (black) frame till the valley's ready */
  let filmHeld = true
  /** (the warm-up's black cover — kept up till the film's veil is: see where it's taken down) */
  let warmCover: HTMLElement | null = null
  /** THE DRIVE HOME's car (Intro.ts — the player's own, drawn as another's is) and which car is drawn: the film's
   *  (filmCarOn) or the real one (filmReal — hidden through the film till the drive ends on its place) */
  let filmCar: RemoteCar | null = null
  /** (the film's co-op shots: three friends' cars — the player's model in other paints —, which are drawn this frame) */
  let filmFriends: RemoteCar[] = []
  /** their DRIVERS (2026-12-10 — the user's eye: "the friends' cars without drivers"): a walker each, at the wheel as
   *  co-op's players sit in theirs, his jacket in a colour of his own; made with the film, gone with it */
  let filmDrivers: Character[] = []
  /** the film's friends' jackets (their drivers — filmDrivers): red, blue, mustard, apart from the hero's own */
  const FILM_JACKETS = ['#a8372c', '#2f5d8a', '#b08a2e']
  const filmFriendOn = [false, false, false]
  let filmCarOn = false
  let filmReal = false
  /** (the film) the driver sits in the film's car (1 — his hands on its wheel, seen through its windows), else in the
   *  real one; this frame drawn from his eyes (the rain drive: his head not drawn, the near plane a cabin's) */
  let filmSeat = 0
  let filmFpp = false
  /** (the film) the plane it flies — a copy of ours, as another player's is drawn; the weather it took over */
  let filmPlane: PlaneCopy | null = null
  let filmWeather: typeof atmos.weather | null = null
  /** The climb under way (Climb.ts) — null on the ground. */
  let climb: Climb | null = null
  /** (the catwalk's camera: where it looks, eased) */
  const topLook = new GFX.Vector3()
  const cineEl = document.createElement('div')
  cineEl.className = 'oth-cine'
  cineEl.innerHTML = '<i></i><i></i><div></div>'
  document.body.appendChild(cineEl)
  const cineOn = (on: boolean) => {
    cineEl.classList.toggle('on', on)
    document.body.classList.toggle('oth-cine-on', on)
    if (on) requestAnimationFrame(() => cineEl.classList.add('in'))
    else cineEl.classList.remove('in', 'title')
  }
  /** The tower whose ladder's foot he stands at (on foot, free) — null: none. */
  const towerNear = (): Landmark | null => {
    if (!onFoot || hero.state !== 'move' || cut) return null
    for (const r of regions.list) {
      const l = world.places.find((p) => p.id === r.tower)
      if (!l) continue
      const f = ladderFoot(l)
      // (2.6 m — 1.3 till 2026-12-25: a newcomer running at the ladder was through it in a step, and back, and again)
      if (Math.hypot(f.x - hero.pos.x, f.z - hero.pos.z) < 2.6 && Math.abs(hero.pos.y - f.y) < 3) {
        // (YOUR OWN DOOR NEARER than the ladder's foot: F is the car's — 2026-12-05: after a race to the tower the car
        //  stands by the ladder, and F at its door climbed the tower again; the nearer of the two wins, as GTA's does)
        if (ownDoorD() < 3.2 && ownDoorD() < Math.hypot(f.x - hero.pos.x, f.z - hero.pos.z)) return null
        return l
      }
    }
    return null
  }
  const startClimb = (l: Landmark) => {
    const r = regions.ofTower(l.id)
    const c = (climb = new Climb(l, hero))
    cut = (dt) => c.step(dt)
    c.onTop = () => {
      // (the survey only once the region's note is done — Survey.ts; else its note, what's left on it)
      // (up it for a race: the deck is the finish — no word of notes then)
      if (coopEvents?.mine) { /* (the event's own card says what's next) */ }
      // (CO-OP: THE HOST ALONE SURVEYS — 2026-12-15, the user: "in co-op if he is the host then he can do the unlocking
      //  and all, else he can't — same as in Genshin": the map is the host's; a guest's climb is the view only)
      else if (r && coop && !coop.session.closed && coop.session.host !== 0 && !hostMe() && !regions.unlocked.has(r.id)) toast(`Only the host can survey ${r.name} — F: climb down`, 4200)
      // (the tutorial's first tower: surveyed at once — its lesson is the climb, not the notes)
      else if (r && !regions.unlocked.has(r.id) && tutorial?.isOpen && r.id === tutRegion) { toast('Survey the land', 2200); c.survey() }
      else if (r && !regions.unlocked.has(r.id) && !survey.done(r.id)) { toast(`Your notes for ${r.name} aren't done yet — F: climb down`, 4200); note.show(survey.state(r.id)) }
      else if (r && !regions.unlocked.has(r.id)) { toast('Survey the land', 2200); c.survey() }
      // (mapped by us long since, but not by this crew: surveyed for them — they get the region, its reveal and its pay)
      else if (r && coop && !coop.session.closed && (hostMe() || coop.session.host === 0) && !crewRegions.has(r.id)) { crewRegions.add(r.id); coop.session.unlock(0, r.id); audio.chime(); toast(`${r.name} surveyed for your crew — F: climb down`, 4500) }
      else toast(`${r?.name ?? l.name} is mapped already — F: climb down`, 3500)
    }
    c.onSurvey = (stage) => { if (stage === 'up' && r) reveal3d(l, r) }
    c.onDown = () => { if (cut && climb === c) cut = null; climb = null; footCam() }
  }
  /**
   * THE REVEAL IN THE WORLD (2026-11-29 — docs/PLAN_explore.md §F; the user: "when we unlock a place we show an
   * animation — not the minimap's, the game's — it needs real fog to be cleared", "move the camera towards the hidden
   * places like in Far Cry"): from the tower top the camera cranes out, the region's FOG burns back from the tower
   * (Atmosphere's locked-region fog, its ring the map's), and the camera turns and ZOOMS to its places one by one —
   * nearest first, so the ring has passed each before it's looked at — an amber BEAM rising at each, its NAME; then
   * back out over the tower: "surveyed". The scope's detail eye keeps the far places sharp (LodEye). Seen once, it can
   * be skipped (Space held, a tap). The map isn't opened: it is simply up to date. 3 places on a phone, 4 else.
   */
  let cineFov: number | null = null
  /** (the reveal's shot) the detail eye's lens — ONE value a shot, set as its zoom begins: eased with the picture's
   *  zoom, it chose the trees' and rocks' detail again every frame (90 ms hitches — revealft.mjs) */
  let cineLens = 1
  const BEAM = document.createElement('div')
  BEAM.className = 'oth-beam'
  BEAM.innerHTML = '<i></i><div><b></b><span></span></div>'
  document.body.appendChild(BEAM)
  const SKIP = document.createElement('div')
  SKIP.className = 'oth-skip'
  SKIP.textContent = isMobileDevice() ? 'Tap — skip' : 'Hold Space — skip'
  document.body.appendChild(SKIP)
  const KIND_NAME: Record<string, string> = { falls: 'Waterfall', mine: 'Mine', sawmill: 'Sawmill', hamlet: 'Hamlet', airstrip: 'Airstrip', view: 'Viewpoint', ruin: 'Ruin', meteorite: 'Crater', cabin: 'Cabin', ghost: 'Old house', wreck: 'Wreck', dock: 'Dock', camp: 'Camp', shelter: 'Shelter', meadow: 'Meadow', ranger: 'Ranger post', research: 'Research hut', shack: 'Shack', shop: 'Repair shop', garage: 'Garage' }
  const BIG = ['falls', 'mine', 'sawmill', 'hamlet', 'airstrip', 'view', 'ruin', 'meteorite', 'ghost', 'wreck', 'cabin', 'shop', 'garage', 'dock', 'camp', 'shelter', 'meadow', 'ranger', 'research', 'shack']
  /** (`by`: a co-op friend surveyed it and we stood near — the same reveal, theirs to have told) */
  const reveal3d = (l: Landmark, r: RegionDef, by?: string) => {
    const few = isMobileDevice() || !!tier.weakGpu
    const t = regions.towerAt(r), deckY = l.y + 13.6
    // the places: the region's, its tower not one; the landmarks first, then the nearest; 30° apart at least
    const cand = world.places.filter((p) => !regions.ofTower(p.id) && regions.of(p.x, p.z).id === r.id)
      .map((p) => ({ p, d: Math.hypot(p.x - t.x, p.z - t.z), a: Math.atan2(p.x - t.x, p.z - t.z), rank: BIG.indexOf(p.kind) < 0 ? 99 : BIG.indexOf(p.kind) }))
      .filter((c) => c.d > 60)
      .sort((a, b) => a.rank - b.rank || a.d - b.d)
    // (seen from the tower top: the ground sampled along the line — a place behind a hill is a shot of the hill)
    const eye0 = new GFX.Vector3(t.x, deckY + 10, t.z)
    const inSight = (x: number, y: number, z: number) => { for (let k = 1; k < 32; k++) { const f = k / 32, px = eye0.x + (x - eye0.x) * f, pz = eye0.z + (z - eye0.z) * f, py = eye0.y + (y - eye0.y) * f; if (world.map.height(px, pz) > py - 1.5) return false } return true }
    const picked: typeof cand = []
    for (const c of cand) {
      if (!inSight(c.p.x, (c.p.y ?? world.map.height(c.p.x, c.p.z)) + 8, c.p.z)) continue
      if (picked.length >= (few ? 3 : 4)) break
      if (picked.every((q) => Math.abs(Math.atan2(Math.sin(q.a - c.a), Math.cos(q.a - c.a))) > 0.52)) picked.push(c)
    }
    picked.sort((a, b) => a.d - b.d)
    // the eye: over the deck, a little back from the places' side
    let ax = 0, az = 0
    for (const c of picked) { ax += Math.sin(c.a); az += Math.cos(c.a) }
    const al = Math.hypot(ax, az) || 1
    const eye = new GFX.Vector3(t.x - (ax / al) * 9, deckY + 10, t.z - (az / al) * 9)
    const CRANE = 1.8, PAN = 1.1, HOLD = 1.9, BACK = 2.6, SHOT = PAN + HOLD
    const total = CRANE + picked.length * SHOT + BACK
    // the burn's length: its ring past each place a moment before its shot (burnAt: where the ring is when)
    const reach = regions.reachOf(r.id) + 120
    let R = (total - BACK * 0.5) * 1000
    picked.forEach((c, i) => { const tS = (CRANE + i * SHOT + PAN * 0.6) * 1000, need = burnAt((c.d + 90) / reach); if (need > 0.02) R = Math.min(R, tS / need) })
    // (`by`: a friend's survey, watched from near — it shows and pays as theirs; OURS only when we host)
    crewPay = !!by
    try { if (!regions.unlock(r.id, true, Math.max(2500, R), !by || hostMe())) return } finally { crewPay = false }
    crewRegions.add(r.id)
    if (!by) coop?.session.unlock(0, r.id)
    const targets = picked.map((c) => new GFX.Vector3(c.p.x, (c.p.y ?? world.map.height(c.p.x, c.p.z)) + 6, c.p.z))
    const b = regions.bounds(r.id), mid = new GFX.Vector3((b.x0 + b.x1) / 2, world.map.height((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2), (b.z0 + b.z1) / 2)
    const from = camera.position.clone(), look = new GFX.Vector3(), lookFrom = new GFX.Vector3(), lookTo = new GFX.Vector3()
    camera.getWorldDirection(lookFrom).multiplyScalar(60).add(camera.position)
    const fovOf = (p: GFX.Vector3) => GFX.MathUtils.clamp((2 * Math.atan(48 / eye.distanceTo(p)) * 180) / Math.PI, few ? 26 : 14, 48)
    const ease = (u: number) => { const x = Math.min(1, Math.max(0, u)); return x * x * (3 - 2 * x) }
    const seen = (() => { try { return store.getItem('oth.revealSeen') === '1' } catch { return false } })()
    let tt = 0, skipHeld = 0, shotWas = -1
    cineEl.querySelector('div')!.innerHTML = `<b>${r.name}</b>Surveyed ${by ? `by ${by.replace(/[<>&]/g, '')} ` : ''}from ${l.name}`
    cineOn(true)
    SKIP.classList.toggle('on', seen)
    const card = BEAM.querySelector('b') as HTMLElement, kind = BEAM.querySelector('span') as HTMLElement
    const end = () => {
      camHold = null
      cineFov = null
      cineLens = 1
      cineOn(false)
      BEAM.classList.remove('on')
      SKIP.classList.remove('on')
      window.removeEventListener('keydown', kd, true); window.removeEventListener('keyup', ku, true); window.removeEventListener('pointerdown', pd, true)
      try { store.setItem('oth.revealSeen', '1') } catch { /* (not kept) */ }
      // (the burn finished at once if it hadn't)
      if (regions.reveal?.id === r.id) regions.reveal.t0 = performance.now() - regions.reveal.ms * 1.2
      audio.chime()
      happytime() // (CrazyGames: the site celebrates a region surveyed)
      toast(`${r.name} surveyed — its places are on the map (M)`, 4200)
    }
    const kd = (e: KeyboardEvent) => { if (e.code === 'Space' && seen) { e.preventDefault(); e.stopPropagation(); skipHeld = Math.max(skipHeld, 0.001) } }
    const ku = (e: KeyboardEvent) => { if (e.code === 'Space') skipHeld = 0 }
    const pd = (e: PointerEvent) => { if (seen && e.pointerType !== 'mouse') { e.preventDefault(); e.stopPropagation(); end() } }
    window.addEventListener('keydown', kd, true); window.addEventListener('keyup', ku, true); window.addEventListener('pointerdown', pd, true)
    const v = new GFX.Vector3()
    camHold = (dt) => {
      tt += dt
      if (skipHeld > 0 && (skipHeld += dt) > 0.5) { end(); return }
      let fov = 55
      if (tt < CRANE) {
        // out and up from the deck, turning to the first place
        const k = ease(tt / CRANE)
        camera.position.copy(from).lerp(eye, k)
        lookTo.copy(targets[0] ?? mid)
        look.copy(lookFrom).lerp(lookTo, k)
        lookFrom.copy(look)
      } else if (tt < CRANE + picked.length * SHOT) {
        const i = Math.min(picked.length - 1, Math.floor((tt - CRANE) / SHOT)), u = tt - CRANE - i * SHOT
        camera.position.copy(eye)
        if (i !== shotWas) { shotWas = i; lookFrom.copy(look); BEAM.classList.remove('on') }
        const kp = ease(u / PAN)
        look.copy(lookFrom).lerp(targets[i], kp)
        // zoomed in over the hold, out again on the pan: the next place's turn wide
        const zf = fovOf(targets[i]), kz = ease((u - PAN * 0.6) / (HOLD * 0.7))
        fov = 55 + (zf - 55) * kz
        cineLens = u > PAN * 0.6 ? Math.max(1, Math.round((55 / zf) * 2) / 2) : 1
        if (u > PAN * 0.85 && !BEAM.classList.contains('on')) {
          card.textContent = picked[i].p.name
          kind.textContent = KIND_NAME[picked[i].p.kind] ?? ''
          BEAM.classList.add('on')
          audio.scribble()
        }
      } else {
        // back out: over the tower, the whole region below, clear
        const k = ease((tt - CRANE - picked.length * SHOT) / BACK)
        if (shotWas !== -2) { shotWas = -2; lookFrom.copy(look); BEAM.classList.remove('on'); cineEl.classList.add('title'); cineLens = 1 }
        camera.position.copy(eye).add(v.set(0, 22 * k, 0))
        look.copy(lookFrom).lerp(mid, k)
        if (tt >= total) { camera.lookAt(look); camera.updateMatrixWorld(); end(); return }
      }
      const g = world.map.height(camera.position.x, camera.position.z) + 2
      if (camera.position.y < g) camera.position.y = g
      cineFov = fov
      camera.lookAt(look)
      camera.updateMatrixWorld()
      // the beam: from the place on the screen, up
      if (BEAM.classList.contains('on') && shotWas >= 0) {
        v.copy(targets[shotWas]).setY(targets[shotWas].y - 6).project(camera)
        BEAM.style.transform = `translate(${((v.x + 1) / 2 * innerWidth).toFixed(0)}px, ${((1 - v.y) / 2 * innerHeight).toFixed(0)}px)`
        BEAM.style.visibility = v.z < 1 ? 'visible' : 'hidden'
      }
    }
  }
  /** A REGION UNLOCKED here (its tower surveyed): paid, the map opened on it burning open, the friends told. */
  const unlockRegion = (r: RegionDef) => {
    if (!regions.unlock(r.id, true)) return
    crewRegions.add(r.id)
    coop?.session.unlock(0, r.id)
    const b = regions.bounds(r.id)
    mapView.revealRegion(r.name, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, Math.min(regions.half, Math.max(b.x1 - b.x0, b.z1 - b.z0) / 2 + 220), `+${REWARD.tower} ◆`)
    audio.chime()
    setTimeout(() => { if (mapView.isOpen && !regions.reveal) mapView.toggle() }, 7500)
  }
  /** (the crew's survey taken in on joining: its regions paid, said in one line — not one each) */
  let quietUnlock = false
  /** (a friend's survey while we are in the session: paid as theirs is — it shows; ours only when we host) */
  let crewPay = false
  regions.onUnlock = (r, fresh) => {
    if (fresh && !coop && regions.unlocked.size === 1) soloRace?.first()
    // (the tower's own place found with it; the money — each player's, in co-op too: when the region is new to OUR OWN,
    //  or a friend surveyed it with us in the session. A region of ours surveyed again in a room that hadn't it — the
    //  host's map shows there —: for the crew, nothing paid twice)
    const l = world.places.find((p) => p.id === r.tower)
    if (l) world.landmarks.markFound(l, fresh)
    const pay = fresh || crewPay ? REWARD.tower : 0
    if (pay) {
      journal.coins += pay
      keepJournal()
      readouts.coins(journal.coins, pay)
    }
    if (!quietUnlock) audio.say('objective_achieved') // (the announcer: a region surveyed — ours or the crew's)
    if (!quietUnlock) toast(pay ? `${r.name} unlocked · ${regions.unlocked.size} / ${regions.list.length} regions   +${pay} ◆` : `${r.name} surveyed for your crew · ${regions.unlocked.size} / ${regions.list.length} regions`, 5000)
  }
  /** A SHORT CARD on the HUD (co-op: a friend surveyed a region and we were far off, or busy at the wheel): its name,
   *  who, the pay — the map's own banner, over the game; the minimap burns it open meanwhile. */
  let crewCardEl: HTMLDivElement | null = null
  const crewCard = (name: string, line: string, pay: string) => {
    crewCardEl?.remove()
    const b = (crewCardEl = document.createElement('div'))
    b.className = 'oth-map-unlock oth-crew-card'
    b.append(Object.assign(document.createElement('b'), { textContent: name }), Object.assign(document.createElement('span'), { textContent: line }), Object.assign(document.createElement('em'), { textContent: pay }))
    document.body.appendChild(b)
    setTimeout(() => { b.classList.add('out'); setTimeout(() => { b.remove(); if (crewCardEl === b) crewCardEl = null }, 600) }, 5200)
  }
  /** THE ROOM'S MAP SHOWN (on joining a room, and again after a reconnect — the server's `survey`; 2026-12-14, the
   *  user: "there will be a host so only his findings will show, even if you have a lot … you can see all, but once you
   *  go back and play solo or become host, his unlocked won't be in yours"): in a session the regions unlocked, the
   *  places found and the land explored that SHOW are the ROOM'S — what its host brought and what was surveyed in it.
   *  Nothing of it becomes ours, nothing is paid for it; our own (Regions.own, Landmarks.own, Survey's) is as it was and
   *  gets only what we survey and find ourselves. THE HOST brings their own into the room (`hostBrings`). */
  const hostMe = () => !!coop && coop.session.host !== 0 && coop.session.host === coop.session.me.sid
  /** (the host's own, still to tell the room: [what, id] — a few a tick, crewTick: the server takes 40 a second) */
  const ownToTell: [0 | 1, number][] = []
  const showRoom = () => {
    const host = hostMe()
    regions.view(host ? [...crewRegions, ...regions.own] : crewRegions)
    // (a surveyed region's tower is a place found — as a climb marks it)
    const towers = [...regions.unlocked].map((id) => regions.list[id]?.tower).filter((t): t is number => t !== undefined)
    world.landmarks.view(host ? [...crewFound, ...world.landmarks.own, ...towers] : [...crewFound, ...towers])
    return host
  }
  const hostBrings = () => {
    if (!hostMe()) return
    for (const id of regions.own) if (!crewRegions.has(id)) { crewRegions.add(id); ownToTell.push([0, id]) }
    for (const id of world.landmarks.own) if (!crewFound.has(id) && !regions.list.some((r) => r.tower === id)) { crewFound.add(id); ownToTell.push([1, id]) }
  }
  let joinedAs: boolean | null = null
  /** WHOSE MAP IT IS, said to a JOINER once — when the server has said who hosts (the survey can come first: a host was
   *  told "the map here is the host's" over their own invite code), and 5 s in: after the room's own line (its name,
   *  its code, who is here — Coop.ts) */
  let mapTold = false
  const tellMap = () => {
    if (mapTold || !coop || coop.session.host === 0) return
    mapTold = true
    if (hostMe()) return
    setTimeout(() => {
      if (!coop || coop.session.closed || hostMe()) return
      const who = coop.session.remotes.get(coop.session.host)?.name
      toast(`The map here is ${who ? who + "'s" : "the host's"} — ${regions.unlocked.size} / ${regions.list.length} regions surveyed`, 6000)
    }, 5000)
  }
  const joinCrew = (e: { side: number; runs: number[]; found: number[]; regions: number[] }) => {
    crewFound.clear(); crewRegions.clear(); ownToTell.length = 0
    for (const id of e.found) crewFound.add(id)
    for (const id of e.regions) crewRegions.add(id)
    const host = showRoom()
    survey.joinCrew(e.side, host, Survey.cellsOf(e.runs))
    hostBrings()
    tellMap()
    joinedAs = host
  }
  /** (who hosts was told after the survey, or the host left and it is us now: our own shown and brought in) */
  const hostNow = () => {
    if (joinedAs !== false || !hostMe()) return   // (null: the survey isn't here yet — joinCrew will see that we host)
    joinedAs = true
    showRoom()
    survey.bringMine()
    hostBrings()
  }
  /**
   * A CAR COMES ONTO SOMEONE ON FOOT (2026-11-30 — the user: "human and car does not have collision"). His own steps
   * are stopped by a car (Character.ts WALKER_MEETS); this is the other way round — a car that MOVES onto where he
   * stands: another player's (drawn here from their poses: nothing of it can be stopped by us), our own rolling off
   * down a slope or towed. He is put out of its body the short way, and knocked along with it and to the side he is
   * on — out of its path, not carried on its bumper. Each game does this for its OWN walker (the others see him
   * thrown as his poses come). No hurt in it: there are no fights (features.ts).
   */
  let shoveT = 0
  const carShove = (dt: number) => {
    shoveT -= dt
    // (standing, walking, or already knocked down by it: on foot and his own to move — not in a seat, a scene, a ladder)
    if (!onFoot || cut || climb || passenger) return
    const hp = hero.pos
    const meet = (x: number, y: number, z: number, h: number, cx: number, cz: number, hx: number, hz: number, vx: number, vz: number) => {
      const sp = Math.hypot(vx, vz)
      if (sp < 0.5 || Math.abs(hp.y - y) > 2.4) return
      // (where he stands in the car's own frame — x to its right, z to its tail — and how it moves in it)
      const c = Math.cos(h), s = Math.sin(h), dx = hp.x - x, dz = hp.z - z
      const lx = dx * c - dz * s - cx, lz = dx * s + dz * c - cz, lvz = vx * s + vz * c
      const R = 0.3, ox = hx + R - Math.abs(lx), oz = hz + R - Math.abs(lz)
      if (ox <= 0 || oz <= 0) return
      const sideOf = Math.sign(lx) || (Math.random() < 0.5 ? -1 : 1)
      let ex = 0, ez = 0
      // RUN INTO by its nose (or its tail, reversing): out ahead of it — and ASIDE, to the side he's on, as fast as it
      // comes: clear of its way in a few frames, not carried on its bumper
      if (oz < ox && Math.sign(lz) === Math.sign(lvz) && Math.abs(lvz) > 1) { ez = Math.sign(lz) * oz; ex = sideOf * Math.min(ox, Math.max(6, Math.abs(lvz) * 1.3) * dt) }
      // (brushed by its side, or it only creeps: out by the nearer face)
      else if (ox < oz) ex = sideOf * ox
      else ez = Math.sign(lz || 1) * oz
      hero.shove(ex * c + ez * s, -ex * s + ez * c)
      if (shoveT > 0) return
      shoveT = 0.6
      // (the blow's follow-through: along with it a little, and aside)
      const side = sideOf * Math.min(5, 1.5 + sp * 0.5)
      hero.push(vx * 0.35 + side * c, vz * 0.35 - side * s)
      if (sp > 6) hero.knockdown(0.8)
      audio.impact('crash', Math.min(1, sp / 14) * 0.5)
    }
    if (car.sim && car.model) { const v = car.sim.body.linvel(), b = car.bodyBox; meet(car.pos.x, car.pos.y, car.pos.z, car.sim.heading, b.cx, b.cz, b.hx, b.hz, v.x, v.z) }
    if (coop) for (const o of coop.remotes.carBoxes()) meet(o.x, o.y, o.z, o.heading, o.cx, o.cz, o.hx, o.hz, o.vx, o.vz)
  }
  /** (twice a second, in co-op) the places we know that the crew doesn't, as we pass them: found for the crew. */
  let crewT = 0
  const crewTick = (dt: number) => {
    if (!coop || coop.session.closed || (crewT -= dt) > 0) return
    crewT = 0.5
    // (THE HOST'S OWN told to the room: 8 a tick — hostBrings)
    for (let n = 0; n < 8 && ownToTell.length; n++) { const [what, id] = ownToTell.shift()!; coop.session.unlock(what, id) }
    const p = ride.pos
    for (const l of world.places) {
      if (crewFound.has(l.id) || !world.landmarks.found.has(l.id) || regions.ofTower(l.id) || (l.x - p.x) ** 2 + (l.z - p.z) ** 2 > (l.r + 40) ** 2) continue
      crewFound.add(l.id)
      coop.session.unlock(1, l.id)
    }
  }

  // ---- THE REPAIR SHOPS (GTA's) — the tow brings a wreck to one and it's mended there (shopRepair); driven to, their
  //      GARAGE (below: the yellow circle on the apron)
  /** (the harness) the last repair's price and what was paid */
  let lastRepair: { cost: number; paid: number } | null = null
  /** Mended at shop `s`: held in the bay, the door rolled down while the camera waits outside, the car mended, paid
   *  (what it costs, or all you have), the door up again. `extra`: the tow. */
  const shopRepair = (s: Shop, extra: number) => {
    const dm = car.damage
    if (!dm) return
    holdCar('shop', true)
    const cr = Math.cos(s.l.rot), sr = Math.sin(s.l.rot), D = SHOP.d / 2
    const W = (lx: number, ly: number, lz: number) => new GFX.Vector3(s.l.x + lx * cr + lz * sr, s.l.y + ly, s.l.z - lx * sr + lz * cr)
    const eye = W(3.2, 3.0, D + 10.5), at = W(0, 1.8, D)
    let t = 0, mended = false
    cineOn(true)
    cut = () => {}
    camHold = (dt) => {
      t += dt
      camera.position.copy(eye)
      camera.lookAt(at)
      camera.updateMatrixWorld()
      shops.setDoor(s, t < 0.4 ? 0 : t < 1.7 ? (t - 0.4) / 1.3 : t < 3.4 ? 1 : 1 - (t - 3.4) / 1.3)
      if (!mended && t > 2.4) {
        mended = true
        const cost = Math.min(dm.cost + extra, journal.coins)
        lastRepair = { cost: dm.cost + extra, paid: cost }
        dm.repair()
        if (cost > 0) { journal.coins -= cost; keepJournal(); readouts.coins(journal.coins, -cost) }
        audio.chime()
        toast(cost > 0 ? `${s.l.name} · repaired   −${cost} ◆` : `${s.l.name} · repaired`, 4000)
      }
      if (t > 4.9) {
        shops.setDoor(s, 0)
        // (OUT ON THE APRON, past the circle, facing away — 2026-12-13, the user: "when Hank takes me to the garage and I
        //  come out, I go into the garage again because of the yellow circle": the car was left in the bay facing in, and
        //  backing out crossed the circle. Now where a car leaves the garage — clearSpot — and a moment's quiet)
        const out = clearSpot(s)
        physics.follow(out.x, out.z)
        car.sim?.place(out.x, physics.surface(out.x, out.z, world.map.height(out.x, out.z)) + 0.6, out.z, out.heading)
        garageQuiet = 1.5
        holdCar('shop', false)
        camHold = null
        cut = null
        cineOn(false)
        chase.snap()
      }
    }
  }
  // ---- THE GARAGE (2026-12-03 — docs/GARAGE.md; the user: "show a yellow circle like in GTA, and when you go there
  //      it shows your garage — upgrades, paint, repair, each for money"): drive into a repair shop's circle slowly and
  //      the car is taken into the bay, the door comes down, and the GARAGE opens over it (ui/Garage.ts) — the camera
  //      round the car (GarageSet.ts: the workshop inside, the car turned by a drag), everything else of the world taken
  //      out of the draw and its updates stopped while you're in there (garageFocus — the user: "at that time unload
  //      the cost-consuming things"). In co-op ONE player a garage (the server's lock — `garage` on the wire): the
  //      others see its door down and its circle red, and are told who's in it. The pause menu's GARAGE works anywhere.
  /** (settle: seconds the physics still runs — the car let down onto its wheels after it's put in the bay; then the
   *  physics stops till you leave: nothing moves in there but what the turntable turns) */
  interface InGarage { s: Shop; ui: Garage | null; cam: GarageCam; driven: string; at: { x: number; y: number; z: number; heading: number }; light: ReturnType<typeof studioLight> | null; stash: GFX.Group | null; leaving: boolean; settle: number }
  let garage: InGarage | null = null
  /** THE ROOM (GarageRoom.ts): built the first time a garage is entered, kept (3 draws, ~0.6 MB) */
  let garageRoom: GarageRoom | null = null
  /** The circle we were last taken in by (not again till we've left it); the "slow down" said a moment ago. */
  let garageNear: Shop | null = null
  let garageSlowT = 0
  /** (s) since leaving a garage: no circle opens one (garageWatch) */
  let garageQuiet = 0
  /** (the harness) what the last garage visit saw */
  const garageLog: string[] = []
  const garageWatch = (dt: number) => {
    garageSlowT -= dt
    // (co-op, 2026-12-04 — the user: "all can use it": no garage held by anyone; each player's garage is their own room.
    //  Ours shown as ours: its door down behind us)
    for (const sh of shops.list) shops.setBusy(sh, garage?.s === sh ? 'mine' : 'free')
    if (garage) return
    const free = driving && !onFoot && !riding && !flying && !passenger && !cut && !camHold && !climb && !pause && !behindTitle && !mapView.isOpen && car.sim
    // (our car on another player's wrecker — co-op, Wrecker.ts: their truck backed onto the circle delivers us, as ours
    //  does in solo)
    const lift = free ? wrecker.lifterAt : null
    const s = free ? shops.markAt(car.pos.x, car.pos.z) ?? (lift ? shops.markAt(lift.x, lift.z) : null) : null
    garageQuiet -= dt
    if (!s) { garageNear = null; return }
    if (garageQuiet > 0) garageNear = s
    if (s === garageNear) return
    // (IN AN EVENT — 2026-12-22, coopall: a convoy ending at Northfork Repairs rolled its cars onto the circle and into the
    //  garage under the result, held there — the next event's offer couldn't be taken. Not while it's ours past its
    //  call, result too, nor in a solo time race: drive off and back on once it's over)
    if (soloRace?.mine || (coopEvents?.mine && coopEvents.state?.phase !== 'call')) {
      garageNear = s
      toast('Not during an event — drive back onto the circle once it\'s over', 3200)
      return
    }
    if (car.speedKmh > 25) { if (garageSlowT <= 0) { toast('Slow down to drive into the garage', 1800); garageSlowT = 3 } return }
    // (TOWING someone in — Winch.ts, their line on our car: the circle is theirs; we drive on over it and it opens for them)
    if (winch.towing) { if (garageSlowT <= 0) { toast('Towing — drive on over the circle: the garage opens for the car on your line', 3200); garageSlowT = 6 } return }
    // THE WRECKER (Wrecker.ts): our car up on its lift — DELIVERED: we're in it, in the garage; another's car on it —
    // their game opens theirs (our truck on the circle, them in their seat), and our lift lets go when it does; the
    // wrecker alone — it's the garage's, not ours to tune
    // (ANOTHER'S CAR — DRIVE: their garage, not ours to tune or paint)
    if (borrow) {
      if (garageSlowT <= 0) { toast(`It's ${borrow.name}'s car — the garage is theirs to use`, 3000); garageSlowT = 6 }
      garageNear = s
      return
    }
    if (wrecker.driving) {
      if (wrecker.carryingOwn) { garageNear = s; void wrecker.deliver(s).then((ok) => { if (ok) void enterGarage(s) }); return }
      if (wrecker.carryingOther) { if (garageSlowT <= 0) { toast('Delivering — stop on the circle: the garage opens for its driver in their seat', 3200); garageSlowT = 6 } return }
      if (garageSlowT <= 0) { toast('The wrecker stays out — bring a car in on its lift (I)', 3200); garageSlowT = 6 }
      garageNear = s
      return
    }
    garageNear = s
    void enterGarage(s)
  }
  /** EVERYTHING BUT THE CAR OUT OF THE DRAW: the scene's other children put in one group kept OUT of the scene — none is
   *  drawn, culled, sorted, walked or has its matrices updated (the renderer lets their draws go from its layer once, on
   *  the way in, and takes them back on the way out — both under the fade); each still has a parent, so nothing that
   *  adds itself back when it has none does; each keeps its place to go back to. The world's updates stopped
   *  (World.focus), the workshop's light (GarageSet studioLight). */
  const garageFocus = (g: InGarage, on: boolean) => {
    // (inside: none of the world's sound — the user, 2026-12-04; Audio.indoors)
    audio.indoors = on
    if (on) {
      const room = (garageRoom ??= new GarageRoom())
      room.enter()
      const bb = car.bodyBox
      room.place(g.at.x, g.at.y, g.at.z, g.at.heading, bb.hx, bb.hz)
      // (the car's own contact shadow stays out — it lies on the land; the turntable has the car's shadow on it)
      const keep = new Set<GFX.Object3D>([car.root, winch.group, room.group])
      const stash = new GFX.Group()
      stash.visible = false
      const out = scene.children.filter((o) => !keep.has(o))
      g.stash = stash
      stash.userData.order = scene.children.slice()
      for (const o of out) { scene.remove(o); stash.children.push(o); o.parent = stash }
      if (!room.group.parent) scene.add(room.group)
      room.group.visible = true
      world.focus(true)
      g.light = studioLight(atmos, g.at.heading)
      document.body.classList.add('oth-garage')
    } else {
      const stash = g.stash
      if (stash) {
        const order = stash.userData.order as GFX.Object3D[], now = scene.children.filter((o) => o !== stash && o !== garageRoom?.group)
        for (const o of stash.children) o.parent = scene
        stash.children.length = 0
        scene.remove(stash)
        if (garageRoom) { scene.remove(garageRoom.group); garageRoom.group.visible = false }
        // (back in the order they were in, anything added meanwhile after them)
        const seen = new Set<GFX.Object3D>(), all: GFX.Object3D[] = []
        for (const o of [...order, ...now]) if (o !== garageRoom?.group && !seen.has(o)) { seen.add(o); all.push(o); o.parent = scene }
        scene.children.length = 0
        scene.children.push(...all)
        g.stash = null
      }
      world.focus(false)
      if (g.light) { restoreLight(atmos, g.light); g.light = null }
      document.body.classList.remove('oth-garage')
    }
  }
  /** OUT OF THE GARAGE, CLEAR OF EVERY OTHER CAR (2026-12-04 — the user: "all can use it … when they come out make sure
   *  each user's car is placed correctly, no collision and overlapping"): the apron's spot past the circle if it's free,
   *  else the next free one along the apron and further out — free of the other players' cars and walkers (driven or
   *  parked: Remotes.occupied), the companion's car, the plane, the bike — each one's size and ours, 1.2 m between. */
  /** what stands on the ground: a circle (r), or a box (h heading, hx hz its half sizes) */
  // (Foot, footGap — how far apart two footprints are, box to box: freeSpot.ts)
  // ---------------------------------------------------------------------------------------------- CALL VEHICLE
  // 2026-12-07 — the user: "if I am 500 m away from my car I need a button that shows CALL VEHICLE; it spawns next to
  // me, where there's free space, colliding with or overlapping nothing". On foot, CALL_AT m or more from your car: the
  // button (X); pressed, the car stands beside you — on rings out from you (5 → 30 m), the first spot that's dry land,
  // no steeper than a third, no tree within its width, near your own height, its box meeting nothing static
  // (Physics.boxFree: a wall, a place, a rock, a prop) and 1 m clear of every car, plane, bike and player we draw.
  const CALL_AT = 500
  const callBtn = document.createElement('button')
  callBtn.className = 'oth-callcar'
  callBtn.innerHTML = '<kbd>X</kbd><b>Call vehicle</b><span></span>'
  const callDist = callBtn.querySelector('span') as HTMLElement
  document.body.appendChild(callBtn)
  const callable = (): boolean => onFoot && !cut && !garage && !pause && !passenger && !!car.sim && !!car.model && !mapView.isOpen && !car.stowed && !borrow
    && Math.hypot(car.pos.x - hero.pos.x, car.pos.z - hero.pos.z) >= CALL_AT
  let callShown = false, callKm = ''
  /** (the HUD's slow tick) the button shown while it can be used, the car's distance on it */
  const callHud = () => {
    // (OUR CAR OUT WITH ANOTHER — DRIVE: X won't take it from them — the button says who has it)
    const busy = !!lent && onFoot && !passenger && !cut && !garage && !pause && !mapView.isOpen && !!lent.last && Math.hypot(lent.last.p[0] - hero.pos.x, lent.last.p[2] - hero.pos.z) >= CALL_AT
    callBtn.classList.toggle('busy', busy)
    if (busy) {
      if (!callShown) { callShown = true; callBtn.classList.add('on') }
      const t = `${nameOf(lent!.to)} is driving it`
      if (t !== callKm) { callKm = t; callDist.textContent = t }
      return
    }
    const on = callable()
    if (on !== callShown) { callShown = on; callBtn.classList.toggle('on', on) }
    if (!on) return
    const km = (Math.hypot(car.pos.x - hero.pos.x, car.pos.z - hero.pos.z) / 1000).toFixed(1) + ' km'
    if (km !== callKm) { callKm = km; callDist.textContent = km }
  }
  /** Where the car can stand beside you, facing your way — null if nowhere within 30 m */
  const callSpot = (): { x: number; z: number; heading: number } | null => {
    const half = car.half, m = car.model!.half, h = hero.heading, hx = hero.pos.x, hz = hero.pos.z, y0 = map.height(hx, hz)
    const others: Foot[] = [{ x: hx, z: hz, r: 0.6 }, ...(coop && !coop.session.closed ? coop.remotes.occupied() : [])]
    const cc = companion?.car
    if (cc?.root.visible && cc.model) others.push({ x: cc.root.position.x, z: cc.root.position.z, r: Math.hypot(cc.half.x, cc.half.z) })
    if (companion) others.push({ x: companion.hero.pos.x, z: companion.hero.pos.z, r: 0.6 })
    if (plane.root.visible) others.push({ x: plane.root.position.x, z: plane.root.position.z, r: 7 })
    if (moto.root.visible) others.push({ x: moto.root.position.x, z: moto.root.position.z, r: 1.3 })
    if (trailer?.model.root.visible && !trailer.hitched) others.push({ x: trailer.model.root.position.x, z: trailer.model.root.position.z, r: 3.5 })
    // (the search — teleportSpot: one of our own places, nearest you first, you and everyone kept clear; 30 m first)
    { const s = teleportSpot(hx, hz, h, { reach: 30, others, min: 3 }); if (s && Math.hypot(s.x - hx, s.z - hz) <= 90) return { x: s.x, z: s.z, heading: s.heading } }
    const r = Math.hypot(half.x, half.z)
    for (const d of [5, 6.5, 8, 10, 12.5, 15, 18, 22, 26, 30]) {
      const n = Math.max(10, Math.round(d * 1.4))
      for (let k = 0; k < n; k++) {
        // (the right first — the way you'd step aside —, then round both ways)
        const j = k === 0 ? 0 : (k & 1 ? 1 : -1) * Math.ceil(k / 2), a = -h + (j / n) * Math.PI * 2
        const x = hx + Math.cos(a) * d, z = hz + Math.sin(a) * d
        // (clearAt's own tests, but for the whole country — its inBox is the valley's grid alone: out in the outland
        //  every spot failed it)
        if (Math.abs(x) > map.play - 60 || Math.abs(z) > map.play - 60 || map.waterAt(x, z) !== null) continue
        const y = map.height(x, z)
        if (Math.abs(y - y0) > 3 || Math.abs(map.height(x + r, z) - y) > 0.3 * r || Math.abs(map.height(x, z + r) - y) > 0.3 * r) continue
        if (world.trees.nearestIndex(x, z, r + 0.3, 0) >= 0) continue
        if (!others.every((o) => footGap({ x, z, r, h, hx: half.x, hz: half.z }, o) >= 1)) continue
        if (!physics.boxFree(x, z, h, m.x + 0.3, m.z + 0.3, m.y * 2)) continue
        return { x, z, heading: h }
      }
    }
    return null
  }
  const callVehicle = () => {
    if (lent) { toast(`${nameOf(lent.to)} is driving your car — it comes back when they get out`, 3000); return }
    if (!callable()) return
    if (car.damage?.wrecked) { toast('Your car is a burnt-out shell — call Hank (the wheel): he tows it to a garage', 3800); return }
    const at = callSpot()
    if (!at) { toast('No room for the car here — try a clearer spot', 3000); return }
    // (out of where it stood — held or settling —, set down beside you, then parked again: it settles on its wheels)
    if (car.parked) car.unpark(at); else car.placeAt(at.x, at.z, at.heading)
    car.park()
    callShown = false; callBtn.classList.remove('on')
    toast('Your car is here', 2200)
    audio.chime()
  }
  callBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); callVehicle() })
  /** TELEPORT — TO A TOWER (2026-12-14: anywhere unlocked; 2026-12-15 — the user: "it must be only to the tower, not
   *  anywhere: once a tower is unlocked you can teleport to that tower only"): the towers of the regions that show
   *  unlocked are the map's teleport points (in co-op the host's — the map shown is the host's); you, in your car, set
   *  down beside it — its ladder's side first, 9 m and more from its middle, on dry, level-enough ground clear of trees
   *  and of the others' cars. Null: done. */
  const teleportTower = (l: Landmark): string | null => {
    const reg = regions.ofTower(l.id)
    if (!reg || !regions.unlocked.has(reg.id)) return 'Climb this tower first'
    if (!car.sim || !car.model || cut || climb || garage || passenger || flying || chute || riding) return "Can't teleport right now"
    // (IN A RACE — the solo time race run, or a co-op event you're in from its count on: no fast travel, as GTA's in a
    //  mission — a tower by the finish won a time race, a peak's tower a hill climb, and a hider took himself off the
    //  ground — eventplay.mjs, 2026-12-16)
    if (soloRace?.mine || (coopEvents?.mine && coopEvents.state?.phase !== 'call')) return 'Not during a race'
    if (trailer?.hitched) return 'Unhitch the trailer first'
    if (winch.attached) return 'Unhook the winch first'
    if (wreckerRef?.lifting) return 'Let the lifted car down first'
    if (car.damage?.wrecked) return 'Your car is a burnt-out shell — call Hank'
    const h0 = car.sim.heading
    const others: Foot[] = [...(coop && !coop.session.closed ? coop.remotes.occupied() : [])]
    const cc = companion?.car
    if (cc?.root.visible && cc.model) others.push({ x: cc.root.position.x, z: cc.root.position.z, r: Math.hypot(cc.half.x, cc.half.z) })
    if (plane.root.visible) others.push({ x: plane.root.position.x, z: plane.root.position.z, r: 7 })
    // (the search — teleportSpot — from 14 m out on the ladder's side: that side first, one of our own places — two
    //  players teleporting to one tower at once never given one spot; the tower's legs and deck its `solid`)
    const f = ladderFoot(l), a0 = Math.atan2(f.z - l.z, f.x - l.x)
    const s = teleportSpot(l.x + Math.cos(a0) * 14, l.z + Math.sin(a0) * 14, h0, { reach: 105, others })
    if (!s) return 'No room by that tower right now'
    const spot = { x: s.x, z: s.z, heading: s.heading }
    if (onFoot) { hero.hide(); onFoot = false; winch.keysOn = true }
    if (car.parked) car.unpark(spot); else car.placeAt(spot.x, spot.z, spot.heading)
    seatDriver()
    chase.frame(9, 1.6); chase.snap()
    toast('Teleported', 2000)
    audio.chime()
    return null
  }
  window.addEventListener('keydown', (e) => { if (e.code === 'KeyX' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && callShown && !document.body.classList.contains('oth-build')) callVehicle() })
  const clearSpot = (s: Shop): { x: number; z: number; heading: number } => {
    const base = shops.leaveSpot(s), half = car.half
    const others: Foot[] = [...(coop && !coop.session.closed ? coop.remotes.occupied() : [])]
    const cc = companion?.car
    if (cc?.root.visible && cc.model) others.push({ x: cc.root.position.x, z: cc.root.position.z, r: Math.hypot(cc.half.x, cc.half.z) })
    if (plane.root.visible) others.push({ x: plane.root.position.x, z: plane.root.position.z, r: 7 })
    if (moto.root.visible) others.push({ x: moto.root.position.x, z: moto.root.position.z, r: 1.3 })
    // (ours: its box, a little grown — the panels' own size, the mirrors past them: 1 m clear of everything, box to box)
    const free = (x: number, z: number) => others.every((o) => footGap({ x, z, r: Math.hypot(half.x, half.z), h: base.heading, hx: half.x, hz: half.z }, o) >= 1)
    // (across the apron and out along the track: 5 m apart across, 7 out; never far from the circle's height — not
    //  up a bank or down a drop)
    const y0 = world.map.height(base.x, base.z)
    const sr = Math.sin(s.l.rot), cr = Math.cos(s.l.rot)
    // (the others in this garage with us may come out this very moment — none of them on the apron yet to be kept clear
    //  of: each of us starts at our own spot along the list, BY OUR PLACE IN THE ROOM (four at most — four spots apart).
    //  2026-12-05: it was our place among those in this garage — but the first one out leaves that list before the
    //  other has chosen, and their car isn't on our screen on the apron yet: both took the first spot, 2.3 m into each
    //  other — coopgarage.mjs)
    let first = 0
    if (coop && !coop.session.closed) {
      const ses = coop.session, room = [ses.me.sid, ...ses.remotes.keys()]
      first = room.sort((a, b) => a - b).indexOf(ses.me.sid)
    }
    const spots = ([[0, 0], [5, 0], [-5, 0], [0, 7], [5, 7], [-5, 7], [10, 0], [-10, 0], [10, 7], [-10, 7], [0, 14], [5, 14], [-5, 14], [0, 21], [10, 14], [-10, 14], [5, 21], [-5, 21]] as [number, number][])
    for (let i = 0; i < spots.length; i++) {
      const [ax, az] = spots[(first + i) % spots.length]
      const x = base.x + ax * cr + az * sr, z = base.z - ax * sr + az * cr
      if (Math.abs(world.map.height(x, z) - y0) > 1.4 || shops.inBay(x, z)) continue
      if (free(x, z)) return { x, z, heading: base.heading }
    }
    return base
  }
  const enterGarage = async (s: Shop) => {
    winch.stow()   // (a line out — round a tree, on the car that towed us in: let go, back on its drum)
    holdCar('garage', true)
    cut = () => {}
    releaseMouse()
    gameplayStop()
    chat.close()
    const spot = shops.spot(s)
    const bb = car.bodyBox
    const g: InGarage = (garage = { s, ui: null, cam: new GarageCam({ hx: bb.hx, hz: bb.hz, h: carHeight(), wheel: frontLeft() }), driven: car.id, at: { x: spot.x, y: 0, z: spot.z, heading: spot.heading }, light: null, stash: null, leaving: false, settle: 1.2 })
    shops.setBusy(s, 'mine')
    garageLog.push(`in ${s.l.id}`)
    // (co-op: the others told — their copy of our car in the bay not drawn, not in their way; never refused)
    if (coop && !coop.session.closed) coop.session.garageIn(s.l.id)
    await fadeAround(() => {
      physics.follow(spot.x, spot.z)
      g.at.y = physics.surface(spot.x, spot.z, world.map.height(spot.x, spot.z))
      car.sim!.place(spot.x, g.at.y + 0.6, spot.z, spot.heading)
      shops.setDoor(s, 1)
      garageFocus(g, true)
      g.cam.view('orbit', true)
      // (the turntable: the car drawn turned on it and raised by it, the table turned with it)
      camHold = (dt) => {
        const room = garageRoom
        if (!room) return
        g.settle -= dt
        g.cam.update(camera, dt, room.group, camera.aspect)
        cineFov = g.cam.fov
        car.show = { yaw: g.cam.turn, lift: TABLE.lift }
        room.turn(g.cam.turn)
      }
    }, s.l.name)
    if (garage !== g) return
    g.ui = new Garage(garageHost(g))
  }
  const leaveGarage = () => {
    const g = garage
    if (!g || g.leaving) return
    g.leaving = true
    g.ui?.close()
    g.ui = null
    garageLog.push(`out ${g.s.l.id}`)
    void fadeAround(async () => {
      // (the car looked at put back for the one driven; its own paint on it — a car that won't load (its model failed)
      //  leaves us in the one in the bay, said; the way out goes on whatever: half-way, the world stayed hidden, the
      //  camera on the turntable, the pause menu shut — the game "stuck", 2026-12-06)
      if (car.id !== g.driven) {
        car.paint = loadSettings().paints[g.driven] ?? null
        try { await car.setCar(g.driven) } catch (e) { console.error('garage: the car would not load', e); carFailed(g.driven); car.setPaint(loadSettings().paints[car.id] ?? null) }
      } else car.setPaint(loadSettings().paints[car.id] ?? null)
      garageFocus(g, false)
      car.show = null
      const at = clearSpot(g.s)
      physics.follow(at.x, at.z)
      car.sim?.place(at.x, physics.surface(at.x, at.z, world.map.height(at.x, at.z)) + 0.6, at.z, at.heading)
      shops.setDoor(g.s, 0)
      // (the circle passed on the way out: the frames between the bay and the apron draw the car half-way — in the
      //  circle — and were read as driving in again: the garage shut and opened at once. A moment's quiet: a circle the
      //  car is in then is the one it's leaving — it opens again once the car has left it and come back)
      garageQuiet = 1.5
      camHold = null
      cut = null
      cineFov = null
      holdCar('garage', false)
      garage = null
      // (the cars looked at and not driven off in: off the GPU — they were kept for the garage's quick switching)
      releaseVehicles(0)
      shops.setBusy(g.s, 'free')
      if (coop && !coop.session.closed) coop.session.garageOut(g.s.l.id)
      chase.snap()
      clock.getDelta()
    }, 'Out of the garage')
    gameplayStart()
  }
  /** What the garage screen asks of the game — in the garage (`g`) or from the pause menu. */
  const garagePay = (price: number): boolean => {
    if (price <= 0) return true
    if (journal.coins < price) return false
    journal.coins -= price
    keepJournal()
    readouts.coins(journal.coins, -price)
    return true
  }
  const garageKits = { have: () => journal.kits ?? 0, buy: (): string => {
    const n = journal.kits ?? 0
    if (n >= KIT.carry) return `You carry ${KIT.carry} repair kits already`
    if (!garagePay(KIT.price)) return `A repair kit is ${KIT.price} ◆ — you have ${journal.coins}`
    journal.kits = n + 1; keepJournal(); readouts.kits(journal.kits)
    audio.chime()
    return `Repair kit bought — ${journal.kits} in the boot`
  } }
  const garageHost = (g: InGarage | null): GarageHost => ({
    where: g ? 'shop' : 'pause',
    shopName: g?.s.l.name,
    journal: () => journal,
    spend: garagePay,
    keep: keepJournal,
    current: () => (g ? g.driven : car.id),
    chime: () => audio.chime(),
    onUpgrades: (id) => { if (id === car.id) car.retune() },
    onSettings: (st, key) => applySettings(st, key),
    kits: garageKits,
    repair: {
      report: () => (car.damage && (!g || car.id === g.driven) ? car.damage.report : null),
      cost: () => car.damage?.cost ?? 0,
      ...(g ? { fix: (): number => {
        const dm = car.damage
        if (!dm) return 0
        const cost = Math.min(dm.cost, journal.coins)
        lastRepair = { cost: dm.cost, paid: cost }
        dm.repair()
        if (cost > 0) { journal.coins -= cost; keepJournal(); readouts.coins(journal.coins, -cost) }
        return cost
      } } : {}),
    },
    ...(g ? {
      onPick: (r: 'car' | 'moto', carId: string) => { if (r === 'car') { g.driven = carId; if (car.id !== carId) void garagePreview(g, carId) } },
      preview: (id: string, onProgress?: (f: number) => void) => garagePreview(g, id, onProgress),
      previewPaint: (hex: string | null) => car.setPaint(hex ?? loadSettings().paints[car.id] ?? null),
      cam: { drag: (dx: number, dy: number) => g.cam.drag(dx, dy), release: () => g.cam.release(), zoom: (k: number) => g.cam.zoom(k), view: (v) => g.cam.view(v), spin: (d: number) => g.cam.spin(d), frame: (f) => g.cam.setFrame(f) },
      onClose: leaveGarage,
    } : {
      gps: (): string => {
        const p = ride.pos, s = shops.nearest(p.x, p.z, (q) => regions.open(q.l.x, q.l.z)) ?? shops.nearest(p.x, p.z)
        if (!s) return 'No garage on this map'
        guide.set({ world: world.id, x: s.mark.x, z: s.mark.z, name: s.l.name }, ride.pos)
        return `GPS set: ${s.l.name}, ${(Math.hypot(s.l.x - p.x, s.l.z - p.z) / 1000).toFixed(1)} km — drive into its yellow circle`
      },
      onClose: () => {},
    }),
    ...(coop && !coop.session.closed ? { onWear: (title: string, gear: string[]) => coop!.session.wear(title, gear) } : {}),
    onLook: (_title: string, gear: string[]) => { myGear = gear.slice() },
  })
  /** The car's front-left wheel (car space: −x its left, −z its front) — the garage's WHEEL view. */
  const frontLeft = (): [number, number, number] | null => {
    const w = car.model?.wheelPos
    if (!w?.length) return null
    const fl = w.reduce((a, b) => (b[0] < 0 && b[2] < a[2] ? b : a), w.find((q) => q[0] < 0) ?? w[0])
    return [fl[0], fl[1], fl[2]]
  }
  /**
   * THE MENUS' GARAGE (2026-12-04 — the user, of the title's: "still the same, not a room, no rotation, no glb";
   * "make the menu garage the same as the in-game garage"): the title's and PAUSE › GARAGE's screen over the same ROOM
   * and TURNTABLE, a scene of its own — the room (GarageRoom, the shop's), a car shown (a RemoteCar: its model only — no
   * physics, nothing of ours touched: where we are, what we drive, the journey all as they were), the camera round it.
   * While it's up the game's frame draws that scene and nothing else — the world's updates, its physics, its sound
   * stopped (behind the title too: the game loading there). The scene and its camera made once, kept.
   */
  interface MenuStage { cam: GarageCam; show: RemoteCar; light: ReturnType<typeof studioLight>; id: string; last: number }
  let menuStage: MenuStage | null = null
  /** (the menus' garage just shut — over the pause menu the world is drawn once again under it, not the room left) */
  let stageShut = false
  let stageScene: GFX.Scene | null = null
  let stageCamera: GFX.PerspectiveCamera | null = null
  const stageQ = new GFX.Quaternion(), stageUp = new GFX.Vector3(0, 1, 0)
  const wheelOf = (m: { wheelPos: number[][] } | null): [number, number, number] | null => {
    const w = m?.wheelPos
    if (!w?.length) return null
    const fl = w.reduce((a, b) => (b[0] < 0 && b[2] < a[2] ? b : a), w.find((q) => q[0] < 0) ?? w[0])
    return [fl[0], fl[1], fl[2]]
  }
  const openMenuStage = (first: string, quiet = false) => {
    if (menuStage || garage) return null
    const room = (garageRoom ??= new GarageRoom(quiet))
    if (!quiet) room.enter()
    const scene = (stageScene ??= new GFX.Scene())
    stageCamera ??= new GFX.PerspectiveCamera(40, innerWidth / innerHeight, 0.1, 200)
    // (the land's shadows not on it — they're baked for where the world is, not for the room)
    const shadowOff = { uniforms: { ...shadow.uniforms, uShOn: { value: 0 }, uTreeShOn: { value: 0 } } } as unknown as TerrainShadow
    const show = new RemoteCar(map, atmos, shadowOff, env.farGrid)
    scene.add(show.root)
    room.place(0, 0, 0, 0, 1, 2.2)
    scene.add(room.group)
    room.group.visible = true
    const cam = new GarageCam({ hx: 1, hz: 2.2, h: 1.8 })
    cam.view('orbit', true)
    const st: MenuStage = { cam, show, light: studioLight(atmos, 0), id: '', last: performance.now() }
    menuStage = st
    // (quiet — warmed behind the title, unseen: the page's garage look not put on — it hides all but the 3D view, and
    //  the room showed through the title for a moment, 2026-12-04)
    if (!quiet) {
      audio.indoors = true
      // (the game's HUD under the screen hidden, as in a shop's garage)
      document.body.classList.add('oth-garage')
    }
    const paintOf = (id: string) => loadSettings().paints[id] ?? factoryPaint(id)
    const bring = async (id: string, onProgress?: (f: number) => void) => {
      if (menuStage !== st || st.id === id) return
      try {
        // (warmed behind the title for a player about to choose the start's car: its outside, already there — the whole one
        //  is 0.7 MB more before play, and CrazyGames counts them: ≤ 20)
        const outside = quiet && picking && (PICK_CARS as readonly string[]).includes(id)
        await loadVehicle(id, onProgress, outside)
        if (menuStage !== st) return
        await show.setCar(id, paintOf(id), outside)
      } catch (e) { console.error('garage: the car would not load', e); carFailed(id); return }
      if (menuStage !== st || show.id !== id || !show.model) return
      st.id = id
      const m = show.model
      cam.setCar(m.half.x, m.half.z, Math.max(1.2, Math.min(3.2, m.half.y * 2)), wheelOf(m))
      room.place(0, 0, 0, 0, m.half.x, m.half.z)
      if (!(quiet && picking)) releaseVehicles()
    }
    void bring(first)
    return {
      preview: bring,
      previewPaint: (hex: string | null) => { if (st.id) void show.setCar(st.id, hex ?? paintOf(st.id)) },
      cam: { drag: (dx: number, dy: number) => cam.drag(dx, dy), release: () => cam.release(), zoom: (k: number) => cam.zoom(k), view: (v: Parameters<GarageCam['view']>[0]) => cam.view(v), spin: (d: number) => cam.spin(d), frame: (f: Parameters<GarageCam['setFrame']>[0]) => cam.setFrame(f) },
      close: () => {
        if (menuStage !== st) return
        menuStage = null
        stageShut = true
        scene.remove(show.root)
        show.dispose()
        scene.remove(room.group)
        room.group.visible = false
        restoreLight(atmos, st.light)
        audio.indoors = !!garage
        if (!garage) document.body.classList.remove('oth-garage')
        // (the cars looked at: off the GPU — ours and the others' kept, they're held)
        releaseVehicles(0)
      },
    }
  }
  /** (behind the title's loader) the menus' garage opened and drawn till its car is on the turntable and nothing of it is
   *  still compiling — 20 frames so, 10 s at most — then shut: its room kept, its pipelines made */
  const warmMenuStage = async () => {
    const t0 = performance.now()
    const s = openMenuStage(loadSettings().car, true)
    if (!s) return
    await new Promise<void>((res) => {
      let good = 0
      const tick = () => {
        const st = menuStage
        // (its pipelines compiling off the thread: none — the world's own warm queue isn't drawn meanwhile, not waited on)
        good = st && st.id && st.show.model && GFX.warm.inflight === 0 ? good + 1 : 0
        if (good >= 20 || performance.now() - t0 > 10000) res(); else requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    })
    s.close()
    garageLog.push(`stage warmed ${Math.round(performance.now() - t0)} ms`)
  }
  /** (the frame, while the menus' garage is up) the car on its turntable, the camera round it — that scene drawn */
  const stageFrame = (st: MenuStage) => {
    const now = performance.now(), dt = Math.min(0.1, (now - st.last) / 1000)
    st.last = now
    const camera = stageCamera!, room = garageRoom!
    camera.aspect = innerWidth / innerHeight
    st.cam.update(camera, dt, room.group, camera.aspect)
    camera.fov = st.cam.fov
    camera.updateProjectionMatrix()
    stageQ.setFromAxisAngle(stageUp, st.cam.turn)
    st.show.pose([0, TABLE.lift, 0], [stageQ.x, stageQ.y, stageQ.z, stageQ.w], 0, dt)
    st.show.root.visible = !!st.show.model
    room.turn(st.cam.turn)
    fsr?.begin()
    renderer.prepare(stageScene!, camera)
  }
  /** (in the garage) car `id` brought into the bay to be looked at, in its own paint, upgrades and all */
  const garagePreview = async (g: InGarage, id: string, onProgress?: (f: number) => void) => {
    if (car.id === id || garage !== g) return
    // (its model fetched first — once: loadVehicle keeps one promise a car, so a car asked for twice downloads once —
    //  the screen shows how far it's come)
    try { await loadVehicle(id, onProgress) } catch (e) { console.error('garage: the car would not load', e); carFailed(id); return }
    if (garage !== g || car.id === id) return
    car.paint = loadSettings().paints[id] ?? null
    try { await car.setCar(id) } catch (e) { console.error('garage: the car would not load', e); carFailed(id); return }
    if (garage !== g) return
    car.sim?.place(g.at.x, g.at.y + 0.35, g.at.z, g.at.heading)
    g.settle = 0.7
    const bb = car.bodyBox
    g.cam.setCar(bb.hx, bb.hz, carHeight(), frontLeft())
    garageRoom?.place(g.at.x, g.at.y, g.at.z, g.at.heading, bb.hx, bb.hz)
    releaseCars()
  }
  /** the car's height off the ground (its body box — the garage frames it by it) */
  /** the cars' models no car shows any more: the last few kept, older ones off the GPU (loadModels.releaseVehicles) */
  const releaseCars = () => { releaseVehicles() }
  const carHeight = (): number => { const m = car.model; return m ? Math.max(1.2, Math.min(3.2, m.half.y * 2)) : 1.8 }
  /** (the map's fog made a slice a frame once the world's in — Regions.warm) */
  let fogWarm = false
  /** The garage he'd come from — the nearest in a region you've opened (any, if none) — and its door's spot. */
  const nearestGarage = (x: number, z: number) => {
    const s = shops.nearest(x, z, (g) => regions.open(g.l.x, g.l.z)) ?? shops.nearest(x, z)
    if (!s) return null
    const at = shops.spot(s)
    return { s, at, d: Math.hypot(at.x - x, at.z - z) }
  }
  /** THE TOW — Hank's, for a burnt-out shell (no roadside fix): onto his wrecker, a fade, and in the nearest garage,
   *  mended there AT THE GARAGE'S PRICE (2026-12-12 — the user: "it costs the same"; the tow's extra before). */
  const towToShop = () => {
    const p = car.pos, g = nearestGarage(p.x, p.z)
    if (!g || !car.sim) return
    const { s, at } = g
    void fadeAround(() => {
      hank.reset()
      // (on foot by it — a burning car throws you out: you ride in with Hank, at its wheel in the garage — else you
      //  were left where it burned, the car 700 m off)
      if (onFoot) { hero.hide(); onFoot = false; car.unpark(); winch.keysOn = true }
      physics.follow(at.x, at.z)
      car.sim!.place(at.x, physics.surface(at.x, at.z, world.map.height(at.x, at.z)) + 0.6, at.z, at.heading)
      garageNear = s
      // (Hank's price: half the garage's — HANK_SHARE)
      shopRepair(s, -Math.floor((car.damage?.cost ?? 0) * (1 - HANK_SHARE)))
    }, 'Hank tows it in…')
  }
  // ---------------------------------------------------------------------------------------------- CALL HANK
  /** Hank is called only with no garage nearer than this (m) — nearer, the wheel offers the GPS to it. */
  const HANK_FAR = num('hankfar', 500)
  /** HANK'S PRICE AND YOURS (2026-12-13 — the user: "for Hank it's half the amount, for you double"): a repair by Hank
   *  (or his tow) is half the garage's; mended on the spot by yourself, double. */
  const HANK_SHARE = 0.5, NOW_SHARE = 2
  const hankPrice = (cost: number) => Math.ceil(cost * HANK_SHARE)
  /** What makes him worth calling: the car badly hurt — half its damage, the panel's own mark (2026-12-28, the user: "it must
   *  show when the car gets damage like 50 %, not on 1 %") —, unable to go on, or the tank low. */
  const hankNeeded = () => (car.damage?.percent ?? 0) >= DMG_CALL_AT || stranded() || (car.fuelOn && car.fuel <= FUEL.lowAt)
  /** We may call him now: in our own car (not a wrecker, not a friend's), free to act, in the valley's world. */
  const hankMay = () => driving && !riding && !flying && !passenger && !cut && !garage && !film && !!car.sim && !car.stowed && !borrow && !wrecker.driving && car.id !== WRECKER && (!onFoot || hero.pos.distanceTo(car.pos) < 30)
  /** The car can't be driven to a garage: its engine dead, a burnt-out shell, the tank dry — Hank comes however near
   *  one is (2026-12-15: before, a dead car 400 m from a garage was offered the GPS to it). */
  const stranded = () => !!car.damage?.dead || !!car.damage?.wrecked || (car.fuelOn && car.dry)
  const callHank = () => {
    if (hank.active) return
    if (!hankMay()) { toast('Hank comes to your own car — be in it, or by it', 2800); return }
    const p = car.pos, g = nearestGarage(p.x, p.z)
    if (!g) { toast('No garage on this map — no Hank here', 2600); return }
    if (g.d < HANK_FAR && !tutHank && !stranded()) {
      guide.set({ world: world.id, x: g.at.x, z: g.at.z, name: g.s.l.name }, ride.pos)
      toast(`${g.s.l.name} is ${Math.round(g.d / 10) * 10} m away — GPS set: drive into its yellow circle`, 3600)
      return
    }
    if (!hank.call(g.at.x, g.at.z, tutHank)) { toast('Hank can\'t find a road to you — drive nearer one and call again', 3200); return }
    audio.radio()
    toast(`Hank: "On my way from ${g.s.l.name} — ${tutHank ? 'just round the corner.' : `about ${Math.max(10, Math.round(hank.eta / 5) * 5)} seconds.`}"`, 4200)
    hankTxt = ''
  }
  // THE DAMAGE CALL (2026-12-13 — the user: "if damage is like 60 % show an icon to call Hank or repair; for Hank it's
  // half the amount, for you double"): from 60 % (Damage.percent — ?dmgcall= the share) a panel under the coins in our
  // own car. ONE BUTTON AND ITS CHOICES since 2026-12-15 — the user, the car dead with two kits in the boot and only
  // "314 ◆" offered, greyed: "it must show a repair button, clicking on it will give 3 options: pay, use kit and Hank.
  // If no money then disable it, if no kit disable it, and if no money to call Hank disable it … the same on mobile …
  // same with petrol: if it's empty show a button — [a can] if we have one, else call Hank if we have money":
  //   REPAIR (5)  →  PAY · double the garage's (7) · USE KIT · n left (8) · CALL HANK · half the garage's (9)
  //   PETROL (6)  →  USE CAN · n left (8) · CALL HANK · what the fill costs (9)        — the tank EMPTY, no pump's card up
  // each choice greyed when it can't be had (the price shown all the same); the choices open to the panel's LEFT, so on
  // a phone it stays three rows tall, clear of the pedals. A car that can't move (the engine dead, a shell, the tank
  // dry) gets Hank however near a garage is (callHank). Gone while Hank is out, a menu, the map, the wheel, a cut.
  // (LATER — the user: "show ad to repair / to fill the tank": one more choice in dcRepair / dcPetrol.)
  const DMG_CALL_AT = num('dmgcall', 0.5)
  const SPANNER = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.7 6.3a4 4 0 0 0-5.4 5.2L3.5 17.3a1.8 1.8 0 0 0 2.6 2.6l5.8-5.8a4 4 0 0 0 5.2-5.4l-2.4 2.4-2.3-.4-.4-2.3z"/></svg>'
  const dmgCall = document.createElement('div')
  dmgCall.className = 'oth-dmgcall'
  const dcKeys = !isMobileDevice()
  dmgCall.innerHTML = `<div class="h">${SPANNER}<b></b><em></em></div><div class="rows"></div><div class="opts"></div>`
  document.body.appendChild(dmgCall)
  const dcHead = dmgCall.querySelector('b') as HTMLElement, dcPct = dmgCall.querySelector('em') as HTMLElement
  const dcIcon = dmgCall.querySelector('.h path') as SVGPathElement, DC_SPANNER = dcIcon.getAttribute('d') ?? ''
  const dcRows = dmgCall.querySelector('.rows') as HTMLElement, dcOpts = dmgCall.querySelector('.opts') as HTMLElement
  const repairHere = () => {
    const dm = car.damage
    if (!dm || dm.whole || dm.wrecked || dm.burning || kitBusy) return
    if (Math.abs(car.speedKmh) > 5) { toast('Stop the car to repair it here', 2200); return }
    const price = Math.ceil(dm.cost * NOW_SHARE)
    if (journal.coins < price) { toast(`Repairing here is ${price} ◆ — you have ${journal.coins}. Hank does it for ${hankPrice(dm.cost)} ◆`, 3600); return }
    journal.coins -= price; keepJournal(); readouts.coins(journal.coins, -price)
    lastRepair = { cost: price, paid: price }
    kitBusy = true
    audio.toolwork(1.6)
    toast('Repairing…', 1600)
    setTimeout(() => { kitBusy = false; if (car.damage !== dm) return; dm.repair(); hurtSaid = false; audio.chime(); toast(`Repaired here   −${price} ◆`, 3000) }, 1600)
  }
  /** (the least petrol Hank is called out for: a tenth of a tank) */
  const HANK_FUEL_LEAST = 0.1
  type DcOpt = { key: string; label: string; off: boolean; go: () => void }
  /** which button's choices are open */
  let dcOpen: '' | 'repair' | 'petrol' = ''
  const dcRepairOn = () => { const dm = car.damage; return !!dm && dm.percent >= DMG_CALL_AT }
  /** ANY DAMAGE (2026-12-28 — the user: "when damage comes a repair icon shows on top so any user will click it; at 50 % first
   *  tell them to call Hank"): under half, the spanner alone — a kit or paying behind it, no Hank; from half on the whole
   *  panel, opened by itself once, Hank first. */
  const dcHurt = () => !!car.damage && !car.damage.whole
  let dcTold = false
  const dcPetrolOn = () => car.fuelOn && car.dry && !pumpAt
  const dcShown = () => (dcHurt() || dcPetrolOn()) && hankMay() && !hank.active && !kitBusy && !canBusy && !pause && !mapView.isOpen
  /** REPAIR's choices: pay here, a kit from the boot, Hank */
  const dcRepair = (): DcOpt[] => {
    const dm = car.damage!, kits = journal.kits ?? 0, moving = Math.abs(car.speedKmh) > 5, past = dm.wrecked || dm.burning
    const pay = Math.ceil(dm.cost * NOW_SHARE), half = hankPrice(dm.cost)
    const g = nearestGarage(car.pos.x, car.pos.z), drive = !!g && g.d < HANK_FAR && !tutHank && !stranded()
    const bad = dcRepairOn(), hankOpt: DcOpt = !g ? { key: '9', label: 'Call Hank — no garage here', off: true, go: callHank }
      : drive ? { key: '9', label: `Garage ${Math.round(g.d / 10) * 10} m · GPS`, off: false, go: callHank }
        : { key: '9', label: `Call Hank · ${dm.wrecked || dm.dead ? 'tow ' : ''}${half} ◆`, off: journal.coins < half, go: callHank }
    return [
      ...(bad ? [hankOpt] : []),
      { key: '7', label: dm.burning ? 'Pay — on fire, get out' : dm.wrecked ? 'Pay — wrecked: Hank only' : `${moving ? 'Stop · pay' : 'Pay'} · ${pay} ◆`, off: past || moving || journal.coins < pay, go: repairHere },
      { key: '8', label: kits > 0 ? `${moving && !past ? 'Stop · use kit' : 'Use kit'} · ${kits} left` : 'Use kit · none left', off: past || moving || kits <= 0, go: useKit },
    ]
  }
  /** PETROL's choices: a can from the boot, Hank */
  const dcPetrol = (): DcOpt[] => {
    const cans = journal.cans ?? 0, moving = Math.abs(car.speedKmh) > 5, g = nearestGarage(car.pos.x, car.pos.z)
    const least = Math.ceil(FUEL.pricePerTank * HANK_FUEL_LEAST), can = journal.coins >= least, cost = can ? pumpFill().cost : fillPrice(car.fuel)
    return [
      { key: '8', label: cans > 0 ? `${moving ? 'Stop · use can' : 'Use can'} · ${cans} left` : 'Use can · none left', off: moving || cans <= 0, go: useCan },
      !g ? { key: '9', label: 'Call Hank — no garage here', off: true, go: callHank } : { key: '9', label: `Call Hank · fill ${cost} ◆`, off: !can, go: callHank },
    ]
  }
  const dcNow = (): DcOpt[] => (dcOpen === 'repair' ? dcRepair() : dcOpen === 'petrol' ? dcPetrol() : [])
  const dcKbd = (k: string) => (dcKeys ? `<kbd>${k}</kbd>` : '')
  let dcTxt = ''
  const dcDraw = () => {
    const on = dcShown()
    dmgCall.classList.toggle('on', on)
    if (!dcRepairOn()) dcTold = false
    if (!on) { dcTxt = ''; dcOpen = ''; return }
    // (an event's, a race's or a pump's card in the same corner: under it, never over its buttons — a phone hides it, index.html)
    if (dcKeys) {
      let under = 0
      for (const e of document.querySelectorAll('.oth-event.on')) under = Math.max(under, e.getBoundingClientRect().bottom)
      dmgCall.style.top = under ? `${Math.round(under + 8)}px` : ''
    }
    const rep = dcHurt(), pet = dcPetrolOn(), mini = !dcRepairOn() && !pet
    // (half damage, just now: the choices opened by themselves — Hank's first)
    if (dcRepairOn() && !dcTold) {
      dcTold = true; dcOpen = 'repair'
      const g = nearestGarage(car.pos.x, car.pos.z), near = !!g && g.d < HANK_FAR && !stranded()
      audio.radio()
      toast(`The car is badly damaged — ${near ? 'the garage is close: GPS' : 'call Hank'}${dcKeys ? ' (9)' : ''}, top right`, 5200)
    }
    if ((dcOpen === 'repair' && !rep) || (dcOpen === 'petrol' && !pet)) dcOpen = ''
    const opts = dcNow(), pc = rep ? Math.round(car.damage!.percent * 100) : 0, pct = pc ? `${pc} %` : ''
    const key = `${mini}|${rep}|${pet}|${pct}|${dcOpen}|${opts.map((o) => `${o.label}${o.off ? '-' : '+'}`).join('|')}`
    if (key === dcTxt) return
    dcTxt = key
    dcHead.textContent = rep ? 'Damage' : 'Out of petrol'
    dcPct.textContent = pct
    dcIcon.setAttribute('d', rep ? DC_SPANNER : ICONS.can)
    dmgCall.classList.toggle('open', !!dcOpen)
    dmgCall.classList.toggle('mini', mini)
    dcRows.innerHTML = (rep ? `<button data-a="repair" title="Repair"${dcOpen === 'repair' ? ' class="sel"' : ''}>${dcKbd('5')}${mini ? SPANNER : ''}<span>Repair</span><i></i></button>` : '')
      + (pet ? `<button data-a="petrol"${dcOpen === 'petrol' ? ' class="sel"' : ''}>${dcKbd('6')}<span>Petrol</span><i></i></button>` : '')
    dcOpts.innerHTML = opts.map((o, n) => `<button data-o="${n}"${o.off ? ' disabled' : ''}>${dcKbd(o.key)}<span>${o.label}</span></button>`).join('')
    // (the choices beside the button they belong to)
    dcOpts.style.top = `${dcRows.offsetTop + ((dcRows.querySelector('.sel') as HTMLElement | null)?.offsetTop ?? 0)}px`
  }
  const dcToggle = (m: 'repair' | 'petrol') => { dcOpen = dcOpen === m ? '' : m; dcDraw() }
  const dcPick = (o: DcOpt | undefined) => { if (!o || o.off) return; dcOpen = ''; o.go(); dcDraw() }
  // (on the CLICK, as Hank's card: taken on the press, a phone's tap went on to "click" what came up under the finger —
  //  CALL HANK put his card there and the same tap called him off)
  dmgCall.addEventListener('pointerdown', (e) => e.stopPropagation())
  dmgCall.addEventListener('click', (e) => {
    e.stopPropagation()
    const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null
    if (!b || b.disabled) return
    if (b.dataset.a === 'repair' || b.dataset.a === 'petrol') dcToggle(b.dataset.a)
    else if (b.dataset.o) dcPick(dcNow()[+b.dataset.o])
  })
  window.addEventListener('keydown', (e) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || !dcShown() || (e.target as HTMLElement | null)?.tagName === 'INPUT') return
    if (e.code === 'Digit5' && dcHurt()) { e.preventDefault(); dcToggle('repair') }
    else if (e.code === 'Digit6' && dcPetrolOn()) { e.preventDefault(); dcToggle('petrol') }
    else if (dcOpen && (e.code === 'Digit7' || e.code === 'Digit8' || e.code === 'Digit9')) { e.preventDefault(); dcPick(dcNow().find((o) => o.key === e.code.slice(5))) }
  })
  setInterval(dcDraw, 200)
  /** HANK'S CARD (the pump's look): on his way — the time and CALL OFF; at your bonnet — REPAIR (or THE TOW for a
   *  burnt-out shell), FILL UP, a KIT, a CAN, DONE — a garage's and a pump's prices, nothing more. Y the first, N done,
   *  7 / 8 / 9 fill / kit / can. */
  let hankTxt = '', hankBusy = false
  /** A FRIEND'S HANK (2026-12-16 — docs/BUGS_1215.md §6, the user: "if i call hank then i can buy things from him, add
   *  feature that other members can buy from him too"): another player's Hank stood at their car — within 25 m of us
   *  (on foot or in our car), his card is ours too: REPAIR / FILL our own car (by him), a KIT, a CAN, at his prices,
   *  paid from our own ◆ — nothing on the wire (what we buy is ours alone; his clip is the caller's). N: not now, till
   *  we've walked off. (co-op only; our own Hank first) */
  let friendNo = -1
  const friendHank = (): { sid: number; g: HankGhost } | null => {
    if (!coop || coop.session.closed || hank.active) return null
    let best: { sid: number; g: HankGhost } | null = null, bd = 25
    for (const [sid, g] of hankGhosts) {
      if (!g.afoot && !g.working) continue
      const d = Math.hypot(ride.pos.x - g.wx, ride.pos.z - g.wz)
      if (d < bd) { bd = d; best = { sid, g } }
    }
    if (friendNo >= 0 && (!best || best.sid !== friendNo)) { if (!best || Math.hypot(ride.pos.x - best.g.wx, ride.pos.z - best.g.wz) > 30) friendNo = -1 }
    return best && best.sid !== friendNo ? best : null
  }
  /** Hank here to sell: ours, stood by our car — or a friend's by us */
  const hankHere = () => hank.ready || !!friendHank()
  const hankCard = document.createElement('div'), hankWhat = document.createElement('em'), hankWhere = document.createElement('small'), hankLine = document.createElement('span'), hankActs = document.createElement('div')
  hankCard.className = 'oth-event offer oth-pump oth-hankcall oth-solo'   // (oth-solo: not the room's event card)
  { const t = document.createElement('b'); t.textContent = 'Hank'; hankActs.className = 'oth-event-acts'; hankCard.append(t, hankWhat, hankWhere, hankLine, hankActs) }
  document.body.append(hankCard)
  /** the card's buttons now: [key, label, go, off] */
  let hankBtns: [string, string, () => void, boolean][] = []
  const hankPay = (cost: number): boolean => {
    if (cost > journal.coins) return false
    journal.coins -= cost; keepJournal(); readouts.coins(journal.coins, -cost)
    return true
  }
  /** At work (s): the car held, the spanners heard — `done` after. */
  const hankWork = (secs: number, done: () => void) => {
    hankBusy = true
    holdCar('hank', true)
    const ours = hank.active
    if (ours) hank.startWork()
    audio.toolwork(secs)
    setTimeout(() => { hankBusy = false; holdCar('hank', false); if (ours) hank.endWork(); done(); hankTxt = '' }, secs * 1000)
  }
  const hankRepair = () => {
    const dm = car.damage
    if (!hankHere() || hankBusy || !dm || dm.whole) return
    // (past a roadside fix — a burnt-out shell, or since 2026-12-13 (no fire, no blast) a dead engine: towed to a garage)
    // (by our own Hank only — a friend's has their car on his hook)
    if (dm.wrecked || dm.dead) { if (hank.ready) towToShop(); return }
    const cost = Math.min(hankPrice(dm.cost), journal.coins)
    hankWork(4.5, () => {
      if (car.damage !== dm) return
      hankPay(cost)
      lastRepair = { cost: hankPrice(dm.cost), paid: cost }
      dm.repair()
      hurtSaid = false
      audio.chime()
      toast(cost > 0 ? `Hank mended it   −${cost} ◆` : 'Hank mended it', 3000)
    })
  }
  const hankFill = () => {
    if (!hankHere() || hankBusy) return
    const { share, cost } = pumpFill()
    if (car.fuel >= 0.99) { toast('The tank is full', 2000); return }
    if (share < 0.01) { toast(`Not enough ◆ — a full tank is ${FUEL.pricePerTank} ◆`, 2800); return }
    hankWork(1 + share * 2, () => {
      hankPay(cost)
      car.fuel = Math.min(1, car.fuel + share)
      fuelWarned = car.fuel <= FUEL.lowAt
      audio.chime()
      toast(`Hank filled her up — the tank ${Math.round(car.fuel * 100)} %, ${cost} ◆`, 2800)
    })
  }
  const hankKit = () => {
    if (!hankHere() || hankBusy) return
    const n = journal.kits ?? 0
    if (n >= KIT.carry) { toast(`You carry ${KIT.carry} repair kits already`, 2200); return }
    if (!hankPay(KIT.price)) { toast(`A repair kit is ${KIT.price} ◆ — you have ${journal.coins}`, 2600); return }
    journal.kits = n + 1; keepJournal(); readouts.kits(journal.kits)
    audio.chime(); toast(`Repair kit bought from Hank — ${journal.kits} in the boot`, 2400); hankTxt = ''
  }
  const hankCanBuy = () => {
    if (!hankHere() || hankBusy) return
    const n = journal.cans ?? 0
    if (n >= CAN.carry) { toast(`You carry ${CAN.carry} cans already`, 2200); return }
    if (!hankPay(CAN.price)) { toast(`A can is ${CAN.price} ◆ — you have ${journal.coins}`, 2600); return }
    journal.cans = n + 1; keepJournal(); readouts.cans(journal.cans)
    audio.chime(); toast(`Petrol can bought from Hank — ${journal.cans} carried`, 2400); hankTxt = ''
  }
  const hankDone = () => { if (hankBusy) return; if (hank.active) hank.dismiss(); else { const fh = friendHank(); if (fh) friendNo = fh.sid } hankTxt = '' }
  hankActs.addEventListener('pointerdown', (e) => e.stopPropagation())
  hankActs.addEventListener('click', (e) => {
    e.stopPropagation()
    const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null
    const i = b ? [...hankActs.children].indexOf(b) : -1
    if (i >= 0 && !b!.disabled) hankBtns[i]?.[2]()
  })
  window.addEventListener('keydown', (e) => {
    if (!hankCard.classList.contains('on') || e.repeat || pumpAt) return
    const k = e.code === 'KeyY' ? 'Y' : e.code === 'KeyN' ? 'N' : e.code === 'Digit7' ? '7' : e.code === 'Digit8' ? '8' : e.code === 'Digit9' ? '9' : ''
    const b = k ? hankBtns.find((x) => x[0] === k) : null
    if (!b) return
    e.stopImmediatePropagation(); e.preventDefault()
    if (!b[3]) b[2]()
  }, true)
  /** (co-op) our Hank told to the room: eight times a second while his truck moves (~40 bytes each, ~30 s a call), twice while he stands, once more
   *  when he's gone */
  let hankSent = 0, hankWas = 0
  const hankSend = (dt: number) => {
    const S = coop && !coop.session.closed ? coop.session : null
    if (!S) return
    const w = hank.wire()
    if (!w.state && !hankWas) return
    if ((hankSent -= dt) > 0 && w.state === hankWas) return
    hankSent = w.state && w.v > 0.1 ? 0.125 : 0.5
    hankWas = w.state
    S.hank(w)
  }
  // ---------------------------------------------------------------------------------------------- THE HIRED PILOT
  // (docs/PLAN_pilot.md — Pilot.ts, PilotFlight.ts; on by default since 2026-12-15, `?pilot=0` off.)
  // By his chair on the home strip — or by his plane where it landed — on foot: TALK (F / the door button) → his card:
  // HIRE · 300 ◆ (greyed without the money). Hired: the screen dark a moment, him at the controls, you in a seat, off
  // for the next strip round. Aboard: ASK HIM TO LAND (Y) → the nearest strip that can be flown into; F in the air
  // with a parachute → the jump (jumpFromSeat), he flies on. Stopped: F → out by your door; he stands by his.
  // Everyone PILOT_GONE m from the plane, nobody aboard: plane and pilot are back at his place (Pilot.goHome).
  // CO-OP (the wire's `taxi`, `taxi_ask`; its seats `seat`s with `to` = PILOT_SID): the room has one pilot. Whoever
  // hires him pays and KEEPS the plane (their game flies it and tells it — `pilotTell`); he waits PILOT_BOARD s for the
  // others, who climb in by F beside it — three players at most, he has the fourth seat —, or leaves at GO NOW;
  // anyone aboard may ask him to land; the plane goes home only when EVERY player is PILOT_GONE m away (its keeper's
  // game looks); its keeper gone, the server names another and that game flies it on (`Pilot.takeOver`).
  // (ON FOR EVERYONE since 2026-12-15 — the user, at the planes: "i dont see the pilot"; `?pilot=0` the A/B)
  const PILOT_ON = q.get('pilot') !== '0'
  const pilot = PILOT_ON && map.meta.id === 'valley' ? new Pilot({
    map: () => world.map, physics, atmos, shadow, farGrid: env.farGrid, urls: { char: charUrl, rest: restClipsUrl, plane: planeClipsUrl },
    copy: () => plane.copy(), seats: () => plane.seats(), pilotSpot: () => plane.pilotSpot(), half: remotePlane.half, roof: remotePlane.roof,
    // (our own Kestrel stood in its bay: how high its root rides, how far its nose is up)
    rest: () => { if (flying || !plane.grounded || plane.sim.speed > 0.3) return null; const f = TMPV.set(0, 0, -1).applyQuaternion(plane.root.quaternion); return { gear: plane.pos.y - world.map.height(plane.pos.x, plane.pos.z), pitch: Math.asin(Math.max(-1, Math.min(1, f.y))) } },
    yard: (s) => { const y = pilotYard(world.map, s); return { along: y.z, side: y.side } },
  }) : null
  if (pilot) scene.add(pilot.group)
  let pilotTalk = false, pilotTxt = '', pilotSaid = false, pilotBusy = false, pilotToldAt = 0, pilotToldState = '', pilotFarAt = 0
  const pilotCard = document.createElement('div'), pcWhat = document.createElement('em'), pcWhere = document.createElement('small'), pcLine = document.createElement('span'), pcActs = document.createElement('div')
  pilotCard.className = 'oth-event offer oth-pump oth-solo'
  { const t = document.createElement('b'); t.textContent = 'Pilot'; pcActs.className = 'oth-event-acts'; pilotCard.append(t, pcWhat, pcWhere, pcLine, pcActs) }
  document.body.append(pilotCard)
  let pilotBtns: [string, string, () => void, boolean][] = []
  const pilotAboard = () => passenger?.to === PILOT_SID
  /** (co-op) the other players sat in his plane */
  const pilotOthers = (): number => { let n = 0; if (coop) for (const [sid, st] of coop.session.seats) if (st.to === PILOT_SID && sid !== coop.session.me.sid) n++; return n }
  /** on foot within 3 m of him (in his chair, or stood by his plane) */
  const pilotNear = (): boolean => { const t = pilot?.talkAt; return !!t && onFoot && !passenger && !cut && !climb && hero.state === 'move' && Math.hypot(t.x - hero.pos.x, t.z - hero.pos.z) < 3 }
  /** (co-op) on foot by his plane while he waits for his passengers: a seat to take */
  const pilotRideNear = (): boolean => !!pilot && pilot.state === 'boarding' && pilot.loaded && pilotOthers() < 3 && onFoot && !passenger && !cut && !climb && hero.state === 'move' && Math.hypot(pilot.planeAt.x - hero.pos.x, pilot.planeAt.z - hero.pos.z) < 7
  /** Into a seat of his plane (the server's word first in a room), the screen dark a moment. */
  const pilotBoard = async (): Promise<boolean> => {
    const host = pilot?.host
    if (!pilot || !host || passenger || !onFoot) return false
    const taken = new Set<number>()
    if (coop) for (const [sid, st] of coop.session.seats) if (st.to === PILOT_SID && sid !== coop.session.me.sid) taken.add(st.seat)
    const spot = firstFree(host.seats, taken)
    if (!spot) { toast('His plane is full'); return false }
    if (coop) { try { await coop.session.seat(PILOT_SID, spot.seat) } catch (e) { toast(String((e as Error).message || 'No seat'), 2600); return false } }
    await fadeAround(() => {
      const h = pilot.host
      if (passenger || !onFoot || !h) { if (coop) coop.session.seat(0, 0).catch(() => {}); return }
      clearFallen()
      sitAt(hero, h.car, spot)
      passenger = { to: PILOT_SID, spot, phase: 'seated', move: null, hostId: 'kestrel' }
      cut = seatedCut
      chase.frame(17, 1.0); chase.snap()
      pilotSaid = false
    }, 'Climbing aboard…')
    return pilotAboard()
  }
  const pilotHire = () => {
    if (!pilot || !pilotNear() || pilotBusy) return
    if (journal.coins < PILOT_FEE) { toast(`The pilot's fee is ${PILOT_FEE} ◆ — you have ${journal.coins}`, 3000); return }
    if (!pilot.flight.canDepart) { toast('He has no way out from here', 3000); return }
    pilotTalk = false; pilotTxt = ''; pilotBusy = true
    const paid = () => { journal.coins -= PILOT_FEE; keepJournal(); readouts.coins(journal.coins, -PILOT_FEE); audio.chime() }
    void (async () => {
      try {
        if (coop) {
          // (the server's word: ours to keep — nobody has hired him meanwhile)
          const S = coop.session
          try { await S.taxiHire({ ...pilot.wire(), state: 1, left: PILOT_BOARD }) } catch (e) { toast(/hired/.test(String((e as Error).message)) ? 'Someone has hired him already' : String((e as Error).message), 3000); return }
          pilot.keeper = true
          if (!pilot.hire(PILOT_BOARD)) { S.taxiTell({ ...pilot.wire(), state: 0 }); pilot.goHome(); return }
          paid()
          pilotTell(true)
          if (await pilotBoard()) toast(`Hired — he waits ${PILOT_BOARD} s for the others${isMobileDevice() ? '' : ' (Y: go now)'}`, 5200)
        } else {
          if (!pilot.hire(0)) return
          if (!(await pilotBoard()) || !pilot.go()) { if (pilotAboard()) leaveSeat(true); pilot.goHome(); return }
          paid()
          toast(`Off for ${pilot.dest?.name ?? 'the next strip'} — ask him to land any time${(journal.chutes ?? 0) > 0 ? '; F in the air: jump' : ''}`, 5200)
        }
      } finally { pilotBusy = false }
    })()
  }
  /** Asked to land / to leave now — by us (told to its keeper's game in a room), or by another aboard (`name`). */
  const pilotAsk = (what: 1 | 2, name = '') => {
    if (!pilot) return
    if (!name && coop && !pilot.keeper) { coop.session.taxiAsk(what); if (what === 1) { audio.radio(); toast('You ask him to land…', 2600) } return }
    if (!pilot.keeper) return
    if (what === 2) { if (pilot.state === 'boarding') pilot.wait = 0.01; return }
    if (pilot.asked || !pilot.flight.flying) return
    pilot.land(); pilotTxt = ''
    pilotTell(true)
    if (pilotAboard()) { audio.radio(); toast(`Pilot: "Taking her down at ${pilot.dest?.name ?? 'the nearest strip'}."`, 4200) }
  }
  const pilotLand = () => { if (pilotAboard()) pilotAsk(1) }
  /** (co-op) ours, told: at once on a change (`now`), 8 a second while it moves */
  const pilotTell = (now = false) => {
    if (!pilot || !coop || !pilot.keeper || coop.session.taxi?.sid !== coop.session.me.sid) return
    const t = performance.now(), key = `${pilot.state}|${pilot.flight.phase}|${pilot.asked}|${Math.ceil(pilot.wait)}`
    const moving = pilot.state === 'flying' || pilot.flight.v > 0.05
    if (!now && key === pilotToldState && !(moving && t - pilotToldAt >= 125)) return
    pilotToldState = key; pilotToldAt = t
    coop.session.taxiTell(pilot.wire())
  }
  /** (seatedCut, aboard his plane) stopped after the landing: said once */
  const pilotRide = () => { if (pilot?.landed && !pilotSaid) { pilotSaid = true; audio.chime(); toast(`Landed at ${pilot.dest?.name ?? 'the strip'} — ${isMobileDevice() ? 'the door button' : 'F'}: get out`, 5200) } }
  /** CO-OP: a room joined — its pilot as the room has him (ours of the solo game sent home first) */
  const pilotJoined = (session: Session) => {
    if (!pilot) return
    if (pilotAboard()) leaveSeat(true)
    pilot.goHome(); pilot.keeper = false
    if (session.taxi) pilot.net(session.taxi)
    session.on((e) => {
      if (e.t === 'taxi') {
        if (e.sid === session.me.sid) { if (!pilot.keeper) { pilot.net(e); pilot.takeOver(); pilotToldState = '' } }
        else { const was = pilot.state; pilot.net(e); pilotTxt = ''; if (was === 'chair' && e.state === 1 && Math.hypot(pilot.planeAt.x - hero.pos.x, pilot.planeAt.z - hero.pos.z) < 200) toast(`${session.remotes.get(e.sid)?.name ?? 'Someone'} hired the pilot — F by his plane to ride along`, 5200) }
      } else if (e.t === 'taxi_ask') pilotAsk(e.what === 2 ? 2 : 1, session.remotes.get(e.sid)?.name ?? 'Someone')
      else if (e.t === 'seat' && e.sid === session.me.sid && e.to === 0 && pilotAboard() && passenger?.phase === 'seated') leaveSeat(true)
    })
  }
  pcActs.addEventListener('pointerdown', (e) => e.stopPropagation())
  pcActs.addEventListener('click', (e) => {
    e.stopPropagation()
    const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null, i = b ? [...pcActs.children].indexOf(b) : -1
    if (i >= 0 && !b!.disabled) pilotBtns[i]?.[2]()
  })
  window.addEventListener('keydown', (e) => {
    if (!pilotCard.classList.contains('on') || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
    const b = e.code === 'KeyY' ? pilotBtns.find((x) => x[0] === 'Y') : e.code === 'KeyN' ? pilotBtns.find((x) => x[0] === 'N') : null
    if (!b) return
    e.stopImmediatePropagation(); e.preventDefault()
    if (!b[3]) b[2]()
  }, true)
  const pilotWatch = (dt: number) => {
    if (!pilot) return
    const aboard = pilotAboard(), others = pilotOthers()
    // (a room left: his plane ours again, flown on from where it is)
    if (!coop && !pilot.keeper) pilot.takeOver()
    pilot.update(dt, camera.position, aboard, aboard || others > 0)
    pilotTell()
    // GONE HOME: nobody aboard, EVERYONE PILOT_GONE m from his plane (its keeper's game looks, once a second)
    const at = pilot.planeAt
    if (pilot.keeper && pilot.state !== 'chair' && !aboard && !others && !pilotBusy && performance.now() - pilotFarAt > 1000) {
      pilotFarAt = performance.now()
      const me = onFoot ? hero.pos : ride.pos
      let far = Math.hypot(me.x - at.x, me.z - at.z) >= PILOT_GONE
      if (far && coop) for (const o of coop.remotes.players()) if (Math.hypot(o.x - at.x, o.z - at.z) < PILOT_GONE) { far = false; break }
      if (far) { pilot.goHome(); if (coop && coop.session.taxi?.sid === coop.session.me.sid) coop.session.taxiTell({ ...pilot.wire(), state: 0 }) }
    }
    // his card: talked to (by him, on foot), or aboard
    if (pilotTalk && !pilotNear()) pilotTalk = false
    const inRide = aboard && (pilot.flight.flying || pilot.state === 'boarding' || (pilot.state === 'flying' && pilot.flight.v > 1))
    const on = !pause && !mapView.isOpen && !behindTitle && (pilotTalk || inRide)
    pilotCard.classList.toggle('on', on)
    if (!on) { pilotTxt = ''; return }
    const F = pilot.flight, d = F.dest, km = d ? Math.hypot(d.x - F.x, d.z - F.z) / 1000 : 0
    const hired = coop?.session.taxi && coop.session.taxi.state !== 3 ? coop.session.taxi.sid : 0
    const key = inRide ? `f|${pilot.state}|${d?.name}|${km.toFixed(1)}|${pilot.asked}|${F.phase}|${Math.ceil(pilot.wait)}|${others}` : `t|${journal.coins >= PILOT_FEE}|${pilot.state}|${hired}`
    if (key === pilotTxt) return
    pilotTxt = key
    const kb = !document.body.classList.contains('touch')
    if (inRide && pilot.state === 'boarding') {
      pcWhat.textContent = `${Math.ceil(pilot.wait)} s`
      pcWhere.textContent = `Boarding · ${1 + others} of 3 aboard`
      pcLine.textContent = 'He waits for the others — F by his plane gets them a seat.'
      pilotBtns = [['Y', 'Go now', () => pilotAsk(2), false]]
    } else if (inRide) {
      const landing = pilot.asked || F.phase === 'final'
      pcWhat.textContent = `${km.toFixed(1)} km`
      pcWhere.textContent = landing ? `Landing at ${d?.name ?? ''}` : `Bound for ${d?.name ?? ''}`
      pcLine.textContent = landing ? 'He is taking her down. Sit tight.' : 'Ask him to land and he takes the nearest strip.'
      pilotBtns = landing || !F.flying ? [] : [['Y', 'Ask him to land', pilotLand, false]]
    } else {
      pcWhat.textContent = `${PILOT_FEE} ◆`
      pcWhere.textContent = pilot.state === 'chair' ? `${pilot.home.name}` : 'By his plane'
      pcLine.textContent = `He flies you${coop ? ' and two more' : ''} over the country to the next strip — or lands at the nearest when you ask. Jump any time with a parachute.`
      pilotBtns = [['Y', `Hire · ${PILOT_FEE} ◆`, pilotHire, journal.coins < PILOT_FEE || pilotBusy], ['N', 'Not now', () => { pilotTalk = false }, false]]
    }
    pcActs.replaceChildren(...pilotBtns.map(([k, label, , off], i) => { const b = document.createElement('button'); if (i === 0) b.className = 'yes'; b.innerHTML = (kb ? `<kbd>${k}</kbd>` : '') + label; b.disabled = off; return b }))
  }
  const hankWatch = () => {
    // (gone with what he came to: a garage opened, a wrecker taken, the film)
    if (hank.active && (garage || wrecker.driving || film)) hank.reset()
    const free = !pause && !behindTitle && !mapView.isOpen && !camHold && !garage && !passenger
    const fh = free ? friendHank() : null
    // (a friend's Hank: our car by him for a repair or a fill — else the kit and the can only)
    const carBy = !!fh && !!car.sim && Math.hypot(car.pos.x - fh.g.wx, car.pos.z - fh.g.wz) < 25
    const near = (hank.active && !pause && !behindTitle && !mapView.isOpen && !camHold && (hank.state === 'coming' || ((hank.ready || hank.state === 'working') && ride.pos.distanceTo(car.pos) < 25))) || !!fh
    hankCard.classList.toggle('on', near)
    if (!near) return
    const dm = car.damage, pct = Math.round(car.fuel * 100), f = pumpFill()
    const key = `${fh ? 'f' + fh.sid + (carBy ? 'c' : '') : ''}|${hank.state}|${Math.round(hank.eta)}|${dm?.cost ?? -1}|${dm?.wrecked || dm?.dead}|${pct}|${journal.kits}|${journal.cans}|${journal.coins}|${hankBusy}`
    if (key === hankTxt) return
    hankTxt = key
    const kb = !document.body.classList.contains('touch')
    if (fh) {
      const who = coop?.session.remotes.get(fh.sid)?.name ?? 'a friend'
      hankWhat.textContent = hankBusy ? 'At work' : 'Here'
      hankWhere.textContent = `${who} called him`
      hankLine.textContent = carBy ? 'He\'ll sell to you too — your car mended or filled, paid from your own ◆.' : 'He\'ll sell to you too. Bring your car by him for a repair or a fill.'
      const hurt = !!dm && !dm.whole && !dm.wrecked && !dm.dead, full = dm ? hankPrice(dm.cost) : 0, cost = Math.min(full, journal.coins)
      hankBtns = [
        ['Y', !carBy ? 'Repair · bring your car' : dm?.wrecked || dm?.dead ? 'Beyond him — call your own Hank' : !hurt ? 'Nothing to repair' : cost < full ? `Repair · ${cost} ◆ (all you have)` : `Repair · ${cost} ◆`, hankRepair, !carBy || !hurt || hankBusy],
        ['7', !carBy ? 'Fill · bring your car' : pct >= 99 ? 'Full' : `Fill · ${f.cost} ◆`, hankFill, !carBy || pct >= 99 || hankBusy],
        ['8', (journal.kits ?? 0) >= KIT.carry ? `Kits ${journal.kits}/${KIT.carry}` : `Kit · ${KIT.price} ◆`, hankKit, (journal.kits ?? 0) >= KIT.carry || hankBusy],
        ['9', (journal.cans ?? 0) >= CAN.carry ? `Cans ${journal.cans}/${CAN.carry}` : `Can · ${CAN.price} ◆`, hankCanBuy, (journal.cans ?? 0) >= CAN.carry || hankBusy],
        ['N', 'Not now', hankDone, hankBusy],
      ]
    } else if (hank.state === 'coming') {
      hankWhat.textContent = `${Math.max(1, Math.round(hank.eta))} s`
      hankWhere.textContent = 'On his way in the wrecker'
      hankLine.textContent = 'Wait by your car — he comes to it.'
      hankBtns = [['N', 'Call off', hankDone, false]]
    } else {
      const g = nearestGarage(car.pos.x, car.pos.z)
      hankWhat.textContent = hankBusy ? 'At work' : 'Here'
      hankWhere.textContent = g ? `From ${g.s.l.name}` : ''
      hankLine.textContent = 'Repairs at half the garage\'s price — nothing for coming out.'
      const hurt = !!dm && !dm.whole, full = dm ? hankPrice(dm.cost) : 0, cost = Math.min(full, journal.coins)
      hankBtns = [
        ['Y', dm?.wrecked || dm?.dead ? `Tow to ${g?.s.l.name ?? 'a garage'} · ${cost} ◆` : !hurt ? 'Nothing to repair' : cost < full ? `Repair · ${cost} ◆ (all you have)` : `Repair · ${cost} ◆`, hankRepair, !hurt || hankBusy],
        ['7', pct >= 99 ? 'Full' : `Fill · ${f.cost} ◆`, hankFill, pct >= 99 || hankBusy],
        ['8', (journal.kits ?? 0) >= KIT.carry ? `Kits ${journal.kits}/${KIT.carry}` : `Kit · ${KIT.price} ◆`, hankKit, (journal.kits ?? 0) >= KIT.carry || hankBusy],
        ['9', (journal.cans ?? 0) >= CAN.carry ? `Cans ${journal.cans}/${CAN.carry}` : `Can · ${CAN.price} ◆`, hankCanBuy, (journal.cans ?? 0) >= CAN.carry || hankBusy],
        ['N', 'Done', hankDone, hankBusy],
      ]
    }
    hankActs.replaceChildren(...hankBtns.map(([k, label, , off], i) => {
      const b = document.createElement('button')
      if (i === 0) b.className = fh || hank.state !== 'coming' ? 'yes' : 'wide'
      b.innerHTML = (kb ? `<kbd>${k}</kbd>` : '') + label
      b.disabled = off
      return b
    }))
  }

  /** (`?lodeye=0`: the scope as a bare lens — the A/B of LodEye.ts) */
  const LODEYE = q.get('lodeye') !== '0'
  /** (a harness's eye — scripts/harness/weaponshots.mjs) the frame drawn from [right, up, back] m off what's followed,
   *  in its own frame, looking `lookH` over its feet — while the game plays on with its own camera; null: off. */
  let spectate: { x: number; y: number; z: number; lookH: number } | null = null
  /** (the harness) a camera put anywhere for a frame's draw — from (px py pz) at (tx ty tz) — the play unchanged. */
  let specAt: [number, number, number, number, number, number] | null = null
  const specPos = new GFX.Vector3(), specQuat = new GFX.Quaternion(), specLook = new GFX.Vector3()
  let specOn = false
  // CO-OP'S FIGHT (docs/WEAPONS.md — the server owns the health): ours shown, a hit staggers us, down — out 5 s — then
  // back at our camp (or by our car, or the start) whole; the others' shots drawn (Arsenal.ghost); who downed whom told
  // to everyone
  const hpBar = document.createElement('div'), hpFill = document.createElement('div')
  hpBar.style.cssText = 'position:fixed;left:24px;bottom:72px;width:200px;height:10px;background:rgba(8,8,8,0.72);border:1px solid rgba(255,255,255,0.18);z-index:4;display:none;pointer-events:none'
  hpFill.style.cssText = 'height:100%;width:100%;background:#e0a040'
  hpBar.appendChild(hpFill)
  document.body.appendChild(hpBar)
  const drawHp = (hp: number) => {
    hpBar.style.display = hp < 100 ? 'block' : 'none'
    hpFill.style.width = `${Math.max(0, hp)}%`
    hpFill.style.background = hp < 30 ? '#d04030' : '#e0a040'
  }
  const WHAT: Record<WireWeapon, string> = { fists: '', pistol: 'the pistol', ak47: 'an AK-47', sniper: 'the sniper rifle' }
  const fightOn = (session: Session) => {
    if (arsenal.current) session.arm(arsenal.current)
    void hero.loadClips(fightUrl)
    session.on((e) => {
      const me = session.me.sid
      if (e.t === 'shot') { if (e.sid !== me) arsenal.ghost(e.weapon, new GFX.Vector3(e.x, e.y, e.z), new GFX.Vector3(e.dx, e.dy, e.dz)) }
      else if (e.t === 'health' && e.sid === me) {
        drawHp(e.hp)
        if (e.hp > 0 && onFoot && !cut && !hero.isDown) hero.strike(e.zone === 'head' ? 'hit_head' : 'hit_body', { force: true })
      } else if (e.t === 'down') {
        const w = WHAT[e.weapon], with_ = w ? ` with ${w}` : ''
        if (e.sid === me) { drawHp(0); arsenal.press('fire', false); if (onFoot && !cut) hero.knockdown(600); if (e.by) toast(`${e.by_name} downed you${with_} — back in 5 s`, 5000) }
        else if (e.by) toast(`${e.by === me ? 'You' : e.by_name} downed ${session.remotes.get(e.sid)?.name ?? 'someone'}${with_}`, 3500)
      } else if (e.t === 'up' && e.sid === me) {
        drawHp(100)
        if (!onFoot || cut) return
        // (back at the camp — beside the tent; no camp: beside your car, where you left it; else the start)
        const c = myCamp, s = map.meta.spawn, cp = car.sim ? car.pos : null, ch = car.sim?.heading ?? 0, hx = car.half.x + 0.8
        const by = cp ? besides(cp.x, cp.z, ch, [[-hx, 0], [hx, 0], [0, car.half.z + 1.2]], 0.4) ?? { x: cp.x - Math.cos(ch) * hx, z: cp.z + Math.sin(ch) * hx } : null
        if (c) hero.appear(c.x + Math.cos(c.rot) * 4, c.z - Math.sin(c.rot) * 4, c.rot)
        else if (by && cp) hero.appear(by.x, by.z, ch, undefined, cp.y + 1.5)
        else hero.appear(s.x, s.z, s.yaw)
        footCam()
        toast(c ? 'Back at your camp' : by ? 'Back by your car' : 'Back at the start', 3000)
      }
    })
  }
  /** The view for what's in the hands: over the shoulder with a gun (third person), through the glass in the scope. */
  let gunView = false, scopedWas = false, fppBefore = false
  const weaponView = () => {
    // (third person, GTA's: the camera comes in over his right shoulder only while the gun is AIMED — carried, it is
    //  the walker's own camera)
    const gun = onFoot && !cut && arsenal.aiming
    if (gun !== gunView) { gunView = gun; chase.side = gun ? 0.5 : 0; if (onFoot) chase.frame(gun ? 2.7 : 4.2, gun ? 1.62 : 1.45) }
    const sc = arsenal.scoped
    if (sc !== scopedWas) {
      scopedWas = sc
      const cd = camera.getWorldDirection(new GFX.Vector3())
      if (sc) { fppBefore = fpp; fpp = true; look.footYaw = Math.atan2(-cd.x, -cd.z); look.pitch = Math.asin(Math.max(-1, Math.min(1, cd.y))) }
      else { fpp = fppBefore; if (!fpp) chase.snap() }
    }
    if (gun && !fpp) chase.aimHold()
  }
  // (?ride=moto | foot with ?save=0: start on it / out of the car — the harnesses; ?bikedraw=0: the two-wheelers not drawn — the cost A/B)
  moto.hidden = q.get('bikedraw') === '0'
  // (… once the car has stood on the ground for a moment: at this point it has no physics yet, and on its first frames
  //  it isn't at its spot — the flag did nothing)
  // (only in a TEST session — ?save=0, the harnesses' — never in play: every game starts IN THE CAR and the motorbike is
  //  taken from the GARAGE only — 2026-11-05, the user: "he must stay in his car; the bike only if you select it in the
  //  garage" — an old link with ?ride= kept starting him on a bike)
  let rideAsk = q.get('save') === '0' ? q.get('ride') : null, rideWait = 0

  const fly = new FlyCam(camera, map, renderer.domElement)
  const sp = map.meta.spawn
  fly.place(num('x', sp.x), num('z', sp.z), num('h', 1.7), num('yaw', sp.yaw), num('pitch', -0.04))
  // V (2026-11-05, the user): FIRST PERSON ⇄ third (third the default); SHIFT + V the free camera (from where the
  // camera is) ⇄ back
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'KeyV' || e.repeat || pause) return
    if (!e.shiftKey) { if (driving) { fpp = !fpp; look.yaw = look.pitch = 0; look.footYaw = hero.heading; if (!fpp) chase.snap() } return }
    // (the free camera: a developer's tool — devtools.ts; back to play always allowed)
    if (!DEV_TOOLS && driving) return
    driving = !driving
    if (!driving) {
      const d = camera.getWorldDirection(new GFX.Vector3())
      fly.place(camera.position.x, camera.position.z, camera.position.y - map.height(camera.position.x, camera.position.z), Math.atan2(-d.x, -d.z), Math.asin(d.y))
      // (the car you were in PARKED while you fly — 2026-11-29: it heard the free camera's W A S D and drove off under
      //  it, and its whole simulation ran on at 60 Hz with nobody in it; braked to a stand, then held: no physics)
      flyPark()
    } else { flyUnpark(); chase.snap() }
  })
  /** (the free camera) the car parked while it flies — and taken back after, only if it was parked for it */
  let flyParked = false
  function flyPark(): void { if (!onFoot && !riding && !flying && !seatedNow() && car.sim && !car.parked) { car.park(); flyParked = true } }
  function flyUnpark(): void { if (flyParked) { flyParked = false; car.unpark() } }
  const ui = driveUi(car, ride, twos, hero, () => onFoot, () => pressF(), () => useKit(), () => !!passenger)
  // (the autopilot's button: over the speed, while a destination is set — amber while it drives)
  const apBtn = document.createElement('button')
  apBtn.className = 'oth-ap'
  apBtn.title = 'Autopilot (O)'
  apBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); toggleAutopilot(); apHud() })
  document.getElementById('drive')?.querySelector('.spd')?.before(apBtn)
  let apKey = ''
  const apHud = () => {
    const show = DEV_TOOLS && (autopilot.on || (!!guide.waypoint && !!guide.route && driving && !riding && !onFoot))
    const st = autopilot.state
    const html = !show ? '' : autopilot.on ? `<kbd>O</kbd>Autopilot<small>${st === 'back' ? 'backing up' : st === 'stop' ? 'stopping' : st === 'round' ? 'going round' : st === 'slope' ? 'easing off the slope' : 'on'}</small>` : '<kbd>O</kbd>Autopilot'
    const key = html + autopilot.on
    if (key === apKey) return
    apKey = key
    apBtn.innerHTML = html
    apBtn.classList.toggle('show', show)
    apBtn.classList.toggle('on', autopilot.on)
    // (on a phone the CAMP button stood ON this one — a tap on AUTOPILOT pitched a camp: it moves up while this shows)
    document.body.classList.toggle('oth-ap-shown', show)
  }
  // SOUND: the engine, the tyres, the music and the valley's ambience (starts on the first key / tap — Audio.ts)
  const audio = new OthAudio(map, car, atmos)
  // (the World Tree's own music round it — GroveScore.ts; ?grove=0 / ?grovemusic=0: the game's, as everywhere)
  { const wt = world.wonders?.tree; if (wt && q.get('grove') !== '0' && q.get('grovemusic') !== '0') audio.groveAt = { x: wt.x, z: wt.z, h: wt.h } }
  // THE MAP'S EDGE (Edge.ts — docs/EDGE.md): the red at the screen's edges, the banner, the chime, the barrier seen;
  // the free camera held inside it (the plane turns itself back — Plane.turnBack)
  const edge = new Edge(map, () => audio.edgeTing())
  scene.add(edge.group)
  if (EDGE_ON) fly.bound = edge.B
  audio.hold = behindTitle // (no sound under the title — PLAY releases it)
  audio.setAnnouncer((q.get('voice') as 'male' | 'female' | 'off' | null) ?? 'male')
  audio.moto = moto
  audio.fires = world.props.fires
  const readouts = gameHud(journal.coins)
  readouts.kits(journal.kits ?? 0)
  readouts.cans(journal.cans ?? 0)
  readouts.chutes(journal.chutes ?? 0)
  if (q.get('sound') === '0') audio.muted = true
  // (CrazyGames' "mute the game" over our Sound setting — and its changes)
  if (platform.muteAudio) audio.muted = true
  platform.onMute = (m) => { audio.muted = m || !loadSettings().sound || q.get('sound') === '0' }

  // THE CLOUD ON THE PASS (PassMist.ts): thickening up the Great Cliff's ledge road, thickest at its top
  const passMist = new PassMist({ world: () => world, atmos })
  // THE CLOUD DECK UNDER THE PLANE (Cloud.ts): high over the land, a deck of cloud under you; the grass not drawn up there
  const cloud = new Cloud({ map: () => world.map, atmos, grass: () => world.grass, air: () => flying || !!chute || (!!passenger && passengerHost()?.id === 'kestrel') })

  let baseDpr = Math.min(devicePixelRatio, num('maxdpr', tier.dpr)) * num('scale', 100) / 100 // (?maxdpr=: the pixel-ratio cap, cost tests)
  // (dprScale stays 1: the resolution is never lowered by the game — 2026-12-10, the user; the automatic step below
  //  thins the GRASS instead: grassK, Grass.thickness)
  const dprScale = 1
  // (a small PC under AUTO starts with it thinned — quality.ts lightGrass)
  let grassK = tier.lightGrass && q.get('adaptive') !== '0' && q.get('dpr') !== 'fixed' ? 0.7 : 1, dprT = performance.now() + 4000, dprFrames = 0, dprSlow = 0, dprGood = 0, dprWait = 8, sinceUp = 99
  // (EVERY device now — 2026-11-07, the user: "do all optimization works, so that even a Chromebook …" — it was phones
  //  only, "turn it off on PC / laptop". It acts only on a SLOW machine: a PC at 500 fps never comes near 52 fps, so its
  //  resolution never moves. The Resolution setting at a fixed % (?dpr=fixed) or ?adaptive=0 turns it off; ?adaptive=1 on)
  let adaptive = q.get('adaptive') === '1' || (q.get('dpr') !== 'fixed' && q.get('adaptive') !== '0')
  // THE FRAME-RATE LIMIT (SETTINGS › GRAPHICS — ?fpscap=): frames a second at most (0: the screen's own rate). A frame
  // due early is skipped whole — nothing run, nothing drawn; the next one's dt carries the time
  let fpsCap = num('fpscap', 0), capNext = 0
  window.addEventListener('resize', () => {
    renderer.setSize(innerWidth, innerHeight)
    camera.aspect = innerWidth / innerHeight
    camera.updateProjectionMatrix()
  })

  // STATS: PlayCanvas's own panel (MiniStats — FPS, frame time, draw calls, CPU / GPU timings, VRAM): F3 or ?stats=1
  let cpuMs = 0, frameMs = 16.7, last = performance.now(), poolT = 5
  // (the main thread's WHOLE frame — the update and the render's submit — for the benchmark: Bench.ts)
  let frameT0 = 0, frameCpu = 0
  renderer.offscreen = q.get('bench') === 'offscreen'
  let showStats = q.get('stats') === '1'
  renderer.showStats(showStats)
  window.addEventListener('keydown', (e) => { if (e.code === 'F3') { showStats = !showStats; renderer.showStats(showStats); e.preventDefault() } })

  const clock = new GFX.Clock()
  // the view's frustum, once a frame: the car, its dust (their own tests — three's cull is off for the moving parts)
  const viewPV = new GFX.Matrix4(), view = new GFX.Frustum()

  // THE JOURNEY (save.ts): metres driven and seconds played add up over every session; saved every 20 s, when the page
  // is hidden or closed, and from the pause menu — at the car's last SAFE spot (on its wheels on the ground, out of
  // the water), so CONTINUE never starts it in a river or upside down
  let travelled = saved?.travelled ?? 0, playSeconds = saved?.playSeconds ?? 0, saveT = 0
  const safe = { x: Number.NaN, z: 0, heading: 0 }
  // the player's own camp (pitched with C), back where it was
  // (one per world: `camps` keeps the other's while you're away — save.ts)
  const camps: Partial<Record<WorldId, Camp | null>> = { ...(saved?.camps ?? {}), ...(saved?.camp && saved.map ? { [saved.map]: saved.camp } : {}) }
  // (THE PLAYER'S OWN CAMP has the camps' two log seats too — Benches.ts: among the world's while it stands)
  const ownSeats: Seat[] = []
  const pitchCamp = (c: Camp | null): void => {
    world.props.pitch(c)
    const all = world.landmarks.seats
    for (const s of ownSeats) { const i = all.indexOf(s); if (i >= 0) all.splice(i, 1) }
    ownSeats.length = 0
    if (c) { ownSeats.push(...campSeatsAt(c)); all.push(...ownSeats) }
  }
  let myCamp: Camp | null = camps[world.id] ?? null
  if (myCamp) pitchCamp(myCamp)
  const lastPos = new GFX.Vector3().copy(ride.pos)
  /** (co-op) the metres and seconds of this session already added to the journey */
  const coopKept = { m: 0, s: 0 }
  const save = () => {
    if (behindTitle || !saving || picking) return
    // (THE CARS' DAMAGE first, and in co-op too — the journey below is solo's alone: save.ts `saveDamage`)
    saveDamage(car.damageLogs())
    if (car.id && !car.foreign && !car.stowed) { fuelLevels[car.id] = car.fuel; saveFuel(fuelLevels) }
    // (IN CO-OP the journey's place, hour and camp stay solo's — CONTINUE goes back where SOLO was left, a session sets
    //  you down by its host; what was driven and played there is added to the journey's totals: 2026-12-14, the user:
    //  "all earnings in co-op and solo must be one progress")
    if (coop) {
      const p = loadProgress()
      if (p) { p.travelled += travelled - coopKept.m; p.playSeconds += playSeconds - coopKept.s; saveProgress(p) }
      coopKept.m = travelled; coopKept.s = playSeconds
      // (… and WHERE WE ARE IN THIS WORLD, its own — 2026-12-15: back in it, set down here: save.ts saveCoopPlace)
      if (coopWorld && !coop.session.closed && !Number.isNaN(safe.x)) saveCoopPlace(coopWorld, { x: safe.x, z: safe.z, heading: safe.heading, savedAt: Date.now() })
      return
    }
    if (Number.isNaN(safe.x)) return
    const dmgLogs = car.damageLogs()
    delete dmgLogs[WRECKER]
    saveProgress({ v: 1, map: map.meta.id, car: wrecker.ownId === WRECKER ? DEFAULT_VEHICLE : wrecker.ownId, x: safe.x, z: safe.z, heading: safe.heading, hour: atmos.hour, travelled, playSeconds, savedAt: Date.now(), camp: myCamp, camps: { ...camps, [world.id]: myCamp }, damage: dmgLogs })
  }
  addEventListener('pagehide', save)
  // A LOST GRAPHICS DEVICE (2026-11-18, the user: "yes do it"): the page is RELOADED and the journey continued from
  // where it was saved just now — nothing on the GPU can be put back as it was (the ground's bakes; the buffers whose
  // CPU copies were let go to save memory: gfx/scene.ts), and a restored device drew a black ground. A hidden tab
  // waits until it's shown again (a phone takes the GPU from a backgrounded page). Three losses in two minutes: no
  // more reloads — the message stays.
  renderer.onDeviceLost(() => {
    save()
    const now = Date.now()
    let lost: number[] = []
    try { lost = (JSON.parse(sessionStorage.getItem('overhill.lost') ?? '[]') as number[]).filter((t) => now - t < 120000) } catch { /* (none kept) */ }
    lost.push(now)
    try { sessionStorage.setItem('overhill.lost', JSON.stringify(lost)) } catch { /* (not kept) */ }
    if (lost.length >= 3) { toast('The graphics device keeps failing — close other tabs and reload the page', 3600000); return }
    toast('The graphics device was lost — reloading…', 60000)
    const go = () => { reloadFor(`the graphics device was lost (${tier.name})`); requestContinue(true); location.reload() }
    if (document.hidden) document.addEventListener('visibilitychange', () => { if (!document.hidden) go() })
    else go()
  })
  document.addEventListener('visibilitychange', () => { if (document.hidden) save() })

  // SAY (Say.ts — docs/NEXT_coop.md §3): co-op's quick phrases — T, or the wheel's SAY. Ours shown as a toast too.
  const canSay = () => !!coop && !coop.session.closed && coop.session.world.visibility !== 'solo' && !platform.disableChat
  // CHAT (Chat.ts — 2026-12-03): Enter, a line typed — in every session with others in, read by the server's filter
  //  CHEAT CODES (cheats.ts — 2026-12-15): a line that is a code is never sent — it's applied here, to this player's
  //  own journal, and nobody else hears of it; alone (solo, a solo session) the line takes codes only
  const chat = new Chat((text) => {
    const code = cheatOf(text)
    if (code) { cheat(code); return Promise.resolve() }
    const S = coop?.session
    if (!S || S.closed || S.world.visibility === 'solo') return Promise.reject(new Error('nobody'))
    if (platform.disableChat) return Promise.reject(new Error('chat off'))
    return S.chat(text)
  })
  const cheat = (c: Cheat) => {
    if (c === 'cars') {
      const add = VEHICLES.map((v) => v.id).filter((id) => !owns(journal, id))
      journal.cars = [...(journal.cars ?? []), ...add]
      keepJournal()
      chat.note(add.length ? `Cheat on — every car unlocked (${add.length} new)` : 'Cheat on — every car is yours already')
    } else {
      const add = Math.max(0, Math.min(CHEAT_MONEY, PURSE_MAX - journal.coins))
      journal.coins += add
      keepJournal()
      readouts.coins(journal.coins, add)
      chat.note(`Cheat on — ◆ ${add.toLocaleString('en-US')} added`)
    }
    audio.chime()
  }
  chatKeys = (e) => chat.key(e)
  const say = new Say((i) => {
    const S = coop?.session
    if (!S || S.closed) return
    // (ours in the feed as the others see it — the server tells the others only)
    S.say(i).then(() => chat.push({ name: S.me.name, colour: colourOf(S.me.id), text: PHRASES[i], phrase: true }), (e) => chat.note(e instanceof Error && /slow/.test(e.message) ? 'Not so fast — wait a moment' : 'Not sent'))
  })
  const openChat = () => {
    if (pause || mapView.isOpen || behindTitle) return
    // (with others in: chat — or, the platform's chat turned off, the line for the codes only; alone — solo, a solo
    //  session — the line too, for the codes only: nothing typed there is sent)
    say.close()
    chat.open()
  }
  // (C or Enter: the line — 2026-12-13, the user: "make the key C for chat" — not while building (Enter places, C claims),
  //  flying (C is the rudder), in a garage (C turns the view), typing, nor when something else took the key)
  window.addEventListener('keydown', (e) => {
    const enter = e.code === 'Enter' || e.code === 'NumpadEnter', c = e.code === 'KeyC' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && !flying && !garage
    // (alone — no one to chat with — C only, for the codes: Enter there hurries Hank on the radio)
    if ((!enter && !c) || e.repeat || e.defaultPrevented || chat.isOpen || (!canSay() && !c) || coop?.build.on || (e.target as HTMLElement | null)?.tagName === 'INPUT') return
    e.preventDefault()
    openChat()
  })
  // THE CHAT BUTTON (2026-12-13 — the user: "on a phone and a laptop show a chat icon on screen" — off the wheel): a
  // round button in the top-right corner beside the wheel's, wherever chat can be used
  const chatBtn = document.createElement('button')
  chatBtn.className = 'oth-chatbtn'
  chatBtn.title = 'Chat (C)'
  chatBtn.innerHTML = iconSvg(ICONS.chat, 22) + (isMobileDevice() ? '' : '<kbd>C</kbd>')
  chatBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); openChat() })
  document.body.appendChild(chatBtn)
  setInterval(() => chatBtn.classList.toggle('on', canSay() && !chat.isOpen && !pause && !mapView.isOpen && !behindTitle && !garage), 250)
  const openSay = () => {
    if (!coop || coop.session.closed) return
    if (platform.disableChat) { toast('Chat is turned off', 2500); return }
    if (coop.session.world.visibility === 'solo') return
    if (pause || mapView.isOpen || behindTitle) return
    say.toggle()
  }
  platform.onChat = (off) => { if (off) { say.close(); chat.close(); chat.clear() } }
  // A FRIEND'S INVITE TAKEN WHILE WE PLAY (CrazyGames' room join listener — platform.ts): into their session by its
  // code — saved, then the game again in it (as FIND A NEW PUBLIC SESSION does). Set once we're in play: under the
  // title, the title screen's own takes it (src/main.ts)
  const takeInvites = () => {
    if (!COOP_ON) return
    platform.onInvite = (code) => {
      if (coop && coop.session.world.code === code) return
      toast('Joining your friend…', 4000)
      const a = loadAccount()
      void (a ? Promise.resolve(a) : signIn(platform.username ?? defaultName()))
        .then((acct) => joinWorld(acct, code))
        .then((w) => { save(); requestContinue(false); requestCoop(w.id, w.visibility); reloadFor('into a friend\'s session'); location.reload() })
        .catch((e) => toast(`Co-op: ${e instanceof Error ? e.message : 'no session'}`, 5000))
    }
  }
  // THE PAUSE MENU'S ONLINE (co-op): everyone in the session, what each is doing, how far; the session's kind and code
  const onlineInfo = (): OnlineInfo | null => {
    if (!coop) return null
    const S = coop.session, here = ride.pos
    const nameOf = (sid: number) => (sid === S.me.sid ? 'your' : `${S.remotes.get(sid)?.name ?? 'their'}'s`)
    const doing = (kind: number, inCar: number) => inCar ? `In ${nameOf(inCar)} car` : kind === Kind.Climb ? 'Climbing a tower' : kind === Kind.Foot || kind === Kind.Door ? 'On foot' : kind === Kind.Moto ? 'On the motorbike' : kind === Kind.Jeep || kind === Kind.E30 ? 'Driving' : 'Joining'
    const myKind = passenger ? Kind.Seat : onFoot ? Kind.Foot : riding ? Kind.Moto : flying ? Kind.Plane : Kind.Jeep
    const players = [
      { sid: S.me.sid, name: S.me.name, colour: colourOf(S.me.id), doing: doing(myKind, passenger?.to ?? 0), dist: 0, you: true, host: S.isHost, title: TITLE_NAMES[S.title] },
      ...coop.remotes.players().map((p) => ({ sid: p.sid, name: p.name, colour: p.colour, doing: doing(p.kind, p.in), dist: Number.isNaN(p.x) ? 0 : Math.hypot(p.x - here.x, p.z - here.z), you: false, host: p.sid === S.host, title: TITLE_NAMES[S.remotes.get(p.sid)?.title ?? ''], muted: chat.isMuted(S.remotes.get(p.sid)?.id ?? '') })),
    ]
    const kind = S.world.visibility
    return { name: S.world.name, kind, code: S.world.code, max: S.world.rules.max_players, ping: Math.round(S.rtt), players,
      canCall: kind !== 'public' && kind !== 'solo' && S.isHost && players.length >= 2 && !coopEvents?.state,
      eventOn: kind !== 'public' && kind !== 'solo' && S.isHost && !!coopEvents?.state,
      kick: kind === 'public' ? 'vote' : kind !== 'solo' && S.isHost ? 'host' : 'none',
      offline: S.closed ? 'Offline — the connection to the server is gone. Leave the session and join again.' : S.reconnecting ? `Reconnecting… (${S.reconnecting})` : '' }
  }
  const onlineDo = (what: 'gps' | 'public' | 'leave' | 'kick' | 'report' | 'invite' | 'event' | 'drop' | 'mute', sid?: number, why?: 'name' | 'abuse' | 'cheating' | 'griefing'): void | Promise<string> => {
    if (!coop) return
    const S = coop.session, nameOf = () => S.remotes.get(sid ?? -1)?.name ?? 'them'
    // (MUTE: their lines never shown here — by their account, kept in this browser)
    if (what === 'mute') {
      const id = S.remotes.get(sid ?? -1)?.id
      if (!id) return Promise.resolve('They\'ve left')
      const on = !chat.isMuted(id)
      chat.setMuted(id, on)
      return Promise.resolve(on ? `${nameOf()} muted — nothing they say is shown` : `${nameOf()} unmuted`)
    }
    // (the answers come back as the ONLINE screen's note)
    const said = (e: unknown) => { const m = e instanceof Error ? e.message : 'not now'; return m.charAt(0).toUpperCase() + m.slice(1) }
    if (what === 'kick') return S.kick(sid ?? 0).then(() => (S.world.visibility === 'public' ? `Your vote to kick ${nameOf()} is in` : `${nameOf()} kicked`), said)
    if (what === 'report') return S.report(sid ?? 0, why ?? 'griefing').then(() => `${nameOf()} reported — thank you`, said)
    if (what === 'event') return S.callEvent('any').then(() => { setPaused(false); return 'An event is called — its ring is on the map' }, said)
    if (what === 'drop') return S.callEvent('drop').then(() => { setPaused(false); return 'A drop race is offered to everyone — Y to accept' }, said)
    if (what === 'invite') {
      // (on CrazyGames: their own link to the game with our session in it; elsewhere the code)
      const link = inviteLink(S.world.code), text = link ?? S.world.code
      return (navigator.clipboard?.writeText(text) ?? Promise.reject(new Error('no clipboard'))).then(() => (link ? 'Invite link copied' : `Code ${S.world.code} copied`), () => `The code is ${S.world.code}`)
    }
    if (what === 'gps') {
      const p = coop.remotes.players().find((q) => q.sid === sid)
      if (!p || Number.isNaN(p.x)) { toast('Not seen yet'); return }
      guide.set({ world: world.id, x: p.x, z: p.z, name: p.name }, ride.pos)
      setPaused(false)
      toast(`GPS: to ${p.name}`)
      return
    }
    save()
    if (what === 'leave') { requestContinue(false); requestCoop(null); location.href = location.pathname; return }
    // (a new public session: the server's matchmaking, then the game started again in it)
    const acct = loadAccount()
    if (!acct) return
    findPublic(acct).then((w) => { requestContinue(false); requestCoop(w.id, 'public'); reloadFor('into a public session'); location.reload() }).catch((e) => toast(`Co-op: ${e instanceof Error ? e.message : 'no session'}`))
  }

  // PAUSE (Esc, or the ❚❚ button): the frame stops entirely — no physics, no clock, no drawing (the last picture stays
  // on screen under the menu): a paused game costs nothing
  let pause: Menu | null = null
  let wreckerFetched = q.get('wreckerfetch') === '0', wreckerWait = 0, wreckerStill = 0
  const setPaused = (on: boolean) => {
    if (on === !!pause) return
    // (in a garage: its own screen is the menu — Esc there leaves it; out of gameplay already)
    if (on && garage) return
    // (CrazyGames: out of gameplay while the menu's up)
    if (on) gameplayStop(); else gameplayStart()
    if (on) {
      chat.close()
      save()
      releaseMouse()
      pause = new Menu('pause', {
        onResume: () => setPaused(false),
        onRestart: () => { save(); requestContinue(true); reloadFor('APPLY & RESTART'); location.reload() },
        onQuit: () => { save(); requestContinue(false); requestCoop(null); location.href = location.pathname },
        onHowTo: () => howTo.open(),
        onTutorial: () => { setPaused(false); if (tutorial?.isOpen) tutorial.skip(); else if (tour.isOpen) tour.skip(); else if (!startTutorial()) startTour() },
        tutorialOn: () => tour.isOpen || !!tutorial?.isOpen,
        // (the class first: closing the menu asks for the mouse, and the bonus wants the cursor)
        daily: () => { const s = daily && dailyState(journal); return !s || s.over || flying ? null : { note: s.ready ? 'a gift to claim' : `day ${s.taken + 1} tomorrow`, go: () => { document.body.classList.add('oth-daily'); setPaused(false); daily!.open() } } },
        // (the car chosen: swapped as the menu closes, behind a fade — 2026-11-28: built while the menu was open, a new car
        //  froze it ~600 ms)
        onVehicle: (r, carId) => { rideAfterMenu = { r, carId } },
        journal: () => journal,
        // (the GARAGE — ui/Garage.ts: upgrades fitted, paint, kits, the GPS to a garage; docs/GARAGE.md)
        garage: () => garageHost(null),
        onSettings: (st, key) => applySettings(st, key),
        online: () => onlineInfo(),
        onSession: (what, sid, why) => onlineDo(what, sid, why),
        // (GARAGE › RANGER in a session: the room is told — everyone sees the title at once)
        ...(coop && !coop.session.closed ? { onWear: (title: string, gear: string[]) => coop!.session.wear(title, gear) } : {}),
        // (and the gear on our car at once — in a session, the room's word on it follows)
        onLook: (_title: string, gear: string[]) => { myGear = gear.slice() },
      })
    } else {
      pause?.close()
      pause = null
      // (Quality / Anti-aliasing changed: the world rebuilt with them — saved, and back right here)
      if (restartPending) { save(); requestContinue(true); reloadFor('a setting changed'); location.reload(); return }
      clock.getDelta() // (no jump: the paused time never reaches the physics)
      perf.hold(3000)
      if (rideAfterMenu) {
        const want = rideAfterMenu
        rideAfterMenu = null
        const swap = want.r === 'car' ? car.id !== want.carId || onFoot || riding : !riding
        if (swap) void fadeAround(() => applyRide(want.r, want.carId), 'Getting the car…')
      }
      lockMouse() // (Resume was a click: the mouse turns the camera again at once)
      last = performance.now()
    }
  }
  // SETTINGS CHANGED IN PLAY (2026-11-08, the user: "we can press Escape and change settings but it doesn't take
  // effect in the game"): taken at once — the gearbox, the aids, the off-road assist (the car being driven), the paint,
  // the sound, the FPS overlay, the resolution, FSR; Quality and Anti-aliasing build the world differently: the game
  // restarts right here when you resume. (The page's own URL switches still win, as at boot — the harnesses.)
  let restartPending = false
  /** (the pause menu's garage) the ride chosen, taken as the menu closes */
  let rideAfterMenu: { r: 'car' | 'moto'; carId: string } | null = null
  const applySettings = (st: Settings, key: keyof Settings) => {
    const url = urlParams()
    if (key === 'gearbox' || key === 'aids' || key === 'offroadAssist') car.setDriving({ manual: st.gearbox === 'manual', aids: st.aids, offroadAssist: st.offroadAssist })
    else if (key === 'paints') car.setPaint(st.paints[car.id] ?? null)
    else if (key === 'sound') audio.muted = !st.sound || platform.muteAudio
    else if (key === 'announcer' && !url.has('voice')) audio.setAnnouncer(st.announcer)
    else if (key === 'events') eventsOn = st.events !== false
    else if (key === 'flightAids' && !url.has('flightaids')) { plane.aids = st.flightAids; if (flying) plane.sim.aids = st.flightAids }
    else if (key === 'fpsOverlay') { showStats = st.fpsOverlay; renderer.showStats(showStats) }
    else if (key === 'resolution' && !url.has('scale')) {
      baseDpr = Math.min(devicePixelRatio, num('maxdpr', tier.dpr)) * Number(st.resolution) / 100
      renderer.setPixelRatio(baseDpr)
    } else if (key === 'autoGrass' && !url.has('adaptive')) {
      adaptive = st.autoGrass
      // (off: the grass back to its full thickness at once)
      if (!adaptive) { grassK = 1; world.grass.thickness = 1 }
    } else if (key === 'fpsCap' && !url.has('fpscap')) { fpsCap = st.fpsCap === 'off' ? 0 : Number(st.fpsCap) } else if (key === 'companion') {
      if (st.companion !== 'off' && (coop || coopWorld)) toast('The companion is for solo play — not in a co-op world', 3500)
      else if (!url.has('companion')) setCompanion(companionKind(st.companion))
    } else if (key === 'bot') { if (st.bot) { if (coop) startBot(); else toast('The bot joins in a co-op world — CO-OP on the title screen', 3500) } else stopBot() }
    else if (key === 'godRays') setGodRays(st.godRays)
    else if (key === 'quality' || key === 'antialias' || key === 'api' || key === 'damage' || key === 'rain') restartPending = true
  }
  // MOUSE LOOK (mouseLook.ts): the lock lost to Esc pauses — the browser keeps that Esc, the keydown below never sees it
  initMouseLook(renderer.domElement, () => { if (!pause) setPaused(true) })
  // THE 7-DAY BONUS (Daily.ts): opened as a solo game starts with a gift to take, before the helper; the button, 0
  if (q.get('daily') !== '0') {
    daily = new Daily({
      journal: () => journal,
      may: () => !pause && !picking && !behindTitle && !film && !cut && !garage && !flying && !mapView.isOpen && !document.querySelector('.oh-front'),
      onOpen: () => { holdCar('daily', true); releaseMouse(); chat.close() },
      onClose: () => { holdCar('daily', false); lockMouse() },
      taken: (n, id) => { keepJournal(); if (n) readouts.coins(journal.coins, n); if (id) audio.chime(); else audio.tick() },
    })
  }
  // GAME FEELING SLOW? (SlowCard.ts) — asked; done by itself only under 20 fps, or to hold a strong PC at 60
  const sc = q.get('slowcard')
  if (sc !== '0' && (sc === '1' || !navigator.webdriver) && !urlParams().has('scale')) {
    slowCard = new SlowCard({
      may: () => !behindTitle && !pause && driving && !onFoot && !flying && !passenger && !garage && !cut && !climb && !film && !menuStage && !tour.isOpen && !mapView.isOpen && !questLog.isOpen && !howTo.isOpen && !note.isOpen && !soloRace?.mine && !coopEvents?.mine && !(fpsCap > 0 && fpsCap <= 30),
      strong: () => !!tier.strongPc,
      cpuMs: () => cpuMs + turnMs,
      resolution: () => loadSettings().resolution,
      setResolution: (v) => { const st = loadSettings(); st.resolution = v as Settings['resolution']; saveSettings(st); applySettings(st, 'resolution') },
      toast,
    }, num('slowfps', 30), num('autofps', 20))
  }
  window.addEventListener('keydown', (e) => {
    // (Esc — and ` or Pause: on CrazyGames Esc is the browser's own, out of full screen, and may never reach us)
    if ((e.code !== 'Escape' && e.code !== 'Backquote' && e.code !== 'Pause') || e.repeat || pause || document.querySelector('.oth-map.on')) return
    e.preventDefault()
    setPaused(true)
  })
  // WHAT YOU OWN — B (Owned.ts; 2026-12-17, the user): your cars and what you carry, a small list on the right. A car
  // picked is the garage's pick (saved as the car driven, swapped behind a fade, brought to you if it's far); the kit and
  // the can used as the wheel uses them, when the wheel would show them
  const pickOwned = (id: string) => {
    if (passenger) { toast('Get out of their car first'); return }
    const st = loadSettings()
    if (st.car !== id || st.ride !== 'car') { st.car = id as Settings['car']; st.ride = 'car'; saveSettings(st) }
    void fadeAround(() => applyRide('car', id), 'Getting the car…')
  }
  const owned = new Owned({
    may: () => !pause && !cut && !flying && !garage && !mapView.isOpen && !questLog.isOpen && !document.querySelector('.oh-front'),
    cars: () => VEHICLES.filter((v) => owns(journal, v.id)).map((v) => {
      const mine = car.id === v.id, inIt = mine && !onFoot && !riding && !passenger
      return { key: v.id, label: v.name, note: inIt ? 'Driving' : mine ? 'Get in' : passenger ? '' : 'Take it', can: !inIt && !passenger, on: mine, img: carPicture(v.id, loadSettings().paints[v.id] ?? null), run: () => pickOwned(v.id) }
    }),
    items: () => {
      const it = (id: string) => actionWheel?.item(id), ok = (id: string) => { const w = it(id); return !!w && (w.show?.() ?? true) }
      const k = journal.kits ?? 0, c = journal.cans ?? 0, ch = journal.chutes ?? 0
      return [
        { key: 'kit', label: 'Repair kit', note: k ? `× ${k}${ok('kit') ? ' · use' : ''}` : 'None', can: k > 0 && ok('kit'), run: () => it('kit')?.run() },
        { key: 'can', label: 'Petrol can', note: c ? `× ${c}${ok('can') ? ' · use' : ''}` : 'None', can: c > 0 && ok('can'), run: () => it('can')?.run() },
        { key: 'chute', label: 'Parachute', note: ch ? `× ${ch} · for a jump` : 'None', can: false, run: () => {} },
      ]
    },
    onOpen: () => releaseMouse(),
    onClose: () => { if (!pause) lockMouse() },
  })
  // THE ACTION WHEEL (Wheel.ts): top right beside full screen, Q on a keyboard — everything that isn't driving
  /** (the harness reads what it shows — wheelIds) */
  let actionWheel: ActionWheel | null = null
  {
    // (a key the game already listens for, pressed and let go — the keys' held sets see it come and go)
    const press = (code: string, shiftKey = false) => () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { code, shiftKey }))
      window.dispatchEvent(new KeyboardEvent('keyup', { code, shiftKey }))
    }
    const keyboard = !document.body.classList.contains('touch')
    const wheel = actionWheel = new ActionWheel([
      { id: 'pause', label: 'Pause', icon: ICONS.pause, key: 'Esc', run: () => setPaused(true) },
      { id: 'map', label: 'Map', icon: ICONS.map, key: 'M', run: () => mapView.toggle() },
      { id: 'owned', label: 'Your cars & items', short: 'Owned', icon: ICONS.car, key: 'B', run: () => owned.toggle(), show: () => !flying && !cut },
      ...(radar ? [{ id: 'radar', label: 'Minimap', icon: ICONS.radar, key: 'N', run: toggleRadar, on: () => radarOn }] : []),

      { id: 'winch', label: () => winch.label(), icon: ICONS.winch, key: 'E', run: () => winch.button(), show: () => driving && !riding && !onFoot && !flying && !cut },
      { id: 'unhook', label: 'Unhook', icon: ICONS.winch, key: 'hold E', run: () => winch.unhook(), show: () => winch.attached && driving && !riding && !onFoot && !cut },
      { id: 'lift', label: () => wrecker.label(), icon: ICONS.lift, key: 'I', run: () => wrecker.press(), show: () => wrecker.driving && driving && !riding && !onFoot && !flying && !cut && !!wrecker.prompt() },
      { id: 'callcar', label: 'Call vehicle', short: 'Call car', icon: ICONS.car, key: 'X', run: () => callVehicle(), show: () => callShown },
      // (DRIVING ANOTHER'S CAR — sat in a friend's car: ask them for the wheel)
      { id: 'takewheel', label: 'Drive your car', short: 'Drive', icon: ICONS.car, key: 'Y', run: () => askToDrive(), show: () => !!coop && passenger?.phase === 'seated' && passenger.to !== PILOT_SID && lent?.to === passenger.to },
      { id: 'askdrive', label: 'Ask to drive', short: 'Ask to drive', icon: ICONS.car, key: 'Y', run: () => askToDrive(), show: () => !!coop && passenger?.phase === 'seated' && lent?.to !== passenger.to && passenger.to !== PILOT_SID && passenger.hostId !== 'kestrel' && (coop.remotes.kindOf(passenger.to) === Kind.Jeep || coop.remotes.kindOf(passenger.to) === Kind.E30) },
      { id: 'autopilot', label: () => (autopilot.on ? 'Autopilot off' : 'Autopilot'), icon: ICONS.pilot, key: 'O', run: toggleAutopilot, on: () => autopilot.on, show: () => DEV_TOOLS && driving && !riding && !onFoot },
      { id: 'reset', label: 'Reset', icon: ICONS.reset, key: 'R', run: () => { if (flying) plane.reset(); else if (riding) two.reset(); else car.reset() }, show: () => driving && !onFoot },
      // (car damage — Damage.ts: shown once there is something to mend)
      // (2026-11-28: mended at a REPAIR SHOP now — GTA's; the wheel calls the tow truck that takes you to the nearest)
      { id: 'kit', label: kitLabel, short: () => `Use kit (${journal.kits ?? 0})`, icon: ICONS.kit, run: () => useKit(), show: () => driving && !riding && !onFoot && !flying && !passenger && !cut && !kitBusy && !!car.damage && !car.damage.whole && !car.damage.wrecked && (journal.kits ?? 0) > 0 },
      // (PETROL — a can carried, the tank not full: poured)
      { id: 'jump', label: () => 'Jump — parachute', short: () => 'Jump', icon: ICONS.chute, run: () => { if (flying) jumpFromPlane(); else { const h = passengerHost(); if (h) jumpFromSeat(h) } }, show: () => (journal.chutes ?? 0) > 0 && ((flying && !plane.grounded && !plane.sim.inWater) || (!!passenger && passenger.phase === 'seated' && inAir())) },
      { id: 'can', label: () => `Use petrol can (${journal.cans ?? 0})`, short: () => `Use can (${journal.cans ?? 0})`, icon: ICONS.can, run: useCan, show: () => driving && !riding && !onFoot && !flying && !passenger && !cut && !canBusy && (journal.cans ?? 0) > 0 && car.fuel < 0.98 },
      { id: 'pumpgps', label: 'GPS: nearest petrol pump', short: 'GPS · pump', icon: ICONS.can, run: () => { const p = pumps.nearest(ride.pos.x, ride.pos.z); if (!p) return; guide.set({ world: world.id, x: p.p.x, z: p.p.z, name: p.p.name }, ride.pos); toast(`GPS set: ${p.p.name}, ${(p.d / 1000).toFixed(1)} km — stop in its yellow circle`, 3200) }, show: () => driving && !riding && !onFoot && !flying && !passenger && !cut && car.fuel < 0.35 && !pumpAt },
      // (CALL HANK — docs/PLAN_hank.md: no garage within HANK_FAR and the car hurt or low; nearer, the GPS to the garage)
      { id: 'hank', label: () => (hank.state === 'coming' ? `Hank · ${Math.max(1, Math.round(hank.eta))} s — call off` : hank.active ? 'Send Hank home' : 'Call Hank'), short: () => (hank.state === 'coming' ? `Hank · ${Math.max(1, Math.round(hank.eta))} s` : hank.active ? 'Hank · home' : 'Call Hank'), icon: ICONS.repair, run: () => { if (hank.active) hank.dismiss(); else callHank() }, show: () => hank.active || (hankMay() && tutHank) || (hankMay() && hankNeeded() && (nearestGarage(car.pos.x, car.pos.z)?.d ?? 0) >= HANK_FAR) },
      { id: 'garagegps', label: 'GPS: nearest garage', short: 'GPS · garage', icon: ICONS.repair, run: callHank, show: () => !hank.active && hankMay() && !!car.damage && !car.damage.whole && (nearestGarage(car.pos.x, car.pos.z)?.d ?? Infinity) < HANK_FAR },
      // (THE PLANE mended at a strip's hangar — stopped in its yard; or R anywhere: towed in, the tow on top)
      { id: 'planefix', label: () => `Repair the Kestrel · ${plane.repairCost()} ◆`, short: () => `Repair · ${plane.repairCost()} ◆`, icon: ICONS.repair, run: () => plane.repair(), show: () => flying && !!plane.yard && plane.canLeave && plane.repairCost() > 0 },
      { id: 'lights', label: 'Lights', icon: ICONS.lights, key: 'L', run: press('KeyL'), show: () => !riding && !onFoot },
      // (low range — 4: the cars that have one; a phone has no keys)
      { id: 'low', label: () => (car.sim?.drivetrain?.lowRange ? 'High range' : 'Low range'), short: () => (car.sim?.drivetrain?.lowRange ? 'High range' : 'Low range'), icon: ICONS.low, key: '4', run: () => toggleLowRange(), on: () => !!car.sim?.drivetrain?.lowRange, show: () => driving && !riding && !onFoot && !flying && !passenger && (car.sim?.drivetrain?.R.drive.low ?? 1) > 1 },
      // (the wipers — the rain's drops on the windscreen, Drops.ts: a phone has no P)
      { id: 'wipers', label: () => (car.wipers ? 'Wipers off' : 'Wipers'), icon: ICONS.wipers, key: 'P', run: press('KeyP'), on: () => car.wipers, show: () => driving && !riding && !onFoot && !flying },
      // (co-op's quick phrases — Say.ts: with others in, and the platform's chat not disabled)
      { id: 'say', label: 'Say', icon: ICONS.say, key: 'T', run: () => openSay(), show: () => canSay() },
      // (typed chat — a phone's keyboard comes up with the line)
      { id: 'build', label: 'Build', icon: ICONS.flag, key: 'Shift B', run: () => { if (coop) coop.build.toggle(); else toast('Building needs a co-op world — CO-OP on the title screen', 3500) }, on: () => !!coop?.build.on, show: () => DEV_TOOLS },
      { id: 'time', label: 'Time', icon: ICONS.time, key: 'G', run: press('KeyG'), show: () => DEV_TOOLS },
      { id: 'weather', label: 'Weather', icon: ICONS.weather, key: 'Shift G', run: press('KeyG', true), show: () => DEV_TOOLS },
      { id: 'sound', label: () => (audio.muted ? 'Sound off' : 'Sound'), icon: () => (audio.muted ? ICONS.mute : ICONS.sound), key: 'Shift M', run: press('KeyM', true) },
      // (the views — on every device: a phone has no V — 2026-11-05, the user)
      { id: 'view', label: () => (fpp ? 'Third person' : 'First person'), short: () => (fpp ? '3rd person' : '1st person'), icon: () => (fpp ? ICONS.tpp : ICONS.eye), key: 'V', run: press('KeyV'), show: () => driving },
      { id: 'freecam', label: () => (driving ? 'Free camera' : 'Back to play'), short: () => (driving ? 'Free cam' : 'Back'), icon: ICONS.camera, key: 'Shift V', run: press('KeyV', true), on: () => !driving, show: () => DEV_TOOLS || !driving },
    ], keyboard)
    // (its second mode — the small button under the ring: the weapons you've found; a sector puts that one in your hands)
    const WICON: Record<string, string> = { pistol: ICONS.pistol, ak47: ICONS.rifle, sniper: ICONS.scope }
    if (WEAPONS_ON) wheel.weapons = () => arsenal.list().map((w) => ({ id: `w:${w.id}`, label: w.name.split(' — ')[0], icon: w.id ? WICON[w.id] : ICONS.fist, on: () => w.on, run: () => { if (!onFoot) toast('Weapons are for when you are on foot'); arsenal.equip(w.id) } }))
  }  // THE API BADGE (2026-11-05, the user: "a small icon in the top-right corner for WebGPU or WebGL"): a tag on the
  // menu button's corner — amber GPU, grey GL2
  {
    const gpu = renderer.backend === 'webgpu'
    const mb = document.querySelector('.oth-menubtn') as HTMLElement | null
    if (mb) { mb.dataset.api = gpu ? 'GPU' : 'GL2'; mb.classList.toggle('gl2', !gpu); mb.title += gpu ? ' · WebGPU' : ' · WebGL2' }
  }


  // CAMPING (C, or the CAMP button): stopped on your wheels, on dry ground — at a campsite (≤ 22 m) you rest there,
  // by your own camp you rest at it, anywhere else you PITCH one beside the car. Resting skips to the hour you pick
  // (or waits out the weather) behind a fade, and saves the journey (a checkpoint)
  const campHere = (): { name: string; own: boolean } | null => {
    const p = ride.pos
    const site = world.places.find((l) => l.kind === 'camp' && (l.x - p.x) ** 2 + (l.z - p.z) ** 2 < 22 * 22)
    if (site) return { name: site.name, own: false }
    if (myCamp && (myCamp.x - p.x) ** 2 + (myCamp.z - p.z) ** 2 < 25 * 25) return { name: 'Your camp', own: true }
    return null
  }
  let resting = false
  const canCamp = () => driving && !!ride.sim && ride.speedKmh < 3 && ride.grounded() && map.waterAt(ride.pos.x, ride.pos.z) === null
  const closeMenu = () => {
    pause?.close()
    pause = null
    clock.getDelta()
    last = performance.now()
  }
  // A REST till an hour: the day runs there before your eyes (`timeTo` — no black screen: it was a fade and a jump, and
  // the land's shadows came a moment after the fade lifted); the car mended, the journey saved once the hour is come
  // (the frame loop: `resting`). A WAIT for the weather — no hour to run to — stays behind its fade.
  // (co-op: the rest moves the world's clock — everyone's — and a wait clears everyone's sky)
  const rest = (hour: number | null) => {
    closeMenu()
    // (a guest: rested — the car mended, the journey saved — but the hour and the sky are the host's)
    const host = skyNet.guest?.()
    // (2026-11-28 — docs/PLAN_explore.md §5: a rest no longer mends the car — the REPAIR SHOPS do)
    if (host) { save(); toast(`Rested · progress saved — the time and the weather are the host's (${host})`); return }
    if (hour === null) { fadeThrough(() => { atmos.clearSky(); skyNet.set?.(null, 'keep', true); atmos.update(camera.position, clock.elapsedTime); save(); toast('Rested · progress saved') }); return }
    timeTo(hour)
    resting = true
  }
  const openCamp = () => {
    if (pause || !canCamp()) return
    let here = campHere()
    if (!here) {
      // pitch it beside the car (its right, else its left), facing the car
      const h = ride.heading, p = ride.pos
      const spot = [4.6, -4.6].map((side) => [p.x + Math.cos(h) * side, p.z - Math.sin(h) * side]).find(([x, z]) => map.waterAt(x, z) === null) ?? [p.x, p.z]
      myCamp = { x: spot[0], y: map.height(spot[0], spot[1]), z: spot[1], rot: h + Math.PI / 2 }
      pitchCamp(myCamp)
      toast('Camp pitched · progress saved')
      here = { name: 'Your camp', own: true }
    }
    save()
    const wet = atmos.uniforms.uRain.value > 0.05 || atmos.uniforms.uCloud.value > 0.55
    pause = new Menu('camp', {
      heading: here.name,
      onResume: closeMenu,
      items: [
        { label: 'Rest until sunrise', note: '06:30', go: () => rest(6.5) },
        { label: 'Rest until noon', note: '12:00', go: () => rest(12) },
        { label: 'Rest until evening', note: '17:30', go: () => rest(17.5) },
        { label: 'Rest until night', note: '21:30', go: () => rest(21.5) },
        ...(wet ? [{ label: 'Wait out the weather', note: 'clear skies', go: () => rest(null) }] : []),
        ...(here.own ? [{ label: 'Pack up camp', go: () => { myCamp = null; pitchCamp(null); save(); closeMenu(); toast('Camp packed up') } }] : []),
        { label: 'Back on the road', go: closeMenu },
      ],
    })
  }
  // (CAMP — C: off in the game, the user 2026-12-13 — 'hide C in all, solo and co-op'; a developer's tool — devtools.ts)
  window.addEventListener('keydown', (e) => { if (DEV_TOOLS && e.code === 'KeyC' && e.shiftKey && !e.repeat) openCamp() })   // (Shift + C: C is CHAT since 2026-12-13)
  readouts.onCamp(openCamp)
  // the SIGNPOST you've stopped by (≤ 15 m): its boards — the nearest places, which way (from where you look) and how far
  const signHud = () => {
    // (stopped by it — on foot, or the car slow: driving past, its box came and went out of nowhere — 2026-11-30)
    const s = driving && (onFoot || Math.abs(ride.speedKmh) < 12) ? world.props.signNear(ride.pos.x, ride.pos.z, 15) : null
    if (!s) { readouts.sign(null); return }
    camera.getWorldDirection(signDir)
    const head = Math.atan2(signDir.x, -signDir.z)
    const near = world.places.filter((l) => !SECRET.has(l.style ?? '') || world.landmarks.found.has(l.id)).map((l) => ({ l, d: Math.hypot(l.x - s.x, l.z - s.z) })).filter((o) => o.d > 60).sort((a, b) => a.d - b.d).slice(0, 4)
    readouts.sign(near.map(({ l, d }) => ({ name: l.name, d, turn: Math.atan2(l.x - s.x, -(l.z - s.z)) - head })))
  }
  const signDir = new GFX.Vector3()
  let hudTick = 0
  // (the NOTES at the places and the WARDENS' WRITING on their stones — cards of story text, shown as you stopped by:
  //  gone 2026-11-30 at the user's word: "texts that lack meaning, shown at random — remove the unnecessary ones")

  // PERF MARKS (PerfMarks.ts — F9, ?perfmark=1): the spots where the frame rate falls, marked as you play, with why
  const perf = new PerfMarks((m, merged) => toast(`FPS drop ${merged ? 'again ' : ''}marked · ${m.fps} fps (usual ${m.baseFps})${m.kind === 'hitch' ? ' · a stall' : ''}`, 2200))
  // (the GPU's timestamps only on ?perfgpu=1 — 2026-11-17, scripts/harness/hitchprof.mjs: once on, PlayCanvas's GPU
  //  profiler times every pass of every frame and reads it back — the median frame 2.9 → 6.2 ms and a 150–180 ms stall
  //  every two seconds, the marks marking the tool itself. A mark keeps the CPU's share and what was drawn; the GPU's
  //  per part is the harness's `why`)
  const perfGpu = q.get('perfgpu') === '1'
  if (perf.on && perfGpu) renderer.gpuTime()
  const perfSnap = (): PerfSnap => ({
    world: world.id, camera, ground: map.height(camera.position.x, camera.position.z), player: ride.pos,
    mode: !driving ? 'fly' : fpp ? 'fpp' : onFoot ? 'foot' : riding ? 'bike' : 'chase', cpuMs,
    gpu: () => (perfGpu ? renderer.gpuTime() : { frame: undefined, passes: {} }), hour: atmos.hour, weather: atmos.weather, zoom: !fpp && driving ? chase.distance : undefined,
    drawn: () => ({ draws: renderer.info.render.calls, tris: renderer.info.render.triangles, patches: world.terrain.patches, blades: world.grass.blades, trees: world.trees.drawn.slice(), bushes: world.bushes.drawn.slice(), rocks: world.rocks.count, dpr: +(baseDpr * dprScale).toFixed(2), fsr: fsr?.scale ?? 1, grass: +grassK.toFixed(2), aa: tier.msaa ? tier.msaaSamples ?? 4 : 0, api: renderer.backend }),
  })

  let rawDrop = false
  // (the benchmark's results up: nothing drawn or run under them — Bench.ts)
  let benchRest = false
  // (the load waiting on its workers: no game frames meanwhile — below, 'oth:coplanar-wait')
  let loadHold = false
  // (ONE PHYSICS STEP A FRAME till the world is shown — 2026-12-25: a slow CPU's long frames behind the loading ran the most
  //  steps each, ~2 of the warm-up's 7 s at a quarter of this laptop's speed; the car settles all the same. ?loadsteps=4: as before)
  let loadSteps = Number(q.get('loadsteps') ?? 1)
  const frame = () => {
    if (benchRest || (loadHold && !menuStage)) { renderer.drawing = false; return }
    // (the menus' garage up — over the title or the pause menu: its scene drawn, nothing of the world run)
    renderer.drawing = !pause || !!menuStage || stageShut
    if (menuStage) { stageFrame(menuStage); return }
    if (stageShut) { stageShut = false; if (pause) { fsr?.begin(); renderer.prepare(scene, camera); return } }
    if (pause) return
    const now = performance.now()
    if (fpsCap > 0) {
      // (on the beat: each frame due 1/cap after the last one's due time — a 144 Hz screen at 60 draws 60, not 72; a
      //  frame up to 2 ms early is taken, as rAF's own times wander)
      const step = 1000 / fpsCap
      if (now < capNext - 2) { renderer.drawing = false; return }
      capNext = Math.max(capNext + step, now - step)
    }
    frameT0 = now
    frameMs += (now - last - frameMs) * 0.1
    perf.frame(now, now - last, lookBlocked, perfSnap, camera.position)
    // THE AUTOMATIC STEP — GRASS ONLY (2026-12-10, the user: "only reduce some thickness of grass automatically"; it was
    // the resolution, lowered — SETTINGS › GRAPHICS › Grass thinning): once a second, the second's AVERAGE frame (its
    // time over its frames — a garbage-collection stall or one hitch barely moves it) — slow (> 19 ms ≈ under 52 fps) TWO
    // seconds running thins the grass 15 % (down to 45 % of its tufts — Grass.thickness: the rest wider, the ground still
    // covered), fast (< 12.5 ms) thickens it back 8 %. A frame over 250 ms (the tab hidden, a load) starts the second
    // again. Off (the setting, ?adaptive=0): nothing changes by itself.
    if (adaptive) {
      if (now - last > 250) { dprT = Math.max(dprT, now); dprFrames = 0 }
      else if (now > dprT) dprFrames++
      if (now - dprT > 1000 && dprFrames > 0) {
        const avg = (now - dprT) / dprFrames
        dprT = now; dprFrames = 0
        dprSlow = avg > 19 ? dprSlow + 1 : 0
        // (a 60 Hz screen never shows a frame under 12.5 ms: held at its cap — ≥ 57 fps — for dprWait seconds, it TRIES
        //  a step up; a try that turns slow comes back down and waits twice as long before the next — max 2 min)
        dprGood = avg < 17.5 ? dprGood + 1 : 0
        const up = avg < 12.5 || (grassK < 1 && dprGood >= dprWait)
        const k = dprSlow >= 2 ? 0.85 : up ? 1.08 : 1
        sinceUp++
        if (dprSlow >= 2) { dprSlow = 0; if (sinceUp <= 4) dprWait = Math.min(120, dprWait * 2) } // (the try it undoes)
        if (up) { dprGood = 0; sinceUp = 0 }
        // (THE GRASS, thinner or thicker — never below 45 % of its tufts; the resolution as set, always)
        const next = Math.min(1, Math.max(0.45, grassK * k))
        if (Math.abs(next - grassK) > 0.02 || (next === 1 && grassK !== 1)) grassK = next
      }
    }
    if (world.grass.thickness !== grassK) world.grass.thickness = grassK
    const frameS = (now - last) / 1000
    last = now
    const dt = Math.min(clock.getDelta(), 0.1)
    // (PlayCanvas's idle uniform buffers let go — renderer.trimPools: a few seconds in, then now and then)
    if ((poolT -= dt) <= 0) { poolT = 20; if (q.get('trim') !== '0') { renderer.trimPools(); rawDrop = true } }
    // (the box's 16-bit heights let go a slice a frame — MapData.dropRawStep: read whole it was a 39 ms frame)
    if (rawDrop && world.map.inner.dropRawStep(500_000)) rawDrop = false
    car.wet = dust.wet = atmos.uniforms.uWet.value
    moto.wet = car.wet
    cut?.(dt)
    car.doorOpen += Math.max(-dt * 1.8, Math.min(dt * 1.8, doorTo - car.doorOpen))
    if (rideAsk === 'moto' && !MOTO_ON) rideAsk = null
    if (rideAsk && car.sim && driving && (rideAsk === 'foot' || motoReady) && (rideWait += dt) > 0.8) { if (rideAsk === 'foot') getOut(); else toggleRide(moto); rideAsk = null }
    passMist.update(dt, camera.position)
    cloud.update(dt, camera.position)
    {
      // (on foot, W walks away from the camera)
      const cd = camera.getWorldDirection(new GFX.Vector3())
      hero.camYaw = Math.atan2(-cd.x, -cd.z)
    }
    // (the companion: solo play only — gone once a co-op world is joined)
    if (coop && companion) { companion.dispose(); companion = null }
    companion?.update(dt)
    // (in the garage the physics runs only while the car settles onto its wheels — then nothing needs it)
    if ((garage && !garage.leaving && garage.settle <= 0) || (film && !filmHeld)) { /* paused (the film: the car and the companion stand — once it runs: held, the car settles on its wheels) */ } else physics.pw.advance(loadSteps ? Math.min(dt, loadSteps / 60) : dt, (fdt) => { car.fixed(fdt); moto.fixed(fdt); plane.fixed(fdt); hero.fixed(fdt); companion?.fixed(fdt); winch.fixed(fdt); wrecker.fixed(fdt); trailer?.fixed(fdt) })
    car.update(physics.pw.alpha)
    moto.update(physics.pw.alpha, dt)
    plane.update(physics.pw.alpha, dt)
    // (its sound — Audio.plane: the engine, the prop, the wind, the stall horn)
    if (plane.ready) {
      const ap = (audio.plane ??= { running: false, rpm: 0, throttle: 0, pos: plane.pos, airspeed: 0, horn: false, inside: false, flying: false })
      const sm = plane.sim
      ap.running = sm.engine && !sm.propBent && !sm.wrecked && !sm.inWater; ap.rpm = sm.rpm; ap.throttle = sm.ctl.throttle; ap.airspeed = sm.airspeed
      ap.horn = sm.horn; ap.flying = flying; ap.inside = flying && fpp
      // (a passenger in another's plane: ITS engine heard — at their speed; ours stands parked meanwhile)
      const ph = seatedNow() ? passengerHost() : null
      if (ph?.id === 'kestrel') { ap.running = true; ap.rpm = ph.speed > 12 ? 2350 : 1000; ap.throttle = ph.speed > 12 ? 0.75 : 0.1; ap.airspeed = ph.speed; ap.flying = true; ap.inside = fpp; ap.horn = false; ap.pos = ph.car.root.position }
      else ap.pos = plane.pos
    }
    // (the plane's weight: its pilot, the fuel, and 80 kg for each passenger aboard — co-op's seats in it: it climbs
    //  slower full, lands faster — FlightSim's mass)
    if (flying) {
      let n = 0
      if (coop) for (const st of coop.session.seats.values()) if (st.to === coop.session.me.sid) n++
      // (750 kg empty, 80 a person, the fuel as it burns — 152 kg full: the pilot alone 982, four aboard full 1 222 —
      //  under the book's 1 270)
      plane.sim.mass = 750 + 80 * (1 + n) + plane.sim.fuelKg
    }
    // (the touch screen's pad flies it: its stick the yoke — up the nose down, as a stick — GAS more power, BRAKE less
    //  and, on the ground, the wheels' brakes)
    if (flying) {
      const t = plane.touchIn, ht = hero.touch
      t.active = Math.abs(ht.mx) + Math.abs(ht.my) > 0.02
      t.roll = ht.mx; t.pitch = -ht.my
      t.thr = car.touch.gas > 0 ? 1 : car.touch.brake > 0 ? -1 : 0
      t.brake = car.touch.brake > 0 && plane.grounded
    }
    // (our plane's damage told to the others — their copy of it shows the bent and torn pieces)
    if (coop && plane.ready) coop.session.planeDamage(plane.damageBits)
    // (the wreck went up: the pilot thrown clear — on foot beside it)
    if (flying && plane.thrown) leavePlane(true)
    hero.update(dt, physics.pw.alpha)
    arsenal.update(dt)
    pickups?.update(dt)
    weaponView()
    companion?.animate(dt)
    if (coop && car.damage && !car.damage.onHit) coopTellDamage?.()
    if (coopSpread > 0 && (coopSpread -= dt) <= 0) spreadOut()
    // (THE WRECKER'S MODEL FETCHED AT A QUIET MOMENT — 2026-12-14, the freeze recorder: 820 ms at 52 km/h, a garage's
    //  wrecker loaded and baked as you came within 400 m of it, 3 MB: too much for the first download, so after it,
    //  15 s into play, with the game paused or the car standing still 1.5 s — its ~0.2 s bake then unseen)
    if (!wreckerFetched) {
      wreckerWait += dt
      wreckerStill = !cut && Math.abs(ride.speedKmh) < 1 ? wreckerStill + dt : 0
      if (wreckerWait > 15 && (pause || wreckerStill > 1.5)) { wreckerFetched = true; void loadVehicle(WRECKER).catch(() => {}) }
    }
    coop?.frame(dt, localNow())
    coopEvents?.update(dt)
    soloRace?.update(dt)
    slowCard?.update(frameS)
    dailyCrate.update(dt)
    carShove(dt)
    garageWatch(dt)
    shops.update(dt, camera.position.x, camera.position.z)
    pumpWatch(dt)
    pumps.update(camera.position.x, camera.position.z, pumpAt)
    chuteWatch()
    chuteShops.update(camera.position.x, camera.position.z, chuteAt)
    chuteDraw(dt)
    // (what to do now — Objectives.ts: the line, the marker, the GPS; the notes' panel sliding away on its own)
    objectives.update(dt, behindTitle || !driving || !!camHold || !!pause || howTo.isOpen || questLog.isOpen || mapView.isOpen || (!!climb && !onFoot))
    tour.update(dt)
    tutorial?.update(dt)
    hints.update(dt)
    if ((nextT -= dt) <= 0) { nextT = 1; nextBar() }
    note.update(dt)
    // (the map's fog made a slice a frame once the world's in — its first opening pays nothing: Regions.warm)
    if (!fogWarm && shadowReady && q.get('fogwarm') !== '0') fogWarm = regions.warm(3)
    // (a passenger: placed again in their car now it has moved this frame — Remotes posed it after our walker)
    if (seatedNow() && cut === seatedCut) { seatedCut(0); hero.update(0) }
    if (trailerDue && car.sim) {
      // (stood a moment: every wheel on the ground, not dropping, not rolling — placed, the car is held in the air a
      //  while as the ground under it is made: still, and a tow ball found then was as low as before)
      const sim = car.sim, onWheels = sim.wheels.every((w) => w.contact)
      trailerStill = onWheels && Math.abs(sim.body.linvel().y) < 0.2 && car.speedKmh < 1 ? trailerStill + dt : 0
      if (trailerStill > 0.4) {
        const t = trailerDue
        trailerDue = null
        if (!t.model.root.parent) scene.add(t.model.root)
        trailer = t
        t.spawnBehind()
      }
    }
    trailer?.update(dt)
    // (towing: the chase camera further back and higher — the trailer in view behind the car, not filling it)
    const towing = !!trailer?.hitched && !onFoot && !riding && !flying && driving
    if (towing !== towCam) { towCam = towing; if (!onFoot && !riding && !flying) chase.frame(towing ? 12.5 : 9, towing ? 2.0 : 1.6) }
    gather?.update(dt)
    ground?.update(dt)
    guide.update(dt, ride.pos.x, ride.pos.z)
    // (the autopilot lets go when the 4×4 isn't what's driven: on foot, the bike, the free camera)
    if (autopilot.on && (onFoot || riding || flying || !driving)) autopilot.stop('Autopilot off')
    // the journey: distance driven (not the jumps of a reset / a car change), the last safe spot, the autosave
    playSeconds += dt
    const moved = Math.hypot(ride.pos.x - lastPos.x, ride.pos.z - lastPos.z)
    if (moved < 5) travelled += moved
    lastPos.copy(ride.pos)
    if (ride.sim && ride.grounded() && map.waterAt(ride.pos.x, ride.pos.z) === null) { safe.x = ride.pos.x; safe.z = ride.pos.z; safe.heading = ride.heading }
    // (6 s where CrazyGames keeps it — store.ts: a closed tab's last save can't reach the account, it goes by their page)
    if ((saveT += dt) > (store.remote ? 6 : 20)) { saveT = 0; save() }
    // the HUD's slow parts (4× a second): the signpost, the camp prompt
    if ((hudTick += dt) > 0.25) {
      hudTick = 0; signHud(); apHud(); callHud()
      const act = actionNow() // (was: const c = canCamp() ? campHere() : null — the camp's prompt, below)
      // (on foot by a vehicle: "F Get in" — GTA's; else the camp's)
      // (the camp's prompt and its CAMP button no longer come up whenever the car stops — commented out at the user's
      //  word, 2026-11-25: "when we stop car or human moving it show camp here btn appears, comment that"; C still opens
      //  the camp)
      // readouts.prompt(onFoot && act ? ['F', act] : gather?.prompt ?? (canCamp() ? ['C', c ? `Rest at ${c.name}` : 'Pitch camp'] : null))
      // (the rope's prompt TAPPABLE — a phone has no E: tapped, it does what it says)
      const wp = onFoot ? null : winch.prompt()
      // (the wrecker's lift — I; its prompt tapped on a phone)
      const wk = onFoot || wp ? null : wrecker.prompt()
      readouts.prompt(onFoot && act ? ['F', act] : wp ?? wk ?? gather?.prompt ?? null, wp ? () => winch.button() : wk ? () => wrecker.press() : null)
      ui.action(act)
    }
    dust.update(dt, car)
    // (the mires grow in the rain — the tyres' mud as the ground's paint: MapData.mudAt)
    world.map.wet = atmos.uniforms.uWet.value as number
    // (the events' gear we wear, on our car — idempotent)
    car.setGear(coop && !coop.session.closed && !q.get('gear') ? coop.session.gear : myGear)
    // (car damage: what has just broken made seen, the engines' smoke and fire, the pieces' flight)
    if (damageFx) {
      if (car.damage && car.sim) { const v = car.sim.body.linvel(); damageFx.car(dt, car.damage, car.root, v.x, v.y, v.z, car.paintColor, yourWheel, (k) => car.doorPart(k)) }
      if (companion?.car.damage && companion.carShown) { const v = companion.carVel; damageFx.car(dt, companion.car.damage, companion.car.root, v.x, v.y, v.z, companion.car.paintColor, hisWheel, (k) => companion!.car.doorPart(k)) }
      // (co-op: the others' cars, dented as their games say — the smoke, the fire, the pieces)
      if (coop) for (const o of coop.remotes.damaged()) damageFx.car(dt, o.car.damage!, o.car.root, o.vx, 0, o.vz, o.car.paintColor, () => o.car.wheelPart, (k) => o.car.doorPart(k))
      damageFx.update(dt)
      // (the gas pressed in a car whose engine is gone: told why nothing happens — once every 8 s)
      // (the valley's edge — Vehicle.edge eases the car to a stop before it)
      if (!EDGE_ON && (edgeHint -= dt) <= 0 && ((car.edgeNear && !onFoot && !riding && !flying) || (riding && two.edgeNear))) { edgeHint = 7; toast(world.map.play > world.map.half + 100 ? 'The edge of the map — turn back' : 'The edge of the valley — turn back', 3000) }
      // PETROL: burnt while we drive our own car in play (not behind the title, not in the film)
      car.fuelOn = !behindTitle && !film
      if (car.fuelOn && !onFoot && !riding && !flying && !passenger) {
        if (!fuelWarned && car.fuel <= FUEL.lowAt && car.fuel > 0) { fuelWarned = true; audio.chime(); toast(`Low fuel${nearestPumpTxt()}${(journal.cans ?? 0) > 0 ? ` · or a can (${journal.cans})` : ''}`, 5200) }
        if (car.fuel > FUEL.lowAt + 0.02) fuelWarned = false
        if ((dryHint -= dt) <= 0 && car.dry && car.pedalHeld) {
          { dryHint = 8; toast(`Out of petrol — PETROL${dcKeys ? ' (6)' : ''}, top right: ${(journal.cans ?? 0) > 0 ? `use a can (${journal.cans})` : 'call Hank'}`, 4800) }
        }
      }
      if ((deadHint -= dt) <= 0 && car.damage?.dead && car.sim && !onFoot && !riding && !flying && car.sim.controls.throttle > 0.5) { deadHint = 8; toast(car.damage.wrecked ? 'The car is wrecked — call Hank (the wheel): he tows it to a garage' : `The engine is dead — REPAIR${dcKeys ? ' (5)' : ''}, top right: pay, a kit, or Hank`, 4200) }
      // (badly hurt — the engine smoking, a wheel jammed, gone or two flat: told once what mends it)
      {
        const dm = car.damage
        if (dm?.whole) hurtSaid = false
        else if (dm && !hurtSaid && dm.percent < DMG_CALL_AT && !onFoot && !riding && !flying && !cut && (dm.smoke >= 2 || dm.wheels.some((w) => w.jam || w.off) || dm.wheels.filter((w) => w.flat).length >= 2)) {
          hurtSaid = true
          toast(`The car is damaged — the spanner${dcKeys ? ' (5)' : ''}, top right, mends it`, 5200)
        }
      }
    }
    // (the meadow pressed flat under the car — its blades grew up through the floor and the dash)
    if (car.sim && car.root.visible) world.grass.car(car.root.position.x, car.root.position.z, car.sim.heading, car.half.x + 0.1, car.half.z + 0.1)
    else world.grass.car(0, 0, 0, 0, 0)
    // SNOW ON THE CAR (CarSnow.ts — one keeper): the snowland's fall where it stands; not on LOW, not ?carsnow=0, not in a
    // garage
    if (tier.name !== 'low' && q.get('carsnow') !== '0') {
      const cp = car.root.position
      carSnowKeep.update(car, Math.min(0.1, dt), garage ? 0 : atmos.snowFallAt(cp.x, cp.z), car.sim?.speed ?? 0)
    }
    if (riding && two.sim) {
      const sb = two.sim, wheels = [sb.front, sb.rear]
      dust.bikeTyres(dt, wheels, sb.body.linvel())
    }
    car.lights(atmos, dt)
    // (flying with the landing light lit: its pool on the ground, in place of the parked car's beams)
    if (flying) plane.beam(atmos.uniforms)
    lampShadow.update()
    car.weather(atmos, dt)
    // (the driver in his seat whenever you're in the car — a new car, sat in again)
    if (!onFoot && !riding && !flying && !cut && car.sim && (!hero.seated || seatedIn !== car.id)) seatDriver()
    // (on a bike the skinned character rides it — the bike's own segment rider not drawn)
    for (const b of twos) b.skinned = hero.loaded
    if (riding && !cut && two.sim && hero.loaded && !hero.ridingOn(two.root)) hero.rideOn(two)
    watchBail(dt)
    if (driving && camHold) camHold(dt)
    // (on the tower's catwalk: the camera out beside him past the rail — the chase camera stood in the cab's roof)
    else if (driving && climb && (climb.phase === 'over' || climb.phase === 'turn' || climb.phase === 'top' || climb.phase === 'survey')) {
      const l = climb.tower, c = Math.cos(l.rot), sn = Math.sin(l.rot), d = new GFX.Vector3(l.x, l.y + 13.24, l.z)
      // (tower-local: +x to its side, +z its ladder's face — out in the air before him and to one side, a little over
      //  the rail, looking back at him at the rail with the cab behind)
      const L = (x: number, y: number, z: number) => d.clone().add(new GFX.Vector3(x * c + z * sn, y, -x * sn + z * c))
      const want = L(2.6, 1.5, 5.6), look = L(-0.2, 1.05, 1.5)
      const k = Math.min(1, dt * 3)
      if (topLook.distanceTo(look) > 80) topLook.copy(look)
      camera.position.lerp(want, k)
      topLook.lerp(look, k)
      camera.lookAt(topLook)
      camera.updateMatrixWorld()
    }
    else if (driving && chuteCam) placeChuteCam(dt)
    else if (driving) {
      // (getting in or out: the door's camera; back to the chase camera after, from where it is — not on a ladder)
      if (!rising && !passenger && !climb && !benches?.sitting && (cut || (onFoot && hero.state === 'action'))) { if (doorCam === 0) doorCamFrom.copy(camera.position); if (!placeDoorCam(dt)) chase.update(dt) }
      // (no snap after it: from the door's camera — outside, by the car's flank — the chase camera eases round behind)
      else if (fpp) { if (doorCam > 0) doorCam = 0; placeFpp(dt) }
      else { if (doorCam > 0) doorCam = 0; chase.foot = onFoot && !seatedNow(); chase.minRoom = flying || (seatedNow() && passengerHost()?.id === 'kestrel') ? 6.5 : 0; chase.update(dt) }
    } else fly.update(dt)
    {
      // (the edge: what you're in and where — nothing under the title or in a garage)
      // (… nor riding with the hired pilot — 2026-12-16, BUGS_1215 §1: he's flying, you can't turn back; Stillwater's one
      //  way in is a short final over the line — PilotFlight.ts SHORT_FINAL)
      const mode: EdgeMode = behindTitle || garage || pilotAboard() ? 'off' : !driving ? 'free' : flying ? 'plane' : riding ? 'bike' : onFoot ? 'foot' : 'car'
      edge.update(dt, mode, mode === 'free' ? camera.position : ride.pos, mode === 'plane' && plane.turning)
    }
    arsenal.afterCamera()
    // (the mouse turns the camera in use only; a menu, the map or the wheel takes the cursor back — mouseLook.ts)
    chase.enabled = driving && !fpp; fly.enabled = !driving
    if (mouseLocked() && lookBlocked()) releaseMouse()
    // (first person: the head out of the way, the near plane close — the cabin's insides at arm's length)
    const inFpp = fpp && driving && (!cut || cut === seatedCut)
    hero.hideHead = (inFpp && (onFoot || hero.seated || riding)) || filmFpp
    car.inside = inFpp && !onFoot && !riding && !flying
    if (car.inside !== fppClass) { fppClass = car.inside; document.body.classList.toggle('oth-fpp', fppClass) } // (the camp prompt off the dials)
    { const dc = camera.position.distanceTo(car.pos); car.near = car.inside || dc < 14; car.close = car.inside || dc < 6 }
    // (SEATED — a car's, the plane's, a passenger's — the near plane at 15 cm, not 5: 2026-12-07, the user, from the
    //  Kestrel's cockpit: the hangar and the warden's ruins beside it "vibrating" — coplanar.ts holds a place's laps
    //  4 mm apart, and with the near plane at 5 cm the depth buffer's step at 60 m IS 4 mm (z² / (near · 2²⁴)); at 15 cm
    //  it's 1.4. Nothing of a cabin is nearer the eye than that inside the view (the hero's own shoulders cut at 20 cm —
    //  Character.NEAR_CUT). On foot, armed, 5 cm: the gun at the cheek. ?fppnear= the A/B)
    const nearWant = nearHeld ?? (filmFpp ? FPP_NEAR : !inFpp ? 0.3 : (!onFoot || seatedNow()) && !riding ? FPP_NEAR : 0.05)
    // (on a bike in first person, a wider lens — 70° — as games give it: the bars and the hands in the bottom of the view)
    const fovWant = cineFov ?? arsenal.scopeFov ?? (inFpp && riding ? 70 : inFpp && (!onFoot || seatedNow()) ? FPP_FOV : inFpp && arsenal.current ? FPP_ARMED_FOV : 55)
    if (camera.near !== nearWant || camera.fov !== fovWant) { camera.near = nearWant; camera.fov = fovWant; camera.updateProjectionMatrix() }
    ui.update(driving, atmos.clock)
    fixMark()
    fogToneT -= dt
    if (fogToneT <= 0) { fogToneT = 0.5; fogTone(); surveyTick() }
    if (!behindTitle && driving && !cut) { survey.update(dt, ride.pos.x, ride.pos.z); crewTick(dt) }
    audio.update(dt, camera)
    if (!garage?.light) atmos.tick(dt)
    clockHud.update(atmos, dt)
    // (a rest's hour come: the journey saved at it)
    if (resting && !atmos.sweeping) { resting = false; save(); toast('Rested · progress saved') }
    // THE HAZE'S FLOOR (Atmosphere uHaze, the look): the low ground round the camera — the lowest fifth of the land
    // within 1.2 km, eased over a few seconds — so the haze lies in the valley you're in, thinner on the ridges
    {
      const c = camera.position, hs = mistHs
      let n = 0
      hs[n++] = map.height(c.x, c.z)
      for (const r of [180, 450, 1200]) for (let a = 0; a < 8; a++) hs[n++] = map.height(c.x + Math.cos(a * 0.785 + r) * r, c.z + Math.sin(a * 0.785 + r) * r)
      // (the ground mist's floor — uHazeLow: the third lowest of the ground under the camera and 180 m round it)
      //  — three passes for the three smallest: no array made a frame)
      {
        let a = Infinity, b2 = Infinity, wl = Infinity
        for (let k = 0; k < 9; k++) { const v = hs[k]; if (v < a) { wl = b2; b2 = a; a = v } else if (v < b2) { wl = b2; b2 = v } else if (v < wl) wl = v }
        atmos.mistFloorLow = mistInit && Math.abs(wl - atmos.mistFloorLow) < 80 ? atmos.mistFloorLow + (wl - atmos.mistFloorLow) * Math.min(1, dt * 0.6) : wl
      }
      hs.sort()
      const want = hs[4]
      atmos.mistFloor = mistInit && Math.abs(want - atmos.mistFloor) < 150 ? atmos.mistFloor + (want - atmos.mistFloor) * Math.min(1, dt * 0.4) : want
      mistInit = true
    }
    if (!garage?.light) atmos.update(camera.position, FREEZE ? 100 : clock.elapsedTime)
    // (the look's grade — gfx/material.ts othGrade: the valley's; the desert keeps its own calibrated colours)
    GFX.outputState.grade = LOOK * GRADE_K
    GFX.outputState.warm = 1 - atmos.uniforms.uNight.value
    GFX.outputState.dim = (1 - GFX.MathUtils.smoothstep(atmos.sunY, -0.02, 0.16)) * (1 - 0.75 * atmos.uniforms.uNight.value)   // (deep night: the lift mostly off — "real dark", 2026-12-18)   // (the night's darks lifted — gfx/material.ts othGrade)
    if (!garage?.light) { rain.update(); snowfall.update(dt) }
    mapView.update(dt)
    // (not while a scene holds the camera — the reveal: hidden then, and its fog redrawn for nothing as the region opened)
    radar?.update(dt, radarOn && driving && !mapView.isOpen && !camHold, ride.speedKmh, !radarOn && driving && !mapView.isOpen && !camHold)
    winch.update(dt, camera)
    wrecker.update(dt)
    hank.update(dt)
    for (const g of hankGhosts.values()) g.update(dt)
    hankWatch()
    pilotWatch(dt)
    driveWatch()
    hankSend(dt)
    // (the clock run to an hour: the shadows fade out, the bake asked for the hour it ends on — TerrainShadow.update)
    if (!garage?.light) shadow.update(atmos.uniforms.uSunDir.value, dt, atmos.sweeping ? atmos.lightAt(atmos.hourAsked, runSun) : null)
    // (the trees' see-through round what the camera follows — Trees.seeThrough: the car, the bike, the walker; off in
    //  first person, on the map, in the free camera)
    world.trees.seeThrough(ride.pos, driving && !inFpp && !mapView.isOpen ? (onFoot ? 1.1 : riding ? 1.5 : flying ? 6 : 2.8) : 0)
    const t0 = performance.now()
    // (a harness's eye: this frame drawn from beside what's followed — the game's own camera put back after the render)
    if (specAt) {
      specPos.copy(camera.position); specQuat.copy(camera.quaternion); specOn = true
      camera.position.set(specAt[0], specAt[1], specAt[2])
      camera.lookAt(specLook.set(specAt[3], specAt[4], specAt[5]))
      camera.updateMatrixWorld()
    } else if (spectate) {
      const s = spectate, h = ride.heading, p = ride.pos
      specPos.copy(camera.position); specQuat.copy(camera.quaternion); specOn = true
      camera.position.set(p.x + Math.cos(h) * s.x + Math.sin(h) * s.z, p.y + s.y, p.z - Math.sin(h) * s.x + Math.cos(h) * s.z)
      camera.lookAt(specLook.set(p.x, p.y + s.lookH, p.z))
      camera.updateMatrixWorld()
    }
    // (THE SCOPE — LodEye.ts: the world's detail measured from the sight line, not from where you stand)
    aimLodEye(camera, LODEYE && cineLens > 1 ? cineLens : LODEYE ? arsenal.lens : 1, dt, landH)
    ;(atmos.uniforms.uLodPos.value as GFX.Vector3).set(lodEye.bx, lodEye.by, lodEye.bz)
    atmos.uniforms.uLens.value = lodEye.on ? Math.pow(lodEye.k, -0.7) : 1
    world.update(camera, FREEZE ? 0 : dt, FREEZE ? 100 : clock.elapsedTime, atmos.uniforms.uLamps.value, atmos.uniforms.uFire.value, ride.pos.x, ride.pos.z)
    // (what's out of view or behind the hills isn't drawn: 2026-11-02)
    viewPV.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    view.setFromProjectionMatrix(viewPV, GFX.WebGLCoordinateSystem, camera.reversedDepth)
    // (the opening film: the real car hidden till its drive ends on its place; the film's car drawn in the drive)
    car.hidden = !!film && !!filmCar && !filmReal
    car.cull(view, world.horizon)
    crates?.update(dt, view)
    benches?.update(dt)
    placeMarks?.update(dt, view)
    for (const rc of pickCars) rc.cull(view, world.horizon, true)
    if (filmCar) { const dc = camera.position.distanceTo(filmCar.root.position); filmCar.near = dc < 25; filmCar.close = dc < 7; filmCar.cull(view, world.horizon, !!film && filmCarOn) }
    for (let i = 0; i < filmFriends.length; i++) {
      const f = filmFriends[i], dc = camera.position.distanceTo(f.root.position); f.near = dc < 25; f.close = dc < 7; f.cull(view, world.horizon, !!film && filmFriendOn[i])
      // (the driver drawn with his car — not past 60 m, where he'd be a few pixels behind its glass)
      const dr = filmDrivers[i]
      if (dr?.seated) dr.root.visible = dr.shadowMesh.visible = f.root.visible && dc < 60
    }
    moto.cull(view, world.horizon)
    if (!(flying && fpp)) plane.cull(view)
    hero.cull(view, world.horizon)
    if (charHidden) hero.root.visible = hero.shadowMesh.visible = false
    coop?.cull(view, world.horizon, camera)
    wrecker.cull(view, world.horizon)
    if (hank.active) hank.cull(view, world.horizon, camera.position)
    for (const g of hankGhosts.values()) g.cull(view, world.horizon, camera.position)
    companion?.cull(view, world.horizon, camera, innerWidth, innerHeight)
    dust.cull(view, world.horizon)
    damageFx?.cull(view, world.horizon)
    fsr?.begin()
    renderer.prepare(scene, camera)
    cpuMs += (performance.now() - t0 - cpuMs) * 0.1
  }
  // FSR 1 (Fsr.ts — ?fsr=0.77 | 0.67 | 0.5, a developer's A/B only: ALWAYS OFF for players — 2026-12-10, the user; the
  //  Upscaling setting is gone): the world drawn smaller, upscaled to the canvas
  const fsrK = num('fsr', 1)
  let fsr = fsrK > 0.3 && fsrK < 0.99 ? new Fsr(renderer, fsrK) : null
  renderer.onPostRender(() => {
    if (frameT0) { frameCpu = performance.now() - frameT0; frameT0 = 0 }
    fsr?.end()
    if (specOn) { specOn = false; camera.position.copy(specPos); camera.quaternion.copy(specQuat); camera.updateMatrixWorld() }
  })
  // PlayCanvas's frame loop: the game in its 'update', then it renders
  renderer.start(frame)
  performance.mark('oth:loop-start')
  // (the menus' garage open to them now — ui/Menu.ts: the title's, if it's up, takes it at once)
  ;(window as unknown as { __othGarageStage?: typeof openMenuStage }).__othGarageStage = openMenuStage
  window.dispatchEvent(new Event('overhill:stage'))
  // (behind the title: joined once PLAY is pressed)
  const joinCoop = async () => {
  if (coopWorld) {
    await accountSlot()
    const acct = loadAccount()
    status.textContent = 'Joining the co-op world…'
    try {
      if (!acct) throw new Error('no account here — open CO-OP on the title screen')
      // (a PUBLIC room that filled while we were on our way — four in, we the fifth: another found, as FIND A PUBLIC
      //  SESSION would; a room by its code says so plainly — "the session is full")
      let session: Session
      try { session = await Session.connect(acct, coopWorld) } catch (e) {
        if (coopKind() !== 'public' || !(e instanceof Error) || !/full|ended|no such world|reach the server/i.test(e.message)) throw e
        const w = await findPublic(acct)
        requestCoop(w.id, 'public')
        coopWorld = w.id
        session = await Session.connect(acct, w.id)
      }
      coop = new Coop(session, scene, () => world.map, physics, atmos, shadow, env.farGrid, { char: charUrl, moto: motoUrl, rider: riderUrl, fight: fightUrl, climb: climbUrl, plane: planeClipsUrl, chute: chuteClipsUrl, rest: restClipsUrl }, toast, tier, camera, renderer.domElement, () => ride.pos)
      // (another player's car in a garage's bay is in their garage: not drawn, not solid — anyone in any garage at once)
      coop.remotes.inBay = (x, z) => shops.inBay(x, z)
      coop.onChat = (l) => chat.push(l)
      coop.muted = (id) => chat.isMuted(id)
      // (PASSENGERS — Seats.ts: the others who sit in OUR car are drawn in it, its doors opened for them)
      // (our plane in a bay of its own on the field — everyone's was parked on one spot, inside each other)
      plane.park(session.me.sid)
      // BY THE HOST (byHost): tried as the host's first pose comes in — for 20 s, and only while our car hasn't been
      // driven off from where it came (a player already on their way is left where they are)
      {
        const t0 = performance.now()
        hostFrom = car.sim ? { x: car.pos.x, z: car.pos.z } : null; hostAside = false; hostSetAt = 0
        // THE HOST back where they last were — in this session, else in any other or solo (save.ts; 2026-12-25 — the user: "in co-op
        // why do I always come back to the beginning": a new room had no place of ours yet). EVERYONE ELSE BY THE HOST, always, on a
        // free place of their own ("no, in co-op you must spawn near the host, without overlapping") — back in a session too: it was
        // where they had left it (2026-12-15)
        const own = (coopWorld ? loadCoopPlace(coopWorld) : null) ?? lastPlace(map.meta.id)
        const tryHost = () => {
          // (driven off: 5 m from where we were put, or rolling — but not the drop onto its wheels of our own set-down)
          if (!hostFrom || !coop || coop.session !== session || performance.now() - t0 > 20000 || Math.hypot(car.pos.x - hostFrom.x, car.pos.z - hostFrom.z) > 5 || (car.speedKmh > 3 && performance.now() - hostSetAt > 2500)) return
          if (own && session.host === session.me.sid && !onFoot && !riding && !flying && !cut && !passenger) {
            const s = freeSpotFor(own.x, own.z, own.heading, 0)
            if (s) { setDown(s); hostFrom = null; safe.x = s.x; safe.z = s.z; safe.heading = s.heading }
            return
          }
          if (!byHost()) setTimeout(tryHost, 250)
        }
        tryHost()
      }
      // (flying: OUR PLANE is what the others sit in — Plane.seatHost; else our car)
      coop.remotes.ourCar = () => (flying || handing) && plane.ready ? plane.seatHost() : (car.sim && car.model && !car.stowed ? { car: { root: car.root, setDoor: (k, v) => car.setDoor(k, v) }, seats: seatsOf(car.model, vehicleDef(car.id).seatHip), speed: Math.abs(car.speedKmh) / 3.6, id: car.id, half: { x: car.model.half.x, z: car.model.half.z }, roof: car.roofY } : null)
      coop.remotes.ground = surf
      coop.remotes.taxiHost = () => pilot?.host ?? null
      pilotJoined(session)
      // (DRIVING ANOTHER'S CAR — the `drive` messages: docs/BUGS_1215.md §3)
      session.on((e) => { if (e.t === 'drive' && !session.resyncing) driveHeard(e) })
      // (put out of their car by the server — they left, they changed cars; or a reconnect lost the seat)
      // (… but not a plane whose pilot has just left: it flies on, one of its passengers takes the controls — seatedCut)
      session.on((e) => { if (e.t === 'seat' && e.sid === session.me.sid && e.to === 0 && !swapping && passenger && passenger.phase === 'seated' && passenger.to !== PILOT_SID && !(passenger.hostId === 'kestrel' && (!session.remotes.has(passenger.to) || coop?.remotes.pickOf(passenger.to) === session.me.sid))) leaveSeat(true) })
      // (the tow ropes: the others' cars and walkers, ours told)
      { const R = coop.remotes; coopWinch = { carOf: (sid) => R.towCar(sid) } }
      winch.joined(session)
      // THE SKY (sky.rs): the world's hour and weather, followed — told on joining, every 5 s, at once on a change
      if (session.sky) atmos.follow(session.sky, true)
      session.on((e) => { if (e.t === 'sky') atmos.follow(e) })
      // (the island's daily crate: ours kept as taken; another's said — dailyCrate.ts)
      session.on((e) => dailyCrate.onEvent(e, session.me.sid))
      // (a friend's repair kit used on our car — fixFriend there: mended here, and the repair told to everyone)
      session.on((e) => {
        if (e.t !== 'fix' || e.to !== session.me.sid || session.resyncing) return
        const dm = car.damage
        if (!dm || dm.whole) return
        dm.repair()
        hurtSaid = false
        audio.chime()
        toast(`${session.remotes.get(e.sid)?.name ?? 'A friend'} repaired your car with their kit`, 3600)
      })
      // (A FRIEND'S HANK — Hank.ts HankGhost: their truck and him drawn as told; gone with them)
      session.on((e) => {
        if (e.t === 'hank' && e.sid !== session.me.sid) {
          let g = hankGhosts.get(e.sid)
          if (!g && e.state) { g = new HankGhost({ map: () => world.map, physics, atmos, shadow, farGrid: env.farGrid, charUrl }); hankGhosts.set(e.sid, g); scene.add(g.group) }
          if (!g) return
          g.tell(e)
          if (!e.state) { g.remove(); hankGhosts.delete(e.sid) }
        } else if (e.t === 'left') { const g = hankGhosts.get(e.sid); if (g) { g.remove(); hankGhosts.delete(e.sid) } }
      })
      // (a friend's petrol can poured into our car — fuelFriend there: a quarter tank here)
      session.on((e) => {
        if (e.t !== 'fuel' || e.to !== session.me.sid || session.resyncing) return
        car.fuel = Math.min(1, car.fuel + CAN.share)
        fuelWarned = car.fuel <= FUEL.lowAt
        audio.chime()
        toast(`${session.remotes.get(e.sid)?.name ?? 'A friend'} gave you petrol — the tank ${Math.round(car.fuel * 100)} %`, 3600)
      })
      // THE OTHERS' MARKS (sharedMarks above): kept by whose; ours told once we're in (a mark set before joining)
      session.on((e) => { if (e.t === 'left') { markBy.delete(e.sid); return } if (e.t !== 'mark' || e.sid === session.me.sid) return; if (e.on) markBy.set(e.sid, { x: e.x, z: e.z }); else markBy.delete(e.sid) })
      if (myMark && guide.waypoint === myMark) tellMark(guide.waypoint)
      // FOUND TOGETHER (docs/PLAN_explore.md §4): a friend's tower climbed, a place they found — ours too, paid in full
      // THE ROOM'S EVENTS (docs/EVENTS.md): the server's, shown and joined here — off with SETTINGS › CO-OP › EVENTS
      coopEvents = new CoopEvents({
        session, map: () => world.map, scene, camera,
        pos: () => ride.pos,
        enabled: () => eventsOn && !behindTitle,
        toast, chime: () => audio.chime(), tick: () => audio.tick(), say: (l) => { if (audio.announcer) audio.say(l); else if (/^[123]$/.test(l)) audio.tick(); else if (l !== 'hurry_up') audio.chime() },
        pay: (n) => { journal.coins += n; keepJournal(); readouts.coins(journal.coins, n); eventPays.push(n) },
        hold: (on) => holdCar('event', on),
        hide: (sid) => { if (coop) coop.remotes.hide = sid },
        // A DROP RACE (docs/events/DROP.md): who accepted is brought to the grid — behind a fade, into our own car
        // (off the bike, off our feet), what was hitched left where it was; a passenger, or on a ladder, can't race
        // (the GPS to the next box: ours to set over the objective's waypoint — never over one the player set — and
        //  given back once the race is over; the objective's comes back by itself)
        // (2026-12-16 — the user: "if an event starts make sure the map gets marked there; after it finishes it's
        //  reverted to where it was before": the event's mark now goes OVER our own too, and our own comes back after —
        //  `eventPrev`; one we set by hand while it ran is ours: kept, and nothing given back over it)
        gps: (t) => {
          if (!t) {
            if (eventWp && (guide.waypoint === eventWp || (!guide.waypoint && arrivedWp === eventWp))) { if (eventPrev) guide.set(eventPrev, ride.pos); else { guide.set(null); objectives.gpsAgain() } }
            eventWp = null; eventPrev = null; eventHandsOff = false; return
          }
          if (eventHandsOff) return
          // (we set our own mark — or cleared it — while the event ran: ours, the event's GPS stands aside till it's over)
          if (eventWp && guide.waypoint !== eventWp && !(!guide.waypoint && arrivedWp === eventWp)) { eventHandsOff = true; eventWp = null; eventPrev = null; return }
          // (the event's first mark: the one before it — ours, not the objective's or a solo race's — kept to give back)
          if (!eventWp) eventPrev = guide.waypoint && guide.waypoint !== objWp && guide.waypoint !== soloWp ? guide.waypoint : null
          if (guide.waypoint === objWp) objWp = null
          guide.set({ world: world.id, x: t.x, z: t.z, name: t.name }, ride.pos)
          eventWp = guide.waypoint
        },
        // (a passenger in a CAR accepts as anyone does — brought to the grid in their own car, as one on foot is: GTA's
        // way, 2026-12-16, eventplay.mjs; aboard a plane, no)
        canRace: () => (passenger && (pilotAboard() || passengerHost()?.id === 'kestrel') ? "You're aboard a plane — land first to race" : climb ? 'Off the ladder first' : !car.sim ? 'Your car is on its way' : null),
        notOwnWay: () => (passenger ? "You're a passenger — only your own driving counts" : flying ? 'Flying counts for nothing — drive it or go on foot' : null),
        toGrid: (x, z, h) => {
          if ((passenger && (pilotAboard() || passengerHost()?.id === 'kestrel')) || climb || !car.sim) { toast('You weren\'t in your car — the race goes on without you', 3500); return }
          // (our slot — ours alone by our place in the entrants' list — as it is if it's free; else the nearest free
          //  place of our own by it)
          const s = teleportSpot(x, z, h, { exact: true, reach: 30 })
          eventSetDown(s ? s.x : x, s ? s.z : z, s ? s.heading : h, 'To the start…')
        },
        toStart: (x, z, h, r, slack) => {
          if ((passenger && (pilotAboard() || passengerHost()?.id === 'kestrel')) || flying) return 'Land first'
          if (climb) return 'Off the ladder first'
          if (!car.sim || !car.model) return 'Your car is on its way'
          if (garage) return 'Out of the garage first'
          if (chute) return 'Land first'
          if (car.damage?.wrecked) return 'Your car is a burnt-out shell'
          if (wreckerRef?.lifting) return 'Let the lifted car down first'
          // (a free place of our own IN the ring — its middle's 2.5 m short of its edge —, else one by its edge the server
          //  still takes as in (its enter slack), else the nearest outside it)
          const s = teleportSpot(x, z, h, { reach: r }) ?? freeSpotFor(x, z, h, 0, undefined, undefined, slack)
          if (!s) return 'No room at the start'
          eventSetDown(s.x, s.z, s.heading, 'To the start…')
          toast(Math.hypot(s.x - x, s.z - z) <= slack ? "You're at the start — stay in the ring" : 'By the start — drive into the ring', 3200)
          return null
        },
      })
      /** our car set down at (x, z) for an event — behind a fade; out of a seat, off the bike, off our feet into it */
      function eventSetDown(x: number, z: number, h: number, text: string) {
          void fadeAround(() => {
            // (sat in another's car: out of the seat at once — the server told, so their game stops drawing us in it)
            const p = passenger
            if (p) {
              coop?.session.seat(0, 0).catch(() => {})
              p.move?.cancel()
              passenger = null; exitWanted = false
              hero.unseat()
              onFoot = true
            }
            cut = null
            if (riding) { two.park(); riding = false }
            if (onFoot) { hero.hide(); onFoot = false }
            winch.keysOn = true
            winch.setWorld()   // (a line out — in the hand, hooked to a car — back on its drum)
            if (trailer?.hitched) trailer.unhitch()
            physics.follow(x, z)
            if (car.parked) car.unpark({ x, z, heading: h }); else car.placeAt(x, z, h)
            lastPos.copy(car.pos)
            seatDriver()
            chase.frame(9, 1.6); chase.snap()
          }, text)
      }
      // WHAT AN EVENT HAS JUST EARNED US (docs/events/REWARDS.md — the server's word): said, with where to put it on
      session.on((e) => {
        if (e.t !== 'earned') return
        const R = EVENTS.rewards, names = e.items.map((id) => { const t = R.titles.find((q) => q.id === id), p = R.paints.find((q) => q.id === id); return t ? `the title ${t.name}` : p ? `the paint ${p.name}` : '' }).filter(Boolean)
        if (!names.length) return
        // (after the result's own card and the purse's line)
        setTimeout(() => { toast(`Earned: ${names.join(', ')} — GARAGE › ${e.items.some((id) => R.titles.some((q) => q.id === id)) ? 'RANGER' : 'PAINT'}`, 6500); audio.chime() }, 2600)
      })
      // THE CREW'S ONE SURVEY NOTE (docs/NEXT_coop.md §4): the room's survey taken in as we come (and after a
      // reconnect); the land we pass told; a friend's cells ours
      survey.onCrew = (cells) => coop?.tell(() => session.seen(cells))
      if (session.crew) joinCrew(session.crew)
      session.on((e) => {
        if (e.t === 'survey') joinCrew(e)
        else if (e.t === 'seen') survey.crewSeen(e.cells)
        else if (e.t === 'host') { hostNow(); tellMap() }
      })
      session.on((e) => {
        if (e.t !== 'unlock' || session.resyncing) return
        const who = session.remotes.get(e.sid)?.name ?? 'A friend'
        if (e.what === 0) {
          // A TOWER CLIMBED BY A FRIEND reveals the region for everyone: the full reveal in the world for those within
          // 400 m of it who can look (on foot, a passenger, or stopped) — the camera is taken for it —; for the rest
          // the minimap burns it open and a short card says so
          crewRegions.add(e.id)
          const r = regions.list[e.id]
          if (!r || regions.unlocked.has(r.id)) return
          const l = world.places.find((p) => p.id === r.tower), t = regions.towerAt(r)
          const near = Math.hypot(t.x - ride.pos.x, t.z - ride.pos.z) < 400
          const free = driving && !cut && !camHold && !climb && !pause && !mapView.isOpen && !note.isOpen && (onFoot || !!passenger || Math.abs(ride.speedKmh) < 5)
          if (near && free && l) { note.close(); reveal3d(l, r, who) }
          // (the card says it all: the unlock's own line isn't said over it)
          if (!regions.unlocked.has(r.id)) {
            // (it SHOWS for all in the room and pays them; OURS — kept for solo — only when we host: it is our map)
            quietUnlock = crewPay = true
            try { if (regions.unlock(r.id, true, undefined, hostMe())) { crewCard(r.name, `Surveyed by ${who}`, `+${REWARD.tower} ◆`); audio.chime() } } finally { quietUnlock = crewPay = false }
          }
        }
        else {
          crewFound.add(e.id)
          const l = world.places.find((p) => p.id === e.id)
          if (l && !world.landmarks.found.has(l.id)) {
            // (shown for all in the room; ours — kept — only when we host)
            world.landmarks.markFound(l, hostMe())
            // (said as theirs — "Asha found …  +60 ◆" —, and a note this completes says so after it)
            foundByFriend = who
            try { world.landmarks.onDiscover?.(l, world.landmarks.found.size, world.landmarks.list.length, false) } finally { foundByFriend = null }
          }
        }
      })
      skyNet.set = (h, w, wait) => session.setSky(h, w, wait)
      skyNet.guest = () => (session.closed || session.isHost ? null : session.remotes.get(session.host)?.name ?? 'the host')
      // (our car's blows and its repair, told: the others dent the car they draw of ours)
      const tellDamage = () => {
        const dm = car.damage
        if (!dm) return
        dm.onHit = (px, py, pz, dx, dy, dz, dv, kind) => session.dent(px, py, pz, dx, dy, dz, dv, kind)
        dm.onRepair = () => session.dent(0, 0, 0, 0, 0, 0, 0, 'repair')
        dm.onLand = (k, sv) => session.dent(k, 0, 0, 0, 0, 0, sv, 'land')
        dm.onBlast = () => session.dent(0, 0, 0, 0, 0, 0, 0, 'blast')
        dm.onDoor = (k, dx, dy, dz) => session.dent(0, 0, 0, dx, dy, dz, k, 'door')
        // (a car come back with the damage it was left with — CarDamage.restore — or ours as we join: its blows told
        //  again, after the car itself — a new car is whole on the server and on every other screen)
        if (car.id) { const rc = rideCar(); session.ride(rc.id, rc.paint) }
        dm.retell()
      }
      tellDamage()
      coopTellDamage = tellDamage
      session.onRejoin = () => car.damage?.retell()
      // (ours, for the others' solids: theirs is made only once it's clear of our car and of us — Remotes.clear)
      const ourBox = { x: 0, z: 0, h: 0, hx: 1, hz: 2.3 }
      coop.remotes.ours = () => {
        let cb: typeof ourBox | null = null
        if (car.sim) {
          const bb = car.bodyBox, h = car.sim.heading, c = Math.cos(h), sn = Math.sin(h), P = car.pos
          ourBox.x = P.x + bb.cx * c + bb.cz * sn; ourBox.z = P.z - bb.cx * sn + bb.cz * c; ourBox.h = h; ourBox.hx = bb.hx; ourBox.hz = bb.hz
          cb = ourBox
        }
        return { car: cb, me: onFoot ? hero.pos : riding ? two.pos : flying ? plane.pos : null }
      }
      coopSpread = 2.5
      // ANOTHER'S CAR PUSHED BY OURS, OURS BY THEIRS (docs/PUSH.md — Vehicle.pushOf, Remotes' prediction; `?push=0`)
      if (PUSH_ON) {
        const R = coop.remotes
        car.pushOf = (h) => R.pushOf(h)
        car.pushNear = (x, z, r) => R.pushNear(x, z, r)
        car.pushComing = (x, z, r) => R.pushComing(x, z, r)
        // (theirs shoved ours, as their game had it: made up here to that — Vehicle.shoved)
        session.on((e) => { if (e.t === 'shove' && !session.resyncing) car.shoved(e.sid, e.dvx, e.dvz, e.x, e.z) })
      }
      coop.build.onToggle = (on) => { chase.aerial = on }
      fightOn(session)
      coop.worldParts = () => ({ rocks: world.rocks, grass: world.grass })
      coop.build.obstacle = (x, z) => (world.trees.nearest(x, z, 4.5) ? 'Too close to a tree — its branches would hide your flag' : world.rocks.biggestNear(x, z, 1.5) ? 'Not on a boulder' : '')
      gather = new Gather(session, () => ({ id: world.id, map: world.map, trees: world.trees, rocks: world.rocks, grass: world.grass }), physics, hero, atmos, shadow, env.farGrid, toast,
        () => DEV_TOOLS && onFoot && driving && !cut && !pause && !coop?.build.on, () => trailer)   // (felling, mining: a developer's tool — devtools.ts)
      scene.add(gather.group)
      // THE CLAIMS' GROUND (GroundEdits.ts — step 5: shaped, paved, ponds)
      ground = new GroundEdits(session, () => world, physics)
      coop.ground = ground
      if (q.get('bot') === '1') startBot()
      ground.onSettle = (x0, z0, x1, z1) => coop?.claims.reground(x0, z0, x1, z1)
      // THE BUILDER'S WORK SEEN: he swings the pick into the ground he shapes, stoops to lay paving or a piece; the
      // dust where the ground moves and where a piece lands (Pieces.ts animates it in)
      coop.build.onWork = (kind, x, z, r) => {
        gather?.work(kind, x, z, () => {})
        dust.puff(x, world.map.height(x, z), z, Math.min(r, 6), kind === 'dig' ? Math.round(6 + r * 1.5) : 4, kind === 'dig' ? [0.34, 0.27, 0.2] : [0.42, 0.4, 0.37])
      }
      if (coop.build.builder) coop.build.builder.onPlace = (pl) => gather?.work('lay', pl.x, pl.z, () => {})
      coop.pieces.onDust = (x, y, z, r, soil) => dust.puff(x, y, z, r, soil ? 5 : Math.round(5 + r * 3), soil ? [0.3, 0.24, 0.18] : [0.46, 0.43, 0.38])
      // (THE TRAILER (Trailer.ts) is no longer set behind the car — taken off every car 2026-11-28 at the user's word;
      //  `trailer` stays null, and Gather / Coop / the chase camera already go without one)
      // (the newcomers were set 12 m apart along the start's track till 2026-12-09 — now by the host: byHost, above)
    } catch (e) {
      toast(`Co-op: ${e instanceof Error ? e.message : 'no connection'} — driving alone`, 6000)
    }
  }
  }
  if (!behindTitle) { takeInvites(); await joinCoop() }
  // THE TITLE'S GARAGE READY FIRST (2026-12-04 — the user: from the title it "showed the older one first, then lags a
  // bit, then loads the original one"): behind the title, before the world's own warm-up, the menus' garage opened
  // unseen — the room, the chosen car on its turntable, drawn till nothing of it is compiling — and shut; then GARAGE on
  // the title opens on the room at once (pressed before this: ui/Menu.ts waits on a bar, never the picture)
  // (… unless PLAY was pressed already: the title is gone, its garage with it — ~0.4–1.6 s off a returning load; the
  //  pause menu's garage warms its own when opened)
  if (titleGate && !gateOpened) {
    loading(0.84, 'the garage')
    performance.mark('oth:stage-warm')
    await warmMenuStage()
    performance.mark('oth:stage-warmed')
    ;(window as unknown as { __othGarageReady?: boolean }).__othGarageReady = true
    window.dispatchEvent(new Event('overhill:garage-ready'))
  }
  // THE WARM-UP behind the loading text (gfx/scene.ts): every shader and pipeline of the world made now, 12 a frame —
  // not a stall each time a new kind of thing first comes into view (2026-11-08, the perf marks). In play it goes on
  // at 2 a frame for what's added later (a crossing's world: compileAsync, a new car, a variant)
  {
    loading(0.85, 'the shaders')
    // (only the overlap passes near the start's view — Bridges.coplanarNear; `?cpnear=0` all of them, as before)
    // (waited for BEFORE the warm-up — 2026-12-21: waited for after it, the meshes joining meanwhile kept it to its 5 s cap)
    // (NO FRAMES meanwhile once PLAY is pressed — 2026-12-22: the workers had answered, and a slow CPU's whole game frames —
    //  physics, the GPS, the HUD, behind the loading — kept their answers ~0.4 s in the queue; `?loadhold=0`: as before)
    {
      const t = performance.now()
      loadHold = gateOpened && q.get('loadhold') !== '0'
      try { await (q.get('cpnear') === '0' ? coplanarSettled() : coplanarNear(camera.position.x, camera.position.z, 600)) } finally { loadHold = false }
      performance.measure('oth:coplanar-wait', { start: t })
    }
    performance.mark('oth:warm-start')
    // (all of them at once: nothing is shown while it loads, and the compiles run off the thread, in parallel)
    // (WebGL2 too — 2026-12-15, _warmlog: 24 a frame took 7.1 s with two 3 s frames, all at once 0.5 s: a program
    //  finished in a later frame waits behind the next batch's translation in the GPU process)
    GFX.warm.perFrame = 100000
    // THE OVERLAYS WARMED too (2026-11-28, the smoothness pass): the first time the map, the coins' pop, a toast, the
    // sweep's bars or the unlock's banner was drawn over the 3D view the browser made its own drawing programs and
    // layers for it — a stall of 100–580 ms in play (explore.mjs FT=1). Each is drawn here once, all but invisible
    // (body.oth-warming), behind the loading; taken down with it.
    // (under a black cover, the loading's words over it: each overlay drawn and animated as in play, unseen)
    const warmUi = q.get('warmui') !== '0'
    const cover = (warmCover = Object.assign(document.createElement('div'), { className: 'oth-warm-cover' }))
    document.body.appendChild(cover)
    status.classList.add('over-cover')
    // (THE CHART PAINTED IN SLICES — 2026-12-15, loadprofile.mjs: opened here it painted all at once, one 1.4 s task at a
    //  4× slower CPU; 16 ms a task, the browser between them — and since 2026-12-17 ALONGSIDE the shaders' warm-up, not
    //  before it: ~0.9 s of a returning load waited on it with the GPU idle)
    // (… and not waited on once PLAY is pressed — 2026-12-22, a slow CPU's load: ~0.7 s of it; the map opened as far as it's
    //  painted, only to warm its overlay, the chart painted a little a frame in play — MapView.update. ?chartlate=0: as before)
    const chartLate = gateOpened && q.get('chartlate') !== '0'
    const chartJob = warmUi && !mapView.isOpen ? (async () => { while (!chartLate && !chart.done) { chart.step(12); await nextTask() } mapView.toggle(undefined, chartLate) })() : null
    if (warmUi) readouts.coins(journal.coins, 0)
    // (the symbols the toasts and the map use — ♜ ⚒ ◆ − · — none in the UI's font: the first one shown sent the
    //  browser looking through the system's fonts, ~100 ms)
    if (warmUi) { toast('♜ ⚒ ◆ − ·', 600, true); cineEl.classList.add('on', 'in', 'title') }
    const warmBanner = Object.assign(document.createElement('div'), { className: 'oth-map-unlock', innerHTML: '<b>Valley</b><span>Region unlocked</span><em>+0 ◆</em>' })
    document.body.appendChild(warmBanner)
    // (THE WHOLE SCENE HIDDEN while it's warmed — 2026-11-28, the loading pass: shown, the main camera drew every
    //  mesh the warm hadn't reached yet and each made its pipeline the blocking way — 56 of them, a GPU queue of ~9 s
    //  that froze the first frames. Hidden, all of them are compiled off the thread, in parallel; shown once done.)
    scene.visible = false
    // (ONLY WHAT WILL BE SEEN at the start: the hidden — interiors, effects, the things not out yet — warmed after,
    //  in the background; ~180 pipelines from 4.5 MB of shader code, 3–6 s each for the big ones on a cold cache)
    // (WebGL2 — the phones — warms ALL of it: there a hidden thing warmed later links its program on the main thread
    //  — the car's cabin, its damage parts: 0.5–1.8 s each, in play. WebGPU compiles those off the thread.)
    // (… and since 2026-12-20 WebGL2 too — the user: "only load needed things … the rest in the background; the same for the
    //  weather and the time of day": the rain's, the night's, the cabin's warmed after, in play; ?warmall=1 as before)
    GFX.warm.onlyVisible = renderer.backend === 'webgpu' || q.get('warmall') !== '1'
    // (the hidden meshes' buffers: 200 ms a frame when ALL was warmed; only what's seen — a little a frame, the rest in play)
    GFX.warm.hiddenMs = GFX.warm.onlyVisible ? 4 : 200
    const warmCap = Number(q.get('warmcap') ?? 5)
    if (gateOpened) audio.prepare()   // (while the shaders compile off the thread: at the first frame of play it was ~100 ms of one)
    let t0 = performance.now()
    // (?warmlog=1: the warm's counts each frame — window.__warmLog)
    const warmLog: number[][] | null = q.get('warmlog') === '1' ? ((window as unknown as { __warmLog: number[][] }).__warmLog = []) : null
    // THEN THE HIDDEN, HERE TOO (2026-12-23 — the user, in CrazyGames' Preview: "fps drop at start but it gets smooth after"):
    // the rain's, the night's, the cabin's, the damage's ~36 programs were linked one a frame from the first frame of play —
    // two seconds of 25–110 ms frames on a first visit, the houses' near models landing on top (_start: 27 slow frames in
    // the first 3 s, 7 with them made before it). Off the thread, all at once, HID_WARM ms at most (~1 s of a first load on
    // this laptop); what a slow machine hasn't made by then goes on in play as before. ?hidwarm=0: none here.
    const HID_WARM = Number(q.get('hidwarm') ?? 2500)
    let hidAt = 0
    let p0 = 0
    await new Promise<void>((res) => {
      let n = 0, heldAt = 0
      const tick = () => {
        // (HELD WHILE THE MENUS' GARAGE IS UP — 2026-12-04: GARAGE pressed on the title while this loads opens the room
        //  the moment it's ready (warmMenuStage, before this warm-up); while it's up frame() draws only its scene, the
        //  world is never synced, nothing is queued — the counts read 0 and the warm-up ended having warmed nothing:
        //  the first world frame after (Esc, PLAY) made ~60 shaders on the main thread, 0.9–5 s (titleload.mjs). Held
        //  till it shuts, its time not counted, the counts read afresh.)
        if (menuStage) { heldAt ||= performance.now(); n = 0; requestAnimationFrame(tick); return }
        if (heldAt) { const d = performance.now() - heldAt; t0 += d; if (hidAt) hidAt += d; heldAt = 0 }
        n++
        // (only what's seen: the hidden aren't waited for — made in play, a few ms a frame)
        const left = GFX.warm.pending + (GFX.warm.onlyVisible ? 0 : GFX.warm.hidden) + GFX.warm.inflight
        if (warmLog) warmLog.push([Math.round(performance.now() - t0), GFX.warm.pending, GFX.warm.hidden, GFX.warm.inflight, GFX.warm.count])
        p0 = Math.max(p0, left)
        if (p0 > 0) loading(0.85 + 0.15 * (1 - left / p0))
        // (shown once all are made — or after WARM_CAP s: what's still compiling then is drawn the moment it's ready,
        //  never waited on — scene.ts skips a draw whose pipeline is compiling; ?warmcap= s, 0: wait for all)
        const cap = !hidAt && warmCap > 0 && GFX.warm.pending + (GFX.warm.onlyVisible ? 0 : GFX.warm.hidden) + GFX.warm.needed === 0 && performance.now() - t0 > warmCap * 1000
        if ((n > 3 && left === 0 && GFX.warm.count === 0) || cap || (hidAt && performance.now() - hidAt > HID_WARM) || performance.now() - t0 > 25000) {
          if (hidAt || !GFX.warm.onlyVisible || !(HID_WARM > 0) || renderer.backend === 'webgpu' || performance.now() - t0 > 25000) { res(); return }
          // (what's seen is made: now the hidden)
          hidAt = performance.now(); n = 0
          GFX.warm.onlyVisible = false
          GFX.warm.hiddenMs = 30
        }
        requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    })
    performance.mark('oth:warm-shaders')
    await chartJob   // (the map's overlay warmed too — it opened when its chart was done)
    performance.mark('oth:warm-done')
    reports()
    loadingStop()
    // (the hidden — the rain's, the night's, the cabin's — warmed only once the game is shown: below, at oth:shown;
    //  begun here, their links made the first frames long and the wait for 20 steady ones ~2 s — 2026-12-20)
    if (hidAt) { GFX.warm.onlyVisible = true; GFX.warm.hiddenMs = 4 }   // (any left: from oth:shown on, as before)
    if (!GFX.warm.onlyVisible) { GFX.warm.hiddenMs = null; GFX.warm.catchUp = false }
    scene.visible = true
    GFX.warm.perFrame = 1
    // (a few frames more for the overlays, then down)
    // (long enough for each to come and go as in play: the toast's 0.35 s each way, the coins' 1.4 s pop, the banner's)
    // (long enough for the toast to come and go once — 0.35 s each way; the pop and the banner start their programs at once)
    //  (… counted from when they were put up, at the warm-up's start: it has usually run longer than that — 2026-12-06,
    //  the load: 0.7 s waited after it every time for nothing; and with PLAY pressed already not waited on at all — 2026-12-22)
    const upFor = performance.now() - (performance.getEntriesByName('oth:warm-start').at(-1)?.startTime ?? performance.now())
    if (warmUi && !chartLate && upFor < 700) await new Promise<void>((res) => setTimeout(res, 700 - upFor))
    if (mapView.isOpen) mapView.toggle()
    cineEl.classList.remove('on', 'in', 'title')
    warmBanner.remove()
    // (the device's details and what's known at once of the real headlights — LampShadow.ts; their test, if it's due,
    //  in play: below, at oth:shown)
    lampShadow.decide(tier.name)
    // (the cover itself stays up till the game's first view is decided — below, after the film's black is over the
    //  world: taken down here, the game was SEEN for the frames between — 0.1 s of it, then the film; 2026-12-10, the
    //  user: "it blinks the game first, then starts the video" — filmstart.mjs)
  }
  // PLAY PRESSED (behind the title): what was chosen on the title taken — where the journey starts, its car, its
  // settings, the co-op world — before the first frames below
  if (titleGate) {
    status.textContent = `Loading ${WORLDS[startId].name} · ready… 100%`
    await titleGate
    performance.mark('oth:play')
    behindTitle = false
    takeInvites()
    coopWorld = coopRequested()
    const st = loadSettings(), was = settingsAtLoad
    // (Quality, anti-aliasing, damage, the rain changed on the title: the world is built differently — the page again,
    //  straight in, as APPLY & RESTART does)
    if (st.quality !== was.quality || st.antialias !== was.antialias || st.damage !== was.damage || st.rain !== was.rain) {
      reloadFor('a setting changed on the title')
      try { sessionStorage.setItem('overhill.direct', '1') } catch { /* private mode: the title again */ }
      location.reload()
      await new Promise<void>(() => {})
    }
    saved = continueRequested() && !coopWorld ? loadProgress() : null
    requestContinue(false)
    // (the time under the title isn't the journey's)
    playSeconds = saved?.playSeconds ?? 0
    travelled = saved?.travelled ?? 0
    for (const k of ['gearbox', 'aids', 'offroadAssist', 'paints', 'sound', 'announcer', 'fpsOverlay', 'resolution', 'autoGrass', 'fpsCap', 'companion', 'bot', 'events', 'flightAids'] as const) {
      if (JSON.stringify(st[k]) !== JSON.stringify(was[k])) applySettings(st, k)
    }
    if (coopWorld) setCompanion(null)
    // (the title's GARAGE pays from the saved journal — cars, upgrades, paints, kits bought there: ours, loaded at boot,
    //  taken again, else the first keepJournal() wrote the old one back over them and the car ran on its old sheet)
    if (saving) {
      Object.assign(journal, loadJournal())
      readouts.coins(journal.coins, 0)
      readouts.kits(journal.kits ?? 0)
      readouts.cans(journal.cans ?? 0)
      readouts.chutes(journal.chutes ?? 0)
    }
    // (the cars left damaged when the journey was saved — the car built behind the title was built whole: its own
    //  damage put on it now, the others' when they're next driven)
    //  (2026-12-10: the player's own list — a co-op game's too: a car wrecked yesterday is wrecked today)
    if (saving) {
      // (the tanks as kept — a NEW GAME's erased: every car full)
      for (const k of Object.keys(fuelLevels)) delete fuelLevels[k]
      Object.assign(fuelLevels, loadFuel())
      if (car.id) car.fuel = car.fuelOf(car.id)
      car.keepLogs(loadDamage() ?? saved?.damage)
      const mine = car.id ? car.dented.get(car.id) : undefined
      if (mine && car.damage && !('meshes' in mine)) { car.damage.replay(mine); car.dented.delete(car.id) }
    }
    performance.mark('oth:play-settings')
    // (a journey kept, or a friend's session: no choosing — the whole car)
    if (picking && (coopWorld || saved)) picking = false
    if (picking) car.retune()
    else if (st.car !== car.id) await applyRide('car', st.car)
    else if (car.outside) await car.setCar(car.id)
    else car.retune()
    performance.mark('oth:play-ride')
    // CONTINUE: back where the journey was saved, at its hour, its camp pitched
    if (saved && saved.map === map.meta.id) {
      car.placeAt(saved.x, saved.z, saved.heading)
      lastPos.copy(car.pos)
      if (!q.has('hour')) atmos.hour = saved.hour
      Object.assign(camps, saved.camps ?? {}, saved.camp && saved.map ? { [saved.map]: saved.camp } : {})
      myCamp = camps[world.id] ?? null
      if (myCamp) pitchCamp(myCamp)
      // (a frame for the car to stand and the sun to move: the camera put behind it, and the land's shadow — baked
      //  again for the new hour — waited for below)
      await new Promise<void>((res) => requestAnimationFrame(() => requestAnimationFrame(() => res())))
      chase.snap()
      if (shadow.baking) shadowReady = false
    }
    audio.release()
    performance.mark('oth:play-placed')
    await joinCoop()
    performance.mark('oth:play-coop')
  }
  // THE GPS's ROAD GRAPH made behind the loading (Nav.ts RoadGraph.of — built once per map, every track, road and narrow
  // way of the country and their junctions): made when first asked, it was the objective's first route, mid-drive —
  // with the obstacles below, a second's stall on a phone (2026-12-05, waytour.mjs)
  { const t0 = performance.now(); RoadGraph.of(world.map.meta); performance.measure('oth:roadgraph', { start: t0 }) }
  // THE FIRST FRAMES BEHIND THE LOADING TOO (2026-11-28, the smoothness pass): the terrain's shadow baked and the
  // pipelines the view makes as it first draws — a GPU stall of up to 10 s. The valley's map shrunk, the loading ended
  // before it, and the game stood frozen on screen that long (scripts: gapcmp — the old build hid it, loading 9 s
  // longer). Held till the shadow is in and 20 frames in a row come under 60 ms (30 s at most).
  // THE OUTLAND'S WOODS ROUND YOU FIRST (2026-12-05 — the user: "i click continue … it put me the place i left off …
  // see nothing is there, no tree nothing"; 2026-12-06: "wherever the user is … start from there"): they're placed a
  // TILE at a time, nearest the player first (World.outlandJob). The tiles within 800 m of where the game starts are
  // placed HERE, behind the loading, 40 ms a frame (`?obudget0=`) — none in most of the valley, a few out there — the
  // rest after PLAY a few ms a frame, nearest first (and what's in view before what's behind).
  const outlandFocus = () => {
    if (filmFocus) return { x: filmFocus.x, z: filmFocus.z, dx: 0, dz: 0 }
    const p = ride.pos, d = camera.getWorldDirection(outlandDir)
    return { x: p.x, z: p.z, dx: d.x, dz: d.z }
  }
  // (each tile's trunks into the physics' grid, and the GPS's way round them once it has gathered — Nav.adopt below)
  const outlandTile = (first: number, count: number) => {
    physics.trunksDirty()
    const o = guide.gathered, d = world.trees.data
    if (o && gpsFrom <= first) for (let i = first; i < count; i++) o.add(d[i * TREE_STRIDE], d[i * TREE_STRIDE + 2], 0.6)
  }
  let gpsFrom = Infinity
  { const job = world.outlandJob
    if (job) {
      const t0 = performance.now(), p = ride.pos
      if (Math.abs(p.x) > world.map.half - 600 || Math.abs(p.z) > world.map.half - 600) status.textContent = 'Getting the outland ready…'
      await job(num('obudget0', 40), () => new Promise<void>((r) => requestAnimationFrame(() => r())), { focus: outlandFocus, within: num('onear', 800), onTile: outlandTile })
      performance.measure('oth:outland-early', { start: t0 })
    }
  }
  // THE OPENING FILM made the moment a new game's start is known (2026-12-10 — the user: "start the video just after the
  // loading — it showed the car, then 2 s later the video"): its black first frame over the world from PLAY on, held
  // there (and the dawn shot's ground streaming in) while the valley gets ready below; its clock from then
  async function beginFilm(sp: NonNullable<(typeof START_SPOTS)[string]['spawn']>): Promise<void> {
    const { Intro: IntroFilm } = await import('./Intro')
    if (saving) try { store.setItem('oth.intro', 'seen') } catch { /* (not kept) */ }
    // (the game's music held through it — the film has its own score — and not fetched till then: Audio.musicHold)
    audio.musicHold(true)
    // (ITS WEATHER the film's own: clear — its one shower its own shot —, the game's given back after; a pinned
    //  ?weather= kept)
    if (!wq) { filmWeather = atmos.weather; atmos.weather = 'clear'; atmos.settleWeather() }
    film = new IntroFilm({
      camera, scene, atmos, map: world.map,
      setHour: (h) => { atmos.hour = h },
      hourTo: q.has('hour') ? atmos.hour : sp.hour,
      setFov: (f) => { cineFov = f },
      cine: (on) => { document.body.classList.toggle('oth-cine-on', on); document.body.classList.toggle('oth-film', on) },
      handoff: () => {
        // (play's first frame: the held view as the chase camera will draw it)
        chase.hold(sp.orbit, sp.pitch, sp.dist)
        chase.update(1 / 60)
        const pos = camera.position.clone(), dir = camera.getWorldDirection(new GFX.Vector3())
        return { pos, look: pos.clone().addScaledVector(dir, pos.distanceTo(car.pos)) }
      },
      focus: (p) => { filmFocus = p },
      drive: filmDrive(),
      expose: (k) => { renderer.toneMappingExposure = FILM_EXP * k },
      // (the shower: at once, under the black between two shots — and gone the same way)
      rain: (on) => { if (wq || (atmos.weather === 'rain') === on) return; atmos.weather = on ? 'rain' : 'clear'; atmos.settleWeather() },
      // (THE PLANE: a copy of the Kestrel, made the first time it's asked for — once ours has loaded)
      plane: {
        pose: (pp, pq, dt) => {
          if (!filmPlane) { filmPlane = plane.ready ? plane.copy() : null; if (!filmPlane) return false; scene.add(filmPlane.root); filmPlane.damage(0) }
          const R = filmPlane.root
          R.visible = true; R.position.copy(pp); R.quaternion.copy(pq); R.updateMatrixWorld(true)
          filmPlane.flying(true, dt)
          return true
        },
        hide: () => { if (filmPlane) filmPlane.root.visible = false },
      },
      score: () => audio.score(),
      done: () => {
        // (the game's music back 1.5 s AFTER gameplayStart — its 2 MB track fetched at that same moment was counted in
        //  CrazyGames' initial download; it fades in over 6 s from silence, so nothing heard changes)
        setTimeout(() => audio.musicHold(false), 1500)
        if (filmSeat === 1) { filmSeat = 0; seatDriver() }
        filmFpp = false
        if (filmCar) { scene.remove(filmCar.root, filmCar.shadow); filmCar.dispose(); filmCar = null }
        for (const f of filmFriends) { scene.remove(f.root, f.shadow); f.dispose() }
        for (const d of filmDrivers) { d.hide(); d.root.removeFromParent(); d.shadowMesh.removeFromParent() }
        filmDrivers = []
        filmFriends = []; filmFriendOn.fill(false)
        winch.filmLine(null)
        if (filmPlane) { filmPlane.root.removeFromParent(); filmPlane.gone(); filmPlane = null }
        if (filmWeather) { if (atmos.weather === 'rain') { atmos.weather = 'clear'; atmos.settleWeather() } atmos.weather = filmWeather; filmWeather = null }
        filmCarOn = false
        film = null
        camHold = null
        chase.hold(sp.orbit, sp.pitch, sp.dist)
        dailyFirst(() => { if (tourDue() && !startTutorial()) { startTour(); firstSteps() } })
        gameplayStart()
      },
    })
    const f = film
    // (HELD on its first frame — black — till the valley is ready: then its clock runs)
    camHold = (dt) => {
      filmFpp = false
      if (filmPaused) f.seek(f.t); else if (filmHeld) f.seek(0); else f.update(dt)
      // (the driver in the film's car, posed AFTER it — he was drawn where its seat stood a frame before; from his
      //  eyes: done already, for the camera — `eye`)
      if (filmCar && filmCarOn && filmSeat === 1 && !filmFpp) { filmCar.root.updateMatrixWorld(true); hero.update(0) }
    }
  }
  /** THE DRIVE HOME's way (Intro.ts): up to the car's place from ~55–65 m off (2026-12-10 — the user: "the car driving
   *  in the last part is too fast, make it slow": it was 110–140 m in the same seconds, 42–53 km/h up a hillside; now
   *  21–25 km/h, a climb's pace — ?introfast=1 the long way), along a curve that arrives on its heading — of 64 tried
   *  (32 ways in, two lengths) the one that keeps 3.6 m from every trunk and clear of the boulders and the water, with
   *  the gentlest grade and roll; a longer way only if no short one is clear; its car the player's own, posed by the
   *  film. None found (or ?introdrive=0): the film glides in instead. */
  const FILM_HILL = [239, -653]
  /** (the film opens the lens in its rain — Intro.ts `expose`: × the game's own exposure, put back after) */
  const FILM_EXP = renderer.toneMappingExposure
  function filmDrive(): IntroHost['drive'] {
    if (!car.sim || !car.id || q.get('introdrive') === '0') return undefined
    const map = world.map, E0 = car.root.position.clone(), hd = car.sim.heading, fx = -Math.sin(hd), fz = -Math.cos(hd)
    const near: [number, number, number][] = [], d = world.trees.data
    for (let i = 0; i < world.trees.count; i++) { const o = i * TREE_STRIDE, x = d[o], z = d[o + 2]; if ((x - E0.x) ** 2 + (z - E0.z) ** 2 < 330 * 330) near.push([x, z, 3.6]) }
    for (const r of world.rocks.all) if ((r.x - E0.x) ** 2 + (r.z - E0.z) ** 2 < 330 * 330) near.push([r.x, r.z, r.s * 1.1 + 1.8])
    let best: GFX.Vector3[] | null = null, bestScore = Infinity
    for (const lens of q.get('introfast') === '1' ? [[110, 140]] : [[55, 65], [80, 95], [110, 140]]) { if (best) break; for (const L of lens) for (let k = 0; k < 32; k++) {
      const a = (k / 32) * Math.PI * 2, sx = E0.x + Math.cos(a) * L, sz = E0.z + Math.sin(a) * L
      const ex = E0.x - sx, ez = E0.z - sz, el = Math.hypot(ex, ez)
      const p1 = [sx + (ex / el) * L * 0.3, sz + (ez / el) * L * 0.3], p2 = [E0.x - fx * L * 0.4, E0.z - fz * L * 0.4]
      const n = Math.ceil(L / 2), pts: GFX.Vector3[] = []
      let ok = true, grade = 0, roll = 0
      for (let i = 0; i <= n && ok; i++) {
        const u = i / n, w0 = (1 - u) ** 3, w1 = 3 * u * (1 - u) ** 2, w2 = 3 * u * u * (1 - u), w3 = u ** 3
        const x = w0 * sx + w1 * p1[0] + w2 * p2[0] + w3 * E0.x, z = w0 * sz + w1 * p1[1] + w2 * p2[1] + w3 * E0.z
        if (map.waterAt(x, z) !== null || Math.max(Math.abs(x), Math.abs(z)) > map.play - 100) { ok = false; break }
        for (const [ox, oz, r] of near) if ((ox - x) ** 2 + (oz - z) ** 2 < r * r) { ok = false; break }
        const p = new GFX.Vector3(x, map.height(x, z), z)
        // (the grade over 8 m and the roll across the car — the outcrops' ledges, 0.45 m each, aren't the hill's slope)
        if (pts.length >= 4) {
          const b = pts[pts.length - 4], s = Math.hypot(p.x - b.x, p.z - b.z) || 1, tx = (p.x - b.x) / s, tz = (p.z - b.z) / s
          grade = Math.max(grade, Math.abs(p.y - b.y) / s)
          roll = Math.max(roll, Math.abs(map.height(x - tz * 2, z + tx * 2) - map.height(x + tz * 2, z - tx * 2)) / 4)
        }
        pts.push(p)
      }
      // (a hill climb — the knoll is steep: up to ~32° over 8 m, ~23° across the car)
      if (!ok || grade > 0.62 || roll > 0.42) continue
      const score = grade + 0.8 * roll
      if (score < bestScore) { bestScore = score; best = pts }
    } }
    // THE ISLAND'S ROAD to its top (isle.ts — the east road, then the climb up Lookout Peak) and THE HILL ROAD of the
    // rain drive: the ways of the film's other drives. The hill road: the track along the hillside north of Hidden
    // Falls, from FILM_HILL on DOWN it — golden grass on the bank, the valley and its lake far below ahead (of every
    // track's every 44 m, the open ones looked at: introshots.mjs)
    const onGround = (L: readonly (readonly number[])[]) => L.map(([x, z]) => new GFX.Vector3(x, map.height(x, z), z))
    const I = q.get('isle') !== '0' && map.meta.id === 'valley' ? isleOf(map.meta.id) : null
    let isle: GFX.Vector3[] | null = null
    if (I) { const W = isleWayUp(I); if (W.length > 20) isle = onGround(W) }
    let hill: GFX.Vector3[] | null = null
    if (map.meta.id === 'valley') {
      let bd = 30 * 30, bl: number[][] | null = null, bi = 0
      for (const L of map.meta.trails?.lines ?? []) L.forEach((v, i) => { const d = (v[0] - FILM_HILL[0]) ** 2 + (v[1] - FILM_HILL[1]) ** 2; if (d < bd) { bd = d; bl = L; bi = i } })
      if (bl) {
        const L = bl as number[][], at = (i: number) => { const v = L[Math.max(0, Math.min(L.length - 1, i))]; return map.height(v[0], v[1]) }
        const W = at(bi + 12) <= at(bi - 12) ? L.slice(bi) : L.slice(0, bi + 1).reverse()
        if (W.length > 30) hill = onGround(W.slice(0, 80))
      }
    }
    const rc = new RemoteCar(map, atmos, shadow, env.farGrid)
    rc.wipersOn = true
    filmCar = rc
    scene.add(rc.root, rc.shadow)
    void rc.setCar(car.id, car.paint ?? factoryPaint(car.id))
    // THE FRIENDS (the film's co-op shots — the convoy over to the island, the hill climb, the king of the hill, the
    // tow): three OTHER vehicles, each in its factory colour (2026-12-10 — the user: "you are showing multiple users but
    // need to show them with different vehicles"; they were the player's own car in other paints) — a long pickup (the
    // one towed), a small V8, a white diesel; not the one the player drives. Fetched now, behind the film's first
    // shots — they're first seen 24 s in —, ~0.6 MB each; let go with the film (`done`).
    filmFriends = ['fortyfive', 'bronc', 'seventy', 'eightyeight'].filter((id) => id !== car.id).slice(0, 3).map((id) => {
      const f = new RemoteCar(map, atmos, shadow, env.farGrid)
      scene.add(f.root, f.shadow)
      // (one that fails to load is simply not in the shots)
      f.setCar(id, factoryPaint(id)).catch(() => {})
      return f
    })
    // (the character's file is the hero's, already in — Character.load's bytes shared: nothing more fetched)
    filmDrivers = filmFriends.map((_, i) => {
      const d = new Character(map, physics, atmos, shadow, env.farGrid)
      void d.load(charUrl).then(() => {
        if (!filmDrivers.includes(d)) return
        d.tint(FILM_JACKETS[i % FILM_JACKETS.length])
        d.hide()
        scene.add(d.root, d.shadowMesh)
      }).catch(() => {})
      return d
    })
    const tip = new GFX.Quaternion(), lo = new GFX.Vector3(), inv = new GFX.Quaternion()
    return {
      path: best, isle, hill, car: rc,
      others: {
        n: filmFriends.length,
        // (the film poses each at OUR car's height over the ground: another model stands on its own wheels — its
        //  hubs and tyres not ours —, moved along its own up by the difference)
        pose: (i, p, q4, speed, dt) => {
          const f = filmFriends[i]
          if (!f?.model || !rc.model) return
          filmFriendOn[i] = true
          const stand = (m: NonNullable<RemoteCar['model']>) => m.wheelRadius - m.wheelPos[0][1], d = stand(f.model) - stand(rc.model)
          const [x, y, z, w] = q4
          f.pose([p[0] + 2 * (x * y - w * z) * d, p[1] + (1 - 2 * (x * x + z * z)) * d, p[2] + 2 * (y * z + w * x) * d], q4, speed, dt)
          // (his driver at the wheel, posed after the car)
          const dr = filmDrivers[i]
          if (dr?.loaded) {
            if (!dr.sittingIn(f.root)) { const pl = f.driverPlace(); if (pl) dr.sitIn(f.root, pl.hips, pl.hands) }
            if (dr.seated) { f.root.updateMatrixWorld(true); dr.update(dt) }
          }
        },
        none: () => { filmFriendOn.fill(false) },
      },
      // (the tow: friend i's line out to our rear hitch — drawn now, the two just posed)
      rope: (i) => { const f = i >= 0 ? filmFriends[i] : null; winch.filmLine(f?.model && rc.model ? { root: f.root, dims: f.model, name: '' } : null, rc.model ? { root: rc.root, dims: rc.model, name: '' } : null) },
      // (the real car's pose read as the drive starts — settled on its wheels by then)
      end: () => ({ p: car.root.position.clone(), q: car.root.quaternion.clone(), lift: car.root.position.y - map.height(car.root.position.x, car.root.position.z) }),
      // (which is drawn — and the driver with it: in the film's car while it shows, back in the real one after)
      show: (on, real) => {
        filmCarOn = on; filmReal = real
        if (on && filmSeat !== 1) { const pl = rc.driverPlace(); if (pl) { hero.sitIn(rc.root, pl.hips, pl.hands); filmSeat = 1 } }
        else if (!on && filmSeat === 1) { filmSeat = 0; seatDriver() }
      },
      // (FROM THE DRIVER'S EYES — as play's first person: his head's place under the roof lining, the view tipped down
      //  to the wheel and the dials; he's posed here, after the car)
      eye: (pos, quat) => {
        if (filmSeat !== 1 || !rc.model) return false
        rc.root.updateMatrixWorld(true)
        hero.update(0)
        hero.headWorld(pos)
        if (!rc.model.body.boundingBox) rc.model.body.computeBoundingBox()
        inv.copy(rc.root.quaternion).invert()
        lo.copy(pos).sub(rc.root.position).applyQuaternion(inv)
        lo.y = Math.min(lo.y, rc.model.body.boundingBox!.max.y - 0.2)
        pos.copy(lo).applyQuaternion(rc.root.quaternion).add(rc.root.position)
        quat.copy(rc.root.quaternion).multiply(tip.setFromAxisAngle(RIGHT, -FPP_TILT))
        filmFpp = true
        return true
      },
      // (the rain drive: wet through at once, the blades sweeping, its lamps lit)
      wet: (on) => { rc.wipers = on; rc.lit = on; if (on) rc.rain.settle() },
    }
  }
  // THE START'S THREE CARS (StartPick.ts — 2026-12-27): the middle one our own car, its outside only; the other two drawn as
  // another player's; the camera the chooser's. One taken: its whole model ours, where it stood; the others gone
  function beginPick(sp: NonNullable<(typeof START_SPOTS)[string]['spawn']>): void {
    const base = START_SPOTS[world.map.meta.id]?.base
    if (!base) { picking = false; void car.setCar(car.id); return }
    const others = PICK_CARS.map((id) => {
      if (id === car.id) return null
      const rc = new RemoteCar(map, atmos, shadow, env.farGrid)
      scene.add(rc.root, rc.shadow)
      rc.setCar(id, factoryPaint(id), true).catch((e) => console.warn('the start\'s cars', e))
      return rc
    })
    pickCars = others.filter((rc) => !!rc)
    const pick = (startPick = new StartPick({
      camera, base, height: (x, z) => map.height(x, z),
      half: (k) => (others[k] ? others[k]!.model?.half : car.model?.half) ?? null,
      paused: () => !!pause, tick: () => audio.tick(),
      ready: (id) => { void loadVehicle(id).catch(() => { /* (taken: tried again, and said) */ }) },
      take: async (_k, id, _at, onProgress) => {
        // (NOTHING ELSE BEHIND IT — 2026-12-29: a player waits on this one; the woods, the chart, the GPS go on after)
        holdTurns(true); bakeHurry(true)
        try {
          await loadVehicle(id, onProgress)
          await pick.dark()
          car.paint = null
          await car.setCar(id)
        } finally { holdTurns(false); bakeHurry(false) }
        for (const rc of pickCars) { scene.remove(rc.root, rc.shadow); rc.dispose() }
        pickCars = []
        // (under the black: set at the yard's middle, facing its way out — start.ts spawn; the cars faced the camera)
        car.placeAt(sp.x, sp.z, sp.heading)
        lastPos.copy(car.pos)
        // (THEIRS from here: the others are the garage's to sell — journal.ts `owns`)
        journal.starter = id; keepJournal()
        if (saving) { const st = loadSettings(); st.car = id as Settings['car']; st.ride = 'car'; saveSettings(st) }
        return true
      },
      done: () => {
        startPick = null; picking = false; camHold = null
        document.body.classList.remove('oth-cine-on')
        hero.root.visible = true
        holdCar('pick', false)
        releaseVehicles(1)
        chase.hold(sp.orbit, sp.pitch, sp.dist)
        dailyFirst(() => { if (tourDue() && !startTutorial()) { startTour(); firstSteps() } })
        save()
      },
    }))
    document.body.classList.add('oth-cine-on')
    { const s = pick.slots[PICK_CARS.indexOf(car.id as (typeof PICK_CARS)[number])] ?? pick.slots[1]; car.placeAt(s.x, s.z, s.heading) }
    holdCar('pick', true)
    const q4: [number, number, number, number] = [0, 0, 0, 1]
    camHold = (dt) => {
      hero.root.visible = false
      others.forEach((rc, k) => {
        if (!rc?.model) return
        const s = pick.slots[k]
        q4[1] = Math.sin(s.heading / 2); q4[3] = Math.cos(s.heading / 2)
        rc.pose([s.x, map.height(s.x, s.z), s.z], q4, 0, dt)
      })
      pick.update(dt)
    }
    camHold(0)
  }
  // A NEW GAME's FIRST VIEW (start.ts spawn — 2026-12-09, the user's screenshot: "the exact view, the sunlight and
  // all"): the car on the ridge's knoll, the hour put back to the spawn's (the clock ran under the title), the chase
  // camera off the car's side as in the picture — held there till the player drives or turns it (ChaseCam.hold)
  {
    const sp = START_SPOTS[world.map.meta.id]?.spawn
    // (… a CONTINUED game still standing there too — 2026-12-11, the user: "when the game starts we show a zoomed-in
    //  car's back first … show the normal start": a journey saved before the car drove off opened on the chase view
    //  behind it; its own hour kept)
    if (sp && !coopWorld && !q.has('x') && !q.has('at') && car.sim && !onFoot && !flying && Math.hypot(car.pos.x - sp.x, car.pos.z - sp.z) < 6) {
      if (!q.has('hour') && !saved) { atmos.hour = sp.hour; if (shadow.baking) shadowReady = false }
      chase.hold(sp.orbit, sp.pitch, sp.dist)
      // (THE OPENING FILM first — Intro.ts: a new solo game's, once — kept as seen the moment it starts, so a game left
      //  before its first save doesn't play it again; a NEW GAME erases the mark (save.ts); not a harness's ?save=0
      //  run unless ?intro=1)
      if (picking) beginPick(sp)
      let seen = false
      try { seen = store.getItem('oth.intro') === 'seen' } catch { /* (none) */ }
      // (OFF for players — features.ts FILM_ON, 2026-12-10: CrazyGames wants play at once; ?intro=1 a test's, the benchmark's)
      if (FILM_ON && !picking && !saved && ((saving && !seen) || q.get('intro') === '1') && q.get('intro') !== '0') await beginFilm(sp)
    }
  }
  // (the loading's black cover down only now: the film's own black is up, or there is none and the game is to be seen)
  warmCover?.remove()
  warmCover = null
  // (the game's music now — after a film, held till its end: Audio.musicStart; without one, 1.5 s after gameplayStart
  //  below — its 1.9 MB was counted in CrazyGames' initial download; it fades in over 6 s, so nothing heard changes)
  if (film) audio.musicStart()
  status.textContent = 'Getting the valley ready…'
  performance.mark('oth:overlays-done')
  await new Promise<void>((res) => {
    const t0 = performance.now()
    let lastT = t0, good = 0, n = 0
    const t = () => {
      const now = performance.now()
      good = now - lastT < 60 ? good + 1 : 0
      lastT = now
      n++
      // (20 steady frames — or, 2026-12-22, four drawn: a slow CPU's frames are never "steady", and the
      //  wait was ~2 s of its load; the first frames' own work is done in the first few)
      if ((shadowReady && (good >= 20 || n >= 4)) || now - t0 > 30000) res(); else requestAnimationFrame(t)
    }
    requestAnimationFrame(t)
  })
  status.remove()
  performance.mark('oth:shown')
  loadSteps = 0
  // (now what's hidden is warmed, a little a frame: the rain's, the night's, the cabin's, the damage's — gfx/scene.ts)
  GFX.warm.onlyVisible = false
  GFX.warm.hiddenMs = null
  GFX.warm.catchUp = false
  // (THE REAL HEADLIGHTS' TEST, if due — LampShadow.background, in plain play only: 45 s in, 4 till 2026-12-23 — its 15
  //  programs and its frames without the limit were a first visit's stutter at 6–8 s; the painted beams till it's known)
  setTimeout(() => void lampShadow.background(() => renderer.render(scene, camera), () => !pause && !garage && !film && !menuStage && !mapView.isOpen, () => cpuMs), num('lampwait', 45000))
  reports()
  dispatchEvent(new Event('overhill:started')) // (the title screen closes)
  // (IN PLAY: a car's model loaded from now on — the wrecker, a friend's — is baked a few ms a frame: loadModels breath)
  bakeHurry(false)
  bakeGently(true)
  playOn()   // (… and every such job takes turns: breath.ts playTurn)
  // (the outland's part of the map painted from now on — Chart.farGo: not while the world was still building)
  playStarted = true
  chart.farGo = true
  // THE GPS's OBSTACLES gathered ahead (Nav.adopt): the valley's trunks 20 000 a frame, then the boulders and the places —
  // planned with as they fill; the outland's trunks join them below once its woods are placed
  // (… every tree placed so far — the outland's tiles round the start too; those placed after: outlandTile)
  { const o = new Obstacles(), w = world, end = w.trees.count
    guide.adopt(o)
    gpsFrom = end
    const frame = async () => { await playTurn() }
    void (async () => {
      for (let i = 0; i < end; i++) {
        const d = w.trees.data
        o.add(d[i * TREE_STRIDE], d[i * TREE_STRIDE + 2], 0.6)
        if (i % 4000 === 3999) await frame()
      }
      await frame()
      obstacleRest(w, o)
    })() }
  // THE REST OF THE OUTLAND'S WOODS AND BUSHES placed now (World.outlandJob — kept out of the load): a few ms a frame
  // (?obudget=ms), a tile at a time, nearest you first
  { const job = world.outlandJob
    const frame = async () => { await playTurn() }
    if (job) void job(num('obudget', 3), frame, { focus: outlandFocus, onTile: outlandTile }).then(() => { outlandPlaced = true })
    else outlandPlaced = true }
  // WHAT'S MADE AFTER THE GAME IS SHOWN (World.late — the marsh's trees, the roadside fences): ?lbudget= ms a frame (3)
  { const late = world.late.splice(0), frame = async () => { await playTurn() }, budget = num('lbudget', 3)
    if (late.length) void (async () => {
      for (const j of late) {
        const t0 = performance.now()
        let s = performance.now()
        for (const _ of j.run) if (performance.now() - s > budget) { await frame(); s = performance.now() }
        j.done?.()
        performance.measure('oth:late ' + j.label, { start: t0 })
      }
      // (their solids into the physics' streamed grid — the marsh's trunks)
      physics.addPropColliders(world.props.colliders)
    })() }
  // THE TOUR the first time a game starts (Tour.ts — kept once played or skipped; not over a harness's ?save=0 run
  //  unless ?tour=1). How to play stays in the title's and the pause menu's.
  const tourDue = () => (saving || q.get('tour') === '1') && q.get('tour') !== '0' && Tour.due && regions.unlocked.size === 0
  // (a new game's first minute: the starter crates on the GPS's way, with the helper — Crates.starter; ?starters=0 none)
  const firstSteps = () => { const st = START_SPOTS[world.id]?.starters; if (st && q.get('starters') !== '0' && !coop) crates?.starter(st) }
  // THE OPENING FILM (Intro.ts — docs/PLAN_intro.md): a new solo game's ~46 s before play, ending in play's first view;
  // the tour and CrazyGames' gameplayStart after it (the player's in control then — loadingStop now: they're watching)
  // THE BENCHMARK (Bench.ts — ?benchmark=1, src/main.ts sets the rest: a fresh game, nothing saved, the film): the film
  // held on its black till START, then the film and a drive measured
  const benchQ = q.get('benchmark')
  if (benchQ === '1' || benchQ === 'gpu') {
    if (benchQ === 'gpu') renderer.gpuTime()
    const bench = new Bench({
      film: () => ({ on: !!film, t: film?.t ?? -1 }),
      startFilm: () => { filmHeld = false },
      rest: () => { benchRest = true },
      car: car as unknown as ConstructorParameters<typeof Bench>[0]['car'],
      ways: () => world.map.meta.trails.lines as [number, number][][],
      cpuMs: () => frameCpu,
      gpuMs: () => (benchQ === 'gpu' ? renderer.gpuTime().frame : undefined),
      grass: () => grassK,
      prepDrive: () => {
        if (atmos.weather !== 'clear') { atmos.weather = 'clear'; atmos.settleWeather() }
        car.damage?.repair()
      },
      info: () => ({
        gpu: gpuName() || 'unknown', renderer: renderer.backend, quality: tier.name,
        // (WebGPU draws 4× only: a 2× asked for is 4× there)
        antialias: tier.msaa ? `${renderer.backend === 'webgpu' ? 4 : tier.msaaSamples ?? 4}× MSAA` : 'off',
        screen: `${innerWidth}×${innerHeight} @${devicePixelRatio}`, drawn: `${renderer.domElement.width}×${renderer.domElement.height}`,
        grassThinning: adaptive ? 'auto' : 'off', cpuThreads: navigator.hardwareConcurrency ?? 0,
        memoryGB: (navigator as unknown as { deviceMemory?: number }).deviceMemory ?? 'n/a',
        mobile: isMobileDevice(), browser: navigator.userAgent.replace(/^Mozilla\/5\.0 /, ''),
      }),
    })
    loadingStop()
    bench.ready()
  } else if (film) {
    // (its clock from now — the player's watching: the load is over)
    filmHeld = false
    loadingStop()
  } else {
    // (the start's car first, the helper once it's taken — beginPick)
    if (!picking) dailyFirst(() => { if (tourDue() && !startTutorial()) { startTour(); firstSteps() } })
    // (CrazyGames: the player's in control — the initial download is measured to here)
    loadingStop()
    gameplayStart()
    setTimeout(() => audio.musicStart(), 1500)
  }

  // the shot harness
  ;(window as unknown as { __oth: unknown }).__oth = {
    get ready() { return shadowReady },
    /** (tutorial.mjs) the tutorial: its step, its card, Hank's line; the tower it teaches */
    get tutorial() { return tutorial?.step ?? null }, get tutTower() { return tutTower },
    tutJump: (re: string) => tutorial?.jump(new RegExp(re, 'i')) ?? false,
    hints,
    get tutMark() { return tutorial?.lesson()?.target ?? null },
    /** (introshots.mjs, introcheck.mjs) the opening film: on, its clock, a second of it drawn (seek), held (pause) */
    intro: { get on() { return !!film }, get t() { return film?.t ?? -1 }, seek: (t: number) => film?.seek(t), set paused(v: boolean) { filmPaused = v },
      /** the film's own car while it is the one drawn (the drive home) — where it is */
      get car() { return filmCar && filmCarOn ? filmCar.root.position.toArray() : null },
      /** (introcheck.mjs) its plane while it's drawn — where; its shower; from the driver's eyes; the blades sweeping */
      get plane() { return filmPlane?.root.visible ? filmPlane.root.position.toArray() : null },
      get rain() { return atmos.uniforms.uRain.value as number }, get fpp() { return filmFpp }, get wipers() { return !!filmCar?.wipers },
      /** the friends' cars drawn now — where each is; the tow line out */
      get friends() { return filmFriends.filter((_, i) => filmFriendOn[i]).map((f) => f.root.position.toArray()) }, get rope() { return winch.filmOut },
      /** (the friends' drivers: each one's head in his car's frame, against its roof — m) */
      get drivers() { return filmDrivers.map((d, i) => { const f = filmFriends[i]; if (!d.seated || !f.model) return null; const h = d.headWorld(new GFX.Vector3()).applyMatrix4(f.root.matrixWorld.clone().invert()); if (!f.model.body.boundingBox) f.model.body.computeBoundingBox(); return { id: f.id, head: h.toArray().map((v) => +v.toFixed(3)), roof: +f.model.body.boundingBox!.max.y.toFixed(3), seen: d.root.visible } }) },
      /** the lens's exposure × the game's own; the weather asked; the driver in the real car's seat */
      get exp() { return renderer.toneMappingExposure / FILM_EXP }, get weather() { return atmos.weather }, get seated() { return hero.sittingIn(car.root) } },
    /** (edgecheck.mjs) the map's edge — its line, what it shows now (Edge.state); the free camera */
    edge, fly,
    /** (behindtest.mjs) the hour, and the sound — off / suspended / running */
    get hour() { return atmos.hour },
    set hour(h: number) { atmos.hour = h },
    get sound() { return audio.state },
    /** (zstep.mjs) the camera's near plane held (null: the game's) */
    get nearHeld() { return nearHeld },
    set nearHeld(v: number | null) { nearHeld = v },
    tier: tier.name,
    /** (quality.ts) drawn the weak GPU's way — and the resolution share the adaptive resolution is at */
    weakGpu: !!tier.weakGpu,
    get dprScale() { return dprScale },
    /** the canvas's MSAA samples as drawn (1: none) */
    get samples() { return renderer.samples },
    get props() { return world.props },
    get birds() { return world.birds },
    get world() { return world },
    /** what coplanar.ts did over the builder's geometries: its time, the pairs held apart (docs/ZFIGHT.md) */
    get coplanar() { return { ...Builder.coplanar, cars: coplanarLog } },
    /** the outland's woods and bushes placed (World.outlandJob — after the game has begun; true when there's none) */
    get outlandPlaced() { return outlandPlaced },
    moto,
    /** On / off the motorbike. */
    ride: () => toggleRide(moto),
    hero,
    /** F: out of the vehicle / back in. */
    foot: () => pressF(),
    /** (Benches.ts) the seats, sitting */
    benches,
    /** the foot camera snapped behind him (a harness's walk: W then goes the way he faces) */
    footCam,
    /** (harnesses) the chase camera — turned round by `chase.turn(dx, dy)` (camplane.mjs) */
    chase,
    /** (harnesses) the mouse's turn (px), to whatever it turns now — the chase camera, the eyes in first person */
    lookBy,
    get onFoot() { return onFoot },
    /** what F would do now ("Get in", "Climb …", …) — the harnesses' look at the prompt */
    get actionNow() { return actionNow() },
    youPos: () => ({ x: ride.pos.x, y: ride.pos.y, z: ride.pos.z }),
    youHeading: () => ride.heading,
    get riding() { return riding },
    /** THE KESTREL (Plane.ts) — its sim, in it or not, boarded / left (scripts/harness/planetest.mjs) */
    plane,
    get flying() { return flying },
    /** (a cut-scene plays: getting in or out by a door's clip) */
    get cut() { return !!cut },
    /** (callcar.mjs) CALL VEHICLE: where the car would stand now (null: nowhere), and the call */
    callSpot: () => callSpot(), callVehicle: () => callVehicle(),
    // (a harness: in at once from wherever he is — `clip`: walked to the door and up the step, as F does)
    boardPlane: (clip = false) => { if (!flying) { if (!onFoot) getOut(); boardPlane(!clip) } },
    leavePlane: () => leavePlane(),
    /** (co-op) the session and the others as drawn (scripts/harness/coop.mjs) */
    get coop() { return coop },
    /** (co-op) a passenger in another's car: whose, which seat, getting in / sat / getting out (coopsession.mjs) */
    get passenger() { return passenger ? { to: passenger.to, seat: passenger.spot.seat, door: passenger.spot.door, phase: passenger.phase } : null },
    /** (co-op) the pause menu's ONLINE as it would show now */
    online: () => onlineInfo(),
    /** (co-op — DRIVE, coopborrow.mjs) another's car we drive, ours out with another, a passenger's ask; Y / N to it */
    get borrow() { return borrow ? { owner: borrow.owner, phase: borrow.phase, own: borrow.own ? { id: borrow.own.id, standing: !!borrow.own.rc } : null } : null },
    get lent() { return lent ? { to: lent.to, shown: lent.shown, last: lent.last } : null },
    get asked() { return asked ? { sid: asked.sid } : null },
    get driveCard() { return driveCard.classList.contains('on') ? driveCard.textContent : null },
    askToDrive: () => askToDrive(), letDrive: () => letDrive(), sayNo: () => sayNo(),
    /** (the helper bot — scripts/harness/bottest.mjs) */
    get bot() { return bot },
    /** (the companion — scripts/harness/companion.mjs) */
    get companion() { return companion },
    /** (placecircles.mjs) the places' circles */
    placeMarks,
    /** (a harness's eye — weaponshots.mjs) */
    spectate: (x?: number, y = 1.2, z = 0, lookH = 1.1) => { spectate = x === undefined ? null : { x, y, z, lookH } },
    /** (the harness) the camera from (px py pz) at (tx ty tz) for the draws to come — none: back to play's */
    camAt: (c?: [number, number, number, number, number, number]) => { specAt = c ?? null },
    /** (the explorer's valley — scripts/harness/explore.mjs) */
    regions, shops,
    get climb() { return climb },
    get coins() { return journal.coins },
    // (what the events have paid, each pay as it came — coopall.mjs: the pay in once, whatever else was found meanwhile)
    eventPays,
    get camHeld() { return !!camHold },
    /** (startpick.mjs) the start's three cars, while one is being chosen */
    get pick() { return startPick },
    get mapOpen() { return mapView.isOpen },
    mapAt: (x: number, z: number) => mapView.clientOf(x, z),
    get lastRepair() { return lastRepair },
    /** THE GARAGE (docs/GARAGE.md — scripts/harness/garagetest.mjs): where we are in one, its screen, out of it */
    get garage() { return garage ? { shop: garage.s.l.id, name: garage.s.l.name, driven: garage.driven, ui: garage.ui?.state ?? null, leaving: garage.leaving, drawn: scene.children.filter((o) => o.visible).length, focused: world.focused } : null },
    get garageUi() { return garage?.ui ?? null },
    /** (the harness) the cars' models kept, held by how many; the room's numbers; the GPU's memory (PlayCanvas's count) */
    /** (the harness: coopgarage.mjs) how far apart two footprints are — main.ts footGap */
    footGap: (a: Foot, b: Foot) => footGap(a, b),
    /** (the harness: spotmap.mjs) a free place for our car near (x, z) for bay `set`, the others given; the map's standing places */
    freeSpot: (x: number, z: number, heading: number, set: number, others: Foot[] = [], min = 8, reach?: number) => freeSpotFor(x, z, heading, min, set, others, reach),
    standing: () => standingPlaces(),
    boxFree: (x: number, z: number, h: number, hx: number, hz: number) => { physics.follow(x, z); return physics.boxFree(x, z, h, hx, hz, (car.model?.half.y ?? 0.9) * 2) },
    /** (spotmap.mjs) nothing solid in the column over a car's box there (hx, hz as given); the trunks and rocks standing within r (x, z pairs) */
    columnFree: (x: number, z: number, h: number, hx: number, hz: number) => { physics.follow(x, z); return physics.columnFree(x, z, h, hx, hz) },
    /** (spotmap.mjs) the engine's own world query for that column, no streaming first — the truth once the car has stood there a while */
    columnWorld: (x: number, z: number, h: number, hx: number, hz: number) => physics.columnWorld(x, z, h, hx, hz),
    standing_near: (x: number, z: number, r: number) => { const trees: number[] = [], rocks: number[] = []; physics.near(x, z, r, trees, rocks); return { trees, rocks } },
    get carsKept() { return vehiclesKept() },
    get garageRoom() { return garageRoom?.stats ?? null },
    get vram() { return renderer.vram },
    garageLog,
    leaveGarage,
    get sceneKids() { return scene.children.filter((o) => o.visible).length },
    /** (carloadcost.mjs) a car's model loaded as the game loads one, and what a car built on it reads at once */
    loadCar: (id: string) => loadVehicle(id).then((m) => { void m.collider; void m.hulls; return m.id }),
    /** (the harness — coopevent.mjs) the room's event as this game shows it; (coopcost.mjs MODE=event) shown or not */
    get events() { return coopEvents },
    get soloRace() { return soloRace },
    get slowCard() { return slowCard }, get daily() { return daily },
    /** (the harness) the menus' garage — its car on the turntable */
    get menuStage() { return menuStage },
    /** (the harness) why a shop's garage would not open: what garageWatch asks */
    get garageGate() { return { near: garageNear?.l.name ?? null, quiet: +garageQuiet.toFixed(2), driving, onFoot, riding, flying, passenger: !!passenger, cut: !!cut, camHold: !!camHold, climb: !!climb, pause: !!pause, behindTitle, map: mapView.isOpen, sim: !!car.sim, at: shops.markAt(car.pos.x, car.pos.z)?.l.name ?? null } },
    setEvents: (on: boolean) => { eventsOn = on },
    /** (the harness — coopsurvey.mjs) the crew's survey as this game has it; the regions unlocked here; a region's
     *  places and tower; the region a spot is in */
    get crew() { return { found: [...crewFound], regions: [...crewRegions] } },
    get unlocked() { return [...regions.unlocked] },
    placesOf: (id: number) => world.places.filter((l) => !regions.ofTower(l.id) && regions.of(l.x, l.z).id === id).map((l) => ({ id: l.id, name: l.name, x: l.x, z: l.z, r: l.r, found: world.landmarks.found.has(l.id) })),
    towerOf: (id: number) => regions.towerAt(regions.list[id]),
    /** (the harness) the map's teleport to a tower: null done, else why not */
    teleportTower: (l: Landmark) => teleportTower(l),
    regionAt: (x: number, z: number) => regions.of(x, z).id,
    /** (the harness) a region unlocked as a survey would (the money, the map, co-op told); ◆ given */
    unlockRegion: (id: number) => unlockRegion(regions.list[id]),
    /** (the harness) the daily crate as this player sees it (docs/CRATE.md) */
    get crate() { return { ...dailyCrate.state(), drawn: world.isle?.crateShown ?? false } },
    giveCoins: (n: number) => { journal.coins += n; keepJournal(); readouts.coins(journal.coins, n) },
    get carsOwned() { return [...(journal.cars ?? [])] },
    towToShop,
    /** (the harness — hanktest.mjs, coophank.mjs) Hank: ours, his card, the call; the others' as drawn here */
    /** (pilottest.mjs) the hired pilot */
    pilot: {
      get on() { return !!pilot }, get info() { return pilot?.info ?? null }, get near() { return pilotNear() }, get aboard() { return pilotAboard() },
      get card() { return pilotCard.classList.contains('on') ? pilotCard.innerText.replace(/\s+/g, ' ') : null },
      get btns() { return pilotBtns.map((b) => ({ k: b[0], t: b[1], off: b[3] })) },
      talk: () => { if (pilotNear()) { pilotTalk = true; pilotTxt = '' } return pilotTalk }, hire: () => pilotHire(), land: () => pilotLand(), get rideNear() { return pilotRideNear() }, get others() { return pilotOthers() },
      /** the flight run on `secs` at once (its own steps — nothing drawn between): a long cruise in a harness */
      skip: (secs: number) => { if (pilot) for (let i = 0; i < secs * 30 && pilot.flight.phase !== 'stopped'; i++) pilot.flight.step(1 / 30) },
    },
    hank: {
      get info() { return hank.info },
      call: (lesson = false) => { if (lesson) tutHank = true; callHank() },   // (lesson: the tutorial's — started near, from the front)
      dismiss: () => hank.dismiss(),
      reset: () => hank.reset(),
      get card() { return hankCard.classList.contains('on') ? hankCard.innerText.replace(/\s+/g, ' ') : null },
      press: (k: string) => { const b = hankBtns.find((x) => x[0] === k); if (b && !b[3]) { b[2](); return true } return false },
      /** (a friend's Hank by us — whose: their sid) */
      get friend() { const fh = friendHank(); return fh ? fh.sid : null },
      get ghosts() { return [...hankGhosts.entries()].map(([sid, g]) => ({ sid, x: +g.x.toFixed(1), z: +g.z.toFixed(1), wx: +g.wx.toFixed(1), wz: +g.wz.toFixed(1), afoot: g.afoot, working: g.working, loaded: g.loaded, drawn: !!g.rc?.root.visible })) },
      garage: () => { const g = nearestGarage(car.pos.x, car.pos.z); return g ? { name: g.s.l.name, x: g.at.x, z: g.at.z, d: g.d } : null },
      /** (harnesses) straight into a garage — the one named, else the nearest — as its circle does: the pause menu has none
       *  since 2026-12-12 */
      intoGarage: (name?: string) => { const s = name ? shops.list.find((q) => q.l.name === name) : nearestGarage(car.pos.x, car.pos.z)?.s; if (s && !garage) void enterGarage(s); return !!s },
      get far() { return HANK_FAR },
      along: (back: number) => hank.along(back),
      /** (hankcost.mjs) the object itself — its update timed, its group hidden for the A/B */
      obj: hank,
      /** a road node between min and max m from the nearest garage, dry — every `step`th looked at from `from` */
      roadSpot: (min: number, max: number, from = 0, step = 7) => {
        const G = RoadGraph.of(world.map.meta)
        for (let i = from; i < G.size; i += step) {
          const x = G.x[i], z = G.z[i], g = nearestGarage(x, z)
          if (g && g.d >= min && g.d <= max && world.map.waterAt(x, z) === null) return { x, z, i, d: Math.round(g.d), garage: g.s.l.name }
        }
        return null
      },
      get busy() { return hankBusy },
      /** what a pump would ask to fill the tank now */
      fillCost: () => pumpFill().cost,
    },
    useKit,
    get kits() { return journal.kits ?? 0 },
    set kits(n: number) { journal.kits = n; keepJournal(); readouts.kits(n) },
    /** (the harness) the action wheel's items shown now, by id */
    get wheelIds() { return actionWheel?.list().map((it) => it.id) ?? [] },
    howTo, objectives, note, questLog, tour,
    /** (the harness) the survey notes: a region's as it stands; one filled — its land explored, its places marked found */
    survey: {
      state: (id: number) => survey.state(id),
      cells: () => survey.seenCells(),
      fill: (id: number) => {
        const need = survey.state(id).need.places
        for (const l of world.places) {
          if (survey.state(id).found.length >= need) break
          if (!regions.ofTower(l.id) && regions.of(l.x, l.z).id === id && !world.landmarks.found.has(l.id)) world.landmarks.markFound(l)
        }
        survey.fill(id)
      },
      get noteOpen() { return note.isOpen },
    },
    /** (the harness) a scene holding the controls, a kit at work */
    get busy() { return { cut: !!cut, kit: kitBusy, onFoot, driving } },
    /** (the harness) what the map and the minimap mark now — the others, the events, YOUR CAR left standing */
    marks: () => others().map((o) => ({ name: o.name, x: o.x, z: o.z })),
    /** (the harnesses) the look in first person — from the seat (yaw, pitch), held there a while. */
    lookFrom: (yaw: number, pitch: number) => { look.yaw = yaw; look.pitch = pitch; look.idle = -30 },
    /** (a harness's: the companion made / changed / sent away — scripts/harness/weaponcost.mjs) */
    setCompanion: (kind: string | null) => setCompanion(companionKind(kind)),
    /** (the weapons — scripts/harness/weapons.mjs) */
    get arsenal() { return arsenal },
    get pickups() { return pickups },
    /** (the detail's eye — LodEye.ts; scripts/harness/scopeshots.mjs) */
    get lodEye() { return lodEye },
    /** (a harness's aim) first person, looking this way (rad: the heading, the pitch up) */
    aim: (yaw: number, pitch: number) => { fpp = true; look.footYaw = yaw; look.pitch = pitch },
    thirdPerson: () => { fpp = false; chase.snap() },
    get fpp() { return fpp },
    get camDir() { const d = camera.getWorldDirection(new GFX.Vector3()); return [d.x, d.y, d.z] },
    get camPos() { return [camera.position.x, camera.position.y, camera.position.z] },
    startBot,
    stopBot,
    /** (co-op) gathering on foot (scripts/harness/gathertest.mjs) */
    get gather() { return gather },
    /** (co-op) our trailer (scripts/harness/trailertest.mjs) */
    get trailer() { return trailer },
    /** (the harness's probes: offscreen bakes re-run, targets read back) */
    renderer,
    /** The drawn parts, each with `visible` (scripts/harness/ablate.mjs: the GPU's frame, system by system). */
    parts: () => ({ terrain: world.terrain.mesh, grass: world.grass.group, trees: world.trees.group, bushes: world.bushes.group, rocks: world.rocks.group, water: world.water.group, falls: world.falls.group, bridges: world.bridges.group, landmarks: world.landmarks.group, props: world.props.group, ...(world.glow ? { glow: world.glow.group } : {}), ...(world.birds ? { birds: world.birds.mesh } : {}), sky: sky.mesh, car: car.root, carShadow: car.shadowMesh, dust: dust.mesh }),
    journal,
    openCamp,
    /** (car damage — scripts/harness/damagetest.mjs) the effects; the wheel's repair */
    damageFx,
    repairCar,
    /** (the harness — eventplay.mjs: its drivers follow the roads as a player would) the GPS's road route between two
     *  points, as [x, z, x, z, …] */
    routeOf: (sx: number, sz: number, tx: number, tz: number): number[] => Array.from(RoadGraph.of(world.map.meta).route(sx, sz, tx, tz, world.map).pts),
    view: (x: number, z: number, h: number, yaw: number, pitch: number) => { driving = false; fly.place(x, z, h, yaw, pitch) },
    car,
    /** (fueltest.mjs, coopfuel.mjs) PETROL — the tank, the cans, the pumps and the card (docs/PLAN_fuel_chute.md §5) */
    fuel: {
      get level() { return car.fuel }, set level(v: number) { car.fuel = v }, get on() { return car.fuelOn }, get dry() { return car.dry },
      get cans() { return journal.cans ?? 0 }, set cans(n: number) { journal.cans = n; readouts.cans(n) },
      get chutes() { return journal.chutes ?? 0 }, set chutes(n: number) { journal.chutes = n; readouts.chutes(n) },
      chute: () => (chute ? { phase: chute.phase, y: chute.p.y, agl: chute.p.y - world.map.height(chute.p.x, chute.p.z), v: chute.v.length(), vy: chute.v.y, open: chute.open, x: chute.p.x, z: chute.p.z, h: chute.heading } : null),
      chuteKeys, jump: () => jumpFromPlane(), handing: () => handing,
      chuteShops: () => chuteShops.list.map((s) => ({ name: s.name, x: s.x, z: s.z })), chuteCard: () => (chuteCard.classList.contains('on') ? chuteCard.innerText.replace(/\s+/g, ' ') : null), chuteBuy: () => chuteBuy(), chuteGate: () => ({ pause: !!pause, behindTitle, map: mapView.isOpen, garage: !!garage, camHold: !!camHold, driving, cut: !!cut, at: chuteAt?.name ?? null }),
      comp: () => (companion ? { mode: companion.mode, chute: companion.chuting ? { phase: companion.chute.phase, x: companion.chute.p.x, y: companion.chute.p.y, z: companion.chute.p.z } : null, x: companion.hero.pos.x, z: companion.hero.pos.z, car: companion.carShown ? { x: companion.car.root.position.x, z: companion.car.root.position.z } : null, inCar: companion.mode } : null),
      rigs: () => ({ me: chuteRig.canopy.visible, pack: chuteRig.pack.visible, comp: compRig.canopy.visible }),
      useCan, get busy() { return canBusy || pumpBusy },
      get pumps() { return pumps.list.map((q) => ({ name: q.name, x: q.x, z: q.z, kind: q.l.kind, drawn: q.mesh.visible })) },
      get at() { return pumpAt?.name ?? null }, fill: () => pumpFillGo(), buy: () => pumpCanGo(),
      get card() { return pumpCard.classList.contains('on') ? pumpCard.innerText.replace(/\s+/g, ' ') : null },
      get gauge() { const f = document.querySelector('#drive .spd .fuel') as HTMLElement | null; return f ? { shown: f.style.display !== 'none' && getComputedStyle(f).display !== 'none', w: (f.firstElementChild as HTMLElement).style.transform, low: f.classList.contains('low') } : null },
      get cansHud() { return (document.querySelector('.oth-coins .n b') as HTMLElement | null)?.textContent ?? null },
      get btn() { return fixOn ? fixTxt : null },
      get gate() { return { onFoot, cut: !!cut, driving, canBusy, map: mapView.isOpen, cans: journal.cans ?? 0, coop: !!coop, target: fixTarget, near: coop ? [...coop.remotes.cars()].map((o) => Math.hypot(o.pos.x - hero.pos.x, o.pos.z - hero.pos.z).toFixed(1)) : null } },
    },
    rain,
    winch,
    wrecker,
    /** (the harness) the crates by the roads (Crates.ts) */
    get crates() { return crates },
    scene,
    camera,
    atmos,
    /** The sound's state (Audio.ts debug). */
    audio: () => audio.debug(),
    passMist,
    cloud,
    guide,
    autopilot,
    get mapView() { return mapView },
    /** (harness) a click on the map: our mark at (x, z) — null clears it — and the others' marks as we draw them */
    markAt: (x: number | null, z = 0) => { const w = x === null ? null : { world: world.id, x, z, name: 'Waypoint' }; guide.set(w, ride.pos); tellMark(w) },
    sharedMarks: () => sharedMarks().map((m) => ({ ...m })),
    get radar() { return radar },
    /** This world's chart, painted to the end, as a WebP data URL (scripts/harness/chartbake.mjs → chart.webp). */
    chartWebp: () => { chart.farGo = true; chart.finish(); return chart.canvas.toDataURL('image/webp', 0.86) },
    gpuMemory: () => ({ ...renderer.info.memory, programs: renderer.info.programs?.length ?? 0 }),
    /** Drive mode on / off (the chase camera). */
    drive: (on: boolean) => { driving = on; if (on) { flyUnpark(); chase.snap() } },
    setHour: (h: number) => { atmos.hour = h; atmos.update(camera.position, 0) },
    /** (scripts/harness/timeshot.mjs) the land's shadows against the sun; a camp's rest till an hour */
    shadowState: () => shadow.state(atmos.uniforms.uSunDir.value),
    shadowMs: () => shadow.bakeMs,
    restTill: (h: number) => rest(h),
    sunDir: () => atmos.uniforms.uSunDir.value.toArray(),
    /** Resolves when the GPU has finished what's been submitted (fps.mjs: the honest frame time — WebGPU's rAF runs ahead). */
    gpuDone: () => renderer.gpuDone(),
    lampShadow,
    snowfall,
    carSnowKeep,
    /** (the harness) what holds the car — the names in holdCar's set */
    carHolds: () => [...carHolds],
    /** The physics (the harness: collider counts, step times — scripts/harness/rockdrive.mjs). */
    physics,
    gpuTime: () => renderer.gpuTime(),
    backend: renderer.backend,
    /** (PerfMarks.ts) the spots marked where the frame rate fell — the harness reads them back */
    perfMarks: () => perf.marks,
    /** (gfx/scene.ts) the shader warm-up: layouts warmed, still waiting */
    warm: () => ({ total: GFX.warm.total, pending: GFX.warm.pending }),
    stats: () => ({ fps: 1000 / frameMs, cpuMs, draws: renderer.info.render.calls, tris: renderer.info.render.triangles, patches: world.terrain.patches, blades: world.grass.blades, rocks: world.rocks.count, trees: world.trees.drawn.slice(), bushes: world.bushes.drawn.slice(), culled: { terrainPatches: world.terrain.occluded, treeTiles: world.trees.occluded, rocks: { ...world.rocks.culled }, horizonBuilds: world.horizon.builds }, pos: camera.position.toArray().map((v) => +v.toFixed(1)), ground: +map.height(camera.position.x, camera.position.z).toFixed(1) }),
    height: (x: number, z: number) => map.height(x, z),
    rockNear: (x: number, z: number, r: number) => world.rocks.biggestNear(x, z, r),
    // (the grass pockets' stones — Rocks.pockets: where, how big, their top over the ground)
    pocketStat: () => world.rocks.pocketStat,
    pocketStones: () => world.rocks.all.filter((r) => r.pocket !== undefined).map((r) => ({ x: r.x, z: r.z, s: r.s, v: r.v, tiny: !!r.tiny, y: r.y, sy: r.sy, ask: r.pocket, top: r.y + r.sy * Math.max(...Array.from(world.rocks.shapes[r.v]).filter((_, k) => k % 3 === 1)) - map.height(r.x, r.z) })),
    treeNear: (x: number, z: number, r: number, species: number, minH: number) => world.trees.nearest(x, z, r, species, minH),
    /** The densest broadleaf grove within r of (x, z) (≥ n trees of species ≥ 3 within 25 m of its centre). */
    grove: (x: number, z: number, r: number, n: number) => {
      const d = world.trees.data, S = 8
      let best: [number, number] | null = null, bc = 0
      for (let i = 0; i < world.trees.count; i++) {
        const o = i * S
        if (d[o + 5] < 3 || (d[o] - x) ** 2 + (d[o + 2] - z) ** 2 > r * r) continue
        let c = 0
        for (let k = 0; k < world.trees.count; k++) { const q = k * S; if (d[q + 5] >= 3 && (d[q] - d[o]) ** 2 + (d[q + 2] - d[o + 2]) ** 2 < 625) c++ }
        if (c > bc) { bc = c; best = [d[o], d[o + 2]] }
      }
      return bc >= n ? { x: best![0], z: best![1], count: bc } : null
    },
    /** A camera spot near (x, z) whose ground for 4–45 m ahead (yaw) is all `kind` ('gold' / 'green' meadow): no rock,
     *  water, track or forest, no tree in the way. */
    findSpot: (kind: string, x: number, z: number, yaw: number) => {
      const mk: [number, number, number, number] = [0, 0, 0, 0]
      const fx = -Math.sin(yaw), fz = -Math.cos(yaw)
      const ok = (px: number, pz: number) => {
        map.maskAt(px, pz, mk)
        if (mk[0] > 0.2 || mk[2] > 0.5 || mk[3] > 0.25 || map.trailDist(px, pz) < 5) return false
        return kind === 'gold' ? mk[1] > 0.72 : mk[1] < 0.25
      }
      for (let r = 0; r < 1500; r += 25) for (let a = 0; a < 16; a++) {
        const cx = x + Math.cos((a / 16) * 6.283) * r, cz = z + Math.sin((a / 16) * 6.283) * r
        let good = true
        for (let d = 0; d <= 45 && good; d += 5) for (const sd of [-12, 0, 12]) {
          if (!ok(cx + fx * d - fz * sd * (d / 45), cz + fz * d + fx * sd * (d / 45))) { good = false; break }
        }
        if (good && world.trees.clearLine(cx, cz, cx + fx * 60, cz + fz * 60, 9)) return [cx, cz]
      }
      return null
    },
    clearLineTrees: (ax: number, az: number, bx: number, bz: number, r: number) => world.trees.clearLine(ax, az, bx, bz, r),
    treeShot: (x: number, z: number, species: number, minH: number, dist: number, yaw: number) => world.trees.clearShot(x, z, species, minH, dist, yaw),
    rockShot: (x: number, z: number, r: number, dist: number, yaw: number) => {
      for (const k of world.rocks.candidates(x, z, r)) {
        const d = k.s * dist, cx = k.x + Math.sin(yaw) * d, cz = k.z + Math.cos(yaw) * d
        if (world.trees.clearLine(cx, cz, k.x, k.z, 7)) return { ...k, cx, cz }
      }
      return null
    },
    /** Stand on dirt track i at fraction t (0..1) of its length, looking along it. */
    trailView: (i: number, t: number, h: number, pitch: number) => {
      const L = map.meta.trails.lines[i % map.meta.trails.lines.length]
      const k = Math.min(L.length - 4, Math.max(0, Math.round(t * (L.length - 1))))
      const [x, z] = L[k], [x2, z2] = L[k + 3]
      driving = false
      fly.place(x, z, h, Math.atan2(-(x2 - x), -(z2 - z)), pitch)
    },
    map,
  }
}

/** The game's HUD readouts: COINS (top right — they pop when they change), the SIGNPOST's boards, the CAMP prompt (and
 *  on touch screens its round button). DOM written only when something changes (4× a second at most). */
function gameHud(coins0: number) {
  const coins = document.createElement('div')
  coins.className = 'oth-coins'
  // (THE REPAIR KITS CARRIED beside the money — 2026-11-29, the user: "show the repair kits on screen, how many you have")
  coins.innerHTML = `<span class="c">${coins0} ◆</span><span class="k none" title="Repair kits"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9h18v10H3z M8 9V6h8v3 M3 13h18 M10 12v2 M14 12v2"/></svg><b>0</b></span><span class="k p none" title="Parachute"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10a9 6 0 0 1 18 0z M3 10l9 10 M21 10l-9 10 M9 10l3 10 M15 10l-3 10"/></svg></span><span class="k n none" title="Petrol cans"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 5h8l4 4v12H6z M8 5V2.5h4V5 M9.5 11.5l5 5 M14.5 11.5l-5 5"/></svg><b>0</b></span>`
  const bar = document.createElement('i')
  bar.className = 'nx'
  bar.style.transform = 'scaleX(0)'
  coins.append(bar)
  const coinsN = coins.querySelector('.c') as HTMLElement, kitsEl = coins.querySelector('.k') as HTMLElement, kitsN = kitsEl.querySelector('b') as HTMLElement
  const cansEl = coins.querySelector('.n') as HTMLElement, cansN = cansEl.querySelector('b') as HTMLElement
  const chuteEl = coins.querySelector('.p') as HTMLElement
  const sign = document.createElement('div')
  sign.className = 'oth-sign'
  const prompt = document.createElement('div')
  prompt.className = 'oth-prompt'
  const campBtn = document.createElement('button')
  campBtn.className = 'oth-campbtn'
  campBtn.textContent = 'CAMP'
  document.body.append(coins, sign, prompt, campBtn)
  let signKey = '', promptText: string | null = 'x'
  let promptTap: (() => void) | null = null
  prompt.addEventListener('pointerdown', (e) => { if (!promptTap) return; e.preventDefault(); e.stopPropagation(); promptTap() })
  const ARROWS = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖']
  return {
    /** A parachute carried (shown only then). */
    chutes(n: number) { chuteEl.classList.toggle('none', n <= 0) },
    /** The petrol cans carried (dimmed at none). */
    cans(n: number) {
      cansN.textContent = String(n)
      cansEl.classList.toggle('none', n <= 0)
    },
    /** The repair kits carried (dimmed at none). */
    kits(n: number) {
      kitsN.textContent = String(n)
      kitsEl.classList.toggle('none', n <= 0)
    },
    /** How far the purse is to the next car (0 … 1; under 0: none left to buy) — the thin bar under it. */
    next(k: number) { bar.style.transform = `scaleX(${Math.max(0, k).toFixed(3)})`; coins.classList.toggle('full', k >= 1) },
    coins(n: number, delta: number) {
      coinsN.textContent = `${n} ◆`
      if (!delta) return // (set quietly: no pop)
      coins.dataset.d = delta < 0 ? `−${-delta}` : `+${delta}`
      coins.classList.remove('pop')
      void coins.offsetWidth // (restart the animation)
      coins.classList.add('pop')
    },
    sign(rows: { name: string; d: number; turn: number }[] | null) {
      const html = rows ? '<b>Signpost</b>' + rows.map((r) => {
        const a = ((Math.round(r.turn / (Math.PI / 4)) % 8) + 8) % 8
        return `<div><i>${ARROWS[a]}</i>${r.name}<span>${r.d < 1000 ? `${Math.round(r.d / 10) * 10} m` : `${(r.d / 1000).toFixed(1)} km`}</span></div>`
      }).join('') : ''
      if (html === signKey) return
      signKey = html
      sign.innerHTML = html
      sign.classList.toggle('on', !!rows)
    },
    prompt(p: [string, string] | null, tap: (() => void) | null = null) {
      promptTap = tap
      prompt.classList.toggle('tap', !!tap)
      const text = p ? p.join(' ') : null
      if (text === promptText) return
      promptText = text
      prompt.innerHTML = p ? `<kbd>${p[0]}</kbd>${p[1]}` : ''
      prompt.classList.toggle('on', !!p)
      campBtn.classList.toggle('on', !!p && p[0] === 'C')
    },
    onCamp(f: () => void) {
      campBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); f() })
    },
  }
}

/** Fade to black, do `mid`, fade back (a rest at camp). */
/** THE DIAL of an hour set by hand (2026-11-27 — Genshin Impact's way: the clock seen turning to the hour asked): a
 *  day's ring — its upper half the day, amber, noon at the top; its lower the night —, the sun's mark going round it
 *  with the clock, the time beside it and the part of the day it has come to. Shown while the clock runs and a moment
 *  after; nothing a frame otherwise. */
function timeDial(): { show: () => void; update: (a: { hour: number; sweeping: boolean; clock: string }, dt: number) => void } {
  const el = document.createElement('div')
  el.className = 'oth-clock'
  el.innerHTML = '<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="25" fill="none" stroke="#2b3242" stroke-width="5"/><path d="M7 32 A25 25 0 0 1 57 32" fill="none" stroke="#f2a93b" stroke-width="5"/>'
    + '<path d="M32 3v6M32 55v6M3 32h6M55 32h6" stroke="#f4efe6" stroke-width="1.5" opacity=".55"/><g><line x1="32" y1="32" x2="32" y2="13" stroke="#f4efe6" stroke-width="2"/><circle cx="32" cy="7" r="5.5" fill="#f4efe6" stroke="#0b0b0d" stroke-width="1.5"/></g><circle cx="32" cy="32" r="2.5" fill="#f4efe6"/></svg><div><b>00:00</b><span></span></div>'
  document.body.appendChild(el)
  const hand = el.querySelector('g') as SVGGElement, mark = hand.querySelector('circle') as SVGCircleElement, time = el.querySelector('b') as HTMLElement, part = el.querySelector('span') as HTMLElement
  const PARTS: [number, string][] = [[5, 'Night'], [7, 'Dawn'], [11, 'Morning'], [14, 'Noon'], [17, 'Afternoon'], [20, 'Evening'], [24, 'Night']]
  let on = false, held = 0, shownClock = '', shownPart = ''
  return {
    show() { on = true; held = 0; el.classList.add('on') },
    update(a, dt) {
      if (!on) return
      // (noon at the top: the day over the upper half, the night under)
      hand.setAttribute('transform', `rotate(${(((a.hour - 12) / 24) * 360).toFixed(1)} 32 32)`)
      const night = a.hour < 6 || a.hour > 18.6
      mark.setAttribute('fill', night ? '#aebbe0' : '#ffd27a')
      if (a.clock !== shownClock) time.textContent = shownClock = a.clock
      const p = PARTS.find(([h]) => a.hour < h)![1]
      if (p !== shownPart) part.textContent = shownPart = p
      // (the hour come: the dial stays a moment, then goes)
      if (!a.sweeping && (held += dt) > 1.4) { on = false; el.classList.remove('on') }
    },
  }
}

/** Black over the view while `work` runs (a new car built: its stall unseen), then away. */
async function fadeAround(work: () => Promise<void> | void, text = ''): Promise<void> {
  const f = document.createElement('div')
  f.className = 'oth-fade'
  f.textContent = text
  document.body.appendChild(f)
  requestAnimationFrame(() => f.classList.add('on'))
  await new Promise((r) => setTimeout(r, 650))
  try { await work() } finally {
    // (two frames drawn with it before the black lifts: what was built is on screen)
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    f.classList.remove('on'); setTimeout(() => f.remove(), 700)
  }
}
function fadeThrough(mid: () => void): void {
  const f = document.createElement('div')
  f.className = 'oth-fade'
  f.textContent = 'Resting…'
  document.body.appendChild(f)
  requestAnimationFrame(() => f.classList.add('on'))
  setTimeout(() => { mid(); f.classList.remove('on'); setTimeout(() => f.remove(), 700) }, 900)
}

/** The driving HUD (speed, gear, keys) and, on touch screens, the pedals and steering buttons. */
function driveUi(car: Vehicle, ride: { readonly speedKmh: number; readonly speedShown: number; readonly gear: string; readonly sim: unknown }, twos: Bike[], hero: Character, onFoot: () => boolean, doAct: () => void, fix: () => void, aboard: () => boolean): { update: (driving: boolean, time: string) => void; action: (label: string | null) => void } {
  const box = document.createElement('div')
  box.id = 'drive'
  box.innerHTML = '<div class="spd"><u class="fix" title="Car damaged — tap: a repair kit"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.7 6.3a4 4 0 0 0-5.4 5.2L3.5 17.3a1.8 1.8 0 0 0 2.6 2.6l5.8-5.8a4 4 0 0 0 5.2-5.4l-2.4 2.4-2.3-.4-.4-2.3z"/></svg></u><b>0</b><span>km/h</span><i></i><em></em><div class="fuel" title="Petrol"><div></div></div></div><div class="help">W A S D drive · Space handbrake · Shift boost · E winch · F get out · R reset · Tab map · J quests · Alt cursor' + (DEV_TOOLS ? ' · O autopilot' : '') + ' · Q menu · Esc pause</div>'
  // THE GEARS (2026-11-08, the user: "the manual gear shift — arrows for it in game; on mobile a small gear section"):
  // with the Manual gearbox, a small box by the speed — ▲ up, the gear, ▼ down — clicked or tapped (the keys X / Z
  // shown beside them on a keyboard); hidden on the bike, on foot and with the automatic
  const gears = document.createElement('div')
  gears.className = 'oth-gears'
  gears.innerHTML = '<button data-g="KeyX" title="Shift up (X)">▲<kbd>X</kbd></button><b>N</b><button data-g="KeyZ" title="Shift down (Z)">▼<kbd>Z</kbd></button>'
  for (const b of gears.querySelectorAll('button')) b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); window.dispatchEvent(new KeyboardEvent('keydown', { code: (b as HTMLElement).dataset.g })); window.dispatchEvent(new KeyboardEvent('keyup', { code: (b as HTMLElement).dataset.g })) })
  box.prepend(gears)
  document.body.appendChild(box)
  const gearNow = gears.querySelector('b')!
  let gearsOn = false, gearsTxt = ''
  const spd = box.querySelector('.spd b')!, gear = box.querySelector('.spd i')!, clk = box.querySelector('em')!, help = box.querySelector('.help') as HTMLElement
  const CAR_HELP = help.textContent ?? ''
  const MOTO_HELP = 'W throttle · S brake · A D steer · ↓ wheelie · ↑ stoppie · ↑ ↓ flips · Space jump · R back on · F off · Q menu · Esc pause'
  const FOOT_HELP = 'W A S D move · Shift sprint · Ctrl walk · Space jump · F get in · J quests · Alt cursor · Q menu · Esc pause'
  const RIDER_HELP = 'Riding along · F get out (stopped) · V first / third person · mouse look round · Tab map · Q menu · Esc pause'
  const PLANE_HELP = 'W S power (S held, stopped: back up) · A D roll · steer · ↑ ↓ nose down / up · Z C rudder · G B flaps · Space brakes · F get out · R reset · Tab map · Q menu · Esc pause'
  let onBike = -1, pad: HTMLElement | null = null, door: HTMLButtonElement | null = null
  let helpT = 0
  const HELP_MS = 12_000
  // (a phone or a tablet — CrazyGames' word when it's there, else the browser's: not "has a touchscreen", or a
  //  touchscreen laptop got the phone's pads — CrazyGames' requirement)
  const touch = isMobileDevice()
  if (touch) {
    // TOUCH: round thumb pads in the corners, the rest of the HUD small and out of the way (index.html, body.touch):
    // the game gets the screen
    document.body.classList.add('touch')
    help.style.display = 'none'
    // (the gear box on the page itself, above the pedals: the HUD plate is centred with a transform — a fixed box inside
    //  it was placed against the plate, mid-screen)
    document.body.appendChild(gears)
    pad = document.createElement('div')
    pad.className = 'oth-touch'
    // (only what you drive with: the rest — winch, bike, reset, map, pause … — is in the action wheel, Wheel.ts)
    // (the manual gears: the HUD's gear box, .oth-gears — shown when the setting is Manual, even if changed in play)
    pad.innerHTML = '<button data-k="left">◀</button><button data-k="right">▶</button><button data-k="brake">BRAKE</button><button data-k="gas">GAS</button><button data-k="hop" class="bk">HOP</button><button data-k="leanF" class="bk">▲</button><button data-k="leanB" class="bk">▼</button><button class="pl" data-key="KeyG">FLAP ▼</button><button class="pl" data-key="KeyB">FLAP ▲</button>'
    document.body.appendChild(pad)
    // THE STICK (on foot — 2026-11-05: "think as a game developer"): the left thumb steers the walk from the camera's
    // view; a little = walk, most = run, to the rim = sprint. It lives where the steering pads are (hidden on foot).
    const stick = document.createElement('div')
    stick.className = 'oth-stick'
    stick.innerHTML = '<i></i>'
    pad.appendChild(stick)
    const knob = stick.querySelector('i') as HTMLElement
    let sid = -1
    const move = (e: PointerEvent) => {
      const r = stick.getBoundingClientRect(), R = r.width / 2
      let dx = (e.clientX - (r.left + R)) / R, dy = (e.clientY - (r.top + R)) / R
      const m = Math.hypot(dx, dy)
      if (m > 1) { dx /= m; dy /= m }
      hero.touch.mx = dx; hero.touch.my = -dy
      knob.style.transform = `translate(${dx * R * 0.55}px, ${dy * R * 0.55}px)`
    }
    const end = () => { sid = -1; hero.touch.mx = hero.touch.my = 0; knob.style.transform = '' }
    stick.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); sid = e.pointerId; stick.setPointerCapture(e.pointerId); move(e) })
    stick.addEventListener('pointermove', (e) => { if (e.pointerId === sid) move(e) })
    stick.addEventListener('pointerup', end); stick.addEventListener('pointercancel', end)
    // SPRINT (held, beside JUMP — on foot)
    const spr = document.createElement('button')
    spr.className = 'oth-sprint'
    spr.textContent = 'SPRINT'
    const sset = (v: number) => (e: Event) => { e.preventDefault(); e.stopPropagation(); hero.touch.sprint = v }
    spr.addEventListener('pointerdown', sset(1)); spr.addEventListener('pointerup', sset(0)); spr.addEventListener('pointercancel', sset(0)); spr.addEventListener('pointerleave', sset(0))
    pad.appendChild(spr)
    // THE DOOR (GTA's car-door button): out of / into what's nearest, shown only when there's something to do
    door = document.createElement('button')
    door.className = 'oth-door'
    door.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 21V5l9-2v18 M13 4h5v17 M10 12h.01 M2 21h20"/></svg><span></span>'
    door.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); doAct() })
    document.body.appendChild(door)
    // (one-shot pads — the manual gears — press the key they stand for)
    const tap = (code: string) => (e: Event) => { e.preventDefault(); window.dispatchEvent(new KeyboardEvent('keydown', { code })) }
    for (const b of pad.querySelectorAll('button')) {
      if (b.dataset.k === 'hop' || b.dataset.k === 'leanF' || b.dataset.k === 'leanB') {
        const set = (v: number) => (e: Event) => { e.preventDefault(); if (b.dataset.k === 'hop') hero.touch.hop = v; for (const bk of twos) { if (b.dataset.k === 'hop') bk.touch.hop = v; else bk.touch.lean = b.dataset.k === 'leanF' ? v : -v } }
        b.addEventListener('pointerdown', set(1)); b.addEventListener('pointerup', set(0)); b.addEventListener('pointercancel', set(0)); b.addEventListener('pointerleave', set(0))
        continue
      }
      if (b.dataset.key) { b.addEventListener('pointerdown', tap(b.dataset.key)); continue }
      const k = b.dataset.k as 'gas' | 'brake' | 'left' | 'right'
      const on = (v: number) => (e: Event) => { e.preventDefault(); car.touch[k] = v; hero.touch[k] = v; for (const bk of twos) bk.touch[k] = v }
      // (a THUMB SLID from one pad onto another presses the one it is on — 2026-12-14: a touch is held by the button it
      //  began on, so a thumb slid from GAS onto BRAKE kept the gas down and never braked; let go of it, the pads
      //  hear the finger come and go — pointerenter with it down presses)
      b.addEventListener('pointerdown', (e) => { on(1)(e); if (b.hasPointerCapture(e.pointerId)) b.releasePointerCapture(e.pointerId) })
      b.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'mouse' && e.buttons & 1) on(1)(e) })
      b.addEventListener('pointerup', on(0)); b.addEventListener('pointercancel', on(0)); b.addEventListener('pointerleave', on(0))
    }
  }
  let actLabel: string | null = ''
  // (2026-11-07, docs/PERF.md: written only when it CHANGES — the same text set again still replaces the text node, and
  //  the page re-lays out and repaints the HUD: every frame at 500 fps, ~0.3 ms of the frame's main thread)
  const spdBox = box.querySelector('.spd') as HTMLElement
  // THE DAMAGE LIGHT (2026-11-29, the user: "when the car is broken show a spanner on the speedometer"): amber, the car
  // hurt; red and blinking, badly (the engine smoking, a wheel jammed or gone, two flat, dead); tapped — a repair kit
  const fixEl = box.querySelector('.spd .fix') as HTMLElement
  fixEl.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); fix() })
  let fixShown = -1
  // THE FUEL GAUGE (docs/PLAN_fuel_chute.md §5): a bar under the speed — amber, red and blinking at the last 15 %
  const fuelEl = box.querySelector('.spd .fuel') as HTMLElement, fuelBar = fuelEl.firstElementChild as HTMLElement
  let fuelPct = -1, fuelLow = false
  let shown = '', free: boolean | null = null, spdTxt = '', gearTxt = '', clkTxt = '', spdShown = ''
  return {
    action: (label) => {
      if (!door || label === actLabel) return
      actLabel = label
      door.classList.toggle('on', !!label)
      ;(door.querySelector('span') as HTMLElement).textContent = label ?? ''
      // (a ladder's climb: a ladder on the button, not the car's door)
      const ladder = !!label && /^Climb/.test(label)
      ;(door.querySelector('path') as SVGPathElement).setAttribute('d', ladder ? 'M7 2v20 M17 2v20 M7 6h10 M7 10h10 M7 14h10 M7 18h10' : 'M4 21V5l9-2v18 M13 4h5v17 M10 12h.01 M2 21h20')
    },
    update: (driving, time: string) => {
      const disp = driving ? 'block' : 'none'
      if (disp !== shown) { shown = disp; box.style.display = disp }
      if (free !== !driving) { free = !driving; document.body.classList.toggle('oth-free', free) } // (the free camera: no pads — its own touch: one finger looks, two fly)
      const s = ride.speedShown.toFixed(0)
      if (s !== spdTxt) { spdTxt = s; spd.textContent = s }
      if (ride.gear !== gearTxt) { gearTxt = ride.gear; gear.textContent = gearTxt }
      // (the gear box: the car, driven, with the Manual gearbox — the setting can change while playing)
      const gOn = car.driving.manual && !onFoot() && !twos.some((b) => !!b.sim)
      if (gOn !== gearsOn) { gearsOn = gOn; gears.classList.toggle('on', gOn) }
      if (gOn) { const g = ride.gear.replace(/^[MD]/, ''); if (g !== gearsTxt) { gearsTxt = g; gearNow.textContent = g || 'N' } }
      const on = aboard() ? 4 : onFoot() ? 2 : document.body.classList.contains('oth-flying') ? 3 : twos.some((b) => !!b.sim) ? 1 : -1 // (1 the motorbike, 2 on foot, 3 the plane, −1 the car)
      if (on !== onBike) {
        onBike = on
        help.textContent = on === 1 ? MOTO_HELP : on === 2 ? FOOT_HELP : on === 3 ? PLANE_HELP : on === 4 ? RIDER_HELP : CAR_HELP
        // (2026-12-03, the user: "the screen is filled with things": the keys' strip shows for a while when what we're
        //  in changes — the car, the bike, on foot, the plane — then goes; the pause menu's CONTROLS keep them all)
        if (!touch) { help.classList.add('on'); clearTimeout(helpT); helpT = window.setTimeout(() => help.classList.remove('on'), HELP_MS) }
        pad?.classList.toggle('bike', on === 1)
        pad?.classList.toggle('foot', on === 2)
        pad?.classList.toggle('rider', on === 4) // (a passenger: no pads — the door button gets out)
      }
      // (on foot: no speedometer)
      const sd = onFoot() ? 'none' : ''
      if (sd !== spdShown) { spdShown = sd; spdBox.style.display = sd }
      if (time !== clkTxt) { clkTxt = time; clk.textContent = time }
      // (in our own car — not on the bike, not a passenger in a friend's)
      const dm = car.damage, inCar = !onFoot() && !twos.some((b) => !!b.sim) && !aboard()
      const hurt = !dm || dm.whole || !inCar ? 0 : dm.dead || dm.smoke >= 2 || dm.wheels.some((w) => w.jam || w.off) || dm.wheels.filter((w) => w.flat).length >= 2 ? 2 : 1
      if (hurt !== fixShown) { fixShown = hurt; fixEl.className = 'fix' + (hurt === 2 ? ' bad' : hurt === 1 ? ' on' : '') }
      // (the fuel gauge: our own car's tank, in it — written when a whole per cent changes)
      const pct = inCar ? Math.ceil(car.fuel * 100) : -1
      if (pct !== fuelPct) {
        fuelPct = pct
        fuelEl.style.display = pct < 0 ? 'none' : ''
        if (pct >= 0) fuelBar.style.transform = `scaleX(${(pct / 100).toFixed(2)})`
        const low = pct >= 0 && pct <= FUEL.lowAt * 100
        if (low !== fuelLow) { fuelLow = low; fuelEl.classList.toggle('low', low) }
      }
    },
  }
}

boot().catch((e) => {
  status.textContent = `Failed: ${e?.message ?? e}`
  console.error(e)
})

/** A short message at the top of the screen (the weather, a discovery), fading out after a few seconds. */
let toastEl: HTMLDivElement | null = null, toastT = 0
export function toast(msg: string, ms = 2600, hidden = false): void {
  if (!toastEl) { toastEl = document.createElement('div'); toastEl.className = 'oth-toast'; document.body.appendChild(toastEl) }
  toastEl.textContent = msg
  // (hidden: laid out, never seen — the warm-up's: the symbols' font found before a real toast needs it)
  toastEl.style.visibility = hidden ? 'hidden' : ''
  toastEl.classList.add('on')
  clearTimeout(toastT)
  toastT = window.setTimeout(() => { toastEl!.classList.remove('on'); toastEl!.style.visibility = '' }, ms)
}
