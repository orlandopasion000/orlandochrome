import os
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt, gaussian_filter, label, binary_dilation

ROOT = r"C:\Users\Orlando\.gemini\antigravity\scratch\chrome-taskbar-command-center"
ASSETS = os.path.join(ROOT, "assets")
SCRATCH = os.path.join(ROOT, "scratch")
os.makedirs(SCRATCH, exist_ok=True)


def clean_enclosed_black_pockets_and_defringe(
    img: Image.Image,
    pocket_box=None,
    black_max: float = 22.0,
    min_pocket_px: int = 10,
) -> Image.Image:
    """Remove enclosed opaque near-black sky pockets inside an aperture box while keeping dark outline edges intact."""
    arr = np.array(img.convert("RGBA")).astype(np.float32)
    h, w, _ = arr.shape
    rgb = arr[..., :3]
    alpha = arr[..., 3]

    if pocket_box is not None:
        x0, y0, x1, y1 = pocket_box
        sub_rgb = rgb[y0:y1, x0:x1]
        sub_a = alpha[y0:y1, x0:x1]
        max_c = sub_rgb.max(axis=2)
        dark = (sub_a > 24.0) & (max_c <= black_max)
        lbl, ncomp = label(dark)
        if ncomp > 0:
            cnts = np.bincount(lbl.ravel())
            cnts[0] = 0
            big_pockets = cnts[lbl] >= min_pocket_px
            # Feather 1.5px around pocket edges for anti-aliased outlines
            dist_p = distance_transform_edt(~big_pockets)
            edge_soft = (~big_pockets) & (dist_p <= 1.8) & (max_c < (black_max + 24.0))
            sub_a[big_pockets] = 0.0
            ramp = np.clip((max_c - 8.0) / 30.0, 0.0, 1.0)
            sub_a[edge_soft] = np.minimum(sub_a[edge_soft], ramp[edge_soft] * 255.0)
            alpha[y0:y1, x0:x1] = sub_a

    # Strip faint alpha dust
    alpha = np.where(alpha < 18.0, 0.0, alpha)
    lbl_fg, n_fg = label(alpha > 18.0)
    if n_fg > 1:
        cnts = np.bincount(lbl_fg.ravel())
        cnts[0] = 0
        alpha = np.where((cnts[lbl_fg] >= 24), alpha, 0.0)

    # Edge color decontamination from nearest solid pixel
    solid_mask = alpha >= 225.0
    if np.any(solid_mask):
        dist_s, idx = distance_transform_edt(~solid_mask, return_indices=True)
        iy, ix = idx
        fix = (alpha > 0.0) & (~solid_mask) & (dist_s <= 4.0)
        blend = np.clip((225.0 - alpha) / 180.0, 0.25, 0.85)
        for ch in range(3):
            clean = rgb[..., ch][iy, ix]
            rgb[..., ch] = np.where(fix, rgb[..., ch] * (1.0 - blend) + clean * blend, rgb[..., ch])

    rgb = np.where((alpha > 0.0)[..., None], rgb, 0.0)
    out = np.zeros((h, w, 4), dtype=np.uint8)
    out[..., :3] = np.clip(rgb, 0, 255).astype(np.uint8)
    out[..., 3] = np.clip(alpha, 0, 255).astype(np.uint8)
    return Image.fromarray(out, "RGBA")


def fix_dynamo_t8():
    print("[FIX DYNAMO T8]")
    full_raw = Image.open(os.path.join(ASSETS, "core-dynamo-t8.png")).convert("RGBA")
    # Remove interior solid black pockets behind hands, crown, and twin barrels
    full_clean = clean_enclosed_black_pockets_and_defringe(full_raw, pocket_box=(150, 15, 874, 290), black_max=22.0, min_pocket_px=10)
    arr = np.array(full_clean).astype(np.float32)
    h, w, _ = arr.shape
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    dx = np.abs(xx - 512.0)

    # True anatomical preservation on core-dynamo-t8.png:
    # - Crown center tip: y=172 at dx=0..16, sloping cleanly down to y=181 across feathered crown (dx=16..53)
    # - Open raised hands & cuffs: dx=54..105, y>=175 (keep ALL 10 fingers 100% on body)
    # - Twin cannon barrels (dx=106..162): guns extend down to y=266 (tucking cleanly behind pauldrons)
    # - 6 Sapphire wing-mounted accelerator pods (dx=160..368): include full lower crystal tips cleanly on guns (no floating tips left on body!)
    is_hand_island = (dx >= 54.0) & (dx <= 105.0) & (yy >= 174.0) & (yy <= 248.0)
    crown_top_y = np.where(dx <= 26.0, 180.0, 180.0 + ((dx - 26.0) / 28.0) * 6.0)
    is_crown_zone = (dx < 54.0) & (yy >= crown_top_y)

    y_gun_bot = np.where(
        dx <= 54.0,
        crown_top_y,
        np.where(
            dx <= 105.0,
            174.0,
            np.where(
                dx <= 162.0,
                268.0 - np.clip((162.0 - dx) / 56.0, 0.0, 1.0) * 18.0,
                np.where(
                    dx <= 265.0,
                    240.0 - ((dx - 162.0) / 103.0) * 18.0,
                    np.where(
                        dx <= 368.0,
                        222.0 - ((dx - 265.0) / 103.0) * 34.0,
                        0.0,
                    ),
                ),
            ),
        ),
    )

    gun_mask = (dx <= 368.0) & (yy <= y_gun_bot) & (~is_hand_island) & (~is_crown_zone)
    # Trim floating lower-right/left tips in y<212 that are disconnected from main wing contour
    body_prelim = arr[..., 3] * (1.0 - gun_mask.astype(np.float32))
    lbl_b, nb = label(body_prelim > 20.0)
    if nb > 1:
        cnts = np.bincount(lbl_b.ravel())
        cnts[0] = 0
        # Any isolated floating island < 3500 px belongs to outer sapphire pod / turret tips -> assign to guns!
        orphan = (lbl_b > 0) & (cnts[lbl_b] < 3500)
        gun_mask = gun_mask | orphan

    w_gun = np.clip(gaussian_filter(gun_mask.astype(np.float32), sigma=0.75), 0.0, 1.0)

    guns_arr = arr.copy()
    guns_arr[..., 3] *= w_gun
    body_arr = arr.copy()
    body_arr[..., 3] *= (1.0 - w_gun)

    # Also softly taper remaining barrel collar base on body inside dx=106..162, y=248..272 so shoulders look cleanly rounded
    barrel_collar = (dx >= 106.0) & (dx <= 162.0) & (yy < (268.0 - np.clip((162.0 - dx) / 56.0, 0.0, 1.0) * 16.0))
    body_arr[barrel_collar, 3] = 0.0

    # Strip any orphan specks in guns too (< 120px)
    lbl_g, ng = label(guns_arr[..., 3] > 20.0)
    if ng > 1:
        cntg = np.bincount(lbl_g.ravel())
        cntg[0] = 0
        guns_arr[cntg[lbl_g] < 120, 3] = 0.0

    body_final = clean_enclosed_black_pockets_and_defringe(Image.fromarray(np.clip(body_arr, 0, 255).astype(np.uint8), "RGBA"))
    guns_final = clean_enclosed_black_pockets_and_defringe(Image.fromarray(np.clip(guns_arr, 0, 255).astype(np.uint8), "RGBA"))

    full_clean.save(os.path.join(ASSETS, "core-dynamo-t8.png"))
    body_final.save(os.path.join(ASSETS, "core-dynamo-t8-body.png"))
    guns_final.save(os.path.join(ASSETS, "core-dynamo-t8-guns.png"))

    ba = np.array(body_final)[..., 3]
    ga = np.array(guns_final)[..., 3]
    hand_px_body_L = int(np.sum(ba[175:225, 412:462] > 128))
    hand_px_body_R = int(np.sum(ba[175:225, 562:612] > 128))
    hand_px_guns = int(np.sum(ga[175:225, 412:462] > 80) + np.sum(ga[175:225, 562:612] > 80))
    print(f"  D8 body hands px L={hand_px_body_L}, R={hand_px_body_R}, guns overlap px={hand_px_guns}")
    return full_clean, body_final, guns_final


def fix_meteor_t8():
    print("[FIX METEOR T8]")
    full_img = Image.open(os.path.join(ASSETS, "core-meteor-t8.png")).convert("RGBA")
    body_img = Image.open(os.path.join(ASSETS, "core-meteor-t8-body.png")).convert("RGBA")
    guns_img = Image.open(os.path.join(ASSETS, "core-meteor-t8-guns.png")).convert("RGBA")

    b_arr = np.array(body_img).astype(np.float32)
    f_arr = np.array(full_img).astype(np.float32)
    yy, xx = np.mgrid[0:682, 0:1024].astype(np.float32)
    dx = np.abs(xx - 512.0)

    # 1. Remove protruding floating lattice weapon struts on both sides of neck (dx=46..158, y=120..202)
    strut_zone = (dx >= 44.0) & (dx <= 165.0) & (yy >= 110.0) & (yy <= 200.0)
    # Preserve lower wing shoulder joints sloping down from dx=165 (y=170) to dx=85 (y=215)
    wing_arch_y = 216.0 - np.clip((dx - 85.0) / 80.0, 0.0, 1.0) * 32.0
    kill_struts = strut_zone & (yy < wing_arch_y)
    b_arr[kill_struts, 3] = 0.0

    # Add removed lattice trusses cleanly to guns layer so deployed full image keeps them 100%
    g_arr = np.array(guns_img).astype(np.float32)
    truss_add = strut_zone & (yy < wing_arch_y) & (f_arr[..., 3] > 20.0)
    g_arr = np.where(truss_add[..., None] & (g_arr[..., 3:4] < f_arr[..., 3:4]), f_arr, g_arr)

    # 2. Rebuild sharp basalt-sapphire neck plates cleanly over the blurry horizontal seam band (y=162..204, x=468..556)
    body_clean = clean_enclosed_black_pockets_and_defringe(Image.fromarray(np.clip(b_arr, 0, 255).astype(np.uint8), "RGBA"))
    spine_patch = full_img.crop((472, 210, 552, 260)).resize((80, 44), Image.Resampling.LANCZOS)
    sp_a = np.array(spine_patch).astype(np.float32)
    py, px = np.mgrid[0:44, 0:80].astype(np.float32)
    # Feather top, bottom & sides softly over the neck center
    fx = np.clip((40.0 - np.abs(px - 40.0)) / 10.0, 0.0, 1.0)
    fy = np.clip(np.minimum(py, 44.0 - py) / 9.0, 0.0, 1.0)
    sp_a[..., 3] *= fx * fy
    body_clean.alpha_composite(Image.fromarray(np.clip(sp_a, 0, 255).astype(np.uint8), "RGBA"), (472, 162))

    # Drop any disconnected specks < 200px in body
    bc_arr = np.array(body_clean).astype(np.float32)
    lbl, n = label(bc_arr[..., 3] > 20.0)
    if n > 1:
        cnts = np.bincount(lbl.ravel())
        cnts[0] = 0
        bc_arr[cnts[lbl] < 240, 3] = 0.0
    body_final = clean_enclosed_black_pockets_and_defringe(Image.fromarray(np.clip(bc_arr, 0, 255).astype(np.uint8), "RGBA"))
    guns_final = clean_enclosed_black_pockets_and_defringe(Image.fromarray(np.clip(g_arr, 0, 255).astype(np.uint8), "RGBA"))

    body_final.save(os.path.join(ASSETS, "core-meteor-t8-body.png"))
    guns_final.save(os.path.join(ASSETS, "core-meteor-t8-guns.png"))
    return full_img, body_final, guns_final


def fix_helix_t8():
    print("[FIX HELIX T8]")
    full_img = Image.open(os.path.join(ASSETS, "core-helix-t8.png")).convert("RGBA")
    body_img = Image.open(os.path.join(ASSETS, "core-helix-t8-body.png")).convert("RGBA")
    guns_img = Image.open(os.path.join(ASSETS, "core-helix-t8-guns.png")).convert("RGBA")

    g_arr = np.array(guns_img).astype(np.float32)
    yy, xx = np.mgrid[0:682, 0:1024].astype(np.float32)
    dx = np.abs(xx - 512.0)

    # Trim the two furry pink/white unicorn ear tips trapped beside the central cyan rail in guns (dx=14..32, y=184..210)
    is_ear_tip = (dx >= 13.0) & (dx <= 34.0) & (yy >= 182.0) & (yy <= 212.0) & ((g_arr[..., 0] - g_arr[..., 2] > 18.0) | (g_arr[..., :3].min(axis=2) > 185.0))
    g_arr[is_ear_tip, 3] = 0.0

    # Clean tiny silver corner cuts on wing shoulders in body (dx=48..145, y=220..268) -> leave crisp pearl filigree
    b_arr = np.array(body_img).astype(np.float32)
    lbl, n = label(b_arr[..., 3] > 20.0)
    if n > 1:
        cnts = np.bincount(lbl.ravel())
        cnts[0] = 0
        b_arr[cnts[lbl] < 160, 3] = 0.0

    guns_final = clean_enclosed_black_pockets_and_defringe(Image.fromarray(np.clip(g_arr, 0, 255).astype(np.uint8), "RGBA"))
    body_final = clean_enclosed_black_pockets_and_defringe(Image.fromarray(np.clip(b_arr, 0, 255).astype(np.uint8), "RGBA"))
    guns_final.save(os.path.join(ASSETS, "core-helix-t8-guns.png"))
    body_final.save(os.path.join(ASSETS, "core-helix-t8-body.png"))
    return full_img, body_final, guns_final


def fix_dynamo_t7():
    print("[FIX DYNAMO T7]")
    full_img = Image.open(os.path.join(ASSETS, "core-dynamo-t7.png")).convert("RGBA")
    body_img = Image.open(os.path.join(ASSETS, "core-dynamo-t7-body.png")).convert("RGBA")
    guns_img = Image.open(os.path.join(ASSETS, "core-dynamo-t7-guns.png")).convert("RGBA")

    b_arr = np.array(body_img).astype(np.float32)
    yy, xx = np.mgrid[0:682, 0:1024].astype(np.float32)
    dx = np.abs(xx - 512.0)
    # Taper flat horizontal gun-cut shelf above shoulders strictly OUTSIDE raised hands (dx=122..206)
    shoulder_slope = 250.0 - np.clip((dx - 122.0) / 84.0, 0.0, 1.0) * 52.0
    feather = np.clip((yy - (shoulder_slope - 3.0)) / 3.0, 0.0, 1.0)
    b_arr[..., 3] = np.where((dx >= 122.0) & (dx <= 206.0) & (yy <= shoulder_slope), b_arr[..., 3] * feather, b_arr[..., 3])
    lbl, n = label(b_arr[..., 3] > 20.0)
    if n > 1:
        cnts = np.bincount(lbl.ravel())
        cnts[0] = 0
        b_arr[cnts[lbl] < 1200, 3] = 0.0
    body_final = clean_enclosed_black_pockets_and_defringe(Image.fromarray(np.clip(b_arr, 0, 255).astype(np.uint8), "RGBA"))
    body_final.save(os.path.join(ASSETS, "core-dynamo-t7-body.png"))
    return full_img, body_final, guns_img


def fix_tier9_all():
    # 1. DYNAMO T9: Remove horizontal gray bar behind head (dx=26..78, y=246..278, preserving sapphire wing-root spires dx>=78 & crown dx<28)
    print("[FIX DYNAMO T9]")
    d_full = Image.open(os.path.join(ASSETS, "core-dynamo-t9.png")).convert("RGBA")
    d_body = Image.open(os.path.join(ASSETS, "core-dynamo-t9-body.png")).convert("RGBA")
    d_guns = Image.open(os.path.join(ASSETS, "core-dynamo-t9-guns.png")).convert("RGBA")
    db = np.array(d_body).astype(np.float32)
    yy, xx = np.mgrid[0:682, 0:1024].astype(np.float32)
    dx = np.abs(xx - 512.0)
    # Preserve center helmet spire (dx <= 28) & purple winglet tips on helmet (dx <= 35, y >= 260) and tall wing spires (dx >= 74)
    helmet_arch = 248.0 + np.clip((dx / 34.0) ** 2, 0.0, 1.0) * 26.0
    gray_bar = (dx >= 28.0) & (dx <= 74.0) & (yy >= 244.0) & (yy <= 275.5) & (yy < np.maximum(274.5, helmet_arch))
    db[gray_bar, 3] = 0.0
    # Also soft feather 2px along y=274.5..277 for clean shoulder line
    soft_s = (dx >= 34.0) & (dx <= 72.0) & (yy >= 274.5) & (yy <= 277.0)
    db[soft_s, 3] *= np.clip((yy[soft_s] - 274.5) / 2.5, 0.0, 1.0)
    d_body_final = clean_enclosed_black_pockets_and_defringe(Image.fromarray(np.clip(db, 0, 255).astype(np.uint8), "RGBA"))
    d_body_final.save(os.path.join(ASSETS, "core-dynamo-t9-body.png"))

    # 2. HELIX T9: Taper square top cut of cyan horn into crisp faceted point (y=240..260, x=506..518)
    print("[FIX HELIX T9]")
    h_full = Image.open(os.path.join(ASSETS, "core-helix-t9.png")).convert("RGBA")
    h_body = Image.open(os.path.join(ASSETS, "core-helix-t9-body.png")).convert("RGBA")
    h_guns = Image.open(os.path.join(ASSETS, "core-helix-t9-guns.png")).convert("RGBA")
    hb = np.array(h_body).astype(np.float32)
    # Carve clean sharp cone tip at y=244..262 around center x=512
    tip_cone = (dx > np.clip((yy - 243.0) * 0.34, 0.0, 7.5)) & (yy >= 240.0) & (yy <= 262.0) & (dx <= 10.0)
    hb[tip_cone, 3] = 0.0
    h_body_final = clean_enclosed_black_pockets_and_defringe(Image.fromarray(np.clip(hb, 0, 255).astype(np.uint8), "RGBA"))
    h_body_final.save(os.path.join(ASSETS, "core-helix-t9-body.png"))

    # 3. METEOR T9: Ensure crisp neck contours & zero faint white haze at y=145..205
    print("[FIX METEOR T9]")
    m_full = Image.open(os.path.join(ASSETS, "core-meteor-t9.png")).convert("RGBA")
    m_body = Image.open(os.path.join(ASSETS, "core-meteor-t9-body.png")).convert("RGBA")
    m_guns = Image.open(os.path.join(ASSETS, "core-meteor-t9-guns.png")).convert("RGBA")
    mb = np.array(m_body).astype(np.float32)
    # Remove any washed semi-transparent pale triangular haze left beside neck above shoulder ridge
    haze = (dx >= 28.0) & (dx <= 96.0) & (yy >= 100.0) & (yy <= 185.0) & (mb[..., 3] < 165.0) & (mb[..., :3].mean(axis=2) > 150.0)
    mb[haze, 3] = 0.0
    m_body_final = clean_enclosed_black_pockets_and_defringe(Image.fromarray(np.clip(mb, 0, 255).astype(np.uint8), "RGBA"))
    m_body_final.save(os.path.join(ASSETS, "core-meteor-t9-body.png"))

    return [
        ("D9", d_full, d_body_final, d_guns),
        ("H9", h_full, h_body_final, h_guns),
        ("M9", m_full, m_body_final, m_guns),
    ]


def build_audit_sheet(entries):
    col_w, row_h = 340, 240
    sheet = Image.new("RGB", (col_w * 3, row_h * len(entries) + 34), (18, 26, 44))
    dr = ImageDraw.Draw(sheet)
    for c, t in enumerate(["IDLE BODY (INTACT)", "WEAPON LAYER (CLEAN)", "DEPLOYED COMPOSITE"]):
        dr.text((c * col_w + 16, 8), t, fill=(254, 240, 138))

    for r, (name, full_im, body_im, guns_im) in enumerate(entries):
        y0 = 34 + r * row_h
        comp = Image.new("RGBA", full_im.size, (0, 0, 0, 0))
        comp.alpha_composite(body_im)
        comp.alpha_composite(guns_im)
        for c, im in enumerate([body_im, guns_im, comp]):
            x0 = c * col_w
            dr.rectangle([x0 + 4, y0 + 4, x0 + col_w - 4, y0 + row_h - 4], fill=(22, 34, 58), outline=(71, 85, 105))
            th = im.copy()
            th.thumbnail((col_w - 16, row_h - 24), Image.Resampling.LANCZOS)
            px = x0 + (col_w - th.width) // 2
            py = y0 + (row_h - th.height) // 2 + 6
            sheet.paste(th, (px, py), th)
        dr.text((12, y0 + 8), name, fill=(125, 211, 252))

    out_p = os.path.join(SCRATCH, "v432_layer_audit_t7_t8_t9.png")
    sheet.save(out_p)
    print(f"Saved audit sheet -> {out_p}")


if __name__ == "__main__":
    entries = []
    d8f, d8b, d8g = fix_dynamo_t8()
    m8f, m8b, m8g = fix_meteor_t8()
    h8f, h8b, h8g = fix_helix_t8()
    d7f, d7b, d7g = fix_dynamo_t7()
    t9_list = fix_tier9_all()
    entries.extend([("D8 DYNAMO", d8f, d8b, d8g), ("M8 METEOR", m8f, m8b, m8g), ("H8 HELIX", h8f, h8b, h8g), ("D7 DYNAMO", d7f, d7b, d7g)])
    entries.extend(t9_list)
    build_audit_sheet(entries)
