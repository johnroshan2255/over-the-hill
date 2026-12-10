# filmstart.py — filmstart.mjs's reader: each recorded frame's brightness against what the page said was up then.
import sys, json, os
from PIL import Image
d = sys.argv[1]
J = json.load(open(os.path.join(d, 'frames.json')))
log = J['log']
def state(at):
    # (the page's last state at or before the frame)
    lo, hi = 0, len(log) - 1
    while lo < hi:
        m = (lo + hi + 1) // 2
        if log[m][0] <= at: lo = m
        else: hi = m - 1
    return log[lo]
rows = []
for f in J['frames']:
    im = Image.open(os.path.join(d, 'f%05d.jpg' % f['n'])).convert('L')
    w, h = im.size
    # (the frame without its middle band: the loading's words and the film's cards are there)
    from PIL import ImageStat
    lum = (ImageStat.Stat(im.crop((0, 0, w, h // 3))).mean[0] + ImageStat.Stat(im.crop((0, 2 * h // 3, w, h))).mean[0]) / 2
    rows.append((f['n'], f['at'], lum, state(f['at'])))
# the film's first lit frame: its clock running (t > 0.05) — before it, from the last frame the loading / the title
# covered, every frame is to be black
first = next((i for i, r in enumerate(rows) if r[3][6] > 0.05), len(rows))
covered = lambda s: s[1] == 1 or s[3] == 1 or s[7] == 0
# (a frame is the page's picture of a moment before its stamp: covered if the page was, at any sample in the 60 ms before)
def was_covered(at):
    return any(covered(s) for s in log if at - 60 <= s[0] <= at + 5)
bad = [r for r in rows[:first] if not covered(r[3]) and not was_covered(r[1]) and r[2] > 24]
# THE PAGE'S OWN WORD, frame by frame (the recording can miss a frame or two): from the loading's cover first up to
# the film's black, never a frame with neither over the world (nor the title)
ic = next((i for i, s in enumerate(log) if s[1] == 1), None)
naked = [s for s in log[ic:] if s[1] == 0 and s[3] == 0 and s[4] < 0] if ic is not None else []
iv = next((i for i, s in enumerate(log) if s[4] >= 0), None)
if iv is not None: naked = [s for s in naked if s[0] < log[iv][0]]
if naked:
    print('  UNCOVERED: %d frames (%.0f ms) with no cover, no title and no film over the world' % (len(naked), naked[-1][0] - naked[0][0] + 16))
    bad = bad or [rows[0]]
# (and through the loading itself: a frame of the game under the words — the canvas shown, no cover, no title)
t0 = rows[0][1]
print('  %d frames; the film\'s clock runs from frame %d (%.2f s)' % (len(rows), first, (rows[first][1] - t0) / 1000 if first < len(rows) else -1))
prev = None
for r in rows:
    s = r[3]
    k = ('cover' if s[1] else '') + (' status' if s[2] else '') + (' title' if s[3] else '') + (' veil %.2f' % s[4] if s[4] >= 0 else '') + (' film t=%.2f' % s[6] if s[5] else '') + (' canvas-hidden' if s[7] == 0 else '')
    key = (k.split(' veil')[0].split(' film t=')[0], s[5], round(r[2] / 24))
    if key != prev:
        print('    %6.2f s  f%05d  lum %5.1f  %s' % ((r[1] - t0) / 1000, r[0], r[2], k))
        prev = key
if bad and not naked:
    print('  THE GAME SEEN before the film: %d frames, %.2f–%.2f s (lum up to %.0f)' % (len(bad), (bad[0][1] - t0) / 1000, (bad[-1][1] - t0) / 1000, max(b[2] for b in bad)))
# a sheet: the frames round the start (from 6 before the first uncovered one)
i0 = next((i for i, r in enumerate(rows) if not covered(r[3])), 0)
pick = rows[max(0, i0 - 4): i0 + 44]
if pick:
    ims = [Image.open(os.path.join(d, 'f%05d.jpg' % r[0])) for r in pick]
    w, h = ims[0].size
    cols = 8
    sh = Image.new('RGB', (w * cols // 2, (h // 2) * ((len(ims) + cols - 1) // cols)))
    for i, im in enumerate(ims): sh.paste(im.resize((w // 2, h // 2)), ((i % cols) * (w // 2), (i // cols) * (h // 2)))
    sh.save(os.path.join(d, 'sheet.png'))
print('VERDICT ' + ('ok' if not bad else 'seen'))
