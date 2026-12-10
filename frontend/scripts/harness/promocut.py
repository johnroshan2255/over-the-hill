"""promocut.py <footage dir> <edit.json> <out dir> — THE PREVIEW VIDEO CUT (2026-12-10; the footage from promo.mjs).

edit.json: { "cover": "<landscape cover png>", "coverP": "<portrait cover png, 2:3>", "hold": 0.5, "fade": 0.3,
             "clips": [ { "dir": "film_0-86", "from": 12.0, "len": 1.6, "px": 0.5, "fade": 0 }, … ] }
  from / len: seconds into that folder's frames (30 a second); px: where the 2:3 cut's middle sits across the frame
  (0 left … 1 right); fade: seconds of crossfade INTO this clip (0: a cut).
Writes <out>/landscape_1920x1080.mp4 and <out>/portrait_1080x1620.mp4 — H.264, 30 fps, no sound — the cover the first
frame (CrazyGames: "use your static cover as the opening frame"; no black, no logo, no words but the cover's title).
"""
import json, os, subprocess, sys, shutil
from PIL import Image

FPS = 30
src, edit_path, out = sys.argv[1], sys.argv[2], sys.argv[3]
E = json.load(open(edit_path))
os.makedirs(out, exist_ok=True)


def frames_of(clip):
    d = os.path.join(src, clip['dir'])
    a = round(clip['from'] * FPS)
    n = round(clip['len'] * FPS)
    return [os.path.join(d, 'f_%05d.jpg' % (a + i)) for i in range(n)]


def portrait(im, px):
    # the 2:3 strip of a 16:9 frame (720 × 1080 of 1920 × 1080), up to 1080 × 1620
    w = round(im.height * 2 / 3)
    x = min(max(0, round(px * im.width - w / 2)), im.width - w)
    return im.crop((x, 0, x + w, im.height)).resize((1080, 1620), Image.LANCZOS)


for kind, size in (('landscape', (1920, 1080)), ('portrait', (1080, 1620))):
    seq = os.path.join(out, 'seq_' + kind)
    shutil.rmtree(seq, ignore_errors=True)
    os.makedirs(seq)
    k = 0

    def put(im):
        global k
        im.convert('RGB').save(os.path.join(seq, 'o_%05d.png' % k), compress_level=1)
        k += 1

    cover = Image.open(E['cover'] if kind == 'landscape' else E['coverP']).convert('RGB').resize(size, Image.LANCZOS)
    for _ in range(round(E.get('hold', 0.5) * FPS)):
        put(cover)
    prev = cover
    for ci, clip in enumerate(E['clips']):
        fs = frames_of(clip)
        fade = round((E.get('fade', 0.3) if ci == 0 else clip.get('fade', 0)) * FPS)
        for i, f in enumerate(fs):
            im = Image.open(f).convert('RGB')
            if im.size != (1920, 1080):
                im = im.resize((1920, 1080), Image.LANCZOS)
            im = im if kind == 'landscape' else portrait(im, clip.get('px', 0.5))
            if i < fade:
                im = Image.blend(prev, im, (i + 1) / (fade + 1))
            put(im)
        prev = im
    mp4 = os.path.join(out, f'{kind}_{size[0]}x{size[1]}.mp4')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-framerate', str(FPS), '-i', os.path.join(seq, 'o_%05d.png'),
                    '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-pix_fmt', 'yuv420p', '-profile:v', 'high',
                    '-movflags', '+faststart', '-an', mp4], check=True)
    shutil.rmtree(seq)
    print(mp4, f'{k / FPS:.2f} s', f'{os.path.getsize(mp4) / 1048576:.1f} MB')
