import math
import os
import numpy as np
from PIL import Image, ImageDraw, ImageEnhance
from scipy.ndimage import distance_transform_edt, label

ROOT = r"C:\Users\Orlando\.gemini\antigravity\scratch\chrome-taskbar-command-center"
ASSETS = os.path.join(ROOT, "assets")
SCRATCH = os.path.join(ROOT, "scratch")
BRAIN = r"C:\Users\Orlando\.gemini\antigravity\brain\15adc93a-4633-48b3-91ab-72d7cbd3f039"
os.makedirs(SCRATCH, exist_ok=True)

SHOW_SRCS = {
    "dynamo": os.path.join(BRAIN, "dynamo_princess_tier9_astral_tempest_empress_v3_1795848848973.jpg"),
    "helix": os.path.join(BRAIN, "helix_unicorn_tier_ix_celestial_prism_paragon_v3_1795848855982.jpg"),
    "meteor": os.path.join(BRAIN, "meteor_dragon_tier9_supernova_forge_sovereign_v2_1795848836694.jpg"),
}


def defringe_and_clean_alpha(img: Image.Image, from_black_bg: bool = False, black_thresh: float = 22.0) -> Image.Image:
    """Clean alpha transparency, strip exterior black backdrop, and decontaminate edge RGB fringe."""
    rgba = img.convert("RGBA")
    arr = np.array(rgba).astype(np.float32)
    h, w, _ = arr.shape
    rgb = arr[..., :3]
    alpha = arr[..., 3]

    if from_black_bg:
        max_c = rgb.max(axis=2)
        cand = max_c <= black_thresh
        labeled, _ = label(cand)
        border_labels = set()
        border_labels.update(np.unique(labeled[0, :]).tolist())
        border_labels.update(np.unique(labeled[-1, :]).tolist())
        border_labels.update(np.unique(labeled[:, 0]).tolist())
        border_labels.update(np.unique(labeled[:, -1]).tolist())
        border_labels.discard(0)
        ext_bg = np.isin(labeled, list(border_labels))

        dist_from_bg = distance_transform_edt(~ext_bg)
        edge_band = (~ext_bg) & (dist_from_bg <= 2.4) & (max_c < (black_thresh + 28.0))
        a_out = np.where(ext_bg, 0.0, 255.0)
        ramp = np.clip((max_c - 9.0) / 36.0, 0.0, 1.0)
        a_out = np.where(edge_band, ramp * 255.0, a_out)
        alpha = a_out

    alpha = np.where(alpha < 24.0, 0.0, alpha)
    labeled_fg, n_fg = label(alpha > 20.0)
    if n_fg > 1:
        counts = np.bincount(labeled_fg.ravel())
        counts[0] = 0
        keep = counts >= 24
        alpha = np.where(keep[labeled_fg], alpha, 0.0)

    solid_mask = alpha >= 225.0
    if np.any(solid_mask):
        dist_to_solid, indices = distance_transform_edt(~solid_mask, return_indices=True)
        iy, ix = indices
        edge_fix = (alpha > 0.0) & (~solid_mask) & (dist_to_solid <= 4.5)
        for ch in range(3):
            clean_ch = rgb[..., ch][iy, ix]
            blend = np.clip((225.0 - alpha) / 180.0, 0.25, 0.85)
            rgb[..., ch] = np.where(edge_fix, rgb[..., ch] * (1.0 - blend) + clean_ch * blend, rgb[..., ch])

    rgb = np.where((alpha > 0)[..., None], rgb, 0.0)
    out = np.zeros((h, w, 4), dtype=np.uint8)
    out[..., :3] = np.clip(rgb, 0, 255).astype(np.uint8)
    out[..., 3] = np.clip(alpha, 0, 255).astype(np.uint8)
    return Image.fromarray(out, mode="RGBA")


def crop_rgba_tight(img: Image.Image, pad: int = 8) -> Image.Image:
    arr = np.array(img)
    ys, xs = np.where(arr[..., 3] > 20)
    if len(xs) == 0:
        return img
    x0 = max(0, int(xs.min()) - pad)
    y0 = max(0, int(ys.min()) - pad)
    x1 = min(img.width, int(xs.max()) + pad + 1)
    y1 = min(img.height, int(ys.max()) + pad + 1)
    return img.crop((x0, y0, x1, y1))


def paste_centered(canvas: Image.Image, patch: Image.Image, cx: int, cy: int):
    x = int(round(cx - patch.width / 2))
    y = int(round(cy - patch.height / 2))
    canvas.alpha_composite(patch, (x, y))


def boost_painterly_radiance(body: Image.Image, mode: str) -> Image.Image:
    """Elevate Tier VIII AAA base body into crisp luminous Tier IX celestial/sovereign finish."""
    arr = np.array(body).astype(np.float32)
    rgb = arr[..., :3]
    a = arr[..., 3]
    lum = (rgb[..., 0] * 0.299 + rgb[..., 1] * 0.587 + rgb[..., 2] * 0.114) / 255.0

    if mode == "dynamo":
        blue_dom = np.clip((rgb[..., 2] - rgb[..., 0]) / 120.0, 0.0, 1.0)
        gold_dom = np.clip((rgb[..., 0] - rgb[..., 2]) / 110.0, 0.0, 1.0) * np.clip(rgb[..., 1] / 180.0, 0.0, 1.0)
        rgb[..., 0] += gold_dom * 22.0 + blue_dom * 8.0
        rgb[..., 1] += gold_dom * 18.0 + blue_dom * 24.0
        rgb[..., 2] += blue_dom * 26.0 + (lum > 0.72) * 14.0
    elif mode == "helix":
        cyan_dom = np.clip((rgb[..., 2] + rgb[..., 1] - 1.6 * rgb[..., 0]) / 200.0, 0.0, 1.0)
        rgb[..., 0] += (lum > 0.75) * 16.0
        rgb[..., 1] += cyan_dom * 22.0 + (lum > 0.72) * 18.0
        rgb[..., 2] += cyan_dom * 24.0 + (lum > 0.70) * 18.0
    elif mode == "meteor":
        hot_magma = np.clip((rgb[..., 0] - 140.0) / 115.0, 0.0, 1.0) * np.clip((rgb[..., 1] - 40.0) / 180.0, 0.0, 1.0)
        cobalt = np.clip((rgb[..., 2] - rgb[..., 0] - 25.0) / 130.0, 0.0, 1.0)
        rgb[..., 0] += hot_magma * 26.0
        rgb[..., 1] += hot_magma * 32.0 + cobalt * 10.0
        rgb[..., 2] += hot_magma * 18.0 + cobalt * 24.0

    rgb = np.clip(rgb, 0, 255)
    out = np.zeros_like(arr, dtype=np.uint8)
    out[..., :3] = rgb.astype(np.uint8)
    out[..., 3] = np.clip(a, 0, 255).astype(np.uint8)
    img_out = Image.fromarray(out, "RGBA")
    r_c, g_c, b_c, a_c = img_out.split()
    rgb_img = Image.merge("RGB", (r_c, g_c, b_c))
    rgb_img = ImageEnhance.Sharpness(rgb_img).enhance(1.18)
    rgb_img = ImageEnhance.Contrast(rgb_img).enhance(1.06)
    r2, g2, b2 = rgb_img.split()
    return Image.merge("RGBA", (r2, g2, b2, a_c))


def print_metrics(name: str, full_img: Image.Image, guns_img: Image.Image):
    fa = np.array(full_img)[..., 3] > 30
    ga = np.array(guns_img)[..., 3] > 30
    fy, fx = np.where(fa)
    gy, gx = np.where(ga)
    print(f"[{name}]")
    print(f"  Full bbox: x=[{fx.min()}..{fx.max()}], y=[{fy.min()}..{fy.max()}]")
    print(f"  Guns bbox: x=[{gx.min()}..{gx.max()}], y=[{gy.min()}..{gy.max()}]")
    # Print topmost solid y in center, left half, right half of guns for muzzle alignment
    g_mask = np.array(guns_img)[..., 3] > 90
    gy_c, gx_c = np.where(g_mask[:, 482:542])
    gy_l, _ = np.where(g_mask[:, 240:440])
    gy_r, _ = np.where(g_mask[:, 584:784])
    cy_top = int(gy_c.min()) if len(gy_c) else 0
    ly_top = int(gy_l.min()) if len(gy_l) else 0
    ry_top = int(gy_r.min()) if len(gy_r) else 0
    print(f"  Muzzle tops -> center_y={cy_top}, left_y={ly_top}, right_y={ry_top}")


def remove_enclosed_black(img: Image.Image, thresh: float = 28.0) -> Image.Image:
    """Knock out enclosed pure/near-black pockets (e.g. inside gyro-rings or halo filigree) before rotation/compositing."""
    arr = np.array(img.convert("RGBA")).astype(np.float32)
    max_c = arr[..., :3].max(axis=2)
    is_blk = (max_c <= thresh) & (arr[..., 3] > 0)
    # Soft feather over thresh..thresh+16
    alpha_scale = np.clip((max_c - thresh * 0.65) / 20.0, 0.0, 1.0)
    arr[..., 3] = np.where(max_c < thresh + 14.0, arr[..., 3] * alpha_scale, arr[..., 3])
    return defringe_and_clean_alpha(Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA"))


def feather_bottom(img: Image.Image, px: int = 18) -> Image.Image:
    """Softly feather the bottom px rows so mounted barrels fuse seamlessly into shoulder cradles."""
    arr = np.array(img.convert("RGBA")).astype(np.float32)
    h = arr.shape[0]
    if h > px:
        ys, _ = np.where(arr[..., 3] > 30)
        if len(ys):
            y_max = int(ys.max())
            y_start = max(0, y_max - px)
            yy = np.arange(h, dtype=np.float32)[:, None]
            ramp = np.clip((y_max - yy) / float(px), 0.0, 1.0)
            mask = yy >= y_start
            arr[..., 3] = np.where(mask, arr[..., 3] * ramp, arr[..., 3])
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA")


def build_dynamo():
    # 1. Clean Showcase Render
    raw_show = Image.open(SHOW_SRCS["dynamo"])
    clean_show = defringe_and_clean_alpha(raw_show, from_black_bg=True, black_thresh=20.0)
    show_tight = crop_rgba_tight(clean_show, pad=12)
    show_tight.save(os.path.join(ASSETS, "core-dynamo-t9-showcase.png"))

    # 2. Clean & Upgrade Tier IX Rear-View Body (1024x682)
    t8_body = Image.open(os.path.join(ASSETS, "core-dynamo-t8-body.png")).convert("RGBA")
    arr_b = np.array(t8_body).astype(np.float32)
    h, w, _ = arr_b.shape
    yy, xx = np.mgrid[0:h, 0:w]
    max_rgb = arr_b[..., :3].max(axis=2)
    # Remove enclosed black pockets around raised forearms/crown & detached upper shards
    dark_arc = (yy < 330) & (xx > 345) & (xx < 679) & (max_rgb < 34.0)
    floating_shards = (yy < 240) & ((xx < 260) | (xx > 764))
    arr_b[dark_arc | floating_shards] = 0.0
    t9_body = defringe_and_clean_alpha(Image.fromarray(np.clip(arr_b, 0, 255).astype(np.uint8), "RGBA"))
    t9_body = boost_painterly_radiance(t9_body, "dynamo")

    # 3. Build Sovereign Hyper-Arc Matrix (core-dynamo-t9-guns.png) from AAA Showcase
    halo_cx = 545
    halo_crop = clean_show.crop((halo_cx - 255, 62, halo_cx + 1, 318))
    h_arr = np.array(halo_crop).astype(np.float32)
    hh, hw, _ = h_arr.shape
    hy, hx = np.mgrid[0:hh, 0:hw]
    # Trim Princess Dynamo's hair/crown & stray shard cleanly using smooth curved distance rather than blocky steps
    pink_hair = (h_arr[..., 0] > h_arr[..., 2] + 6.0) & (hy > 180) & (hx > 150)
    # Octagon center is near bottom-right corner (hx=hw-1, hy=176), radius ~54px; keep circle r<=58 + smooth bottom taper
    dist_oct = np.hypot(hx - (hw - 1), hy - 176.0)
    ring_dist = np.hypot(hx - (hw - 1), hy - 166.0)
    # Keep inner octagon/bezel (dist_oct <= 56) OR outer crescent ring (ring_dist >= 86) & clear below hy > 224 unless outer horn
    cut_crown = pink_hair | ((hy > 228) & (dist_oct > 54) & (ring_dist < 88))
    cut_center_hair = (hy > 224) & (hx > 175)
    cut_stray = (hy > 202) & (hx < 142)
    h_arr[cut_crown | cut_center_hair | cut_stray | ((hx < 55) & (hy > 165))] = 0.0
    left_half = remove_enclosed_black(Image.fromarray(np.clip(h_arr, 0, 255).astype(np.uint8), "RGBA"), thresh=30.0)
    right_half = left_half.transpose(Image.FLIP_LEFT_RIGHT)
    halo_sym = Image.new("RGBA", (hw * 2 - 1, hh), (0, 0, 0, 0))
    halo_sym.alpha_composite(left_half, (0, 0))
    halo_sym.alpha_composite(right_half.crop((1, 0, hw, hh)), (hw, 0))
    halo_sym = feather_bottom(crop_rgba_tight(defringe_and_clean_alpha(halo_sym), pad=2), px=12)
    halo_sym = halo_sym.resize((420, 206), Image.Resampling.LANCZOS)

    # Extract Painted Golden Tesla Coil Lance (x=35..345, y=365..505)
    lance_raw = clean_show.crop((35, 365, 345, 505))
    l_arr = np.array(lance_raw).astype(np.float32)
    lh, lw, _ = l_arr.shape
    ly, lx = np.mgrid[0:lh, 0:lw]
    line_y = 118.0 - (lx - 15.0) * (90.0 / 280.0)
    dist_line = np.abs(ly - line_y)
    half_w = np.where((lx > 140) & (lx < 235), 34.0, 24.0)
    is_wing = (l_arr[..., 2] > l_arr[..., 0] + 35.0) & (dist_line > 16.0)
    keep_lance = (dist_line <= half_w) & (~is_wing) & (lx <= 285)
    l_arr[~keep_lance] = 0.0
    lance_img = remove_enclosed_black(Image.fromarray(np.clip(l_arr, 0, 255).astype(np.uint8), "RGBA"), thresh=24.0)
    lance_vert = lance_img.rotate(-107.8, expand=True, resample=Image.Resampling.BICUBIC)
    lance_vert = feather_bottom(crop_rgba_tight(defringe_and_clean_alpha(lance_vert), pad=3), px=16)
    aspect_l = lance_vert.width / max(1, lance_vert.height)
    lh_new = 216
    lw_new = max(36, int(round(lh_new * aspect_l)))
    lance_L = lance_vert.resize((lw_new, lh_new), Image.Resampling.LANCZOS)
    lance_R = lance_L.transpose(Image.FLIP_LEFT_RIGHT)

    # Extract Glowing Angled Sapphire Capacitor Pylon (x=300..405, y=68..178)
    pylon_raw = clean_show.crop((300, 68, 405, 178))
    p_arr = np.array(pylon_raw).astype(np.float32)
    py, px = np.mgrid[0:p_arr.shape[0], 0:p_arr.shape[1]]
    p_arr[(px > 76) & (py > 68)] = 0.0
    pylon_L = remove_enclosed_black(crop_rgba_tight(defringe_and_clean_alpha(Image.fromarray(np.clip(p_arr, 0, 255).astype(np.uint8), "RGBA")), pad=2), thresh=26.0)
    pylon_L = pylon_L.resize((78, 82), Image.Resampling.LANCZOS)
    pylon_out_L = pylon_L.rotate(18, expand=True, resample=Image.Resampling.BICUBIC).resize((74, 78), Image.Resampling.LANCZOS)
    pylon_out_R = pylon_out_L.transpose(Image.FLIP_LEFT_RIGHT)

    # Assemble Sovereign Hyper-Arc Matrix with structural gold conduit struts connecting outer pylons to halo/lances
    guns = Image.new("RGBA", (1024, 682), (0, 0, 0, 0))
    draw = ImageDraw.Draw(guns)
    for sign in (-1, 1):
        draw.line([(512 + sign * 168, 138), (512 + sign * 244, 172)], fill=(198, 152, 74, 240), width=10)
        draw.line([(512 + sign * 168, 138), (512 + sign * 244, 172)], fill=(250, 232, 165, 245), width=4)
        draw.line([(512 + sign * 140, 206), (512 + sign * 82, 232)], fill=(198, 152, 74, 230), width=7)
        draw.line([(512 + sign * 140, 206), (512 + sign * 82, 232)], fill=(120, 225, 255, 220), width=2)
    paste_centered(guns, pylon_out_L, 266, 170)
    paste_centered(guns, pylon_out_R, 758, 170)
    paste_centered(guns, halo_sym, 512, 134)
    paste_centered(guns, lance_L, 344, 122)
    paste_centered(guns, lance_R, 680, 122)
    guns = defringe_and_clean_alpha(guns)

    full = Image.new("RGBA", (1024, 682), (0, 0, 0, 0))
    full.alpha_composite(t9_body)
    full.alpha_composite(guns)

    t9_body.save(os.path.join(ASSETS, "core-dynamo-t9-body.png"))
    guns.save(os.path.join(ASSETS, "core-dynamo-t9-guns.png"))
    full.save(os.path.join(ASSETS, "core-dynamo-t9.png"))
    print_metrics("DYNAMO T9", full, guns)
    return show_tight, full, t9_body, guns


def build_helix():
    # 1. Clean Showcase Render
    raw_show = Image.open(SHOW_SRCS["helix"])
    clean_show = defringe_and_clean_alpha(raw_show, from_black_bg=True, black_thresh=20.0)
    show_tight = crop_rgba_tight(clean_show, pad=12)
    show_tight.save(os.path.join(ASSETS, "core-helix-t9-showcase.png"))

    # 2. Clean & Upgrade Tier IX Rear-View Body (1024x682)
    t8_body = Image.open(os.path.join(ASSETS, "core-helix-t8-body.png")).convert("RGBA")
    arr_b = np.array(t8_body).astype(np.float32)
    h, w, _ = arr_b.shape
    yy, xx = np.mgrid[0:h, 0:w]
    tip_L = (yy < 270) & (xx > 325) & (xx < 462)
    tip_R = (yy < 270) & (xx > 562) & (xx < 699)
    arr_b[tip_L | tip_R] = 0.0
    t9_body = defringe_and_clean_alpha(Image.fromarray(np.clip(arr_b, 0, 255).astype(np.uint8), "RGBA"))
    t9_body = boost_painterly_radiance(t9_body, "helix")

    # 3. Extract Aether Prism Trident Cannon directly from AAA Helix Showcase
    # 3a. Star-Prism Focal Lance + Interlocking Gyro-Rings (x=148..768, y=88..276)
    prism_crop = clean_show.crop((148, 88, 768, 276))
    p_arr = np.array(prism_crop).astype(np.float32)
    ph, pw, _ = p_arr.shape
    py, px = np.mgrid[0:ph, 0:pw]
    is_purple_wing = (px < 265) & (p_arr[..., 0] > p_arr[..., 1] + 5.0) & (p_arr[..., 2] > 110.0)
    lance_cy = 72.0 + px * 0.078
    outside_cone = (px < 330) & (np.abs(py - lance_cy) > 38.0)
    cut_right = (px > 525) & (py > 135)
    p_arr[is_purple_wing | outside_cone | cut_right] = 0.0
    prism_img = remove_enclosed_black(Image.fromarray(np.clip(p_arr, 0, 255).astype(np.uint8), "RGBA"), thresh=32.0)
    prism_vert = prism_img.rotate(-86.5, expand=True, resample=Image.Resampling.BICUBIC)
    prism_vert = feather_bottom(crop_rgba_tight(defringe_and_clean_alpha(prism_vert), pad=3), px=12)
    pr_h = 266
    pr_w = max(84, int(round(pr_h * prism_vert.width / max(1, prism_vert.height))))
    prism_vert = prism_vert.resize((pr_w, pr_h), Image.Resampling.LANCZOS)

    # 3b. Twin Dual-Barrel Silver-White & Gold Squared-Muzzle Railguns (x=106..430, y=456..548)
    rail_crop = clean_show.crop((106, 456, 410, 546))
    r_arr = np.array(rail_crop).astype(np.float32)
    r_arr[:, 278:, :] = 0.0
    # Strip tiny purple shoulder sliver at top-right of stock (px>235, py<26)
    rh, rw, _ = r_arr.shape
    ry, rx = np.mgrid[0:rh, 0:rw]
    r_arr[(rx > 235) & (ry < 28) & (r_arr[..., 2] > r_arr[..., 1] + 15)] = 0.0
    rail_img = remove_enclosed_black(crop_rgba_tight(defringe_and_clean_alpha(Image.fromarray(np.clip(r_arr, 0, 255).astype(np.uint8), "RGBA")), pad=2), thresh=26.0)
    rail_vert = feather_bottom(rail_img.rotate(-90, expand=True, resample=Image.Resampling.BICUBIC), px=22)
    rail_h = 228
    rail_w = max(56, int(round(rail_h * rail_vert.width / max(1, rail_vert.height))))
    rail_L = rail_vert.resize((rail_w, rail_h), Image.Resampling.LANCZOS)
    rail_R = rail_L.transpose(Image.FLIP_LEFT_RIGHT)

    # 3c. Outer Crystal Prism Focus-Vanes (pure cyan crystal, zero black border box)
    vane_L = remove_enclosed_black(prism_vert.crop((0, 0, prism_vert.width, int(prism_vert.height * 0.54))), thresh=34.0)
    vane_L = feather_bottom(vane_L.resize((40, 104), Image.Resampling.LANCZOS).rotate(14, expand=True, resample=Image.Resampling.BICUBIC), px=14)
    vane_R = vane_L.transpose(Image.FLIP_LEFT_RIGHT)

    # 3d. Assemble symmetrically on 1024x682 guns layer
    guns = Image.new("RGBA", (1024, 682), (0, 0, 0, 0))
    draw = ImageDraw.Draw(guns)
    for sign in (-1, 1):
        p0 = (512 + sign * 84, 280)
        p1 = (512 + sign * 144, 248)
        p2 = (512 + sign * 144, 178)
        draw.line([p0, p1, p2], fill=(215, 182, 112, 235), width=8)
        draw.line([p0, p1, p2], fill=(245, 240, 220, 245), width=3)
        draw.line([(512 + sign * 144, 222), (512 + sign * 224, 220)], fill=(215, 182, 112, 230), width=6)
        draw.line([(512 + sign * 144, 222), (512 + sign * 224, 220)], fill=(120, 235, 255, 235), width=2)
        draw.line([(512 + sign * 130, 172), (512 + sign * 42, 146)], fill=(215, 182, 112, 220), width=6)
        draw.line([(512 + sign * 130, 172), (512 + sign * 42, 146)], fill=(120, 235, 255, 235), width=2)

    paste_centered(guns, vane_L, 286, 214)
    paste_centered(guns, vane_R, 738, 214)
    paste_centered(guns, rail_L, 366, 166)
    paste_centered(guns, rail_R, 658, 166)
    paste_centered(guns, prism_vert, 512, 144)
    guns = defringe_and_clean_alpha(guns)

    full = Image.new("RGBA", (1024, 682), (0, 0, 0, 0))
    full.alpha_composite(t9_body)
    full.alpha_composite(guns)

    t9_body.save(os.path.join(ASSETS, "core-helix-t9-body.png"))
    guns.save(os.path.join(ASSETS, "core-helix-t9-guns.png"))
    full.save(os.path.join(ASSETS, "core-helix-t9.png"))
    print_metrics("HELIX T9", full, guns)
    return show_tight, full, t9_body, guns


def build_meteor():
    # 1. Clean Showcase Render
    raw_show = Image.open(SHOW_SRCS["meteor"])
    clean_show = defringe_and_clean_alpha(raw_show, from_black_bg=True, black_thresh=20.0)
    show_tight = crop_rgba_tight(clean_show, pad=12)
    show_tight.save(os.path.join(ASSETS, "core-meteor-t9-showcase.png"))

    # 2. Clean & Upgrade Tier IX Rear-View Body (1024x682, STRICTLY HORNLESS!)
    t8_body = Image.open(os.path.join(ASSETS, "core-meteor-t8-body.png")).convert("RGBA")
    arr_b = np.array(t8_body).astype(np.float32)
    h, w, _ = arr_b.shape
    yy, xx = np.mgrid[0:h, 0:w]
    haze_band = (yy > 188) & (yy < 248) & (xx > 405) & (xx < 619) & (arr_b[..., 3] < 165.0)
    arr_b[haze_band] = 0.0
    t9_body = defringe_and_clean_alpha(Image.fromarray(np.clip(arr_b, 0, 255).astype(np.uint8), "RGBA"))
    t9_body = boost_painterly_radiance(t9_body, "meteor")

    # 3. Extract Solar Cataclysm Crucible from AAA Meteor Showcase + forged bronze shoulder cradle
    cruc_crop = clean_show.crop((225, 290, 495, 426))
    c_arr = np.array(cruc_crop).astype(np.float32)
    ch, cw, _ = c_arr.shape
    cy, cx = np.mgrid[0:ch, 0:cw]
    c_arr[(cy < 12) & (cx > 115)] = 0.0
    cruc_img = remove_enclosed_black(crop_rgba_tight(defringe_and_clean_alpha(Image.fromarray(np.clip(c_arr, 0, 255).astype(np.uint8), "RGBA")), pad=2), thresh=26.0)
    cruc_vert = cruc_img.rotate(-96.0, expand=True, resample=Image.Resampling.BICUBIC)
    cruc_vert = feather_bottom(crop_rgba_tight(defringe_and_clean_alpha(cruc_vert), pad=2), px=22)
    cw_v, ch_v = cruc_vert.size
    half_c = cruc_vert.crop((0, 0, cw_v // 2, ch_v))
    cruc_sym = Image.new("RGBA", (cw_v, ch_v), (0, 0, 0, 0))
    cruc_sym.alpha_composite(half_c, (0, 0))
    cruc_sym.alpha_composite(half_c.transpose(Image.FLIP_LEFT_RIGHT), (cw_v - half_c.width, 0))
    cruc_sym = cruc_sym.resize((164, 210), Image.Resampling.LANCZOS)

    mortar_crop = clean_show.crop((664, 226, 788, 342))
    m_arr = np.array(mortar_crop).astype(np.float32)
    mh, mw, _ = m_arr.shape
    my, mx = np.mgrid[0:mh, 0:mw]
    line_my = 28.0 + (mx - 28.0) * 0.85
    m_arr[np.abs(my - line_my) > 34.0] = 0.0
    mortar_img = remove_enclosed_black(crop_rgba_tight(defringe_and_clean_alpha(Image.fromarray(np.clip(m_arr, 0, 255).astype(np.uint8), "RGBA")), pad=2), thresh=26.0)
    mortar_vert = feather_bottom(crop_rgba_tight(defringe_and_clean_alpha(mortar_img.rotate(-42.0, expand=True, resample=Image.Resampling.BICUBIC)), pad=2), px=18)
    mortar_L = mortar_vert.resize((88, 134), Image.Resampling.LANCZOS)
    mortar_R = mortar_L.transpose(Image.FLIP_LEFT_RIGHT)

    ember_L = feather_bottom(mortar_L.resize((54, 118), Image.Resampling.LANCZOS), px=16)
    ember_R = ember_L.transpose(Image.FLIP_LEFT_RIGHT)

    t8_guns = Image.open(os.path.join(ASSETS, "core-meteor-t8-guns.png")).convert("RGBA")
    t8_cradle = crop_rgba_tight(t8_guns, pad=2).resize((352, 180), Image.Resampling.LANCZOS)

    guns = Image.new("RGBA", (1024, 682), (0, 0, 0, 0))
    draw = ImageDraw.Draw(guns)
    for sign in (-1, 1):
        draw.line([(512 + sign * 150, 148), (512 + sign * 218, 152)], fill=(195, 118, 42, 235), width=8)
        draw.line([(512 + sign * 150, 148), (512 + sign * 218, 152)], fill=(252, 200, 96, 240), width=3)
    paste_centered(guns, ember_L, 294, 146)
    paste_centered(guns, ember_R, 730, 146)
    paste_centered(guns, mortar_L, 368, 114)
    paste_centered(guns, mortar_R, 656, 114)
    paste_centered(guns, t8_cradle, 512, 136)
    paste_centered(guns, cruc_sym, 512, 114)
    guns = defringe_and_clean_alpha(guns)

    full = Image.new("RGBA", (1024, 682), (0, 0, 0, 0))
    full.alpha_composite(t9_body)
    full.alpha_composite(guns)

    t9_body.save(os.path.join(ASSETS, "core-meteor-t9-body.png"))
    guns.save(os.path.join(ASSETS, "core-meteor-t9-guns.png"))
    full.save(os.path.join(ASSETS, "core-meteor-t9.png"))
    print_metrics("METEOR T9", full, guns)
    return show_tight, full, t9_body, guns


def make_verify_sheet(results):
    col_w, row_h = 420, 320
    sheet = Image.new("RGB", (col_w * 4, row_h * 3 + 36), (10, 13, 24))
    draw = ImageDraw.Draw(sheet)
    headers = ["TIER IX SHOWCASE", "REAR-VIEW FULL (DEPLOYED)", "REAR-VIEW IDLE (WEAPONS HIDDEN)", "ISOLATED TIER IX WEAPON"]
    for c, htxt in enumerate(headers):
        draw.text((c * col_w + 18, 10), htxt, fill=(180, 230, 255))

    for r, (label_name, imgs) in enumerate(results):
        y0 = 36 + r * row_h
        for c, im in enumerate(imgs):
            x0 = c * col_w
            bg_col = (14, 18, 32) if c < 2 else (22, 26, 40)
            draw.rectangle([x0 + 4, y0 + 4, x0 + col_w - 4, y0 + row_h - 4], fill=bg_col, outline=(48, 62, 92))
            thumb = im.copy()
            thumb.thumbnail((col_w - 24, row_h - 32), Image.Resampling.LANCZOS)
            px = x0 + (col_w - thumb.width) // 2
            py = y0 + (row_h - thumb.height) // 2 + 8
            sheet.paste(thumb, (px, py), thumb)
        draw.text((12, y0 + 10), label_name, fill=(255, 224, 120))

    out_path = os.path.join(SCRATCH, "v429_tier9_split_verify.png")
    sheet.save(out_path)
    art_out = os.path.join(BRAIN, "v429_t9_models_sheet.png")
    sheet.save(art_out)
    print(f"SAVED VERIFY SHEET -> {out_path}")
    print(f"SAVED ARTIFACT SHEET -> {art_out}")


def main():
    d = build_dynamo()
    h = build_helix()
    m = build_meteor()
    make_verify_sheet([
        ("DYNAMO · ASTRAL TEMPEST EMPRESS", d),
        ("HELIX · CELESTIAL PRISM PARAGON", h),
        ("METEOR · SUPERNOVA FORGE SOVEREIGN", m),
    ])


if __name__ == "__main__":
    main()
