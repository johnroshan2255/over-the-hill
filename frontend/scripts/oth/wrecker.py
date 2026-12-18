# OVERHILL — THE WRECKER (2026-12-12 — the user: "near the garage this car will be parked, in co-op and in solo … not a
# paid car … they can use it to get their broken car to the garage by actually lifting it, any broken car, his or
# others' … like GTA SA, lift the front or back of another's car and move around … make sure all parts are moving").
#
# THE REAL ONE: a 1992–96 FORD F-350 4×4 REGULAR CAB DUALLY (the Dana 60 front axle on leaf springs), cab and chassis (the ninth-generation F-Series, "OBS"), 137 in
# (3.48 m) wheelbase, ~60 in from the cab's back to the rear axle, LT215/85R16 tyres (twin at the back) — carrying a
# LIGHT-DUTY SELF-LOADING WRECKER body of the Holmes 440 / Vulcan 810 class: a low-profile boom on a pivot mast with
# its winch, a hydraulic WHEEL LIFT under the tail (it tilts, telescopes, its crossbar head pivots, its L-arms fold out
# to cradle a pair of tyres; folded up vertical behind the body to drive), side lockers, a headache rack with a light bar.
# The cab comes from the car kit as every other car (carkit.build: hollow, its doors, dials, pedals, column shift,
# wipers); this script swaps the pickup's bed for the wrecker body and adds THE RIG — every moving part its own object.
#
#   blender -b --factory-startup --python scripts/oth/wrecker.py -- [OUT=src/assets/models/vehicles/wrecker.glb] [PREVIEW=<dir>]
#
# Blender space: x right, +y FORWARD, z up; the origin on the ground at the wheelbase's centre. Metres.
# THE RIG (each part's extras, glTF space: `pivot`, `axis`, `dir`, `aim` …; `rides` — the part it is carried by; `range`):
#   turn    — turns by an angle about `axis` at `pivot` (positive: up / open / out)
#   slide   — moves along `dir` by 0 … range[1] m
#   spin    — turns freely about `axis` at `pivot` (the drum, the sheave, the beacons)
#   aim     — a ram's half: turns about `pivot` to keep pointing at `aim` (which moves with `aim_rides`)
#   stretch — the winch cable: from `pivot` to `aim`, its length scaled to fit
# Everything in its REST pose is the truck as driven: the boom down, the wheel lift folded up behind, the lockers shut.
import sys, os, math, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh
from mathutils import Vector, Matrix
import carkit, assetkit
from carkit import V, X, Y, Z, bx, bar, prism, panel, ring, sheet, gl
from carkit import PAINT, TRIM, GLASS, RIM, TYRE, GLOW, UNDER, MARK, INNER, SEAT, DASH, LENS, DIAL, STEEL, PLATE, AMBER, PAINT2, KRED
from assetkit import FRONTEND, new_bm, tube

kw = dict(a.split('=', 1) for a in (sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []) if '=' in a)
OUT = os.path.abspath(kw.get('OUT', os.path.join(FRONTEND, 'src', 'assets', 'models', 'vehicles', 'wrecker.glb')))
PREVIEW = kw.get('PREVIEW')
def log(*a): print('[wrecker]', *a, flush=True)


def car(L, W, WB, track, R, TW, kind='wagon', fo=0.75, doors=2, hood=None, rake=0.34, height=None, drop=0.05, **more):
    """(cars.py's: a car's numbers from the real one's)"""
    AY = WB / 2; AB = R + 0.11; sill = R + 0.16
    belt = sill + 0.78; roof = max(height or 0, sill + 1.42)
    front = AY + fo - 0.2; rear = -(L - fo - AY) + 0.17
    cowl = min(AY - AB + 0.02, front - (hood or 0.95))
    db = max(cowl - 1.3, -AY + AB + 0.06)
    P = dict(wheelbase=WB, track=track, tyre_r=R, rim_r=round(R * 0.5, 3), tyre_w=TW, width=W - 0.08, sill=sill, belt=belt, roof=roof,
             nose_top=belt - drop, front=front, rear=rear, cowl=cowl, ws_top=cowl - rake, door_rear=db, cab_rear=db - 0.12,
             bed_floor=2 * R + 0.07, arch=(AB, AB - 0.08, 2 * R + 0.17), grille=(belt - 0.36, belt - 0.11), kind=kind)
    if doors == 4: P['door2_rear'] = max(db - 0.86, -AY + AB + 0.06)
    P.update(more)
    return P

def G(kind, x, z, r, **o): return (kind, x, z, r, o)

# ---------------------------------------------------------------------------------------------------- the numbers
# F-350 DRW regular cab (1992–96): 137 in wheelbase, ~2.0 m wide over the rear fenders, LT215/85R16 (r 0.386 m, 16 in
# rims), the cab's back 1.96 m behind the front axle; the body to 2.86 m behind the axles' centre (~1.1 m overhang).
# Its face: the 1992 restyle's — a rounded, dropping bonnet, a chrome grille of a few wide openings between big square
# lamps (its slats bright: no bars crossing them — chrome over chrome 3 mm apart z-fights); the lower body a darker band; the dually's five amber cab lamps on the roof's front edge; a brush guard.
P = car(5.7, 2.01, 3.48, 1.70, 0.386, 0.215, 'pickup', fo=0.93, hood=1.25, rake=0.45, drop=0.1, lamps='square', face='chrome',
        grille_style='slats', grille_n=2, grille_w=0.55, crown=0.04, crown_w=0.85, arch_shape=0.75, soft=1.5, tumble=0.09,
        band=(0.6, 0.74), boards=True, bullbar=True, seats='bench', shifter='column', gearbox='auto', front_susp='leaf',
        rear_susp='leaf', rim_r=0.2, colours=dict(second=(66, 68, 72), seat=(104, 104, 108), rim=(196, 196, 192)))
# THE CAB INSIDE (the ninth generation's): a black padded dash; the cluster ahead of the driver — fuel and temperature
# left, the 85 mph speedometer, the rev counter, oil pressure and the voltmeter right; a four-spoke wheel with a big
# padded hub; the E4OD automatic on the COLUMN; a bench in grey vinyl; the parking brake a pedal; the transfer case's
# lever on the floor (2H / 4H / N / 4L).
P['cockpit'] = dict(dash='pad', gauges=[G('fuel', -0.15, 0.022, 0.021, a0=200, sweep=-220), G('temp', -0.15, -0.022, 0.021), G('speed', -0.07, 0, 0.05, max=85, unit='mph'),
                                        G('rpm', 0.035, 0, 0.044, max=6000, red=4600), G('oil', 0.115, 0.022, 0.02), G('volt', 0.115, -0.022, 0.02)],
                    wheel=dict(r=0.195, rim=0.018, spokes=(10, 170, 250, 290), spoke_w=0.045, boss=0.075), transfer=[dict(x=0.05, y=0.0, len=0.3, back=0.06)])
P.update(paint=(226, 150, 28), paint_name='Wrecker Amber', paint_note='the tow fleets’ yellow-orange, as the reference picture')
P.update(bend_tail=0.0, bend_from=P['cab_rear'] - 0.03)        # (the soft form — carkit: the cab's; the deck and the rig on it stay square)

AY = P['wheelbase'] / 2; R = P['tyre_r']; TW = P['tyre_w']
CABR, REAR, ROOF, SILL, BELT = P['cab_rear'], P['rear'], P['roof'], P['sill'], P['belt']
HWB = 1.02                       # the wrecker body's half width (2.04 m over its lockers)
YA, YB = CABR - 0.07, -1.13      # the front lockers: from just behind the cab to ahead of the rear arch
RC0, YR = -2.27, REAR            # the rear lockers: behind the arch to the tail
XI = 0.56                        # the lockers' inner walls (the deck between them)
Z0, Z1, ZR = 0.64, 1.22, 1.10    # the lockers' floor, their top, the rear part's rail
DZ = 0.98                        # the deck's top
RTR = 0.755                      # the twin wheels' pair's centre (each tyre ±0.1225 from it)
AR0, AR1 = 0.46, 0.48            # the rear fenders' liner (radii round the rear axle)
log(f'cab back {CABR:.3f}, tail {YR:.3f}, roof {ROOF:.3f}, sill {SILL:.3f}, belt {BELT:.3f}')

def BOX(bm, x0, x1, y0, y1, z0, z1, m):
    bx(bm, V((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), (abs(x1 - x0) / 2, abs(y1 - y0) / 2, abs(z1 - z0) / 2), m)

# ------------------------------------------------------------------------------------- the kit's pickup bed taken off
# (the kit builds a pickup: its bed — sides, floor, front wall, tailgate, the rear arches' lips and liners, the rear
# bumper, plate and tail lamps — is every face wholly behind the cab; taken out of those parts as they are finished)
_finish, _join, _weather, _paint, _export = carkit.finish, carkit.join, carkit.weather, carkit.paint_texture, carkit.export
CUT = CABR - 0.03
def finish(bm, name, *a, **k):
    if name in ('shell', 'liners', 'trim', 'bumpers', 'nose', 'lights_tail_glows'):
        gone = [f for f in bm.faces if all(v.co.y < CUT for v in f.verts) or name == 'lights_tail_glows']
        if gone: bmesh.ops.delete(bm, geom=gone, context='FACES')
        log(f'{name}: {len(gone)} faces of the bed taken off')
    if name == 'cab_linings':
        # (the firewall's lining stood 4 mm in front of the nose's back face, facing the same way: 12 mm now)
        DF = P['cowl'] - 0.045; n = 0
        for v in bm.verts:
            if abs(v.co.y - (DF - 0.004)) < 1e-4: v.co.y -= 0.008; n += 1
        log(f'cab_linings: the firewall lining moved back ({n} corners)')
    return _finish(bm, name, *a, **k)
carkit.finish = finish

RIG = {}            # name → its rig entry (Blender space)
EXTRA, PAINTED = [], []
def mover(o, kind, rides=None, painted=False, **e):
    RIG[o.name] = dict(kind=kind, rides=rides, **e); EXTRA.append(o)
    if painted: PAINTED.append(o)
    return o

# ============================================================================================ THE WRECKER BODY
def body_static():
    out = []
    # ---- the front lockers, hollow: an outer face round the door's opening, a lid, a floor, three walls, lined inside
    TH = 0.025; MG = 0.05
    doors = {}
    def locker(bm, sx, ya, yb, z0, z1, xi=XI, xo=HWB):
        ring(bm, [V(sx * xo, ya, z0), V(sx * xo, yb, z0), V(sx * xo, yb, z1), V(sx * xo, ya, z1)],
             [V(sx * xo, ya - MG, z0 + MG), V(sx * xo, yb + MG, z0 + MG), V(sx * xo, yb + MG, z1 - MG), V(sx * xo, ya - MG, z1 - MG)], (-sx, 0, 0), TH, PAINT, INNER, PAINT)
        xm = xo - TH
        panel(bm, [V(sx * xi, ya, z1), V(sx * xm, ya, z1), V(sx * xm, yb, z1), V(sx * xi, yb, z1)], (0, 0, -1), TH, PAINT, INNER)
        panel(bm, [V(sx * xi, ya, z0), V(sx * xm, ya, z0), V(sx * xm, yb, z0), V(sx * xi, yb, z0)], (0, 0, 1), TH, PAINT, INNER)
        for y, n in ((ya, -1), (yb, 1)):
            panel(bm, [V(sx * xi, y, z0 + TH), V(sx * xm, y, z0 + TH), V(sx * xm, y, z1 - TH), V(sx * xi, y, z1 - TH)], (0, n, 0), TH, PAINT, INNER)
        panel(bm, [V(sx * xi, ya - TH, z0 + TH), V(sx * xi, yb + TH, z0 + TH), V(sx * xi, yb + TH, z1 - TH), V(sx * xi, ya - TH, z1 - TH)], (sx, 0, 0), TH, PAINT, INNER)
        # a shelf inside
        BOX(bm, sx * (xi + TH + 0.002), sx * (xm - 0.01), ya - TH - 0.002, yb + TH + 0.002, (z0 + z1) / 2 - 0.008, (z0 + z1) / 2 + 0.008, UNDER)
        return (ya - MG, yb + MG, z0 + MG, z1 - MG)
    bm, uvl = new_bm()
    for sx in (-1, 1):
        doors[('F', sx)] = locker(bm, sx, YA, YB, Z0, Z1)
        if sx > 0: doors[('R', sx)] = locker(bm, sx, RC0, YR, Z0, ZR)
        else:
            # the left rear: the CONTROL STATION — a closed box, its recessed panel, the valve bank
            BOX(bm, -HWB, -XI, YR, RC0, Z0, ZR, PAINT)
            BOX(bm, -HWB - 0.012, -HWB + 0.01, RC0 - 0.06, YR + 0.04, Z0 + 0.12, ZR - 0.06, TRIM)
            BOX(bm, -HWB - 0.05, -HWB - 0.011, RC0 - 0.1, YR + 0.08, 0.80, 0.90, STEEL)         # the valve bank
            for i in range(4):
                y = RC0 - 0.13 - i * 0.1
                BOX(bm, -HWB - 0.02, -HWB - 0.0125, y - 0.035, y + 0.035, 0.94, 0.98, MARK)      # its label
    # (their contents: a coiled chain on the right's shelf, a fuel can on the left's floor)
    for i in range(12):
        a = i / 12 * 2 * math.pi; c = V(0.80 + math.cos(a) * 0.1, -0.7 + math.sin(a) * 0.1, (Z0 + Z1) / 2 + 0.03)
        t = V(-math.sin(a), math.cos(a), 0); w_ = Z if i % 2 else V(math.cos(a), math.sin(a), 0)
        tube(bm, uvl, [c + t * math.cos(s / 8 * 2 * math.pi) * 0.028 + w_ * math.sin(s / 8 * 2 * math.pi) * 0.012 for s in range(9)], [(0.005, 0.005)] * 9, STEEL, 6, caps=False)
    BOX(bm, -0.86, -0.66, -0.5, -0.36, Z0 + 0.026, Z0 + 0.2, KRED)
    BOX(bm, -0.79, -0.73, -0.47, -0.39, Z0 + 0.2, Z0 + 0.24, DASH)
    # ---- the sides over the twin wheels (their arches cut out), the rails, the fender liners
    def arch_pts(r, z_at):
        t0 = math.asin(max(-1, min(1, (z_at - R) / r)))
        n = 14; return [(-AY + r * math.cos(t), R + r * math.sin(t)) for t in [math.pi - t0 - (math.pi - 2 * t0) * i / n for i in range(n + 1)]]
    for sx in (-1, 1):
        q = [(YB - 0.002, ZR), (RC0 + 0.002, ZR), (RC0 + 0.002, Z0)] + arch_pts(AR0, Z0) + [(YB - 0.002, Z0)]
        prism(bm, q, sx * (HWB - 0.03), sx * HWB, PAINT)
        bar(bm, V(sx * (HWB - 0.015), YB, ZR + 0.016), V(sx * (HWB - 0.015), RC0, ZR + 0.016), 0.05, 0.032, PAINT)            # the rail's cap
        inner = arch_pts(AR0, Z0); outer = arch_pts(AR1, Z0)
        prism(bm, inner + list(reversed(outer)), sx * 0.48, sx * (HWB - 0.032), UNDER)                                        # the fender's liner
        BOX(bm, sx * RTR - 0.15, sx * RTR + 0.15, RC0 + 0.005, RC0 + 0.017, 0.30, 0.62, UNDER)                                  # the mud flap
    # ---- the deck, its tread ribs; the understructure; the bulkhead behind the cab
    BOX(bm, -XI + 0.003, XI - 0.003, YB + 0.002, YA, DZ - 0.03, DZ, PAINT)
    BOX(bm, -HWB + 0.031, HWB - 0.031, RC0 + 0.003, YB - 0.001, DZ - 0.03, DZ, PAINT)
    BOX(bm, -XI + 0.003, XI - 0.003, YR, RC0 + 0.002, DZ - 0.03, DZ, PAINT)
    for x in (-0.45, -0.33, -0.18, 0.0, 0.18, 0.33, 0.45):                                                                       # (clear of the stands' and plates' feet)
        bar(bm, V(x, YA - 0.04, DZ + 0.008), V(x, YR + 0.03, DZ + 0.008), 0.02, 0.012, TRIM)
    for sx in (-1, 1): BOX(bm, sx * 0.37, sx * 0.47, YA, YR + 0.002, 0.497, 0.62, UNDER)                                         # the sills on the frame
    BOX(bm, -0.469, 0.469, YA - 0.03, C0.y + 0.08, 0.621, DZ - 0.031, UNDER)                                                       # the body's underside
    BOX(bm, -XI + 0.004, XI - 0.004, YA + 0.001, YA - 0.028, DZ + 0.001, Z1 - 0.06, PAINT)                                        # the bulkhead's top
    # ---- the tail: the rear wall, the lamps, the plate, the step bumpers, the wheel lift's pivot brackets
    BOX(bm, -XI + 0.004, XI - 0.004, YR + 0.03, YR, 0.66, DZ - 0.032, PAINT)
    for sx in (-1, 1):
        BOX(bm, sx * 0.79, sx * 0.94, YR - 0.016, YR + 0.002, 0.82, 0.92, GLOW)                                                 # the stop / tail lamp
        BOX(bm, sx * 0.64, sx * 0.76, YR - 0.016, YR + 0.002, 0.82, 0.92, AMBER)                                                # the turn lamp
        BOX(bm, sx * 0.64, sx * 0.76, YR - 0.016, YR + 0.002, 0.70, 0.78, MARK)                                                 # the reverse lamp
        BOX(bm, sx * 0.88, sx * 0.97, YR - 0.012, YR + 0.002, 1.04, 1.08, GLOW)                                                 # the clearance lamp
        BOX(bm, sx * 0.58, sx * 1.0, YR - 0.12, YR + 0.002, 0.56, 0.62, STEEL)                                                  # the step
        for x in (0.105, 0.135): BOX(bm, sx * (x - 0.015), sx * (x + 0.015), YR - 0.15, YR + 0.01, 0.48, 0.66, TRIM)            # the lift's brackets
    BOX(bm, -0.96, -0.80, YR - 0.012, YR + 0.002, 0.67, 0.75, PLATE)
    # (the lift's pivot pin, through the brackets)
    tube(bm, uvl, [L0 + X * -0.17, L0 + X * 0.17], [(0.022, 0.022)] * 2, STEEL, 10)
    # ---- the HEADACHE RACK behind the cab: bent posts on the lockers, braces, a louvred guard; the LIGHT BAR on it
    RY = YA - 0.1
    for sx in (-1, 1):
        tube(bm, uvl, [V(sx * 0.82, RY, Z1 + 0.006), V(sx * 0.82, RY, ROOF - 0.05), V(sx * 0.80, RY, ROOF + 0.04), V(sx * 0.74, RY, ROOF + 0.09)], [(0.032, 0.032)] * 4, TRIM, 10)
        tube(bm, uvl, [V(sx * 0.82, RY - 0.02, ROOF - 0.12), V(sx * 0.82, YA - 0.62, Z1 + 0.012)], [(0.024, 0.024)] * 2, TRIM, 8)
        BOX(bm, sx * 0.76, sx * 0.88, RY - 0.06, RY + 0.06, Z1, Z1 + 0.012, TRIM)                                                # its foot plates
        BOX(bm, sx * 0.76, sx * 0.88, YA - 0.68, YA - 0.56, Z1, Z1 + 0.012, TRIM)
    tube(bm, uvl, [V(-0.74, RY, ROOF + 0.09), V(0.74, RY, ROOF + 0.09)], [(0.032, 0.032)] * 2, TRIM, 10)
    for z in (Z1 + 0.06, ROOF - 0.4):
        tube(bm, uvl, [V(-0.82, RY, z), V(0.82, RY, z)], [(0.02, 0.02)] * 2, TRIM, 8)
    for i in range(7):                                                                                                         # the louvres
        z = Z1 + 0.13 + i * (ROOF - 0.5 - Z1 - 0.13) / 6
        bx(bm, V(0, RY, z), (0.78, 0.05, 0.008), TRIM, X, V(0, math.cos(0.5), math.sin(0.5)), V(0, -math.sin(0.5), math.cos(0.5)))
    BOX(bm, -0.64, 0.64, RY - 0.1, RY + 0.1, ROOF + 0.125, ROOF + 0.175, TRIM)                                                   # the light bar's base
    for sx in (-1, 1):
        BOX(bm, sx * 0.12, sx * 0.30, RY - 0.08, RY - 0.1 - 0.012, ROOF + 0.13, ROOF + 0.17, MARK)                               # its work lamps (back)
        BOX(bm, sx * 0.12, sx * 0.30, RY + 0.08, RY + 0.1 + 0.012, ROOF + 0.13, ROOF + 0.17, MARK)                               # (and forward)
    # ---- the boom's MAST: two plates on the deck, the pivot pin; the winch's stands and its motor; the rams' lugs
    for sx in (-1, 1):
        prism(bm, [(B0.y + 0.2, DZ), (B0.y - 0.2, DZ), (B0.y - 0.08, B0.z + 0.08), (B0.y + 0.08, B0.z + 0.08)], sx * 0.095, sx * 0.135, PAINT)
        BOX(bm, sx * 0.24, sx * 0.28, W0.y - 0.09, W0.y + 0.09, DZ, W0.z + 0.03, PAINT)
        BOX(bm, sx * 0.07, sx * 0.03, D0.y - 0.06, D0.y + 0.06, DZ, D0.z + 0.035, PAINT)
    tube(bm, uvl, [B0 + X * -0.16, B0 + X * 0.16], [(0.03, 0.03)] * 2, STEEL, 10)
    tube(bm, uvl, [W0 + X * 0.28, W0 + X * 0.46], [(0.07, 0.07)] * 2, TRIM, 14)                                                 # the winch's motor
    tube(bm, uvl, [W0 + X * -0.31, W0 + X * 0.31], [(0.018, 0.018)] * 2, STEEL, 8)                                             # its shaft
    tube(bm, uvl, [D0 + X * -0.08, D0 + X * 0.08], [(0.018, 0.018)] * 2, STEEL, 8)
    tube(bm, uvl, [C0 + X * -0.08, C0 + X * 0.08], [(0.018, 0.018)] * 2, STEEL, 8)
    BOX(bm, -0.07, 0.07, C0.y - 0.05, C0.y + 0.05, C0.z, DZ - 0.031, UNDER)                                                    # the lift ram's hanger
    # ---- the cab's dually lamps: five amber ones on the roof's front edge
    for i in range(5):
        x = (i - 2) * 0.16
        BOX(bm, x - 0.04, x + 0.04, P['ws_top'] - 0.07, P['ws_top'] - 0.02, ROOF - 0.005, ROOF + 0.025, AMBER)
    out.append(_finish(bm, 'wr_body', 0.006, 1))
    return out, doors

# ============================================================================================ THE RIG
# the boom: its pivot, its line at rest (24° up), its length; the telescope inside it
B0 = V(0, -0.95, 1.16)
BE = math.radians(24); DB = V(0, -math.cos(BE), math.sin(BE)); NB = V(0, math.sin(BE), math.cos(BE))
LB, LX_, EXT_B = 1.65, 1.0, 0.7
W0 = V(0, YA - 0.33, DZ + 0.14)                     # the winch drum's centre
D0 = V(0, -1.45, DZ + 0.06)                         # the boom ram's foot
A0 = B0 + DB * 1.0 - NB * 0.11                      # its head, under the boom
RS = 0.085                                          # the sheave's radius
SC = B0 + DB * (LB + 0.27)                          # the sheave's centre (the telescope in)
# the wheel lift: its pivot behind the tail, its line when working (down and back), stowed by turning it up
L0 = V(0, YR - 0.13, 0.58)
DL = V(0, -1.0, -0.15).normalized(); NL = V(0, -DL.z, DL.y) if DL.y < 0 else V(0, DL.z, -DL.y)
if NL.z < 0: NL = -NL
LO_, LE0, LE1, TRAVEL_L = 0.74, 0.08, 0.9, 0.5     # the outer tube's length, the inner one's ends (in), its travel
WING = 0.3                                          # how far each wing slides out of the crossbar
E0 = L0 + DL * LE1                                  # the crossbar head's pivot (the inner tube's end)
STOW_LEAN = math.radians(91)
PHI = STOW_LEAN - math.atan2(DL.z, DL.y)            # (the turn from working to stowed about +x)
PHI = (PHI + math.pi) % (2 * math.pi) - math.pi
MS = Matrix.Translation(L0) @ Matrix.Rotation(PHI, 4, 'X') @ Matrix.Translation(-L0)
C0 = V(0, YR + 0.60, 0.70)                          # the lift ram's foot (under the deck)
QD = L0 + NL * 0.22                                 # its head: the lift's horn (working pose)
log(f'boom: pivot {tuple(round(c, 3) for c in B0)}, sheave {tuple(round(c, 3) for c in SC)}; lift: pivot {tuple(round(c, 3) for c in L0)}, stowed by {math.degrees(PHI):.1f}°')

def rot(a, axis, about): return Matrix.Translation(about) @ Matrix.Rotation(a, 4, Vector(axis)) @ Matrix.Translation(-about)

def build_rig(locks):
    # ---- the BOOM: a box beam, its pivot boss, the ram's lug; the TELESCOPE with the sheave's cheeks
    bm, uvl = new_bm()
    bx(bm, B0 + DB * (LB - 0.12) / 2, (0.085, (LB + 0.12) / 2, 0.1), PAINT, X, DB, NB)
    tube(bm, uvl, [B0 + X * -0.091, B0 + X * 0.091], [(0.075, 0.075)] * 2, PAINT, 16)
    for sx in (-1, 1): bx(bm, A0 + X * sx * 0.06 + NB * 0.05, (0.012, 0.05, 0.06), PAINT, X, DB, NB)
    tube(bm, uvl, [A0 + X * -0.08, A0 + X * 0.08], [(0.016, 0.016)] * 2, STEEL, 8)
    for i in range(4): bx(bm, B0 + DB * (0.35 + i * 0.35) + NB * 0.101, (0.06, 0.012, 0.004), MARK, X, DB, NB)                   # (its rating plates, tread on top)
    boom = mover(_finish(bm, 'wr_boom', 0.008, 1), 'turn', pivot=B0, axis=-X, range=[0.0, 0.61], painted=True)
    bm, uvl = new_bm()
    bx(bm, B0 + DB * ((LB - LX_ + LB + 0.2) / 2), (0.06, (LX_ + 0.2) / 2, 0.075), PAINT, X, DB, NB)
    assert LB - LX_ + EXT_B < LB - 0.25, 'the telescope keeps 25 cm in the boom'
    for sx in (-1, 1): bx(bm, SC + X * sx * 0.046 + DB * -0.02, (0.006, 0.13, 0.12), PAINT, X, DB, NB)                            # the sheave's cheeks
    tube(bm, uvl, [SC + X * -0.072, SC + X * 0.072], [(0.02, 0.02)] * 2, STEEL, 8)
    bx(bm, B0 + DB * (LB + 0.05) + NB * 0.081, (0.04, 0.04, 0.003), AMBER, X, DB, NB)                                            # a reflector
    mover(_finish(bm, 'wr_boom_ext', 0.006, 1), 'slide', rides='wr_boom', dir=DB, range=[0.0, EXT_B], painted=True)
    bm, uvl = new_bm()
    tube(bm, uvl, [SC + X * -0.03, SC + X * -0.02, SC + X * 0.02, SC + X * 0.03], [(RS, RS), (RS - 0.015, RS - 0.015), (RS - 0.015, RS - 0.015), (RS, RS)], STEEL, 20)
    for i in range(4):
        a = i / 4 * 2 * math.pi; bx(bm, SC + (Y * math.cos(a) + Z * math.sin(a)) * 0.04 + X * 0.0335, (0.0015, 0.012, 0.012), UNDER, X, Y * math.cos(a) + Z * math.sin(a), Y * -math.sin(a) + Z * math.cos(a))
    mover(_finish(bm, 'wr_sheave', 0.0), 'spin', rides='wr_boom_ext', pivot=SC, axis=X)
    # ---- the HOOK on its cable from the sheave: a block and a J hook
    HP = SC + V(0, -RS - 0.006, 0)
    bm, uvl = new_bm()
    tube(bm, uvl, [HP, HP - Z * 0.42], [(0.006, 0.006)] * 2, DASH, 6)
    bx(bm, HP - Z * 0.47, (0.035, 0.03, 0.05), AMBER)
    hk = HP - Z * 0.52
    tube(bm, uvl, [hk, hk - Z * 0.1] + [hk - Z * 0.16 + (Y * math.cos(t) - Z * math.sin(t)) * 0.06 + Y * -0.06 for t in [math.pi * (i / 6) for i in range(7)]], [(0.012, 0.012)] * 9, STEEL, 8)
    mover(_finish(bm, 'wr_hook', 0.0), 'turn', rides='wr_boom_ext', pivot=HP, axis=X, range=[-0.6, 0.6], eye=hk - Z * 0.22)
    # ---- the WINCH's drum: flanges (holed — it shows it turns), the cable wound on it
    bm, uvl = new_bm()
    tube(bm, uvl, [W0 + X * -0.2, W0 + X * 0.2], [(0.08, 0.08)] * 2, TRIM, 16)
    for sx in (-1, 1):
        tube(bm, uvl, [W0 + X * sx * 0.2, W0 + X * sx * 0.215], [(0.14, 0.14)] * 2, PAINT, 20)
        for i in range(5):
            a = i / 5 * 2 * math.pi; c = W0 + X * sx * 0.217 + (Y * math.cos(a) + Z * math.sin(a)) * 0.1
            tube(bm, uvl, [c, c + X * sx * 0.008], [(0.012, 0.012)] * 2, UNDER, 8)
    for i in range(6):
        x = -0.17 + i * 0.068
        tube(bm, uvl, [W0 + X * x + (Y * math.cos(s / 16 * 2 * math.pi) + Z * math.sin(s / 16 * 2 * math.pi)) * 0.092 for s in range(17)], [(0.012, 0.012)] * 17, DASH, 6, caps=False)
    mover(_finish(bm, 'wr_drum', 0.0), 'spin', pivot=W0, axis=X, painted=True)
    # ---- the CABLE from the drum to the sheave (stretched as the boom goes out)
    T0, T1 = W0 + Z * 0.104, SC + Z * (RS + 0.006)
    bm, uvl = new_bm(); tube(bm, uvl, [T0, T1], [(0.006, 0.006)] * 2, DASH, 6)
    mover(_finish(bm, 'wr_cable', 0.0), 'stretch', pivot=T0, aim=T1, aim_rides='wr_boom_ext')
    # ---- the boom's RAM: the barrel from the deck, the rod from the boom
    def ram(name, rodname, p0, p1, rides_head, lb, lr, rb, rr, mat):
        u = (p1 - p0).normalized()
        bm, uvl = new_bm()
        tube(bm, uvl, [p0, p0 + u * 0.03, p0 + u * (lb - 0.03), p0 + u * lb], [(rb * 0.8, rb * 0.8), (rb, rb), (rb, rb), (rb * 0.8, rb * 0.8)], mat, 14)
        tube(bm, uvl, [p0 + X * -0.03, p0 + X * 0.03], [(0.028, 0.028)] * 2, mat, 10)
        mover(_finish(bm, name, 0.0), 'aim', pivot=p0, aim=p1, aim_rides=rides_head, painted=mat == PAINT)
        bm, uvl = new_bm()
        tube(bm, uvl, [p1, p1 - u * lr], [(rr, rr)] * 2, MARK, 10)
        tube(bm, uvl, [p1 + X * -0.03, p1 + X * 0.03], [(0.026, 0.026)] * 2, STEEL, 10)
        mover(_finish(bm, rodname, 0.0), 'aim', rides=rides_head, pivot=p1, aim=p0)
    ram('wr_boom_ram', 'wr_boom_rod', D0, A0, 'wr_boom', 0.5, 0.5, 0.05, 0.026, PAINT)
    # ---- the WHEEL LIFT, built working (down and back), then folded up: the outer tube and its horn, the inner tube,
    # the crossbar head (its tilt), the two L-arms (folded along the crossbar when stowed), the safety chains
    lift = []
    bm, uvl = new_bm()
    bx(bm, L0 + DL * (LO_ - 0.08) / 2, (0.08, (LO_ + 0.08) / 2, 0.065), STEEL, X, DL, NL)
    tube(bm, uvl, [L0 + X * -0.09, L0 + X * 0.09], [(0.055, 0.055)] * 2, STEEL, 14)
    for sx in (-1, 1): bx(bm, L0 + NL * 0.12 + X * sx * 0.05, (0.012, 0.06, 0.12), STEEL, X, DL, NL)                              # the horn
    tube(bm, uvl, [QD + X * -0.071, QD + X * 0.071], [(0.016, 0.016)] * 2, STEEL, 8)
    bx(bm, L0 + DL * 0.4 + NL * 0.069, (0.05, 0.22, 0.003), AMBER, X, DL, NL)                                                  # a stripe on its top
    lift.append(mover(_finish(bm, 'wr_lift', 0.006, 1), 'turn', pivot=L0, axis=X, range=[0.0, round(-PHI + 0.12, 4)], deploy=round(-PHI, 4)))
    bm, uvl = new_bm()
    bx(bm, L0 + DL * (LE0 + LE1) / 2, (0.06, (LE1 - LE0) / 2, 0.05), TRIM, X, DL, NL)
    for sx in (-1, 1): bx(bm, E0 + X * sx * 0.077, (0.012, 0.07, 0.07), TRIM, X, DL, NL)
    assert LE0 + TRAVEL_L < LO_ - 0.1, 'the inner tube keeps 10 cm in the outer'
    lift.append(mover(_finish(bm, 'wr_lift_ext', 0.004, 1), 'slide', rides='wr_lift', dir=DL, range=[0.0, TRAVEL_L]))
    bm, uvl = new_bm()
    HC = E0 + DL * 0.07
    bx(bm, HC, (0.74, 0.06, 0.055), STEEL, X, DL, NL)
    tube(bm, uvl, [E0 + X * -0.1, E0 + X * 0.1], [(0.03, 0.03)] * 2, STEEL, 10)
    for sx in (-1, 1):
        for k in range(4):                                                                                                     # a safety chain
            c = HC + X * sx * 0.5 + DL * 0.06 - NL * (0.09 + 0.05 * k)
            tube(bm, uvl, [c + (NL * math.cos(s / 8 * 2 * math.pi) * 0.028 + (X if k % 2 else DL) * math.sin(s / 8 * 2 * math.pi) * 0.016) for s in range(9)], [(0.005, 0.005)] * 9, STEEL, 6, caps=False)
        bx(bm, HC + X * sx * 0.66 + DL * 0.063, (0.05, 0.003, 0.025), AMBER, X, DL, NL)                                          # the ends' reflectors (on its back)
    lift.append(mover(_finish(bm, 'wr_lift_head', 0.004, 1), 'turn', rides='wr_lift_ext', pivot=E0, axis=X, range=[-0.4, 0.4]))
    # the WINGS: a square bar in each end of the crossbar, slid out to the towed car's track — the L-arm pinned on its end
    # (2026-12-12: the arms stood at ±0.66 m, inside most cars' tyres; a real lift's arms slide out to them)
    for sx, nm in ((-1, 'wr_wing_L'), (1, 'wr_wing_R')):
        pa = HC + X * sx * 0.66
        bm, uvl = new_bm()
        bx(bm, HC + X * sx * 0.49, (0.23, 0.05, 0.028), TRIM, X, DL, NL)
        tube(bm, uvl, [pa - NL * 0.075, pa + NL * 0.075], [(0.03, 0.03)] * 2, TRIM, 10)                                         # the arm's pin
        lift.append(mover(_finish(bm, nm, 0.004, 1), 'slide', rides='wr_lift_head', dir=X * sx, range=[0.0, WING]))
    arms = []
    for sx, nm in ((-1, 'wr_arm_L'), (1, 'wr_arm_R')):
        pa = HC + X * sx * 0.66; foot = pa + DL * 0.55
        bm, uvl = new_bm()
        bar(bm, pa, foot, 0.07, 0.07, TRIM, NL, ext=0.04)
        bar(bm, foot - X * sx * 0.035, foot - X * sx * 0.26, 0.07, 0.06, TRIM, NL)
        bx(bm, foot - X * sx * 0.16 - DL * 0.045, (0.1, 0.012, 0.025), STEEL, X, DL, NL)                                          # the tyre's stop
        tube(bm, uvl, [pa - NL * 0.04, pa + NL * 0.04], [(0.045, 0.045)] * 2, TRIM, 12)
        # folded: turned in along the crossbar about its pin (axis NL); its opening turn the reverse
        for sgn in (1, -1):
            f = rot(sgn * math.pi / 2, NL, pa)
            if ((f @ foot) - pa).x * sx < 0: break
        o = _finish(bm, nm, 0.004, 1)
        o.data.transform(f)
        lift.append(mover(o, 'turn', rides=f'wr_wing_{nm[-1]}', pivot=pa, axis=NL * -sgn, range=[0.0, round(math.pi, 4)], work=round(math.pi / 2, 4)))
        arms.append((pa, foot))
    # ---- the lift folded up: every part of it, its pivots and axes into the stowed pose
    M3 = MS.to_3x3()
    for o in lift:
        o.data.transform(MS); e = RIG[o.name]
        for k_ in ('pivot', 'aim'):
            if k_ in e: e[k_] = MS @ e[k_]
        for k_ in ('axis', 'dir'):
            if k_ in e: e[k_] = (M3 @ e[k_]).normalized()
    # the lift's RAM, from under the deck to the horn as it stands stowed
    ram('wr_lift_ram', 'wr_lift_rod', C0, MS @ QD, 'wr_lift', 0.45, 0.43, 0.045, 0.022, TRIM)
    RIG['wr_lift_head']['cradle'] = MS @ ((arms[0][1] + arms[1][1]) / 2)
    # ---- the LOCKERS' doors (hinged at the front, swinging out) and the rear locker's hatch (hinged at the top)
    for (which, sx), (y0, y1, z0, z1) in locks.items():
        bm, uvl = new_bm()
        g = 0.004
        panel(bm, [V(sx * (HWB - 0.002), y0 - g, z0 + g), V(sx * (HWB - 0.002), y1 + g, z0 + g), V(sx * (HWB - 0.002), y1 + g, z1 - g), V(sx * (HWB - 0.002), y0 - g, z1 - g)], (-sx, 0, 0), 0.02, PAINT, INNER)
        for z in (z0 + (z1 - z0) * 0.3, z0 + (z1 - z0) * 0.7):
            bx(bm, V(sx * (HWB + 0.002), (y0 + y1) / 2, z), (0.004, (y0 - y1) / 2 - 0.06, 0.012), PAINT)                     # its pressed ribs
        if which == 'F':
            bx(bm, V(sx * (HWB + 0.012), y1 + 0.08, (z0 + z1) / 2), (0.012, 0.012, 0.05), STEEL)                              # the T-handle
            bx(bm, V(sx * (HWB + 0.022), y1 + 0.08, (z0 + z1) / 2), (0.008, 0.045, 0.012), STEEL)
            tube(bm, uvl, [V(sx * (HWB + 0.008), y0 + 0.004, z0 + 0.01), V(sx * (HWB + 0.008), y0 + 0.004, z1 - 0.01)], [(0.008, 0.008)] * 2, STEEL, 8)
            o = _finish(bm, f'wr_bin_{"L" if sx < 0 else "R"}', 0.004, 1)
            mover(o, 'turn', pivot=V(sx * (HWB + 0.008), y0 + 0.004, (z0 + z1) / 2), axis=Z * sx, range=[0.0, 1.75], painted=True)
        else:
            bx(bm, V(sx * (HWB + 0.012), (y0 + y1) / 2, z0 + 0.06), (0.012, 0.05, 0.012), STEEL)
            tube(bm, uvl, [V(sx * (HWB + 0.008), y0 - 0.01, z1 + 0.004), V(sx * (HWB + 0.008), y1 + 0.01, z1 + 0.004)], [(0.008, 0.008)] * 2, STEEL, 8)
            o = _finish(bm, 'wr_hatch_R', 0.004, 1)
            mover(o, 'turn', pivot=V(sx * (HWB + 0.008), (y0 + y1) / 2, z1 + 0.004), axis=-Y * sx, range=[0.0, 1.6], painted=True)
    # ---- the CONTROL LEVERS (the left rear): boom up / out, lift up / out — each rocks up and down
    for i, what in enumerate(('boom', 'boom_ext', 'lift', 'lift_ext')):
        y = RC0 - 0.13 - i * 0.1; pv = V(-HWB - 0.05, y, 0.85)
        bm, uvl = new_bm()
        tube(bm, uvl, [pv, pv + V(-0.16, 0, 0.1)], [(0.008, 0.008)] * 2, STEEL, 8)
        tube(bm, uvl, [pv + V(-0.15, 0, 0.094), pv + V(-0.2, 0, 0.125)], [(0.016, 0.016), (0.014, 0.014)], DASH, 10)
        mover(_finish(bm, f'wr_ctl_{i + 1}', 0.0), 'turn', pivot=pv, axis=Y, range=[-0.3, 0.3], works=what)
    # ---- the BEACONS on the light bar: amber domes turning, a bright mirror in each
    for sx, nm in ((-1, 'wr_beacon_L'), (1, 'wr_beacon_R')):
        c = V(sx * 0.48, YA - 0.1, ROOF + 0.175)
        bm, uvl = new_bm()
        tube(bm, uvl, [c, c + Z * 0.1, c + Z * 0.13], [(0.07, 0.07), (0.07, 0.07), (0.045, 0.045)], AMBER, 18)
        bx(bm, c + Z * 0.06 + Y * 0.068, (0.03, 0.006, 0.035), MARK)
        mover(_finish(bm, nm, 0.0), 'spin', pivot=c, axis=Z)

# ------------------------------------------------------------------------------------------ the kit, hooked
def join(name, objs):
    if name == 'body':
        statics, locks = body_static()
        build_rig(locks)
        objs = objs + statics
    return _join(name, objs)
carkit.join = join

def weather(bodies, wheels, sill, log_=print, **k):
    # THE TWIN WHEELS at the back: a second tyre and rim beside each, the pair centred on the track's rear
    for w in wheels:
        if w.name in ('wheel_RL', 'wheel_RR'):
            sx = -1 if w.name.endswith('L') else 1
            w.data.transform(Matrix.Translation(X * sx * (TW / 2 + 0.015)))
            twin = carkit.make_wheel(w.name + '_in', sx); twin.data.transform(Matrix.Translation(X * -sx * (TW / 2 + 0.015)))
            w.location = (sx * RTR, w.location.y, w.location.z); twin.location = w.location.copy()
            bpy.context.view_layer.update()                                  # (the join reads the matrices: set them first)
            _join(w.name, [w, twin])
            log(f'{w.name}: twin tyres at x {sx * RTR - TW / 2 - 0.015:.3f} and {sx * RTR + TW / 2 + 0.015:.3f}')
    others = [o for o in EXTRA if o not in PAINTED]
    return _weather(bodies + PAINTED, wheels + others, sill, log_, **k)
carkit.weather = weather

def paint_texture(objs, *a, **k): return _paint(objs + PAINTED, *a, **k)
carkit.paint_texture = paint_texture

G_ = lambda v: [round(c, 5) for c in gl(v)]
rig_out = {}
def extras():
    for o in EXTRA:
        e = RIG[o.name]; d = {'rig': e['kind']}
        for k_, v in e.items():
            if k_ == 'kind' or v is None: continue
            d[k_] = G_(v) if isinstance(v, Vector) else v
        for k_, v in d.items(): o[k_] = v
        rig_out[o.name] = d
def export(out, textured=False):
    extras()
    for o in EXTRA: o.select_set(True)
    assetkit.patch_gltf_vertex_colors()
    return _export(out, textured)
carkit.export = export

# ------------------------------------------------------------------------------------------ build
os.makedirs(os.path.dirname(OUT), exist_ok=True)
allp, info = carkit.build(P, OUT, log)
allp = allp + EXTRA

# the rig's checks: each ram's barrel and rod reach over its whole travel; the lift clear of the body stowed
def pose(state):
    """Each part's world transform for a state {part: value} (the doors of the cab: `door_FL` …: an angle)."""
    M = {}
    def m(name):
        if name is None: return Matrix.Identity(4)
        if name in M: return M[name]
        e = RIG[name]; mp = m(e.get('rides')); v = state.get(name, 0.0); k = e['kind']
        if k in ('turn', 'spin'): r = mp @ rot(v, e['axis'], e['pivot'])
        elif k == 'slide': r = mp @ Matrix.Translation(e['dir'] * v)
        else:
            p1 = mp @ e['pivot']; q1 = m(e.get('aim_rides')) @ e['aim']
            r0, n = e['aim'] - e['pivot'], q1 - p1
            R4 = r0.rotation_difference(n).to_matrix().to_4x4()
            if k == 'stretch':
                u = r0.normalized(); s = n.length / r0.length
                S = Matrix.Identity(4)
                for i in range(3):
                    for j in range(3): S[i][j] += (s - 1) * u[i] * u[j]
                R4 = R4 @ S
            r = Matrix.Translation(p1) @ R4 @ Matrix.Translation(-e['pivot'])
        M[name] = r; return r
    for n in RIG: m(n)
    return M
def reach(barrel, rod, lb, lr, states):
    ds = []
    for s in states:
        M = pose(s); e = RIG[barrel]
        p = M[barrel] @ e['pivot']; q = M[rod] @ RIG[rod]['pivot']; ds.append((q - p).length)
    log(f'{barrel}: {min(ds):.3f} … {max(ds):.3f} m (barrel {lb} + rod {lr})')
    assert max(ds) < lb + lr - 0.05 and min(ds) > max(lb, lr) + 0.03, barrel
lift_hi = RIG['wr_lift']['range'][1]
reach('wr_boom_ram', 'wr_boom_rod', 0.5, 0.5, [{'wr_boom': a} for a in (0.0, 0.3, 0.61)])
reach('wr_lift_ram', 'wr_lift_rod', 0.45, 0.43, [{'wr_lift': a} for a in (0.0, lift_hi / 2, lift_hi)])
for a in (0.0, 0.61):
    tip = pose({'wr_boom': a, 'wr_boom_ext': EXT_B})['wr_boom_ext'] @ SC
    log(f'boom {math.degrees(a):.0f}° up, out: the sheave at y {tip.y:.2f}, z {tip.z:.2f}')
dep = RIG['wr_lift']['deploy']
for ext in (0.0, TRAVEL_L):
    M = pose({'wr_lift': dep, 'wr_lift_ext': ext})
    low = min((M['wr_lift_head'] @ v.co).z for v in next(o for o in EXTRA if o.name == 'wr_lift_head').data.vertices)
    cr = M['wr_lift_head'] @ RIG['wr_lift_head']['cradle']
    log(f'lift working, out {ext} m: the head’s lowest {low:.3f} m, the cradle at y {cr.y:.2f} z {cr.z:.2f}')
stowed = [o for o in EXTRA if o.name.startswith(('wr_lift', 'wr_arm'))]
front = max((o.matrix_world @ v.co).y for o in stowed if o.name not in ('wr_lift_ram', 'wr_lift_rod') for v in o.data.vertices if (o.matrix_world @ v.co).z > 0.66)
log(f'stowed lift: its front {front:.3f} (the tail {YR:.3f}) — clear by {YR - front:.3f} m')

info.update(name='Wrecker', base='Ford F-350 Regular Cab DRW (1992–96), cab & chassis, 137 in WB, light-duty self-loading wrecker body (Holmes 440 / Vulcan 810 class)',
            wheelPos=[[round(-0.85, 3), R, round(-AY, 4)], [0.85, R, round(-AY, 4)], [-RTR, R, round(AY, 4)], [RTR, R, round(AY, 4)]], dualRear=True, dualOffset=round(TW / 2 + 0.015, 4),
            rig=rig_out)
tot = 0
for o in allp: o.data.calc_loop_triangles(); tot += len(o.data.loop_triangles)
info['triangles'] = tot
JS = os.path.join(FRONTEND, 'src', 'gameplay', 'vehicle', 'wrecker.json')
json.dump(info, open(JS, 'w'), indent=1, sort_keys=True)
log('wrote', JS, f'— {tot} triangles, {len(EXTRA)} rig parts')

# ------------------------------------------------------------------------------------------ preview renders
if PREVIEW:
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = int(kw.get('SAMPLES', 32)); sc.cycles.use_denoising = True
    sc.view_settings.view_transform = 'Standard'
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.62, 0.64, 0.66, 1)
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 2.6; sun.rotation_euler = (math.radians(35), math.radians(-20), math.radians(30)); sc.collection.objects.link(sun)
    me = bpy.data.meshes.new('ground'); gbm = bmesh.new(); bmesh.ops.create_grid(gbm, x_segments=1, y_segments=1, size=30); gbm.to_mesh(me); gbm.free()
    gnd = bpy.data.objects.new('ground', me); sc.collection.objects.link(gnd); gm = bpy.data.materials.new('gnd'); gm.use_nodes = True
    gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.32, 0.3, 0.27, 1); me.materials.append(gm)
    # (the paint as the game tints it: the baked pale texture times the factory colour)
    pm = carkit.MATS[PAINT]; N = pm.node_tree.nodes; bsdf = N['Principled BSDF']; tex = N['BAKE']
    mul = N.new('ShaderNodeMix'); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; mul.inputs['Factor'].default_value = 1.0
    pm.node_tree.links.new(tex.outputs['Color'], mul.inputs['A']); mul.inputs['B'].default_value = (*carkit.srgb(*P['paint']), 1)
    pm.node_tree.links.new(mul.outputs['Result'], bsdf.inputs['Base Color'])
    for k_, f_ in ((INNER, 0.35),):                                    # (the game darkens the linings: loadModels `inner`)
        b_ = carkit.MATS[k_].node_tree.nodes['Principled BSDF'].inputs['Base Color']; b_.default_value = tuple(c * f_ for c in b_.default_value[:3]) + (1,)
    gm_ = carkit.MATS[carkit.GLASS]; gm_.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.05, 0.06, 0.07, 1)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    sc.render.resolution_x, sc.render.resolution_y = int(kw.get('W', 1280)), int(kw.get('H', 720))
    os.makedirs(PREVIEW, exist_ok=True)
    cab_l = bpy.data.objects.new('cabl', bpy.data.lights.new('cabl', 'POINT')); cab_l.data.energy = 25; cab_l.data.shadow_soft_size = 0.3
    cab_l.location = (-0.1, P['cowl'] - 0.9, ROOF - 0.25); sc.collection.objects.link(cab_l)
    objs = {o.name: o for o in allp}
    def apply(state):
        M = pose(state)
        for n, o in objs.items():
            if n in M: o.matrix_world = M[n]
        for dn in ('door_FL', 'door_FR'):
            a = state.get(dn, 0.0)
            if dn in objs and a:
                h = V(*objs[dn]['hinge']); hb = V(h[0], -h[2], h[1])
                objs[dn].matrix_world = rot(a * (1 if dn.endswith('R') else -1), Z, hb)
    def shot(name, az, el, dist, target=(0, -0.4, 1.0), lens=50, state=None):
        apply(state or {})
        cab_l.hide_render = name != 'cockpit'
        a, e = math.radians(az), math.radians(el)
        d = V(math.sin(a) * math.cos(e), math.cos(a) * math.cos(e), math.sin(e))
        cam.data.lens = lens; cam.location = Vector(target) + d * dist; cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = os.path.join(PREVIEW, f'wrecker_{name}.png'); bpy.ops.render.render(write_still=True); log('shot', name)
    WORK = {'wr_boom': 0.45, 'wr_boom_ext': 0.7, 'wr_lift': dep, 'wr_lift_ext': 0.5, 'wr_arm_L': math.pi / 2, 'wr_arm_R': math.pi / 2, 'wr_bin_L': 1.4, 'wr_bin_R': 1.4,
            'wr_hatch_R': 1.3, 'wr_ctl_3': 0.3, 'wr_beacon_L': 0.8, 'wr_beacon_R': 2.0, 'door_FL': 1.0, 'wr_drum': 1.0, 'wr_hook': 0.0}
    only = kw.get('SHOTS')
    for nm, args in (('front34', dict(az=-40, el=12, dist=11.5)), ('back34', dict(az=-140, el=14, dist=11.5)), ('side', dict(az=-90, el=6, dist=12, lens=45)),
                     ('rear', dict(az=180, el=10, dist=9)), ('work_back34', dict(az=-145, el=18, dist=12, state=WORK)), ('work_side', dict(az=90, el=8, dist=12.5, lens=45, state=WORK)),
                     ('top', dict(az=-90, el=80, dist=12, state=WORK)), ('cockpit', dict(az=180, el=-10, dist=0.75, target=(-0.42, P['cowl'] - 0.35, SILL + 0.07 + 0.78), lens=22))):
        if only and nm not in only.split(','): continue
        shot(nm, **args)
log('done')
