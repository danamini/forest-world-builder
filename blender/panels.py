# Plants that grow round the menus. Run: Blender -b -P blender/panels.py -- piece season out.png [samples]
# One unit is 100 CSS pixels and pieces are drawn at twice that. src/growth.css places them by the same numbers.
#   top    the birch pole a panel hangs from       foot   the bank along its bottom edge, tall on the open side
#   ledge  a thin line of moss for the small bars  bed, plants, ages   the journal's garden, its nine plants, a birch growing up
# For the guide, placed by src/story.css:
#   verge  the wide bank under its title and over its last words    shelf  a ledge for its widest figures    vine   ivy for the contents
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent)); sys.dont_write_bytecode = True
import kit
from kit import *

piece, season, out, *rest = sys.argv[sys.argv.index('--') + 1:]
samples = int(rest[0]) if rest else 48
rand = np.random.default_rng(5)
TONE.update({
    'Spring': dict(leaf=((.22, .42, .05), (.42, .56, .09)), fern=((.08, .24, .03), (.3, .5, .07))),
    'Summer': {},
    'Autumn': dict(leaf=((.68, .24, .02), (.82, .5, .05)), fern=((.24, .1, .02), (.58, .33, .06)), moss=((.09, .13, .012), (.33, .33, .04))),
    'Winter': dict(bare=True, fern=((.04, .13, .03), (.12, .25, .07)), frost=.55, moss=((.06, .12, .02), (.2, .28, .06))),
}[season])

def bank(x0, x1, height, step=.32, low=-.06): # a run of cushions; height is a rule of x
    for x in np.arange(x0, x1, step): h = height(x); cushion(x + rand.normal(0, .04), .06, low, step * 1.05, .2, h * rand.uniform(.85, 1.15))

def fallen(x0, x1, z, n):
    for _ in range(n): x = rand.uniform(x0, x1); a = rand.random() * TAU; leaf((x, -.2 - .08 * rand.random(), z(x) + .02), (math.cos(a), -.3, math.sin(a) * .35), (.1, -.8, .7), rand.uniform(.1, .15), np.array([.75, .3, .025]) * rand.uniform(.6, 1.25), .3, .3)

BROWN = dict(cap=(.3, .12, .035), flecks=1)

if piece == 'top': # the panel's top edge is z 0, from x 0 to 4.24, and its open side is the left
    pole((-.24, 0, .02), (4.46, 0, -.01), .125, .11, 3, .03, (-.55, .55), [(.2, .5, .06), (.62, -.7, .05), (.86, .3, .04)])
    for c in [(.1, .02, .1, .42, .13, .07), (.62, .04, .1, .3, .11, .045), (3.9, .02, .1, .34, .12, .05)]: cushion(*c)
    grow_moss(120000 if season != 'Winter' else 70000, 0)
    spray((-.16, -.06, .08), (-.7, -.4, .55), .72, 10, .17, .75); spray((-.14, -.1, .0), (-.75, -.45, -.1), .55, 8, .16, .8); spray((4.36, -.02, .08), (.5, -.3, .7), .34, 7, .14, .5)
    for x, d, l in [(.34, (.45, -.3, .9), .36), (.24, (-.1, -.4, 1), .4), (.05, (-.6, -.4, .8), .36), (3.86, (-.3, -.3, 1), .3), (3.96, (.4, -.3, .8), .26)]: frond((x, -.03, .1), d, l, .45, rng.uniform(.9, 1.15))
    ivy(arc((-.06, -.13, .0), (-.15, -.1, -1), .95, (-.18, 0, 0), 26), .13)
    if season == 'Spring': primrose(.68, -.02, .13, .95); primrose(3.7, -.02, .12, .8); bluebell(.5, -.02, .12, .5, 1)
    if season == 'Summer': [daisy(x, -.03, .1, h, l) for x, h, l in ((.56, .4, .2), (.66, .3, .35), (.48, .28, -.1), (3.72, .3, -.3))]
    if season == 'Autumn': agaric(.62, -.05, .13, .22, .12, (.1, 0)); agaric(.8, -.05, .11, .14, .08, (.12, 0)); [agaric(x, -.05, .1, h, h * .5, (l, 0), **BROWN) for x, h, l in ((3.62, .17, -.1), (3.72, .22, .05), (3.8, .13, .15))]
    if season == 'Winter': snowdrop(.56, -.03, .12, .36, 1); snowdrop(.68, -.03, .12, .3, 1); holly((-.02, -.12, .08), (-.55, -.5, .25), .42, 9, .19); holly((3.9, -.08, .1), (-.4, -.4, .45), .28, 7, .16)
    if season == 'Winter': snowfall(.045)
    frame = -1.2, 4.7, -1.05, .75
elif piece == 'foot': # the panel's bottom edge is z 0
    rise = lambda x: .13 + .26 * math.exp(-((x + .5) / .55) ** 2) + .06 * math.exp(-((x - 4.1) / .4) ** 2)
    bank(-1.15, 4.45, rise); grow_moss(300000 if season != 'Winter' else 200000)
    for x, d, l in [(-.95, (-.75, -.3, .7), .62), (-.8, (-.35, -.3, 1), .85), (-.55, (-.12, -.35, 1), .95), (-.3, (.12, -.3, 1), .7), (-.7, (-.85, -.5, .35), .5), (-.2, (.55, -.4, .8), .5), (1.12, (.4, -.4, .8), .3), (1.02, (-.35, -.4, .9), .3), (3.95, (.3, -.35, 1), .42), (4.1, (.7, -.35, .7), .44), (3.85, (-.4, -.35, .8), .34)]: frond((x, -.1 + .12 * rand.random(), .1), d, l * (.62 if season == 'Spring' and x < 0 else 1), .5, rng.uniform(.85, 1.15))
    if season == 'Spring':
        for x, h, w in ((-1.0, 1.1, -1), (-.85, 1.45, -1), (-1.0, 1.75, 1), (-.6, 1.6, -1), (-.42, 1.3, -1), (-.62, 1.0, 1), (-.4, .75, 1), (-.1, .5, 1), (.12, .42, 1), (3.72, .5, -1)): bluebell(x, -.05, .12, h, w)
        primrose(.5, -.16, .04, 1.05); primrose(-.98, -.2, .08, 1.); primrose(1.45, -.14, .02, .8); primrose(3.45, -.15, .02, .9)
    if season == 'Summer':
        foxglove(-.72, .02, .15, 2.2, -.05); foxglove(-.42, .05, .15, 1.6, .06); foxglove(-1.0, .05, .1, 1.25, -.12)
        for x, h, l in ((-.12, .7, .1), (.04, .5, .2), (.18, .36, .25), (.34, .3, .1), (1.5, .28, -.1), (1.6, .22, .2), (3.6, .34, -.2), (3.7, .45, -.05)): daisy(x, -.14, .06, h, l)
    if season == 'Autumn':
        birch(-.72, .06, .1, 1.75, .05, 4, 8, 7)
        for x, h, w, l in ((-.28, .38, .2, -.05), (-.02, .24, .14, .1), (-1.0, .2, .12, -.1), (3.72, .24, .13, -.05)): agaric(x, -.2, .04, h, w, (l, -.05))
        for x, h, l in ((.42, .16, -.1), (.5, .22, .05), (.6, .14, .15), (1.5, .12, 0), (3.5, .15, -.1)): agaric(x, -.17, .02, h, h * .5, (l, 0), **BROWN)
        fallen(-1.2, 4.4, rise, 46)
    if season == 'Winter':
        birch(-.72, .06, .1, 1.75, .05, 4, 8, 5); holly((-.4, -.1, .15), (.15, -.3, 1), .75, 13, .25); holly((-.95, -.15, .1), (-.35, -.35, .8), .45, 9, .21); holly((3.95, -.15, .05), (.1, -.3, .8), .3, 7, .17)
        for x, h, w in ((.1, .42, 1), (.24, .34, 1), (.36, .4, -1), (.52, .3, 1), (1.4, .3, 1), (1.52, .25, -1), (3.5, .34, -1), (3.62, .28, 1)): snowdrop(x, -.17, .04, h, w)
        snowfall(.06)
    frame = -1.7, 4.8, -.22, 2.55
elif piece == 'ledge': # sits on the top edge of a dark bar 3.6 wide
    bank(.05, 3.6, lambda x: .05 + .045 * math.sin(x * 2.1 + .8) ** 2, .24, -.03); grow_moss(110000)
    for x, d, l in [(.12, (-.6, -.3, .8), .24), (.22, (.2, -.3, 1), .26), (3.46, (.6, -.3, .8), .25), (3.36, (-.15, -.3, 1), .27), (2.3, (.4, -.3, .8), .16)]: frond((x, 0, .02), d, l, .45)
    if season == 'Spring': primrose(.5, -.08, .03, .6); bluebell(3.2, 0, .04, .3, -1); primrose(2.05, -.08, .02, .5)
    if season == 'Summer': [daisy(x, -.06, .03, h, l) for x, h, l in ((.42, .24, .2), (.52, .18, .3), (2.1, .16, .1), (3.2, .2, -.2))]
    if season == 'Autumn': agaric(.48, -.08, .03, .17, .09); agaric(.62, -.08, .02, .1, .055); [agaric(x, -.06, .02, h, h * .5, (0, 0), **BROWN) for x, h in ((2.05, .1), (2.13, .13), (3.2, .12))]; fallen(.1, 3.5, lambda x: .03, 12)
    if season == 'Winter': snowdrop(.42, -.05, .04, .26, 1); snowdrop(.52, -.05, .04, .2, 1); holly((3.2, -.05, .03), (-.4, -.3, .4), .16, 5, .12); snowfall(.035)
    frame = -.3, 3.9, -.16, .44
elif piece == 'verge': # its soil line is z 0. Low on the left, where the words are, and tall on the right
    rise = lambda x: .13 + .05 * math.sin(x * 1.3 + 1) ** 2 + .13 * math.exp(-((x - 13.1) / 1.1) ** 2) + .06 * math.exp(-((x - 9.6) / .7) ** 2)
    bank(-.2, 15.3, rise); grow_moss(760000 if season != 'Winter' else 420000)
    clump = lambda x, n, l: [frond((x + rng.normal(0, .07), -.1 + .12 * rng.random(), rise(x) * .75), (1.5 * (i + .5) / n - .75 + rng.normal(0, .1), -.33, .95 - .4 * abs(2 * (i + .5) / n - 1)), l * rng.uniform(.8, 1.1), .5, rng.uniform(.85, 1.15)) for i in range(n)]
    for x, n, l in ((.35, 4, .4), (2.3, 3, .26), (4.7, 4, .34), (7.2, 3, .3), (9.3, 5, .6), (10.9, 3, .36), (12.3, 5, .75), (13.3, 6, .95), (14.5, 5, .7)): clump(x, n, l)
    if season == 'Summer':
        for x, h, l in ((9.75, 1.25, -.08), (12.7, 1.7, -.07), (13.0, 2.25, .03), (13.65, 1.9, .08), (14.05, 1.3, .1)): foxglove(x, .04, rise(x) * .7, h, l)
        for x, n in ((.85, 3), (2.05, 1), (2.6, 2), (5.1, 4), (7.65, 2), (10.2, 3), (11.35, 5), (11.9, 2)): [daisy(x + .13 * i + rng.normal(0, .03), -.15, .07, rng.uniform(.2, .46), rng.normal(0, .16)) for i in range(n)]
    if season == 'Winter':
        birch(13.0, .06, .25, 2.0, .06, 4, 9, 5); birch(13.75, .1, .2, 1.45, .045, 7, 7, 5); birch(9.7, .06, .15, 1.2, .035, 2, 6, 5)
        for x, d, l, n in ((12.5, (-.3, -.35, .9), .6, 11), (14.2, (.25, -.35, .9), .7, 12), (10.1, (.3, -.35, .8), .4, 8), (5.0, (.3, -.35, .7), .3, 7), (.75, (.3, -.35, .8), .3, 7)): holly((x, -.12, rise(x) * .7), d, l, n, .22)
        for x in (1.6, 2.7, 4.2, 6.6, 7.6, 11.3): [snowdrop(x + .12 * i + rng.normal(0, .02), -.16, .06, rng.uniform(.24, .38), -1 if rng.random() > .6 else 1) for i in range(rng.integers(2, 5))]
        snowfall(.06)
    frame = 0, 15, -.42, 2.6
elif piece == 'shelf': # as the ledge, for a figure 8.3 wide
    bank(.05, 8.3, lambda x: .05 + .045 * math.sin(x * 2.1 + .8) ** 2, .24, -.03); grow_moss(240000)
    for x, d, l in [(.12, (-.6, -.3, .8), .3), (.24, (.2, -.3, 1), .34), (.17, (-.15, -.35, 1), .38), (3.1, (-.4, -.3, .9), .2), (3.18, (.4, -.3, .8), .2), (6.9, (-.35, -.3, 1), .3), (7.0, (.3, -.3, 1), .34), (8.12, (.6, -.3, .8), .28), (8.02, (-.15, -.3, 1), .32)]: frond((x, 0, .02), d, l, .45)
    if season == 'Summer': [daisy(x, -.06, .03, h, l) for x, h, l in ((.5, .3, .2), (.62, .22, .3), (3.4, .18, .1), (6.6, .26, -.2), (6.7, .34, -.05), (7.7, .24, -.1))]
    if season == 'Autumn': [agaric(x, -.08, .03, h, h * .52, (l, 0)) for x, h, l in ((.52, .22, -.05), (.7, .13, .1), (7.62, .17, .05))]; [agaric(x, -.06, .02, h, h * .5, (0, 0), **BROWN) for x, h in ((3.42, .12), (3.52, .16), (3.63, .1), (6.6, .15), (6.5, .1))]; fallen(.1, 8.2, lambda x: .03, 26)
    frame = -.3, 8.6, -.16, .52
elif piece == 'vine': # hangs down the contents from z 0
    path = np.stack([.075 * np.sin(np.linspace(0, 11, 78)) * np.linspace(.4, 1, 78), np.full(78, -.03), np.linspace(.02, -3.3, 78)], -1); ivy(path, .15)
    frame = -.3, .3, -3.5, .1
elif piece == 'bed':
    bank(.12, 3.75, lambda x: .1 + .03 * math.sin(x * 5), .22, -.02); grow_moss(120000); frame = 0, 3.8, -.12, .2
elif piece == 'plants': # one unit a cell, in the order of src/goals.js, then the seedling that waits for each
    primrose(.5, 0, .02, 1.45); [daisy(1.5 + x, 0, 0, h, l) for x, h, l in ((-.1, .85, -.12), (.06, 1.05, .1), (.12, .6, .3))]; rosette((1.5, 0, 0), 7, .22, .5)
    holly((2.45, 0, 0), (.05, -.2, 1), .95, 15, .29); agaric(3.44, 0, 0, .72, .3, (-.06, 0)); agaric(3.74, -.1, 0, .36, .16, (.12, 0))
    birch(4.5, 0, 0, .95, .03, 2, 6, 6); [bluebell(5.5 + x, 0, 0, h, w) for x, h, w in ((.02, .72, -1), (-.04, .86, 1))]
    foxglove(6.5, 0, 0, 1.3, .02); [frond((7.5, 0, 0), d, l, .5) for d, l in (((-.5, -.2, 1), .42), ((.5, -.2, 1), .42), ((-.16, -.3, 1), .68), ((.18, -.3, 1), .64), ((0, -.5, 1), .5))]; seedling(8.5, 0, 0, .42)
    frame = 0, 9, -.03, 1.4
elif piece == 'ages':
    bank(-.1, 4.0, lambda x: .12 + .05 * math.sin(x * 2) ** 2); grow_moss(150000)
    seedling(.32, -.08, .08, .2); birch(.95, 0, .08, .5, .016, 1, 3, 5); birch(1.85, 0, .08, .95, .034, 2, 7, 7); birch(3.0, .02, .06, 1.5, .07, 5, 12, 9)
    for x, d, l in [(1.35, (.3, -.3, 1), .22), (1.3, (-.4, -.3, .9), .2), (2.35, (-.3, -.3, 1), .24), (2.42, (.4, -.3, .9), .24), (3.6, (.4, -.3, .9), .3), (3.5, (-.1, -.3, 1), .28)]: frond((x, -.1, .05), d, l, .5)
    frame = 0, 3.8, -.1, 1.95
x0, x1, *_ = frame
shoot(out, round((x1 - x0) * 200), samples, *frame, flat=True)
