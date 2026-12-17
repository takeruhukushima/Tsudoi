# MAGI
# Tsudoi ヒーロー用ジオラマ（ブロックアウト版）を Blender で手続き生成し、GLB に書き出す。
#   pnpm diorama
#   （= /Applications/Blender.app/Contents/MacOS/Blender -b -P blender/build_diorama.py）
#
# 方針（docs: README「ジオラマ」）
# - 参照: public/hero-diorama.jpeg。ドールハウス型（床＋奥の2面の壁）、正投影カメラ、アイソメトリック
# - 象徴オブジェクトは hotspot_* という名前の 1 オブジェクトにまとめる（Three.js の Raycaster が名前で行き先を引く）
# - 青い蝶は hotspot_butterfly の一匹だけ
# - 実物大のモノだけ。小人用の椅子・机は置かない
# - ネオン発光は使わない（Emission なし）。光は Three.js 側で「夕方の自然光＋ランプ」を半々で当てる
# - ライトは書き出さない。カメラ（camera_iso）は書き出す
# これはブロックアウト（形と配置の叩き台）。質感を上げるときは同じオブジェクト名のまま作り込み、
# テクスチャはベイクして 1024px 程度に抑える。
import math
import os

import bpy
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "public", "models", "diorama.glb")

# ------------------------------------------------------------------ helpers

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
MATS = {}


def mat(name, rgb, rough=0.7, metal=0.0):
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    MATS[name] = m
    return m


WOOD = lambda: mat("wood", (0.36, 0.22, 0.12), 0.8)
WOOD_DARK = lambda: mat("wood_dark", (0.22, 0.13, 0.07), 0.85)
WOOD_LIGHT = lambda: mat("wood_light", (0.55, 0.38, 0.22), 0.75)
PLASTER = lambda: mat("plaster", (0.42, 0.42, 0.40), 0.95)
PAPER = lambda: mat("paper", (0.86, 0.82, 0.72), 0.9)
BRASS = lambda: mat("brass", (0.72, 0.52, 0.22), 0.35, 1.0)
CORK = lambda: mat("cork", (0.55, 0.38, 0.22), 1.0)
MOSS = lambda: mat("moss", (0.22, 0.32, 0.12), 1.0)
DARK = lambda: mat("dark", (0.05, 0.05, 0.06), 0.5)
WHITE = lambda: mat("robot_white", (0.85, 0.85, 0.83), 0.4)
BLUE = lambda: mat("butterfly_blue", (0.18, 0.45, 0.85), 0.4)
RUG = lambda: mat("rug", (0.20, 0.32, 0.50), 1.0)


def box(name, size, loc, m, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    o.data.materials.append(m)
    return o


def cyl(name, r, depth, loc, m, rot=(0, 0, 0), verts=24):
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=depth, location=loc, rotation=rot, vertices=verts)
    o = bpy.context.object
    o.name = name
    o.data.materials.append(m)
    return o


def cone(name, r1, r2, depth, loc, m, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cone_add(radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot, vertices=24)
    o = bpy.context.object
    o.name = name
    o.data.materials.append(m)
    return o


def sphere(name, r, loc, m, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=loc, segments=20, ring_count=10)
    o = bpy.context.object
    o.name = name
    o.scale = scale
    bpy.ops.object.transform_apply(scale=True)
    o.data.materials.append(m)
    return o


def join(name, parts):
    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    o = bpy.context.object
    o.name = name
    # 原点をバウンディングボックス中心へ（ホバー拡大・ラベル位置が自然になる）
    bpy.ops.object.origin_set(type="ORIGIN_GEOMETRY", center="BOUNDS")
    return o


# ------------------------------------------------------------------ room (Blender は Z-up)
# 床 x∈[-3,3], y∈[-2.5,2.5]。奥の壁は x=-3（左奥）と y=+2.5（右奥）。カメラは手前右上 (+x,-y,+z)
H_DESK = 1.0
room = [
    box("floor", (6.2, 5.2, 0.2), (0, 0, -0.1), WOOD_DARK()),
    box("wall_left", (0.2, 5.2, 3.4), (-3.1, 0, 1.6), PLASTER()),
    box("wall_back", (6.2, 0.2, 3.4), (0, 2.6, 1.6), PLASTER()),
    box("frame_left_top", (0.32, 5.4, 0.25), (-3.1, 0, 3.35), WOOD()),
    box("frame_back_top", (6.4, 0.32, 0.25), (0, 2.6, 3.35), WOOD()),
    box("frame_corner", (0.3, 0.3, 3.6), (-3.1, 2.6, 1.7), WOOD()),
    box("frame_left_post", (0.3, 0.3, 3.6), (-3.1, -2.6, 1.7), WOOD()),
    box("frame_back_post", (0.3, 0.3, 3.6), (3.1, 2.6, 1.7), WOOD()),
    box("moss_1", (0.25, 2.2, 0.12), (-3.0, 0.2, 3.5), MOSS()),
    box("moss_2", (2.6, 0.25, 0.12), (0.8, 2.5, 3.5), MOSS()),
]
join("room", room)

# 机（L 字）：奥の壁沿いの長い天板＋右側の袖
desk = [
    box("desk_top", (4.4, 1.3, 0.12), (-0.8, 1.85, H_DESK), WOOD_LIGHT()),
    box("desk_wing", (1.4, 2.2, 0.12), (2.3, 1.3, H_DESK - 0.1), WOOD_LIGHT()),
    box("desk_shelf", (4.0, 1.1, 0.08), (-0.8, 1.85, 0.45), WOOD()),
    box("desk_side_l", (0.1, 1.3, 1.0), (-2.95, 1.85, 0.5), WOOD()),
    box("desk_side_m", (0.1, 1.3, 1.0), (1.4, 1.85, 0.5), WOOD()),
    box("wing_side", (0.1, 2.2, 0.9), (2.95, 1.3, 0.45), WOOD()),
    box("wing_shelf", (1.3, 2.0, 0.08), (2.3, 1.3, 0.4), WOOD()),
    box("rug_mat", (2.6, 1.6, 0.02), (0.2, -0.6, 0.01), RUG()),
]
join("desk", desk)

top = H_DESK + 0.06

# モニタ・キーボード（行き先なし）
props = [
    box("monitor", (1.5, 0.06, 0.85), (-0.6, 2.25, top + 0.75), DARK()),
    box("monitor_stand", (0.1, 0.1, 0.3), (-0.6, 2.25, top + 0.15), DARK()),
    box("keyboard", (0.9, 0.3, 0.04), (-0.6, 1.65, top + 0.02), WHITE()),
    cyl("mug", 0.1, 0.18, (2.4, 0.5, top - 0.01), PAPER()),
    cone("plant_pot", 0.18, 0.14, 0.25, (-2.0, 1.9, top + 0.12), mat("terracotta", (0.55, 0.28, 0.16), 0.9)),
    sphere("plant", 0.2, (-2.0, 1.9, top + 0.35), mat("succulent", (0.45, 0.6, 0.35), 0.8), (1, 1, 0.6)),
]
join("props", props)

# ランプ（ランプの光源位置は lamp_bulb の座標を Three.js が使う）
lamp = [
    cyl("lamp_base", 0.22, 0.06, (-2.5, 1.5, top + 0.03), BRASS()),
    cyl("lamp_arm", 0.025, 1.2, (-2.5, 1.5, top + 0.6), BRASS()),
    cone("lamp_shade", 0.08, 0.25, 0.3, (-2.3, 1.4, top + 1.15), BRASS(), rot=(0, math.radians(-120), 0)),
]
join("lamp", lamp)
bulb = sphere("lamp_bulb", 0.07, (-2.2, 1.35, top + 1.05), PAPER())

# ------------------------------------------------------------------ hotspots

# 記事ボード・新聞の束 → トレンド／新着
join("hotspot_trend", [box(f"news_{i}", (0.75, 0.55, 0.035), (-1.9, 1.45, top + 0.02 + i * 0.04), PAPER(), rot=(0, 0, math.radians(i * 4 - 6))) for i in range(6)])

# トロフィー → ランキング
join("hotspot_ranking", [
    box("trophy_plinth", (0.4, 0.4, 0.25), (1.1, 2.2, top + 0.12), WOOD_DARK()),
    cyl("trophy_stem", 0.04, 0.25, (1.1, 2.2, top + 0.37), BRASS()),
    cone("trophy_cup", 0.08, 0.2, 0.3, (1.1, 2.2, top + 0.62), BRASS()),
])

# 万年筆と原稿 → human
join("hotspot_human", [
    box("page_l", (0.35, 0.5, 0.02), (0.35, 1.55, top + 0.01), PAPER(), rot=(0, math.radians(-4), math.radians(-8))),
    box("page_r", (0.35, 0.5, 0.02), (0.72, 1.6, top + 0.01), PAPER(), rot=(0, math.radians(4), math.radians(-8))),
    cyl("pen", 0.018, 0.45, (0.55, 1.5, top + 0.05), DARK(), rot=(0, math.radians(90), math.radians(30))),
])

# 小さなロボット → AI（実物大のおもちゃのロボット）
join("hotspot_ai", [
    box("robot_body", (0.18, 0.14, 0.2), (1.2, 1.5, top + 0.18), WHITE()),
    sphere("robot_head", 0.12, (1.2, 1.5, top + 0.38), WHITE(), (1.15, 1, 0.9)),
    box("robot_visor", (0.16, 0.02, 0.07), (1.2, 1.39, top + 0.38), DARK()),
    box("robot_leg_l", (0.05, 0.05, 0.1), (1.15, 1.5, top + 0.05), WHITE()),
    box("robot_leg_r", (0.05, 0.05, 0.1), (1.25, 1.5, top + 0.05), WHITE()),
])

# 共有ノート（棚の本）→ WEAI
join("hotspot_weai", [box(f"book_{i}", (0.6, 0.42, 0.08), (2.3, 1.0, 0.48 + i * 0.09), mat(f"cover_{i}", c, 0.8), rot=(0, 0, math.radians(i * 5))) for i, c in enumerate([(0.35, 0.2, 0.12), (0.2, 0.25, 0.3), (0.45, 0.35, 0.2), (0.25, 0.3, 0.18)])])

# ラベルの付いた引き出し → タグ
drawers = [box("cabinet", (0.9, 1.1, 0.9), (-2.4, 1.85, 0.45), WOOD())]
for i in range(3):
    drawers.append(box(f"label_{i}", (0.25, 0.02, 0.08), (-2.4, 1.28, 0.2 + i * 0.28), BRASS()))
join("hotspot_tags", drawers)

# 望遠鏡と虫眼鏡 → 検索
join("hotspot_search", [
    cyl("scope_tube", 0.06, 0.8, (1.85, 2.0, top + 0.75), BRASS(), rot=(math.radians(60), 0, math.radians(30))),
    cyl("tripod_a", 0.015, 0.7, (1.75, 1.95, top + 0.33), BRASS(), rot=(math.radians(15), math.radians(-12), 0)),
    cyl("tripod_b", 0.015, 0.7, (1.95, 1.95, top + 0.33), BRASS(), rot=(math.radians(15), math.radians(12), 0)),
    cyl("tripod_c", 0.015, 0.7, (1.85, 2.15, top + 0.33), BRASS(), rot=(math.radians(-18), 0, 0)),
    cyl("lens_ring", 0.11, 0.03, (2.1, 0.95, top - 0.06), BRASS(), rot=(0, 0, 0)),
    cyl("lens_handle", 0.02, 0.3, (2.3, 0.85, top - 0.06), BRASS(), rot=(0, math.radians(90), math.radians(-25))),
])

# サーバーラック → GitHub／Tangled（ランプは小さな色付きパーツ、発光なし）
join("hotspot_git", [box("rack", (0.5, 0.5, 0.65), (2.6, 2.1, top + 0.22), DARK())] + [
    box(f"rack_led_{i}", (0.04, 0.01, 0.03), (2.45 + i * 0.07, 1.84, top + 0.4), mat("led_amber", (0.8, 0.5, 0.15), 0.4)) for i in range(4)
])

# 封蝋バッジの額 → 申告バッジ（右奥の壁）
badge = [box("badge_frame", (1.6, 0.06, 0.55), (0.9, 2.47, 2.75), WOOD()), box("badge_mat", (1.45, 0.02, 0.42), (0.9, 2.43, 2.75), PAPER())]
for i, c in enumerate([(0.6, 0.1, 0.08), (0.12, 0.2, 0.5), (0.12, 0.4, 0.2), (0.75, 0.5, 0.12)]):
    badge.append(cyl(f"seal_{i}", 0.13, 0.04, (0.38 + i * 0.35, 2.41, 2.75), mat(f"wax_{i}", c, 0.5), rot=(math.radians(90), 0, 0)))
join("hotspot_badge", badge)

# 郵便箱とコルクボード → 通報・議論
join("hotspot_report", [
    box("mailbox", (0.32, 0.38, 0.45), (2.6, 1.3, top + 0.12), WOOD()),
    cyl("mailbox_roof", 0.16, 0.38, (2.6, 1.3, top + 0.35), WOOD(), rot=(math.radians(90), 0, 0)),
    box("corkboard", (1.1, 0.05, 0.9), (2.3, 2.47, 2.0), CORK()),
    box("note_1", (0.3, 0.02, 0.35), (2.0, 2.43, 2.1), PAPER()),
    box("note_2", (0.3, 0.02, 0.3), (2.5, 2.43, 1.9), PAPER()),
])

# コルクボード（左奥の壁）は記事ボードとしてトレンドと同じ行き先にはせず、装飾に留める
join("board_left", [box("cork_left", (0.05, 1.3, 0.9), (-2.97, 0.6, 2.3), CORK()), box("pin_1", (0.02, 0.35, 0.45), (-2.94, 0.35, 2.35), PAPER()), box("pin_2", (0.02, 0.35, 0.4), (-2.94, 0.85, 2.25), PAPER())])

# 青い蝶（一匹だけ）
bpy.ops.mesh.primitive_plane_add(size=0.22, location=(-2.92, -0.4, 2.7), rotation=(0, math.radians(90), math.radians(20)))
w1 = bpy.context.object
w1.data.materials.append(BLUE())
bpy.ops.mesh.primitive_plane_add(size=0.22, location=(-2.92, -0.2, 2.7), rotation=(0, math.radians(90), math.radians(-20)))
w2 = bpy.context.object
w2.data.materials.append(BLUE())
join("hotspot_butterfly", [w1, w2])

# ------------------------------------------------------------------ camera（正投影・アイソメトリック）
cam_data = bpy.data.cameras.new("camera_iso")
cam_data.type = "ORTHO"
cam_data.ortho_scale = 9.4
cam = bpy.data.objects.new("camera_iso", cam_data)
scene.collection.objects.link(cam)
cam.location = (9.0, -9.0, 8.0)


look = Vector((0.0, 0.3, 1.0)) - cam.location
cam.rotation_euler = look.to_track_quat("-Z", "Y").to_euler()
scene.camera = cam
scene.render.resolution_x = 2496
scene.render.resolution_y = 1649

# ------------------------------------------------------------------ export
os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=OUT,
    export_format="GLB",
    export_cameras=True,
    export_lights=False,
    export_apply=True,
    export_yup=True,
    export_draco_mesh_compression_enable=False,
)
print("wrote", OUT, os.path.getsize(OUT), "bytes")
# /MAGI

# MAGI
# 確認用プレビュー：TSUDOI_RENDER=/path/to.png を付けると、夕方の斜光＋ランプで 1 枚レンダリングする（GLB には含めない）
_render = os.environ.get("TSUDOI_RENDER")
if _render:
    sun = bpy.data.objects.new("preview_sun", bpy.data.lights.new("preview_sun", "SUN"))
    sun.data.energy = 2.5
    sun.data.color = (1.0, 0.72, 0.48)
    sun.rotation_euler = (math.radians(55), 0, math.radians(-50))
    scene.collection.objects.link(sun)
    lamp_l = bpy.data.objects.new("preview_lamp", bpy.data.lights.new("preview_lamp", "POINT"))
    lamp_l.data.energy = 120
    lamp_l.data.color = (1.0, 0.75, 0.45)
    lamp_l.location = bulb.location
    scene.collection.objects.link(lamp_l)
    world = bpy.data.worlds.new("w")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.06, 0.06, 0.08, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.6
    scene.world = world
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.render.resolution_percentage = 40
    scene.render.filepath = _render
    bpy.ops.render.render(write_still=True)
    print("rendered", _render)
# /MAGI
