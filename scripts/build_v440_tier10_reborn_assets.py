"""
Builds recreated, clean, weapon-free Tier X rear-view idle bodies and isolated deployable
weapon layers for OrlandoChrome (Dynamo Princess, Helix Unicorn, Meteor Dragon).

Outputs in assets/:
  - core-dynamo-t10-showcase.png, core-dynamo-t10-body.png, core-dynamo-t10-body-nostow.png,
    core-dynamo-t10-guns.png, core-dynamo-t10-scepter.png, core-dynamo-t10-prism.png,
    core-dynamo-t10-stowed-cannon.png (transparent), core-dynamo-t10.png
  - core-helix-t10-showcase.png, core-helix-t10-body.png, core-helix-t10-guns.png,
    core-helix-t10-rails.png, core-helix-t10-ice.png, core-helix-t10.png
  - core-meteor-t10-showcase.png, core-meteor-t10-body.png, core-meteor-t10-body-nostow.png,
    core-meteor-t10-guns.png, core-meteor-t10-magma.png,
    core-meteor-t10-stowed-cannon.png (transparent), core-meteor-t10.png

Inspection sheet in brain/:
  - v440_recreated_t10_assets.png
Measured spec coordinates printed as JSON.
"""
import json
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageEnhance
from scipy.ndimage import distance_transform_edt, label, binary_dilation, binary_erosion, gaussian_filter

ROOT = Path(r"C:\Users\Orlando\.gemini\antigravity\scratch\chrome-taskbar-command-center")
ASSETS = ROOT / "assets"
BRAIN = Path(r"C:\Users\Orlando\.gemini\antigravity\brain\15adc93a-4633-48b3-91ab-72d7cbd3f039")
W, H = 1024, 682


def defringe_from_black(img: Image.Image, black_thresh: float = 24.0, edge_span: float = 34.0, min_comp: int = 40, extra_bg_mask=None) -> Image.Image:
    rgba = img.convert("RGBA")
    arr = np.array(rgba).astype(np.float32)
    rgb = arr[..., :3]
    alpha = arr[..., 3]
    max_c = rgb.max(axis=2)

    cand = (max_c <= black_thresh) | (alpha <= 20.0)
    if extra_bg_mask is not None:
        cand = cand | extra_bg_mask
    lbl, _ = label(cand)
    border = set()
    border.update(np.unique(lbl[0, :]).tolist())
    border.update(np.unique(lbl[-1, :]).tolist())
    border.update(np.unique(lbl[:, 0]).tolist())
    border.update(np.unique(lbl[:, -1]).tolist())
    border.discard(0)
    ext_bg = np.isin(lbl, list(border))

    dist_from_bg = distance_transform_edt(~ext_bg)
    edge_band = (~ext_bg) & (dist_from_bg <= 2.6) & (max_c < (black_thresh + edge_span))
    ramp = np.clip((max_c - 6.0) / max(1.0, edge_span), 0.0, 1.0)
    alpha_new = np.where(ext_bg, 0.0, 255.0)
    alpha_new = np.where(edge_band, ramp * 255.0, alpha_new)
    alpha_new = np.minimum(alpha_new, alpha)
    alpha_new = np.where(alpha_new < 28.0, 0.0, alpha_new)

    fg_lbl, n_fg = label(alpha_new > 24.0)
    if n_fg > 1:
        counts = np.bincount(fg_lbl.ravel())
        counts[0] = 0
        keep = counts >= min_comp
        alpha_new = np.where(keep[fg_lbl], alpha_new, 0.0)

    solid_mask = alpha_new >= 225.0
    if np.any(solid_mask):
        dist_to_solid, indices = distance_transform_edt(~solid_mask, return_indices=True)
        iy, ix = indices
        edge_fix = (alpha_new > 0.0) & (~solid_mask) & (dist_to_solid <= 4.5)
        for ch in range(3):
            clean_ch = rgb[..., ch][iy, ix]
            blend = np.clip((225.0 - alpha_new) / 180.0, 0.30, 0.88)
            rgb[..., ch] = np.where(edge_fix, rgb[..., ch] * (1.0 - blend) + clean_ch * blend, rgb[..., ch])

    out = np.zeros_like(arr)
    out[..., :3] = np.clip(rgb, 0, 255)
    out[..., 3] = np.clip(alpha_new, 0, 255)
    return Image.fromarray(out.astype(np.uint8), "RGBA")


def purge_small_alpha_islands(im: Image.Image, thresh: int = 28, min_px: int = 80) -> Image.Image:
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


def assert_corners_transparent(im: Image.Image, name: str):
    arr = np.array(im.convert("RGBA"))
    corners = [arr[0, 0, 3], arr[0, -1, 3], arr[-1, 0, 3], arr[-1, -1, 3]]
    if any(c > 0 for c in corners):
        raise RuntimeError(f"{name} does not have transparent corners: {corners}")


def enforce_bilateral_symmetry(im: Image.Image) -> Image.Image:
    arr = np.array(im.convert("RGBA")).astype(np.float32)
    flipped = arr[:, ::-1, :]
    out = np.where(arr[..., 3:4] >= flipped[..., 3:4], arr, flipped)
    both = (arr[..., 3] > 200) & (flipped[..., 3] > 200)
    for ch in range(3):
        out[..., ch] = np.where(both, 0.5 * arr[..., ch] + 0.5 * flipped[..., ch], out[..., ch])
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), "RGBA")


def mirror_left_to_right_rect(im: Image.Image, x0: int, x1: int, y0: int, y1: int) -> Image.Image:
    """Copy mirrored clean left-side arm/hand region cleanly over right-side scepter region."""
    arr = np.array(im.convert("RGBA")).copy()
    w = arr.shape[1]
    for y in range(y0, y1):
        for x in range(x0, x1):
            mx = w - 1 - x
            if 0 <= mx < w:
                arr[y, x] = arr[y, mx]
    return Image.fromarray(arr, "RGBA")


# ==============================================================================
# 1. CHROME DYNAMO — DYNAMO PRINCESS
# ==============================================================================
def build_dynamo():
    # Showcase: prefer newly generated crisp render raw_dynamo_t10_showcase_1795967305809.jpg if available, else polish existing
    raw_show_candidates = sorted(BRAIN.glob("raw_dynamo_t10_showcase_*.jpg"))
    if raw_show_candidates:
        sh_rgb = Image.open(raw_show_candidates[-1]).convert("RGB")
        # Crop square-ish centered framing around full figure + overhead cannon
        sh_arr = np.array(sh_rgb).astype(np.float32)
        bg_navy = (sh_arr.max(axis=2) < 28)
        sh_clean = defringe_from_black(sh_rgb, black_thresh=18.0, edge_span=26.0, min_comp=120, extra_bg_mask=bg_navy)
        sa = np.array(sh_clean)
        sys, sxs = np.where(sa[..., 3] > 40)
        sh_crop = sh_clean.crop((max(0, int(sxs.min()) - 6), max(0, int(sys.min()) - 6), min(sh_clean.width, int(sxs.max()) + 7), min(sh_clean.height, int(sys.max()) + 7)))
        # Fit nicely inside 1024x682 with zero clipping
        sh_crop.thumbnail((1000, 666), Image.Resampling.LANCZOS)
        sh_out = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        sh_out.alpha_composite(sh_crop, ((W - sh_crop.width) // 2, (H - sh_crop.height) // 2))
    else:
        sh_out = purge_small_alpha_islands(Image.open(ASSETS / "core-dynamo-t10-showcase.png").convert("RGBA"), min_px=60)
    sh_out = ImageEnhance.Contrast(sh_out).enhance(1.06)
    sh_out.save(ASSETS / "core-dynamo-t10-showcase.png")
    assert_corners_transparent(sh_out, "core-dynamo-t10-showcase.png")

    # Clean Idle Rear-View Body from high-detail painted core-dynamo-t10-body.png:
    # Step A: strip right-hand scepter completely by mirroring clean open left arm/hand (x in [560..665], y in [295..450])
    base = Image.open(ASSETS / "core-dynamo-t10-body.png").convert("RGBA")
    arr = np.array(base).astype(np.float32)
    yy, xx = np.mgrid[0:H, 0:W]

    # Step B: Cut ONLY the horizontal stowed cannon bar bridging between her hair/crown (x=484..540) and outer wing-root fins (x<=422, x>=602)
    # In t10_cut_zooms top-left:
    # - Horizontal bar runs y = 197..232 across x = 420..484 and x = 540..604.
    # - Keep crown tips above y=197; keep pink twin hair/braids inside x=[482..542]; keep pauldrons below y=233; keep wing-root turret pillars at x<418 and x>606!
    bar_l = (yy >= 195) & (yy <= 233) & (xx >= 418) & (xx <= 485)
    bar_r = (yy >= 195) & (yy <= 233) & (xx >= 539) & (xx <= 606)
    # Also clean tiny top blue sapphire nub poking just behind left/right side of shoulder hinge at y=190..197, x in [418..435]
    # Keep gold/pink pixels belonging to crown/hair if they extend slightly past 485 at y=188..210:
    r, g, b = arr[..., 0], arr[..., 1], arr[..., 2]
    is_pink_hair = (r > 165) & (r > b + 20) & (g < 175) & (xx >= 474) & (xx <= 550)
    is_crown_gold = (r > 160) & (g > 110) & (b < 110) & (yy <= 204) & (xx >= 474) & (xx <= 550)
    cut_bar = (bar_l | bar_r) & (~is_pink_hair) & (~is_crown_gold)
    arr[..., 3] = np.where(cut_bar, 0.0, arr[..., 3])
    # Softly remove stray 1-2px blue rim next to hair edge in y=198..232
    hair_rim = (yy >= 196) & (yy <= 234) & ((xx >= 480) & (xx <= 490) | (xx >= 534) & (xx <= 544)) & (b > r + 25)
    arr[..., 3] = np.where(hair_rim, 0.0, arr[..., 3])

    body_clean = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA")
    # Step C: Mirror clean open left forearm/hand onto right forearm/hand to remove baked scepter cleanly
    body_clean = mirror_left_to_right_rect(body_clean, x0=560, x1=668, y0=290, y1=455)
    body_clean = purge_small_alpha_islands(body_clean, thresh=32, min_px=120)
    body_clean = enforce_bilateral_symmetry(body_clean)
    body_clean = ImageEnhance.Color(body_clean).enhance(1.06)

    body_clean.save(ASSETS / "core-dynamo-t10-body.png")
    body_clean.save(ASSETS / "core-dynamo-t10-body-nostow.png")
    assert_corners_transparent(body_clean, "core-dynamo-t10-body.png")

    # Empty transparent stowed-cannon so no legacy draw can leak a horizontal bar
    Image.new("RGBA", (W, H), (0, 0, 0, 0)).save(ASSETS / "core-dynamo-t10-stowed-cannon.png")

    # Step D: Clean Overhead Centerline Cannon & Arched Gold Braces (strip dark-navy rectangular cloud box completely!)
    g_raw = np.array(Image.open(ASSETS / "core-dynamo-t10-guns.png").convert("RGBA")).astype(np.float32)
    gr, gg, gb, ga = g_raw[..., 0], g_raw[..., 1], g_raw[..., 2], g_raw[..., 3]
    g_max = np.maximum(np.maximum(gr, gg), gb)
    g_lum = (gr + gg + gb) / 3.0
    # Identify dark-navy nebula box (low brightness dark blue/black outside golden frame & saturated sapphire core)
    is_gold_or_white = (gr > 125) | (gg > 135)
    is_vivid_sapphire = (gb > 130) & (g_max > 130)
    dark_navy_box = (ga < 220) | ((~is_gold_or_white) & (~is_vivid_sapphire) & (g_lum < 72.0))
    # Keep solid interior near centerline cannon column (dist <= 34, y in [65..220]) while killing dark box on exterior flanks
    dist_c = np.abs(xx - 512.0)
    g_clean_mask = (~dark_navy_box) | ((dist_c <= 28.0) & (yy >= 68) & (yy <= 215) & (gb > 90))
    g_rgba = g_raw.copy()
    g_rgba[..., 3] = np.where(g_clean_mask, ga, 0.0)
    g_img = Image.fromarray(np.clip(g_rgba, 0, 255).astype(np.uint8), "RGBA")
    g_img = defringe_from_black(g_img, black_thresh=38.0, edge_span=34.0, min_comp=120, extra_bg_mask=(g_max < 68.0) & (~is_gold_or_white))
    g_img = purge_small_alpha_islands(g_img, thresh=36, min_px=150)

    # Make the overhead centerline cannon slightly taller & bolder (1.14x tall, 1.06x wide) anchored at y=236 so it towers impressively
    gys, gxs = np.where(np.array(g_img)[..., 3] > 50)
    crop_g = g_img.crop((int(gxs.min()), int(gys.min()), int(gxs.max()) + 1, int(gys.max()) + 1))
    scaled_w = int(round(crop_g.width * 1.08))
    scaled_h = int(round(crop_g.height * 1.18))
    crop_g = crop_g.resize((scaled_w, scaled_h), Image.Resampling.LANCZOS)
    guns_canvas = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    paste_gx = 512 - scaled_w // 2
    paste_gy = 248 - scaled_h  # anchors base struts cleanly at y~248 behind shoulder crown/pauldrons!
    guns_canvas.alpha_composite(crop_g, (paste_gx, max(8, paste_gy)))
    guns_canvas = enforce_bilateral_symmetry(guns_canvas)
    # Feather bottom insertion behind shoulder armor below y=230
    ga_fin = np.array(guns_canvas).astype(np.float32)
    bot_f = np.where(yy > 226, np.clip(1.0 - (yy - 226) / 22.0, 0.0, 1.0), 1.0)
    ga_fin[..., 3] *= bot_f
    guns_canvas = Image.fromarray(np.clip(ga_fin, 0, 255).astype(np.uint8), "RGBA")
    guns_canvas.save(ASSETS / "core-dynamo-t10-guns.png")
    assert_corners_transparent(guns_canvas, "core-dynamo-t10-guns.png")
    c_ys, _ = np.where(np.array(guns_canvas)[..., 3] > 80)
    center_muzzle = (512, int(c_ys.min()) + 4)

    # Step E: Polish & upright-align Handheld Scepter-Carbine around grip pivot (scepterPivot = (588, 358))
    # Currently in core-dynamo-t10-scepter.png: bbox ~ (576, 332)..(656, 433), grip ~ (588, 358), muzzle tip ~ (654, 430)
    # Enhance brightness/gold richness & defringe completely; keep grip at (588, 358)
    s_raw = Image.open(ASSETS / "core-dynamo-t10-scepter.png").convert("RGBA")
    s_clean = purge_small_alpha_islands(s_raw, thresh=28, min_px=40)
    s_clean = ImageEnhance.Contrast(s_clean).enhance(1.10)
    s_clean = ImageEnhance.Color(s_clean).enhance(1.12)
    # Scale scepter 1.18x from pivot (588, 358) so the handheld scepter-carbine is crisp & prominent!
    sa = np.array(s_clean)
    sys0, sxs0 = np.where(sa[..., 3] > 35)
    sc_crop = s_clean.crop((int(sxs0.min()) - 2, int(sys0.min()) - 2, int(sxs0.max()) + 3, int(sys0.max()) + 3))
    sc_piv_x = 588 - (int(sxs0.min()) - 2)
    sc_piv_y = 358 - (int(sys0.min()) - 2)
    sc_big = sc_crop.resize((int(round(sc_crop.width * 1.18)), int(round(sc_crop.height * 1.18))), Image.Resampling.LANCZOS)
    big_piv_x = int(round(sc_piv_x * 1.18))
    big_piv_y = int(round(sc_piv_y * 1.18))
    s_out = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    s_out.alpha_composite(sc_big, (588 - big_piv_x, 358 - big_piv_y))
    s_out.save(ASSETS / "core-dynamo-t10-scepter.png")
    sa_fin = np.array(s_out)
    sy_fin, sx_fin = np.where(sa_fin[..., 3] > 80)
    # Tip is bottom-right furthest point from pivot (588, 358)
    dists = (sx_fin - 588) ** 2 + (sy_fin - 358) ** 2
    t_idx = int(np.argmax(dists))
    scep_tip = (int(sx_fin[t_idx]), int(sy_fin[t_idx]))

    # Step F: Clean Faceted Sapphire Prism (strip dark-navy halo completely!)
    p_raw = np.array(Image.open(ASSETS / "core-dynamo-t10-prism.png").convert("RGBA")).astype(np.float32)
    pr, pg, pb, pa = p_raw[..., 0], p_raw[..., 1], p_raw[..., 2], p_raw[..., 3]
    p_max = np.maximum(np.maximum(pr, pg), pb)
    p_lum = (pr + pg + pb) / 3.0
    p_navy = (pa < 150) | ((pr < 48) & (pg < 56) & (pb < 115) & (p_max < 115))
    p_fg = ~p_navy
    # Keep solid core with clean defringing
    p_raw[..., 3] = np.where(p_fg, pa, 0.0)
    p_img = Image.fromarray(np.clip(p_raw, 0, 255).astype(np.uint8), "RGBA")
    p_img = defringe_from_black(p_img, black_thresh=38.0, edge_span=30.0, min_comp=40)
    p_img = enforce_bilateral_symmetry(p_img)
    p_img = ImageEnhance.Color(p_img).enhance(1.10)
    p_img.save(ASSETS / "core-dynamo-t10-prism.png")

    # Deployed composite core-dynamo-t10.png (cannon behind + clean body + scepter in hand)
    comp = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    comp.alpha_composite(guns_canvas)
    comp.alpha_composite(body_clean)
    comp.alpha_composite(s_out)
    comp.save(ASSETS / "core-dynamo-t10.png")

    turbines = [
        {"x": 305.9, "y": 209.9},
        {"x": 326.3, "y": 248.0},
        {"x": 338.8, "y": 284.1},
        {"x": 684.7, "y": 284.5},
        {"x": 697.8, "y": 247.6},
        {"x": 718.7, "y": 210.0},
    ]
    print(f"[DYNAMO] centerMuzzle={center_muzzle}, scepTip={scep_tip}, scepPivot=(588, 358)")
    return {
        "show": sh_out, "body": body_clean, "guns": guns_canvas, "scepter": s_out, "prism": p_img, "comp": comp,
        "spec": {
            "name": "DYNAMO PRINCESS",
            "title": "ASTRAL AEGIS EMPRESS",
            "width": 1024,
            "height": 682,
            "anchorX": 512,
            "anchorY": 336,
            "gunPivotY": 236,
            "centerMuzzle": {"x": center_muzzle[0], "y": center_muzzle[1]},
            "muzzleL": {"x": 326, "y": 248},
            "muzzleR": {"x": 698, "y": 248},
            "scepterTip": {"x": scep_tip[0], "y": scep_tip[1]},
            "scepterPivot": {"x": 588, "y": 358},
            "turbines": turbines,
            "auxMuzzles": turbines,
            "scaleMult": 1.40,
        }
    }


# ==============================================================================
# 2. CHROME HELIX — HELIX UNICORN (GLACIER TIDE SOVEREIGN)
# ==============================================================================
def build_helix():
    sh_out = Image.open(ASSETS / "core-helix-t10-showcase.png").convert("RGBA")
    sh_out = purge_small_alpha_islands(sh_out, thresh=28, min_px=60)
    sh_out = ImageEnhance.Contrast(sh_out).enhance(1.06)
    sh_out.save(ASSETS / "core-helix-t10-showcase.png")
    assert_corners_transparent(sh_out, "core-helix-t10-showcase.png")

    h_raw = np.array(Image.open(ASSETS / "core-helix-t10-body.png").convert("RGBA")).astype(np.float32)
    t9_raw = np.array(Image.open(ASSETS / "core-helix-t9-body.png").convert("RGBA")).astype(np.float32)
    yy, xx = np.mgrid[0:H, 0:W]

    # Step A: Extract clean straight parallel shoulder rails BEFORE erasing them from the idle body!
    # From t10_cut_zooms top-middle:
    # Left shoulder rail outer/inner box: x in [378..448], y in [255..392]
    # Note the teal ocean wave crest on the outer wing edge at x in [365..388], y in [318..365] belongs to the wing!
    # Look at core-helix-t10-rails.png: it already has clean isolated rails at x in [380..448] and [576..644], y in [258..395].
    # Let's strengthen the rails sprite so its full barrel down to y=396 (clean collar base seated into the spiral guard) is solid and crisp!
    r_existing = np.array(Image.open(ASSETS / "core-helix-t10-rails.png").convert("RGBA")).astype(np.float32)
    # Supplement lower collar detail from h_raw inside x in [382..446] and [578..642], y in [340..394]
    rails_arr = r_existing.copy()
    rail_lower_l = (yy >= 335) & (yy <= 394) & (xx >= 384) & (xx <= 446)
    rail_lower_r = (yy >= 335) & (yy <= 394) & (xx >= 578) & (xx <= 640)
    rail_lower = rail_lower_l | rail_lower_r
    bot_taper = np.clip((396.0 - yy) / 22.0, 0.0, 1.0)
    rails_arr[..., :3] = np.where(rail_lower[..., None] & (r_existing[..., 3:4] < 200), h_raw[..., :3], rails_arr[..., :3])
    rails_arr[..., 3] = np.maximum(rails_arr[..., 3], np.where(rail_lower, h_raw[..., 3] * bot_taper, 0.0))
    rails_img = Image.fromarray(np.clip(rails_arr, 0, 255).astype(np.uint8), "RGBA")
    rails_img = enforce_bilateral_symmetry(rails_img)
    rails_img.save(ASSETS / "core-helix-t10-rails.png")

    # Measure rail muzzles cleanly
    ra = np.array(rails_img)
    l_sub = (ra[256:310, 386:442, 3] > 180) & (ra[256:310, 386:442, :3].mean(axis=2) < 75)
    lys, lxs = np.where(l_sub)
    ml_x = int(round(386 + lxs.mean())) if len(lxs) else 414
    ml_y = int(round(256 + lys.mean())) if len(lys) else 284
    muzzle_l = (ml_x, ml_y)
    muzzle_r = (W - 1 - ml_x, ml_y)

    # Step B: Erase BOTH shoulder rails AND the central stowed prism housing from h_raw cleanly!
    body_arr = h_raw.copy()
    hr, hg, hb = body_arr[..., 0], body_arr[..., 1], body_arr[..., 2]
    cut_rail_l = (yy >= 250) & (yy <= 378) & (xx >= 377) & (xx <= 465)
    cut_rail_r = (yy >= 250) & (yy <= 378) & (xx >= 559) & (xx <= 647)
    spiral_top_l = 368.0 + ((xx - 420.0) / 36.0) ** 2 * 10.0
    spiral_top_r = 368.0 + ((xx - 604.0) / 36.0) ** 2 * 10.0
    cut_rail_l &= (yy < spiral_top_l)
    cut_rail_r &= (yy < spiral_top_r)
    body_arr[..., 3] = np.where(cut_rail_l | cut_rail_r, 0.0, body_arr[..., 3])
    spike_l = (yy < 370) & (xx >= 374) & (xx <= 408) & ~((hg > 145) & (hb > 165) & (hr < 115) & (xx <= 378) & (yy >= 342))
    spike_r = (yy < 370) & (xx >= 616) & (xx <= 650) & ~((hg > 145) & (hb > 165) & (hr < 115) & (xx >= 646) & (yy >= 342))
    body_arr[..., 3] = np.where(spike_l | spike_r, 0.0, body_arr[..., 3])

    cannon_mid = (yy >= 258) & (yy <= 386) & (xx >= 464) & (xx <= 560)
    keep_upper_mane = (yy < 276) & ((hr > 180) | ((hb > 190) & (hr < 130)))
    body_arr[..., 3] = np.where(cannon_mid & (~keep_upper_mane), 0.0, body_arr[..., 3])

    # Graft organic flowing pink/white/cyan neck mane + sculpted pearl-gold diamond yoke from T9 Helix (tucks behind spiral pauldrons cleanly!)
    t9_img = Image.fromarray(t9_raw.astype(np.uint8), "RGBA")
    t9_patch = t9_img.crop((454, 288, 570, 424))  # 116 x 136
    t9_pa = np.array(t9_patch).astype(np.float32)
    t9_pa[..., 3] = np.where(t9_pa[..., 3] >= 200.0, 255.0, 0.0)
    t9_patch = Image.fromarray(t9_pa.astype(np.uint8), "RGBA")
    t9_patch = ImageEnhance.Brightness(t9_patch).enhance(1.03)
    t9_patch = ImageEnhance.Color(t9_patch).enhance(1.10)
    t9_scaled = t9_patch.resize((116, 146), Image.Resampling.LANCZOS)
    t9_p_arr = np.array(t9_scaled).astype(np.float32)

    dx0, dy0 = 512 - 58, 260
    ph, pw, _ = t9_p_arr.shape
    patch_canvas = np.zeros_like(body_arr)
    patch_canvas[dy0:dy0 + ph, dx0:dx0 + pw] = t9_p_arr

    # Tapered hourglass mask: keeps clean narrow neck/mane (|x-512|<=24) at y=258..336, widening smoothly into chest yoke below spiral collar!
    dx_n = np.abs(xx - 512.0)
    shoulder_curve = 23.0 + np.clip((yy - 344.0) / 36.0, 0.0, 1.0) * 14.0
    side_soft = np.clip(1.0 - np.maximum(0.0, dx_n - (shoulder_curve - 6.0)) / 6.0, 0.0, 1.0)
    top_soft = np.clip((yy - 256.0) / 18.0, 0.0, 1.0)
    bot_soft = np.clip((404.0 - yy) / 18.0, 0.0, 1.0)
    p_alpha = (patch_canvas[..., 3] / 255.0) * top_soft * bot_soft * side_soft
    # Zero any outer shoulder spike at |x-512| > 36 when y < 372
    p_alpha = np.where((yy < 372) & (dx_n > 36.0), 0.0, p_alpha)

    top_alpha = body_arr[..., 3] / 255.0
    xfade = np.where((yy >= 254) & (yy <= 284) & (top_alpha > 0.1) & (p_alpha > 0.1), 0.55 * (1.0 - np.abs(yy - 269.0) / 16.0), 0.0)
    eff_top = top_alpha * (1.0 - xfade)
    out_a = eff_top + p_alpha * (1.0 - eff_top)
    safe_out_a = np.where(out_a > 1e-4, out_a, 1.0)
    for ch in range(3):
        body_arr[..., ch] = (body_arr[..., ch] * eff_top + patch_canvas[..., ch] * p_alpha * (1.0 - eff_top)) / safe_out_a
    body_arr[..., 3] = out_a * 255.0

    # Mirror wings, shoulders, spiral guards, and crystal hooves symmetrically while keeping natural central mane/tail weave intact
    wing_sym_region = (xx < 458) | (xx >= 566)
    flipped_b = body_arr[:, ::-1, :]
    sym_wings = np.where(body_arr[..., 3:4] >= flipped_b[..., 3:4], body_arr, flipped_b)
    both_w = (body_arr[..., 3] > 200) & (flipped_b[..., 3] > 200)
    for ch in range(3):
        sym_wings[..., ch] = np.where(both_w, 0.5 * body_arr[..., ch] + 0.5 * flipped_b[..., ch], sym_wings[..., ch])
    body_arr = np.where(wing_sym_region[..., None], sym_wings, body_arr)

    body_img = Image.fromarray(np.clip(body_arr, 0, 255).astype(np.uint8), "RGBA")
    body_img = purge_small_alpha_islands(body_img, thresh=30, min_px=90)
    body_img = ImageEnhance.Color(body_img).enhance(1.06)
    body_img.save(ASSETS / "core-helix-t10-body.png")
    assert_corners_transparent(body_img, "core-helix-t10-body.png")

    # Step C: Reconstruct Clean Angular Eye-Free Central Prism Cannon (clone authentic faceted crystal & gold texture over notch!)
    hg_raw = np.array(Image.open(ASSETS / "core-helix-t10-guns.png").convert("RGBA")).astype(np.float32)
    hgy, hgx = np.mgrid[0:H, 0:W]
    dust = (hgy < 128) & ((hgx < 476) | (hgx > 548))
    hg_raw[..., 3] = np.where(dust, 0.0, hg_raw[..., 3])
    for py in range(74, 154):
        src_y = min(215, py + 72)
        for px in range(495, 530):
            dx_m = abs(px - 512.0)
            cur = hg_raw[py, px]
            needs_fill = (cur[3] < 220) or (min(cur[0], cur[1], cur[2]) > 170 and dx_m < 13.5)
            if needs_fill:
                if py < 78 and dx_m <= 16.0:
                    hg_raw[py, px] = [212, 184, 126, 255] if dx_m > 10.5 or py < 76 else [16, 108, 162, 255]
                elif py < 85 and dx_m <= 12.0:
                    hg_raw[py, px] = [12, 86, 140, 255]
                elif dx_m <= 13.5:
                    sample = hg_raw[src_y, px].copy()
                    if sample[3] > 200 and min(sample[0], sample[1], sample[2]) <= 185:
                        hg_raw[py, px] = [sample[0], sample[1], sample[2], 255.0]
                    else:
                        facet = 1.0 - (dx_m / 13.5) * 0.48
                        hg_raw[py, px] = [36 + 74 * facet, 178 + 52 * facet, 224 + 26 * facet, 255.0]
                elif dx_m <= 16.0:
                    hg_raw[py, px] = [208, 178, 114, 255.0]

    hg_img = purge_small_alpha_islands(Image.fromarray(np.clip(hg_raw, 0, 255).astype(np.uint8), "RGBA"), thresh=32, min_px=150)
    hg_img = enforce_bilateral_symmetry(hg_img)
    # Slightly enlarge central cannon (1.08x) so it commands the silhouette when deployed above horn
    hg_a = np.array(hg_img)
    ys_g, xs_g = np.where(hg_a[..., 3] > 40)
    hg_crop = hg_img.crop((int(xs_g.min()), int(ys_g.min()), int(xs_g.max()) + 1, int(ys_g.max()) + 1))
    tw = int(round(hg_crop.width * 1.12))
    th = int(round(hg_crop.height * 1.10))
    hg_big = hg_crop.resize((tw, th), Image.Resampling.LANCZOS)
    hg_canvas = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    hg_canvas.alpha_composite(hg_big, (512 - tw // 2, 62))
    hg_canvas = enforce_bilateral_symmetry(hg_canvas)
    hg_fin = np.array(hg_canvas).astype(np.float32)
    # Feather bottom behind neck below y=274
    bot_g = np.where(yy > 268, np.clip(1.0 - (yy - 268) / 26.0, 0.0, 1.0), 1.0)
    hg_fin[..., 3] *= bot_g
    hg_canvas = Image.fromarray(np.clip(hg_fin, 0, 255).astype(np.uint8), "RGBA")
    hg_canvas.save(ASSETS / "core-helix-t10-guns.png")
    assert_corners_transparent(hg_canvas, "core-helix-t10-guns.png")
    cy_top = int(np.where(np.array(hg_canvas)[..., 3] > 80)[0].min())
    center_muzzle = (512, cy_top + 6)

    # Step D: Fresh Ice Shimmer Mask strictly from weapon-free idle body
    ba = np.array(body_img).astype(np.float32)
    br, bg_c, bb, ba_a = ba[..., 0], ba[..., 1], ba[..., 2], ba[..., 3]
    ice_str = np.clip((bb - br * 0.92 - 28.0) / 95.0, 0.0, 1.0) * np.clip((bg_c + bb * 0.6 - 160.0) / 145.0, 0.0, 1.0)
    ice_mask = (ba_a > 40) & (ice_str > 0.24) & (bb > 175) & (br < 175)
    ice_arr = np.zeros_like(ba)
    ice_arr[..., :3] = ba[..., :3]
    ice_arr[..., 3] = np.where(ice_mask, np.clip(ice_str * 255.0, 0, 255), 0.0)
    ice_img = Image.fromarray(np.clip(ice_arr, 0, 255).astype(np.uint8), "RGBA")
    ice_img.save(ASSETS / "core-helix-t10-ice.png")

    # Deployed composite core-helix-t10.png (guns + rails behind + clean body)
    comp = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    comp.alpha_composite(hg_canvas)
    comp.alpha_composite(rails_img)
    comp.alpha_composite(body_img)
    comp.save(ASSETS / "core-helix-t10.png")

    horn_ys = np.where(ba[:, 512, 3] > 80)[0]
    stowed_muzzle = (512, int(horn_ys.min()) + 72)
    pods = [(348, 355), (275, 326), (206, 306), (818, 306), (749, 326), (676, 355)]
    aux = [(134, 324), (890, 324)]
    print(f"[HELIX] centerMuzzle={center_muzzle}, stowed={stowed_muzzle}, muzzleL={muzzle_l}, muzzleR={muzzle_r}")
    return {
        "show": sh_out, "body": body_img, "guns": hg_canvas, "rails": rails_img, "ice": ice_img, "comp": comp,
        "spec": {
            "name": "HELIX UNICORN",
            "title": "GLACIER TIDE SOVEREIGN",
            "width": 1024,
            "height": 682,
            "anchorX": 512,
            "anchorY": 398,
            "gunPivotY": 318,
            "stowedMuzzle": {"x": stowed_muzzle[0], "y": stowed_muzzle[1]},
            "centerMuzzle": {"x": center_muzzle[0], "y": center_muzzle[1]},
            "muzzleL": {"x": muzzle_l[0], "y": muzzle_l[1]},
            "muzzleR": {"x": muzzle_r[0], "y": muzzle_r[1]},
            "pods": [{"x": x, "y": y} for x, y in pods],
            "auxMuzzles": [{"x": x, "y": y} for x, y in aux],
            "scaleMult": 1.40,
        }
    }


# ==============================================================================
# 3. CHROME METEOR — METEOR DRAGON (TECTONIC SOVEREIGN)
# ==============================================================================
def build_meteor():
    sh_out = Image.open(ASSETS / "core-meteor-t10-showcase.png").convert("RGBA")
    sh_out = purge_small_alpha_islands(sh_out, thresh=28, min_px=60)
    sh_out = ImageEnhance.Contrast(sh_out).enhance(1.06)
    sh_out.save(ASSETS / "core-meteor-t10-showcase.png")
    assert_corners_transparent(sh_out, "core-meteor-t10-showcase.png")

    # Clean Idle Rear Body: take core-meteor-t10-body-nostow.png, strip stray brown cutout hairline
    # at y=114..206, and graft a HORNLESS dark-basalt + gold + glowing magma dragon head/neck from T9!
    m_raw = np.array(Image.open(ASSETS / "core-meteor-t10-body-nostow.png").convert("RGBA")).astype(np.float32)
    t9_img = Image.open(ASSETS / "core-meteor-t9-body.png").convert("RGBA")
    yy, xx = np.mgrid[0:H, 0:W]

    # Step A: Purge the thin floating brown arch contour (y=110..208, where T10 stowed cannon rim used to sit)
    arch_zone = (yy >= 110) & (yy <= 207) & (xx >= 425) & (xx <= 599)
    # Keep only actual solid shoulder yoke pixels (dense opaque regions contiguous with y >= 202 shoulder plates)
    mr, mg, mb, ma = m_raw[..., 0], m_raw[..., 1], m_raw[..., 2], m_raw[..., 3]
    thin_outline = arch_zone & ((yy < 194) | ((ma < 235) & (yy < 204)))
    m_raw[..., 3] = np.where(thin_outline, 0.0, m_raw[..., 3])
    m_clean = purge_small_alpha_islands(Image.fromarray(np.clip(m_raw, 0, 255).astype(np.uint8), "RGBA"), thresh=32, min_px=200)
    m_arr = np.array(m_clean).astype(np.float32)

    # Step B: Graft HORNLESS dragon head & sealed neck collar from core-meteor-t9-body.png!
    t9_head = t9_img.crop((450, 40, 574, 224))  # 124 x 184 strictly hornless dragon head + dorsal neck chevrons
    th_arr = np.array(t9_head).astype(np.float32)
    thr, thg, thb, tha = th_arr[..., 0], th_arr[..., 1], th_arr[..., 2], th_arr[..., 3]
    is_fire_or_gold = (thr > 155) & (thg > 75)
    dark_scale = (~is_fire_or_gold) & (tha > 30) & (thr < 145)
    th_arr[..., 0] = np.where(dark_scale, thr * 0.56, thr)
    th_arr[..., 1] = np.where(dark_scale, thg * 0.54, thg)
    th_arr[..., 2] = np.where(dark_scale, np.clip(thb * 0.92 + 12.0, 0, 255), thb)
    head_graded = Image.fromarray(np.clip(th_arr, 0, 255).astype(np.uint8), "RGBA").resize((152, 206), Image.Resampling.LANCZOS)
    h_canvas = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    h_canvas.alpha_composite(head_graded, (512 - 76, 86))
    hc_arr = np.array(h_canvas).astype(np.float32)

    # Organic V-chevron overlap down dorsal spine to y=236 so there is ZERO horizontal cut seam at y=200!
    dist_hx = np.abs(xx - 512.0)
    seam_y_limit = 236.0 - np.clip(dist_hx * 0.72, 0.0, 42.0)
    h_fade = np.clip((seam_y_limit - yy) / 18.0 + 0.5, 0.0, 1.0)
    ha = (hc_arr[..., 3] / 255.0) * h_fade
    top_a = m_arr[..., 3] / 255.0
    in_head_front = (yy <= seam_y_limit) & (dist_hx <= 46.0) & (ha > 0.15)
    eff_top_a = np.where(in_head_front, top_a * np.clip((dist_hx - 22.0) / 24.0, 0.0, 1.0), top_a)
    out_a = eff_top_a + ha * (1.0 - eff_top_a)
    safe_a = np.where(out_a > 1e-4, out_a, 1.0)
    for ch in range(3):
        m_arr[..., ch] = (m_arr[..., ch] * eff_top_a + hc_arr[..., ch] * ha * (1.0 - eff_top_a)) / safe_a
    m_arr[..., 3] = out_a * 255.0

    # Fill tiny upper dorsal neck pocket (y in [204..232], x in [486..538]) smoothly if translucent
    body_img = Image.fromarray(np.clip(m_arr, 0, 255).astype(np.uint8), "RGBA")
    body_img = enforce_bilateral_symmetry(body_img)
    body_img = ImageEnhance.Color(body_img).enhance(1.06)
    body_img.save(ASSETS / "core-meteor-t10-body.png")
    body_img.save(ASSETS / "core-meteor-t10-body-nostow.png")
    assert_corners_transparent(body_img, "core-meteor-t10-body.png")

    Image.new("RGBA", (W, H), (0, 0, 0, 0)).save(ASSETS / "core-meteor-t10-stowed-cannon.png")

    # Step C: Clean Deployed Forge Cannon (strip dark-brown exterior smudge blobs around hexagonal muzzle, boost white-hot core!)
    mg_raw = np.array(Image.open(ASSETS / "core-meteor-t10-guns.png").convert("RGBA")).astype(np.float32)
    mr0, mg0, mb0, ma0 = mg_raw[..., 0], mg_raw[..., 1], mg_raw[..., 2], mg_raw[..., 3]
    m_max = np.maximum(np.maximum(mr0, mg0), mb0)
    # Remove dark charred soot/smoke border above/around hexagonal rim (y < 52 or low-brightness muddy brown outside bright gold frame!)
    is_gold_forge = (mr0 > 135) & (mg0 > 70)
    soot_blob = (ma0 < 230) | ((~is_gold_forge) & (m_max < 115.0))
    mg_clean_a = np.where(~soot_blob, ma0, 0.0)
    mg_raw[..., 3] = mg_clean_a
    mg_img = defringe_from_black(Image.fromarray(np.clip(mg_raw, 0, 255).astype(np.uint8), "RGBA"), black_thresh=34.0, edge_span=28.0, min_comp=120)
    mg_img = purge_small_alpha_islands(mg_img, thresh=36, min_px=150)

    # Boost white-hot incandescent molten furnace core inside center channel of the forge cannon!
    ma_arr = np.array(mg_img).astype(np.float32)
    dist_c = np.abs(xx - 512.0)
    core_zone = (ma_arr[..., 3] > 180) & (dist_c <= 22.0) & (yy >= 24) & (yy <= 235)
    white_hot = np.exp(-((dist_c / 10.5) ** 2)) * np.clip((ma_arr[..., 0] - 165.0) / 85.0, 0.0, 1.0)
    ma_arr[..., 0] = np.clip(ma_arr[..., 0] + white_hot * 55.0, 0, 255)
    ma_arr[..., 1] = np.clip(ma_arr[..., 1] + white_hot * 95.0, 0, 255)
    ma_arr[..., 2] = np.clip(ma_arr[..., 2] + white_hot * 145.0, 0, 255)
    mg_img = Image.fromarray(np.clip(ma_arr, 0, 255).astype(np.uint8), "RGBA")
    mg_img = enforce_bilateral_symmetry(mg_img)

    # Scale slightly bigger (1.10x) & seat cleanly at y=252 so cannon dominates prominently behind hornless head!
    mga = np.array(mg_img)
    ys_m, xs_m = np.where(mga[..., 3] > 50)
    m_crop = mg_img.crop((int(xs_m.min()), int(ys_m.min()), int(xs_m.max()) + 1, int(ys_m.max()) + 1))
    tw = int(round(m_crop.width * 1.12))
    th = int(round(m_crop.height * 1.10))
    m_big = m_crop.resize((tw, th), Image.Resampling.LANCZOS)
    mg_canvas = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    paste_my = max(6, 256 - th)
    mg_canvas.alpha_composite(m_big, (512 - tw // 2, paste_my))
    mg_canvas = enforce_bilateral_symmetry(mg_canvas)
    mg_fin = np.array(mg_canvas).astype(np.float32)
    bot_m = np.where(yy > 236, np.clip(1.0 - (yy - 236) / 22.0, 0.0, 1.0), 1.0)
    mg_fin[..., 3] *= bot_m
    mg_canvas = Image.fromarray(np.clip(mg_fin, 0, 255).astype(np.uint8), "RGBA")
    mg_canvas.save(ASSETS / "core-meteor-t10-guns.png")
    assert_corners_transparent(mg_canvas, "core-meteor-t10-guns.png")
    my_top = int(np.where(np.array(mg_canvas)[..., 3] > 80)[0].min())
    center_muzzle = (512, my_top + 14)

    # Step D: Fresh Magma Shimmer Mask strictly from weapon-free idle body
    ba = np.array(body_img).astype(np.float32)
    br, bg_c, bb, ba_a = ba[..., 0], ba[..., 1], ba[..., 2], ba[..., 3]
    mag_s = np.clip((br - bb * 1.05 - 55.0) / 115.0, 0.0, 1.0) * np.clip((br + bg_c * 0.4 - 160.0) / 140.0, 0.0, 1.0)
    mag_mask = (ba_a > 40) & (mag_s > 0.22) & (br > 195) & (bb < 130)
    mag_arr = np.zeros_like(ba)
    mag_arr[..., :3] = ba[..., :3]
    mag_arr[..., 3] = np.where(mag_mask, np.clip(mag_s * 255.0, 0, 255), 0.0)
    mag_img = Image.fromarray(np.clip(mag_arr, 0, 255).astype(np.uint8), "RGBA")
    mag_img.save(ASSETS / "core-meteor-t10-magma.png")

    # Deployed composite core-meteor-t10.png
    comp = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    comp.alpha_composite(mg_canvas)
    comp.alpha_composite(body_img)
    comp.save(ASSETS / "core-meteor-t10.png")

    head_top_y = int(np.where(ba[:, 512, 3] > 80)[0].min())
    stowed_muzzle = (512, head_top_y + 18)
    pods = [
        {"x": 330, "y": 246},
        {"x": 294, "y": 271},
        {"x": 306, "y": 342},
        {"x": 718, "y": 342},
        {"x": 730, "y": 271},
        {"x": 694, "y": 246},
    ]
    print(f"[METEOR] centerMuzzle={center_muzzle}, stowed={stowed_muzzle}, headTopY={head_top_y}")
    return {
        "show": sh_out, "body": body_img, "guns": mg_canvas, "magma": mag_img, "comp": comp,
        "spec": {
            "name": "METEOR DRAGON",
            "title": "TECTONIC SOVEREIGN",
            "width": 1024,
            "height": 682,
            "anchorX": 512,
            "anchorY": 396,
            "gunPivotY": 246,
            "stowedMuzzle": {"x": stowed_muzzle[0], "y": stowed_muzzle[1]},
            "centerMuzzle": {"x": center_muzzle[0], "y": center_muzzle[1]},
            "muzzleL": {"x": 414, "y": 246},
            "muzzleR": {"x": 610, "y": 246},
            "pods": pods,
            "auxMuzzles": [{"x": 215, "y": 290}, {"x": 809, "y": 290}],
            "scaleMult": 1.40,
        }
    }


def make_checker(w, h, s=22):
    yy, xx = np.mgrid[0:h, 0:w]
    c = (((xx // s) + (yy // s)) % 2) == 0
    arr = np.zeros((h, w, 4), dtype=np.uint8)
    arr[..., 0] = np.where(c, 38, 24)
    arr[..., 1] = np.where(c, 44, 29)
    arr[..., 2] = np.where(c, 56, 39)
    arr[..., 3] = 255
    return Image.fromarray(arr, "RGBA")


def build_contact_sheet(dyn, hel, met):
    cw, ch = 1560, 1080
    sheet = Image.new("RGBA", (cw, ch), (10, 13, 22, 255))
    dr = ImageDraw.Draw(sheet)

    rows = [
        ("DYNAMO SHOWCASE", dyn["show"], False, "HELIX SHOWCASE", hel["show"], False, "METEOR SHOWCASE", met["show"], False),
        ("DYNAMO CLEAN IDLE (Zero Overhead Cannon / Free Hands)", dyn["body"], True, "HELIX CLEAN IDLE (Zero Exposed Rails / Central Barrel)", hel["body"], True, "METEOR CLEAN IDLE (Sealed Hornless Head / Zero Cannon)", met["body"], True),
        ("DYNAMO DEPLOYED (Center Cannon + Raised Scepter)", dyn["comp"], True, "HELIX DEPLOYED (Central Prism + Twin Straight Rails)", hel["comp"], True, "METEOR DEPLOYED (Centerline Forge Cannon)", met["comp"], True),
    ]
    tw, th = 492, 328
    for r_idx, row in enumerate(rows):
        for c_idx in range(3):
            title = row[c_idx * 3]
            im = row[c_idx * 3 + 1]
            chk = row[c_idx * 3 + 2]
            px = 20 + c_idx * 512
            py = 36 + r_idx * 354
            bg = make_checker(tw, th) if chk else Image.new("RGBA", (tw, th), (6, 9, 16, 255))
            sheet.alpha_composite(bg, (px, py))
            sc = min(tw / im.width, th / im.height)
            rw, rh = int(round(im.width * sc)), int(round(im.height * sc))
            res = im.resize((rw, rh), Image.Resampling.LANCZOS)
            sheet.alpha_composite(res, (px + (tw - rw) // 2, py + (th - rh) // 2))
            dr.rectangle([px, py, px + tw, py + th], outline=(86, 172, 235, 210), width=2)
            dr.text((px + 4, py - 20), title, fill=(226, 240, 255, 255))

    out_path = BRAIN / "v440_recreated_t10_assets.png"
    sheet.save(out_path)
    print(f"Saved inspection grid: {out_path}")


if __name__ == "__main__":
    dyn = build_dynamo()
    hel = build_helix()
    met = build_meteor()
    build_contact_sheet(dyn, hel, met)
    specs = {
        "dynamo": dyn["spec"],
        "meteor": met["spec"],
        "helix": hel["spec"],
    }
    print("SPECS_JSON=" + json.dumps(specs, indent=2))
