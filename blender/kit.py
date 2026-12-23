# What the title and the panel plants share: materials, birch, moss, ferns, flowers, light. Built in Blender, plain meshes throughout.
# Lengths are free: the title uses one unit for the height of an o, the panels use one unit for 100 CSS pixels.
import bpy, math
import numpy as np
from pathlib import Path
from mathutils import Vector, Matrix, noise as mn

rng = np.random.default_rng(11)
TAU = math.tau
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
wob = lambda x, y=0., z=0.: mn.noise(Vector((x, y, z)))

# ---------------------------------------------------------------- meshes
def mesh(name, verts, faces, mats, face_mat=None, **attrs):
    verts, faces = np.asarray(verts, np.float32), np.asarray(faces, np.int32)
    m = bpy.data.meshes.new(name)
    m.vertices.add(len(verts)); m.vertices.foreach_set('co', verts.ravel())
    k = faces.shape[1]
    m.loops.add(faces.size); m.loops.foreach_set('vertex_index', faces.ravel())
    m.polygons.add(len(faces)); m.polygons.foreach_set('loop_start', np.arange(len(faces)) * k)
    m.update(calc_edges=True)
    m.polygons.foreach_set('use_smooth', np.ones(len(faces), bool))
    for mat in mats: m.materials.append(mat)
    if face_mat is not None: m.polygons.foreach_set('material_index', np.asarray(face_mat, np.int32))
    for key, v in attrs.items():
        a = m.attributes.new(key, 'FLOAT_VECTOR', 'POINT'); a.data.foreach_set('vector', np.asarray(v, np.float32).ravel())
    m.validate(); m.update()
    o = bpy.data.objects.new(name, m); scene.collection.objects.link(o)
    return o

def grid_faces(rows, cols, wrap=True):
    r, c = np.meshgrid(np.arange(rows - 1), np.arange(cols if wrap else cols - 1), indexing='ij')
    d = (c + 1) % cols
    return np.stack([r * cols + c, r * cols + d, (r + 1) * cols + d, (r + 1) * cols + c], -1).reshape(-1, 4)

# ---------------------------------------------------------------- materials
class Mat:
    def __init__(s, name):
        s.m = bpy.data.materials.new(name); s.m.use_nodes = True
        s.t = s.m.node_tree; s.b = next(n for n in s.t.nodes if n.type == 'BSDF_PRINCIPLED')
    def n(s, kind, inputs={}, **props):
        n = s.t.nodes.new('ShaderNode' + kind)
        for k, v in props.items(): setattr(n, k, v)
        for k, v in inputs.items():
            if hasattr(v, 'is_output'): s.t.links.new(v, n.inputs[k])
            else: n.inputs[k].default_value = v
        return n
    def attr(s, name): return s.n('Attribute', attribute_name=name).outputs['Vector']
    def xyz(s, v): return s.n('SeparateXYZ', {0: v}).outputs
    def math(s, op, a, b=0., c=0.): return s.n('Math', {0: a, 1: b, 2: c}, operation=op).outputs[0]
    def noise(s, v, scale, detail=4., rough=.55): return s.n('TexNoise', {'Vector': v, 'Scale': scale, 'Detail': detail, 'Roughness': rough}).outputs[0]
    def stretch(s, v, k): return s.n('VectorMath', {0: v, 1: k}, operation='MULTIPLY').outputs[0]
    def step(s, x, a, b): return s.n('MapRange', {0: x, 1: a, 2: b}, interpolation_type='SMOOTHSTEP').outputs[0]
    def mix(s, f, a, b):
        n = s.n('Mix', data_type='RGBA'); n.clamp_factor = True
        for i, v in ((0, f), (6, a), (7, b)):
            if hasattr(v, 'is_output'): s.t.links.new(v, n.inputs[i])
            else: n.inputs[i].default_value = v if i == 0 else (*v, 1)
        return n.outputs[2]
    def bump(s, h, strength, dist, under=None):
        return s.n('Bump', {'Height': h, 'Strength': strength, 'Distance': dist, **({'Normal': under} if under else {})}).outputs[0]
    def finish(s, color, rough=.7, normal=None, **more):
        for k, v in {'Base Color': color, 'Roughness': rough, 'Normal': normal, **more}.items():
            if v is None: continue
            if hasattr(v, 'is_output'): s.t.links.new(v, s.b.inputs[k])
            else: s.b.inputs[k].default_value = (*v, 1) if isinstance(v, tuple) and len(v) == 3 and k == 'Base Color' else v
        return s.m

def birch_bark(): # wrap = (cos, sin, distance along the stem in stem radii)
    m = Mat('birch'); w = m.attr('wrap')
    soft = m.noise(m.stretch(w, (1, 1, .5)), 1.3)
    paper = m.mix(m.step(soft, .35, .7), (.78, .73, .64), (.93, .9, .84))
    paper = m.mix(m.math('MULTIPLY', m.step(m.noise(m.stretch(w, (.6, .6, 3)), 1.7, 6), .52, .75), .6), paper, (.62, .43, .29)) # pinkish under-layer where it peels
    bands = m.noise(m.stretch(w, (.5, .5, 7)), 2.2, 5, .6)
    paper = m.mix(m.math('MULTIPLY', m.step(bands, .5, .7), .35), paper, (.42, .38, .34))
    dash = m.step(m.noise(m.stretch(w, (1.5, 1.5, 15)), 1.6, 2, .4), .655, .69)
    scar = m.step(m.noise(m.stretch(w, (.9, .9, 1.25)), 1.05, 7, .62), .615, .66)
    dark = m.math('MAXIMUM', dash, scar)
    c = m.mix(dark, paper, m.mix(m.noise(w, 9), (.012, .01, .009), (.09, .07, .055)))
    h = m.math('SUBTRACT', m.math('MULTIPLY', bands, .5), m.math('MULTIPLY', dark, .5))
    fine = m.noise(m.stretch(w, (2, 2, 22)), 3, 4)
    return m.finish(c, .62, m.bump(fine, .25, .006, m.bump(h, .8, .02)))

def sawn(): # cut = (distance from pith in log radii, cos, sin); the rings follow the shape of the log
    m = Mat('sawn'); q = m.xyz(m.attr('cut')); r, cx, cy = q[0], q[1], q[2]
    ang = m.n('CombineXYZ', {0: cx, 1: cy, 2: 0.}).outputs[0]
    way = m.n('CombineXYZ', {0: m.math('MULTIPLY', cx, r), 1: m.math('MULTIPLY', cy, r), 2: 0.}).outputs[0]
    R = m.math('ADD', r, m.math('MULTIPLY', m.math('SUBTRACT', m.noise(way, 2.6, 3), .5), .07))
    years = m.math('ADD', m.math('MULTIPLY', R, 21.), m.math('MULTIPLY', m.noise(m.n('CombineXYZ', {0: m.math('MULTIPLY', R, 9.)}).outputs[0], 1., 2), 3.2))
    f = m.math('FRACT', years)
    late = m.math('MULTIPLY', m.step(f, .35, .93), m.math('SUBTRACT', 1., m.step(f, .95, 1.)))
    base = m.mix(m.step(r, .48, .93), (.4, .19, .07), (.85, .62, .35))
    base = m.mix(m.math('MULTIPLY', m.step(m.noise(way, 3.1, 5), .45, .7), .45), base, (.45, .24, .1))
    c = m.mix(m.math('MULTIPLY', late, .78), base, (.23, .1, .035))
    rays = m.noise(m.stretch(ang, (26, 26, 1)), 1., 3)
    c = m.mix(m.math('MULTIPLY', m.step(rays, .55, .75), .1), c, (.93, .78, .55))
    # drying checks: hairline splits that run out along the rays
    lie = m.xyz(m.attr('face')); lx, ly = lie[0], lie[1]; crack = 0.; stray = m.math('MULTIPLY', m.math('SUBTRACT', m.noise(way, 7, 3), .5), .05)
    for at, start, wide in ((.6, .5, .011), (1.75, .74, .007), (2.5, .62, .009), (3.6, .8, .006), (4.3, .56, .012), (5.4, .7, .008)):
        c0, s0 = math.cos(at), math.sin(at)
        along = m.math('ADD', m.math('MULTIPLY', lx, c0), m.math('MULTIPLY', ly, s0))
        off = m.math('ABSOLUTE', m.math('ADD', m.math('SUBTRACT', m.math('MULTIPLY', ly, c0), m.math('MULTIPLY', lx, s0)), stray))
        half = m.math('MULTIPLY', m.step(along, start, 1.05), wide)
        crack = m.math('MAXIMUM', crack, m.math('MULTIPLY', m.math('SUBTRACT', 1., m.step(m.math('SUBTRACT', off, half), -.001, .003)), m.step(along, start, start + .03)))
    c = m.mix(crack, c, (.035, .015, .007))
    c = m.mix(m.step(r, .945, .965), c, (.1, .045, .02)) # bast under the bark
    c = m.mix(m.step(r, .975, .985), c, (.72, .66, .57))
    pos = m.n('NewGeometry').outputs['Position']
    saw = m.noise(m.stretch(pos, (3, 3, 95)), 1., 2)
    h = m.math('SUBTRACT', m.math('ADD', m.math('MULTIPLY', late, .35), m.math('MULTIPLY', saw, .5)), m.math('MULTIPLY', crack, 3.))
    return m.finish(c, .58, m.bump(h, .5, .006))

def hollow():
    m = Mat('hollow'); w = m.attr('wrap')
    g = m.noise(m.stretch(w, (6, 6, 1)), 1.4, 6)
    return m.finish(m.mix(g, (.09, .04, .016), (.42, .23, .1)), .85, m.bump(g, .9, .03))

def tinted(name, rough=.55, through=.0, **more): # colour carried by the mesh
    m = Mat(name); c = m.attr('tint')
    m.finish(c, rough, **more)
    if through:
        glow = m.n('BsdfTranslucent', {'Color': m.stretch(c, (1.5, 1.6, .7))}).outputs[0]
        end = next(n for n in m.t.nodes if n.type == 'OUTPUT_MATERIAL')
        m.t.links.new(m.n('MixShader', {0: through, 1: m.b.outputs[0], 2: glow}).outputs[0], end.inputs[0])
    return m.m

BARK, SAWN, HOLLOW = birch_bark(), sawn(), hollow()
LEAF, MOSS, FLESH, TWIG, PLUME = tinted('leaf', .42, .42), tinted('moss', .8, .3), tinted('flesh', .32, **{'Coat Weight': .25}), tinted('twig', .7), tinted('plume', .7)
SNOW = Mat('snow').finish((.86, .91, .96), .6, None, **{'Subsurface Weight': .25, 'Subsurface Scale': .03})

# ---------------------------------------------------------------- birch
solids = [] # surfaces that moss may settle on: verts, normals
def settle(o):
    m = o.data; k = len(m.vertices); v, n = np.empty(k * 3, np.float32), np.empty(k * 3, np.float32)
    m.vertices.foreach_get('co', v); m.vertex_normals.foreach_get('vector', n)
    solids.append((v.reshape(-1, 3), n.reshape(-1, 3)))

def pole(a, b, r0, r1, seed, bow=.02, cut=(0, 0), knots=(), dry=9.):
    """A stem from a to b. cut leans each sawn end towards the viewer, so its rings show."""
    a, b = np.array(a, float), np.array(b, float); L = np.linalg.norm(b - a); ax = (b - a) / L
    front = unit(np.array([0, -1., 0]) - ax * -ax[1]); side = np.cross(ax, front)
    rows, cols = 420, 128
    t, th = np.linspace(0, 1, rows), np.arange(cols) / cols * TAU
    V, W = np.zeros((rows, cols, 3)), np.zeros((rows, cols, 3))
    for i, s in enumerate(t):
        c = a + ax * L * s + side * bow * math.sin(s * math.pi) + side * .012 * wob(s * 4, seed)
        r = r0 + (r1 - r0) * s + .006 * wob(s * 5, seed + 5)
        for j, q in enumerate(th):
            x, y = math.cos(q), math.sin(q); rr = r * (1 + .05 * wob(x * 1.1 + seed, y * 1.1, s * L * 3) + .018 * wob(x * 3 + seed, y * 3, s * L * 14))
            for ks, kq, size in knots:
                d = ((s - ks) * L / size) ** 2 + ((q - kq + math.pi) % TAU - math.pi) ** 2 * (r / size) ** 2
                rr += size * .45 * math.exp(-d * 2.2) - size * .4 * math.exp(-d * 14)
            off = front * x + side * y
            lean = (cut[1] * smooth(.55, 1, s) - cut[0] * smooth(.45, 0, s)) * -x * rr
            V[i, j] = c + off * rr + ax * lean
            W[i, j] = x + seed, y, s * L / r0
    F, mats = [grid_faces(rows, cols)], [np.zeros((rows - 1) * cols, int)]
    verts, wrap, cutv = [V.reshape(-1, 3)], [W.reshape(-1, 3)], [np.zeros((rows * cols, 3))]
    n = rows * cols
    for end, flip in ((0, 1), (-1, 0)):
        rim, mid, k = V[end], V[end].mean(0), 14
        rad = np.linspace(1, .001, k)
        cap = mid + (rim - mid)[None] * rad[:, None, None]
        verts.append(cap.reshape(-1, 3)); wrap.append(np.zeros((k * cols, 3)))
        cutv.append(np.stack([np.repeat(rad, cols), np.tile(np.cos(th), k) + seed * .3, np.tile(np.sin(th), k)], -1))
        f = grid_faces(k, cols) + n; F.append(f[:, ::-1] if flip else f); mats.append(np.ones(len(f), int)); n += k * cols
    o = mesh('pole', np.concatenate(verts), np.concatenate(F), [BARK, SAWN], np.concatenate(mats), wrap=np.concatenate(wrap), cut=np.concatenate(cutv))
    settle(o); v, m = solids[-1]; m = m.copy(); m[v[:, 2] > dry] *= .45; solids[-1] = v, m # the high ends dry out: little moss
    return o

def ring(cx, cz, seed, yaw, tilt=0., R=.5, hole=.52, depth=.15, y=0.):
    """A hollow log sawn across: bark outside, growth rings on the face."""
    cols, th = 512, np.arange(512) / 512 * TAU
    ro = np.array([R * (1 + .035 * wob(math.cos(q) * 1.1 + seed, math.sin(q) * 1.1) + .012 * wob(math.cos(q) * 4 + seed, math.sin(q) * 4)) for q in th])
    ri = np.array([R * hole * (1 + .1 * wob(math.cos(q) * 1.2 - seed, math.sin(q) * 1.2) + .035 * wob(math.cos(q) * 5 - seed, math.sin(q) * 5)) for q in th])
    P = [] # profile: (blend 0 hole..1 bark, y, material)
    P += [(1, y_, 0) for y_ in np.linspace(depth, -depth + .012, 40)] + [(.992, -depth + .003, 1)]
    P += [(k, -depth, 1) for k in np.linspace(.975, .03, 60)] + [(.008, -depth + .006, 1)]
    P += [(0, y_, 2) for y_ in np.linspace(-depth + .02, depth, 24)] + [(1, depth, 1)]
    V, W, C, D = [], [], [], []
    for k, yy, m in P:
        r = ri + (ro - ri) * k
        if m == 0: r = r * (1 + np.array([.012 * wob(math.cos(q) * 6 + seed, math.sin(q) * 6, yy * 9) for q in th]))
        V.append(np.stack([np.cos(th) * r * .985, np.full(cols, yy), np.sin(th) * r], -1))
        W.append(np.stack([np.cos(th) * 3.2 + seed, np.sin(th) * 3.2, np.full(cols, yy * 9)], -1))
        C.append(np.stack([r / ro, np.cos(th) + seed * .7, np.sin(th)], -1)); D.append(np.stack([np.cos(th + seed) * r / ro, np.sin(th + seed) * r / ro, r * 0], -1))
    V = np.concatenate(V)
    mats = np.repeat([m for *_, m in P][:-1], cols)
    M = np.array(Matrix.Rotation(yaw, 3, 'Z') @ Matrix.Rotation(tilt, 3, 'X'))
    o = mesh('ring', V @ M.T + [cx, y, cz], grid_faces(len(P), cols), [BARK, SAWN, HOLLOW], mats, wrap=np.concatenate(W), cut=np.concatenate(C), face=np.concatenate(D))
    settle(o); return o

# ---------------------------------------------------------------- growth
TONE = {'leaf': ((.16, .33, .035), (.34, .46, .05)), 'fern': ((.05, .17, .022), (.2, .4, .05)), 'moss': ((.075, .15, .012), (.27, .36, .035)), 'bare': False, 'frost': 0.} # a season changes these
class Heap: # many small pieces gathered into one mesh
    def __init__(s): s.v, s.f, s.c, s.n = [], [], [], 0
    def add(s, v, f, c):
        v = np.asarray(v).reshape(-1, 3); s.v.append(v); s.f.append(np.asarray(f) + s.n); s.c.append(np.broadcast_to(c, v.shape)); s.n += len(v)
    def done(s, name, mat): return mesh(name, np.concatenate(s.v), np.concatenate(s.f), [mat], tint=np.concatenate(s.c)) if s.v else None

leaves, twigs, flesh = Heap(), Heap(), Heap()

def basis(d, hint):
    d = unit(np.asarray(d, float)); x = np.cross(d, hint); x = unit(x) if np.linalg.norm(x) > 1e-3 else np.array([1., 0, 0])
    return x, d, np.cross(x, d)

LF = grid_faces(11, 7, False)
def leaf(p, d, up, size, color, curl=.25, fold=.25, slim=1., heap=None, spiny=0., blunt=False):
    x, y, z = basis(d, up); t, s = np.linspace(0, 1, 11)[:, None], np.linspace(-1, 1, 7)[None]
    w = .39 * slim * np.sin(np.pi * np.clip(t, 0, 1) ** .62) ** .85 * (1 - .28 * t) + .004
    if blunt: w = .39 * slim * (.35 + .65 * smooth(0, .6, t)) * np.sqrt(np.clip(1 - np.clip((t - .7) / .302, 0, 1) ** 2, 0, 1)) + .002
    w = w * (1 + .06 * np.sin(t * 60) * np.abs(s))
    if spiny: w = w * (1 - spiny * .5 + spiny * np.abs(np.sin(t * 13.5)) ** 3)
    X, Y = s * w, t * np.ones_like(s)
    Z = fold * np.abs(X) - curl * t * t + .015 * np.sin(t * 26) * np.abs(s)
    pts = np.asarray(p) + size * (X[..., None] * x + Y[..., None] * y + Z[..., None] * z)
    vein = 1 + .45 * np.exp(-(s / .12) ** 2) + .16 * np.sin(t * 40 - np.abs(s) * 5)
    (heap or leaves).add(pts, LF, (np.asarray(color) * vein[..., None]).reshape(-1, 3))

def tube(heap, path, rad, color, sides=8):
    path = np.asarray(path); T = unit(np.gradient(path, axis=0)); th = np.arange(sides) / sides * TAU; rows = []
    for p, d, q in zip(path, T, np.broadcast_to(rad, len(path))):
        x, _, z = basis(d, [.1, -1, .05]); rows.append(p + q * (np.cos(th)[:, None] * x + np.sin(th)[:, None] * z))
    heap.add(np.array(rows), grid_faces(len(path), sides), color)

def spray(p, d, length, n, size, gravity=.5, depth=0):
    """A birch twig in new leaf."""
    d = unit(np.asarray(d, float)); t = np.linspace(0, 1, 24)[:, None]; bend = rng.normal(0, .12, 3) * length
    path = np.asarray(p) + d * length * t + bend * t * t + np.array([0, 0, -gravity * length]) * t ** 2.2
    tube(twigs, path, np.linspace(.011, .0035, 24) * (.7 if depth else 1), (.11, .05, .03))
    for i in range(n):
        f = (i + .6) / n; k = int(f * 22) + 1; tan = unit(path[k] - path[k - 1])
        side = unit(np.cross(tan, [0, -1, .25])) * (1 if i % 2 else -1)
        out = tan * .55 + side * .9 + rng.normal(0, .22, 3) + [0, -.25, -.1]
        if TONE['bare']:
            if depth < 1 and i % 2: spray(path[k], tan + side * .8, length * .45, 4, size, gravity, 1)
            continue
        stalk = path[k] + unit(out) * size * .22
        tube(twigs, np.linspace(path[k], stalk, 4), .003, (.2, .22, .05), 5)
        g = rng.random()
        leaf(stalk, out + [0, 0, -.25], [rng.normal(0, .35), -1, .7], size * rng.uniform(.75, 1.15) * (1 - .3 * f), np.array(TONE['leaf'][0]) * (1 - g) + np.array(TONE['leaf'][1]) * g, rng.uniform(.1, .4), rng.uniform(.1, .35))
        if depth < 1 and i % 3 == 1: spray(path[k], tan + side * .8 + [0, -.15, 0], length * .42, max(3, n // 2), size * .85, gravity, depth + 1)
    if not TONE['bare']: leaf(path[-1], path[-1] - path[-3], [0, -1, .6], size * .8, TONE['leaf'][1], .2)

def frond(p, d, length, droop=.5, tone=1.):
    length *= 1.5; d = unit(np.asarray(d, float)); K = 40; t = np.linspace(0, 1, K)[:, None]; gap = length / K
    path = np.asarray(p) + d * length * t + np.array([d[0] * .3, -.08, -droop * .85]) * length * t ** 2.8
    tube(twigs, path, np.linspace(.0075, .002, K), (.12, .16, .04), 6)
    face = np.array([rng.normal(0, .15), -1, .55])
    for i in range(5, K):
        f = i / K; tan = unit(path[i] - path[i - 1]); long = length * .19 * math.sin(math.pi * min(1, f * .84 + .16)) ** .9 + .008
        for s in (1, -1):
            side = unit(np.cross(tan, face)) * s; dirn = unit(side + tan * .55 + rng.normal(0, .05, 3))
            col = (np.array(TONE['fern'][0]) * (1 - f) + np.array(TONE['fern'][1]) * f) * tone * rng.uniform(.8, 1.2)
            n = 9
            for j in range(n + 1): # pinnules, then the tip
                g = j / n; q = path[i] + dirn * long * g + np.array([0, -.05, -.16]) * long * g * g
                for u in (1, -1):
                    v = unit(tan * u + dirn * .8) if j < n else dirn
                    x, y, z = basis(v, face); l = gap * .8 * (1 - .8 * g) + .002; w = long / n * .6
                    e = z * l * .12
                    leaves.add([q - x * w * .6, q + x * w * .6, q + v * l * .6 + x * w + e, q + v * l * .6 - x * w + e, q + v * l + x * w * .15, q + v * l - x * w * .15], [[0, 1, 2, 3], [3, 2, 4, 5]], col * (1 + .25 * (u > 0)) * (1 - TONE['frost'] * g) + np.array([.8, .87, .93]) * TONE['frost'] * g)

def lathe(prof, c, color_at, lean=(0, 0), sides=64):
    th = np.arange(sides) / sides * TAU; prof = np.asarray(prof); z = prof[:, 1]
    v = np.stack([np.outer(prof[:, 0], np.cos(th)) + (z * lean[0])[:, None], np.outer(prof[:, 0], np.sin(th)) + (z * lean[1])[:, None], np.repeat(z[:, None], sides, 1)], -1)
    flesh.add(v + c, grid_faces(len(prof), sides), color_at(v.reshape(-1, 3)))

def agaric(x, y, z, h, w, lean=(0, 0), cap=(.62, .035, .012), flecks=34):
    """Fly agaric, which lives on birch roots."""
    s = np.linspace(0, 1, 22)
    lathe([(h * (.11 + .09 * math.exp(-((q - .06) / .1) ** 2)) * (1 - .2 * q), q * h) for q in s], (x, y, z), lambda v: np.array([.8, .76, .66]) * (.75 + .25 * (v[:, 2:] / h)), lean)
    ruff = [(h * .095, h * .74), (h * .17, h * .68), (h * .21, h * .615), (h * .2, h * .61), (h * .1, h * .7)]
    lathe(ruff, (x, y, z), lambda v: np.full_like(v, .8) * [1, .96, .85], lean)
    a = np.linspace(0, math.pi / 2, 26); dome = [(w * math.sin(q), h * .93 + w * .62 * math.cos(q)) for q in a] + [(w * .985, h * .93 - w * .05), (w * .9, h * .93 - w * .03), (w * .5, h * .95), (w * .1, h * .93)]
    top = h * .93
    lathe(dome, (x, y, z), lambda v: np.where((v[:, 2:] > top - w * .02), np.array(cap) + np.array([.2, .12, .01]) * np.clip(1 - (v[:, 2:] - top) / (w * .35), 0, 1) ** 2, [.8, .75, .62]), lean)
    for i in range(flecks): # flecks of the veil, set out by the golden angle
        q, az = math.acos(1 - .93 * (i + .5) / flecks), i * 2.39996 + rng.normal(0, .15); size = w * rng.uniform(.045, .1) * (1 - .3 * q / 1.57)
        n = np.array([math.sin(q) * math.cos(az), math.sin(q) * math.sin(az), math.cos(q)]); c = n * [w, w, w * .62] + [0, 0, top]
        c = c + [c[2] * lean[0], c[2] * lean[1], 0] + [x, y, z]; ex, _, ez = basis(n, [.3, .1, 1.]); th = np.arange(9) / 9 * TAU
        rows = [c + n * size * (.45 * math.cos(k) - .1) + (np.cos(th)[:, None] * ex + np.sin(th)[:, None] * ez) * size * math.sin(k) * (1 + .15 * np.sin(th * 3 + i))[:, None] for k in np.linspace(1.75, .02, 6)]
        flesh.add(np.array(rows), grid_faces(6, 9), (.86, .82, .7))

# cushions of soil and moss
def cushion(x, y, z, rx, ry, rz):
    a, b = np.linspace(.02, math.pi - .02, 40), np.arange(72) / 72 * TAU
    n = np.stack([np.outer(np.sin(a), np.cos(b)), np.outer(np.sin(a), np.sin(b)), np.outer(np.cos(a), np.ones(72))], -1).reshape(-1, 3)
    k = np.array([1 + .3 * wob(*(q * 1.6 + [x * 3, y, z])) + .12 * wob(*(q * 5 + x)) for q in n])[:, None]
    o = mesh('cushion', n * k * [rx, ry, rz] + [x, y, z], grid_faces(40, 72)[:, ::-1], [MOSS], tint=np.broadcast_to([.035, .06, .012], n.shape)); settle(o); solids[-1] = (*solids[-1], True)

# moss: short curved shoots, thick where a surface faces the sky and where the patches of noise allow
def grow_moss(count, damp=.9): # damp: how readily it climbs from the ground
    P, N, S = [], [], []
    for v, n, *soft in solids:
        lie = np.clip(n[:, 2], 0, 1); patch = np.array([wob(*(q * 3.1)) + .45 * wob(*(q * 9)) for q in v])
        w = smooth(-.75, -.1, n[:, 2]) if soft else smooth(.5, .95, lie + .55 * patch - .12) + damp * smooth(.13, -.02, v[:, 2] + .12 * patch) * smooth(-.7, .1, n[:, 2] - .5 * n[:, 1])
        P.append(v); N.append(n); S.append(w * (.55 if soft else 1))
    sizes = [len(p) for p in P]; P, N, S = map(np.concatenate, (P, N, S))
    near = np.concatenate([np.full(k, .011) for k in sizes]) # jitter hides the vertex grid
    i = rng.choice(len(P), count, p=S / S.sum()); full = np.clip(S[i], 0, 1)
    d = unit(N[i] + rng.normal(0, .42, (count, 3)) + [0, 0, .35]); p = P[i] + rng.normal(0, 1, (count, 3)) * near[i][:, None] * [1, .7, 1] * (1 - .6 * np.abs(N[i])) - N[i] * .003
    h = (.011 + .022 * rng.random(count) ** 3) * (.5 + .7 * full); x = unit(np.cross(d, rng.normal(0, 1, (count, 3)))) * (h * .15)[:, None]; bend = rng.normal(0, .3, (count, 3)) * h[:, None]
    v = np.stack([p - x, p + x, p + d * h[:, None] * .6 + x * .8 + bend * .3, p + d * h[:, None] * .6 - x * .8 + bend * .3, p + d * h[:, None] + bend + x * .1, p + d * h[:, None] + bend - x * .1], 1)
    f = (np.arange(count)[:, None, None] * 6 + np.array([[0, 1, 2, 3], [3, 2, 4, 5]])).reshape(-1, 4)
    g = (rng.random(count) * .6 + .4 * np.clip(.5 + np.sin(p[:, 0] * 5) * .5, 0, 1))[:, None]; col = np.array(TONE['moss'][0]) * (1 - g) + np.array(TONE['moss'][1]) * g
    c = np.stack([col * .3, col * .3, col * .85, col * .85, col * 1.35, col * 1.35], 1)
    mesh('moss', v.reshape(-1, 3), f, [MOSS], tint=c.reshape(-1, 3))

# ---------------------------------------------------------------- flowers
def ball(heap, c, r, color, squash=1.):
    k, j = np.linspace(.01, math.pi - .01, 12), np.arange(18) / 18 * TAU
    v = np.stack([np.outer(np.sin(k), np.cos(j)), np.outer(np.sin(k), np.sin(j)), np.outer(np.cos(k), np.ones(18)) * squash], -1)
    heap.add(v * r + np.asarray(c), grid_faces(12, 18)[:, ::-1], color)

def arc(p, d, length, sag, n=24): # a stalk that leaves p along d and bows by sag
    t = np.linspace(0, 1, n)[:, None]; return np.asarray(p) + unit(np.asarray(d, float)) * length * t + np.asarray(sag) * length * t ** 2.4

def bell(c, d, long, wide, outer, inner, lobes=5, flare=.35, spots=False):
    x, y, z = basis(d, [.2, .1, 1]); t, th = np.linspace(0, 1, 16)[:, None], (np.arange(30) / 30 * TAU)[None]
    for shell, col in ((1., outer), (.93, inner)):
        r = wide * shell * (.3 + .7 * smooth(0, .55, t)) * (1 + flare * smooth(.78, 1, t) * (1 + .35 * np.cos(lobes * th))); l = long * t * (1 + .07 * np.cos(lobes * th) * t ** 6)
        v = np.asarray(c) + l[..., None] * y + (r * np.cos(th))[..., None] * x + (r * np.sin(th))[..., None] * z
        shade = np.broadcast_to(.72 + .4 * t, r.shape)[..., None]; col = np.asarray(col) * shade
        if spots and shell < 1: col = np.where((np.sin(th * 9 + t * 5) * np.sin(t * 34 + th * 2) > .55)[..., None] & (t > .35)[..., None], [.2, .01, .07], col)
        leaves.add(v, grid_faces(16, 30), col.reshape(-1, 3))

def bloom(c, n, petals, size, slim, color, eye, dot, curl=-.12):
    c, n = np.asarray(c, float), unit(np.asarray(n, float)); x, _, z = basis(n, [.1, .2, 1]); turn = rng.random() * TAU
    for i in range(petals):
        a = turn + i / petals * TAU; leaf(c + n * .002 * (i % 2), math.cos(a) * x + math.sin(a) * z, n, size * rng.uniform(.92, 1.08), np.asarray(color) * rng.uniform(.88, 1.06), curl, .12, slim, blunt=True)
    ball(flesh, c + n * dot * .3, dot, eye, .8)

GRASS = (.12, .27, .04)
def straps(p, n, length, width=.13, color=GRASS, spread=.5):
    for i in range(n):
        a = (i + .5) / n * 2 - 1; leaf(np.asarray(p) + [a * .03, .01, 0], (a * spread + rng.normal(0, .06), -.12, 1), (.15 * a, -1, .1), length * rng.uniform(.75, 1.1), np.array(color) * rng.uniform(.8, 1.2), rng.uniform(.05, .3), .3, width)

def rosette(p, n, size, slim=.8, color=GRASS, lift=.45):
    for i in range(n):
        a = i * 2.4 + .3; leaf(p, (math.cos(a), math.sin(a) * .8 - .15, lift * rng.uniform(.7, 1.3)), (0, -.35, 1), size * rng.uniform(.75, 1.1), np.array(color) * rng.uniform(.75, 1.25), .4, .2, slim)

def foxglove(x, y, z, h, lean=0., pink=(.5, .045, .36)):
    path = arc((x, y, z), (lean, -.03, 1), h, (lean * .4, 0, 0), 40); tube(twigs, path, np.linspace(.022, .006, 40) * min(1, h / 1.6), (.16, .27, .07), 10); rosette((x, y, z + .02), 9, .4 * min(1, h / 1.5), .75, (.1, .23, .05), .7)
    n = int(17 * h ** .6)
    for i in range(n):
        f = i / n; k = int((.3 + .62 * f) * 39); a = (-1) ** i * (.25 + .75 * rng.random()); g = (1 - f) ** .75; size = .19 * min(1, h / 1.7) * (.25 + .8 * g)
        d = (math.sin(a) * .9, -math.cos(a), -.55 - .35 * g); tone = rng.uniform(.8, 1.2)
        ball(twigs, path[k] + unit(np.array(d)) * .012, size * .16, (.17, .3, .07)); bell(path[k] + unit(np.array(d)) * .015, d, size, size * .3, np.array(pink) * tone * (1 if g > .3 else .8), (.8, .5, .74), 5, .35, True)
    for i in range(7): k = 36 + i % 4; ball(twigs, path[k] + [(-1) ** i * .012, -.012, 0], .012, (.3, .38, .1), 1.5)

def bluebell(x, y, z, h, way=1, color=(.13, .13, .72)):
    straps((x, y, z), 5, h * .8); path = arc((x, y, z), (way * .12, -.05, 1), h, (way * .42, -.05, -.16), 30); tube(twigs, path, np.linspace(.011, .004, 30), (.16, .13, .22), 8)
    for i in range(8):
        k = 15 + int(i * 1.95); p = path[k]; s = way * (.5 if i % 2 else -.1) ; tone = rng.uniform(.8, 1.25)
        stalk = np.array([p, p + [s * .035, -.02, .0], p + [s * .055, -.03, -.022]]); tube(twigs, stalk, .003, (.16, .12, .3), 5); bell(stalk[-1], (s * .3, -.28, -1), .105 * (1 - .03 * i), .026, np.array(color) * tone, (.3, .3, .85), 6, 1.1)

def snowdrop(x, y, z, h, way=1):
    straps((x, y, z), 3, h * .8, .1, (.13, .25, .1)); path = np.array([(x + way * h * .32 * q ** 3, y - .03 * q, z + h * (q * 1.3 - .42 * q ** 4)) for q in np.linspace(0, 1, 24)]); tube(twigs, path, .0055, (.15, .3, .07), 7)
    tip = path[-1] + [way * .012, -.004, -.02]; tube(twigs, np.array([path[-1], path[-1] + [way * .009, 0, -.008], tip]), .003, (.15, .3, .07), 5); ball(twigs, tip, .017, (.15, .33, .06), 1.3)
    for i in range(3):
        a = i / 3 * TAU + .5; leaf(tip - [0, 0, .012], (math.cos(a) * .42, math.sin(a) * .42 - .05, -1), (math.cos(a), math.sin(a), .4), .135, (.93, .95, .92), .12, .3, 1.05)
        leaf(tip - [0, 0, .012], (math.cos(a + 1) * .15, math.sin(a + 1) * .15, -1), (math.cos(a + 1), math.sin(a + 1), .2), .075, (.6, .8, .5), 0, .3, 1.2)

def primrose(x, y, z, size=1.):
    rosette((x, y, z), 11, .24 * size, .85, (.13, .3, .045), .5)
    for i in range(7):
        a = i * 2.4; top = np.array([x + math.cos(a) * .1 * size, y - .08 + math.sin(a) * .05, z + (.15 + .07 * rng.random()) * size]); tube(twigs, np.linspace((x, y, z), top, 6), .005, (.3, .36, .12), 6)
        bloom(top, (math.cos(a) * .5, -1, .55), 5, .066 * size, 1.75, (.95, .84, .32), (.85, .42, .02), .011 * size)

def daisy(x, y, z, h, lean=0.):
    path = arc((x, y, z), (lean, -.05, 1), h, (lean * .5, 0, 0)); tube(twigs, path, .006, (.15, .27, .06), 7)
    for i in range(4): leaf(path[3 + i * 4], ((-1) ** i, -.3, .6), (0, -1, .5), .1, GRASS, .3, .2, .4)
    bloom(path[-1], (lean + rng.normal(0, .2), -1, .45), 17, .098, .42, (.94, .93, .88), (.85, .5, .02), .031, .1)

def ivy(path, size, color=(.035, .13, .028)):
    path = np.asarray(path, float); tube(twigs, path, np.linspace(.009, .004, len(path)), (.13, .08, .04), 6); lobes = (0, .95, -.95, 1.95, -1.95); reach = (1, .74, .74, .5, .5)
    a = np.linspace(-2.75, 2.75, 56); R = np.maximum(.3, np.max([q * np.exp(-((a - l) / .33) ** 2) for l, q in zip(lobes, reach)], 0)); ribs = np.max([np.exp(-((a - l) / .045) ** 2) for l in lobes], 0)
    for i in range(2, len(path), 3):
        tan = unit(path[i] - path[i - 1]); side = 1 if i % 2 else -1; out = unit(np.cross(tan, [0, -1, 0]) * side + tan * .35 + rng.normal(0, .15, 3) + [0, -.4, -.25]); base = path[i] + out * size * .4; tube(twigs, np.linspace(path[i], base, 4), .0035, (.2, .2, .06), 5)
        x, y, z = basis(out, (rng.normal(0, .25), -1, .35)); s = size * rng.uniform(.75, 1.15) * (1 - .35 * i / len(path)); rows, cols = [], []; tone = np.asarray(color) * rng.uniform(.75, 1.5)
        for q in (.02, .35, .7, 1): r = R * q * s; rows.append(base + (r * np.sin(a))[:, None] * x + (r * np.cos(a) + .25 * s * (q > .1))[:, None] * y + (.1 * s * (q - q * q) * 2 - .12 * s * q * q) * z); cols.append(tone * (1 + 2.2 * ribs[:, None] * (1 - .5 * q)))
        flesh.add(np.array(rows), grid_faces(4, 56, False), np.concatenate(cols))

def holly(p, d, length, n=8, size=.2):
    path = arc(p, d, length, (0, 0, -.12)); tube(twigs, path, np.linspace(.012, .005, 24), (.12, .14, .05), 7)
    for i in range(n):
        k = 4 + int(19 * i / n); a = i * 2.4; leaf(path[k], unit(np.asarray(d, float)) * .6 + [math.cos(a) * .9, math.sin(a) * .5 - .35, .25], (rng.normal(0, .3), -1, .7), size * rng.uniform(.8, 1.1), np.array([.025, .13, .035]) * rng.uniform(.8, 1.4), .15, .28, .95, flesh, .55)
    for i in range(9): a = i * 2.4; ball(flesh, path[6 + i % 5 * 3] + [math.cos(a) * .055, -.075 + .02 * math.sin(a), math.sin(a) * .045], .026, (.62, .012, .012))

def seedling(x, y, z, h, color=(.22, .45, .06)):
    path = arc((x, y, z), (.05, -.03, 1), h, (.06, 0, 0)); tube(twigs, path, np.linspace(.011, .008, 24), (.4, .42, .16), 8)
    for s in (1, -1): leaf(path[-1], (s, -.25, .45), (0, -.5, 1), h * .55, np.array(color), .35, .15, 1.15); leaf(path[-1], (s * .3, -.2, 1), (s, -.8, .2), h * .32, np.array(color) * 1.25, .2, .3, .8)

def birch(x, y, z, h, r, seed, sprays, leafy=9):
    pole((x, y, z - .05), (x + .03 * h, y, z + h), r, r * .3, seed, .03 * h)
    for i in range(sprays):
        f = .35 + .62 * i / max(1, sprays - 1); s = 1 if i % 2 else -1; spray((x + .03 * h * f, y - r * .4, z + h * f), (s * (.95 - .3 * f), -.25 * (i % 3 - 1), .75 + .3 * f), h * (.42 - .22 * f) + .08, leafy, .1 + .012 * h, .45)
    spray((x + .03 * h, y, z + h * .97), (.1, -.1, 1), h * .16 + .08, leafy, .1, .1)

def snowfall(depth=.05): # lies on whatever faces the sky, thinning out in patches
    for o in [o for o in scene.objects if o.name.startswith(('pole', 'cushion'))]:
        c = o.copy(); c.data = o.data.copy(); scene.collection.objects.link(c); m = c.data; k = len(m.vertices); v, n = np.empty(k * 3, np.float32), np.empty(k * 3, np.float32)
        m.vertices.foreach_get('co', v); m.vertex_normals.foreach_get('vector', n); v, n = v.reshape(-1, 3), n.reshape(-1, 3)
        w = smooth(.2, .75, n[:, 2] + .55 * np.array([wob(*(q * 2.6 + 7)) + .3 * wob(*(q * 11)) for q in v]))
        m.vertices.foreach_set('co', (v + n * (depth * w - .008)[:, None] + np.outer(w * depth * .4, [0, 0, 1])).ravel()); m.materials.clear(); m.materials.append(SNOW); m.polygons.foreach_set('material_index', np.zeros(len(m.polygons), np.int32)); m.update()

# ---------------------------------------------------------------- light and lens
def lamp(kind, energy, color, where, at=(2.2, 0, .6), **k):
    d = bpy.data.lights.new(kind, kind); d.energy, d.color = energy, color
    for a, b in k.items(): setattr(d, a, b)
    o = bpy.data.objects.new(kind, d); scene.collection.objects.link(o); o.location = where; o.rotation_euler = (Vector(at) - Vector(where)).to_track_quat('-Z', 'Y').to_euler()
lamp('SUN', 4.3, (1, .82, .58), (-4.6, -3.6, 4.4), angle=.04)
lamp('SUN', 5.5, (1, .74, .4), (4.5, 5, 3.4), angle=.05) # low light through the trees behind
lamp('AREA', 38, (.66, .84, 1), (2, -6, 1.2), size=7)
world = scene.world = bpy.data.worlds.new('shade'); world.use_nodes = True
world.node_tree.nodes['Background'].inputs[0].default_value = (.42, .56, .5, 1); world.node_tree.nodes['Background'].inputs[1].default_value = .3

def shoot(out, width, samples, x0, x1, z0, z1, flat=False):
    """Everything between x0..x1 and z0..z1, seen from the front. flat keeps scale even across the frame, to line up with a page."""
    for name, heap, mat in (('leaves', leaves, LEAF), ('twigs', twigs, TWIG), ('flesh', flesh, FLESH)): heap.done(name, mat)
    cam = bpy.data.cameras.new('cam'); eye = bpy.data.objects.new('cam', cam); scene.collection.objects.link(eye); scene.camera = eye
    if flat: cam.type, cam.ortho_scale, cam.sensor_fit = 'ORTHO', x1 - x0, 'HORIZONTAL'
    dist = 14; cam.sensor_width = 36; cam.lens = 36 * dist / (x1 - x0)
    eye.location = ((x0 + x1) / 2, -dist, .95); eye.rotation_euler = (math.pi / 2, 0, 0); cam.shift_y = ((z0 + z1) / 2 - .95) / (x1 - x0)
    R = scene.render
    R.engine = 'CYCLES'; R.resolution_x, R.resolution_y = width, round(width * (z1 - z0) / (x1 - x0)); R.film_transparent = True
    R.image_settings.file_format = 'PNG'; R.image_settings.color_mode = 'RGBA'; R.filepath = str(Path(out).resolve())
    c = scene.cycles; c.samples = samples; c.use_denoising = True; c.max_bounces = 6; c.transparent_max_bounces = 8
    prefs = bpy.context.preferences.addons['cycles'].preferences
    try: prefs.compute_device_type = 'METAL'; prefs.get_devices(); [setattr(d, 'use', d.type == 'METAL') for d in prefs.devices]; c.device = 'GPU'
    except Exception as e: print('CPU:', e)
    scene.view_settings.view_transform = 'AgX'; scene.view_settings.look = 'AgX - Medium High Contrast'; scene.view_settings.exposure = .25
    bpy.ops.render.render(write_still=True)
