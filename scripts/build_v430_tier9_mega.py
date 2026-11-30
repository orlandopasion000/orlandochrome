import math
import os
import numpy as np
from PIL import Image, ImageDraw, ImageEnhance
from scipy.ndimage import distance_transform_edt, label

ROOT = r"C:\Users\Orlando\.gemini\antigravity\scratch\chrome-taskbar-command-center"
ASSETS = os.path.join(ROOT, "assets")
SCRATCH = os.path.join(ROOT, "scratch")
ARCHIVE_429 = os.path.join(SCRATCH, "v429_archive")
BRAIN = r"C:\Users\Orlando\.gemini\antigravity\brain\15adc93a-4633-48b3-91ab-72d7cbd3f039"
os.makedirs(SCRATCH, exist_ok=True)


def harden_solid(img: Image.Image, alpha_thresh: float = 192.0, min_comp_px: int = 80) -> Image.Image:
    """Strip outer translucent haze/bloom before cropping parts so no pale box halos ever survive."""
    rgba = img.convert("RGBA")
    arr = np.array(rgba).astype(np.float32)
    alpha = arr[..., 3]
    solid = alpha >= alpha_thresh
    labeled, n = label(solid)
    if n > 0:
        counts = np.bincount(labeled.ravel())
        counts[0] = 0
        keep = counts >= min_comp_px
        solid = keep[labeled]
    # Soft 1.5px anti-aliased ramp inward only on true solid perimeter
    dist_out = distance_transform_edt(~solid)
    ramp = np.where(solid, 255.0, np.where((dist_out <= 1.5) & (alpha > 90.0), alpha * np.clip(1.5 - dist_out, 0.0, 1.0), 0.0))
    arr[..., 3] = np.clip(ramp, 0.0, 255.0)
    return defringe_and_clean_alpha(Image.fromarray(arr.astype(np.uint8), "RGBA"))


def keep_largest_component(img: Image.Image, thresh: float = 40.0) -> Image.Image:
    arr = np.array(img.convert("RGBA"))
    mask = arr[..., 3] > thresh
    labeled, n = label(mask)
    if n <= 1:
        return img
    counts = np.bincount(labeled.ravel())
    counts[0] = 0
    best = int(np.argmax(counts))
    arr[labeled != best] = 0
    return Image.fromarray(arr, "RGBA")


def defringe_and_clean_alpha(img: Image.Image, from_black_bg: bool = False, black_thresh: float = 20.0) -> Image.Image:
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
        edge_band = (~ext_bg) & (dist_from_bg <= 2.0) & (max_c < (black_thresh + 26.0))
        a_out = np.where(ext_bg, 0.0, 255.0)
        ramp = np.clip((max_c - 10.0) / 34.0, 0.0, 1.0)
        a_out = np.where(edge_band, ramp * 255.0, a_out)
        alpha = a_out

    alpha = np.where(alpha < 28.0, 0.0, alpha)
    labeled_fg, n_fg = label(alpha > 24.0)
    if n_fg > 1:
        counts = np.bincount(labeled_fg.ravel())
        counts[0] = 0
        keep = counts >= 32
        alpha = np.where(keep[labeled_fg], alpha, 0.0)

    solid_mask = alpha >= 225.0
    if np.any(solid_mask):
        dist_to_solid, indices = distance_transform_edt(~solid_mask, return_indices=True)
        iy, ix = indices
        edge_fix = (alpha > 0.0) & (~solid_mask) & (dist_to_solid <= 4.5)
        for ch in range(3):
            clean_ch = rgb[..., ch][iy, ix]
            blend = np.clip((225.0 - alpha) / 170.0, 0.35, 0.90)
            rgb[..., ch] = np.where(edge_fix, rgb[..., ch] * (1.0 - blend) + clean_ch * blend, rgb[..., ch])

    rgb = np.where((alpha > 0)[..., None], rgb, 0.0)
    out = np.zeros((h, w, 4), dtype=np.uint8)
    out[..., :3] = np.clip(rgb, 0, 255).astype(np.uint8)
    out[..., 3] = np.clip(alpha, 0, 255).astype(np.uint8)
    return Image.fromarray(out, mode="RGBA")


def crop_rgba_tight(img: Image.Image, pad: int = 4) -> Image.Image:
    arr = np.array(img)
    ys, xs = np.where(arr[..., 3] > 28)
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


def mirror_symmetric(img_1024: Image.Image) -> Image.Image:
    w, h = img_1024.size
    left = img_1024.crop((0, 0, w // 2, h))
    right = left.transpose(Image.FLIP_LEFT_RIGHT)
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    out.alpha_composite(left, (0, 0))
    out.alpha_composite(right, (w // 2, 0))
    return out


def feather_crop_sides(img: Image.Image, left_px: int = 0, right_px: int = 0, top_px: int = 0, bot_px: int = 0) -> Image.Image:
    """Narrow internal joint feathering ONLY (only called on hidden underside seams tucked behind armor)."""
    arr = np.array(img.convert("RGBA")).astype(np.float32)
    h, w, _ = arr.shape
    mask = np.ones((h, w), dtype=np.float32)
    if left_px > 0:
        x = np.arange(w, dtype=np.float32)[None, :]
        mask *= np.clip(x / float(left_px), 0.0, 1.0)
    if right_px > 0:
        x = np.arange(w, dtype=np.float32)[None, :]
        mask *= np.clip((w - 1 - x) / float(right_px), 0.0, 1.0)
    if top_px > 0:
        y = np.arange(h, dtype=np.float32)[:, None]
        mask *= np.clip(y / float(top_px), 0.0, 1.0)
    if bot_px > 0:
        y = np.arange(h, dtype=np.float32)[:, None]
        mask *= np.clip((h - 1 - y) / float(bot_px), 0.0, 1.0)
    arr[..., 3] *= mask
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA")


def shift_palette(img: Image.Image, r_mul=1.0, g_mul=1.0, b_mul=1.0, sat_mul=1.0) -> Image.Image:
    rgb = img.convert("RGB")
    if sat_mul != 1.0:
        rgb = ImageEnhance.Color(rgb).enhance(sat_mul)
    arr = np.array(rgb).astype(np.float32)
    arr[..., 0] *= r_mul
    arr[..., 1] *= g_mul
    arr[..., 2] *= b_mul
    r, g, b = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB").split()
    _, _, _, a = img.convert("RGBA").split()
    return Image.merge("RGBA", (r, g, b, a))


def enhance_mega_finish(img: Image.Image, mode: str) -> Image.Image:
    arr = np.array(img).astype(np.float32)
    rgb = arr[..., :3]
    a = arr[..., 3]
    lum = (rgb[..., 0] * 0.299 + rgb[..., 1] * 0.587 + rgb[..., 2] * 0.114) / 255.0
    if mode == "meteor":
        hot = np.clip((rgb[..., 0] - 135.0) / 120.0, 0.0, 1.0) * np.clip((rgb[..., 1] - 40.0) / 180.0, 0.0, 1.0)
        cobalt = np.clip((rgb[..., 2] - rgb[..., 0] - 20.0) / 130.0, 0.0, 1.0)
        rgb[..., 0] += hot * 22.0
        rgb[..., 1] += hot * 28.0 + cobalt * 12.0
        rgb[..., 2] += hot * 14.0 + cobalt * 24.0
    elif mode == "helix":
        cyan_dom = np.clip((rgb[..., 2] + rgb[..., 1] - 1.5 * rgb[..., 0]) / 190.0, 0.0, 1.0)
        rgb[..., 0] += (lum > 0.74) * 12.0
        rgb[..., 1] += cyan_dom * 20.0 + (lum > 0.72) * 14.0
        rgb[..., 2] += cyan_dom * 24.0 + (lum > 0.70) * 16.0
    else:
        blue_dom = np.clip((rgb[..., 2] - rgb[..., 0]) / 115.0, 0.0, 1.0)
        gold_dom = np.clip((rgb[..., 0] - rgb[..., 2]) / 105.0, 0.0, 1.0) * np.clip(rgb[..., 1] / 170.0, 0.0, 1.0)
        rgb[..., 0] += gold_dom * 22.0 + blue_dom * 6.0
        rgb[..., 1] += gold_dom * 18.0 + blue_dom * 20.0
        rgb[..., 2] += blue_dom * 26.0 + (lum > 0.72) * 12.0

    out = np.zeros_like(arr, dtype=np.uint8)
    out[..., :3] = np.clip(rgb, 0, 255).astype(np.uint8)
    out[..., 3] = np.clip(a, 0, 255).astype(np.uint8)
    res = Image.fromarray(out, "RGBA")
    r_c, g_c, b_c, a_c = res.split()
    rgb_img = ImageEnhance.Contrast(ImageEnhance.Sharpness(Image.merge("RGB", (r_c, g_c, b_c))).enhance(1.16)).enhance(1.06)
    r2, g2, b2 = rgb_img.split()
    return Image.merge("RGBA", (r2, g2, b2, a_c))


# ══════════════════════════════════════════════════════════════════════════════
# 1. METEOR DRAGON — SUPERNOVA FORGE SOVEREIGN (Zero Haze Boxes, Intact Lobes)
# ══════════════════════════════════════════════════════════════════════════════
def build_meteor_v430():
    base_body = Image.open(os.path.join(ASSETS, "core-meteor-t8-body.png")).convert("RGBA")
    show_v429 = Image.open(os.path.join(ARCHIVE_429, "core-meteor-t9-showcase.png")).convert("RGBA")
    guns_v429 = Image.open(os.path.join(ARCHIVE_429, "core-meteor-t9-guns.png")).convert("RGBA")
    t8_guns = Image.open(os.path.join(ASSETS, "core-meteor-t8-guns.png")).convert("RGBA")

    # Harden solid edges cleanly BEFORE cutting ANY parts -> zero rectangular haze!
    clean_t8 = harden_solid(base_body, alpha_thresh=185.0, min_comp_px=90)

    # 1. INTACT Left Wing extending all the way to center spine (x=475) so inner root hides completely under torso/armor!
    wing_raw_L = clean_t8.crop((0, 75, 475, 578))
    wl_arr = np.array(wing_raw_L).astype(np.float32)
    wly, wlx = np.mgrid[0:wl_arr.shape[0], 0:wl_arr.shape[1]]
    # Remove only lower-right hindleg/tail overlap safely below wing membrane
    wl_arr[(wlx > 338) & (wly > 300)] = 0.0
    # Smoothly feather far-right hidden spine margin (x=430..475)
    inner_fade = np.clip((472.0 - wlx) / 42.0, 0.0, 1.0)
    wl_arr[..., 3] *= inner_fade
    wing_intact_L = keep_largest_component(crop_rgba_tight(Image.fromarray(wl_arr.astype(np.uint8), "RGBA"), pad=2))

    # Upper Vast Swept Wing Blade (+8 deg lifted upward, inner root tucks behind torso/shoulder!)
    upper_wing_L = wing_intact_L.resize((458, 344), Image.Resampling.LANCZOS).rotate(-8, expand=True, resample=Image.Resampling.BICUBIC)

    # Lower SPLIT TRAILING VOLCANIC LOBE: FULL INTACT WING scaled down & angled trailing back-down!
    lobe_L = shift_palette(wing_intact_L, r_mul=1.06, g_mul=0.88, b_mul=0.82).resize((332, 226), Image.Resampling.LANCZOS).rotate(22, expand=True, resample=Image.Resampling.BICUBIC)

    # 2. Forelimbs + Heavier Armored Talons (cut cleanly to solid claw+arm pixels only)
    fl_raw = clean_t8.crop((275, 255, 440, 398))
    fl_arr = np.array(fl_raw).astype(np.float32)
    fy, fx = np.mgrid[0:fl_arr.shape[0], 0:fl_arr.shape[1]]
    fl_arr[(fy < 22) & (fx < 82)] = 0.0
    fl_clean = keep_largest_component(Image.fromarray(fl_arr.astype(np.uint8), "RGBA"))
    forelimb_L = fl_clean.resize((int(fl_clean.width * 1.42), int(fl_clean.height * 1.36)), Image.Resampling.LANCZOS).rotate(-22, expand=True, resample=Image.Resampling.BICUBIC)

    # 3. Heavy Hindlegs cleanly extracted without glow smudge
    hind_raw = clean_t8.crop((344, 386, 468, 538))
    hind_clean = feather_crop_sides(keep_largest_component(hind_raw), right_px=14)
    hind_L = hind_clean.resize((int(hind_clean.width * 1.15), int(hind_clean.height * 1.12)), Image.Resampling.LANCZOS)

    # 4. Crisp Solid Bronze-Gold Forge Crucible Chambers (zero hazy square glow!)
    clean_t8_guns = harden_solid(t8_guns, alpha_thresh=195.0, min_comp_px=80)
    clean_v429_guns = harden_solid(guns_v429, alpha_thresh=195.0, min_comp_px=80)

    tg_w, tg_h = clean_t8_guns.size
    forge_core_real = keep_largest_component(crop_rgba_tight(clean_t8_guns.crop((int(tg_w * 0.25), 0, int(tg_w * 0.75), tg_h)), pad=2)).resize((104, 102), Image.Resampling.LANCZOS)
    fc_arr = np.array(forge_core_real).astype(np.float32)
    fcy, fcx = np.mgrid[0:fc_arr.shape[0], 0:fc_arr.shape[1]].astype(np.float32)
    rad_fc = np.hypot((fcx - 52) / 48.0, (fcy - 51) / 47.0)
    fc_arr[..., 3] *= np.clip((1.02 - rad_fc) / 0.14, 0.0, 1.0)
    forge_core_real = defringe_and_clean_alpha(Image.fromarray(fc_arr.astype(np.uint8), "RGBA"))

    mortar_pod = keep_largest_component(crop_rgba_tight(clean_v429_guns.crop((315, 36, 422, 182)), pad=2))
    shoulder_chamber_L = mortar_pod.resize((92, 108), Image.Resampling.LANCZOS).rotate(26, expand=True, resample=Image.Resampling.BICUBIC)

    # 5. Rebuilt Front-Heavy Torso (strictly central vertebrae/ribs x=440..584 so no square wingpit boxes!)
    torso_col = clean_t8.crop((438, 178, 586, 515))
    torso_mega = feather_crop_sides(torso_col, left_px=14, right_px=14).resize((236, 355), Image.Resampling.LANCZOS)

    head_col = clean_t8.crop((448, 42, 576, 232))
    head_mega = feather_crop_sides(head_col, left_px=10, right_px=10, bot_px=16).resize((180, 206), Image.Resampling.LANCZOS)

    tail_col = clean_t8.crop((452, 458, 572, 616))
    tail_mega = feather_crop_sides(tail_col, left_px=10, right_px=10, top_px=12).resize((148, 175), Image.Resampling.LANCZOS)

    fin_spear = keep_largest_component(crop_rgba_tight(clean_t8.crop((412, 558, 612, 681)), pad=2))
    wt_raw = clean_t8.crop((4, 240, 178, 486))
    wingtip_blade = keep_largest_component(crop_rgba_tight(wt_raw, pad=2))
    fluke_L = wingtip_blade.resize((112, 114), Image.Resampling.LANCZOS).rotate(54, expand=True, resample=Image.Resampling.BICUBIC)
    steering_fin = Image.new("RGBA", (300, 155), (0, 0, 0, 0))
    paste_centered(steering_fin, fluke_L, 84, 82)
    paste_centered(steering_fin, fluke_L.transpose(Image.FLIP_LEFT_RIGHT), 216, 82)
    paste_centered(steering_fin, fin_spear.resize((168, 120), Image.Resampling.LANCZOS), 150, 74)
    steering_fin = crop_rgba_tight(steering_fin, pad=2)

    body = Image.new("RGBA", (1024, 682), (0, 0, 0, 0))
    paste_centered(body, lobe_L, 286, 444)
    paste_centered(body, upper_wing_L, 238, 224)
    paste_centered(body, forelimb_L, 344, 226)
    paste_centered(body, hind_L, 412, 434)
    paste_centered(body, shoulder_chamber_L, 396, 212)
    body = mirror_symmetric(body)

    paste_centered(body, tail_mega, 512, 496)
    paste_centered(body, steering_fin, 512, 608)
    paste_centered(body, torso_mega, 512, 336)

    f_pair = Image.new("RGBA", (1024, 682), (0, 0, 0, 0))
    paste_centered(f_pair, forge_core_real, 424, 250)
    f_pair = mirror_symmetric(f_pair)
    body.alpha_composite(f_pair)

    paste_centered(body, head_mega, 512, 114)
    body = enhance_mega_finish(defringe_and_clean_alpha(body), "meteor")

    # Weapon layer cleanly hardened
    cruc_center = keep_largest_component(crop_rgba_tight(clean_v429_guns.crop((412, 4, 612, 218)), pad=2)).resize((188, 218), Image.Resampling.LANCZOS)
    mortar_L = keep_largest_component(crop_rgba_tight(clean_v429_guns.crop((315, 36, 422, 182)), pad=2)).resize((98, 146), Image.Resampling.LANCZOS)
    ember_L = keep_largest_component(crop_rgba_tight(clean_v429_guns.crop((258, 72, 326, 206)), pad=2)).resize((62, 132), Image.Resampling.LANCZOS)
    cradle = crop_rgba_tight(clean_t8_guns, pad=2).resize((372, 174), Image.Resampling.LANCZOS)

    guns = Image.new("RGBA", (1024, 682), (0, 0, 0, 0))
    paste_centered(guns, ember_L, 286, 152)
    paste_centered(guns, ember_L.transpose(Image.FLIP_LEFT_RIGHT), 738, 152)
    paste_centered(guns, mortar_L, 384, 124)
    paste_centered(guns, mortar_L.transpose(Image.FLIP_LEFT_RIGHT), 640, 124)
    paste_centered(guns, cradle, 512, 156)
    paste_centered(guns, cruc_center, 512, 118)
    guns = defringe_and_clean_alpha(guns)

    full = Image.new("RGBA", (1024, 682), (0, 0, 0, 0))
    full.alpha_composite(body)
    full.alpha_composite(guns)

    sc = show_v429.copy()
    sc_w, sc_h = sc.size
    sc_fluke = steering_fin.resize((180, 98), Image.Resampling.LANCZOS).rotate(34, expand=True)
    sc.alpha_composite(sc_fluke, (int(sc_w * 0.69), int(sc_h * 0.72)))
    sc_heart = forge_core_real.resize((84, 82), Image.Resampling.LANCZOS)
    sc.alpha_composite(sc_heart, (int(sc_w * 0.34), int(sc_h * 0.31)))
    sc.save(os.path.join(ASSETS, "core-meteor-t9-showcase.png"))

    body.save(os.path.join(ASSETS, "core-meteor-t9-body.png"))
    guns.save(os.path.join(ASSETS, "core-meteor-t9-guns.png"))
    full.save(os.path.join(ASSETS, "core-meteor-t9.png"))
    return full, body, guns, sc


# ══════════════════════════════════════════════════════════════════════════════
# 2. HELIX UNICORN — CELESTIAL PRISM PARAGON (Strictly 4 Hooves, Anchored Crystal Wings)
# ══════════════════════════════════════════════════════════════════════════════
def build_helix_v430():
    base_body = Image.open(os.path.join(ASSETS, "core-helix-t8-body.png")).convert("RGBA")
    show_v429 = Image.open(os.path.join(ARCHIVE_429, "core-helix-t9-showcase.png")).convert("RGBA")
    guns_v429 = Image.open(os.path.join(ARCHIVE_429, "core-helix-t9-guns.png")).convert("RGBA")

    clean_t8 = harden_solid(base_body, alpha_thresh=185.0, min_comp_px=75)
    b_arr = np.array(clean_t8).astype(np.float32)
    h, w, _ = b_arr.shape
    yy, xx = np.mgrid[0:h, 0:w]
    tip_L = (yy < 270) & (xx > 325) & (xx < 462)
    tip_R = (yy < 270) & (xx > 562) & (xx < 699)
    b_arr[tip_L | tip_R] = 0.0
    clean_t8 = Image.fromarray(b_arr.astype(np.uint8), "RGBA")

    # 1. Great Swept Primary Feathered Wing
    wing_src_L = clean_t8.crop((0, 125, 440, 468))
    wing_swept_L = keep_largest_component(crop_rgba_tight(wing_src_L, pad=2)).resize((452, 305), Image.Resampling.LANCZOS).rotate(12, expand=True, resample=Image.Resampling.BICUBIC)

    # 2. Hinged Angular Crystal Wing Layer (single sleek intact lance pinion anchored solidly into shoulder mount!)
    clean_v429_guns = harden_solid(guns_v429, alpha_thresh=195.0, min_comp_px=80)
    raw_prism = keep_largest_component(crop_rgba_tight(clean_v429_guns.crop((445, 8, 579, 286)), pad=2))
    crystal_spear = keep_largest_component(crop_rgba_tight(raw_prism.crop((14, 0, raw_prism.width - 14, int(raw_prism.height * 0.62))), pad=2))

    # Build clean anchored twin-blade hinged crystal wing (seamlessly anchored into shoulder saddle with zero flat cut edge!)
    crystal_wing_L = Image.new("RGBA", (420, 250), (0, 0, 0, 0))
    blade_main = feather_crop_sides(crystal_spear.resize((72, 240), Image.Resampling.LANCZOS), bot_px=22).rotate(54, expand=True, resample=Image.Resampling.BICUBIC)
    blade_sub = feather_crop_sides(crystal_spear.resize((52, 165), Image.Resampling.LANCZOS), bot_px=18).rotate(38, expand=True, resample=Image.Resampling.BICUBIC)
    paste_centered(crystal_wing_L, blade_sub, 258, 152)
    paste_centered(crystal_wing_L, blade_main, 224, 126)
    crystal_wing_L = defringe_and_clean_alpha(crop_rgba_tight(crystal_wing_L, pad=2))

    # 3. Center Torso + Neck + Tail ONLY (x = 446..578 -> STRICTLY EXCLUDES ALL T8 OUTER HOOVES so ONLY 4 HOOVES EXIST!)
    torso_arr = np.array(clean_t8).astype(np.float32)
    t_clear = (yy > 335) & ((xx < 452) | (xx > 572))
    torso_arr[t_clear] = 0.0
    clean_center = Image.fromarray(torso_arr.astype(np.uint8), "RGBA")

    torso_col = clean_center.crop((410, 185, 614, 598))
    torso_tall = feather_crop_sides(torso_col, left_px=12, right_px=12, top_px=10).resize((244, 442), Image.Resampling.LANCZOS)

    # Keep FULL intact unicorn ears & brow from y=118 (never chop ears!)
    neck_src = clean_t8.crop((454, 118, 570, 272))
    neck_tall = neck_src.resize((138, 192), Image.Resampling.LANCZOS)
    # Full intact central horn spear seated deeply between ears (zero gap!)
    horn_spear = feather_crop_sides(crop_rgba_tight(crystal_spear.resize((42, 148), Image.Resampling.LANCZOS), pad=0), bot_px=18)

    # 4. Left-Pair Equine Legs (1 foreleg + 1 hindleg = 2 hooves per side = 4 HOOVES TOTAL!)
    leg_pair_raw = clean_t8.crop((372, 325, 456, 568))
    leg_pair_L = feather_crop_sides(leg_pair_raw, right_px=12, top_px=14).resize((104, 274), Image.Resampling.LANCZOS)
    flank_wing_L = feather_crop_sides(crystal_spear.resize((40, 118), Image.Resampling.LANCZOS), bot_px=18).rotate(154, expand=True, resample=Image.Resampling.BICUBIC)

    tail_col = clean_t8.crop((444, 425, 580, 598))
    tail_long = feather_crop_sides(tail_col, left_px=10, right_px=10, top_px=16).resize((162, 214), Image.Resampling.LANCZOS)

    body = Image.new("RGBA", (1024, 682), (0, 0, 0, 0))
    paste_centered(body, wing_swept_L, 212, 316)
    # Anchored flush into shoulder armor (no floating air gap!)
    paste_centered(body, crystal_wing_L, 330, 194)
    paste_centered(body, flank_wing_L, 412, 392)
    paste_centered(body, leg_pair_L, 418, 464)
    body = mirror_symmetric(body)

    paste_centered(body, tail_long, 512, 574)
    paste_centered(body, torso_tall, 512, 388)
    paste_centered(body, neck_tall, 512, 186)
    # Seated solidly between the ears onto the brow armor (zero gap!)
    paste_centered(body, horn_spear, 512, 92)

    body = enhance_mega_finish(defringe_and_clean_alpha(body), "helix")

    # Weapons Layer: Straight Silver-Cyan Dual-Barrel Cannons + Central Star-Prism Lance
    rail_L = keep_largest_component(crop_rgba_tight(clean_v429_guns.crop((312, 48, 422, 286)), pad=2)).resize((86, 224), Image.Resampling.LANCZOS)
    center_lance = raw_prism.resize((126, 266), Image.Resampling.LANCZOS)

    guns = Image.new("RGBA", (1024, 682), (0, 0, 0, 0))
    dr = ImageDraw.Draw(guns)
    for sign in (-1, 1):
        dr.line([(512 + sign * 86, 260), (512 + sign * 150, 236)], fill=(215, 225, 235, 255), width=7)
        dr.line([(512 + sign * 86, 260), (512 + sign * 150, 236)], fill=(56, 238, 255, 255), width=2)
    paste_centered(guns, rail_L, 358, 152)
    paste_centered(guns, rail_L.transpose(Image.FLIP_LEFT_RIGHT), 666, 152)
    paste_centered(guns, center_lance, 512, 140)
    guns = defringe_and_clean_alpha(guns)

    full = Image.new("RGBA", (1024, 682), (0, 0, 0, 0))
    full.alpha_composite(body)
    full.alpha_composite(guns)

    sc = show_v429.copy()
    sc_w, sc_h = sc.size
    sc_spur = crystal_spear.resize((42, 114), Image.Resampling.LANCZOS).rotate(142, expand=True)
    sc.alpha_composite(sc_spur, (int(sc_w * 0.56), int(sc_h * 0.45)))
    sc.save(os.path.join(ASSETS, "core-helix-t9-showcase.png"))

    body.save(os.path.join(ASSETS, "core-helix-t9-body.png"))
    guns.save(os.path.join(ASSETS, "core-helix-t9-guns.png"))
    full.save(os.path.join(ASSETS, "core-helix-t9.png"))
    return full, body, guns, sc


# ══════════════════════════════════════════════════════════════════════════════
# 3. DYNAMO PRINCESS — ASTRAL TEMPEST EMPRESS (Clean 3-Layer Wings, Split War-Mantle, Zero Stubs)
# ══════════════════════════════════════════════════════════════════════════════
def build_dynamo_v430():
    base_body = Image.open(os.path.join(ASSETS, "core-dynamo-t8-body.png")).convert("RGBA")
    show_v429 = Image.open(os.path.join(ARCHIVE_429, "core-dynamo-t9-showcase.png")).convert("RGBA")
    guns_v429 = Image.open(os.path.join(ARCHIVE_429, "core-dynamo-t9-guns.png")).convert("RGBA")

    clean_t8 = harden_solid(base_body, alpha_thresh=185.0, min_comp_px=75)
    b_arr = np.array(clean_t8).astype(np.float32)
    h, w, _ = b_arr.shape
    yy, xx = np.mgrid[0:h, 0:w]
    max_rgb = b_arr[..., :3].max(axis=2)
    dark_arc = (yy < 330) & (xx > 345) & (xx < 679) & (max_rgb < 34.0)
    floating_shards = (yy < 240) & ((xx < 260) | (xx > 764))
    b_arr[dark_arc | floating_shards] = 0.0
    clean_t8 = Image.fromarray(b_arr.astype(np.uint8), "RGBA")

    # 1. Clean INTACT Feathered Wing Fan from T8 (`x = 0..388, y = 125..535`)
    wing_src_L = clean_t8.crop((0, 125, 386, 535))
    wing_clean_L = keep_largest_component(crop_rgba_tight(wing_src_L, pad=2))

    # Build THREE CLEAN, FULLY INTACT FEATHERED WING TIERS (zero horizontal cuts, zero stray chevron specks!):
    # Tier 1 (Top): Sky-Blue & Gold High-Soaring Upper Pinion Fan (+22 deg lifted)
    wing_top_L = shift_palette(wing_clean_L, r_mul=0.92, g_mul=1.18, b_mul=1.14, sat_mul=1.12).resize((295, 212), Image.Resampling.LANCZOS).rotate(-22, expand=True, resample=Image.Resampling.BICUBIC)
    # Tier 2 (Middle): Broad Royal-Sapphire Pinions
    wing_mid_L = wing_clean_L.resize((384, 268), Image.Resampling.LANCZOS).rotate(-2, expand=True, resample=Image.Resampling.BICUBIC)
    # Tier 3 (Lower): Deep Amethyst-Violet Lower Pinions sweeping around Split War-Mantle
    wing_bot_L = shift_palette(wing_clean_L, r_mul=1.15, g_mul=0.72, b_mul=1.08, sat_mul=1.18).resize((282, 198), Image.Resampling.LANCZOS).rotate(24, expand=True, resample=Image.Resampling.BICUBIC)

    # 2. Regal Split War-Mantle + Clean Center Golden Boots & Greaves (ZERO white box mist or cut hip edge!)
    skirt_raw_L = clean_t8.crop((245, 368, 464, 678))
    sk_arr = np.array(skirt_raw_L).astype(np.float32)
    sky, skx = np.mgrid[0:sk_arr.shape[0], 0:sk_arr.shape[1]]
    sk_arr[skx > 202] = 0.0
    mantle_L = keep_largest_component(Image.fromarray(sk_arr.astype(np.uint8), "RGBA")).resize((246, 304), Image.Resampling.LANCZOS).rotate(18, expand=True, resample=Image.Resampling.BICUBIC)

    legs_crop = clean_t8.crop((460, 412, 564, 672))
    lg_arr = np.array(legs_crop).astype(np.float32)
    lgy, lgx = np.mgrid[0:lg_arr.shape[0], 0:lg_arr.shape[1]].astype(np.float32)
    max_half_w = 50.0 - (lgy / 260.0) * 19.0
    leg_mask = np.abs(lgx - 52.0) <= max_half_w
    r_c, g_c, b_c = lg_arr[..., 0], lg_arr[..., 1], lg_arr[..., 2]
    chroma = np.maximum(np.maximum(r_c, g_c), b_c) - np.minimum(np.minimum(r_c, g_c), b_c)
    white_lace = (r_c > 215) & (g_c > 215) & (b_c > 215) & (chroma < 28) & (np.abs(lgx - 52.0) > 22.0) & (lgy > 76.0)
    lg_arr[~leg_mask | white_lace] = 0.0
    legs_center = keep_largest_component(Image.fromarray(lg_arr.astype(np.uint8), "RGBA"))

    upper_body = clean_t8.crop((364, 178, 660, 468))
    ub_arr = np.array(upper_body).astype(np.float32)
    uby, ubx = np.mgrid[0:ub_arr.shape[0], 0:ub_arr.shape[1]].astype(np.float32)
    # Smooth V-waist feather along center petticoat chevron (zero horizontal cutoff bar!)
    v_cut = 232.0 + (296.0 * 0.5 - np.abs(ubx - 148.0)) * 0.35
    v_alpha = np.clip((v_cut - uby) / 20.0 + 0.5, 0.0, 1.0)
    ub_arr[..., 3] *= v_alpha
    upper_body = feather_crop_sides(Image.fromarray(ub_arr.astype(np.uint8), "RGBA"), left_px=10, right_px=10)

    clean_v429_guns = harden_solid(guns_v429, alpha_thresh=195.0, min_comp_px=75)
    oct_patch = clean_v429_guns.crop((460, 62, 564, 174))
    oc_arr = np.array(oct_patch).astype(np.float32)
    ocy, ocx = np.mgrid[0:oc_arr.shape[0], 0:oc_arr.shape[1]].astype(np.float32)
    oc_rad = np.hypot((ocx - 52.0) / 48.0, (ocy - 56.0) / 52.0)
    oc_arr[oc_rad > 1.0] = 0.0
    oct_crown_real = keep_largest_component(Image.fromarray(oc_arr.astype(np.uint8), "RGBA")).resize((88, 96), Image.Resampling.LANCZOS)

    bm_patch = clean_v429_guns.crop((306, 74, 412, 186))
    back_mount_L = keep_largest_component(bm_patch).resize((68, 76), Image.Resampling.LANCZOS).rotate(-14, expand=True)

    body = Image.new("RGBA", (1024, 682), (0, 0, 0, 0))
    paste_centered(body, wing_bot_L, 282, 430)
    paste_centered(body, wing_mid_L, 212, 310)
    paste_centered(body, wing_top_L, 314, 194)
    paste_centered(body, mantle_L, 344, 526)
    paste_centered(body, back_mount_L, 424, 240)
    body = mirror_symmetric(body)

    paste_centered(body, legs_center, 512, 536)
    paste_centered(body, upper_body, 512, 326)
    paste_centered(body, oct_crown_real, 512, 160)

    body = enhance_mega_finish(defringe_and_clean_alpha(body), "dynamo")

    halo_emblem = crop_rgba_tight(clean_v429_guns.crop((228, 10, 796, 240)), pad=2)
    guns = Image.new("RGBA", (1024, 682), (0, 0, 0, 0))
    dr = ImageDraw.Draw(guns)
    for sign in (-1, 1):
        dr.line([(512 + sign * 88, 244), (512 + sign * 155, 192), (512 + sign * 168, 126)], fill=(196, 148, 66, 255), width=10)
        dr.line([(512 + sign * 88, 244), (512 + sign * 155, 192), (512 + sign * 168, 126)], fill=(120, 235, 255, 255), width=3)
    paste_centered(guns, halo_emblem, 512, 120)
    guns = defringe_and_clean_alpha(guns)

    full = Image.new("RGBA", (1024, 682), (0, 0, 0, 0))
    full.alpha_composite(body)
    full.alpha_composite(guns)

    show_v429.save(os.path.join(ASSETS, "core-dynamo-t9-showcase.png"))
    body.save(os.path.join(ASSETS, "core-dynamo-t9-body.png"))
    guns.save(os.path.join(ASSETS, "core-dynamo-t9-guns.png"))
    full.save(os.path.join(ASSETS, "core-dynamo-t9.png"))
    return full, body, guns, show_v429


def compute_silhouette_deltas(t8_body: Image.Image, v430_body: Image.Image, name: str):
    a8 = np.array(t8_body)[..., 3] > 40
    a9 = np.array(v430_body)[..., 3] > 40
    zones = {
        "Head/Crown (y<210)": slice(0, 210),
        "Torso/Arms (y=210..420)": slice(210, 420),
        "Lower/Tail/Mantle (y>420)": slice(420, 682),
    }
    print(f"[{name} SILHOUETTE DELTA vs TIER VIII (Idle Weapons Hidden)]")
    for zname, ys in zones.items():
        z8 = a8[ys, :]
        z9 = a9[ys, :]
        union = np.logical_or(z8, z9).sum()
        inter = np.logical_and(z8, z9).sum()
        diff_pct = (1.0 - inter / max(1, union)) * 100.0
        print(f"  {zname:30s}: silhouette_delta = {diff_pct:5.1f}%")
    wu = np.logical_or(a8[:, :360], a9[:, :360]).sum() + np.logical_or(a8[:, 664:], a9[:, 664:]).sum()
    wi = np.logical_and(a8[:, :360], a9[:, :360]).sum() + np.logical_and(a8[:, 664:], a9[:, 664:]).sum()
    print(f"  {'Wings/Outer Silhouette':30s}: silhouette_delta = {(1.0 - wi / max(1, wu)) * 100.0:5.1f}%")


def print_muzzle_metrics(tag: str, full_img: Image.Image, guns_img: Image.Image):
    fa = np.array(full_img)[..., 3] > 30
    ga = np.array(guns_img)[..., 3] > 30
    fy, fx = np.where(fa)
    gy, gx = np.where(ga)
    g_mask = np.array(guns_img)[..., 3] > 80
    gy_c, _ = np.where(g_mask[:, 482:542])
    gy_l, _ = np.where(g_mask[:, 240:440])
    gy_r, _ = np.where(g_mask[:, 584:784])
    print(f"[{tag}] Full=[{fx.min()}..{fx.max()}, {fy.min()}..{fy.max()}] Guns=[{gx.min()}..{gx.max()}, {gy.min()}..{gy.max()}] MuzzleY=(C:{int(gy_c.min())}, L:{int(gy_l.min())}, R:{int(gy_r.min())})")


def make_comparison_sheet(rows):
    col_w, row_h = 360, 310
    cols = [
        "1. APPROVED TIER VIII (IDLE)",
        "2. v429 TIER IX (OLD IDLE)",
        "3. REVISED v430 TIER IX (IDLE - NO WEAPON)",
        "4. REVISED v430 TIER IX (DEPLOYED)",
        "5. REVISED TIER IX SHOWCASE",
    ]
    sheet = Image.new("RGB", (col_w * len(cols), row_h * 3 + 42), (10, 14, 24))
    dr = ImageDraw.Draw(sheet)
    for c, title in enumerate(cols):
        dr.text((c * col_w + 14, 12), title, fill=(185, 232, 255) if c < 2 else (254, 240, 138))

    for r_idx, (label_txt, im_t8, im_429, im_430_idle, im_430_full, im_430_show) in enumerate(rows):
        y0 = 42 + r_idx * row_h
        for c, im in enumerate([im_t8, im_429, im_430_idle, im_430_full, im_430_show]):
            x0 = c * col_w
            dr.rectangle([x0 + 4, y0 + 4, x0 + col_w - 4, y0 + row_h - 4], fill=(16, 20, 34), outline=(54, 68, 102))
            if c < 4:
                scaled = im.resize((336, 224), Image.Resampling.LANCZOS)
            else:
                scaled = im.copy()
                scaled.thumbnail((col_w - 22, row_h - 32), Image.Resampling.LANCZOS)
            px = x0 + (col_w - scaled.width) // 2
            py = y0 + (row_h - scaled.height) // 2 + 10
            sheet.paste(scaled, (px, py), scaled)
        dr.text((12, y0 + 10), label_txt, fill=(255, 224, 120))

    p_scr = os.path.join(SCRATCH, "v430_tier9_comparison_sheet.png")
    p_art = os.path.join(BRAIN, "v430_tier9_comparison_sheet.png")
    sheet.save(p_scr)
    sheet.save(p_art)
    print("SAVED COMPARISON SHEET ->", p_scr)


def main():
    m_full, m_body, m_guns, m_show = build_meteor_v430()
    h_full, h_body, h_guns, h_show = build_helix_v430()
    d_full, d_body, d_guns, d_show = build_dynamo_v430()

    print_muzzle_metrics("METEOR v430", m_full, m_guns)
    print_muzzle_metrics("HELIX v430", h_full, h_guns)
    print_muzzle_metrics("DYNAMO v430", d_full, d_guns)

    for m, b_new in [("dynamo", d_body), ("helix", h_body), ("meteor", m_body)]:
        b8 = Image.open(os.path.join(ASSETS, f"core-{m}-t8-body.png")).convert("RGBA")
        compute_silhouette_deltas(b8, b_new, m.upper())

    make_comparison_sheet([
        (
            "METEOR · SUPERNOVA FORGE SOVEREIGN",
            Image.open(os.path.join(ASSETS, "core-meteor-t8-body.png")).convert("RGBA"),
            Image.open(os.path.join(ARCHIVE_429, "core-meteor-t9-body.png")).convert("RGBA"),
            m_body, m_full, m_show
        ),
        (
            "HELIX · CELESTIAL PRISM PARAGON",
            Image.open(os.path.join(ASSETS, "core-helix-t8-body.png")).convert("RGBA"),
            Image.open(os.path.join(ARCHIVE_429, "core-helix-t9-body.png")).convert("RGBA"),
            h_body, h_full, h_show
        ),
        (
            "DYNAMO · ASTRAL TEMPEST EMPRESS",
            Image.open(os.path.join(ASSETS, "core-dynamo-t8-body.png")).convert("RGBA"),
            Image.open(os.path.join(ARCHIVE_429, "core-dynamo-t9-body.png")).convert("RGBA"),
            d_body, d_full, d_show
        ),
    ])


if __name__ == "__main__":
    main()
