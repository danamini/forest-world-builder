# The word on the opening screen, grown and sawn from birch. Run: Blender -b -P blender/title.py -- out.png [width] [samples]
# public/wood-title{,-small}.webp are this at 4000 px and 128 samples, scaled to 2000 and 1000 px.
# Poles make the straight strokes and hollow log slices make the round ones.
import math, sys
import numpy as np
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent)); sys.dont_write_bytecode = True
from kit import *

out, *rest = sys.argv[sys.argv.index('--') + 1:]
width, samples = (int(v) for v in (rest + ['1000', '48'][len(rest):]))

r = .118
pole((-.03, .02, 1.47), (.40, .02, -.05), r * .94, r * 1.06, 1, .018, (.75, 0), [(.33, .5, .05)], 1.25)
pole((.72, .2, 1.42), (.30, .2, -.03), r * .9, r, 2, -.015, (.75, 0), dry=1.25)
pole((.64, -.03, 1.47), (1.06, -.03, -.05), r * .92, r * 1.04, 3, -.012, (.75, 0), [(.55, -.6, .045)], 1.25)
pole((1.42, .17, 1.50), (.97, .17, -.03), r * .9, r, 4, .016, (.75, 0), [(.3, .4, .04)], 1.25)
ring(1.86, .49, 1.3, .2)
ring(2.90, .5, 4.1, -.13, .04)
ring(3.93, .49, 7.7, .16, 0, y=.08)
pole((4.40, -.06, 1.62), (4.37, -.06, -.05), r * .95, r * 1.08, 6, .02, (.75, 0), [(.42, .55, .05), (.75, -.5, .035)], 1.25)

for c in [(.36, .1, -.05, .3, .2, .1), (1.02, .08, -.05, .28, .2, .1), (1.86, .02, -.045, .3, .2, .085), (2.88, .02, -.045, .33, .2, .085), (3.9, .1, -.045, .3, .2, .085), (4.38, -.03, -.05, .25, .2, .1), (.68, .16, -.07, .2, .15, .06), (1.43, .1, -.07, .25, .15, .055), (2.38, .1, -.07, .27, .15, .055), (3.4, .1, -.07, .27, .15, .055)]: cushion(*c)

grow_moss(620000)

spray((-.02, -.06, 1.38), (-.55, -.3, .75), .42, 9, .125, .35)
spray((-.0, -.05, 1.30), (-.8, -.35, .1), .34, 7, .115, .5)
spray((1.40, .05, 1.42), (.75, -.3, .55), .46, 9, .12, .55)
spray((4.42, -.1, 1.56), (.45, -.3, .9), .40, 9, .125, .35)
spray((4.45, -.12, 1.22), (.85, -.4, .35), .40, 8, .12, .5)
spray((4.36, -.1, 1.5), (-.65, -.3, .6), .36, 8, .115, .5)
for x, y, d, l, k in [(.05, -.08, (-.6, -.3, .85), .42, .6), (.14, -.16, (-.25, -.45, 1), .42, .5), (.2, -.2, (.35, -.6, .6), .3, .4), (.72, -.05, (.05, -.4, 1), .42, .5), (.78, -.1, (.5, -.5, .8), .3, .5),
                      (1.36, -.05, (.15, -.35, 1), .44, .55), (1.3, -.1, (-.4, -.5, .8), .33, .5), (2.36, -.05, (-.25, -.4, 1), .42, .55), (2.42, -.08, (.4, -.45, .9), .42, .55), (3.38, -.05, (.05, -.4, 1), .38, .55), (3.46, -.1, (.6, -.5, .6), .28, .5),
                      (4.58, -.1, (.5, -.3, .95), .42, .6), (4.54, -.16, (.7, -.5, .45), .29, .45), (4.6, -.05, (.15, -.3, 1), .45, .5)]: frond((x, y, -.04), d, l, k, rng.uniform(.85, 1.15))
agaric(3.98, -.24, -.02, .2, .125, (.06, -.05)); agaric(4.14, -.28, -.03, .125, .085, (.12, -.1)); agaric(.98, -.26, -.03, .13, .085, (-.12, -.05)); agaric(1.13, -.24, -.03, .085, .05, (.1, -.05))

# A blue tit. Local frame: x forward, y to its left, z up, feet at the origin, about .4 from bill to tail.
def tit(at, size, yaw):
    place = lambda v: np.asarray(v, float) @ np.array([[math.cos(yaw), math.sin(yaw), 0], [-math.sin(yaw), math.cos(yaw), 0], [0, 0, 1]]) * size + at
    C, S = math.cos(.72), math.sin(.72); belly, head = np.array([-.012, 0, .145]), np.array([.078, 0, .262])
    def solid(p): # a plump body tipped up at the front, smoothly joined to a round head and the root of the tail
        q = p - belly; q = np.stack([q[..., 0] * C + q[..., 2] * S, q[..., 1], q[..., 2] * C - q[..., 0] * S], -1)
        ball = lambda q, r: (np.linalg.norm(q / r, axis=-1) - 1) * min(r)
        join = lambda a, b, k: (lambda h: b * (1 - h) + a * h - k * h * (1 - h))(np.clip(.5 + .5 * (b - a) / k, 0, 1))
        return join(join(ball(q, (.135, .088, .088)), ball(p - head, (.069, .062, .063)), .055), ball(q + [.13, 0, -.02], (.075, .034, .028)), .05)
    a, b = np.linspace(.004, math.pi - .004, 260), np.arange(320) / 320 * TAU
    d = np.stack([np.outer(np.cos(a), np.ones(320)), np.outer(np.sin(a), np.cos(b)), np.outer(np.sin(a), np.sin(b))], -1).reshape(-1, 3)
    start = np.array([.03, 0, .2]); lo, hi = np.zeros(len(d)), np.full(len(d), .02)
    for _ in range(40): hi = np.where(solid(start + d * hi[:, None]) < 0, hi + .008, hi)
    lo = hi - .01
    for _ in range(14): m = (lo + hi) / 2; inside = solid(start + d * m[:, None]) < 0; lo, hi = np.where(inside, m, lo), np.where(inside, hi, m)
    v = start + d * lo[:, None]; e = 1e-3; n = unit(np.stack([solid(v + np.eye(3)[k] * e) - solid(v - np.eye(3)[k] * e) for k in range(3)], -1))
    eye = head + np.array([.040, .046, .009])
    def coat(p, n):
        x, y, z = p[..., 0:1], np.abs(p[..., 1:2]), p[..., 2:3]; hx, hz = x - head[0], z - head[2]; ragged = .004 * np.sin(p[..., 0:1] * 900 + p[..., 1:2] * 700) * np.sin(p[..., 2:3] * 800)
        mix = lambda a, b, k: np.asarray(a) * (1 - k) + np.asarray(b) * k
        along = (x - belly[0]) * C + (z - belly[2]) * S; back = (z - belly[2]) * C - (x - belly[0]) * S + ragged
        c = mix((.86, .62, .04), (.2, .27, .07), smooth(.015, .05, back)) # yellow below, olive above
        c = mix(c, (.12, .13, .1), smooth(.012, .003, y + ragged) * smooth(-.02, -.05, back) * smooth(.1, .06, along) * .7)
        on = smooth(-.038, -.026, hx * .55 + hz * .8 + ragged) # everything past the collar is head
        face = mix((.9, .9, .86), (.035, .14, .5), smooth(.027, .031, hz - .10 * hx + ragged * .6)) # white cheek, blue cap
        face = mix(face, (.9, .9, .86), smooth(.04, .05, hx) * smooth(.014, .02, hz) * smooth(.045, .036, hz))
        face = mix(face, (.012, .014, .04), smooth(.0085, .0055, np.abs(hz - .009 - .04 * (hx - .04) + ragged * .5))) # line through the eye
        face = mix(face, (.012, .014, .04), smooth(-.031, -.038, hx * .9 + hz * .25 + ragged) * smooth(.03, .02, hz)) # nape
        face = mix(face, (.012, .014, .035), smooth(.022, .014, y + ragged) * smooth(-.018, -.026, hz) * smooth(.0, .02, hx)) # bib
        rim = smooth(.012, .006, np.abs(hx * .55 + hz * .8 + .036 + ragged))
        return mix(mix(c, face, on), (.012, .016, .05), rim * smooth(.034, .02, hz))
    mesh('tit', place(v), grid_faces(260, 320), [PLUME], tint=coat(v, n) * .8)
    # down: tiny barbs lying back along the body break up the smooth skin
    k = 90000; area = np.repeat(np.sin(a), 320) * lo ** 2; i = rng.choice(len(v), k, p=area / area.sum()); p, m = v[i] + rng.normal(0, .0012, (k, 3)), n[i]
    flow = np.where(p[:, :1] > .055, [-1., 0, -.15], [-.75, 0, -.75]); flow = flow - m * np.sum(flow * m, -1, keepdims=True); flow = unit(unit(flow) + m * .16 + rng.normal(0, .12, (k, 3)))
    side = unit(np.cross(flow, m)); long = np.where(p[:, :1] > .04, .008, .014) * rng.uniform(.7, 1.3, (k, 1)); keep = np.linalg.norm((p - eye) * [1, 0, 1], axis=-1) > .0105; w = side * long * .13
    q = np.stack([p - w, p + w, p + flow * long + w * .3, p + flow * long - w * .3], 1)[keep]; c = coat(p, m)[keep] * rng.uniform(.72, 1.22, (keep.sum(), 1))
    mesh('down', place(q.reshape(-1, 3)), np.arange(len(q) * 4).reshape(-1, 4), [PLUME], tint=np.repeat(c, 4, 0))
    vane = Heap()
    def quill(root, tip, width, lie, tone, edge, bow=.0): # one long feather with a pale leading edge
        root, tip = np.asarray(root, float), np.asarray(tip, float); t, s = np.linspace(0, 1, 16)[:, None], np.linspace(-1, 1, 9)[None]; ax = tip - root; x = unit(np.cross(unit(ax), lie))
        w = width * np.minimum(1, .5 + 2 * t) * np.sqrt(np.clip(1 - np.clip((t - .72) / .285, 0, 1) ** 2.2, 0, 1)); Z = .22 * (1 - s * s) * width + bow * np.sin(np.pi * t)
        pts = root + t[..., None] * ax + (s * w)[..., None] * x + np.broadcast_to(Z, w.shape if w.shape[1] > 1 else (16, 9))[..., None] * np.asarray(lie)
        c = np.asarray(tone) * (.75 + .35 * np.abs(s) + .12 * np.sin(t * 70 + np.abs(s) * 9))[..., None]; c = np.where((s > .62)[..., None], np.asarray(edge), c)
        vane.add(place(pts.reshape(-1, 3)), grid_faces(16, 9, False), c.reshape(-1, 3))
    for u in (1, -1):
        lie = unit(np.array([-.35, u, .42]))
        for j in range(8): # flight feathers, longest underneath
            f = j / 7; quill((.0 - .03 * f, u * (.096 + .001 * j), .172 + .014 * f), (-.205 + .1 * f, u * (.05 + .03 * f), .035 + .075 * f), .0135, lie, (.03, .075, .2), (.2, .36, .62))
        for j in range(6): f = j / 5; quill((.032 - .03 * f, u * (.096 + .002 * f), .172 + .026 * f), (-.05 - .012 * f, u * (.103 - .006 * f), .105 + .055 * f), .0125, lie, (.045, .15, .42), (.86, .88, .86) if j < 5 else (.1, .22, .45), .004)
        for j in range(6): f = j / 5; quill((.052 - .03 * f, u * (.083 + .002 * f), .186 + .025 * f), (-.005 - .012 * f, u * (.106 - .006 * f), .138 + .05 * f), .012, lie, (.05, .17, .46), (.09, .24, .55), .003)
    for j in range(7): f = j / 3 - 1; quill((-.09, f * .008, .088), (-.30 + .012 * abs(f), f * .026, -.03), .0125, unit(np.array([-.6, 0, .75])) , (.035, .1, .28), (.12, .26, .5))
    vane.done('vanes', PLUME)
    hard = Heap(); th = np.arange(20) / 20 * TAU; tt = np.linspace(0, 1, 12)
    bill = [np.stack([np.full(20, head[0] + .058 + .034 * q), .0105 * (1 - q) ** .8 * np.cos(th), head[2] - .002 - .003 * q * q + .0105 * (1 - q) ** .7 * np.sin(th)], -1) for q in tt]
    hard.add(place(np.array(bill).reshape(-1, 3)), grid_faces(12, 20)[:, ::-1], (.028, .03, .036))
    for u in (1, -1):
        k, j = np.linspace(.01, math.pi - .01, 20), np.arange(28) / 28 * TAU; ball = np.stack([np.outer(np.sin(k), np.cos(j)), np.outer(np.sin(k), np.sin(j)), np.outer(np.cos(k), np.ones(28))], -1).reshape(-1, 3)
        hard.add(place(ball * .0105 + eye * [1, u, 1]), grid_faces(20, 28)[:, ::-1], (.004, .003, .003))
        foot = np.array([.012, u * .03, .0]); tube(hard, place([[-.012, u * .034, .075], [-.02, u * .032, .045], [-.006, u * .031, .02], foot]), .0045, (.07, .1, .16), 8)
        for w in (-.5, 0, .5): tube(hard, place([foot, foot + [.018 * math.cos(w), .018 * math.sin(w), .003], foot + [.034 * math.cos(w), .034 * math.sin(w), -.008]]), [.004, .0035, .0015], (.07, .1, .16), 8)
    hard.done('bill', tinted('gloss', .12))
tit(np.array([2.87, -.05, 1.022]), 1.0, math.pi + .3)

shoot(out, width, samples, -.66, 5.2, -.17, 2.03)
