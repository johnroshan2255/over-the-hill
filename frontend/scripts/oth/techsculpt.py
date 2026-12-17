"""
THE TECHNICAL DISTRICTS, SCULPTED IN BLENDER (2026-12-17 — docs/PLAN_lakeland.md §12; the user: "sculpt it using
blender … show me while sculpting in blender").

Opens one district's real ground (the game's own grid: far.bin — the outland's 8 m — or height.bin, the valley's 2 m, read
at 4 m) as a mesh, coloured as the game paints it (grass, rock on the steep breaks, the roads brown, the places yellow),
and SCULPTS ITS MASSES ONE BY ONE in the viewport: ridges and knolls, each its own height, turn and ragged outline, some
with a bluff side; between them narrow gaps and dips, saddles where two meet, a hollow where a cell is left empty; kept
off the roads (cuttings), the places' yards, the water and the high ground. When it's done (or after you sculpt it more by
hand), it BAKES the lift — what's over the ground as it was — into public/oth/valley/tech<i>.bin (int16, cm) and
tech.json, which the game adds at load (mapPrep.techLand), and saves the .blend in scripts/oth/blend/.

  blender --python scripts/oth/techsculpt.py -- 0            # district 0, watched, then baked
  blender --python scripts/oth/techsculpt.py -- 0 --export   # bake the open .blend's sculpt again (after editing by hand)
  blender -b --python scripts/oth/techsculpt.py -- all       # every district, no window

Run from frontend/.
"""
import bpy, bmesh, json, math, os, sys
import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
MAP = os.path.join(ROOT, 'public', 'oth', 'valley')
BLEND = os.path.join(ROOT, 'scripts', 'oth', 'blend')
# [x, z, r] — technical.ts TECH (kept the same)
TECH = [(-3094, 206, 1200), (-1444, 4556, 1200), (-1144, -4594, 1200), (956, 2906, 1200), (222, 972, 520)]
EASE = 280

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
WHICH = argv[0] if argv else '0'
EXPORT = '--export' in argv

meta = json.load(open(os.path.join(MAP, 'meta.json'), encoding='utf8'))


def grid_of(i):
    """(the heights' grid for district i: the box's at 4 m inside it, else the outland's 8 m)"""
    cx, cz, r = TECH[i]
    box = abs(cx) + r < 2048 and abs(cz) + r < 2048
    g = meta['inner'] if box else meta['far']
    raw = np.fromfile(os.path.join(MAP, 'height.bin' if box else 'far.bin'), dtype='<u2').reshape(g['n'], g['n'])
    H = raw.astype(np.float32) * (g['range'] / 65535) + g['min']
    step = 4 if box else 8
    k = step // g['step']
    i0 = int(math.floor((cx - r - g['origin']) / g['step'])) // k * k
    j0 = int(math.floor((cz - r - g['origin']) / g['step'])) // k * k
    n = int(math.ceil(2 * r / step)) + 2
    sub = H[j0:j0 + n * k:k, i0:i0 + n * k:k]
    x0, z0 = g['origin'] + i0 * g['step'], g['origin'] + j0 * g['step']
    return sub.copy(), x0, z0, step


# ------------------------------------------------------------------------------------------------ noise
M32 = 0xFFFFFFFF


def hsh(i, j, s):
    i = np.asarray(i, dtype=np.int64) & M32
    j = np.asarray(j, dtype=np.int64) & M32
    q = (i * 374761393 + j * 668265263 + (s & M32) * 1442695041) & M32
    q = ((q ^ (q >> 13)) * 1274126177) & M32
    return ((q ^ (q >> 16)) & M32) / 4294967296.0


def vn(x, z, s):
    i, j = np.floor(x), np.floor(z)
    fx, fz = x - i, z - j
    u, v = fx * fx * (3 - 2 * fx), fz * fz * (3 - 2 * fz)
    i, j = i.astype(np.int64), j.astype(np.int64)
    a, b, c, d = hsh(i, j, s), hsh(i + 1, j, s), hsh(i, j + 1, s), hsh(i + 1, j + 1, s)
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v


def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# ------------------------------------------------------------------------------------------------ the landforms
# (2026-12-17, the user, of the first sculpt: "don't make it all the same shape … and it's not just terrain — we need
#  Ridge / Crest, Bluff / Overlook, Saddle / Dip and Shoreline / Bank"): each district COMPOSED of distinct landforms,
#  each kind its own shape, placed at uneven spacing —
#   RIDGE   a long curving spine, its crest rounded, its height rising and falling along it, down to SADDLES; one flank
#           steeper than the other now and then
#   BLUFF   an OVERLOOK: a long gentle back up to a flat top, then a steep (≤ 50°) rocky face — over a pond or a hollow
#   HOLLOW  a DIP: a sunken floor ringed by a rim of rising ground, its height uneven round it, one or two gaps in it (the
#           ways in); most hold a POND — its banks the ragged lake pattern's (Shoreline / Bank: the lake country's
#           water, dug at load — mapPrep.wetlands, lakeland.techPonds)
#   KNOLL   a rounded hump, round or long, flat-topped or domed — the filler between, its size and height uneven
#   TOR     a small steep-sided outcrop — rock walls by a narrow way
#  their feet 8–22 m apart (the corridors — a car's width a few times over), and over all of it nothing steeper than
#  50° (a slope limiter: nothing stretched).
TAN50 = math.tan(math.radians(50))


def features(t, H=None, gx0=0.0, gz0=0.0, gst=8.0):
    cx, cz, R = TECH[t]

    def spread(x, z, rr):
        """the ground's rise and fall under a circle (m, 5th to 95th percentile) — a pond's floor wants ≤ 12"""
        if H is None:
            return 0.0
        i0, i1 = int((x - rr - gx0) / gst), int((x + rr - gx0) / gst) + 1
        j0, j1 = int((z - rr - gz0) / gst), int((z + rr - gz0) / gst) + 1
        if i0 < 0 or j0 < 0 or i1 >= H.shape[1] or j1 >= H.shape[0]:
            return 99.0
        w = H[j0:j1, i0:i1]
        return float(np.percentile(w, 95) - np.percentile(w, 5))
    rng = np.random.default_rng(1000 + t)
    big = R > 800
    F, foot = [], []   # (foot: circles [x, z, r] — the spacing kept between landforms)

    def clear(x, z, r, gap):
        if math.hypot(x - cx, z - cz) + r > R - 40:
            return False
        return all(math.hypot(x - a, z - b) >= r + c + gap for a, b, c in foot)

    # the PLAINS (2026-12-17, the user: "we also need some plain places as well"): open meadows kept clear of every
    #  landform, their ground eased flat — the cramped ways open out now and then
    for _ in range(300):
        if sum(f['kind'] == 'plain' for f in F) >= (4 if big else 1):
            break
        r = rng.uniform(70, 130) * (1 if big else 0.7)
        a, d = rng.uniform(0, 2 * math.pi), rng.uniform(0, R * 0.7)
        x, z = cx + math.cos(a) * d, cz + math.sin(a) * d
        if not clear(x, z, r, 60):
            continue
        F.append(dict(kind='plain', x=x, z=z, r=r, seed=int(rng.integers(1 << 30))))
        foot.append([x, z, r])
    # the hollows (and their ponds)
    for _ in range(3000):
        if sum(f['kind'] == 'hollow' for f in F) >= (14 if big else 4):
            break
        pond = rng.random() < 0.7
        # (the ponds SMALL — the user: 'small small watery places' — many, 22–45 m; a dry dip bigger)
        Rr = rng.uniform(22, 45) if pond else rng.uniform(38, 72)
        a, d = rng.uniform(0, 2 * math.pi), rng.uniform(0, R * 0.78)
        x, z = cx + math.cos(a) * d, cz + math.sin(a) * d
        if not clear(x, z, Rr + 22, 24):
            continue
        # (a pond's hollow on ground gentle enough to hold one level — its floor within 9 m high to low)
        if pond and spread(x, z, Rr * 0.85) > 9:
            continue
        gaps = [rng.uniform(0, 2 * math.pi) for _ in range(rng.integers(1, 3))]
        F.append(dict(kind='hollow', x=x, z=z, Rr=Rr, H=rng.uniform(8, 16), wr=rng.uniform(16, 26), gaps=gaps,
                      pond=pond, seed=int(rng.integers(1 << 30))))
        foot.append([x, z, Rr + 22])
    # the bluffs: most beside a hollow, their face over it; a few on their own, facing out over the lower ground
    for h in [f for f in F if f['kind'] == 'hollow']:
        if rng.random() > 0.8:
            continue
        for _ in range(30):
            ra, rb = rng.uniform(70, 110), rng.uniform(45, 75)
            a = rng.uniform(0, 2 * math.pi)
            x, z = h['x'] + math.cos(a) * (h['Rr'] + 18 + ra * 0.35), h['z'] + math.sin(a) * (h['Rr'] + 18 + ra * 0.35)
            if not clear(x, z, ra * 0.55, 6):
                continue
            F.append(dict(kind='bluff', x=x, z=z, ra=ra, rb=rb, H=rng.uniform(18, 30), face=a + math.pi, seed=int(rng.integers(1 << 30))))
            foot.append([x, z, ra * 0.55])
            break
    for _ in range(200):
        if sum(f['kind'] == 'bluff' for f in F) >= (9 if big else 3):
            break
        ra, rb = rng.uniform(70, 110), rng.uniform(45, 75)
        a, d = rng.uniform(0, 2 * math.pi), rng.uniform(0, R * 0.75)
        x, z = cx + math.cos(a) * d, cz + math.sin(a) * d
        if not clear(x, z, ra * 0.6, 14):
            continue
        F.append(dict(kind='bluff', x=x, z=z, ra=ra, rb=rb, H=rng.uniform(16, 28), face=rng.uniform(0, 2 * math.pi), seed=int(rng.integers(1 << 30))))
        foot.append([x, z, ra * 0.6])
    # the ridges: curving spines
    for _ in range(600):
        if sum(f['kind'] == 'ridge' for f in F) >= (8 if big else 3):
            break
        L, w = rng.uniform(200, 460) * (1 if big else 0.7), rng.uniform(32, 55)
        a, d = rng.uniform(0, 2 * math.pi), rng.uniform(0, R * 0.7)
        x, z, hd = cx + math.cos(a) * d, cz + math.sin(a) * d, rng.uniform(0, 2 * math.pi)
        P, turn = [], rng.uniform(-0.06, 0.06)
        for s in np.arange(0, L, 10):
            P.append([x, z]); turn += rng.uniform(-0.03, 0.03); turn = max(-0.09, min(0.09, turn)); hd += turn
            x += math.cos(hd) * 10; z += math.sin(hd) * 10
        if not all(clear(p[0], p[1], w * 0.8, 12) for p in P[::3]):
            continue
        H = rng.uniform(14, 30)
        sad = [rng.uniform(0.25, 0.75) * L for _ in range(rng.integers(1, 3))]
        F.append(dict(kind='ridge', P=np.array(P), L=L, w=w, H=H, sad=sad, asym=rng.uniform(0.6, 1.0), side=rng.choice([-1, 1]), seed=int(rng.integers(1 << 30))))
        foot += [[p[0], p[1], w * 0.8] for p in P[::3]]
    # the filler: knolls and tors, darts thrown, each its own size and its own gap
    for _ in range(6000 if big else 1500):
        tor = rng.random() < 0.25
        r = rng.uniform(16, 28) if tor else rng.uniform(24, 58)
        a, d = rng.uniform(0, 2 * math.pi), R * math.sqrt(rng.random())
        x, z = cx + math.cos(a) * d, cz + math.sin(a) * d
        if not clear(x, z, r * 0.85, rng.uniform(8, 22)):
            continue
        el = 1 + rng.uniform(0, 0.9) ** 1.5
        F.append(dict(kind='tor' if tor else 'knoll', x=x, z=z, ra=r * el, rb=r, ang=rng.uniform(0, math.pi),
                      H=(rng.uniform(7, 13) if tor else r * rng.uniform(0.18, 0.38)), top=rng.uniform(1.0, 3.0), seed=int(rng.integers(1 << 30))))
        foot.append([x, z, r * 0.85 * math.sqrt(el)])
    # (sculpted kind by kind — the big shapes first, then the filler from the middle out)
    order = {'plain': 0, 'ridge': 1, 'bluff': 2, 'hollow': 3, 'knoll': 4, 'tor': 4}
    F.sort(key=lambda f: (order[f['kind']], math.hypot(f.get('x', f['P'][0][0] if 'P' in f else 0) - cx, f.get('z', f['P'][0][1] if 'P' in f else 0) - cz)))
    return F


def ragged(X, Z, s, k=0.28):
    return 1 + (vn(X / 24, Z / 24, s & 0xFFFF) - 0.5) * k + (vn(X / 9, Z / 9, (s >> 8) & 0xFFFF) - 0.5) * 0.06


def feat_box(f):
    if f['kind'] == 'ridge':
        P = f['P']; m = f['w'] * 1.6
        return P[:, 0].min() - m, P[:, 1].min() - m, P[:, 0].max() + m, P[:, 1].max() + m
    if f['kind'] == 'plain':
        return f['x'] - f['r'] * 1.4, f['z'] - f['r'] * 1.4, f['x'] + f['r'] * 1.4, f['z'] + f['r'] * 1.4
    r = {'hollow': f.get('Rr', 0) + 2.2 * f.get('wr', 0), 'bluff': f.get('ra', 0) * 2.0}.get(f['kind'], max(f.get('ra', 0), f.get('rb', 0)) * 1.5)
    return f['x'] - r, f['z'] - r, f['x'] + r, f['z'] + r


def feat_lift(f, X, Z):
    """(up, down): the landform's rise over (X, Z), and its dig (≤ 0)"""
    k, s = f['kind'], f['seed']
    down = np.zeros_like(X)
    if k == 'ridge':
        P, L = f['P'], f['L']
        best, sat, sgn = np.full(X.shape, 1e9), np.zeros_like(X), np.zeros_like(X)
        for i in range(len(P) - 1):
            ax, az = P[i]; bx, bz = P[i + 1]; ex, ez = bx - ax, bz - az; l2 = ex * ex + ez * ez
            tt = np.clip(((X - ax) * ex + (Z - az) * ez) / l2, 0, 1)
            dx, dz = X - ax - ex * tt, Z - az - ez * tt
            d = np.hypot(dx, dz)
            m = d < best
            best = np.where(m, d, best); sat = np.where(m, (i + tt) * 10, sat); sgn = np.where(m, np.sign(ex * dz - ez * dx), sgn)
        h = f['H'] * (0.62 + 0.38 * vn(sat / 90, np.full(X.shape, 3.7), s & 0xFFFF))
        for c in f['sad']:
            h = h * (1 - 0.62 * np.exp(-((sat - c) / 38) ** 2))
        h = h * sstep(0, 70, sat) * sstep(0, 70, L - sat)
        w = f['w'] * np.where(sgn == f['side'], f['asym'], 1.0)
        d = best / w * ragged(X, Z, s)
        return h * np.clip(1 - d * d, 0, None) ** 1.15, down
    dx, dz = X - f['x'], Z - f['z']
    if k == 'hollow':
        r = np.hypot(dx, dz); a = np.arctan2(dz, dx)
        g = np.ones_like(X)
        for ga in f['gaps']:
            dd = np.abs((a - ga + np.pi) % (2 * np.pi) - np.pi)
            g = g * (1 - 0.88 * (1 - sstep(0.18, 0.42, dd)))
        hv = 0.45 + 0.75 * vn(np.cos(a) * 1.6 + 5, np.sin(a) * 1.6 + 5, s & 0xFFFF)   # (the rim's height uneven round it)
        rr = r * ragged(X, Z, s, 0.18)
        up = f['H'] * hv * g * np.exp(-((rr - f['Rr']) / f['wr']) ** 2) * (rr > f['Rr'] * 0.55)
        down = -1.6 * np.clip(1 - (rr / (f['Rr'] * 0.85)) ** 2, 0, None)
        return up, down
    if k == 'bluff':
        c, sn = math.cos(f['face']), math.sin(f['face'])
        u, v = dx * c + dz * sn, -dx * sn + dz * c
        rg = ragged(X, Z, s)
        df = np.sqrt((u / (f['ra'] * 0.5)) ** 2 + (v / f['rb']) ** 2) * rg   # (the face's side: short)
        db = np.sqrt((u / (f['ra'] * 1.7)) ** 2 + (v / f['rb']) ** 2) * rg   # (the back: a long ramp up)
        top = f['H'] * (1 - sstep(0.62, 1.0, df))
        back = f['H'] * np.clip(1 - db ** 1.7, 0, None)
        return np.where(u > 0, top, np.minimum(back, f['H'])), down
    # knoll / tor
    c, sn = math.cos(f['ang']), math.sin(f['ang'])
    u, v = (dx * c + dz * sn) / f['ra'], (-dx * sn + dz * c) / f['rb']
    d = np.sqrt(u * u + v * v) * ragged(X, Z, s)
    if k == 'tor':
        return f['H'] * np.clip(1 - d ** 2.2, 0, None) ** 0.55, down
    return f['H'] * np.clip(1 - d ** (2 * f['top']), 0, None) ** 1.2, down


def limit(st):
    """nothing steeper than 50° (nothing stretched): the raised ground eased down where it would be"""
    H, step = st['H'], st['step']
    lo = np.minimum(st['dig'], 0)
    Hn = H + st['up'] + st['dig']
    for _ in range(40):
        m = Hn.copy()
        for sy, sx, dist in ((0, 1, 1), (0, -1, 1), (1, 0, 1), (-1, 0, 1), (1, 1, 1.414), (1, -1, 1.414), (-1, 1, 1.414), (-1, -1, 1.414)):
            nb = np.roll(np.roll(Hn, sy, 0), sx, 1) + TAN50 * step * dist
            m = np.minimum(m, nb)
        m = np.maximum(m, H + lo)
        if np.allclose(m, Hn, atol=0.01):
            break
        Hn = m
    st['lift'] = Hn - H


def step_feat(st):
    """one landform on, its own box of the grid: the rises joined smoothly (a saddle where two meet), the digs summed"""
    f = st['ms'][st['k']]; st['k'] += 1
    x0, z0, x1, z1 = feat_box(f)
    X, Z = st['X'], st['Z']
    sel = (X > x0) & (X < x1) & (Z > z0) & (Z < z1)
    if not sel.any():
        return
    if f['kind'] == 'plain':
        # (eased to the mean of its ground, at most 3 m either way, its edge blended over 40 % of its radius)
        r = np.hypot(X[sel] - f['x'], Z[sel] - f['z']) * ragged(X[sel], Z[sel], f['seed'], 0.2)
        Hs = st['H'][sel]
        w = 1 - sstep(f['r'] * 0.6, f['r'] * 1.0, r)
        tgt = float(np.mean(Hs[r < f['r'] * 0.6])) if (r < f['r'] * 0.6).any() else float(np.mean(Hs))
        dv = np.clip(tgt - Hs, -3, 3) * w * st['K'][sel]
        st['up'][sel] = np.maximum(st['up'][sel], np.maximum(dv, 0))
        st['dig'][sel] = np.minimum(st['dig'][sel], np.minimum(dv, 0))
        st['lift'] = st['up'] + st['dig']
        return
    if f['kind'] == 'hollow':
        # A BASIN (the pond's, and a dry hollow's the same): its floor LEVEL at one height (the ground's 35th percentile
        # under it — cut on the uphill side, filled on the downhill), a bowl 1.6 m deep in it, the rim round it raised from
        # that level (its height uneven, its gaps low — a pond's never under 1.2 m over its water)
        Xs, Zs, Hs = X[sel], Z[sel], st['H'][sel]
        r = np.hypot(Xs - f['x'], Zs - f['z']) * ragged(Xs, Zs, f['seed'], 0.18)
        fl = r < f['Rr'] * 0.85
        L = float(np.percentile(Hs[fl], 35)) if fl.any() else float(np.mean(Hs))
        # (on a steep hillside — its floor's ground over 12 m from high to low — no pond: a level floor there would be a
        #  dam; a dry dip, as the land lies)
        if not fl.any() or float(np.percentile(Hs[fl], 95) - np.percentile(Hs[fl], 5)) > 12:
            f['pond'] = False
            a, dn = feat_lift(f, Xs, Zs)
            K = st['K'][sel]
            st['up'][sel] = np.maximum(st['up'][sel], a * K)
            st['dig'][sel] = np.minimum(st['dig'][sel], dn * K)
            st['lift'] = st['up'] + st['dig']
            return
        up, _ = feat_lift(f, Xs, Zs)
        if f['pond']:
            up = np.maximum(up, 1.2 * np.exp(-((r - f['Rr']) / f['wr']) ** 2) * (r > f['Rr'] * 0.85))
        bowl = -1.6 * np.clip(1 - (r / (f['Rr'] * 0.85)) ** 2, 0, None)
        w = 1 - sstep(f['Rr'] * 0.85, f['Rr'] + f['wr'] * 1.2, r)   # (how much the level holds: all of the floor, the rim's foot easing out)
        T = (L + bowl) * w + Hs * (1 - w)
        T = np.maximum(T, np.where(r > f['Rr'] * 0.85, L + up, -1e9))   # (the rim: over the level by its own height)
        T = np.maximum(T, np.where(r > f['Rr'] * 0.85, Hs + up * (1 - w), -1e9))
        dv = (T - Hs) * st['K'][sel]
        st['up'][sel] = np.maximum(st['up'][sel], np.maximum(dv, 0))
        st['dig'][sel] = np.minimum(st['dig'][sel], np.minimum(dv, 0))
        st['lift'] = st['up'] + st['dig']
        if f['pond']:
            st['pond'] |= np.hypot(X - f['x'], Z - f['z']) < f['Rr'] * 0.62
        return
    a, dn = feat_lift(f, X[sel], Z[sel])
    K = st['K'][sel]
    a = a * K
    b = st['up'][sel]
    hi, lo = np.maximum(a, b), np.minimum(a, b)
    hh = np.clip(5 - (hi - lo), 0, None) / 5
    st['up'][sel] = hi + hh * hh * 5 * 0.25 * (lo > 0.05)
    st['dig'][sel] = np.minimum(st['dig'][sel], dn * K)
    st['lift'] = st['up'] + st['dig']
    if f['kind'] == 'hollow' and f['pond']:
        st['pond'] |= np.hypot(X - f['x'], Z - f['z']) < f['Rr'] * 0.62


def keeps(t, X, Z, H):
    """the district's edge, the roads (cuttings), the places, the water, the high ground — 0 … 1 a vertex"""
    cx, cz, r = TECH[t]
    k = 1 - sstep(r - EASE, r, np.hypot(X - cx, Z - cz))
    k *= 1 - sstep(560, 620, H)
    O = meta.get('outland') or {}
    pts = [(p['x'], p['z'], (p.get('r') or 30) + 15) for p in O.get('places', [])]
    pts += [(l['x'], l['z'], (l.get('r') or 20) + 15) for l in meta.get('landmarks', [])]
    pts += [(L['x'], L['z'], L['r'] + 10) for L in O.get('lakes', [])]
    W = meta['water']
    for R in [W.get('river')] + (W.get('streams') or []):
        if R:
            pts += [(R['x'][i], R['z'][i], R['hw'][i] * 1.6 + 8) for i in range(0, len(R['x']), 2)]
    for b in meta.get('bridges', []):
        pts += [(b['x0'], b['z0'], 30), (b['x1'], b['z1'], 30)]
    for (px, pz, pr) in pts:
        if abs(px - cx) > r + pr + 60 or abs(pz - cz) > r + pr + 60:
            continue
        k *= sstep(pr, pr + 55, np.hypot(X - px, Z - pz))
    rd = np.full(X.shape, 1e9, dtype=np.float32)
    lines = (meta.get('trails') or {}).get('lines', []) + ((O.get('trails') or {}).get('lines', []))
    for L in lines:
        for a in range(len(L) - 1):
            ax, az = L[a]; bx, bz = L[a + 1]
            if min(ax, bx) > cx + r + 50 or max(ax, bx) < cx - r - 50 or min(az, bz) > cz + r + 50 or max(az, bz) < cz - r - 50:
                continue
            ex, ez = bx - ax, bz - az
            l2 = ex * ex + ez * ez or 1e-9
            tt = np.clip(((X - ax) * ex + (Z - az) * ez) / l2, 0, 1)
            rd = np.minimum(rd, np.hypot(X - ax - ex * tt, Z - az - ez * tt))
    return k * sstep(8, 40, rd), rd


# ------------------------------------------------------------------------------------------------ the mesh and its look
def colours(Hn, step, rd, place):
    """grass / rock by the slope (the steep breaks only), the roads brown, the places' yards yellow"""
    gy, gx = np.gradient(Hn, step)
    sl = np.hypot(gx, gy)
    rock = sstep(0.7, 1.0, sl)[..., None]
    grass = np.array([0.30, 0.42, 0.20]); stone = np.array([0.42, 0.42, 0.44]); road = np.array([0.55, 0.45, 0.32])
    c = grass * (1 - rock) + stone * rock
    c = np.where((rd < 4)[..., None], road, c)
    c = np.where(place[..., None], np.array([0.9, 0.75, 0.2]), c)
    shade = np.clip(0.75 + (-gx - gy) * 0.25, 0.45, 1.2)[..., None]
    return np.clip(c * shade, 0, 1)


def build(t):
    H, x0, z0, step = grid_of(t)
    n = H.shape[0]
    X, Z = np.meshgrid(x0 + np.arange(n) * step, z0 + np.arange(n) * step)
    K, rd = keeps(t, X, Z, H)
    cx, cz, r = TECH[t]
    place = np.zeros(H.shape, bool)
    for p in (meta.get('outland') or {}).get('places', []) + meta.get('landmarks', []):
        if abs(p['x'] - cx) < r and abs(p['z'] - cz) < r:
            place |= np.hypot(X - p['x'], Z - p['z']) < 12
    st_ms = features(t, H, x0, z0, step)
    name = f'District{t}'
    if name in bpy.data.objects:
        bpy.data.objects.remove(bpy.data.objects[name])
    me = bpy.data.meshes.new(name)
    vs = np.stack([X.ravel() - cx, -(Z.ravel() - cz), H.ravel()], 1).astype(np.float32)
    faces = []
    for j in range(n - 1):
        for i in range(n - 1):
            a = j * n + i
            faces.append((a, a + 1, a + n + 1, a + n))
    me.from_pydata(vs.tolist(), [], faces)
    base = me.attributes.new('base', 'FLOAT', 'POINT'); base.data.foreach_set('value', H.ravel().astype(np.float32))
    col = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    me.color_attributes.active_color = col
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    ob['ponds'] = json.dumps([[round(f['x'], 1), round(f['z'], 1), round(f['Rr'] * 0.62, 1)] for f in st_ms if f['kind'] == 'hollow' and f['pond']])
    ob['district'] = t; ob['x0'] = x0; ob['z0'] = z0; ob['step'] = step; ob['n'] = n
    st = dict(t=t, H=H, X=X, Z=Z, K=K, rd=rd, place=place, lift=np.zeros_like(H), up=np.zeros_like(H), dig=np.zeros_like(H), pond=np.zeros(H.shape, bool), me=me, n=n, step=step, ms=st_ms, k=0)
    paint(st)
    return st


def paint(st):
    Hn = st['H'] + st['lift']
    c = colours(Hn, st['step'], st['rd'], st['place'])
    c = np.where(st['pond'][..., None], np.array([0.30, 0.50, 0.62]), c)   # (a pond: the water the load lays there)
    rgba = np.concatenate([c, np.ones(c.shape[:2] + (1,))], 2).astype(np.float32)
    st['me'].color_attributes['Col'].data.foreach_set('color', rgba.ravel())
    co = np.empty(st['n'] * st['n'] * 3, np.float32)
    st['me'].vertices.foreach_get('co', co)
    co[2::3] = Hn.ravel()
    st['me'].vertices.foreach_set('co', co)
    st['me'].update()


def bake(st=None, ob=None):
    """the lift (cm, int16) into public/oth/valley/tech<i>.bin, the districts' list into tech.json; the .blend kept"""
    if ob is not None:
        me = ob.data
        n = ob['n']
        co = np.empty(n * n * 3, np.float32); me.vertices.foreach_get('co', co)
        base = np.empty(n * n, np.float32); me.attributes['base'].data.foreach_get('value', base)
        lift = (co[2::3] - base).reshape(n, n)
        t, x0, z0, step = ob['district'], ob['x0'], ob['z0'], ob['step']
    else:
        limit(st)
        paint(st)
        lift, t, n, step = st['lift'], st['t'], st['n'], st['step']
        _, x0, z0, _ = grid_of(t)
    np.clip(np.round(lift * 100), -32767, 32767).astype('<i2').tofile(os.path.join(MAP, f'tech{t}.bin'))
    jp = os.path.join(MAP, 'tech.json')
    # (the ponds — lakeland.techPonds: their water the lake country's, dug at load; [x, z, r])
    ponds = [[round(f['x'], 1), round(f['z'], 1), round(f['Rr'] * 0.62, 1)] for f in (st['ms'] if st else []) if f['kind'] == 'hollow' and f['pond']]
    if ob is not None:
        ponds = json.loads(ob.get('ponds', '[]'))
    # (the HUBS — waysGen.lanes joins them with lanes, every one reached: [x, z, kind] — a plain's middle, a pond's shore
    #  (toward the district's middle), a dry dip's floor, a bluff's top (its overlook — up its back), a ridge's saddle)
    hubs = []
    for f in (st['ms'] if st else []):
        k = f['kind']
        if k == 'plain':
            hubs.append([f['x'], f['z'], 'plain'])
        elif k == 'hollow':
            if f['pond']:
                cx, cz, _ = TECH[t]; a = math.atan2(cz - f['z'], cx - f['x'])
                hubs.append([f['x'] + math.cos(a) * f['Rr'] * 0.8, f['z'] + math.sin(a) * f['Rr'] * 0.8, 'shore'])
            else:
                hubs.append([f['x'], f['z'], 'dip'])
        elif k == 'bluff':
            hubs.append([f['x'] - math.cos(f['face']) * f['ra'] * 0.15, f['z'] - math.sin(f['face']) * f['ra'] * 0.15, 'overlook'])
        elif k == 'ridge':
            c = f['sad'][0]; i = min(len(f['P']) - 1, int(c / 10))
            hubs.append([float(f['P'][i][0]), float(f['P'][i][1]), 'saddle'])
    hubs = [[round(h[0], 1), round(h[1], 1), h[2]] for h in hubs]
    J = json.load(open(jp)) if os.path.exists(jp) else {'districts': []}
    J['districts'] = [d for d in J['districts'] if d['i'] != t] + [dict(i=t, x0=x0, z0=z0, step=step, n=n, file=f'tech{t}.bin', ponds=ponds, hubs=hubs)]
    J['districts'].sort(key=lambda d: d['i'])
    json.dump(J, open(jp, 'w'), indent=1)
    if st and f'District{t}' in bpy.data.objects:
        bpy.data.objects[f'District{t}']['ponds'] = json.dumps(ponds)
    os.makedirs(BLEND, exist_ok=True)
    if bpy.app.background is False:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(BLEND, f'tech{t}.blend'))
    print(f'[techsculpt] district {t}: baked {n}x{n} at {step} m, max lift {float(lift.max()):.1f} m')


def view(st):
    """the 3D view framed on the district from a three-quarter angle, the ground in its own colours"""
    for win in bpy.context.window_manager.windows:
        for area in win.screen.areas:
            if area.type != 'VIEW_3D':
                continue
            sp = area.spaces.active
            sp.shading.type = 'SOLID'
            sp.shading.color_type = 'VERTEX'
            sp.shading.light = 'STUDIO'
            sp.clip_end = 20000
            sp.overlay.show_floor = False
            sp.overlay.show_axis_x = sp.overlay.show_axis_y = False
            r3 = sp.region_3d
            r = TECH[st['t']][2]
            r3.view_location = (0, 0, float(np.median(st['H'])))
            r3.view_distance = r * 2.1
            from mathutils import Euler
            r3.view_rotation = Euler((math.radians(58), 0, math.radians(28)), 'XYZ').to_quaternion()
            r3.view_perspective = 'PERSP'


def main():
    if EXPORT:
        for ob in bpy.data.objects:
            if ob.get('district') is not None:
                bake(ob=ob)
        return
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob)
    which = range(len(TECH)) if WHICH == 'all' else [int(WHICH)]
    if bpy.app.background:
        for t in which:
            st = build(t)
            while st['k'] < len(st['ms']):
                step_feat(st)
            bake(st)
        return
    st = build(which[0])
    print(f"[techsculpt] district {which[0]}: {len(st['ms'])} landforms to sculpt")

    def tick():
        if st['k'] == 0:
            view(st)
        for _ in range(4):
            if st['k'] < len(st['ms']):
                step_feat(st)
        paint(st)
        if st['k'] >= len(st['ms']):
            bake(st)
            return None
        return 0.08
    bpy.app.timers.register(tick, first_interval=1.0)


main()
