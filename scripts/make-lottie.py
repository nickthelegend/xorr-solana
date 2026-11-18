#!/usr/bin/env python3
"""Makes XORR's onboarding Lottie animations from the app's own 3D art (no stock Lottie files).

Each file embeds one cutout from assets/art as an image layer and animates it, with vector sparks in the brand lavender:
  agent-hello.json      the agent bobs and squashes while four sparks twinkle around it (slide 1)
  strategy-rise.json    the candles rise and settle while a ring pulses under them (slide 2)
  keys-hold.json        the chain link rocks and a lavender halo breathes behind it (slide 3)
  onb-*.json            the four onboarding scenes (assets/art/scenes) float and breathe among twinkling sparks
All loop, 3 s at 60 fps, and draw on a transparent 360x360 canvas.

  python3 scripts/make-lottie.py      -> assets/lottie/*.json

After Clashy's app/scripts/make-lottie.py (2026-11-17), in XORR's palette.
"""
import base64, io, json, math, os
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ART = os.path.join(HERE, '..', 'assets', 'art')
OUT = os.path.join(HERE, '..', 'assets', 'lottie')
LAVENDER = [0.671, 0.624, 0.949, 1]  # #AB9FF2, the accent
WHITE = [0.969, 0.969, 0.973, 1]
FPS, OP, W = 60, 180, 360
EASE = {'o': {'x': [0.42], 'y': [0]}, 'i': {'x': [0.58], 'y': [1]}}


def asset(name, size):
    im = Image.open(os.path.join(ART, f'{name}.png')).convert('RGBA')
    im.thumbnail((size, size))
    buf = io.BytesIO()
    im.save(buf, 'PNG', optimize=True)
    return {'id': name, 'w': im.width, 'h': im.height, 'u': '', 'p': 'data:image/png;base64,' + base64.b64encode(buf.getvalue()).decode(), 'e': 1}


def kf(frames):
    out = []
    for i, (t, v) in enumerate(frames):
        k = {'t': t, 's': v if isinstance(v, list) else [v]}
        if i < len(frames) - 1:
            k.update(EASE)
        out.append(k)
    return {'a': 1, 'k': out}


def static(v):
    return {'a': 0, 'k': v}


def transform(p, s=None, r=None, o=None, a=(0, 0)):
    return {'p': p if isinstance(p, dict) else static(list(p) + [0]), 'a': static(list(a) + [0]),
            's': s or static([100, 100, 100]), 'r': r or static(0), 'o': o or static(100)}


def image_layer(ind, ref, ks):
    return {'ddd': 0, 'ind': ind, 'ty': 2, 'nm': ref, 'refId': ref, 'sr': 1, 'ks': ks, 'ao': 0, 'ip': 0, 'op': OP, 'st': 0, 'bm': 0}


def shape_layer(ind, nm, shapes, ks):
    return {'ddd': 0, 'ind': ind, 'ty': 4, 'nm': nm, 'sr': 1, 'ks': ks, 'ao': 0, 'shapes': shapes, 'ip': 0, 'op': OP, 'st': 0, 'bm': 0}


def group(items, fill=None, stroke=None):
    it = list(items)
    if fill:
        it.append({'ty': 'fl', 'c': static(fill), 'o': static(100), 'r': 1})
    if stroke:
        it.append({'ty': 'st', 'c': static(stroke[0]), 'o': static(100), 'w': static(stroke[1]), 'lc': 2, 'lj': 2})
    it.append({'ty': 'tr', 'p': static([0, 0]), 'a': static([0, 0]), 's': static([100, 100]), 'r': static(0), 'o': static(100)})
    return {'ty': 'gr', 'it': it}


def spark(r):
    """A four-point star of radius r, centred on the layer's origin."""
    pts, ins, outs = [], [], []
    for i in range(8):
        ang = math.pi / 2 * (i // 2) + (math.pi / 4 if i % 2 else 0)
        rad = r if i % 2 == 0 else r * 0.28
        pts.append([rad * math.cos(ang), rad * math.sin(ang)])
        ins.append([0, 0])
        outs.append([0, 0])
    return {'ty': 'sh', 'ks': static({'i': ins, 'o': outs, 'v': pts, 'c': True})}


def ellipse(w, h=None):
    return {'ty': 'el', 'p': static([0, 0]), 's': static([w, h or w])}


def doc(name, assets, layers):
    return {'v': '5.7.4', 'fr': FPS, 'ip': 0, 'op': OP, 'w': W, 'h': W, 'nm': name, 'ddd': 0, 'assets': assets, 'layers': layers}


def twinkle(ind, x, y, r, delay):
    """A spark that grows, turns and fades once per loop, starting `delay` frames in."""
    d = delay
    s = kf([(0, [0, 0, 100]), (d, [0, 0, 100]), (d + 24, [100, 100, 100]), (d + 54, [0, 0, 100]), (OP, [0, 0, 100])])
    rot = kf([(0, 0), (d, 0), (d + 54, 90), (OP, 90)])
    return shape_layer(ind, f'spark{ind}', [group([spark(r)], fill=LAVENDER)], transform((x, y), s=s, r=rot))


def agent_hello():
    a = asset('agent-avatar', 300)
    c = W / 2
    bob = kf([(0, [c, c + 6, 0]), (45, [c, c - 10, 0]), (90, [c, c + 6, 0]), (135, [c, c - 10, 0]), (OP, [c, c + 6, 0])])
    squash = kf([(0, [104, 96, 100]), (45, [97, 103, 100]), (90, [104, 96, 100]), (135, [97, 103, 100]), (OP, [104, 96, 100])])
    body = image_layer(1, a['id'], transform(bob, s=squash, a=(a['w'] / 2, a['h'] / 2)))
    sparks = [twinkle(2, 62, 92, 16, 0), twinkle(3, 300, 70, 12, 40), twinkle(4, 316, 250, 14, 85), twinkle(5, 52, 268, 10, 125)]
    return doc('agent-hello', [a], sparks + [body])


def strategy_rise():
    a = asset('strategy-candles', 300)
    c = W / 2
    rise = kf([(0, [c, c + 14, 0]), (60, [c, c - 6, 0]), (90, [c, c, 0]), (150, [c, c - 6, 0]), (OP, [c, c + 14, 0])])
    grow = kf([(0, [94, 94, 100]), (60, [102, 102, 100]), (90, [100, 100, 100]), (150, [102, 102, 100]), (OP, [94, 94, 100])])
    body = image_layer(1, a['id'], transform(rise, s=grow, a=(a['w'] / 2, a['h'] / 2)))
    ring_s = kf([(0, [60, 60, 100]), (90, [130, 130, 100]), (OP, [60, 60, 100])])
    ring_o = kf([(0, 60), (90, 0), (OP, 60)])
    ring = shape_layer(2, 'ring', [group([ellipse(200, 44)], stroke=(LAVENDER, 3))], transform((c, c + 120), s=ring_s, o=ring_o))
    sparks = [twinkle(3, 70, 80, 12, 20), twinkle(4, 296, 96, 14, 100)]
    return doc('strategy-rise', [a], sparks + [body, ring])


def keys_hold():
    a = asset('verified', 280)
    c = W / 2
    rock = kf([(0, -6), (45, 6), (90, -6), (135, 6), (OP, -6)])
    body = image_layer(1, a['id'], transform((c, c), r=rock, a=(a['w'] / 2, a['h'] / 2)))
    halo_s = kf([(0, [80, 80, 100]), (90, [100, 100, 100]), (OP, [80, 80, 100])])
    halo_o = kf([(0, 18), (90, 34), (OP, 18)])
    halo = shape_layer(2, 'halo', [group([ellipse(260)], fill=LAVENDER)], transform((c, c), s=halo_s, o=halo_o))
    sparks = [twinkle(3, 80, 70, 12, 10), twinkle(4, 292, 292, 14, 90), twinkle(5, 300, 84, 10, 140)]
    return doc('keys-hold', [a], sparks + [body, halo])


SCENES = os.path.join(HERE, '..', 'assets', 'art', 'scenes')


def scene(name, delays=(0, 50, 100, 140)):
    """An onboarding scene (2026-11-19, ChatGPT renders of the agent in the app's style): it floats and breathes while
    four sparks twinkle at its corners and a soft lavender glow pulses behind it."""
    im = Image.open(os.path.join(SCENES, f'{name}.png')).convert('RGBA')
    im.thumbnail((330, 330))
    buf = io.BytesIO()
    im.save(buf, 'PNG', optimize=True)
    a = {'id': name, 'w': im.width, 'h': im.height, 'u': '', 'p': 'data:image/png;base64,' + base64.b64encode(buf.getvalue()).decode(), 'e': 1}
    c = W / 2
    float_ = kf([(0, [c, c + 5, 0]), (90, [c, c - 7, 0]), (OP, [c, c + 5, 0])])
    breathe = kf([(0, [99, 99, 100]), (90, [102, 102, 100]), (OP, [99, 99, 100])])
    body = image_layer(1, a['id'], transform(float_, s=breathe, a=(a['w'] / 2, a['h'] / 2)))
    glow_s = kf([(0, [85, 85, 100]), (90, [100, 100, 100]), (OP, [85, 85, 100])])
    glow_o = kf([(0, 4), (90, 10), (OP, 4)])
    glow = shape_layer(2, 'glow', [group([ellipse(300)], fill=LAVENDER)], transform((c, c + 10), s=glow_s, o=glow_o))
    corners = [(46, 60, 13), (318, 58, 11), (322, 300, 14), (40, 306, 10)]
    sparks = [twinkle(3 + i, x, y, r, delays[i]) for i, (x, y, r) in enumerate(corners)]
    return doc(name, [a], sparks + [body, glow])


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    jobs = [('agent-hello', agent_hello), ('strategy-rise', strategy_rise), ('keys-hold', keys_hold)]
    jobs += [(n, (lambda n=n: scene(n))) for n in ('onb-agent', 'onb-markets', 'onb-copy', 'onb-keys') if os.path.exists(os.path.join(SCENES, f'{n}.png'))]
    for name, make in jobs:
        path = os.path.join(OUT, f'{name}.json')
        with open(path, 'w') as f:
            json.dump(make(), f, separators=(',', ':'))
        print(path, os.path.getsize(path) // 1024, 'KB')
