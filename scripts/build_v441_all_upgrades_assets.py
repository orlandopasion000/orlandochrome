"""
Builds upgraded Tier IX Helix Unicorn and Tier X Dynamo/Meteor sprites for arcade441_sovereign_overhaul.

Outputs in assets/:
  - core-helix-t9-body.png, core-helix-t9-guns.png, core-helix-t9.png
  - core-meteor-t10-body.png, core-meteor-t10-body-nostow.png, core-meteor-t10-guns.png,
    core-meteor-t10-magma.png, core-meteor-t10.png
  - core-dynamo-t10-guns.png, core-dynamo-t10.png
  - Updates assets/core-geometry-db.json ("version": "arcade441_sovereign_overhaul")

Contact sheet in brain/:
  - v441_rebuilt_models_sheet.png
"""
import json
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter
from scipy.ndimage import distance_transform_edt, label

ROOT = Path(r"C:\Users\Orlando\.gemini\antigravity\scratch\chrome-taskbar-command-center")
ASSETS = ROOT / "assets"
BRAIN = Path(r"C:\Users\Orlando\.gemini\antigravity\brain\15adc93a-4633-48b3-91ab-72d7cbd3f039")
W, H = 1024, 682

HELIX_T9_GEN = BRAIN / "helix_unicorn_tier9_sprite_v2_1795991732739.jpg"
METEOR_T10_GEN = BRAIN / "meteor_dragon_tier_x_idle_sprite_v3_1795991746250.jpg"


def defringe_from_black(img: Image.Image, black_thresh: float = 24.0, edge_span: float = 36.0, min_comp: int = 60) -> Image.Image:
    rgba = img.convert("RGBA")
    arr = np.array(rgba).astype(np.float32)
    rgb = arr[..., :3]
    alpha = arr[..., 3]
    max_c = rgb.max(axis=2)

    cand = (max_c <= black_thresh) | (alpha <= 20.0)
    lbl, _ = label(cand)
    border = set()
    border.update(np.unique(lbl[0, :]).tolist())
    border.update(np.unique(lbl[-1, :]).tolist())
    border.update(np.unique(lbl[:, 0]).tolist())
    border.update(np.unique(lbl[:, -1]).tolist())
    border.discard(0)
    ext_bg = np.isin(lbl, list(border))

    dist_from_bg = distance_transform_edt(~ext_bg)
    edge_band = (~ext_bg) & (dist_from_bg <= 3.0) & (max_c < (black_thresh + edge_span))
    ramp = np.clip((max_c - 8.0) / max(1.0, edge_span), 0.0, 1.0)
    alpha_new = np.where(ext_bg, 0.0, 255.0)
    alpha_new = np.where(edge_band, ramp * 255.0, alpha_new)
    alpha_new = np.minimum(alpha_new, alpha)
    alpha_new = np.where(alpha_new < 30.0, 0.0, alpha_new)

    fg_lbl, n_fg = label(alpha_new > 26.0)
    if n_fg > 1:
        counts = np.bincount(fg_lbl.ravel())
        counts[0] = 0
        keep = counts >= min_comp
        alpha_new = np.where(keep[fg_lbl], alpha_new, 0.0)

    solid_mask = alpha_new >= 225.0
    if np.any(solid_mask):
        dist_to_solid, indices = distance_transform_edt(~solid_mask, return_indices=True)
        iy, ix = indices
        edge_fix = (alpha_new > 0.0) & (~solid_mask) & (dist_to_solid <= 4.8)
        for ch in range(3):
            clean_ch = rgb[..., ch][iy, ix]
            blend = np.clip((225.0 - alpha_new) / 180.0, 0.35, 0.90)
            rgb[..., ch] = np.where(edge_fix, rgb[..., ch] * (1.0 - blend) + clean_ch * blend, rgb[..., ch])

    out = np.zeros_like(arr)
    out[..., :3] = np.where((alpha_new > 0)[..., None], np.clip(rgb, 0, 255), 0.0)
    out[..., 3] = np.clip(alpha_new, 0, 255)
    return Image.fromarray(out.astype(np.uint8), "RGBA")


def purge_small_alpha_islands(im: Image.Image, thresh: int = 24, min_px: int = 75) -> Image.Image:
    arr = np.array(im.convert("RGBA")).copy()
    mask = arr[..., 3] >= thresh
    lbl, n = label(mask)
    if n > 0:
        counts = np.bincount(lbl.ravel())
        counts[0] = 0
        keep = counts >= min_px
        arr[..., 3] = np.where(keep[lbl], arr[..., 3], 0)
    arr[..., 3] = np.where(arr[..., 3] < thresh, 0, arr[..., 3])
    return Image.fromarray(arr, "RGBA")


def enforce_bilateral_symmetry(im: Image.Image) -> Image.Image:
    arr = np.array(im.convert("RGBA")).astype(np.float32)
    flipped = arr[:, ::-1, :]
    max_a = np.maximum(arr[..., 3], flipped[..., 3])
    avg_rgb = (arr[..., :3] * arr[..., 3:4] + flipped[..., :3] * flipped[..., 3:4]) / np.maximum(1e-3, arr[..., 3:4] + flipped[..., 3:4])
    sym = arr.copy()
    sym[..., :3] = np.where(max_a[..., None] > 4, avg_rgb, 0.0)
    sym[..., 3] = np.where(
        (arr[..., 3] > 20) & (flipped[..., 3] > 20),
        0.5 * (arr[..., 3] + flipped[..., 3]),
        max_a
    )
    return Image.fromarray(np.clip(sym, 0, 255).astype(np.uint8), "RGBA")


def assert_corners_transparent(im: Image.Image, name: str):
    arr = np.array(im.convert("RGBA"))
    corners = [int(arr[0, 0, 3]), int(arr[0, -1, 3]), int(arr[-1, 0, 3]), int(arr[-1, -1, 3])]
    if any(c > 0 for c in corners):
        raise RuntimeError(f"{name} does not have transparent corners: {corners}")


def fit_sprite_to_canvas(im: Image.Image, max_w: int, max_h: int, target_cy: int, symmetrize: bool = True):
    arr = np.array(im.convert("RGBA"))
    ys, xs = np.where(arr[..., 3] > 28)
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    cropped = im.crop((x0, y0, x1, y1))

    ca = np.array(cropped)[..., 3] > 40
    top_band = ca[:int(ca.shape[0] * 0.55), :]
    _, tx = np.where(top_band)
    com_x = float(tx.mean()) if len(tx) > 0 else cropped.width * 0.5

    sc = min(max_w / cropped.width, max_h / cropped.height)
    nw = max(1, int(round(cropped.width * sc)))
    nh = max(1, int(round(cropped.height * sc)))
    resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    px = int(round(512 - com_x * sc))
    py = int(round(target_cy - nh * 0.5))
    py = max(10, min(H - nh - 8, py))
    canvas.alpha_composite(resized, (px, py))

    if symmetrize:
        canvas = enforce_bilateral_symmetry(canvas)
    return purge_small_alpha_islands(canvas, thresh=24, min_px=90)


def build_helix_t9():
    raw = Image.open(HELIX_T9_GEN)
    clean = defringe_from_black(raw, black_thresh=28.0, edge_span=40.0, min_comp=80)
    # Keep organic braided mane & tail without criss-cross ghosting (symmetrize=False!)
    # Position body slightly lower (target_cy=366, max_h=534) so deployed center cannon stands proud above horn!
    body = fit_sprite_to_canvas(clean, max_w=940, max_h=534, target_cy=366, symmetrize=False)
    # Also punch out enclosed pure-dark interior loops between lower hooves/tail if dark blackish pixels exist
    ba0 = np.array(body).astype(np.float32)
    dark_halo = (ba0[..., 3] > 0) & (ba0[..., :3].max(axis=2) < 34) & (np.abs(np.arange(W)[None, :] - 512) < 95) & ((np.arange(H)[:, None] < 185) | (np.arange(H)[:, None] > 510))
    ba0[..., 3] = np.where(dark_halo, 0.0, ba0[..., 3])
    body = purge_small_alpha_islands(Image.fromarray(np.clip(ba0, 0, 255).astype(np.uint8), "RGBA"), thresh=24, min_px=90)
    body = ImageEnhance.Color(body).enhance(1.06)
    body = ImageEnhance.Contrast(body).enhance(1.04)
    body.save(ASSETS / "core-helix-t9-body.png")
    assert_corners_transparent(body, "core-helix-t9-body.png")

    ba = np.array(body)
    ys, xs = np.where(ba[..., 3] > 60)
    head_top_y = int(np.where(ba[:, 512, 3] > 80)[0].min())

    # Trident cannons seated cleanly behind shoulders so all 3 barrels (center y=24, L/R y=126) stand proudly clear of head/horn!
    g_old = Image.open(ASSETS / "core-helix-t9-guns.png").convert("RGBA")
    ga = np.array(g_old)
    gys, gxs = np.where(ga[..., 3] > 40)
    g_crop = g_old.crop((int(gxs.min()), int(gys.min()), int(gxs.max()) + 1, int(gys.max()) + 1))

    g_sc = 1.02
    gw = int(round(g_crop.width * g_sc))
    gh = int(round(g_crop.height * g_sc))
    g_res = g_crop.resize((gw, gh), Image.Resampling.LANCZOS)
    g_canvas = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    paste_gy = 24
    g_canvas.alpha_composite(g_res, (512 - gw // 2, paste_gy))
    g_canvas = enforce_bilateral_symmetry(g_canvas)

    gf = np.array(g_canvas).astype(np.float32)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    bot_fade = np.where(yy > 266, np.clip(1.0 - (yy - 266) / 36.0, 0.0, 1.0), 1.0)
    gf[..., 3] *= bot_fade
    g_canvas = purge_small_alpha_islands(Image.fromarray(np.clip(gf, 0, 255).astype(np.uint8), "RGBA"), thresh=24, min_px=100)
    g_canvas.save(ASSETS / "core-helix-t9-guns.png")
    assert_corners_transparent(g_canvas, "core-helix-t9-guns.png")

    gca = np.array(g_canvas)
    c_ys = np.where(gca[:, 512, 3] > 70)[0]
    c_muz_y = int(c_ys.min()) + 6 if len(c_ys) > 0 else 30
    left_band = gca[:240, :450, 3] > 80
    lys, lxs = np.where(left_band)
    if len(lys) > 0:
        min_ly = int(lys.min())
        top_lxs = lxs[lys <= min_ly + 8]
        l_muz_x = int(round(top_lxs.mean()))
        l_muz_y = min_ly + 8
    else:
        l_muz_x, l_muz_y = 392, 128

    comp = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    comp.alpha_composite(g_canvas)
    comp.alpha_composite(body)
    comp.save(ASSETS / "core-helix-t9.png")
    assert_corners_transparent(comp, "core-helix-t9.png")

    spec = {
        "name": "HELIX UNICORN",
        "title": "CELESTIAL PRISM PARAGON",
        "width": 1024,
        "height": 682,
        "anchorX": 512,
        "anchorY": 362,
        "centerMuzzle": {"x": 512, "y": c_muz_y},
        "muzzleL": {"x": l_muz_x, "y": l_muz_y},
        "muzzleR": {"x": 1024 - l_muz_x, "y": l_muz_y},
        "auxMuzzles": [{"x": 270, "y": 236}, {"x": 754, "y": 236}],
        "scaleMult": 1.35
    }
    print(f"[HELIX T9] bbox=({int(xs.min())},{int(ys.min())})-({int(xs.max())},{int(ys.max())}), headTopY={head_top_y}, spec={spec}")
    return {"body": body, "guns": g_canvas, "comp": comp, "spec": spec}


def build_meteor_t10():
    raw = Image.open(METEOR_T10_GEN)
    clean = defringe_from_black(raw, black_thresh=22.0, edge_span=34.0, min_comp=70)
    # Seat dragon at target_cy=378 (headTopY ~ 104, tail ~ 654) so:
    # 1) Hornless volcanic dragon head & neck are super prominent & crystal clear at idle!
    # 2) Deploying forge cannon rises proudly behind neck up to y=16 — BOTH head AND fiery hexagonal cannon read together!
    body = fit_sprite_to_canvas(clean, max_w=920, max_h=548, target_cy=378, symmetrize=True)
    body = ImageEnhance.Color(body).enhance(1.08)
    body = ImageEnhance.Contrast(body).enhance(1.06)
    body.save(ASSETS / "core-meteor-t10-body.png")
    body.save(ASSETS / "core-meteor-t10-body-nostow.png")
    assert_corners_transparent(body, "core-meteor-t10-body.png")

    ba = np.array(body).astype(np.float32)
    ys_b, xs_b = np.where(ba[..., 3] > 60)
    head_top_y = int(np.where(ba[:, 512, 3] > 80)[0].min())

    # Fresh magma shimmer mask strictly from body
    br, bg_c, bb, ba_a = ba[..., 0], ba[..., 1], ba[..., 2], ba[..., 3]
    mag_s = np.clip((br - bb * 1.05 - 50.0) / 110.0, 0.0, 1.0) * np.clip((br + bg_c * 0.45 - 155.0) / 135.0, 0.0, 1.0)
    mag_mask = (ba_a > 40) & (mag_s > 0.22) & (br > 185) & (bb < 130)
    mag_arr = np.zeros_like(ba)
    mag_arr[..., :3] = ba[..., :3]
    mag_arr[..., 3] = np.where(mag_mask, np.clip(mag_s * 255.0, 0, 255), 0.0)
    mag_img = Image.fromarray(np.clip(mag_arr, 0, 255).astype(np.uint8), "RGBA")
    mag_img.save(ASSETS / "core-meteor-t10-magma.png")

    # Upgrade Meteor Tier X guns: tall prominent dorsal forge cannon (y=16..270) rising cleanly above headTopY=104 + fiery shoulder cannons at x=414, 610!
    mg_orig = Image.open(ASSETS / "core-meteor-t10-guns.png").convert("RGBA")
    mga = np.array(mg_orig)
    # Crop just center forge cannon |x-512|<=96 so scaling isn't distorted by side glow
    c_only = mga.copy()
    c_only[:, np.abs(np.arange(W) - 512) > 88, 3] = 0
    mys, mxs = np.where(c_only[..., 3] > 75)
    m_crop = Image.fromarray(c_only, "RGBA").crop((int(mxs.min()), int(mys.min()), int(mxs.max()) + 1, int(mys.max()) + 1))

    target_w = 152
    target_h = 258
    m_res = m_crop.resize((target_w, target_h), Image.Resampling.LANCZOS)

    gun_base = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    gun_base.alpha_composite(m_res, (512 - target_w // 2, 16))

    # Symmetrical Basalt-Gold shoulder vulcan cannons at x=402, 622 (seated into shoulder wing joints y=230..315)
    flank_layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    fd = ImageDraw.Draw(flank_layer)
    for sx in (402, 622):
        fd.polygon([(sx - 22, 315), (sx - 16, 224), (sx + 16, 224), (sx + 22, 315)], fill=(38, 26, 24, 255), outline=(232, 178, 60, 255))
        fd.polygon([(sx - 13, 305), (sx - 10, 232), (sx + 10, 232), (sx + 13, 305)], fill=(255, 118, 18, 255))
        fd.polygon([(sx - 6, 298), (sx - 5, 235), (sx + 5, 235), (sx + 6, 298)], fill=(255, 248, 178, 255))
        fd.ellipse([sx - 15, 217, sx + 15, 234], fill=(255, 222, 105, 255), outline=(255, 255, 235, 255))

    # Bright fiery volcanic inferno aura at hexagon muzzle + shoulder cannons
    fire_glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    fdr = ImageDraw.Draw(fire_glow)
    fdr.ellipse([440, 2, 584, 96], fill=(255, 98, 8, 155))
    fdr.ellipse([462, 10, 562, 78], fill=(255, 196, 48, 215))
    fdr.ellipse([480, 18, 544, 62], fill=(255, 252, 200, 248))
    for sx in (402, 622):
        fdr.ellipse([sx - 30, 198, sx + 30, 254], fill=(255, 118, 14, 155))
        fdr.ellipse([sx - 17, 208, sx + 17, 242], fill=(255, 235, 130, 225))
    fire_glow = fire_glow.filter(ImageFilter.GaussianBlur(radius=4.5))

    g_comp = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    g_comp.alpha_composite(flank_layer)
    g_comp.alpha_composite(fire_glow)
    g_comp.alpha_composite(gun_base)

    ga2 = np.array(g_comp).astype(np.float32)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    dist_c = np.abs(xx - 512.0)
    flame_boost = np.exp(-((dist_c / 18.0) ** 2)) * np.clip(1.0 - np.abs(yy - 85.0) / 110.0, 0.0, 1.0)
    has_gun = ga2[..., 3] > 60
    ga2[..., 0] = np.where(has_gun, np.clip(ga2[..., 0] + flame_boost * 68.0, 0, 255), ga2[..., 0])
    ga2[..., 1] = np.where(has_gun, np.clip(ga2[..., 1] + flame_boost * 92.0, 0, 255), ga2[..., 1])
    ga2[..., 2] = np.where(has_gun, np.clip(ga2[..., 2] + flame_boost * 72.0, 0, 255), ga2[..., 2])
    mouth_core = np.exp(-(((xx - 512.0) / 18.0) ** 2 + ((yy - 36.0) / 14.0) ** 2))
    ga2[..., 0] = np.clip(ga2[..., 0] + mouth_core * 110.0, 0, 255)
    ga2[..., 1] = np.clip(ga2[..., 1] + mouth_core * 120.0, 0, 255)
    ga2[..., 2] = np.clip(ga2[..., 2] + mouth_core * 95.0, 0, 255)
    ga2[..., 3] = np.clip(np.maximum(ga2[..., 3], mouth_core * 245.0), 0, 255)

    guns = enforce_bilateral_symmetry(Image.fromarray(np.clip(ga2, 0, 255).astype(np.uint8), "RGBA"))
    guns = purge_small_alpha_islands(guns, thresh=18, min_px=60)
    guns.save(ASSETS / "core-meteor-t10-guns.png")
    assert_corners_transparent(guns, "core-meteor-t10-guns.png")

    comp = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    comp.alpha_composite(guns)
    comp.alpha_composite(body)
    comp.save(ASSETS / "core-meteor-t10.png")

    mgca = np.array(guns)
    my_top = int(np.where(mgca[:, 512, 3] > 90)[0].min())
    spec = {
        "name": "METEOR DRAGON",
        "title": "TECTONIC SOVEREIGN",
        "width": 1024,
        "height": 682,
        "anchorX": 512,
        "anchorY": 388,
        "gunPivotY": 274,
        "stowedMuzzle": {"x": 512, "y": max(64, head_top_y + 12)},
        "centerMuzzle": {"x": 512, "y": max(14, my_top + 10)},
        "muzzleL": {"x": 402, "y": 224},
        "muzzleR": {"x": 622, "y": 224},
        "pods": [
            {"x": 276, "y": 256},
            {"x": 244, "y": 308},
            {"x": 264, "y": 376},
            {"x": 760, "y": 376},
            {"x": 780, "y": 308},
            {"x": 748, "y": 256}
        ],
        "auxMuzzles": [{"x": 200, "y": 310}, {"x": 824, "y": 310}],
        "scaleMult": 1.40
    }
    print(f"[METEOR T10] bbox=({int(xs_b.min())},{int(ys_b.min())})-({int(xs_b.max())},{int(ys_b.max())}), headTopY={head_top_y}, centerMuzzle={spec['centerMuzzle']}")
    return {"body": body, "guns": guns, "magma": mag_img, "comp": comp, "spec": spec}


def build_dynamo_t10():
    body = Image.open(ASSETS / "core-dynamo-t10-body.png").convert("RGBA")
    body_nostow = Image.open(ASSETS / "core-dynamo-t10-body-nostow.png").convert("RGBA")
    scepter = Image.open(ASSETS / "core-dynamo-t10-scepter.png").convert("RGBA")
    dg_orig = Image.open(ASSETS / "core-dynamo-t10-guns.png").convert("RGBA")

    # 1. Unclip center rail cannon cleanly + extend lower mounting struts smoothly behind her shoulders/pauldrons!
    dga_c = np.array(dg_orig).copy()
    dga_c[:, np.abs(np.arange(W) - 512) > 115, 3] = 0
    dys, dxs = np.where(dga_c[..., 3] > 35)
    c_crop = Image.fromarray(dga_c, "RGBA").crop((int(dxs.min()), int(dys.min()), int(dxs.max()) + 1, int(dys.max()) + 1))

    target_ch = 228
    sc_d = target_ch / max(1, c_crop.height)
    dw = int(round(c_crop.width * sc_d))
    c_res = c_crop.resize((dw, target_ch), Image.Resampling.LANCZOS)
    c_canvas = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    c_canvas.alpha_composite(c_res, (512 - dw // 2, 24))

    # 2. Construct symmetrical Left & Right Sapphire-Gold Wing-Shoulder Rail Cannons seated flush into her upper wing housings (x=330, 694, y=148..286)!
    lr_layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ldr = ImageDraw.Draw(lr_layer)
    for sx in (330, 694):
        sign = 1 if sx < 512 else -1
        # Slanted armor mount base descending deep into wing turbine nacelle (y=235..288) so zero air gap exists!
        ldr.polygon([(sx - 24, 286), (sx - 18, 174), (sx - 12, 152), (sx + 12, 152), (sx + 18, 174), (sx + 24, 286)],
                    fill=(18, 42, 118, 255), outline=(245, 202, 84, 255))
        # Structural diagonal conduit arm connecting directly to center rail cradle behind her upper shoulders
        ldr.polygon([(sx + sign * 14, 232), (512 - sign * 56, 258), (512 - sign * 56, 272), (sx + sign * 12, 266)],
                    fill=(230, 184, 62, 255), outline=(145, 98, 24, 255))
        ldr.polygon([(sx - 12, 262), (sx - 9, 166), (sx + 9, 166), (sx + 12, 262)],
                    fill=(37, 99, 235, 255), outline=(251, 191, 36, 255))
        ldr.rectangle([sx - 5, 160, sx + 5, 252], fill=(125, 211, 252, 255))
        ldr.rectangle([sx - 2, 158, sx + 2, 246], fill=(255, 255, 255, 245))
        ldr.rectangle([sx - 13, 148, sx + 13, 158], fill=(248, 208, 92, 255), outline=(255, 250, 220, 255))
        ldr.ellipse([sx - 7, 144, sx + 7, 156], fill=(224, 247, 255, 255))

    lr_glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    lgd = ImageDraw.Draw(lr_glow)
    for sx in (330, 694):
        lgd.ellipse([sx - 26, 128, sx + 26, 184], fill=(56, 189, 248, 135))
        lgd.ellipse([sx - 14, 138, sx + 14, 168], fill=(224, 247, 255, 210))
    lgd.ellipse([482, 6, 542, 58], fill=(56, 189, 248, 145))
    lgd.ellipse([496, 14, 528, 44], fill=(224, 247, 255, 220))
    lr_glow = lr_glow.filter(ImageFilter.GaussianBlur(radius=3.5))

    guns = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    guns.alpha_composite(lr_glow)
    guns.alpha_composite(lr_layer)
    guns.alpha_composite(c_canvas)
    guns = enforce_bilateral_symmetry(guns)
    guns = purge_small_alpha_islands(guns, thresh=18, min_px=55)
    guns.save(ASSETS / "core-dynamo-t10-guns.png")
    assert_corners_transparent(guns, "core-dynamo-t10-guns.png")

    comp = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    comp.alpha_composite(guns)
    comp.alpha_composite(body_nostow)
    comp.alpha_composite(scepter)
    comp.save(ASSETS / "core-dynamo-t10.png")

    dgca = np.array(guns)
    cy_top = int(np.where(dgca[:, 512, 3] > 90)[0].min())
    spec_updates = {
        "centerMuzzle": {"x": 512, "y": max(18, cy_top + 10)},
        "muzzleL": {"x": 330, "y": 152},
        "muzzleR": {"x": 694, "y": 152},
    }
    print(f"[DYNAMO T10] updated muzzles={spec_updates}")
    return {"body": body, "guns": guns, "comp": comp, "spec_updates": spec_updates}


def update_geometry_db(h9_spec, m10_spec, d10_updates):
    db_path = ASSETS / "core-geometry-db.json"
    db = json.loads(db_path.read_text(encoding="utf-8"))
    db["version"] = "arcade441_sovereign_overhaul"
    db["tier9Specs"]["helix"] = h9_spec
    db["tier10Specs"]["meteor"] = m10_spec
    for k, v in d10_updates.items():
        db["tier10Specs"]["dynamo"][k] = v
    db_path.write_text(json.dumps(db, indent=2) + "\n", encoding="utf-8")
    print(f"Updated {db_path} -> version={db['version']}")


def make_checker(w, h, s=22):
    yy, xx = np.mgrid[0:h, 0:w]
    c = (((xx // s) + (yy // s)) % 2) == 0
    arr = np.zeros((h, w, 4), dtype=np.uint8)
    arr[..., 0] = np.where(c, 38, 24)
    arr[..., 1] = np.where(c, 44, 29)
    arr[..., 2] = np.where(c, 56, 39)
    arr[..., 3] = 255
    return Image.fromarray(arr, "RGBA")


def build_contact_sheet(h9, m10, d10):
    cw, ch = 1560, 740
    sheet = Image.new("RGBA", (cw, ch), (10, 13, 22, 255))
    dr = ImageDraw.Draw(sheet)
    rows = [
        ("HELIX T9 REBUILT IDLE (Organic Mane/Tail + Full Wings)", h9["body"],
         "METEOR T10 REBUILT IDLE (Clear Hornless Dragon Head)", m10["body"],
         "DYNAMO T10 SYMMETRIC GUNS (Center + L/R Arrays)", d10["guns"]),
        ("HELIX T9 DEPLOYED (Clean Trident Proud Behind Body)", h9["comp"],
         "METEOR T10 DEPLOYED (Fiery Cannon + Flanks + Head)", m10["comp"],
         "DYNAMO T10 DEPLOYED COMPOSITE (Balanced L+M+R)", d10["comp"]),
    ]
    tw, th = 492, 328
    for r_idx, row in enumerate(rows):
        for c_idx in range(3):
            title = row[c_idx * 2]
            im = row[c_idx * 2 + 1]
            px = 20 + c_idx * 512
            py = 34 + r_idx * 356
            sheet.alpha_composite(make_checker(tw, th), (px, py))
            sc = min(tw / im.width, th / im.height)
            rw, rh = int(round(im.width * sc)), int(round(im.height * sc))
            res = im.resize((rw, rh), Image.Resampling.LANCZOS)
            sheet.alpha_composite(res, (px + (tw - rw) // 2, py + (th - rh) // 2))
            dr.rectangle([px, py, px + tw, py + th], outline=(86, 172, 235, 210), width=2)
            dr.text((px + 4, py - 20), title, fill=(226, 240, 255, 255))
    out_path = BRAIN / "v441_rebuilt_models_sheet.png"
    sheet.save(out_path)
    print(f"Saved contact sheet: {out_path}")


if __name__ == "__main__":
    h9 = build_helix_t9()
    m10 = build_meteor_t10()
    d10 = build_dynamo_t10()
    update_geometry_db(h9["spec"], m10["spec"], d10["spec_updates"])
    build_contact_sheet(h9, m10, d10)
