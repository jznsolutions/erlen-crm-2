"""Bausteine für die 3D-Platzhalter: Materialien mit Distanznebel, Licht, Kamera, Silhouetten."""
import bpy, bmesh, math, random
from mathutils import Vector, Matrix

NAVY = (0.010, 0.016, 0.030)
GOLD = (1.0, 0.62, 0.27)
WARM = (1.0, 0.55, 0.24)
COOL = (0.30, 0.48, 0.85)

FOG = {"color": (0.02, 0.035, 0.07), "start": 5.0, "end": 60.0, "max": 0.9}


def reset(fog=None, world=(0.004, 0.007, 0.015)):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    c = s.cycles
    c.samples = 24
    c.use_adaptive_sampling = True
    c.adaptive_threshold = 0.05
    c.use_denoising = True
    c.max_bounces = 5
    c.diffuse_bounces = 2
    c.glossy_bounces = 3
    c.transmission_bounces = 3
    c.sample_clamp_indirect = 3
    c.caustics_reflective = c.caustics_refractive = False
    s.render.use_persistent_data = True
    s.view_settings.view_transform = "AgX"
    s.view_settings.look = "AgX - Medium High Contrast"
    w = bpy.data.worlds.new("w")
    s.world = w
    w.use_nodes = True
    nt = w.node_tree
    bg = nt.nodes.get("Background") or nt.nodes.new("ShaderNodeBackground")
    out = nt.nodes.get("World Output") or nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(bg.outputs[0], out.inputs[0])
    bg.inputs[0].default_value = (*world, 1)
    bg.inputs[1].default_value = 1
    if fog:
        FOG.update(fog)
    return s


def mat(name, color=(0.02, 0.02, 0.02), rough=0.5, metal=0.0, emit=None, strength=1.0,
        bump=None, noise_rough=None, fog=True, coat=0.0, image=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    N, L = nt.nodes.new, nt.links.new
    out = N("ShaderNodeOutputMaterial")
    if emit:
        sh = N("ShaderNodeEmission")
        sh.inputs[0].default_value = (*emit, 1)
        sh.inputs[1].default_value = strength
    else:
        sh = N("ShaderNodeBsdfPrincipled")
        sh.inputs["Base Color"].default_value = (*color, 1)
        sh.inputs["Roughness"].default_value = rough
        sh.inputs["Metallic"].default_value = metal
        sh.inputs["Coat Weight"].default_value = coat
        tc = N("ShaderNodeTexCoord")
        if bump:  # (scale, strength)
            n = N("ShaderNodeTexNoise")
            n.inputs["Scale"].default_value = bump[0]
            n.inputs["Detail"].default_value = 6
            b = N("ShaderNodeBump")
            b.inputs["Strength"].default_value = bump[1]
            b.inputs["Distance"].default_value = 0.01
            L(tc.outputs["Object"], n.inputs["Vector"])
            L(n.outputs[0], b.inputs["Height"])
            L(b.outputs[0], sh.inputs["Normal"])
        if noise_rough:  # (scale, lo, hi): Pfützen / Schlieren
            n = N("ShaderNodeTexNoise")
            n.inputs["Scale"].default_value = noise_rough[0]
            r = N("ShaderNodeMapRange")
            r.inputs[1].default_value, r.inputs[2].default_value = 0.42, 0.6
            r.inputs[3].default_value, r.inputs[4].default_value = noise_rough[1], noise_rough[2]
            L(tc.outputs["Object"], n.inputs["Vector"])
            L(n.outputs[0], r.inputs[0])
            L(r.outputs[0], sh.inputs["Roughness"])
    last = sh.outputs[0]
    if fog:  # Distanznebel direkt im Material – rauschfrei und schnell
        cam = N("ShaderNodeCameraData")
        r = N("ShaderNodeMapRange")
        r.inputs[1].default_value, r.inputs[2].default_value = FOG["start"], FOG["end"]
        r.inputs[4].default_value = FOG["max"]
        lp = N("ShaderNodeLightPath")
        mul = N("ShaderNodeMath")
        mul.operation = "MULTIPLY"
        e = N("ShaderNodeEmission")
        e.inputs[0].default_value = (*FOG["color"], 1)
        mix = N("ShaderNodeMixShader")
        L(cam.outputs["View Distance"], r.inputs[0])
        L(r.outputs[0], mul.inputs[0])
        L(lp.outputs["Is Camera Ray"], mul.inputs[1])
        L(mul.outputs[0], mix.inputs[0])
        L(last, mix.inputs[1])
        L(e.outputs[0], mix.inputs[2])
        last = mix.outputs[0]
    L(last, out.inputs[0])
    return m


def link(name, mesh, m=None, smooth=False):
    o = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(o)
    if m:
        mesh.materials.append(m)
    if smooth:
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    return o


def box(loc, size, m, bevel=0.0, rot=(0, 0, 0), name="box"):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = link(name, me, m)
    o.location, o.rotation_euler = loc, rot
    if bevel:
        b = o.modifiers.new("b", "BEVEL")
        b.width, b.segments = bevel, 4
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    return o


def cyl(loc, r, h, m, rot=(0, 0, 0), seg=48, r2=None, bevel=0.0):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=h)
    me = bpy.data.meshes.new("cyl")
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = len(p.vertices) == 4
    o = link("cyl", me, m)
    o.location, o.rotation_euler = loc, rot
    if bevel:
        b = o.modifiers.new("b", "BEVEL")
        b.width, b.segments = bevel, 3
    return o


def ball(loc, r, m, scale=(1, 1, 1), seg=32):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg // 2, radius=r)
    bmesh.ops.scale(bm, vec=scale, verts=bm.verts)
    me = bpy.data.meshes.new("ball")
    bm.to_mesh(me)
    bm.free()
    o = link("ball", me, m, True)
    o.location = loc
    return o


def torus(loc, R, r, m, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_torus_add(location=loc, rotation=rot, major_radius=R, minor_radius=r,
                                     major_segments=64, minor_segments=16)
    o = bpy.context.object
    o.data.materials.append(m)
    o.data.polygons.foreach_set("use_smooth", [True] * len(o.data.polygons))
    return o


def area(loc, target, size, power, color=(1, 1, 1), visible=False):
    l = bpy.data.lights.new("a", "AREA")
    l.shape = "RECTANGLE"
    l.size, l.size_y = size
    l.energy, l.color = power, color
    o = bpy.data.objects.new("a", l)
    bpy.context.scene.collection.objects.link(o)
    o.location = loc
    aim(o, target)
    o.visible_camera = visible
    return o


def point(loc, power, color=WARM, radius=0.05):
    l = bpy.data.lights.new("p", "POINT")
    l.energy, l.color, l.shadow_soft_size = power, color, radius
    o = bpy.data.objects.new("p", l)
    bpy.context.scene.collection.objects.link(o)
    o.location = loc
    return o


def aim(o, target, roll=0.0):
    d = Vector(target) - Vector(o.location)
    o.rotation_euler = (d.to_track_quat("-Z", "Y").to_matrix() @ Matrix.Rotation(roll, 3, "Z")).to_euler()


def camera(lens=35, fstop=2.0):
    c = bpy.data.cameras.new("c")
    c.lens, c.sensor_width = lens, 36
    c.dof.use_dof = True
    c.dof.aperture_fstop = fstop
    c.dof.aperture_blades = 0
    c.clip_start, c.clip_end = 0.005, 2000
    o = bpy.data.objects.new("c", c)
    bpy.context.scene.collection.objects.link(o)
    bpy.context.scene.camera = o
    return o


def look(cam, loc, target, focus=None, roll=0.0):
    cam.location = loc
    aim(cam, target, roll)
    cam.data.dof.focus_distance = focus if focus else (Vector(target) - Vector(loc)).length


def lerp(a, b, t):
    if isinstance(a, (int, float)):
        return a + (b - a) * t
    return tuple(x + (y - x) * t for x, y in zip(a, b))


def ease(t):
    t = max(0, min(1, t))
    return t * t * (3 - 2 * t)


# ---------- Silhouetten --------------------------------------------------------------

def _capsule(bm, a, b, r1, r2, flat=1.0, seg=14):
    a, b = Vector(a), Vector(b)
    d = b - a
    q = d.to_track_quat("Z", "Y").to_matrix().to_4x4() if d.length > 1e-5 else Matrix()
    rings = []
    n = 5
    prof = [(-r1 * math.cos(i / n * math.pi / 2), r1 * math.sin(i / n * math.pi / 2)) for i in range(1, n + 1)]
    prof += [(d.length + r2 * math.sin(i / n * math.pi / 2), r2 * math.cos(i / n * math.pi / 2)) for i in range(0, n)]
    M = Matrix.Translation(a) @ q
    for z, r in prof:
        rings.append([bm.verts.new(M @ Vector((r * math.cos(k / seg * math.tau), r * flat * math.sin(k / seg * math.tau), z)))
                      for k in range(seg)])
    _skin(bm, rings)


def _skin(bm, rings):
    seg = len(rings[0])
    for r0, r1 in zip(rings, rings[1:]):
        for k in range(seg):
            bm.faces.new((r0[k], r0[(k + 1) % seg], r1[(k + 1) % seg], r1[k]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])


def _loft(bm, sections, seg=28, sq=2.6):
    """sections: (z, cx, cy, halbe Breite, halbe Tiefe) – Superellipse für Sakko-Form"""
    rings = []
    for z, cx, cy, w, d in sections:
        ring = []
        for k in range(seg):
            a = k / seg * math.tau
            c, s = math.cos(a), math.sin(a)
            ring.append(bm.verts.new((cx + w * math.copysign(abs(c) ** (2 / sq), c),
                                      cy + d * math.copysign(abs(s) ** (2 / sq), s), z)))
        rings.append(ring)
    _skin(bm, rings)


def _ell(bm, c, s, rot=None):
    r = bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=12, radius=1)
    M = Matrix.Translation(Vector(c)) @ (rot or Matrix()) @ Matrix.Diagonal((*s, 1))
    bmesh.ops.transform(bm, matrix=M, verts=r["verts"])


def _limb(p, L1, L2, a, b, side=0.0, turn=0.0):
    """Gelenkkette in der YZ-Ebene (vorn = -Y). a: Oberglied nach vorn, b: Beugung."""
    def d(ang, L):
        v = Vector((0, -math.sin(ang) * L, -math.cos(ang) * L))
        v = Matrix.Rotation(side, 3, "Y") @ v
        return Matrix.Rotation(turn, 3, "Z") @ v
    j = Vector(p) + d(a, L1)
    return j, j + d(a + b, L2)


def human(loc, facing=0.0, h=1.8, pose=None, woman=False, mats=None, bag=False, res=0.014):
    """facing: Drehung um Z (0 = Blick nach -Y). pose: Gelenkwinkel in rad."""
    P = dict(lh=0, lk=0, rh=0, rk=0, la=0.08, le=0.25, ra=0.08, re=0.25, ls=0.09, rs=0.09,
             lt=0, rt=0, lean=0.0, sit=False, head=0.0, nod=0.0, z=None)
    P.update(pose or {})
    cloth, skin, hair = mats
    k = 0.92 if woman else 1.0
    hip = 0.92
    bm, bs, bh = bmesh.new(), bmesh.new(), bmesh.new()
    feet = []
    for s, ha, kb in ((1, P["lh"], P["lk"]), (-1, P["rh"], P["rk"])):
        top = (0.088 * s * k, 0, hip)
        kn, an = _limb(top, 0.44, 0.42, ha, -kb, side=-0.02 * s)
        _capsule(bm, top, kn, 0.093 * k, 0.066 * k)
        _capsule(bm, kn, an, 0.066 * k, 0.056 * k)
        pitch = min(0, (ha - kb)) * 0.8 if not P["sit"] else 0
        R = Matrix.Rotation(-pitch, 4, "X")
        _ell(bm, an + (R @ Vector((0, -0.065, -0.035))), (0.046, 0.142, 0.042), R)
        feet.append(an.z - 0.07)
    lean = P["lean"]
    def T(z, x=0, y=0):  # Oberkörperneigung nach vorn um die Hüfte
        dz = z - hip
        return Vector((x, y - math.sin(lean) * dz, hip + math.cos(lean) * dz))
    secs = [(0.80 if not P["sit"] else 0.88, .185, .125), (0.92, .180, .125), (1.06, .160 if not woman else .138, .112),
            (1.20, .178 if not woman else .155, .118), (1.32, .192, .120), (1.39, .190, .108), (1.435, .165, .092), (1.475, .105, .072), (1.51, .062, .056)]
    _loft(bm, [(T(z).z, 0, T(z).y, w * k, d) for z, w, d in secs])
    hands = []
    for s, a, e, sd, t in ((1, P["la"], P["le"], P["ls"], P["lt"]), (-1, P["ra"], P["re"], P["rs"], P["rt"])):
        sh = T(1.385, 0.186 * s * k)
        el, wr = _limb(sh, 0.29, 0.26, a + lean, e, side=-sd * s, turn=t * s)
        _capsule(bm, sh, el, 0.060 * k, 0.050 * k)
        _capsule(bm, el, wr, 0.050 * k, 0.038 * k)
        hd = (wr - el).normalized()
        _capsule(bs, wr, wr + hd * 0.085, 0.030, 0.026, 0.6)
        _capsule(bs, wr + hd * 0.08, wr + hd * 0.16, 0.026, 0.014, 0.5)
        hands.append(wr + hd * 0.1)
    nk = T(1.47)
    hc = T(1.655) + Vector((0, -0.02, 0))
    R = Matrix.Rotation(P["head"], 4, "Z") @ Matrix.Rotation(P["nod"], 4, "X")
    _capsule(bs, nk, hc + Vector((0, 0.01, -0.06)), 0.056 * k, 0.050 * k)
    _ell(bs, hc, (0.076, 0.094, 0.108), R)
    _ell(bs, hc + R @ Vector((0, -0.035, -0.055)), (0.050, 0.055, 0.060), R)
    _ell(bs, hc + R @ Vector((0, -0.094, -0.012)), (0.012, 0.016, 0.022), R)
    for s in (1, -1):
        _ell(bs, hc + R @ Vector((0.073 * s, 0.008, -0.01)), (0.010, 0.020, 0.030), R)
    _ell(bh, hc + R @ Vector((0, 0.020, 0.030)), (0.086, 0.098, 0.096), R)
    if not woman:
        _ell(bh, hc + R @ Vector((0.012, -0.030, 0.085)), (0.066, 0.066, 0.040), R)
    if woman:
        _ell(bh, hc + R @ Vector((0, 0.045, -0.06)), (0.098, 0.066, 0.125), R)
        _ell(bh, hc + R @ Vector((0, 0.065, -0.15)), (0.078, 0.040, 0.110), R)
    ground = min(feet) if P["z"] is None else -P["z"]
    M = Matrix.Translation(loc) @ Matrix.Rotation(facing, 4, "Z") @ Matrix.Scale(h / 1.8, 4) @ Matrix.Translation((0, 0, -ground))
    objs = []
    for b, m, v in ((bm, cloth, res), (bs, skin, res * 0.7), (bh, hair, res)):
        me = bpy.data.meshes.new("human")
        b.to_mesh(me)
        b.free()
        o = link("human", me, m)
        o.matrix_world = M
        r = o.modifiers.new("r", "REMESH")
        r.mode, r.voxel_size, r.use_smooth_shade = "VOXEL", v, True
        sm = o.modifiers.new("s", "SMOOTH")
        sm.factor, sm.iterations = 0.5, 9 if m is cloth else 4
        objs.append(o)
    if bag:
        p = M @ hands[1]
        o = box(p + Vector((0, 0, -0.17)), (0.06, 0.40, 0.29), cloth, 0.02, (0, 0, facing))
        objs.append(o)
    return objs


def walk(ph, amp=1.0):
    """Gehzyklus. ph in Zyklen."""
    s = math.sin(ph * math.tau)
    c = math.cos(ph * math.tau)
    return dict(lh=0.42 * s * amp, rh=-0.42 * s * amp,
                lk=(0.12 + 0.75 * max(0, c)) * amp, rk=(0.12 + 0.75 * max(0, -c)) * amp,
                la=-0.36 * s * amp, ra=0.36 * s * amp, le=0.35, re=0.35, lean=0.04)


SEATED = dict(lh=1.5, rh=1.45, lk=1.5, rk=1.5, sit=True, la=0.75, ra=0.7, le=0.75, re=0.85, lean=0.10, z=-0.40)


def clear(objs):
    for o in objs:
        me = o.data
        bpy.data.objects.remove(o, do_unlink=True)
        if isinstance(me, bpy.types.Mesh) and me.users == 0:
            bpy.data.meshes.remove(me)


def people_mats(rim=0.55):
    return (mat("cloth", (0.012, 0.016, 0.028), rim, bump=(180, 0.15)),
            mat("skin", (0.055, 0.028, 0.018), 0.6), mat("hair", (0.012, 0.009, 0.007), 0.4))


# ---------- Architektur ---------------------------------------------------------------

def tower(x, y, w, d, h, rnd, lit=0.32, base=0.0, warm=0.65, wmats=None, body=None, cell=(1.6, 3.2)):
    """Hochhaus mit echten Fensterflächen (nur die Seite zur Kamera und die Flanken)."""
    box((x, y, base + h / 2), (w, d, h), body)
    nx, nz = max(2, int(w / cell[0])), int(h / cell[1])
    ny = max(2, int(d / cell[0]))
    buckets = [bmesh.new() for _ in wmats]
    def quad(bm, a, b, c, e):
        bm.faces.new([bm.verts.new(v) for v in (a, b, c, e)])
    for k in range(1, nz):
        z0 = base + k * h / nz + 0.7
        z1 = z0 + h / nz * 0.52
        floor_lit = lit * (2.2 if rnd.random() < 0.13 else 0.8)
        for i in range(nx):
            if rnd.random() < floor_lit:
                bm = buckets[rnd.randrange(len(wmats))]
                x0 = x - w / 2 + (i + 0.12) * w / nx
                x1 = x0 + w / nx * 0.76
                quad(bm, (x0, y - d / 2 - 0.05, z0), (x1, y - d / 2 - 0.05, z0), (x1, y - d / 2 - 0.05, z1), (x0, y - d / 2 - 0.05, z1))
        for sx in (-1, 1):
            for i in range(ny):
                if rnd.random() < floor_lit:
                    bm = buckets[rnd.randrange(len(wmats))]
                    y0 = y - d / 2 + (i + 0.12) * d / ny
                    y1 = y0 + d / ny * 0.76
                    X = x + sx * (w / 2 + 0.05)
                    quad(bm, (X, y0, z0), (X, y1, z0), (X, y1, z1), (X, y0, z1))
    for bm, m in zip(buckets, wmats):
        me = bpy.data.meshes.new("win")
        bm.to_mesh(me)
        bm.free()
        link("win", me, m)


def window_mats(k=1.0):
    return [mat("w1", emit=(1, .62, .30), strength=2.6 * k), mat("w2", emit=(1, .72, .45), strength=1.2 * k),
            mat("w3", emit=(.65, .80, 1), strength=1.3 * k), mat("w4", emit=(1, .52, .22), strength=0.6 * k)]


def bokeh(n, xr, yr, zr, rnd, k=8.0, r=(0.05, 0.12)):
    ms = [mat("b1", emit=(1, .55, .2), strength=k, fog=False), mat("b2", emit=(1, .75, .5), strength=k * .7, fog=False),
          mat("b3", emit=(.45, .65, 1), strength=k * .6, fog=False), mat("b4", emit=(1, .25, .12), strength=k * .5, fog=False)]
    for _ in range(n):
        ball((rnd.uniform(*xr), rnd.uniform(*yr), rnd.uniform(*zr)), rnd.uniform(*r), rnd.choice(ms), seg=10)


def sky(stops, k=1.0):
    """Himmelsverlauf: [(Höhe 0..1, Farbe), ...]"""
    nt = bpy.context.scene.world.node_tree
    tc, sp, rp = nt.nodes.new("ShaderNodeTexCoord"), nt.nodes.new("ShaderNodeSeparateXYZ"), nt.nodes.new("ShaderNodeValToRGB")
    e = rp.color_ramp.elements
    e[0].position, e[0].color = stops[0][0], (*[c * k for c in stops[0][1]], 1)
    e[1].position, e[1].color = stops[-1][0], (*[c * k for c in stops[-1][1]], 1)
    for p, c in stops[1:-1]:
        e.new(p).color = (*[v * k for v in c], 1)
    nt.links.new(tc.outputs["Generated"], sp.inputs[0])
    nt.links.new(sp.outputs[2], rp.inputs[0])
    nt.links.new(rp.outputs[0], nt.nodes["Background"].inputs[0])
