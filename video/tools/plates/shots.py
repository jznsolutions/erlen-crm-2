"""Alle 3D-Platzhalter. Jede Funktion baut die Szene und liefert update(t) mit t = 0..1."""
from kit import *

R = random.Random


def _skyline(rnd, rows, wm, body, lit=0.3):
    for y, n, spread, hmin, hmax in rows:
        for i in range(n):
            x = (i - (n - 1) / 2) * spread / n + rnd.uniform(-3, 3)
            w = rnd.uniform(11, 20)
            tower(x, y + rnd.uniform(-8, 8), w, rnd.uniform(11, 18), rnd.uniform(hmin, hmax), rnd, lit * rnd.uniform(.5, 1.3), wmats=wm, body=body)


def city_night():
    rnd = R(7)
    reset(dict(color=(0.030, 0.050, 0.10), start=40, end=560, max=0.95), (0.006, 0.010, 0.022))
    sky([(0, (.10, .075, .075)), (.07, (.045, .055, .095)), (.25, (.012, .020, .045)), (.7, (.003, .005, .012))])
    wm = window_mats(1.3)
    body = mat("body", (0.012, 0.016, 0.026), 0.25, 0.3)
    _skyline(rnd, [(150, 9, 240, 40, 95), (230, 11, 340, 70, 160), (340, 13, 520, 80, 230), (480, 15, 760, 90, 260)], wm, body)
    for s in (-1, 1):  # Straßenschlucht
        for i in range(6):
            tower(s * rnd.uniform(26, 34), 20 + i * 24, 20, 20, rnd.uniform(28, 66), rnd, .24, cell=(1.25, 2.6), wmats=wm, body=body)
    box((0, 300, -1), (1400, 900, 2), mat("g", (0.01, 0.012, 0.018), 0.15, noise_rough=(0.4, .08, .4)))
    red, white = mat("r", emit=(1, .08, .03), strength=14), mat("wh", emit=(1, .85, .65), strength=22)
    cars = []
    for i in range(46):
        d = 1 if i % 2 else -1
        for s in (-.7, .7):
            cars.append((ball((0, 0, 0), .32, red if d > 0 else white, seg=8), d * rnd.uniform(3, 9) + s, rnd.uniform(-10, 260), d))
    cam = camera(26, 2.8)

    def up(t):
        for o, x, y, d in cars:
            o.location = (x, y + d * 26 * t, .8)
        look(cam, lerp((0, -52, 56), (0, -14, 66), t), lerp((0, 120, 40), (0, 150, 56), t), 160)
    return up


def city_rain():
    """Nasser Asphalt, Lichter in Unschärfe"""
    rnd = R(3)
    reset(dict(color=(0.02, 0.035, 0.07), start=10, end=90, max=0.8))
    box((0, 40, -.5), (80, 120, 1), mat("asph", (0.012, 0.013, 0.016), .3, bump=(35, .55), noise_rough=(1.3, .04, .42)))
    bokeh(130, (-11, 11), (16, 60), (.4, 7), rnd, 24, (.09, .22))
    for s in (-1, 1):
        for i in range(5):
            box((s * 13, 14 + i * 14, 8), (8, 12, 16), mat("b", (.012, .015, .024), .4))
    m = people_mats(.35)
    area((0, 18, 5), (0, 4, 1), (5, 3), 900, WARM)
    area((-5, 10, 4), (0, 3, 1), (2, 3), 260, COOL)
    cam = camera(50, 1.4)
    st = {"o": []}

    def up(t):
        clear(st["o"])
        st["o"] = human((0.05, 4.6 + 1.5 * t, 0), math.pi, 1.84, walk(.1 + 1.25 * t), mats=m, bag=True)
        look(cam, (lerp(-.35, -.15, t), -0.2 + t * .5, .38), (0, 5, .95), 4.9 + t * .9)
    return up


def suit():
    """Anzug-Makro: Revers, Knöpfe, Gewebe, wanderndes Licht"""
    reset(dict(start=50, end=60, max=0), (.003, .004, .008))
    fab = mat("fab", (.008, .014, .032), .75, fog=False)
    nt = fab.node_tree
    pb = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    pb.inputs["Sheen Weight"].default_value = .45
    pb.inputs["Sheen Roughness"].default_value = .4
    tc = nt.nodes.new("ShaderNodeTexCoord")
    hs = []
    for ang in (.785, -.785):  # Köperbindung
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Rotation"].default_value = (0, 0, ang)
        wv = nt.nodes.new("ShaderNodeTexWave")
        wv.inputs["Scale"].default_value = 260 if ang > 0 else 130
        wv.inputs["Distortion"].default_value = .6
        nt.links.new(tc.outputs["Object"], mp.inputs[0])
        nt.links.new(mp.outputs[0], wv.inputs[0])
        hs.append(wv)
    ad = nt.nodes.new("ShaderNodeMath")
    nt.links.new(hs[0].outputs[1], ad.inputs[0])
    nt.links.new(hs[1].outputs[1], ad.inputs[1])
    bp = nt.nodes.new("ShaderNodeBump")
    bp.inputs["Strength"].default_value = .28
    bp.inputs["Distance"].default_value = .0008
    nt.links.new(ad.outputs[0], bp.inputs["Height"])
    nt.links.new(bp.outputs[0], pb.inputs["Normal"])
    shirt = mat("shirt", (.55, .57, .62), .7, bump=(900, .1), fog=False)
    tie = mat("tie", (.10, .070, .032), .38, bump=(600, .2), fog=False)

    def sheet(pts, z, th, m, seg=40, curve=.35):
        """Stofflage aus Umriss: gefüllt, unterteilt, um den Körper gewölbt"""
        bm = bmesh.new()
        f = bm.faces.new([bm.verts.new((x, y, 0)) for x, y in pts])
        for a in range(-24, 25):
            for no in ((1, 0, 0), (0, 1, 0)):
                g = bm.verts[:] + bm.edges[:] + bm.faces[:]
                bmesh.ops.bisect_plane(bm, geom=g, plane_co=(a * .018 * no[0], a * .018 * no[1], 0), plane_no=no)
        for v in bm.verts:
            v.co.z = z - v.co.x ** 2 * curve * 2 + .004 * math.sin(v.co.y * 21 + v.co.x * 9)
        me = bpy.data.meshes.new("sheet")
        bm.to_mesh(me)
        bm.free()
        o = link("sheet", me, m, True)
        so = o.modifiers.new("s", "SOLIDIFY")
        so.thickness = th
        b = o.modifiers.new("b", "BEVEL")
        b.width, b.segments, b.limit_method = th * .45, 3, "ANGLE"
        return o
    sheet([(-.4, -.4), (.4, -.4), (.4, .4), (-.4, .4)], .0, .003, shirt)
    sheet([(-.035, -.4), (.035, -.4), (.028, .22), (.018, .27), (-.018, .27), (-.028, .22)], .010, .005, tie)
    sheet([(-.4, -.4), (.06, -.4), (.035, -.12), (-.13, .4), (-.4, .4)], .016, .004, fab)
    sheet([(.4, -.4), (-.03, -.4), (-.02, -.12), (.13, .4), (.4, .4)], .024, .004, fab)
    sheet([(-.02, -.12), (.13, .4), (.20, .4), (.185, .20), (.150, .215), (.140, .16)], .034, .005, fab)
    sheet([(.030, -.10), (-.13, .4), (-.20, .4), (-.185, .20), (-.150, .215), (-.140, .16)], .029, .005, fab)
    horn = mat("horn", (.030, .020, .014), .22, bump=(60, .1), coat=.6, fog=False)
    hole = mat("hole", (.002, .002, .002), .9, fog=False)
    for y in (-.155, -.275):
        cyl((.012, y, .036), .0125, .004, horn, bevel=.0013)
        torus((.012, y, .038), .0108, .0014, horn)
        for a in range(4):
            q = a * math.pi / 2 + .78
            cyl((.012 + .0032 * math.cos(q), y + .0032 * math.sin(q), .0383), .0011, .0008, hole, seg=12)
    key = area((.5, .1, .35), (0, 0, 0), (.25, .5), 4.6, (1, .80, .60))
    area((-.6, .3, .25), (0, 0, 0), (.2, .7), 2.2, COOL)
    cam = camera(44, 2.8)

    def up(t):
        key.location = lerp((.62, .30, .14), (.40, -.25, .42), t)
        aim(key, (0, -.05, 0))
        look(cam, lerp((.20, -.20, .50), (.07, -.34, .44), t), lerp((.02, .09, .02), (.01, -.04, .03), t), roll=lerp(.10, .02, t))
    return up


def shoe(m_up, m_sole):
    """Lederschuh aus Querschnitten; Spitze zeigt nach -Y, Ferse bei y=0"""
    bm = bmesh.new()
    secs = [(.000, .024, .012, .075), (.012, .031, .010, .088), (.045, .034, .009, .092), (.085, .033, .008, .090),
            (.120, .035, .007, .080), (.150, .040, .006, .066), (.185, .046, .004, .055), (.220, .046, .003, .045),
            (.250, .039, .003, .037), (.272, .028, .004, .030), (.285, .013, .008, .022)]
    rings = []
    for y, w, z0, z1 in secs:
        ring = []
        for k in range(28):
            a = k / 28 * math.tau
            c, s = math.cos(a), math.sin(a)
            zz = (z0 + z1) / 2 + (z1 - z0) / 2 * math.copysign(abs(s) ** .8, s)
            ww = w * math.copysign(abs(c) ** .75, c) * (1 - .28 * max(0, s) ** 2)
            ring.append(bm.verts.new((ww, -y, zz + .022)))
        rings.append(ring)
    from kit import _skin
    _skin(bm, rings)
    me = bpy.data.meshes.new("shoe")
    bm.to_mesh(me)
    bm.free()
    up = link("shoe", me, m_up, True)
    up.modifiers.new("s", "SUBSURF").render_levels = 2
    bm = bmesh.new()
    out = [(-w - .004, -y) for y, w, _, _ in secs] + [(w + .004, -y) for y, w, _, _ in reversed(secs)]
    f = bm.faces.new([bm.verts.new((x, y, .012)) for x, y in out])
    e = bmesh.ops.extrude_face_region(bm, geom=[f])
    bmesh.ops.translate(bm, vec=(0, 0, .014), verts=[v for v in e["geom"] if isinstance(v, bmesh.types.BMVert)])
    me = bpy.data.meshes.new("sole")
    bm.to_mesh(me)
    bm.free()
    so = link("sole", me, m_sole)
    b = so.modifiers.new("b", "BEVEL")
    b.width, b.segments = .003, 3
    heel = box((0, -.033, .008), (.062, .068, .022), m_sole, .004)
    parts = [up, so, heel]
    for i in range(5):  # Schnürung
        y = -.105 - i * .014
        z = .108 - i * .0068
        parts.append(cyl((0, y, z), .0022, .034, m_sole, (0, math.pi / 2, 0), 12))
    root = bpy.data.objects.new("root", None)
    bpy.context.scene.collection.objects.link(root)
    for p in parts:
        p.parent = root
    return root


def shoes():
    rnd = R(5)
    reset(dict(color=(.03, .04, .07), start=3, end=22, max=.8))
    up_m = mat("leather", (.020, .012, .008), .20, bump=(220, .06), coat=.7)
    so_m = mat("sole", (.006, .005, .005), .45)
    tr = mat("tr", (.012, .017, .032), .8, bump=(300, .25))
    box((0, 3, -.05), (12, 14, .1), mat("floor", (.022, .024, .030), .15, bump=(14, .10), noise_rough=(2.2, .05, .30), coat=.3))
    bokeh(34, (-3.2, 3.2), (5, 9), (.05, 2.4), rnd, 22, (.02, .05))
    area((.3, 3.4, 1.6), (0, 0, .1), (2.4, .7), 170, (1, .72, .45))
    area((-1.5, -.2, .9), (0, 0, .1), (.4, 1.2), 42, COOL)
    area((1.3, -.9, .6), (0, 0, .1), (.3, .9), 22, WARM)
    a, b = shoe(up_m, so_m), shoe(up_m, so_m)
    legs = []
    for r in (a, b):
        c = cyl((0, -.052, .46), .056, .74, tr, r2=.078)
        c.parent = r
        cyl_h = cyl((0, -.052, .10), .059, .03, tr, bevel=.008)
        cyl_h.parent = r
        legs.append(c)
    cam = camera(60, 1.8)
    a.location = (.085, .05, 0)

    def up(t):
        k = ease(min(1, t / .55))
        b.location = (-.085, lerp(.42, -.20, k), .0 + .16 * math.sin(k * math.pi) * (1 - k * .3))
        b.rotation_euler = (lerp(.55, 0, k) - .28 * math.sin(k * math.pi), 0, .10)
        a.rotation_euler = (0, 0, -.12)
        look(cam, lerp((.62, -1.12, .13), (.48, -1.02, .17), t), (0, -.10, .15), 1.12)
    return up


def key():
    rnd = R(9)
    reset(dict(start=50, end=60, max=0), (.003, .005, .010))
    blk = mat("blk", (.010, .010, .012), .28, bump=(500, .03), coat=.4, fog=False)
    chrome = mat("ch", (.75, .75, .78), .14, 1, fog=False)
    gold = mat("go", (.80, .52, .24), .2, 1, fog=False)
    rub = mat("ru", (.018, .018, .021), .6, fog=False)
    lea = mat("le", (.022, .012, .007), .45, bump=(260, .3), fog=False)
    box((0, 0, -.01), (3, 3, .02), mat("table", (.016, .012, .010), .22, bump=(9, .05), noise_rough=(14, .12, .36), fog=False))
    box((0, 0, .008), (.038, .074, .014), blk, .0062)
    box((0, 0, .0085), (.0392, .0752, .0030), chrome, .0014)
    for i, y in enumerate((.020, .002, -.016)):
        box((0, y, .0150), (.021, .0125, .0020), rub, .0009)
        torus((0, y, .0162), .0026, .00035, chrome)
    torus((0, .0465, .008), .0085, .0013, chrome, (.25, 0, 0))
    torus((.010, .064, .0045), .0145, .0011, chrome, (.12, .1, 0))
    box((.034, .088, .0045), (.022, .062, .005), lea, .002, (0, 0, -.75))
    box((.034, .088, .0075), (.012, .014, .0012), gold, .0005, (0, 0, -.75))
    bokeh(30, (-1.2, 1.2), (1.2, 1.5), (.0, .7), rnd, 9, (.008, .02))
    k = area((.25, .25, .22), (0, 0, 0), (.06, .35), 1.6, (1, .8, .58))
    area((-.3, .2, .16), (0, .02, 0), (.05, .4), 1.1, COOL)
    cam = camera(75, 5.6)

    def up(t):
        k.location = lerp((.28, .05, .20), (.05, .34, .20), t)
        aim(k, (0, .02, 0))
        look(cam, lerp((-.10, -.235, .125), (.045, -.215, .105), t), (.008, .022, .006))
    return up


def door():
    reset(dict(color=(.05, .045, .05), start=4, end=30, max=.4), (.002, .003, .006))
    wall = mat("wall", (.035, .040, .052), .7, bump=(30, .15))
    wood = mat("wood", (.030, .019, .012), .38, bump=(18, .2), coat=.2)
    brass = mat("br", (.8, .52, .25), .22, 1)
    for x in (-2.55, 2.55):
        box((x, 0, 1.6), (4, .22, 3.2), wall)
    box((0, 0, 2.85), (1.1, .22, .9), wall)
    box((0, -3, -.05), (9, 14, .1), mat("fl", (.03, .03, .034), .18, noise_rough=(2, .08, .3), coat=.3))
    glow = mat("glow", emit=(1, .80, .56), strength=7, fog=False)
    box((0, 7, 1.6), (9, .05, 5), glow)
    area((0, 4.5, 2.2), (0, -2, .3), (3, 3), 1500, (1, .76, .50))
    area((-3, -4, 2.8), (0, 0, 1), (1.4, 1.4), 18, COOL)
    hinge = bpy.data.objects.new("h", None)
    bpy.context.scene.collection.objects.link(hinge)
    hinge.location = (-.53, 0, 0)
    for o in (box((.53, 0, 1.2), (1.05, .06, 2.38), wood, .004), box((.96, -.085, 1.15), (.028, .028, 1.3), brass, .01),
              box((.96, -.05, .62), (.02, .07, .02), brass), box((.96, -.05, 1.68), (.02, .07, .02), brass)):
        o.parent = hinge
    m = people_mats(.4)
    cam = camera(32, 2.2)
    st = {"o": []}

    def up(t):
        clear(st["o"])
        hinge.rotation_euler = (0, 0, lerp(.03, 1.75, ease(t * 1.15)))
        st["o"] = human((.10, lerp(-1.05, .1, ease(t)), 0), math.pi, 1.85, walk(.05 + .95 * ease(t), .8), mats=m)
        look(cam, lerp((.35, -4.7, 1.35), (.15, -3.7, 1.35), t), (.0, 0, 1.30), 3.9 - t * .3)
    return up


def _corridor(warm=True):
    wall = mat("cw", (.018, .021, .030), .4, bump=(8, .05))
    box((0, 6, -.05), (9, 44, .1), mat("cf", (.02, .022, .028), .10, noise_rough=(1.4, .05, .22), coat=.4))
    for s in (-1, 1):
        box((s * 3.1, 6, 1.9), (.2, 44, 3.8), wall)
        for i in range(9):
            box((s * 2.95, -6 + i * 3, 1.9), (.12, .10, 3.8), mat("st", emit=(1, .62, .32), strength=2.2) if i % 2 else wall)
    box((0, 6, 3.85), (9, 44, .1), mat("cc", (.02, .022, .03), .6))
    box((0, 17, 1.9), (6, .1, 3.7), mat("end", emit=(1, .74, .48), strength=3.2, fog=False))
    area((0, 15, 2.2), (0, 0, 1), (5, 3), 850, (1, .72, .44))


CREW = [(-1.35, .9, 1.80, False, .15), (-.62, .15, 1.70, True, .55), (.05, -.45, 1.86, False, .0), (.78, .2, 1.78, False, .42), (1.45, 1.0, 1.68, True, .8)]


def _crew(m, y, t, facing, cycles, crew=CREW, amp=.95):
    out = []
    for i, (x, dy, h, w, ph) in enumerate(crew):
        out += human((x, y + dy, 0), facing, h, walk(ph + cycles * t, amp), w, m, bag=i in (0, 3))
    return out


def team_walk():
    reset(dict(color=(.10, .062, .038), start=5, end=26, max=.75))
    _corridor()
    m = people_mats(.4)
    area((-2.4, -3, 3), (0, 1, 1), (1, 2), 45, COOL)
    cam = camera(38, 2.0)
    st = {"o": []}

    def up(t):
        clear(st["o"])
        st["o"] = _crew(m, 4.2 - 2.0 * t, t, 0, 1.55)
        look(cam, lerp((-.5, -4.3, .75), (.25, -4.9, .85), t), (0, 2, 1.12), 7.9 - t * 1.2)
    return up


def team_track():
    """Seitliche Fahrt entlang des gehenden Teams"""
    rnd = R(12)
    reset(dict(color=(.03, .045, .08), start=6, end=40, max=.8))
    box((0, 8, -.05), (60, 30, .1), mat("f", (.02, .022, .028), .1, noise_rough=(1, .05, .3), coat=.3))
    for i in range(20):
        box((-28 + i * 3, 5.2, 2), (.16, .3, 4), mat("p", (.015, .018, .025), .4))
    bokeh(120, (-26, 26), (13, 26), (.3, 9), rnd, 24, (.08, .18))
    for i in range(8):
        area((-14 + i * 4, 7, 3), (-14 + i * 4, 0, 1), (1.6, 1), 260, (1, .72, .44) if i % 2 else (.55, .7, 1))
    m = people_mats(.35)
    cam = camera(48, 1.8)
    st = {"o": []}
    crew = [(-1.9, .5, 1.80, False, .1), (-.95, .0, 1.70, True, .5), (.0, .45, 1.86, False, .25), (.95, -.1, 1.79, False, .7)]

    def up(t):
        clear(st["o"])
        st["o"] = []
        X = -2 + 2.4 * t
        for i, (x, y, h, w, ph) in enumerate(crew):
            st["o"] += human((X + x, y, 0), math.pi / 2, h, walk(ph + 1.65 * t), w, m, bag=i == 2)
        look(cam, (X - .6 + 1.0 * t, -5.0, 1.15), (X - .4 + .4 * t, 0, 1.2), 5.0)
    return up


def _window_city(rnd, y=26, k=1.4):
    wm = window_mats(k)
    body = mat("wb", (.012, .016, .026), .4)
    for i in range(13):
        tower(-42 + i * 7 + rnd.uniform(-2, 2), y + rnd.uniform(0, 16), rnd.uniform(5, 8), 6, rnd.uniform(9, 30), rnd, .34, base=-12, wmats=wm, body=body, cell=(1.0, 1.5))


def _loft_room(W=10, yb=4.2):
    box((0, 0, -.05), (W + 6, 14, .1), mat("rf", (.028, .022, .018), .22, bump=(6, .08), coat=.2))
    fr = mat("fr", (.008, .009, .011), .4)
    for i in range(int(W / 1.6) + 3):
        box((-W / 2 - 1.6 + i * 1.6, yb, 1.7), (.06, .10, 3.4), fr)
    box((0, yb, 3.1), (W + 6, .1, .06), fr)
    box((0, yb, .12), (W + 6, .14, .24), fr)
    box((0, 0, 3.45), (W + 6, 14, .1), mat("ce", (.02, .022, .028), .7))


def chair(x, y, rot, m):
    c, s = math.cos(rot), math.sin(rot)
    box((x, y, .45), (.46, .46, .06), m, .02, (0, 0, rot))
    box((x - s * .23, y + c * .23, .78), (.44, .05, .50), m, .02, (0, 0, rot))
    cyl((x, y, .22), .025, .44, m)
    cyl((x, y, .02), .24, .03, m)


def meeting():
    rnd = R(21)
    reset(dict(color=(.02, .035, .07), start=12, end=70, max=.75))
    _loft_room()
    _window_city(rnd)
    tb = mat("tb", (.030, .019, .012), .20, bump=(10, .05), coat=.4)
    leg = mat("lg", (.01, .01, .012), .4)
    box((0, 1.1, .74), (3.6, 1.15, .05), tb, .012)
    for x in (-1.4, 1.4):
        box((x, 1.1, .36), (.08, .8, .72), leg)
    lamp = mat("la", emit=(1, .72, .42), strength=16)
    for x in (-1.1, 0, 1.1):
        cyl((x, 1.1, 1.98), .16, .13, leg, r2=.06)
        cyl((x, 1.1, 1.915), .13, .01, lamp)
        cyl((x, 1.1, 2.7), .005, 1.4, leg, seg=8)
        area((x, 1.1, 1.89), (x, 1.1, 0), (.24, .24), 14, (1, .72, .44))
    paper = mat("pa", (.62, .60, .56), .8)
    scr = mat("sc", emit=(.55, .72, 1), strength=1.4)
    for x, y, r in ((-1.0, .85, .1), (.1, 1.4, 2.9), (1.0, .9, -.1)):
        box((x, y, .77), (.21, .30, .004), paper, rot=(0, 0, r))
        cyl((x + .27, y + .1, .81), .036, .085, mat("cup", (.5, .48, .45), .4), seg=24)
    box((-.35, 1.32, .875), (.32, .012, .21), scr, rot=(.25, 0, math.pi))
    m = people_mats(.5)
    area((0, 3.9, 2.6), (0, .5, 1), (7, 1), 70, COOL)
    st = []
    for x, y, f, h, w, hd in ((-1.15, 2.05, 0, 1.80, False, -.4), (0.02, 2.10, 0, 1.70, True, -.5), (1.15, 2.05, 0, 1.84, False, .2),
                              (-.75, .10, math.pi, 1.78, False, .3), (.70, .10, math.pi, 1.72, True, -.35)):
        chair(x, y + (.06 if f == 0 else -.06), 0 if f == 0 else math.pi, leg)
        human((x, y, 0), f, h, {**SEATED, "head": hd, "z": -.395}, w, m)
    human((2.25, 1.35, 0), -1.25, 1.86, dict(la=.5, le=1.3, ra=.9, re=.75, rt=.3, lean=.10, head=.1), False, m)
    cam = camera(34, 2.0)

    def up(t):
        look(cam, lerp((-2.5, -3.7, 1.55), (-1.1, -3.9, 1.45), t), (.25, 1.3, 1.10), 5.2)
    return up


def prep():
    """Vorbereitung: Hände am Tisch, Mappe, Stift, Tablet mit Straßenplan"""
    reset(dict(start=50, end=60, max=0), (.004, .006, .012))
    box((0, 0, -.02), (3, 2, .04), mat("t", (.030, .018, .011), .3, bump=(8, .1), noise_rough=(10, .22, .45), fog=False))
    pap = mat("p", (.50, .48, .44), .85, fog=False)
    ink = mat("i", (.03, .035, .05), .8, fog=False)
    blk = mat("k", (.010, .011, .014), .32, coat=.3, fog=False)
    gold = mat("g", (.80, .52, .24), .22, 1, fog=False)
    lea = mat("l", (.016, .013, .012), .5, bump=(240, .3), fog=False)
    box((-.17, .02, .006), (.34, .27, .012), lea, .004, (0, 0, .12))
    for i, s in enumerate((-1, 1)):
        box((-.17 + s * .076 * math.cos(.12), .02 + s * .076 * math.sin(.12), .016), (.146, .22, .010), pap, .002, (0, 0, .12))
    for j in range(11):
        ln = .10 if j % 4 != 3 else .06
        o = box((-.245 - (.105 - ln) / 2 + .002 * j, .098 - j * .016, .0213), (ln, .0012, .0004), ink, rot=(0, 0, .12))
    # Tablet: abstrakter Gebietsplan
    box((.20, .05, .006), (.20, .27, .009), blk, .004, (0, 0, -.16))
    root = bpy.data.objects.new("r", None)
    bpy.context.scene.collection.objects.link(root)
    root.location, root.rotation_euler = (.20, .05, .0112), (0, 0, -.16)
    pl = [box((0, 0, 0), (.182, .25, .0004), mat("s", emit=(.020, .036, .075), strength=1.2, fog=False))]
    st = mat("st", emit=(.16, .26, .46), strength=1.1, fog=False)
    rnd = R(4)
    for i in range(6):
        pl.append(box((0, -.10 + i * .04 + rnd.uniform(-.006, .006), .0004), (.182, .0022, .0002), st, rot=(0, 0, rnd.uniform(-.05, .05))))
        if i < 5:
            pl.append(box((-.07 + i * .036, 0, .0004), (.0020, .25, .0002), st))
    rt = mat("rt", emit=(1, .62, .26), strength=5, fog=False)
    path = [(-.07, -.10), (-.07, -.02), (.002, -.02), (.002, .06), (.038, .06), (.038, .10)]
    for (x0, y0), (x1, y1) in zip(path, path[1:]):
        pl.append(box(((x0 + x1) / 2, (y0 + y1) / 2, .0008), (abs(x1 - x0) + .003, abs(y1 - y0) + .003, .0002), rt))
    pl.append(cyl((.038, .10, .0009), .006, .0004, rt, seg=24))
    for o in pl:
        o.parent = root
    cyl((-.05, -.02, .027), .0045, .135, blk, (math.pi / 2, 0, .9), 24, bevel=.001)
    cyl((-.075, -.0, .027), .0048, .006, gold, (math.pi / 2, 0, .9), 24)
    cup = mat("cup", (.40, .38, .35), .35, fog=False)
    cyl((.03, .25, .04), .038, .08, cup, r2=.043, bevel=.002)
    cyl((.03, .25, .0805), .038, .001, mat("cof", (.02, .009, .004), .1, fog=False))
    k = area((.5, .6, .5), (0, 0, 0), (.4, .3), 9, (1, .76, .50))
    area((-.7, .2, .5), (0, 0, 0), (.3, .8), 5, COOL)
    cam = camera(45, 2.8)

    def up(t):
        k.location = lerp((.62, .50, .42), (.35, .75, .42), t)
        aim(k, (0, 0, 0))
        look(cam, lerp((-.18, -.46, .40), (.10, -.42, .46), t), lerp((-.10, .02, 0), (.10, .055, 0), t), roll=lerp(-.05, .05, t))
    return up


def _glassboard(x=0, y=2.2):
    """Leuchtende Glaswand mit abstrakter Skizze"""
    box((x, y + 1.6, 1.7), (9, .05, 4.4), mat("bk", emit=(.42, .58, .92), strength=.30, fog=False))
    mk = mat("mk", emit=(1, .72, .40), strength=3.2, fog=False)
    wh = mat("wm", emit=(.9, .95, 1), strength=1.9, fog=False)
    pts = [(-1.1, 1.15), (-.55, 1.35), (-.05, 1.42), (.45, 1.72), (1.0, 2.1)]
    for (a, b), (c, d) in zip(pts, pts[1:]):
        L = math.hypot(c - a, d - b)
        box((x + (a + c) / 2, y, (b + d) / 2), (L, .008, .016), mk, rot=(0, -math.atan2(d - b, c - a), 0))
    for a, b in pts:
        torus((x + a, y, b), .055, .007, wh, (math.pi / 2, 0, 0))
    fr = mat("fr2", (.01, .011, .014), .4)
    for z in (.75, 2.45):
        box((x, y, z), (3.1, .04, .04), fr)
    for s in (-1, 1):
        box((x + s * 1.55, y, 1.25), (.04, .04, 2.5), fr)


def coaching():
    reset(dict(color=(.03, .045, .08), start=8, end=40, max=.6))
    box((0, 0, -.05), (14, 14, .1), mat("f", (.02, .02, .024), .18, coat=.3))
    _glassboard()
    m = people_mats(.45)
    area((3.2, -.6, 2.4), (0, 1, 1.3), (.8, 1.6), 16, (1, .72, .44))
    area((-3.2, .2, 2.2), (0, 1, 1.3), (.6, 1.6), 14, COOL)
    human((.72, 1.25, 0), 1.05, 1.80, dict(la=.12, le=1.55, ls=.0, lt=-.5, ra=.15, re=1.3, rt=-.4, head=.15), True, m)
    st = {"o": []}
    cam = camera(42, 2.0)

    def up(t):
        clear(st["o"])
        g = .12 * math.sin(t * 5)
        st["o"] = human((-.62, 1.35, 0), -2.35, 1.86, dict(la=1.45 + g, le=.35 - g, ls=.15, ra=.1, re=1.1, rt=-.2, head=1.1 - .5 * ease(t)), False, m)
        look(cam, lerp((1.1, -3.1, 1.5), (.2, -3.0, 1.48), t), (0, 1.4, 1.40), 4.5)
    return up


def lead_support():
    """Teamleiter unterstützt: zwei Personen am leuchtenden Tablet"""
    rnd = R(31)
    reset(dict(color=(.02, .035, .07), start=10, end=60, max=.7))
    bokeh(110, (-13, 13), (12, 24), (-1, 7), rnd, 16, (.07, .22))
    box((0, 3, -.05), (30, 14, .1), mat("f", (.02, .02, .024), .2))
    m = people_mats(.5)
    area((2.6, 2.4, 2.4), (0, 0, 1.4), (.7, 1.8), 110, (1, .70, .42))
    area((-2.6, 2.0, 2.2), (0, 0, 1.4), (.6, 1.8), 80, COOL)
    human((-.27, .05, 0), .42, 1.84, dict(la=.55, le=1.15, ls=.0, lt=-.35, ra=.40, re=1.2, rt=-.2, nod=.42, head=.1, lean=.05), False, m)
    human((.30, .12, 0), -.42, 1.74, dict(ra=.55, re=1.0, rs=.05, rt=-.3, la=.1, le=.5, nod=.40, head=-.1, lean=.05), True, m)
    scr = mat("s", emit=(.62, .78, 1), strength=2.0, fog=False)
    box((0.0, -.42, 1.13), (.27, .19, .008), scr, rot=(.45, 0, 0))
    box((0.0, -.424, 1.124), (.29, .21, .010), mat("tb", (.01, .01, .012), .3), .004, (.45, 0, 0))
    area((0, -.42, 1.16), (0, -.05, 1.62), (.26, .18), 1.3, (.62, .78, 1))
    cam = camera(60, 1.8)

    def up(t):
        look(cam, lerp((-.95, -2.9, 1.52), (.45, -3.0, 1.50), t), (0, -.05, 1.40), 2.9)
    return up


def training():
    reset(dict(color=(.03, .045, .08), start=9, end=45, max=.6))
    box((0, 0, -.05), (16, 18, .1), mat("f", (.02, .02, .024), .2, coat=.2))
    box((0, 5.6, 1.9), (18, .1, 4.2), mat("w", (.03, .035, .05), .6))
    box((0, 5.5, 2.0), (4.6, .06, 2.4), mat("scr", emit=(.55, .70, 1.0), strength=1.5, fog=False))
    mk = mat("mk", emit=(1, .68, .34), strength=4, fog=False)
    for i in range(4):  # Stufen = Entwicklung, bewusst ohne Zahlen
        box((-1.4 + i * .95, 5.44, 1.15 + i * .20), (.72, .02, .26 + i * .40), mk if i == 3 else mat("st", emit=(.12, .2, .42), strength=1.2, fog=False))
    m = people_mats(.5)
    leg = mat("lg", (.01, .01, .012), .4)
    for r, y in enumerate((.6, 1.75)):
        for i in range(5):
            x = (i - 2) * .92 + r * .35
            chair(x, y - .05, math.pi, leg)
            if (r, i) in ((0, 4), (1, 0)):
                continue
            human((x, y, 0), math.pi, 1.68 + .04 * ((i * 3 + r) % 5), {**SEATED, "la": .3, "ra": .3, "head": .12 * ((i % 3) - 1), "z": -.395}, (i + r) % 3 == 1, m, res=.016)
    area((3.5, 4.6, 3.0), (0, 1, 1), (1, 1), 120, (1, .72, .44))
    area((0, 5.2, 2.0), (0, 0, .9), (4.4, 2.2), 110, (.6, .76, 1))
    st = {"o": []}
    cam = camera(36, 2.0)

    def up(t):
        clear(st["o"])
        g = math.sin(t * 6) * .15
        st["o"] = human((1.75, 4.4, 0), .35, 1.84, dict(la=.4, le=1.3 + g, lt=.2, ra=.75 + g, re=.8, rs=.45, head=-.1), False, m)
        look(cam, lerp((-1.5, -2.6, 1.72), (-.3, -2.2, 1.62), t), (.45, 3.4, 1.45), 6.4)
    return up


def _house(x, y, rnd, f=-1, lit=True):
    wall = mat("hw", rnd.choice([(.07, .075, .085), (.05, .055, .065), (.085, .08, .075)]), .8, bump=(12, .2))
    roof = mat("ro", (.012, .013, .017), .6)
    W, D, H = rnd.uniform(6.6, 8), 7, rnd.uniform(4.6, 5.4)
    X = x + f * D / 2
    box((X, y, H / 2), (D, W, H), wall)
    bm = bmesh.new()
    ov = .4
    v = [bm.verts.new(p) for p in ((X - D / 2 - ov, y - W / 2 - ov, H), (X + D / 2 + ov, y - W / 2 - ov, H), (X + D / 2 + ov, y + W / 2 + ov, H), (X - D / 2 - ov, y + W / 2 + ov, H), (X, y - W / 2 - ov, H + 2.6), (X, y + W / 2 + ov, H + 2.6))]
    for q in ((0, 1, 4), (2, 3, 5), (1, 2, 5, 4), (3, 0, 4, 5), (0, 3, 2, 1)):
        bm.faces.new([v[i] for i in q])
    me = bpy.data.meshes.new("roof")
    bm.to_mesh(me)
    bm.free()
    link("roof", me, roof)
    fx = x - f * .02
    on = mat("on", emit=(1, .58, .26), strength=3.2)
    off = mat("off", (.02, .03, .05), .1)
    fr = mat("wf", (.35, .35, .36), .6)
    for z in (1.5, 3.7):
        for dy in (-W * .28, W * .28):
            box((fx, y + dy, z), (.07, 1.30, 1.40), fr)
            box((fx - f * .03, y + dy, z), (.06, 1.16, 1.26), on if rnd.random() < .6 else off)
            box((fx - f * .05, y + dy, z), (.06, .05, 1.26), fr)
    box((fx, y, 1.08), (.08, 1.05, 2.16), mat("d", (.03, .02, .015), .4))
    box((fx - f * .5, y, 2.42), (1.1, 1.7, .10), roof)
    point((x - f * .7, y, 2.25), 38, WARM, .06)


def street():
    """Wohnstraße in der Dämmerung, Vertriebspartner unterwegs"""
    rnd = R(17)
    s = reset(dict(color=(.075, .085, .13), start=9, end=75, max=.92), (.035, .055, .11))
    box((0, 30, -.05), (7, 90, .1), mat("as", (.02, .022, .027), .3, bump=(30, .4), noise_rough=(1.1, .06, .45)))
    for sd in (-1, 1):
        box((sd * 4.6, 30, .02), (2.2, 90, .16), mat("sw", (.07, .072, .078), .55, bump=(10, .2), noise_rough=(1.5, .15, .6)))
        box((sd * 7.4, 30, .03), (3.6, 90, .1), mat("gr", (.010, .018, .010), .9, bump=(60, 1)))
        for i in range(6):
            _house(sd * 9.2, 3 + i * 10.5 + (3 if sd > 0 else 0), rnd, sd)
            hd = mat("hedge", (.010, .020, .012), .9, bump=(25, 1.0))
            box((sd * 6.0, 6.5 + i * 10.5 + (3 if sd > 0 else 0), .5), (.6, 5.2, 1.0), hd, .15)
    lamp = mat("lp", emit=(1, .70, .36), strength=40)
    pole = mat("po", (.012, .013, .016), .5)
    for i in range(5):
        x = 3.75 if i % 2 else -3.75
        cyl((x, 6 + i * 9, 2.4), .045, 4.8, pole, seg=16)
        ball((x * .93, 6 + i * 9, 4.75), .13, lamp, (1.6, 1, .6), 16)
        point((x * .9, 6 + i * 9, 4.5), 420, (1, .66, .34), .12)
    area((0, 60, 12), (0, 0, 1), (30, 8), 9000, (1, .55, .34))
    m = people_mats(.4)
    cam = camera(42, 2.0)
    st = {"o": []}

    def up(t):
        clear(st["o"])
        y = 5.0 + 2.0 * t
        st["o"] = human((-.45, y, 0), math.pi, 1.84, walk(.2 + 1.5 * t), False, m, bag=True) + human((.42, y + .25, 0), math.pi, 1.72, walk(.6 + 1.5 * t), True, m)
        look(cam, (lerp(.9, .3, t), -1.0 + 1.6 * t, 1.15), (0, 8, 1.45), y + .9 - 1.6 * t)
    return up


def doorstep():
    """Gespräch an der Haustür, Gegenlicht aus dem Flur"""
    reset(dict(color=(.03, .04, .07), start=8, end=40, max=.5), (.010, .016, .034))
    wall = mat("w", (.06, .064, .075), .8, bump=(20, .3))
    for x in (-3.05, 3.05):
        box((x, 0, 1.7), (5, .3, 3.4), wall)
    box((0, 0, 2.85), (1.12, .3, 1.1), wall)
    fr = mat("fr", (.012, .013, .016), .4)
    for x in (-.56, .56):
        box((x, -.12, 1.15), (.08, .12, 2.34), fr)
    box((0, -.12, 2.33), (1.2, .12, .08), fr)
    box((0, 1, -.04), (12, 9, .08), mat("st", (.07, .07, .075), .5, bump=(18, .3), noise_rough=(2, .15, .6)))
    box((0, -.75, .04), (2.3, 1.3, .12), mat("sp", (.10, .10, .105), .6, bump=(18, .2)), .01)
    box((0, 2.0, .02), (4, 4.2, .16), mat('ifl', (.06, .04, .025), .35, bump=(8, .1)))
    box((0, 4.2, 1.5), (4, .1, 3.2), mat("in", emit=(1, .70, .42), strength=1.5, fog=False))
    area((0, 3.2, 2.5), (0, 0, 1.0), (1.4, 1.2), 220, (1, .70, .42))
    box((.95, 3.0, .45), (.5, .8, .9), fr, .02)
    cyl((1.05, -.22, 1.95), .05, .22, fr)
    point((1.05, -.36, 1.80), 9, WARM, .04)
    point((1.05, -.36, 2.10), 9, WARM, .04)
    o = box((-.52 , .60, 1.15), (.05, 1.02, 2.26), mat("dr", (.028, .018, .012), .4))
    m = people_mats(.5)
    area((-3.6, -2.4, 2.8), (0, -.7, 1.3), (.8, 1.6), 55, COOL)
    st = {"o": []}
    cam = camera(45, 2.0)

    def up(t):
        clear(st["o"])
        g = math.sin(t * 5.5) * .16
        st["o"] = human((-.30, -1.05, .10), math.pi - .25, 1.84, dict(la=.15, le=1.15, lt=-.3, ra=.45 + g * .5, re=1.0 + g, rs=.25, head=.05), False, m) + \
            human((.16, .18, .10), -.15, 1.74, dict(la=.05, le=.25, ra=.1, re=.4, nod=.06 + g * .2), True, m)
        look(cam, lerp((1.55, -4.3, 1.50), (.85, -4.0, 1.50), t), (-.02, -.5, 1.28), 3.7)
    return up


def rooftop():
    """Hero-Shot: Team auf dem Dach vor der Stadt zur blauen Stunde"""
    rnd = R(41)
    reset(dict(color=(.42, .22, .13), start=50, end=520, max=.94), (.030, .045, .095))
    nt = bpy.context.scene.world.node_tree
    tc, sp, rp = nt.nodes.new("ShaderNodeTexCoord"), nt.nodes.new("ShaderNodeSeparateXYZ"), nt.nodes.new("ShaderNodeValToRGB")
    bg = nt.nodes["Background"]
    e = rp.color_ramp.elements
    e[0].position, e[0].color = 0.0, (.62, .30, .15, 1)
    e[1].position, e[1].color = .55, (.012, .024, .062, 1)
    q = rp.color_ramp.elements.new(.12)
    q.color = (.26, .16, .16, 1)
    q = rp.color_ramp.elements.new(.27)
    q.color = (.055, .070, .135, 1)
    nt.links.new(tc.outputs["Generated"], sp.inputs[0])
    nt.links.new(sp.outputs[2], rp.inputs[0])
    nt.links.new(rp.outputs[0], bg.inputs[0])
    wm = window_mats(1.1)
    body = mat("body", (.014, .018, .028), .4)
    for y, n, sp_, a, b in [(90, 11, 260, 25, 52), (160, 15, 460, 35, 85), (270, 19, 760, 45, 120)]:
        for i in range(n):
            tower((i - (n - 1) / 2) * sp_ / n + rnd.uniform(-4, 4), y + rnd.uniform(-10, 10), rnd.uniform(11, 19), 14, rnd.uniform(a, b), rnd, .24, base=-45, wmats=wm, body=body)
    box((0, -2, -.1), (40, 12, .2), mat("rf", (.02, .022, .027), .3, bump=(12, .2), noise_rough=(.9, .05, .5)))
    box((0, 3.8, .25), (40, .25, .5), mat("pa", (.02, .022, .028), .6))
    m = people_mats(.45)
    ps = [(-2.0, .25, 1.78, False, .08, .3), (-1.22, .0, 1.70, True, -.1, .1), (-.42, .12, 1.88, False, .0, .0), (.42, -.05, 1.80, False, .12, .1), (1.20, .1, 1.68, True, -.12, .2), (2.0, .3, 1.83, False, -.1, .3)]
    for i, (x, y, h, w, f, d) in enumerate(ps):
        human((x, y + 1.0, 0), math.pi + f, h, dict(lh=.03, rh=-.03, ls=.16, rs=.16, la=.05, ra=.0, le=.2 if i % 2 else 1.3, re=.22, lt=-.4 if not i % 2 else 0, head=.2 * ((i % 3) - 1)), w, m)
    area((0, 30, 6), (0, 0, 1), (24, 8), 5200, (1, .55, .30))
    cam = camera(36, 2.8)

    def up(t):
        look(cam, lerp((-1.3, -5.6, .85), (.5, -4.9, 1.35), t), (0, 1.6, lerp(1.55, 1.45, t)), 6.4)
    return up


def stairs():
    """Aufstieg ins Licht"""
    reset(dict(color=(.13, .080, .050), start=4, end=26, max=.8), (.004, .006, .012))
    st_m = mat("s", (.05, .053, .062), .32, bump=(14, .12), noise_rough=(2, .12, .45))
    N = 22
    for i in range(N):
        box((0, i * .34, i * .17 - .4), (4.2, .36, .97), st_m, .006)
    wall = mat("w", (.014, .017, .025), .6, bump=(6, .1))
    for s in (-1, 1):
        box((s * 2.2, 4, 3), (.2, 14, 9), wall)
        box((s * 2.08, 3.6, 2.75), (.03, 8.4, .035), mat("hl", emit=(1, .62, .32), strength=5), rot=(math.atan(.5), 0, 0))
    box((0, 9.5, 5.6), (4.2, .05, 6), mat("lt", emit=(1, .76, .50), strength=3.2, fog=False))
    area((0, 9, 6), (0, 1, 1.5), (4, 4), 900, (1, .72, .44))
    m = people_mats(.4)
    ob = {"o": []}
    cam = camera(36, 2.2)

    def up(t):
        clear(ob["o"])
        u = 1.2 + 4.0 * t
        ob["o"] = []
        for x, d, h, w, p in ((-.5, 0, 1.84, False, 0), (.55, -1.1, 1.72, True, 1.0)):
            q = max(0, u + d) + 1.6
            k = math.floor(q)
            f = ease(q - k)
            lead, swing = 1.05, f
            po = dict(lean=.12, la=.3, ra=.3, le=.6, re=.6)
            A = dict(h=lerp(.0, 0.75, math.sin(f * math.pi / 2)), k=lerp(.1, .85, math.sin(f * math.pi)) + .35 * f)
            B = dict(h=lerp(.55, -.12, f), k=lerp(.65, .12, f))
            a, b = (A, B) if k % 2 else (B, A)
            po.update(lh=a["h"], lk=a["k"], rh=b["h"], rk=b["k"], la=.35 * (b["h"] - .2), ra=.35 * (a["h"] - .2))
            pos = q * .34
            ob["o"] += human((x, pos, q * .17 + .02), math.pi, h, po, w, m, bag=x < 0)
        look(cam, lerp((.7, -3.6, 1.0), (.2, -2.6, 1.7), t), lerp((0, 2.2, 1.9), (0, 3.2, 2.7), t), 5.0)
    return up


def dawn():
    """Drohnenflug über der Stadt zum Sonnenaufgang"""
    rnd = R(55)
    reset(dict(color=(.44, .235, .16), start=90, end=760, max=.95), (.06, .07, .12))
    nt = bpy.context.scene.world.node_tree
    tc, sp, rp = nt.nodes.new("ShaderNodeTexCoord"), nt.nodes.new("ShaderNodeSeparateXYZ"), nt.nodes.new("ShaderNodeValToRGB")
    e = rp.color_ramp.elements
    e[0].position, e[0].color = 0.0, (1.0, .50, .24, 1)
    e[1].position, e[1].color = .60, (.018, .034, .085, 1)
    q = rp.color_ramp.elements.new(.10)
    q.color = (.55, .30, .22, 1)
    q = rp.color_ramp.elements.new(.28)
    q.color = (.10, .11, .19, 1)
    nt.links.new(tc.outputs["Generated"], sp.inputs[0])
    nt.links.new(sp.outputs[2], rp.inputs[0])
    nt.links.new(rp.outputs[0], nt.nodes["Background"].inputs[0])
    wm = window_mats(.9)
    body = mat("body", (.020, .025, .038), .28, .2)
    _skyline(rnd, [(70, 9, 330, 22, 48), (130, 11, 420, 30, 78), (200, 13, 520, 40, 115), (300, 15, 700, 50, 160), (420, 17, 900, 60, 170)], wm, body, .2)
    box((0, 300, -1), (1600, 1000, 2), mat("g", (.02, .022, .03), .4))
    ball((60, 900, 96), 20, mat("sun", emit=(1, .66, .36), strength=22, fog=False))
    l = bpy.data.lights.new("s", "SUN")
    l.energy, l.color, l.angle = 3.5, (1, .58, .32), .04
    o = bpy.data.objects.new("s", l)
    bpy.context.scene.collection.objects.link(o)
    o.location = (36, 900, 70)
    aim(o, (0, 0, 0))
    cam = camera(28, 5.6)

    def up(t):
        look(cam, lerp((-16, -70, 74), (6, -22, 86), t), lerp((10, 200, 62), (20, 240, 62), t), 200)
    return up


# Name -> (Funktion, Sekunden, Stützbilder pro Sekunde)
SHOTS = {
    "city_night": (city_night, 6.0, 4), "city_rain": (city_rain, 4.5, 8),
    "suit": (suit, 3.2, 4), "shoes": (shoes, 2.6, 8), "key": (key, 2.6, 4), "door": (door, 3.2, 8), "team_walk": (team_walk, 3.6, 8),
    "meeting": (meeting, 4.0, 4), "prep": (prep, 3.4, 4), "coaching": (coaching, 3.6, 4), "street": (street, 4.0, 8), "team_track": (team_track, 3.6, 8),
    "doorstep": (doorstep, 4.4, 4), "lead_support": (lead_support, 4.0, 4), "training": (training, 4.4, 4),
    "stairs": (stairs, 4.0, 8), "rooftop": (rooftop, 5.4, 4), "dawn": (dawn, 4.6, 4),
}
