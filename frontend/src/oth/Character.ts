import { asset } from '../paths'
import type RAPIER from '@dimforge/rapier3d-compat'
import * as GFX from './gfx'
import { turnOr } from './breath'
import { onceIn } from '../later'
import { group, Groups } from '../physics/PhysicsWorld'
import type { Atmosphere } from './Atmosphere'
import type { Horizon } from './Horizon'
import type { MapData } from './MapData'
import type { OthPhysics } from './Physics'
import type { TerrainShadow } from './TerrainShadow'
import { VEHICLE_FRAG_SRC } from './Vehicle'
import skinUrl from '../assets/models/human/character.webp?url'
import skinNormalUrl from '../assets/models/human/character_n.webp?url'

/**
 * THE CHARACTER ON FOOT (2026-11-05, the user: "a skeleton and proper animation for walk, run, jump, grab … getting out
 * of the car by opening the door, on and off the bikes"), animated by Mixamo's clips. THE MODEL (2026-11-09, the user:
 * "a guy who has a good jaw line and perfect body … wearing pants and a shirt … his body must show"): Quaternius's CC0
 * Superhero male, dressed on his own body by scripts/oth/hero.py → assets/models/human/character.glb + character.webp
 * (colour) + character_n.webp (normals: his muscles, the cloth's weave); then FITTED to a man's anatomy by
 * scripts/oth/hero_fit.py (2026-11-09: the arms, the head, the waist, the boots, the stance — and 30 finger bones, curled
 * here: HAND_POSES; .claude/skills/human-anatomy). (Before him: the Meshy-made Trail Warden —
 * scripts/oth/character.py — then Rocketbox's avatars, scripts/oth/rocketbox.py.)
 *
 *   DRAWN     ONE draw: the skinned mesh, 4 bones a vertex, the bones' poses (3 × 4, model space × the inverse bind)
 *             one uniform array — the car's and the bikes' surface shader, the world's light; the atlas sampled, its normal
 *             map lit (USE_NORMALMAP_OTH).
 *   ANIMATED  the clips sampled on the CPU (22 bones, linear / slerp) and CROSS-FADED (0.2 s); a loop's playback rate
 *             follows the speed it's moved at (the feet don't slide); a one-off's travel (getting in or out of the car,
 *             climbing) is the hips' — at its end it's handed to the character's place and heading.
 *   MOVED     a capsule through Rapier's KINEMATIC CHARACTER CONTROLLER (steps up 0.4 m, snaps to the ground, slopes
 *             to 50°): W A S D toward the camera's view, run by default, Shift sprints, Ctrl walks; Space jumps
 *             (a standing or a running jump), in the air it falls, a landing hard enough shows; E picks up / grabs.
 */
/** Riding: the torso this much further forward than the bike's rider model leans (rad) — the arms' reach to the bars. */
const RIDE_LEAN = 0
/** …and in first person (none of him seen but his arms): sat up this much from it (rad) — a leant rider's eye is over the
 *  bars, and a screen's lens is narrower than an eye: the bars would be under the view. */
const FPP_SIT_UP = -0.4

export type HandPose = 'open' | 'relaxed' | 'grip' | 'fist'
/** THE LADDER's clips (climb.glb — scripts/oth/fight.py SET=climb, made in Blender; Climb.ts). */
export type ClimbClip = 'ladder_up' | 'ladder_down' | 'ladder_top' | 'survey'
/** THE KESTREL's door (plane.glb — scripts/oth/fight.py SET=plane, made in Blender; main.ts, Seats.ts): the _r ones
 *  mirrored here for the right door. */
export type PlaneClip = 'plane_enter' | 'plane_exit' | 'plane_enter_r' | 'plane_exit_r' | ChuteClip | RestClip
/** the parachute's (fight.py SET=chute — docs/PLAN_fuel_chute.md §6.4) */
export type ChuteClip = 'chute_fall' | 'chute_hang' | 'chute_land'
/** SIT AND REST (rest.glb — scripts/oth/fight.py SET=rest; Benches.ts). */
export type RestClip = 'sit_down' | 'sit_rest' | 'sit_up'
export type ClipName = ClimbClip | PlaneClip | 'idle' | 'walk' | 'run' | 'sprint' | 'jump' | 'jump_run' | 'fall' | 'land' | 'pickup' | 'grab_ledge' | 'climb_ledge' | 'open_door' | 'car_enter' | 'car_exit' | 'car_enter_r' | 'car_exit_r' | 'sit_drive' | 'turn_left' | 'turn_right' | 'getup_back' | 'getup_front' | 'chop' | 'mine' | 'carry' | FightClip
/** THE FIGHT's clips (fight.glb — scripts/oth/fight.py, made in Blender; Character.loadClips). */
export type FightClip = 'guard' | 'jab' | 'cross' | 'hook' | 'uppercut' | 'body_hook' | 'knee' | 'kick_front' | 'kick_round' | 'kick_low'
  | 'block' | 'block_hit' | 'dodge' | 'duck' | 'hit_head' | 'hit_head_l' | 'hit_head_r' | 'hit_body' | 'hit_leg' | 'stagger'
  | 'knockdown' | 'die_back' | 'die_fwd' | 'taunt'

/**
 * WHAT A WALKER'S STEPS MEET (2026-11-30 — the user: "human and car does not have collision"): the ground, the rocks,
 * the trees, the props — and THE CARS. A car's own shapes leave the Player group out of what they meet (VehicleSim: a
 * walker is a kinematic body — touching, it would shove two tonnes along, or over), and a query's groups are tried
 * BOTH ways: asked as a Player, the walker's controller never saw a car at all — he walked through his own, 14 m in a
 * line (scratch walkcar.mjs). So the controller asks as a Player AND a Monster: a car's exact body (its trimesh, which
 * meets monsters) stops his steps; nothing touches physically, so nothing is shoved. Other players' walkers ask for a
 * Player (Remotes), the ground and the rest for anything.
 * NEVER A BIKE (as before): a body marked `noWalker` (MtbSim: the bike, its thrown rider) is walked through.
 */
// (a car met by its hulls, never its triangle mesh — Groups.Walker, 2026-12-06)
const WALKER_MEETS = group(Groups.Player | Groups.Monster | Groups.Walker, Groups.Terrain | Groups.Static | Groups.Vehicle)
const notWalkerFree = (c: RAPIER.Collider): boolean => !(c.parent()?.userData as { noWalker?: boolean } | undefined)?.noWalker

interface Channel { bone: number; path: 'translation' | 'rotation'; times: Float32Array; values: Float32Array }
interface Clip { name: string; dur: number; loop: boolean; speed: number; channels: Channel[] }
interface Bone { name: string; parent: number; t: Float32Array; r: Float32Array; ibm: Float32Array }

/** (2026-11-09: 52 — the 22 Mixamo bones and the 30 fingers' (scripts/oth/hero_fit.py); 3 vec4 a bone, 168 of the
 *  vertex shader's uniforms: WebGL 2 guarantees 256) */
const NB_MAX = 56

/** THE HANDS (2026-11-09, the user: "to grab things we may need finger bones"): each finger's three joints and the
 *  thumb's three CURLED by the game — the clips have no fingers — each about the axis across it (its direction × the
 *  palm's normal, measured in the bind pose: the T-pose, the palms down, the thumb hanging under the palm), eased
 *  toward the pose of what he's doing: OPEN (falling, getting up), RELAXED (standing, moving: the natural cascade, the
 *  little finger the most curled), GRIP (the wheel, the bars, the axe, the pick, a load, a ledge — the thumb wrapped
 *  over the fingers: checked on a 3 cm bar in hero_fit.py's preview), FIST. Degrees, the knuckle (MCP) → the tip. */
const DIGITS = ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'] as const
const HAND_POSES: Record<HandPose, number[][]> = {
  open: [[0, 0, 0], [3, 4, 2], [3, 4, 2], [3, 4, 2], [3, 4, 2]],
  relaxed: [[10, 12, 8], [12, 18, 10], [15, 22, 12], [18, 26, 14], [22, 30, 16]],
  grip: [[45, 35, 25], [58, 72, 42], [62, 76, 45], [64, 78, 47], [66, 80, 50]],
  fist: [[50, 45, 35], [85, 100, 60], [87, 102, 62], [88, 104, 63], [90, 105, 65]],
}
/** The palm's normal (model space, the bind pose): the fingers curl toward it; the thumb toward the little finger's side
 *  and up into the palm. */
const PALM_N = [0, -1, 0], THUMB_N = [0, 0.4, 1]
/** (first person) what of him is nearer the eye than this (m) is cut away — his shoulders and upper arms; his hands on
 *  the wheel or the yoke (~0.4 m out) stay */
const NEAR_CUT = 0.2
const VERT = /* glsl */ `
in vec4 aJoints;
in vec4 aWeights;
uniform vec4 uBones[${NB_MAX * 3}];
out vec3 vWorld;
out vec3 vLocal;
out vec3 vN;
out vec2 vUv;
out vec3 vCol;
out float vPaint;
out float vCamD;
uniform vec4 uTintBox;
vec3 bonePos(int j, vec3 p) { int k = j * 3; return vec3(dot(uBones[k].xyz, p) + uBones[k].w, dot(uBones[k + 1].xyz, p) + uBones[k + 1].w, dot(uBones[k + 2].xyz, p) + uBones[k + 2].w); }
vec3 boneDir(int j, vec3 n) { int k = j * 3; return vec3(dot(uBones[k].xyz, n), dot(uBones[k + 1].xyz, n), dot(uBones[k + 2].xyz, n)); }
void main() {
  ivec4 j = ivec4(aJoints + 0.5);
  vec3 b = bonePos(j.x, position) * aWeights.x + bonePos(j.y, position) * aWeights.y + bonePos(j.z, position) * aWeights.z + bonePos(j.w, position) * aWeights.w;
  vec3 bn = boneDir(j.x, normal) * aWeights.x + boneDir(j.y, normal) * aWeights.y + boneDir(j.z, normal) * aWeights.z + boneDir(j.w, normal) * aWeights.w;
  vec4 w = modelMatrix * vec4(b, 1.0);
  vWorld = w.xyz;
  vCamD = -(viewMatrix * w).z;
  vLocal = b;
  vN = normalize(mat3(modelMatrix) * bn);
  vUv = uv;
#ifdef USE_COLOR
  vCol = color;
#else
  vCol = vec3(1.0);
#endif
  // (his JACKET in another colour — Character.tint: the bind pose's torso and arms, hem to collar, cuff to cuff)
  vPaint = uTintBox.w * step(uTintBox.x, position.y) * step(position.y, uTintBox.y) * step(abs(position.x), uTintBox.z);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`

// ------------------------------------------------------------------------------------------------- small math
type Q = Float32Array | number[]
// (2026-11-07, docs/PERF.md "the garbage": the quaternions and matrices read at an OFFSET into their arrays and the
//  scratch kept — a subarray view, a destructured array or a new matrix per bone per frame was ~28 KB of garbage a
//  frame, a garbage collection's hitch every few hundred frames; the arithmetic is unchanged)
/** Quaternion a (at ao) to b (at bo) by t, into out at o (out may be a or b). */
function slerp(a: Q, ao: number, b: Q, bo: number, t: number, out: Float32Array, o = 0): void {
  const ax = a[ao], ay = a[ao + 1], az = a[ao + 2], aw = a[ao + 3]
  let bx = b[bo], by = b[bo + 1], bz = b[bo + 2], bw = b[bo + 3]
  let d = ax * bx + ay * by + az * bz + aw * bw
  if (d < 0) { d = -d; bx = -bx; by = -by; bz = -bz; bw = -bw }
  let k0 = 1 - t, k1 = t
  if (d < 0.9995) { const th = Math.acos(d), s = Math.sin(th); k0 = Math.sin((1 - t) * th) / s; k1 = Math.sin(t * th) / s }
  const x = ax * k0 + bx * k1, y = ay * k0 + by * k1, z = az * k0 + bz * k1, w = aw * k0 + bw * k1
  const n = Math.hypot(x, y, z, w) || 1
  out[o] = x / n; out[o + 1] = y / n; out[o + 2] = z / n; out[o + 3] = w / n
}
/** Column-major 4 × 4 from a translation (t at to) and a quaternion (q at qo). */
function compose(t: Q, to: number, q: Q, qo: number, out: Float32Array): void {
  const x = q[qo], y = q[qo + 1], z = q[qo + 2], w = q[qo + 3]
  const x2 = x + x, y2 = y + y, z2 = z + z, xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2
  out[0] = 1 - (yy + zz); out[1] = xy + wz; out[2] = xz - wy; out[3] = 0
  out[4] = xy - wz; out[5] = 1 - (xx + zz); out[6] = yz + wx; out[7] = 0
  out[8] = xz + wy; out[9] = yz - wx; out[10] = 1 - (xx + yy); out[11] = 0
  out[12] = t[to]; out[13] = t[to + 1]; out[14] = t[to + 2]; out[15] = 1
}
const _mul = new Float32Array(16), _fk = new Float32Array(16)
function mul4(a: Float32Array, b: Float32Array, out: Float32Array): void {
  const r = _mul
  for (let c = 0; c < 4; c++) for (let rr = 0; rr < 4; rr++) r[c * 4 + rr] = a[rr] * b[c * 4] + a[4 + rr] * b[c * 4 + 1] + a[8 + rr] * b[c * 4 + 2] + a[12 + rr] * b[c * 4 + 3]
  out.set(r)
}
// (each result written into `out` where one is given — the pose's own scratch, Character.q4 / v3: a new array a call was
//  most of the ~25 KB of garbage a walker made a frame; the arithmetic is unchanged)
function qmul(a: Q, b: Q, out: number[] = [0, 0, 0, 0]): number[] {
  const x = a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], y = a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], z = a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], w = a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]
  out[0] = x; out[1] = y; out[2] = z; out[3] = w
  return out
}
function qaxis(x: number, y: number, z: number, ang: number, out: number[] = [0, 0, 0, 0]): number[] { const s = Math.sin(ang / 2); out[0] = x * s; out[1] = y * s; out[2] = z * s; out[3] = Math.cos(ang / 2); return out }
/** The shortest turn taking direction a onto direction b. */
function qfromTo(a: ArrayLike<number>, b: ArrayLike<number>, out: number[] = [0, 0, 0, 0]): number[] {
  const la = Math.hypot(a[0], a[1], a[2]) || 1, lb = Math.hypot(b[0], b[1], b[2]) || 1
  const ax = a[0] / la, ay = a[1] / la, az = a[2] / la, bx = b[0] / lb, by = b[1] / lb, bz = b[2] / lb
  const d = ax * bx + ay * by + az * bz
  if (d > 0.999999) { out[0] = 0; out[1] = 0; out[2] = 0; out[3] = 1; return out }
  const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx, w = 1 + d
  const n = Math.hypot(cx, cy, cz, w) || 1
  out[0] = cx / n; out[1] = cy / n; out[2] = cz / n; out[3] = w / n
  return out
}
/** The turn of a 4 × 4 (column-major, no scale) as a quaternion. */
function qOfMat(m: ArrayLike<number>, out: number[]): number[] {
  const m00 = m[0], m10 = m[1], m20 = m[2], m01 = m[4], m11 = m[5], m21 = m[6], m02 = m[8], m12 = m[9], m22 = m[10], tr = m00 + m11 + m22
  if (tr > 0) { const s = 0.5 / Math.sqrt(tr + 1); out[3] = 0.25 / s; out[0] = (m21 - m12) * s; out[1] = (m02 - m20) * s; out[2] = (m10 - m01) * s }
  else if (m00 > m11 && m00 > m22) { const s = 2 * Math.sqrt(1 + m00 - m11 - m22); out[3] = (m21 - m12) / s; out[0] = 0.25 * s; out[1] = (m01 + m10) / s; out[2] = (m02 + m20) / s }
  else if (m11 > m22) { const s = 2 * Math.sqrt(1 + m11 - m00 - m22); out[3] = (m02 - m20) / s; out[0] = (m01 + m10) / s; out[1] = 0.25 * s; out[2] = (m12 + m21) / s }
  else { const s = 2 * Math.sqrt(1 + m22 - m00 - m11); out[3] = (m10 - m01) / s; out[0] = (m02 + m20) / s; out[1] = (m12 + m21) / s; out[2] = 0.25 * s }
  return out
}
/** Turn a 4 × 4's rotation by q (pre-multiplied: a turn in model space), its origin kept. */
function turnMat(m: Float32Array, q: Q): void {
  const x = q[0], y = q[1], z = q[2], w = q[3]
  const r0 = 1 - 2 * (y * y + z * z), r1 = 2 * (x * y + w * z), r2 = 2 * (x * z - w * y), r3 = 2 * (x * y - w * z), r4 = 1 - 2 * (x * x + z * z), r5 = 2 * (y * z + w * x), r6 = 2 * (x * z + w * y), r7 = 2 * (y * z - w * x), r8 = 1 - 2 * (x * x + y * y)
  for (let c = 0; c < 3; c++) {
    const a = m[c * 4], b = m[c * 4 + 1], e = m[c * 4 + 2]
    m[c * 4] = r0 * a + r3 * b + r6 * e; m[c * 4 + 1] = r1 * a + r4 * b + r7 * e; m[c * 4 + 2] = r2 * a + r5 * b + r8 * e
  }
}
function rotV(q: Q, v: ArrayLike<number>, out: number[] = [0, 0, 0]): number[] {
  const x = q[0], y = q[1], z = q[2], w = q[3], vx = v[0], vy = v[1], vz = v[2]
  const ix = w * vx + y * vz - z * vy, iy = w * vy + z * vx - x * vz, iz = w * vz + x * vy - y * vx, iw = -x * vx - y * vy - z * vz
  out[0] = ix * w + iw * -x + iy * -z - iz * -y; out[1] = iy * w + iw * -y + iz * -x - ix * -z; out[2] = iz * w + iw * -z + ix * -y - iy * -x
  return out
}
const _skin = new Float32Array(16)

/** The yaw (about +y) a quaternion turns the forward axis (−z) by. */
function yawOf(q: Q, o = 0): number {
  const x = q[o], y = q[o + 1], z = q[o + 2], w = q[o + 3]
  const fx = -(2 * (x * z + w * y)), fz = -(1 - 2 * (x * x + y * y))
  return Math.atan2(-fx, -fz)
}

// ------------------------------------------------------------------------------------------------- the GLB's skin + clips
/** THE SKIN (2026-11-09: the hero's atlas — his body and clothes, his hair, his eyes — beside the GLB as WebP, colour and
 *  normals, scripts/oth/hero.py): decoded once, shared by ours and every co-op player's walker. */
let skinTex: Promise<[GFX.Texture, GFX.Texture]> | null = null
async function webpTexture(url: string, srgb: boolean): Promise<GFX.Texture> {
  const bmp = await createImageBitmap(await (await fetch(url)).blob(), { imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' } as ImageBitmapOptions)
  const t = new GFX.Texture(bmp)
  t.flipY = false
  if (srgb) t.colorSpace = GFX.SRGBColorSpace
  t.anisotropy = 4
  t.needsUpdate = true
  return t
}
/** The skin's colour and its normal map (linear). */
/** (his relief, 0.21 MB, once the player's in — later.ts: flat till then, he's in the car) */
let skinRelief: Promise<GFX.Texture> | null = null
const reliefLater = (): Promise<GFX.Texture> => (skinRelief ??= onceIn(500).then(() => webpTexture(skinNormalUrl, false)))
function skinTexture(): Promise<[GFX.Texture, GFX.Texture]> {
  return (skinTex ??= webpTexture(skinUrl, true).then((t) => [t, new GFX.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1)]))
}
function readGlb(buf: ArrayBuffer): { json: any; bin: ArrayBuffer } {
  const dv = new DataView(buf)
  let o = 12, json: any = null, bin: ArrayBuffer | null = null
  while (o < dv.getUint32(8, true)) {
    const len = dv.getUint32(o, true), type = dv.getUint32(o + 4, true)
    if (type === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, o + 8, len)))
    else if (type === 0x004e4942) bin = buf.slice(o + 8, o + 8 + len)
    o += 8 + len
  }
  return { json, bin: bin! }
}
function floats(json: any, bin: ArrayBuffer, i: number): Float32Array {
  const a = json.accessors[i], bv = json.bufferViews[a.bufferView], n = ({ SCALAR: 1, VEC3: 3, VEC4: 4, MAT4: 16 } as Record<string, number>)[a.type]
  // (the rotation keys as NORMALIZED SHORTS — scripts/oth/animquant.mjs, 2026-12-13: half the bytes, ≈ 0.004°)
  if (a.componentType === 5122) {
    const at = (bv.byteOffset ?? 0) + (a.byteOffset ?? 0), s = new Int16Array(bin.slice(at, at + a.count * n * 2)), o = new Float32Array(s.length)
    for (let k = 0; k < s.length; k++) o[k] = Math.max(-1, s[k] / 32767)
    return o
  }
  return new Float32Array(bin.slice((bv.byteOffset ?? 0) + (a.byteOffset ?? 0), (bv.byteOffset ?? 0) + (a.byteOffset ?? 0) + a.count * n * 4))
}

type State = 'move' | 'jump' | 'air' | 'land' | 'action' | 'hidden' | 'seated'
/** A file of clips, fetched once for everyone who plays them. */
const clipFiles = new Map<string, Promise<ArrayBuffer>>()
/** The character's own file (unpacked), fetched once for every walker made of it (load). */
const GLB_BYTES = new Map<string, Promise<ArrayBuffer>>()
/** a file's loader parse begun early (Character.prefetch — the hero's, while the world is built: its Draco and images
 *  decoded off the thread meanwhile); taken by the first load of it, the rest parse their own copy */
const GLB_PARSED = new Map<string, Promise<{ buf: ArrayBuffer; gltf: unknown; tex: unknown }>>()

export class Character {
  readonly root = new GFX.Group()
  /** Where the feet are (world) and the heading (rad, 0 = facing −z, + turns left — the game's). */
  readonly pos = new GFX.Vector3()
  heading = 0
  /** Where he's DRAWN this frame (2026-12-05 — the user: "camera flickering jittering"): `pos` moves only at the 60 Hz
   *  physics steps, so on a 120 / 144 Hz screen the camera that follows it stood still two frames and jumped the third —
   *  the world juddered round him. Between the last step's start and its end at the frame's `alpha` (update), as the
   *  cars are; the step's own place where he was moved outside a step (an action, a seat, a teleport). The chase camera
   *  follows this. */
  readonly drawn = new GFX.Vector3()
  drawnHeading = 0
  private readonly stepFrom = new GFX.Vector3()
  private stepHeadFrom = 0
  private stepLive = false
  /** Touch controls (main.ts's pads). */
  readonly touch = { gas: 0, brake: 0, left: 0, right: 0, hop: 0, lean: 0, mx: 0, my: 0, sprint: 0 }
  /** The camera's yaw (main.ts): W walks away from it. */
  camYaw = 0
  /** Free to move (false: the game holds it — getting in or out, a cut). */
  control = true
  /** STEERED by the game, not the keys (the companion — Companion.ts): the way to go (world x, z — any length) and the
   *  pace (m/s: 0 stand, 1.7 walk, 4.6 run, 7.2 sprint); `face`: the way he faces whatever way he goes (rad — the
   *  enemy circling you, his eyes on you); null: the keys (with `control`). */
  steer: { x: number; z: number; pace: number; face?: number | null } | null = null
  /** The physics' terrain streamed round him (the player); false for anyone else walking (the companion). */
  leads = true
  /** What he stands in when still (the fight's `guard`); null: the idle. */
  stance: ClipName | null = null
  // A WEAPON IN HIS HANDS (Weapons.ts):
  /** asked while he is posed — after the clip and his spine's turns, before his arms are bent (so what it reads of him
   *  is THIS frame's: nothing lags as he runs or turns): it fills `grip`. */
  handIK: (() => void) | null = null
  /** WHERE HIS HANDS GO, in HIS OWN space (m from his feet: x to his right, y up, z behind him): each wrist (`l`, `r`
   *  — taken when `lOn` / `rOn`), the way its elbow points (`lp`, `rp`), and the hand's own turn from the bind pose —
   *  the T-pose: fingers out along ±x, the palm down, the thumb forward — as a quaternion (`lq`, `rq`, when `lqOn` /
   *  `rqOn`); `stretch`: how far past its reach an arm may be let out (1: not at all — first person: 1.3). */
  readonly grip = { l: [0, 0, 0], r: [0, 0, 0], lp: [0, -1, 0], rp: [0, -1, 0], lq: [0, 0, 0, 1], rq: [0, 0, 0, 1], lOn: false, rOn: false, lqOn: false, rqOn: false, stretch: 1 }
  /** his chest tipped up (+) or down to where he aims (rad). */
  aimPitch = 0
  /** he FACES this way (rad) whatever way he walks — aiming: the keys strafe; null: he faces where he goes. */
  aimYaw: number | null = null
  /** his chest turned from the way he faces (rad, + to his left; a rifle at the right shoulder: −, the left shoulder
   *  forward) — his head stays on what he faces. Eased. */
  torsoYaw = 0
  private torso = 0
  /** STRAFING (aiming): the way he goes from the way he faces (rad, + to his left), and what his legs make of it — the
   *  hips turned toward it (`legTwist`, his spine turned back) and the stride played backward when he backs away. */
  private moveRel = 0
  private legTwist = 0
  private strideDir = 1
  private backK = 0
  /** what his hands hold (their fingers); null: as the clip says. */
  holdPose: HandPose | null = null
  /** his pace with it (a heavy rifle, the scope: < 1). */
  paceK = 1
  /** STUNNED (the thunder blade): no moving, no striking, till this time (s, performance.now() / 1000). */
  stunUntil = 0
  /** ROOTED: a strike or a reaction is playing — his feet still till it ends. */
  private rooted = false
  /** Each fight clip's blow (s into it). */
  private readonly hitAt = new Map<string, number>()
  /** DOWN (the fight): knocked off his feet — 0 falling, 1 lying (t s more), 2 getting up (till the clip's `endP`). */
  private down: { phase: 0 | 1 | 2 | 3; t: number; endP: number; then?: () => void; clip: ClipName; rise: boolean } | null = null
  /** HIT-STOP: his pose held (s left) — the frame a blow lands, both of them still on it. */
  private stop = 0
  hitStop(s: number): void { this.stop = Math.max(this.stop, s) }
  /** KNOCKED BACK: thrown (m/s, the world's x and z) — it dies away in a third of a second; he's carried by it through
   *  whatever he's doing (the controller: a wall stops him). */
  private kbx = 0
  private kbz = 0
  push(vx: number, vz: number): void { this.kbx += vx; this.kbz += vz }
  /** MOVED BODILY by (dx, dz) at once (a car has come onto where he stands — main.ts `carShove`: out of it, whatever
   *  he's doing on foot; the controller would only stop HIM walking into IT). */
  shove(dx: number, dz: number): void {
    if (!this.body || this.ride || this.seat) return
    const t = this.body.translation()
    this.body.setTranslation({ x: t.x + dx, y: t.y, z: t.z + dz }, true)
    this.pos.x += dx
    this.pos.z += dz
  }
  /** He faces one way and goes another (aiming; steered with `face`): his legs turn to it (pose). */
  private strafes = false
  /** How far into the clip playing (s). */
  get clipTime(): number { return this.cur?.t ?? 0 }
  state: State = 'hidden'
  /** Ground speed (m/s) and vertical (m/s). */
  speed = 0
  private vy = 0
  private grounded = true
  private airT = 0
  // the skeleton, the clips, the playing
  private bones: Bone[] = []
  private clips = new Map<string, Clip>()
  private cur: { clip: Clip; t: number; rate: number } | null = null
  private prev: { clip: Clip; t: number; rate: number } | null = null
  private fade = 1
  private fadeT = 0.2
  private onEnd: (() => void) | null = null
  /** An UPPER-BODY layer (the jumps: their legs, the run's / the idle's arms — the clip's own fling their arms out:
   *  "like Superman"): the clip whose spine and arms are mixed in, and how much. */
  private upper: { clip: Clip; t: number; w: number } | null = null
  private upperBones: number[] = []
  /** The limbs' bones (upper, lower, end): the left leg, the right; the left arm, the right. */
  private legsIdx: number[][] = []
  private armsIdx: number[][] = []
  /** The hands' turns in the bind pose (left, right). */
  private readonly handBindQ = [[0, 0, 0, 1], [0, 0, 0, 1]]
  /** A pose's scratch (docs/PERF.md "the garbage"): its quaternions and points, handed out in turn, taken back at the
   *  next pose — the posts keep theirs for the frame. */
  private readonly q4s: number[][] = Array.from({ length: 160 }, () => [0, 0, 0, 1])
  private readonly v3s: number[][] = Array.from({ length: 160 }, () => [0, 0, 0])
  private qn = 0
  private vn = 0
  private q4(): number[] { return this.q4s[this.qn++ % 160] }
  private v3(): number[] { return this.v3s[this.vn++ % 160] }
  private readonly upT = new Float32Array(NB_MAX * 3)
  private readonly upR = new Float32Array(NB_MAX * 4)
  private readonly lt: Float32Array = new Float32Array(NB_MAX * 3)
  private readonly lr: Float32Array = new Float32Array(NB_MAX * 4)
  private readonly tmpT = new Float32Array(NB_MAX * 3)
  private readonly tmpR = new Float32Array(NB_MAX * 4)
  private readonly world: Float32Array[] = []
  private readonly bonesU = new Float32Array(NB_MAX * 12)
  private mesh: GFX.Mesh | null = null
  private readonly uniforms: Record<string, GFX.IUniform>
  private readonly shadow: GFX.Mesh
  private readonly shadowBase: Float32Array
  // the controller
  private body: any = null
  private col: any = null
  private cc: any = null
  private readonly keys = new Set<string>()
  private hipsRest: Float32Array = new Float32Array(3)
  /** A jump's take-off still to come (s: the standing jump's crouch) and the key held since the last (no repeats). */
  private takeoff = 0
  private jumpHeld = false
  // GTA-STYLE LOCOMOTION (2026-11-05, the user: "how walking and jumping work in GTA 4 and 5 — that much realism"):
  /** One stride phase (0 … 1) shared by walk / run / sprint, each clip lined up on it (its left foot forward at 0). */
  private phase = 0
  private idleT = 0
  private readonly locoOff = new Map<string, number>()
  private readonly stride = new Map<string, number>()
  /** Turn rate (rad/s), acceleration (m/s²) — the lean into a turn, forward on a start — and the eased lean. */
  private turnRate = 0
  private accel = 0
  private leanR = 0
  private leanP = 0
  /** The head toward where the camera looks (rad, eased). */
  private look = 0
  /** SEATED in a car (2026-11-05: the driver seen through the windows, and in first person): the car's root, where
   *  the character's feet-origin sits in car space, and where the hands go on the rim (car space) — null: free. */
  private seat: { car: GFX.Object3D; at: GFX.Vector3; hands: () => [GFX.Vector3, GFX.Vector3] | null } | null = null
  /** ON A BIKE (2026-11-05: the skinned character rides — the segment rider cracked at the hips and the wrists): the
   *  bike's root and its rider targets (Bike.riderT, bike space), and its thrown rider's body in a crash. */
  private ride: { root: GFX.Object3D; t: { hip: number[]; lean: number; grips: number[][]; ankles: number[][] }; bail: () => { x: number; y: number; z: number; qx: number; qy: number; qz: number; qw: number } | null } | null = null
  /** First person: the head shrunk away (the camera is in it) — and whatever of him is within NEAR_CUT of the eye cut
   *  away. 2026-12-07, the user's video (the Kestrel, first person, looking back): his shoulder and upper arm, a few
   *  centimetres from the camera, were sliced by the near plane into big brown slabs that flashed over the rear seats
   *  as he breathed — read as the seats "z-fighting". */
  get hideHead(): boolean { return this.headHidden }
  set hideHead(on: boolean) { this.headHidden = on; const u = this.uniforms?.uNearCut; if (u) u.value = on ? NEAR_CUT : 0 }
  private headHidden = false
  /** Foot IK: its weight (0 … 1), the pelvis drop (m), eased. */
  private ikW = 0
  private pelvis = 0
  private readonly post: (number[] | null)[] = []
  private readonly lt2 = new Float32Array(NB_MAX * 3)
  private readonly lr2 = new Float32Array(NB_MAX * 4)
  private readonly lt3 = new Float32Array(NB_MAX * 3)
  private readonly lr3 = new Float32Array(NB_MAX * 4)
  private bi: Record<string, number> = {}
  /** Each jump clip's air (take-off, touch-down: s), from its hips. */
  private readonly air = new Map<string, [number, number]>()
  private hipsIndex = 0
  /** THE EYES (first person's camera): between them, just behind their surface, in the head bone's frame — found on the
   *  mesh at load (the nose's tip, the eyes 3.8 cm over it: rider.py's face marks). */
  private readonly eyeLocal = new Float32Array([0, 0.1, -0.08])
  /** THE FINGERS (see HAND_POSES): each digit bone, its curl axis in its own frame, its hand (0 left, 1 right), digit
   *  (0 the thumb … 4 the little finger) and joint (0 the knuckle … 2 the tip's). */
  private readonly digits: { b: number; ax: number; ay: number; az: number; hand: number; d: number; j: number }[] = []
  /** Each hand's curl now (degrees, eased toward its pose): [digit × 3 + joint]. */
  private readonly curl = [new Float32Array(15), new Float32Array(15)]
  private dtPose = 0

  constructor(private readonly map: MapData, private readonly physics: OthPhysics, atmos: Atmosphere, shadow: TerrainShadow, farGrid: GFX.Vector4) {
    this.uniforms = {
      ...atmos.uniforms, ...shadow.uniforms, uFarGrid: { value: farGrid }, uMap: { value: null }, uNormalMap: { value: null }, uPaintMask: { value: null },
      uPaint: { value: new GFX.Color(1, 1, 1) }, uSunHere: { value: 1 }, uCoat: { value: 0 }, uSnowCoat: { value: 0 }, uCoatColor: { value: new GFX.Color(0.8, 0.6, 0.42) }, uCarBase: { value: 0 }, uMatte: { value: 0 },
      'uBones[0]': { value: this.bonesU }, uTintBox: { value: new GFX.Vector4(0, 0, 0, 0) }, uNearCut: { value: 0 },
    }
    const sg = new GFX.PlaneGeometry(1, 1, 4, 4).rotateX(-Math.PI / 2)
    this.shadow = new GFX.Mesh(sg, new GFX.ShaderMaterial({
      glslVersion: GFX.GLSL3,
      uniforms: { uMist: atmos.uniforms.uMist },
      vertexShader: /* glsl */ `out vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `layout(location = 0) out highp vec4 outColor; in vec2 vUv; uniform float uMist;
        void main() { vec2 q = (vUv - 0.5) * 2.0; float d = length(q); outColor = vec4(0.06, 0.04, 0.05, 0.5 * (1.0 - smoothstep(0.25, 1.0, d)) * (1.0 - 0.75 * uMist * uMist)); }`,
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    }))
    this.shadow.frustumCulled = false
    this.shadow.renderOrder = 2
    this.shadowBase = (sg.attributes.position.array as Float32Array).slice()
    this.root.visible = this.shadow.visible = false
    window.addEventListener('keydown', (e) => this.keys.add(e.code))
    window.addEventListener('keyup', (e) => this.keys.delete(e.code))
    window.addEventListener('blur', () => this.keys.clear())
  }

  get shadowMesh(): GFX.Mesh { return this.shadow }
  /** Its model loaded (else the bikes keep their own segment rider). */
  get loaded(): boolean { return !!this.mesh }
  get visible(): boolean { return this.state !== 'hidden' }

  /** The mesh (Draco, via the game's loader) and the skin + clips (read here: the loader keeps neither). */
  /** (the load's start — main.ts: the file fetched and unpacked while the world is built; load() takes the same bytes) */
  static prefetch(url: string): void {
    if (GLB_BYTES.has(url)) return
    const bytes = fetch(url).then((r) => r.arrayBuffer()).then(GFX.unpacked)
    GLB_BYTES.set(url, bytes)
    bytes.catch(() => GLB_BYTES.delete(url))
    // (2026-12-21, optimizing the load: the parse too — the hero waited ~1 s for it after the world was built)
    const parsed = Promise.all([bytes.then((b) => b.slice(0)), skinTexture()]).then(async ([buf, tex]) => ({ buf, tex, gltf: await new GFX.GLTFLoader().setDRACOLoader(new GFX.DRACOLoader().setDecoderPath(asset('draco/'))).parse(buf.slice(0), url) }))
    parsed.catch(() => GLB_PARSED.delete(url))
    GLB_PARSED.set(url, parsed)
  }
  async load(url: string): Promise<void> {
    // (one download: the file read here for its skin and clips, and the same bytes handed to the loader — it was
    //  fetched twice, 1.2 MB each)
    // (and ONE A PAGE: the hero, the companion and the film's friends' drivers share the bytes — each its own copy, the
    //  loader may hand its buffer on; the HTTP cache alone isn't enough where it's off or cold — 2026-12-10)
    let bytes = GLB_BYTES.get(url)
    if (!bytes) { bytes = fetch(url).then((r) => r.arrayBuffer()).then(GFX.unpacked); GLB_BYTES.set(url, bytes); bytes.catch(() => GLB_BYTES.delete(url)) }
    const early = GLB_PARSED.get(url)
    GLB_PARSED.delete(url)
    let buf: ArrayBuffer, tex: Awaited<ReturnType<typeof skinTexture>>, gltf: Awaited<ReturnType<GFX.GLTFLoader['parse']>>
    if (early) {
      const e = await early
      buf = e.buf; tex = e.tex as typeof tex; gltf = e.gltf as typeof gltf
    } else {
      ;[buf, tex] = await Promise.all([bytes.then((b) => b.slice(0)), skinTexture()])   // (unpacked: gzipped at build — gfx/gltf.ts)
      gltf = await new GFX.GLTFLoader().setDRACOLoader(new GFX.DRACOLoader().setDecoderPath(asset('draco/'))).parse(buf.slice(0), url)
    }
    // (loaded IN PLAY — the companion, a friend: a few ms a frame, breath.ts)
    let since = 0
    const rest = async (): Promise<void> => { if (performance.now() - since > 3) { await turnOr(() => Promise.resolve()); since = performance.now() } }
    await rest()
    const { json, bin } = readGlb(buf)
    const skin = json.skins[0], joints: number[] = skin.joints
    const ibm = floats(json, bin, skin.inverseBindMatrices)
    const nodeToBone = new Map<number, number>(joints.map((n, i) => [n, i]))
    const parentOf = new Map<number, number>()
    json.nodes.forEach((n: any, i: number) => (n.children ?? []).forEach((c: number) => parentOf.set(c, i)))
    this.bones = joints.map((n, i) => {
      const nd = json.nodes[n]
      const p = parentOf.get(n)
      return { name: nd.name, parent: p !== undefined && nodeToBone.has(p) ? nodeToBone.get(p)! : -1, t: new Float32Array(nd.translation ?? [0, 0, 0]), r: new Float32Array(nd.rotation ?? [0, 0, 1, 0].map((_, k) => (k === 3 ? 1 : 0))), ibm: ibm.slice(i * 16, i * 16 + 16) }
    })
    for (let i = 0; i < this.bones.length; i++) this.world.push(new Float32Array(16))
    this.hipsIndex = this.bones.findIndex((b) => /Hips$/.test(b.name))
    // (the ARMS only: a jump keeps its own legs and body, its arms mostly the run's / the idle's — closer to the sides)
    this.upperBones = this.bones.map((b, i) => (/(Shoulder|Arm|ForeArm|Hand)$/.test(b.name) ? i : -1)).filter((i) => i >= 0)
    this.hipsRest = this.bones[this.hipsIndex].t.slice()
    const skel = json.nodes.find((n: any) => n.extras?.clips)
    const info: Record<string, { loop: boolean; speed: number }> = skel ? JSON.parse(skel.extras.clips) : {}
    for (const a of json.animations ?? []) {
      await rest()
      const channels: Channel[] = []
      let dur = 0
      for (const c of a.channels) {
        const b = nodeToBone.get(c.target.node)
        if (b === undefined || (c.target.path !== 'rotation' && c.target.path !== 'translation')) continue
        if (c.target.path === 'translation' && b !== this.hipsIndex) continue // (only the hips travel)
        const s = a.samplers[c.sampler], times = floats(json, bin, s.input), values = floats(json, bin, s.output)
        dur = Math.max(dur, times[times.length - 1])
        channels.push({ bone: b, path: c.target.path, times, values })
      }
      // (every clip from 0: hero_fit.py's export starts them a frame in — a held first frame, a loop's seam stutter)
      let t0 = Infinity
      for (const ch of channels) t0 = Math.min(t0, ch.times[0])
      if (t0 > 0 && t0 < Infinity) { for (const ch of channels) for (let i = 0; i < ch.times.length; i++) ch.times[i] -= t0; dur -= t0 }
      // the JUMPS and the landing are played where the controller puts the body: their hips' own travel and rise taken
      // out (the clip's 0.56 m on top of the physics' — the user: "the jump is like Superman"), their crouch kept
      if (a.name === 'jump' || a.name === 'jump_run' || a.name === 'land') {
        const h = channels.find((c) => c.bone === this.hipsIndex && c.path === 'translation')
        // (the jumps' AIR: when the hips rise back through where they started after the crouch, and come down through it
        //  again — the game times the take-off and plays the air over the physics' — 2026-11-05: GTA-like clips now)
        if (h && a.name !== 'land') {
          const n = h.times.length, y = (i: number) => h.values[i * 3 + 1], y0 = y(0)
          let lo = 0
          for (let i = 0; i < n / 2; i++) if (y(i) < y(lo)) lo = i
          let up = lo
          while (up < n - 1 && y(up) < y0 + 0.02) up++
          let dn = up
          while (dn < n - 1 && y(dn) > y0) dn++
          this.air.set(a.name, [h.times[up], h.times[Math.max(dn, up + 1)]])
        }
        if (h) for (let i = 0; i < h.values.length / 3; i++) { h.values[i * 3] = this.hipsRest[0]; h.values[i * 3 + 2] = this.hipsRest[2]; h.values[i * 3 + 1] = Math.min(h.values[i * 3 + 1], this.hipsRest[1]) }
      }
      this.clips.set(a.name, { name: a.name, dur, loop: info[a.name]?.loop ?? false, speed: info[a.name]?.speed ?? 0, channels })
    }
    // THE LOCOMOTION BLEND: a clip of its own ('loco', sampled from walk / run / sprint / idle by the speed)
    this.clips.set('loco', { name: 'loco', dur: 1, loop: true, speed: 0, channels: [] })
    this.bones.forEach((b, i) => { this.bi[b.name.replace(/^.*:/, '')] = i; this.post.push(null) })
    this.legsIdx = [['LeftUpLeg', 'LeftLeg', 'LeftFoot'], ['RightUpLeg', 'RightLeg', 'RightFoot']].map((l) => l.map((n) => this.bi[n]))
    this.armsIdx = [['LeftArm', 'LeftForeArm', 'LeftHand'], ['RightArm', 'RightForeArm', 'RightHand']].map((l) => l.map((n) => this.bi[n]))
    // THE FINGERS' AXES: the bind pose's FK; each digit bone's direction (to the next joint; the tip's, from the last)
    // × the palm's normal, into the bone's own frame (its bind turn's columns)
    for (let b = 0; b < this.bones.length; b++) { this.lt2.set(this.bones[b].t, b * 3); this.lr2.set(this.bones[b].r, b * 4) }
    this.fk(this.lt2, this.lr2)
    if (this.bi.LeftHand !== undefined && this.bi.RightHand !== undefined) {
      qOfMat(this.world[this.bi.LeftHand], this.handBindQ[0]); qOfMat(this.world[this.bi.RightHand], this.handBindQ[1])
    }
    // (the jacket's bounds in the bind pose — tint: the hips to the neck, wrist to wrist)
    if (this.bi.Neck !== undefined && this.bi.LeftHand !== undefined) (this.uniforms.uTintBox.value as GFX.Vector4).set(this.wpos(this.hipsIndex)[1] - 0.03, this.wpos(this.bi.Neck)[1] - 0.005, Math.abs(this.wpos(this.bi.LeftHand)[0]) - 0.035, (this.uniforms.uTintBox.value as GFX.Vector4).w)
    for (let hand = 0; hand < 2; hand++) {
      DIGITS.forEach((dg, d) => {
        const pre = (hand ? 'RightHand' : 'LeftHand') + dg
        for (let j = 0; j < 3; j++) {
          const b = this.bi[pre + (j + 1)]
          if (b === undefined) return
          const nx = this.bi[pre + (j + 2)], pv = j > 0 ? this.bi[pre + j] : undefined
          const p = this.wpos(b), q = nx !== undefined ? this.wpos(nx) : null, o = pv !== undefined ? this.wpos(pv) : null
          const dir = q ? [q[0] - p[0], q[1] - p[1], q[2] - p[2]] : o ? [p[0] - o[0], p[1] - o[1], p[2] - o[2]] : [hand ? 1 : -1, 0, 0]
          const n = d === 0 ? THUMB_N : PALM_N
          let a = [dir[1] * n[2] - dir[2] * n[1], dir[2] * n[0] - dir[0] * n[2], dir[0] * n[1] - dir[1] * n[0]]
          const al = Math.hypot(a[0], a[1], a[2]) || 1; a = a.map((v) => v / al)
          const w = this.world[b], cl = (c: number) => Math.hypot(w[c], w[c + 1], w[c + 2]) || 1
          this.digits.push({ b, hand, d, j, ax: (w[0] * a[0] + w[1] * a[1] + w[2] * a[2]) / cl(0), ay: (w[4] * a[0] + w[5] * a[1] + w[6] * a[2]) / cl(4), az: (w[8] * a[0] + w[9] * a[1] + w[10] * a[2]) / cl(8) })
        }
      })
    }
    for (const n of ['walk', 'run', 'sprint']) {
      const c = this.clips.get(n)
      if (!c) continue
      await rest()
      // (each cycle's start put where its LEFT FOOT is furthest forward: the clips step together)
      let best = 0, bz = 9
      for (let k = 0; k < 24; k++) {
        const t = (k / 24) * c.dur
        this.sample({ clip: c, t }, this.lt2, this.lr2)
        this.fk(this.lt2, this.lr2)
        const z = this.world[this.bi.LeftFoot][14]
        if (z < bz) { bz = z; best = k / 24 }
      }
      this.locoOff.set(n, best)
      this.stride.set(n, Math.max(0.8, c.speed * c.dur))
    }
    // (Mixamo's fast run travels less than it runs: its stride at least a sprinter's)
    this.stride.set('sprint', Math.max(this.stride.get('sprint') ?? 0, (this.stride.get('run') ?? 3.5) * 1.25))
    // the mesh: every primitive merged (its UVs into the skin), joints / weights as floats
    const pos: number[] = [], nor: number[] = [], uvs: number[] = [], jn: number[] = [], wt: number[] = [], idx: number[] = []
    gltf.scene.updateMatrixWorld(true)
    await rest()
    const skins: GFX.Mesh[] = []
    gltf.scene.traverse((o: GFX.Object3D) => { if ((o as GFX.Mesh).isMesh) skins.push(o as GFX.Mesh) })
    for (const m of skins) {
      const g = m.geometry, P = g.attributes.position, N = g.attributes.normal, UV = g.attributes.uv, Jn = g.attributes.joints_0, W = g.attributes.weights_0
      if (!Jn || !W) continue
      const base = pos.length / 3
      for (let i = 0; i < P.count; i++) {
        if ((i & 255) === 255) await rest()
        pos.push(P.getX(i), P.getY(i), P.getZ(i))
        nor.push(N.getX(i), N.getY(i), N.getZ(i))
        uvs.push(UV ? UV.getX(i) : 0, UV ? UV.getY(i) : 0)
        jn.push(Jn.getX(i), Jn.getY(i), Jn.getZ(i), Jn.getW(i))
        const s = W.getX(i) + W.getY(i) + W.getZ(i) + W.getW(i) || 1
        wt.push(W.getX(i) / s, W.getY(i) / s, W.getZ(i) / s, W.getW(i) / s)
      }
      if (g.index) for (const k of g.index.array) idx.push(base + k)
    }
    await rest()
    this.findEyes(pos, jn, wt)
    await rest()
    const geo = new GFX.BufferGeometry()
    geo.setAttribute('position', new GFX.Float32BufferAttribute(pos, 3))
    geo.setAttribute('normal', new GFX.Float32BufferAttribute(nor, 3))
    geo.setAttribute('uv', new GFX.Float32BufferAttribute(uvs, 2))
    geo.setAttribute('aJoints', new GFX.Float32BufferAttribute(jn, 4))
    geo.setAttribute('aWeights', new GFX.Float32BufferAttribute(wt, 4))
    geo.setIndex(idx)
    geo.computeBoundingSphere()
    this.uniforms.uMap.value = tex[0]
    this.uniforms.uNormalMap.value = tex[1]
    void reliefLater().then((t) => { for (const u of [this.uniforms, mat.uniforms]) u.uNormalMap.value = t; }).catch((e) => console.warn('the character\'s relief', e))
    // (USE_NORMALMAP_OTH: his muscles and the cloth's weave lit)
    const mat = new GFX.ShaderMaterial({ glslVersion: GFX.GLSL3, uniforms: this.uniforms, defines: { OTH_SPEC: '', MIST_K: '0.45', NO_GRAIN: '', USE_MAP_OTH: '', USE_NORMALMAP_OTH: '', OTH_NEARCUT: '' }, vertexShader: VERT, fragmentShader: VEHICLE_FRAG_SRC() })
    this.mesh = new GFX.Mesh(geo, mat)
    this.mesh.frustumCulled = false
    this.root.add(this.mesh)
    this.play('idle')
    this.pose(0)
  }

  /** MORE CLIPS from a file of animations only (fight.glb — scripts/oth/fight.py), matched to his bones by name; after
   *  load(). Fetched once however many characters play them. */
  async loadClips(url: string): Promise<void> {
    let file = clipFiles.get(url)
    if (!file) clipFiles.set(url, (file = fetch(url).then((r) => r.arrayBuffer()).then(GFX.unpacked)))
    const { json, bin } = readGlb(await file)
    const boneOf = new Map<number, number>()
    json.nodes.forEach((n: any, i: number) => { const b = this.bones.findIndex((q) => q.name === n.name); if (b >= 0) boneOf.set(i, b) })
    const skel = json.nodes.find((n: any) => n.extras?.clips)
    const info: Record<string, { loop: boolean; speed: number; hit?: number }> = skel ? JSON.parse(skel.extras.clips) : {}
    for (const a of json.animations ?? []) {
      const channels: Channel[] = []
      let dur = 0
      for (const c of a.channels) {
        const b = boneOf.get(c.target.node)
        if (b === undefined || (c.target.path !== 'rotation' && c.target.path !== 'translation')) continue
        if (c.target.path === 'translation' && b !== this.hipsIndex) continue
        const s = a.samplers[c.sampler], times = floats(json, bin, s.input), values = floats(json, bin, s.output)
        dur = Math.max(dur, times[times.length - 1])
        channels.push({ bone: b, path: c.target.path, times, values })
      }
      this.clips.set(a.name, { name: a.name, dur, loop: info[a.name]?.loop ?? false, speed: 0, channels })
      if (info[a.name]?.hit) this.hitAt.set(a.name, info[a.name].hit!)
    }
  }
  /** His JACKET in colour `hex` (someone else than you: the companion, the enemy); null: his own. */
  tint(hex: string | null): void {
    ;(this.uniforms.uTintBox.value as GFX.Vector4).w = hex ? 1 : 0
    ;(this.uniforms.uPaint.value as GFX.Color).set(hex ?? '#ffffff')
  }
  /** When clip `name`'s blow lands (s into it at rate 1; 0: it has none). */
  hitTime(name: ClipName): number { return this.hitAt.get(name) ?? 0 }

  // ============================================================================================ the fight
  /** A STRIKE or a REACTION: the clip played where he stands, his feet still; `then` at its end. `force`: over a strike
   *  or a reaction already playing (a blow lands mid-punch). False: he isn't free to (in the air, down, seated…). */
  strike(name: ClipName, opts: { rate?: number; force?: boolean; then?: () => void } = {}): boolean {
    if (!this.clips.has(name) || !this.body || this.down) return false
    if (!opts.force && performance.now() / 1000 < this.stunUntil) return false
    if (this.state !== 'move' && !(opts.force && this.state === 'land' && this.rooted)) return false
    this.state = 'land'
    this.rooted = true
    this.speed = 0
    this.play(name, { fade: 0.1, rate: opts.rate ?? 1, restart: true, then: () => { this.rooted = false; this.state = 'move'; opts.then?.() } })
    return true
  }
  get striking(): boolean { return this.rooted }
  /** A STRIKE or a REACTION on a PUPPET (a co-op player, posed from their poses — no body of his own): the clip played
   *  over the stride, then the stride again. False: he hasn't the clip, or he's down. */
  puppetStrike(name: ClipName, rate = 1): boolean {
    if (!this.clips.has(name) || this.down || this.state === 'hidden' || this.state === 'seated') return false
    this.state = 'land'
    this.rooted = true
    this.play(name, { fade: 0.1, rate, restart: true, then: () => { this.rooted = false; this.state = 'move'; this.play('loco' as ClipName, { fade: 0.2 }) } })
    return true
  }
  /** Up at once (co-op: the server said so — he's back, somewhere else). */
  standUp(): void { if (this.down) this.rise() }
  get isDown(): boolean { return !!this.down }
  /** KNOCKED DOWN: he reels and falls on his back (the knockdown clip), lies `lie` s, gets up (getup_back, laid where
   *  he fell) — then free again, `then` called. His place follows the fall and the get-up. `clip`: another way down
   *  (die_back, die_fwd); `rise` false: he does not get up — `then` is called when the `lie` is over and he lies on
   *  (till he is placed again: appear). A puppet (a co-op player, no body of his own) is knocked down the same way. */
  knockdown(lie = 1, then?: () => void, clip: ClipName = 'knockdown', rise = true): boolean {
    if (!this.clips.has(clip) || this.down || (this.state !== 'move' && this.state !== 'land')) return false
    this.state = 'action'
    this.rooted = false
    this.speed = 0
    const d = (this.down = { phase: 0 as 0 | 1 | 2 | 3, t: lie, endP: 1, then, clip, rise })
    this.play(clip, { fade: 0.08, restart: true, then: () => { if (this.down === d) d.phase = 1 } })
    return true
  }
  /** (each frame, while he's down) the lying timed, the get-up laid where he fell, his feet handed back at its end. */
  private downStep(dt: number): void {
    const d = this.down
    if (!d) return
    const rot = (x: number, z: number, h: number): [number, number] => [x * Math.cos(h) + z * Math.sin(h), -x * Math.sin(h) + z * Math.cos(h)]
    if (d.phase === 1 && (d.t -= dt) <= 0) {
      if (!d.rise) { d.phase = 3; d.then?.(); return }
      const UP: ClipName = 'getup_back', T0 = 1.9, T1 = 6.3
      if (!this.clips.has(UP)) { this.rise(); return }
      // (where he lies: the fall's last frame; the get-up's lying start put on it, its head where his is)
      const k = this.lieOf(d.clip, this.clipLength(d.clip)), l = this.lieOf(UP, T0)
      const [hx, hz] = rot(k.hips[0], k.hips[2], this.heading)
      const h2 = this.heading + k.headYaw - l.headYaw
      const [lx, lz] = rot(l.hips[0], l.hips[2], h2)
      const x = this.pos.x + hx - lx, z = this.pos.z + hz - lz
      this.pos.set(x, this.ground ? this.ground(x, z, this.pos.y + 1.2) : this.map.height(x, z), z)
      this.heading = h2
      d.phase = 2
      d.endP = Math.min(1, T1 / Math.max(1e-3, this.clipLength(UP)))
      this.play(UP, { fade: 0.15, at: T0, rate: 1.8, restart: true })
    } else if (d.phase === 2 && this.progress >= d.endP) {
      const tr = this.travel(), [tx, tz] = rot(tr.dx, tr.dz, this.heading)
      const x = this.pos.x + tx, z = this.pos.z + tz
      this.pos.set(x, this.ground ? this.ground(x, z, this.pos.y + 1.2) : this.map.height(x, z), z)
      this.heading += tr.yaw
      this.rise()
    }
  }
  private rise(): void {
    const d = this.down
    this.down = null
    if (this.body) this.body.setTranslation({ x: this.pos.x, y: this.pos.y + 0.9, z: this.pos.z }, true)
    this.vy = 0
    this.grounded = true
    this.state = 'move'
    this.play('loco' as ClipName, { fade: 0.25 })
    d?.then?.()
  }

  // ============================================================================================ the clips
  has(name: ClipName): boolean { return this.clips.has(name) }
  clipLength(name: ClipName): number { return this.clips.get(name)?.dur ?? 0 }

  /** Play a clip (cross-faded from what's playing). A one-off calls `then` at its end. */
  /** (Remotes) a clip loaded yet */
  hasClip(name: ClipName): boolean { return this.clips.has(name) }
  play(name: ClipName, opts: { fade?: number; rate?: number; then?: () => void; restart?: boolean; at?: number } = {}): void {
    const clip = this.clips.get(name)
    if (!clip) { opts.then?.(); return }
    if (this.cur?.clip === clip && !opts.restart) { this.cur.rate = opts.rate ?? this.cur.rate; return }
    this.prev = this.cur
    this.cur = { clip, t: opts.at ?? 0, rate: opts.rate ?? 1 }
    this.fadeT = opts.fade ?? 0.2
    // (a fade of 0 is AT ONCE — it waited for a frame's time to pass: posed with dt 0, a film seeked, the clip before
    //  stayed whole — the film's friends stood up through their roofs, 2026-12-10)
    this.fade = this.prev && this.fadeT > 0 ? 0 : 1
    if (this.fade >= 1) this.prev = null
    this.onEnd = opts.then ?? null
  }
  /** Clip `name` held at k (0 … 1, round again past 1) of its length — the ladder's cycle by how far he has climbed
   *  (Climb.ts), not by the clock; faded into from what played. */
  scrub(name: ClipName, k: number, fade = 0.25): void {
    const clip = this.clips.get(name)
    if (!clip) return
    if (this.cur?.clip !== clip) this.play(name, { fade, rate: 0 })
    if (this.cur) { this.cur.rate = 0; this.cur.t = (((k % 1) + 1) % 1) * clip.dur }
  }
  get playing(): ClipName | null { return (this.cur?.clip.name as ClipName) ?? null }
  /** 0 … 1 through the clip playing. */
  get progress(): number { return this.cur ? Math.min(1, this.cur.t / Math.max(1e-3, this.cur.clip.dur)) : 0 }

  /** The hips' place in the clip playing, now (model space) — a one-off's travel. */
  hipsNow(out: GFX.Vector3): GFX.Vector3 {
    const i = this.hipsIndex
    return out.set(this.lt[i * 3], this.lt[i * 3 + 1], this.lt[i * 3 + 2])
  }

  /** A one-off's TRAVEL so far: the hips' move off their rest (model space, along the ground) and the turn they've
   *  made — at the clip's end main.ts hands it to the character's place and heading (getting out of the car: 1.9 m to
   *  the left, turned). */
  travel(): { dx: number; dz: number; yaw: number } {
    const i = this.hipsIndex
    return { dx: this.lt[i * 3] - this.hipsRest[0], dz: this.lt[i * 3 + 2] - this.hipsRest[2], yaw: yawOf(this.lr, i * 4) - yawOf(this.bones[i].r) }
  }
  /** A CLIP MIRRORED, LEFT FOR RIGHT (2026-11-28 — a passenger gets in by the car's right-hand doors; Mixamo's getting
   *  in and out climb in on the left, the driver's side): each bone takes its partner's turn (Left… ↔ Right…) mirrored
   *  across his middle (x → −x), as turns in his own space — then put back on the bone's own rest frame (the partner's
   *  rest is its mirror only nearly: the difference, measured from the bind pose, taken out), and back into each bone's
   *  parent; the hips' travel mirrored. Made once, sampled at 30 a second. False: no clip `src`. */
  mirrorClip(src: ClipName, dst: ClipName): boolean {
    if (this.clips.has(dst)) return true
    const c = this.clips.get(src)
    if (!c || !this.bones.length) return false
    const nb = this.bones.length, B = this.bones
    const bare = (i: number) => B[i].name.replace(/^.*:/, '')
    const partner = B.map((_, i) => { const n = bare(i), m = n.startsWith('Left') ? 'Right' + n.slice(4) : n.startsWith('Right') ? 'Left' + n.slice(5) : n; return this.bi[m] ?? i })
    // quaternions [x y z w] at offsets
    const mul = (a: ArrayLike<number>, ao: number, b: ArrayLike<number>, bo: number, o: Float32Array, oo: number) => {
      const ax = a[ao], ay = a[ao + 1], az = a[ao + 2], aw = a[ao + 3], bx = b[bo], by = b[bo + 1], bz = b[bo + 2], bw = b[bo + 3]
      o[oo] = aw * bx + ax * bw + ay * bz - az * by; o[oo + 1] = aw * by - ax * bz + ay * bw + az * bx
      o[oo + 2] = aw * bz + ax * by - ay * bx + az * bw; o[oo + 3] = aw * bw - ax * bx - ay * by - az * bz
    }
    const conj = (a: ArrayLike<number>, ao: number, o: Float32Array, oo: number) => { o[oo] = -a[ao]; o[oo + 1] = -a[ao + 1]; o[oo + 2] = -a[ao + 2]; o[oo + 3] = a[ao + 3] }
    // (mirrored across x: a turn about x stays, about y and z reverses)
    const mir = (a: ArrayLike<number>, ao: number, o: Float32Array, oo: number) => { o[oo] = a[ao]; o[oo + 1] = -a[ao + 1]; o[oo + 2] = -a[ao + 2]; o[oo + 3] = a[ao + 3] }
    const worldQ = (R: ArrayLike<number>, W: Float32Array) => { for (let b = 0; b < nb; b++) { const p = B[b].parent; if (p < 0) for (let k = 0; k < 4; k++) W[b * 4 + k] = R[b * 4 + k]; else mul(W, p * 4, R, b * 4, W, b * 4) } }
    const rest = new Float32Array(nb * 4), Wr = new Float32Array(nb * 4), D = new Float32Array(nb * 4), t4 = new Float32Array(4), t4b = new Float32Array(4)
    for (let b = 0; b < nb; b++) rest.set(B[b].r, b * 4)
    worldQ(rest, Wr)
    // D: from the partner's rest mirrored to this bone's own rest
    for (let b = 0; b < nb; b++) { mir(Wr, partner[b] * 4, t4, 0); conj(t4, 0, t4b, 0); mul(t4b, 0, Wr, b * 4, D, b * 4) }
    const FPS = 30, n = Math.max(2, Math.ceil(c.dur * FPS) + 1)
    const times = new Float32Array(n)
    const rots = B.map(() => new Float32Array(n * 4)), hipsT = new Float32Array(n * 3)
    const T = new Float32Array(nb * 3), R = new Float32Array(nb * 4), W = new Float32Array(nb * 4), W2 = new Float32Array(nb * 4)
    for (let k = 0; k < n; k++) {
      const t = Math.min(c.dur, k / FPS)
      times[k] = t
      this.sample({ clip: c, t }, T, R)
      worldQ(R, W)
      for (let b = 0; b < nb; b++) { mir(W, partner[b] * 4, t4, 0); mul(t4, 0, D, b * 4, W2, b * 4) }
      for (let b = 0; b < nb; b++) {
        const p = B[b].parent
        if (p < 0) rots[b].set(W2.subarray(b * 4, b * 4 + 4), k * 4)
        else { conj(W2, p * 4, t4, 0); mul(t4, 0, W2, b * 4, t4b, 0); rots[b].set(t4b, k * 4) }
      }
      const h = this.hipsIndex
      hipsT[k * 3] = -T[h * 3]; hipsT[k * 3 + 1] = T[h * 3 + 1]; hipsT[k * 3 + 2] = T[h * 3 + 2]
    }
    const channels: Channel[] = B.map((_, b) => ({ bone: b, path: 'rotation' as const, times, values: rots[b] }))
    channels.push({ bone: this.hipsIndex, path: 'translation', times, values: hipsT })
    this.clips.set(dst, { name: dst, dur: c.dur, loop: c.loop, speed: c.speed, channels })
    return true
  }

  /** The hips' place at the start of clip `name` (model space): to line a one-off up with where it must start. */
  hipsAt(name: ClipName, t: number): [number, number, number] {
    const c = this.clips.get(name), ch = c?.channels.find((q) => q.bone === this.hipsIndex && q.path === 'translation')
    if (!ch) return [this.hipsRest[0], this.hipsRest[1], this.hipsRest[2]]
    const n = ch.times.length, i = Math.max(0, Math.min(n - 1, Math.round(t * (n - 1))))
    return [ch.values[i * 3], ch.values[i * 3 + 1], ch.values[i * 3 + 2]]
  }

  /** How clip `name` LIES at time `t` (s) — the get-ups: the hips (model space) and the way the head points from them
   *  (the game's heading of that direction) — to lay it where a thrown rider came to rest, his head where it is. */
  lieOf(name: ClipName, t: number): { hips: [number, number, number]; headYaw: number } {
    const c = this.clips.get(name)
    if (!c) return { hips: [0, 0, 0], headYaw: 0 }
    this.sample({ clip: c, t }, this.lt2, this.lr2)
    this.fk(this.lt2, this.lr2)
    const hp = this.world[this.hipsIndex], hd = this.world[this.bi.Head]
    return { hips: [hp[12], hp[13], hp[14]], headYaw: Math.atan2(-(hd[12] - hp[12]), -(hd[14] - hp[14])) }
  }

  /** Locomotion speed → the clips' weights (idle → walk → run → sprint, each over the last). */
  private locoW(s: number): { walk: number; run: number; sprint: number } {
    const sm = (x: number) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k) }
    return { walk: sm((s - 0.25) / 0.7), run: sm((s - 2.0) / 2.2), sprint: sm((s - 5.0) / 2.0) }
  }
  private locoSpeed(): number { return Math.max(this.speed, Math.min(1.1, Math.abs(this.turnRate) * 0.45)) }
  private sampleLoco(T: Float32Array, R: Float32Array): void {
    const idle = this.clips.get('idle')!
    this.sample({ clip: idle, t: this.idleT % idle.dur }, T, R)
    const w = this.locoW(this.locoSpeed())
    const mixIn = (name: string, k: number) => {
      const c = this.clips.get(name)
      if (!c || k <= 0) return
      this.sample({ clip: c, t: (((this.phase + (this.locoOff.get(name) ?? 0)) % 1) + 1) % 1 * c.dur }, this.lt3, this.lr3)
      for (let b = 0; b < this.bones.length; b++) {
        for (let q = 0; q < 3; q++) T[b * 3 + q] += (this.lt3[b * 3 + q] - T[b * 3 + q]) * k
        slerp(R, b * 4, this.lr3, b * 4, k, R, b * 4)
      }
    }
    mixIn('walk', w.walk); mixIn('run', w.run); mixIn('sprint', w.sprint)
  }

  private sample(c: { clip: Clip; t: number }, T: Float32Array, R: Float32Array): void {
    if (c.clip.name === 'loco') { this.sampleLoco(T, R); return }
    for (let b = 0; b < this.bones.length; b++) { T.set(this.bones[b].t, b * 3); R.set(this.bones[b].r, b * 4) }
    const t = c.t
    for (const ch of c.clip.channels) {
      const tm = ch.times, n = tm.length
      let i = 0
      if (t >= tm[n - 1]) i = n - 1
      else { let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (tm[m] <= t) lo = m; else hi = m }; i = lo }
      const j = Math.min(n - 1, i + 1), f = j > i ? Math.min(1, Math.max(0, (t - tm[i]) / (tm[j] - tm[i]))) : 0
      if (ch.path === 'rotation') slerp(ch.values, i * 4, ch.values, j * 4, f, R, ch.bone * 4)
      else for (let k = 0; k < 3; k++) T[ch.bone * 3 + k] = ch.values[i * 3 + k] + (ch.values[j * 3 + k] - ch.values[i * 3 + k]) * f
    }
  }

  /** Advance the clips and set every bone (render frame). */
  private pose(dt: number): void {
    const cur = this.cur
    if (!cur) return
    // (hit-stop: the clips all but still for its moment)
    if (this.stop > 0) { this.stop -= dt; dt *= 0.05 }
    this.dtPose = dt
    // (the stride phase: a cycle per stride length at the speed moved — the feet don't slide)
    {
      const w = this.locoW(this.locoSpeed()), st = (n: string) => this.stride.get(n) ?? 2
      const L = st('walk') + (st('run') - st('walk')) * w.run + (st('sprint') - st('run')) * w.sprint * w.run
      // (aiming, the way he goes is not the way he faces: his hips turn toward it — up to 65° — and, backing away, the
      //  stride runs backward; his spine turns back, so his chest and his weapon stay on what he aims at)
      {
        const free = this.state === 'move', mr = free && this.strafes && this.speed > 0.25 ? this.moveRel : 0
        const back = Math.abs(mr) > 1.75
        const tw = back ? Math.atan2(Math.sin(mr - Math.PI), Math.cos(mr - Math.PI)) : mr
        this.legTwist += (Math.max(-1.13, Math.min(1.13, tw)) - this.legTwist) * Math.min(1, dt * 10)
        this.strideDir = back ? -1 : 1
        this.backK += ((back ? Math.min(1, this.speed / 4) : 0) - this.backK) * Math.min(1, dt * 8)
        this.torso += ((free || this.state === 'land' ? this.torsoYaw : 0) - this.torso) * Math.min(1, dt * 9)
      }
      this.phase = (((this.phase + (this.strideDir * Math.max(this.locoSpeed(), 0.6 * w.walk) * dt) / L) % 1) + 1) % 1
      this.idleT += dt
    }
    cur.t += dt * cur.rate
    if (cur.t >= cur.clip.dur) {
      if (cur.clip.loop) cur.t %= Math.max(1e-3, cur.clip.dur)
      else {
        cur.t = cur.clip.dur
        if (this.onEnd) { const f = this.onEnd; this.onEnd = null; f() }
      }
    }
    this.sample(this.cur!, this.lt, this.lr)
    if (this.prev && this.fade < 1) {
      this.fade = Math.min(1, this.fade + dt / Math.max(1e-3, this.fadeT))
      const p = this.prev
      p.t += dt * p.rate
      if (p.clip.loop) p.t %= Math.max(1e-3, p.clip.dur)
      else p.t = Math.min(p.t, p.clip.dur)
      this.sample(p, this.tmpT, this.tmpR)
      const w = this.fade * this.fade * (3 - 2 * this.fade)
      for (let b = 0; b < this.bones.length; b++) {
        for (let k = 0; k < 3; k++) this.lt[b * 3 + k] = this.tmpT[b * 3 + k] + (this.lt[b * 3 + k] - this.tmpT[b * 3 + k]) * w
        slerp(this.tmpR, b * 4, this.lr, b * 4, w, this.lr, b * 4)
      }
      if (this.fade >= 1) this.prev = null
    }
    const up = this.upper
    if (up) {
      up.t = (up.t + dt) % Math.max(1e-3, up.clip.dur)
      this.sample(up, this.upT, this.upR)
      for (const b of this.upperBones) slerp(this.lr, b * 4, this.upR, b * 4, up.w, this.lr, b * 4)
    }
    this.skin()
  }

  /** Forward kinematics: every bone's model-space matrix from local poses, each with its post-turn (model space,
   *  about its own origin) — the lean, the head, the legs' IK. */
  private fk(T: Float32Array, R: Float32Array, posts = false): void {
    const m = _fk
    for (let b = 0; b < this.bones.length; b++) {
      compose(T, b * 3, R, b * 4, m)
      const p = this.bones[b].parent
      if (p >= 0) mul4(this.world[p], m, this.world[b]); else this.world[b].set(m)
      const q = posts ? this.post[b] : null
      if (q) turnMat(this.world[b], q)
    }
  }
  private wpos(b: number, out: number[] = [0, 0, 0]): number[] { const w = this.world[b]; out[0] = w[12]; out[1] = w[13]; out[2] = w[14]; return out }
  /** A bone's place in HIS OWN space (m from his feet), as he is posed now — for what he holds (Weapons.ts, inside
   *  `handIK`). False: no such bone. */
  jointAt(name: string, out: GFX.Vector3): boolean {
    const b = this.bi[name]
    if (b === undefined) return false
    const w = this.world[b]
    out.set(w[12], w[13], w[14])
    return true
  }
  /** His eyes in his own space, as he is posed now (first person's camera sits there). */
  eyeAt(out: GFX.Vector3): GFX.Vector3 {
    const w = this.world[this.bi.Head], e = this.eyeLocal
    return out.set(w[0] * e[0] + w[4] * e[1] + w[8] * e[2] + w[12], w[1] * e[0] + w[5] * e[1] + w[9] * e[2] + w[13], w[2] * e[0] + w[6] * e[1] + w[10] * e[2] + w[14])
  }
  /** The stride's phase (0 … 1) — what he holds rocks with it. */
  get stridePhase(): number { return this.phase }
  /** A hand's (0 left, 1 right) turn from its bind pose as he is posed now, in his own space — to ease from the clip's
   *  hold to another (Weapons.ts, inside `handIK`). */
  handTurn(i: 0 | 1, out: GFX.Quaternion): GFX.Quaternion {
    const c = qOfMat(this.world[this.armsIdx[i][2]], this.q4()), b = this.handBindQ[i], n = this.q4()
    n[0] = -b[0]; n[1] = -b[1]; n[2] = -b[2]; n[3] = b[3]
    const q = qmul(c, n, this.q4())
    return out.set(q[0], q[1], q[2], q[3])
  }
  /** The ground's height under a model-space point (world: the root's place and heading). */
  ground: ((x: number, z: number, y0: number) => number) | null = null
  private groundAt(mx: number, mz: number): number {
    const c = Math.cos(this.heading), s = Math.sin(this.heading)
    const x = this.pos.x + mx * c + mz * s, z = this.pos.z - mx * s + mz * c
    return this.ground ? this.ground(x, z, this.pos.y + 0.6) : this.map.height(x, z)
  }

  private skin(): void {
    const B = this.bi
    this.qn = 0; this.vn = 0
    for (let b = 0; b < this.bones.length; b++) this.post[b] = null
    const free = this.state === 'move' || this.state === 'land'
    // THE LEAN (GTA's banking): into a turn by its rate × the speed, forward with a start, back on a stop — the whole
    // body about the feet (the hips' turn about the ground under them)
    const roll = free ? Math.max(-0.22, Math.min(0.22, this.turnRate * this.speed * 0.03)) : 0
    const pitch = free ? -Math.max(-0.1, Math.min(0.12, this.accel * 0.018)) : 0
    this.leanR += (roll - this.leanR) * 0.15; this.leanP += (pitch - this.leanP) * 0.12
    // THE HEAD toward where the camera looks (standing and walking; most of it the head, some the neck)
    let lk = 0
    if (free && this.speed < 3) { let d = this.camYaw - this.heading; d = Math.atan2(Math.sin(d), Math.cos(d)); lk = Math.abs(d) < 2.2 ? Math.max(-1.0, Math.min(1.0, d)) : 0 }
    this.look += (lk - this.look) * 0.06
    // FOOT IK (on uneven ground): each foot's ground under it against the root's; the pelvis down for the lower one
    const legs = this.legsIdx
    this.ikW += ((free && this.grounded ? 1 : 0) - this.ikW) * 0.2
    this.fingers()
    this.fk(this.lt, this.lr)
    let d0 = 0, d1 = 0
    if (this.ikW > 0.01) {
      const a = this.wpos(legs[0][2], this.v3()), b = this.wpos(legs[1][2], this.v3())
      d0 = Math.max(-0.45, Math.min(0.35, this.groundAt(a[0], a[2]) - this.pos.y)) * this.ikW
      d1 = Math.max(-0.45, Math.min(0.35, this.groundAt(b[0], b[2]) - this.pos.y)) * this.ikW
    }
    this.pelvis += (Math.min(0, d0, d1) - this.pelvis) * 0.25
    const h = B.Hips
    this.lt[h * 3 + 1] += this.pelvis
    // the turns, in model space: the lean about the root (the hips' post: x z about the feet — a roll about +z
    // leans the head toward −x, a pitch about +x the head back), the head
    // (backing away: the run's own forward lean taken back out of his spine — he runs back upright)
    const bk = free ? this.backK * 0.26 : 0
    const lean = qmul(qaxis(0, 0, 1, this.leanR, this.q4()), qaxis(1, 0, 0, this.leanP + bk * 0.15, this.q4()), this.q4())
    // (strafing: the hips turned toward the way he goes, about their own upright — the spine turns it back below)
    const tw = free ? this.legTwist : 0, ty = this.torso, ap = free ? this.aimPitch : 0
    this.post[h] = Math.abs(tw) > 1e-3 ? qmul(lean, qaxis(0, 1, 0, tw, this.q4()), this.q4()) : lean
    const hy = this.look * 0.35 - ty * 0.5, hd = this.look * 0.45 - ty * 0.5
    if (Math.abs(hy) > 0.004 || Math.abs(hd) > 0.004) { this.post[B.Neck] = qaxis(0, 1, 0, hy, this.q4()); this.post[B.Head] = qaxis(0, 1, 0, hd, this.q4()) }
    // (the spine: the hips' turn taken back out, the chest turned for the weapon at his shoulder, tipped to where he
    //  aims — each turn in his own space, the tip last: always about the line across what he faces)
    if (B.Spine !== undefined && B.Spine1 !== undefined && B.Spine2 !== undefined && (Math.abs(tw) > 1e-3 || Math.abs(ty) > 1e-3 || Math.abs(ap) > 0.005 || bk > 1e-3)) {
      this.post[B.Spine] = qmul(qaxis(1, 0, 0, bk * 0.5, this.q4()), qaxis(0, 1, 0, -tw * 0.6 + ty * 0.3, this.q4()), this.q4())
      this.post[B.Spine1] = qmul(qaxis(1, 0, 0, ap * 0.4 + bk * 0.5, this.q4()), qaxis(0, 1, 0, -tw * 0.4 + ty * 0.35, this.q4()), this.q4())
      this.post[B.Spine2] = qmul(qaxis(1, 0, 0, ap * 0.6, this.q4()), qaxis(0, 1, 0, ty * 0.35, this.q4()), this.q4())
    }
    this.fk(this.lt, this.lr, true)
    // (the lean turned the hips about their own origin: put the body back over the feet — the root's floor)
    if (Math.abs(this.leanR) + Math.abs(this.leanP) + this.backK > 1e-4) {
      const hp = this.wpos(h, this.v3()), from = this.v3()
      from[0] = hp[0]; from[1] = hp[1] - this.pelvis; from[2] = hp[2]
      const r = rotV(lean, from, this.v3())
      this.lt[h * 3] += r[0] - hp[0]; this.lt[h * 3 + 2] += r[2] - hp[2]; this.lt[h * 3 + 1] += r[1] - (hp[1] - this.pelvis)
      this.fk(this.lt, this.lr, true)
    }
    if (this.ikW > 0.01) {
      for (let i = 0; i < 2; i++) {
        const A = this.wpos(legs[i][2], this.v3()), T = this.v3()
        T[0] = A[0]; T[1] = A[1] + (i ? d1 : d0) - this.pelvis; T[2] = A[2]
        if (Math.abs(T[1] - A[1]) < 0.005) continue
        this.twoBone(legs[i][0], legs[i][1], legs[i][2], T, true)
      }
      this.fk(this.lt, this.lr, true)
    }
    this.skinRest()
  }

  /** What each hand does now (left, right): a grip on whatever he holds or drives, open to break a fall or push up. */
  private handTarget(): [HandPose, HandPose] {
    if (this.seat || (this.ride && !this.ride.bail())) return ['grip', 'grip']
    if (this.holdPose && !this.down) return [this.holdPose, this.holdPose]
    const p = this.progress
    switch (this.cur?.clip.name) {
      case 'chop': case 'mine': case 'carry': case 'grab_ledge': case 'climb_ledge': case 'ladder_up': case 'ladder_down': case 'survey': return ['grip', 'grip']
      case 'ladder_top': return p < 0.45 ? ['grip', 'grip'] : ['relaxed', 'relaxed']
      case 'pickup': return p > 0.35 ? ['grip', 'grip'] : ['open', 'open']
      case 'open_door': return p > 0.2 && p < 0.75 ? ['grip', 'grip'] : ['relaxed', 'relaxed']
      case 'fall': case 'getup_back': case 'getup_front': case 'knockdown': case 'die_back': case 'die_fwd': case 'taunt': case 'stagger': return ['open', 'open']
      case 'knee': return ['grip', 'grip']
      case 'guard': case 'jab': case 'cross': case 'hook': case 'uppercut': case 'body_hook': case 'kick_front': case 'kick_round': case 'kick_low': case 'block': case 'block_hit': case 'dodge': case 'duck':
      case 'hit_head': case 'hit_head_l': case 'hit_head_r': case 'hit_body': case 'hit_leg': return ['fist', 'fist']
    }
    if (this.holding || this.upper?.clip.name === 'carry') return ['grip', 'grip']
    return ['relaxed', 'relaxed']
  }

  /** The fingers curled (the local turns: each digit's own, about its axis), eased toward the hands' poses. */
  private fingers(): void {
    if (!this.digits.length) return
    const tg = this.handTarget(), k = Math.min(1, this.dtPose * 12)
    for (let h = 0; h < 2; h++) {
      const P = HAND_POSES[tg[h]], c = this.curl[h]
      for (let d = 0; d < 5; d++) for (let j = 0; j < 3; j++) c[d * 3 + j] += (P[d][j] - c[d * 3 + j]) * k
    }
    const R = this.lr
    for (const g of this.digits) {
      const ang = (this.curl[g.hand][g.d * 3 + g.j] * Math.PI) / 180
      if (Math.abs(ang) < 1e-4) continue
      const s = Math.sin(ang / 2), qx = g.ax * s, qy = g.ay * s, qz = g.az * s, qw = Math.cos(ang / 2)
      const o = g.b * 4, x = R[o], y = R[o + 1], z = R[o + 2], w = R[o + 3]
      R[o] = w * qx + x * qw + y * qz - z * qy
      R[o + 1] = w * qy - x * qz + y * qw + z * qx
      R[o + 2] = w * qz + x * qy - y * qx + z * qw
      R[o + 3] = w * qw - x * qx - y * qy - z * qz
    }
  }

  /** TWO-BONE IK (model space): the chain u → l → f's end brought to T, bending in the plane it bends in now; its
   *  turns written as the bones' posts (the end's own turn kept when `keepEnd`). */
  private twoBone(u: number, l: number, f: number, T: ArrayLike<number>, keepEnd: boolean, pole: ArrayLike<number> | null = null): void {
    const H = this.wpos(u, this.v3()), K = this.wpos(l, this.v3()), A = this.wpos(f, this.v3())
    const l1 = Math.hypot(K[0] - H[0], K[1] - H[1], K[2] - H[2]), l2 = Math.hypot(A[0] - K[0], A[1] - K[1], A[2] - K[2])
    const tx = T[0] - H[0], ty = T[1] - H[1], tz = T[2] - H[2], tl = Math.hypot(tx, ty, tz) || 1
    const dd = Math.max(Math.abs(l1 - l2) + 1e-3, Math.min(l1 + l2 - 1e-3, tl))
    const dx = tx / tl, dy = ty / tl, dz = tz / tl
    const HK = this.v3(); HK[0] = K[0] - H[0]; HK[1] = K[1] - H[1]; HK[2] = K[2] - H[2]
    let px: number, py: number, pz: number
    if (pole) {
      // (the middle joint toward the pole: its part square to the reach — an elbow told where to point)
      const k = pole[0] * dx + pole[1] * dy + pole[2] * dz
      px = pole[0] - dx * k; py = pole[1] - dy * k; pz = pole[2] - dz * k
      if (Math.hypot(px, py, pz) < 1e-5) { px = HK[0]; py = HK[1]; pz = HK[2] }
    } else {
      // the bend plane: as the limb bends now (the knee forward)
      const ax = A[0] - H[0], ay = A[1] - H[1], az = A[2] - H[2]
      let nx = HK[1] * az - HK[2] * ay, ny = HK[2] * ax - HK[0] * az, nz = HK[0] * ay - HK[1] * ax
      if (Math.hypot(nx, ny, nz) < 1e-5) { nx = 1; ny = 0; nz = 0 }
      px = ny * dz - nz * dy; py = nz * dx - nx * dz; pz = nx * dy - ny * dx
      if (px * HK[0] + py * HK[1] + pz * HK[2] < 0) { px = -px; py = -py; pz = -pz }
    }
    const pl = Math.hypot(px, py, pz) || 1
    px /= pl; py /= pl; pz /= pl
    const ca = Math.max(-1, Math.min(1, (l1 * l1 + dd * dd - l2 * l2) / (2 * l1 * dd))), sa = Math.sqrt(1 - ca * ca)
    const K2 = this.v3(); K2[0] = H[0] + l1 * (dx * ca + px * sa); K2[1] = H[1] + l1 * (dy * ca + py * sa); K2[2] = H[2] + l1 * (dz * ca + pz * sa)
    const a = this.v3(); a[0] = K2[0] - H[0]; a[1] = K2[1] - H[1]; a[2] = K2[2] - H[2]
    const q1 = qfromTo(HK, a, this.q4())
    const b = this.v3(); b[0] = A[0] - K[0]; b[1] = A[1] - K[1]; b[2] = A[2] - K[2]
    const KA1 = rotV(q1, b, this.v3())
    const c = this.v3(); c[0] = T[0] - K2[0]; c[1] = T[1] - K2[1]; c[2] = T[2] - K2[2]
    const q2 = qfromTo(KA1, c, this.q4())
    this.post[u] = this.post[u] ? qmul(q1, this.post[u]!, this.q4()) : q1
    this.post[l] = this.post[l] ? qmul(q2, this.post[l]!, this.q4()) : q2
    // (the end keeps its own turn — the foot flat as it was)
    if (keepEnd) { const q12 = qmul(q2, q1, this.q4()); q12[0] = -q12[0]; q12[1] = -q12[1]; q12[2] = -q12[2]; this.post[f] = q12 }
  }

  /** The pelvis back, the hands on the wheel (seated), the skin's matrices. */
  private skinRest(): void {
    const s = _skin, B = this.bi, h = B.Hips
    // (seated, riding: the hips are the seat's — the walker's lowered pelvis taken back out. On foot it STAYS: a weapon's
    //  hands pose him again below, and without it he stood |pelvis| too high — off his feet, his hands off the weapon)
    if (this.seat || this.ride) this.lt[h * 3 + 1] -= this.pelvis
    // RIDING: the hips on the bike's, the body leant as its rider leans (from the seated clip's near-upright), the
    // arms to the grips, the legs to the ankles' places on the pedals / pegs (the feet keep their turn)
    if (this.ride && !this.ride.bail()) {
      const R = this.ride.t
      this.lt[h * 3] = R.hip[0]; this.lt[h * 3 + 1] = R.hip[1]; this.lt[h * 3 + 2] = R.hip[2]
      // (the torso — hips to neck — tipped to the rider's lean from upright, measured off the seated clip, whose car-seat
      //  recline left him bolt upright on the bike: the eye over the hips, the bars out of first person's view)
      this.post[h] = null
      this.fk(this.lt, this.lr, true)
      const hw = this.world[h], nw = this.world[B.Neck]
      const lean0 = Math.atan2(-(nw[14] - hw[14]), nw[13] - hw[13])
      this.post[h] = qaxis(1, 0, 0, -(R.lean + (this.hideHead ? FPP_SIT_UP : RIDE_LEAN) - lean0))
      this.fk(this.lt, this.lr, true)
      const limbs: [string, string, string, number[], boolean][] = [
        ['LeftArm', 'LeftForeArm', 'LeftHand', R.grips[0], false], ['RightArm', 'RightForeArm', 'RightHand', R.grips[1], false],
        ['LeftUpLeg', 'LeftLeg', 'LeftFoot', R.ankles[0], true], ['RightUpLeg', 'RightLeg', 'RightFoot', R.ankles[1], true]]
      for (const [un, ln, fn, T0, keep] of limbs) {
        const u = B[un], l = B[ln], f = B[fn]
        let T = T0
        if (!keep) {
          // (the grip is the palm's middle: the wrist ~8 cm back from it, toward the elbow)
          const A0 = this.wpos(f), K0 = this.wpos(l), bk = [K0[0] - A0[0], K0[1] - A0[1], K0[2] - A0[2]], bl = Math.hypot(bk[0], bk[1], bk[2]) || 1
          T = [T0[0] + (bk[0] / bl) * 0.08, T0[1] + (bk[1] / bl) * 0.08, T0[2] + (bk[2] / bl) * 0.08]
        }
        this.twoBone(u, l, f, T, keep)
      }
      this.fk(this.lt, this.lr, true)
    }
    // THE HANDS ON THE WHEEL (seated): each arm's two bones to its grip on the rim
    const hands = this.seat?.hands()
    if (hands) {
      const at = this.seat!.at
      for (let i = 0; i < 2; i++) {
        const u = this.armsIdx[i][0], l = this.armsIdx[i][1], f = this.armsIdx[i][2]
        // (the grip is the palm's middle: the wrist sits ~8 cm back from it, toward the elbow)
        const A0 = this.wpos(f, this.v3()), K0 = this.wpos(l, this.v3()), bx = K0[0] - A0[0], by = K0[1] - A0[1], bz = K0[2] - A0[2], bl = Math.hypot(bx, by, bz) || 1
        const Tw = this.v3()
        Tw[0] = hands[i].x - at.x + (bx / bl) * 0.08; Tw[1] = hands[i].y - at.y + (by / bl) * 0.08; Tw[2] = hands[i].z - at.z + (bz / bl) * 0.08
        this.twoBone(u, l, f, Tw, false)
      }
      this.fk(this.lt, this.lr, true)
    }
    // A WEAPON HELD (handIK → grip): each wrist put where it holds it, its elbow where it's told, the hand turned to it
    const g = this.grip
    g.lOn = g.rOn = g.lqOn = g.rqOn = false
    g.stretch = 1
    if (!this.seat && !this.ride && !this.down && this.handIK) this.handIK()
    if (g.lOn || g.rOn) {
      // (first person's weapon is held where the view shows it best, further than an arm reaches: the forearm and the
      //  hand let out — up to `stretch` — as every first-person game's arms are)
      if (g.stretch > 1) {
        let any = false
        for (let i = 0; i < 2; i++) {
          if (!(i ? g.rOn : g.lOn)) continue
          const u = this.armsIdx[i][0], l = this.armsIdx[i][1], f = this.armsIdx[i][2], T = i ? g.r : g.l, H = this.world[u]
          const reach = Math.hypot(this.lt[l * 3], this.lt[l * 3 + 1], this.lt[l * 3 + 2]) + Math.hypot(this.lt[f * 3], this.lt[f * 3 + 1], this.lt[f * 3 + 2])
          const k = Math.min(g.stretch, Math.hypot(T[0] - H[12], T[1] - H[13], T[2] - H[14]) / (reach * 0.97))
          if (k <= 1) continue
          for (const b of [l, f]) { this.lt[b * 3] *= k; this.lt[b * 3 + 1] *= k; this.lt[b * 3 + 2] *= k }
          any = true
        }
        if (any) this.fk(this.lt, this.lr, true)
      }
      if (g.lOn) this.twoBone(this.armsIdx[0][0], this.armsIdx[0][1], this.armsIdx[0][2], g.l, false, g.lp)
      if (g.rOn) this.twoBone(this.armsIdx[1][0], this.armsIdx[1][1], this.armsIdx[1][2], g.r, false, g.rp)
      this.fk(this.lt, this.lr, true)
    }
    if (g.lqOn || g.rqOn) {
      // (the hand's own turn: what it must be — its bind pose turned by `lq` / `rq` — over what the arm left it)
      for (let i = 0; i < 2; i++) {
        if (!(i ? g.rqOn : g.lqOn)) continue
        const f = this.armsIdx[i][2], cur = qOfMat(this.world[f], this.q4())
        cur[0] = -cur[0]; cur[1] = -cur[1]; cur[2] = -cur[2]
        const q = qmul(qmul(i ? g.rq : g.lq, this.handBindQ[i], this.q4()), cur, this.q4())
        this.post[f] = this.post[f] ? qmul(q, this.post[f]!, this.q4()) : q
      }
      this.fk(this.lt, this.lr, true)
    }
    for (let b = 0; b < this.bones.length; b++) {
      mul4(this.world[b], this.bones[b].ibm, s)
      // (first person: the head shrunk to a point — the camera is inside it. The NECK with it, to the same point
      //  (2026-12-05 — the user, in the plane: "inside plane its looks so bad"): the face's lower half, the beard, the
      //  hat's brim are weighted to the neck too, and with the head alone gone they were left half-way — a squashed face
      //  just under the eye, there whenever he looked round or down. The point the NECK's joint, down in the collar: to
      //  the head's, the collar was drawn up into a tent round the eye)
      if (this.hideHead && (b === B.Head || b === B.Neck)) { const w = this.world[B.Neck]; s.fill(0); s[12] = w[12]; s[13] = w[13]; s[14] = w[14]; s[15] = 1 }
      const o = b * 12
      // rows of the 3 × 4 (column-major s)
      this.bonesU[o] = s[0]; this.bonesU[o + 1] = s[4]; this.bonesU[o + 2] = s[8]; this.bonesU[o + 3] = s[12]
      this.bonesU[o + 4] = s[1]; this.bonesU[o + 5] = s[5]; this.bonesU[o + 6] = s[9]; this.bonesU[o + 7] = s[13]
      this.bonesU[o + 8] = s[2]; this.bonesU[o + 9] = s[6]; this.bonesU[o + 10] = s[10]; this.bonesU[o + 11] = s[14]
    }
  }

  // ============================================================================================ on foot
  /** Stand at (x, z) facing `heading`, on foot (a capsule in the world). */
  appear(x: number, z: number, heading: number, y?: number, from?: number): void {
    this.ride = null
    this.seat = null
    this.down = null
    this.rooted = false
    const R = this.physics.pw.R, world = this.physics.pw.world
    // (only who leads the physics' ground — the player: the companion appearing a tile away took the ground from under
    //  you and back, a tile's rebuild each way)
    if (this.leads) this.physics.follow(x, z)
    const gy = y ?? this.physics.surface(x, z, this.map.height(x, z), from)
    if (!this.body) {
      this.body = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(x, gy + 0.9, z))
      // (the player meets the ground, the rocks, the trees, the props and the cars — never a bike: they skip Player)
      this.col = world.createCollider(R.ColliderDesc.capsule(0.55, 0.3).setCollisionGroups(group(Groups.Player, Groups.Terrain | Groups.Static | Groups.Vehicle | Groups.VehicleMesh)), this.body)
      this.cc = world.createCharacterController(0.03)
      this.cc.enableAutostep(0.45, 0.25, false)
      this.cc.enableSnapToGround(0.45)
      this.cc.setMaxSlopeClimbAngle((50 * Math.PI) / 180)
      this.cc.setMinSlopeSlideAngle((55 * Math.PI) / 180)
      this.cc.setSlideEnabled(true)
    } else this.body.setTranslation({ x, y: gy + 0.9, z }, true)
    this.pos.set(x, gy, z)
    this.heading = heading
    this.vy = 0
    this.speed = 0
    this.grounded = true
    this.state = 'move'
    this.control = true
    this.root.visible = true
    this.play('idle', { fade: 0 })
  }

  /** In the DRIVER'S SEAT: the seated clip, the hips put on `hips` (car space), the hands on the rim (`hands`, car space,
   *  turning with the wheel). Moved with the car each frame. */
  sitIn(car: GFX.Object3D, hips: GFX.Vector3, hands: () => [GFX.Vector3, GFX.Vector3] | null): void {
    if (this.body) { this.physics.pw.world.removeRigidBody(this.body); this.body = null; this.col = null }
    this.ride = null
    const h = this.hipsAt('sit_drive', 0)
    this.seat = { car, at: new GFX.Vector3(hips.x - h[0], hips.y - h[1], hips.z - h[2]), hands }
    this.state = 'seated'
    this.control = false
    this.speed = 0
    this.root.visible = true
    this.play('sit_drive', { fade: 0 })
  }
  get seated(): boolean { return this.state === 'seated' && !this.ride }
  /** Seated (sitIn) in `car` — its root. */
  sittingIn(car: GFX.Object3D): boolean { return this.seated && this.seat?.car === car }
  /** ON THE BIKE `b` (its root, its rider targets, its crash's thrown body): the seated clip as the base, the hips on
   *  the bike's, the body leant as the bike's rider leans, the arms to the grips and the legs to the pedals / pegs. */
  rideOn(b: { root: GFX.Object3D; riderT: { hip: number[]; lean: number; grips: number[][]; ankles: number[][] }; sim: { bail: { x: number; y: number; z: number; qx: number; qy: number; qz: number; qw: number } | null } | null }): void {
    if (this.body) { this.physics.pw.world.removeRigidBody(this.body); this.body = null; this.col = null }
    this.seat = null
    this.ride = { root: b.root, t: b.riderT, bail: () => b.sim?.bail ?? null }
    this.state = 'seated'
    this.control = false
    this.speed = 0
    this.root.visible = true
    this.play('sit_drive', { fade: 0 })
  }
  ridingOn(root: GFX.Object3D): boolean { return this.ride?.root === root }
  /** Out of the seat (a scripted moment follows — stage / appear). */
  unseat(): void { this.seat = null }
  /** Where his EYES are (model space, the bind pose: the head's vertices — the nose the furthest forward, the eyes
   *  3.8 cm over its tip, their surface the furthest forward there) → the head bone's frame (its inverse bind). */
  private findEyes(pos: number[], _jn: number[], _wt: number[]): void {
    const H = this.bi.Head
    if (H === undefined) return
    const m = this.bones[H].ibm
    // (the head bone's place at bind: −its inverse bind's translation, turned back — its rotation is a pure turn)
    const hy = -(m[1] * m[12] + m[5] * m[13] + m[9] * m[14])
    // the NOSE's tip: the furthest forward on the centre line between the head bone and 12 cm over it (by place, not by
    // weight — the face's lower half is shared with the neck)
    let nose = -1
    for (let i = 0; i < pos.length / 3; i++) {
      const y = pos[i * 3 + 1]
      if (Math.abs(pos[i * 3]) < 0.015 && y > hy - 0.02 && y < hy + 0.12 && (nose < 0 || pos[i * 3 + 2] < pos[nose * 3 + 2])) nose = i
    }
    if (nose < 0) return
    const ey = pos[nose * 3 + 1] + 0.038
    let ez = pos[nose * 3 + 2] + 0.03
    for (let i = 0; i < pos.length / 3; i++) {
      const x = Math.abs(pos[i * 3]), y = pos[i * 3 + 1]
      if (x > 0.02 && x < 0.05 && Math.abs(y - ey) < 0.012) ez = Math.min(ez, pos[i * 3 + 2])
    }
    // (the camera 1.5 cm behind the eyes' surface, between them)
    const x = 0, y = ey, z = ez + 0.015
    this.eyeLocal[0] = m[0] * x + m[4] * y + m[8] * z + m[12]
    this.eyeLocal[1] = m[1] * x + m[5] * y + m[9] * z + m[13]
    this.eyeLocal[2] = m[2] * x + m[6] * y + m[10] * z + m[14]
  }
  /** His eyes' place in the world (first person's camera): on the head bone — it turns and leans with the head. */
  headWorld(out: GFX.Vector3): GFX.Vector3 {
    const w = this.world[this.bi.Head], e = this.eyeLocal
    out.set(w[0] * e[0] + w[4] * e[1] + w[8] * e[2] + w[12], w[1] * e[0] + w[5] * e[1] + w[9] * e[2] + w[13], w[2] * e[0] + w[6] * e[1] + w[10] * e[2] + w[14])
    return out.applyMatrix4(this.root.matrixWorld)
  }
  /** His eyes in model space (the harness: the camera's check). */
  get eyeModel(): number[] { const o = new GFX.Vector3(); this.headWorld(o); o.applyMatrix4(this.root.matrixWorld.clone().invert()); return [o.x, o.y, o.z] }

  /** Off the screen (in a vehicle): the capsule out of the world. */
  hide(): void {
    this.seat = null
    this.ride = null
    this.down = null
    this.rooted = false
    this.state = 'hidden'
    this.root.visible = this.shadow.visible = false
    if (this.body) { this.physics.pw.world.removeRigidBody(this.body); this.body = null; this.col = null }
  }

  /** (co-op) ANOTHER PLAYER'S WALKER, posed from the network (net/Session's smoothing — Remotes.ts): no controller,
   *  no keys, no body in the physics; the locomotion blend by the speed they move at, turning as they turn. */
  puppet(x: number, y: number, z: number, heading: number, speed: number, dt: number): void {
    if (this.body) { this.physics.pw.world.removeRigidBody(this.body); this.body = null; this.col = null }
    this.seat = null
    this.ride = null
    this.control = false
    // (down: he lies where he fell, the fall and the get-up laid by downStep — not by the poses)
    if (this.down) { this.root.visible = true; return }
    const turn = Math.atan2(Math.sin(heading - this.heading), Math.cos(heading - this.heading))
    this.heading = heading
    const k = Math.min(1, dt * 10)
    this.turnRate += (turn / Math.max(dt, 1e-3) - this.turnRate) * k
    this.speed += (Math.min(9, speed) - this.speed) * Math.min(1, dt * 8)
    this.pos.set(x, y, z)
    this.grounded = true
    // (a strike playing — puppetStrike — is left to end)
    if (this.state !== 'move' && !(this.state === 'land' && this.rooted)) { this.state = 'move'; this.root.visible = true; this.play('loco' as ClipName, { fade: 0.2 }) }
  }

  /** Shown at a place without the controller (a scripted moment: getting in or out — main.ts moves it). */
  stage(x: number, y: number, z: number, heading: number): void {
    this.seat = null
    this.ride = null
    if (this.body) { this.physics.pw.world.removeRigidBody(this.body); this.body = null; this.col = null }
    this.pos.set(x, y, z)
    this.heading = heading
    this.state = 'action'
    this.control = false
    this.root.visible = true
  }

  get moving(): boolean { return this.speed > 0.3 }
  /** Moved by (dx, dy, dz) (the crossing between worlds). */
  shift(dx: number, dy: number, dz: number): void {
    this.pos.x += dx; this.pos.y += dy; this.pos.z += dz
    if (this.body) { const t = this.body.translation(); this.body.setTranslation({ x: t.x + dx, y: t.y + dy, z: t.z + dz }, true) }
  }
  /** What the chase camera and the HUD read (as a vehicle's sim): heading, ground speed. */
  get sim(): { heading: number; speed: number } | null { return this.state === 'hidden' ? null : { heading: this.heading, speed: this.speed } }
  /** On the ground and free (a safe spot to save at). */
  isGrounded(): boolean { return this.grounded && this.state === 'move' }
  get rigid(): unknown { return this.body }

  /** Fixed step (60 Hz): the keys, the controller, gravity, the jump. */
  fixed(dt: number): void {
    this.stepFrom.copy(this.pos); this.stepHeadFrom = this.heading; this.stepLive = false
    if (this.state === 'hidden' || this.state === 'action' || !this.body) return
    if (this.leads) this.physics.follow(this.pos.x, this.pos.z)
    const k = this.keys, T = this.touch
    let ix = 0, iz = 0
    if (this.control) {
      iz = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) + T.my
      ix = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) + T.mx
    }
    const st = this.steer
    const mag = st ? (st.pace > 0.05 ? 1 : 0) : Math.min(1, Math.hypot(ix, iz))
    const stick = Math.hypot(T.mx, T.my)
    const sprint = k.has('ShiftLeft') || k.has('ShiftRight') || T.sprint > 0 || stick > 0.96, walk = k.has('ControlLeft') || k.has('ControlRight') || (stick > 0.05 && stick < 0.5)
    // (the stick: a little = walk, most of the way = run, pushed to its edge = sprint)
    const stunned = performance.now() / 1000 < this.stunUntil
    // (aiming: no sprint — a run with the weapon up, its own pace)
    const target = this.rooted || stunned ? 0 : (st ? st.pace : mag < 0.05 ? 0 : walk ? 1.7 : sprint && this.aimYaw === null ? 7.2 : 4.6) * this.paceK
    // the way the keys point, from the camera's view; the body turns toward it
    // WEIGHT (GTA's): the body turns toward the way the keys point — quickly standing, slower the faster it goes (a
    // sprint swings wide) — and gets up to speed / stops with momentum, slower uphill
    const h0 = this.heading
    // (AIMING: he faces where he aims and the keys STRAFE — the way he goes kept apart from the way he faces)
    let goYaw = NaN
    const faceYaw = st ? st.face ?? null : this.aimYaw
    this.strafes = faceYaw !== null
    if (faceYaw !== null) {
      const d = Math.atan2(Math.sin(faceYaw - this.heading), Math.cos(faceYaw - this.heading))
      this.heading += Math.max(-dt * 14, Math.min(dt * 14, d))
      if (mag > 0.05) { goYaw = st ? Math.atan2(-st.x, -st.z) : this.camYaw + Math.atan2(-ix, iz); this.moveRel = Math.atan2(Math.sin(goYaw - this.heading), Math.cos(goYaw - this.heading)) }
    } else
    // (steered: he turns to face the way given even standing — pace 0)
    if (mag > 0.05 || (st && st.x * st.x + st.z * st.z > 1e-4)) {
      const want = st ? Math.atan2(-st.x, -st.z) : this.camYaw + Math.atan2(-ix, iz)
      let d = want - this.heading
      d = Math.atan2(Math.sin(d), Math.cos(d))
      const rate = 11 - 6 * Math.min(1, Math.max(0, (this.speed - 2) / 5))
      this.heading += Math.max(-dt * rate, Math.min(dt * rate, d * Math.min(1, dt * 12)))
    }
    this.turnRate += ((Math.atan2(Math.sin(this.heading - h0), Math.cos(this.heading - h0)) / dt) - this.turnRate) * Math.min(1, dt * 10)
    let goal = target
    if (goal > 0 && this.grounded) {
      const ax = this.pos.x - Math.sin(this.heading) * 0.6, az = this.pos.z - Math.cos(this.heading) * 0.6
      const grade = (this.map.height(ax, az) - this.map.height(this.pos.x, this.pos.z)) / 0.6
      if (grade > 0.08) goal *= Math.max(0.55, 1 - (grade - 0.08) * 0.9)
    }
    const acc = !this.grounded ? 3 : goal > this.speed ? 9 : 13
    const sp0 = this.speed
    this.speed += Math.max(-acc * dt, Math.min(acc * dt, goal - this.speed))
    this.accel += ((this.speed - sp0) / dt - this.accel) * Math.min(1, dt * 8)
    const moveYaw = Number.isNaN(goYaw) ? this.heading : goYaw
    const fx = -Math.sin(moveYaw), fz = -Math.cos(moveYaw)
    // JUMP (Space / JUMP): ~0.65 m, in step with its clip — standing, the crouch first (the clip from its knees bending
    // at 0.25 s, the feet leaving at its 0.5 s); running, at once (its feet off at 0.05 s). The clip's air time
    // played over the physics' (2·v₀/g = 0.53 s).
    const wantJump = this.control && (k.has('Space') || T.hop > 0)
    if (wantJump && this.grounded && this.state === 'move' && !this.jumpHeld) {
      this.state = 'jump'
      // (the clip from a moment before its feet leave — a short crouch standing, none running — its air played over the
      //  physics' 2·v₀/g = 0.53 s)
      const name: ClipName = this.speed > 2.5 ? 'jump_run' : 'jump'
      const [up, dn] = this.air.get(name) ?? [0.3, 0.9]
      const rate = Math.max(0.6, Math.min(2.2, (dn - up) / 0.53)), lead = name === 'jump' ? 0.18 : 0.06
      this.play(name, { fade: 0.1, rate, at: Math.max(0, up - lead * rate) })
      this.layer(name === 'jump' ? 'idle' : 'run', 0.65)
      this.takeoff = Math.max(0.001, lead)
    }
    this.jumpHeld = wantJump
    if (this.takeoff > 0 && (this.takeoff -= dt) <= 0) { this.takeoff = 0; this.vy = 4.8; this.grounded = false }
    this.vy -= 18 * dt
    // (grounded: a light press only — the controller's snap keeps him on the ground; a hard one projected onto a slope
    //  slid him back down it, a 32° stair walked at a fifth of the pace)
    if (this.grounded && this.vy < 0) this.vy = -0.3
    const t = this.body.translation()
    // (… and what he's been knocked back by, dying away)
    const desired = { x: (fx * this.speed + this.kbx) * dt, y: this.vy * dt, z: (fz * this.speed + this.kbz) * dt }
    if (this.kbx !== 0 || this.kbz !== 0) { const k = Math.exp(-dt * 7); this.kbx *= k; this.kbz *= k; if (this.kbx * this.kbx + this.kbz * this.kbz < 4e-4) this.kbx = this.kbz = 0 }
    this.cc.computeColliderMovement(this.col, desired, undefined, WALKER_MEETS, notWalkerFree)
    const mv = this.cc.computedMovement()
    const was = this.grounded
    this.grounded = this.cc.computedGrounded()
    const next = { x: t.x + mv.x, y: t.y + mv.y, z: t.z + mv.z }
    // (never under the ground: the terrain streams in ahead of the physics)
    const gh = this.map.height(next.x, next.z)
    if (next.y - 0.9 < gh - 0.3) { next.y = gh + 0.9; this.vy = 0; this.grounded = true }
    this.body.setNextKinematicTranslation(next)
    this.pos.set(next.x, next.y - 0.85, next.z)
    this.stepLive = true
    // FALLING (off a ledge, or a jump that goes on): the jump's tucked pose held — no flailing skydive
    if (!this.grounded) {
      this.airT += dt
      // (a fall: the jump's top held)
      if (this.airT > 0.75 && this.state !== 'air') { this.state = 'air'; const [up, dn] = this.air.get('jump') ?? [0.5, 1.1]; this.play('jump', { fade: 0.3, rate: 0, at: (up + dn) / 2 }) }
    }
    else {
      if (!was && this.airT > 0.12) {
        this.vy = 0
        // a real drop lands into a crouch; a jump just runs on (its clip has its own landing)
        if (this.airT > 0.9) { this.state = 'land'; this.speed *= 0.4; this.play('land', { fade: 0.1, rate: 1.7, at: 0.25, then: () => { this.state = 'move' } }) }
        else if (this.state === 'jump' || this.state === 'air') this.state = mag > 0.05 ? 'move' : 'jump'
      }
      this.airT = 0
      // (the standing jump's landing played out, unless moving off)
      if (this.state === 'jump' && this.takeoff === 0 && this.grounded && (mag > 0.05 || this.progress > 0.88)) this.state = 'move'
    }
    // LOCOMOTION: the clip by the speed, played as fast as the feet must go — the arms CARRYING (Gather.ts: something in
    // his hands — the clip's arms over whatever the legs do) or free
    if (this.state === 'move') {
      if (this.holding && this.clips.has('carry')) { if (this.upper?.clip.name !== 'carry') this.layer('carry', 0.92) }
      else if (this.upper) this.layer(null)
    }
    // LOCOMOTION: the one blend (idle / walk / run / sprint by the speed, on one stride phase — Character.sampleLoco)
    // (standing in a fight: the guard instead of the idle)
    if (this.state === 'move') this.play(this.stance && this.speed < 0.3 && this.clips.has(this.stance) ? this.stance : ('loco' as ClipName), { fade: 0.25 })
  }

  /** The upper-body layer on (a clip, its weight) or off. */
  private layer(name: ClipName | null, w = 0.7): void {
    const c = name ? this.clips.get(name) : null
    this.upper = c ? { clip: c, t: this.upper?.clip === c ? this.upper.t : 0, w } : null
  }

  /** Something in his hands (Gather.ts): the arms carry it while he moves. */
  holding = false
  /** A bone's world matrix (Gather.ts: the tool in his hand, the load in his arms). False if there's no such bone. */
  boneWorld(name: string, out: GFX.Matrix4): boolean {
    const b = this.bi[name]
    if (b === undefined) return false
    out.fromArray(this.world[b]).premultiply(this.root.matrixWorld)
    return true
  }

  /** A one-off (picking something up, a grab): the controller still, the clip played, then free again. */
  act(name: ClipName, rate = 1, then?: () => void): void {
    if (this.state !== 'move') return
    this.state = 'land'
    this.speed = 0
    this.play(name, { fade: 0.15, rate, then: () => { this.state = 'move'; then?.() } })
  }

  private readonly viewSphere = new GFX.Sphere(new GFX.Vector3(), 1.5)
  cull(view: GFX.Frustum, horizon: Horizon): void {
    if (this.state === 'hidden') return
    if (this.seat) { this.root.visible = (this.seat.car as GFX.Object3D).visible; return }
    if (this.ride) { this.root.visible = this.ride.root.visible || !!this.ride.bail(); return }
    const p = this.pos
    this.viewSphere.center.set(p.x, p.y + 0.9, p.z)
    this.root.visible = view.intersectsSphere(this.viewSphere) && !horizon.hidden(p.x - 2, p.z - 2, p.x + 2, p.z + 2, p.y + 2)
  }

  /** Render frame: the clips advanced, the bones, the place, the contact shadow. */
  update(dt: number, alpha = 1): void {
    if (this.state === 'hidden' || !this.mesh) return
    this.pose(dt)
    if (this.down) this.downStep(dt)
    if (this.ride) {
      const bl = this.ride.bail()
      if (bl) {
        // (thrown off: carried by the crash's body — its middle 0.9 m over the feet — falling)
        if (this.playing !== 'fall') this.play('fall', { fade: 0.15 })
        this.root.quaternion.set(bl.qx, bl.qy, bl.qz, bl.qw)
        this.root.position.set(0, -0.9, 0).applyQuaternion(this.root.quaternion).add(new GFX.Vector3(bl.x, bl.y, bl.z))
      } else {
        if (this.playing !== 'sit_drive') this.play('sit_drive', { fade: 0.2 })
        this.root.quaternion.copy(this.ride.root.quaternion)
        this.root.position.copy(this.ride.root.position)
      }
      this.pos.copy(this.root.position)
      this.drawn.copy(this.pos); this.drawnHeading = this.heading
      this.root.updateMatrixWorld(true)
      this.shadow.visible = false
      return
    }
    if (this.seat) {
      // (seated: carried by the car — its turn, its place)
      const c = this.seat.car
      this.root.quaternion.copy(c.quaternion)
      this.root.position.copy(this.seat.at).applyQuaternion(c.quaternion).add(c.position)
      this.pos.copy(this.root.position)
      this.drawn.copy(this.pos); this.drawnHeading = this.heading
      this.root.updateMatrixWorld(true)
      this.shadow.visible = false
      return
    }
    // (between the last step's start and its end — a step that moved him over 2 m was a teleport: no slide)
    if (this.stepLive && this.stepFrom.distanceToSquared(this.pos) < 4) {
      const k = Math.max(0, Math.min(1, alpha))
      this.drawn.lerpVectors(this.stepFrom, this.pos, k)
      const dh = Math.atan2(Math.sin(this.heading - this.stepHeadFrom), Math.cos(this.heading - this.stepHeadFrom))
      this.drawnHeading = this.stepHeadFrom + dh * k
    } else { this.drawn.copy(this.pos); this.drawnHeading = this.heading }
    this.root.position.copy(this.drawn)
    this.root.quaternion.setFromAxisAngle(new GFX.Vector3(0, 1, 0), this.drawnHeading)
    this.root.updateMatrixWorld(true)
    const sp = this.shadow.geometry.attributes.position as GFX.BufferAttribute
    const a = sp.array as Float32Array, base = this.shadowBase
    for (let i = 0; i < sp.count; i++) {
      const x = this.drawn.x + base[i * 3] * 0.9, z = this.drawn.z + base[i * 3 + 2] * 0.9
      a[i * 3] = x; a[i * 3 + 1] = this.map.drawnHeight(x, z) + 0.03; a[i * 3 + 2] = z
    }
    sp.needsUpdate = true
    this.shadow.visible = this.root.visible && this.pos.y - this.map.height(this.pos.x, this.pos.z) < 2
  }
}
