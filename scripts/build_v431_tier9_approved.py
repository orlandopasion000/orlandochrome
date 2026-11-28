import os
import numpy as np
from PIL import Image, ImageDraw, ImageEnhance
from scipy.ndimage import distance_transform_edt, label, binary_dilation

ROOT = r"C:\Users\Orlando\.gemini\antigravity\scratch\chrome-taskbar-command-center"
ASSETS = os.path.join(ROOT, "assets")
SCRATCH = os.path.join(ROOT, "scratch")
BRAIN = r"C:\Users\Orlando\.gemini\antigravity\brain\15adc93a-4633-48b3-91ab-72d7cbd3f039"
UPLOADS = os.path.join(BRAIN, ".user_uploaded")
os.makedirs(SCRATCH, exist_ok=True)

UPLOAD_MAP = {
    "dynamo_rear": os.path.join(UPLOADS, "media_1795862872628_d75a8bcf.png"),
    "helix_rear":  os.path.join(UPLOADS, "media_1795862872633_30714de0.png"),
    "meteor_rear": os.path.join(UPLOADS, "media_1795862872618_a79e9098.jpg"),
    "helix_show":  os.path.join(UPLOADS, "media_1795862872621_bf119e7e.jpg"),
    "meteor_show": os.path.join(UPLOADS, "media_1795862872643_a89764a7.png"),
    "dynamo_show": os.path.join(UPLOADS, "media_1795862872653_609bc55f.png"),
}


def strip_exterior_black_and_defringe(img: Image.Image, from_black_bg: bool = False, black_thresh: float = 19.0) -> Image.Image:
    """Extract clean RGBA sprite from black JPEG/PNG backdrop and decontaminate edge pixels."""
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
        edge_band = (~ext_bg) & (dist_from_bg <= 2.2) & (max_c < (black_thresh + 26.0))
        a_out = np.where(ext_bg, 0.0, 255.0)
        ramp = np.clip((max_c - 8.0) / 34.0, 0.0, 1.0)
        a_out = np.where(edge_band, ramp * 255.0, a_out)
        alpha = a_out

    alpha = np.where(alpha < 20.0, 0.0, alpha)
    labeled_fg, n_fg = label(alpha > 18.0)
    if n_fg > 1:
        counts = np.bincount(labeled_fg.ravel())
        counts[0] = 0
        keep = counts >= 28
        alpha = np.where(keep[labeled_fg], alpha, 0.0)

    solid_mask = alpha >= 230.0
    if np.any(solid_mask):
        dist_to_solid, indices = distance_transform_edt(~solid_mask, return_indices=True)
        iy, ix = indices
        edge_fix = (alpha > 0.0) & (~solid_mask) & (dist_to_solid <= 4.0)
        for ch in range(3):
            clean_ch = rgb[..., ch][iy, ix]
            blend = np.clip((230.0 - alpha) / 180.0, 0.25, 0.85)
            rgb[..., ch] = np.where(edge_fix, rgb[..., ch] * (1.0 - blend) + clean_ch * blend, rgb[..., ch])

    rgb = np.where((alpha > 0)[..., None], rgb, 0.0)
    out = np.zeros((h, w, 4), dtype=np.uint8)
    out[..., :3] = np.clip(rgb, 0, 255).astype(np.uint8)
    out[..., 3] = np.clip(alpha, 0, 255).astype(np.uint8)
    return Image.fromarray(out, "RGBA")


def place_centered_1024x682(img: Image.Image, y_off: int) -> Image.Image:
    if img.size == (1024, 682) and y_off == 0:
        return img.copy()
    canvas = Image.new("RGBA", (1024, 682), (0, 0, 0, 0))
    x_off = (1024 - img.width) // 2
    canvas.alpha_composite(img, (x_off, y_off))
    return canvas


def build_dynamo():
    show = strip_exterior_black_and_defringe(Image.open(UPLOAD_MAP["dynamo_show"]), from_black_bg=False)
    rear_raw = strip_exterior_black_and_defringe(Image.open(UPLOAD_MAP["dynamo_rear"]), from_black_bg=False)
    y_off = 85
    full = place_centered_1024x682(rear_raw, y_off)

    # Isolate overhead central laser cannon barrel + flanking gold-sapphire fin struts
    # Above her crown (orig_y ~ 170 center dip, orig_y ~ 180 flanking collar; full_y = orig_y + y_off)
    arr = np.array(full).astype(np.float32)
    h, w, _ = arr.shape
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)

    # Isolate ONLY the central sapphire-gold overhead laser cannon barrel (`dx <= 58` down to orig_y=186, dips at orig_y=167 around center crown tip)
    dx = np.abs(xx - 512.0)
    in_x = dx <= 54.0
    cut_y = (y_off + 188.0) - np.clip(1.0 - (dx / 24.0) ** 2, 0.0, 1.0) * 21.0
    w_gun = np.clip((cut_y + 1.0 - yy) / 2.0, 0.0, 1.0) * in_x.astype(np.float32)

    guns_arr = arr.copy()
    guns_arr[..., 3] *= w_gun
    body_arr = arr.copy()
    body_arr[..., 3] *= (1.0 - w_gun)

    # Clear small cannon bezel arch right above crown filigree (dx <= 18, orig_y < 166)
    b_a = body_arr
    top_crown_dome = (dx <= 20.0) & (yy < (y_off + 165.0))
    b_a[top_crown_dome, 3] = 0.0

    guns = strip_exterior_black_and_defringe(Image.fromarray(np.clip(guns_arr, 0, 255).astype(np.uint8), "RGBA"))
    body = strip_exterior_black_and_defringe(Image.fromarray(np.clip(b_a, 0, 255).astype(np.uint8), "RGBA"))

    show.save(os.path.join(ASSETS, "core-dynamo-t9-showcase.png"))
    body.save(os.path.join(ASSETS, "core-dynamo-t9-body.png"))
    guns.save(os.path.join(ASSETS, "core-dynamo-t9-guns.png"))
    full.save(os.path.join(ASSETS, "core-dynamo-t9.png"))
    return full, body, guns, show


def build_helix():
    show = strip_exterior_black_and_defringe(Image.open(UPLOAD_MAP["helix_show"]), from_black_bg=True)
    rear_raw = strip_exterior_black_and_defringe(Image.open(UPLOAD_MAP["helix_rear"]), from_black_bg=False)
    y_off = 80
    full = place_centered_1024x682(rear_raw, y_off)

    arr = np.array(full).astype(np.float32)
    h, w, _ = arr.shape
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    dx = np.abs(xx - 512.0)

    # Exclude ONLY the true slender cyan horn (`orig_y >= 166, dx <= 4..9`) & unicorn head/ears (`orig_y >= 192`)!
    orig_y = yy - y_off
    is_horn_tip = (orig_y >= 166.0) & (orig_y < 194.0) & (dx <= np.clip(3.2 + (orig_y - 166.0) * 0.16, 3.2, 8.2))
    is_head = (orig_y >= 194.0) & (dx <= np.clip(28.0 + (orig_y - 194.0) * 0.28, 28.0, 42.0))
    is_head_or_horn = is_horn_tip | is_head

    arch_cut_y = 248.0 - np.clip(np.abs(dx - 55.0) / 38.0, 0.0, 1.0) * 14.0
    center_gun_zone = (dx <= np.where(orig_y < 165.0, 80.0, 90.0)) & (orig_y <= arch_cut_y) & (~is_head_or_horn)

    # 2. Left & Right Squared Silver Shoulder Rail Barrels contoured down along curved gold shoulder filigree
    rail_cut_y = 258.0 - np.clip(((dx - 130.0) / 42.0) ** 2, 0.0, 1.0) * 8.0
    side_rail_zone = (dx >= 86.0) & (dx <= 172.0) & (orig_y >= 82.0) & (orig_y <= rail_cut_y)

    gun_w = (center_gun_zone | side_rail_zone).astype(np.float32)

    guns_arr = arr.copy()
    guns_arr[..., 3] *= gun_w
    body_arr = arr.copy()
    body_arr[..., 3] *= (1.0 - gun_w)

    # Remove tiny disconnected gold arch specks (< 220px) beside horn tip
    b_l, bn = label(body_arr[..., 3] > 24.0)
    if bn > 1:
        cnts = np.bincount(b_l.ravel())
        cnts[0] = 0
        body_arr[cnts[b_l] < 220, 3] = 0.0

    guns = strip_exterior_black_and_defringe(Image.fromarray(np.clip(guns_arr, 0, 255).astype(np.uint8), "RGBA"))
    body = strip_exterior_black_and_defringe(Image.fromarray(np.clip(body_arr, 0, 255).astype(np.uint8), "RGBA"))

    show.save(os.path.join(ASSETS, "core-helix-t9-showcase.png"))
    body.save(os.path.join(ASSETS, "core-helix-t9-body.png"))
    guns.save(os.path.join(ASSETS, "core-helix-t9-guns.png"))
    full.save(os.path.join(ASSETS, "core-helix-t9.png"))
    return full, body, guns, show


def build_meteor():
    show = strip_exterior_black_and_defringe(Image.open(UPLOAD_MAP["meteor_show"]), from_black_bg=False)
    # Meteor rear is 1024x682 RGB on #000000 -> carefully preserve deep charcoal obsidian interior scales!
    full = strip_exterior_black_and_defringe(Image.open(UPLOAD_MAP["meteor_rear"]), from_black_bg=True, black_thresh=14.0)

    arr = np.array(full).astype(np.float32)
    h, w, _ = arr.shape
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    dx = np.abs(xx - 512.0)

    # Separate giant central hexagonal forge cannon housing from body (`dx <= 96` top, `86` collar)
    collar_cut_y = 192.0 - np.clip((dx / 88.0) ** 2, 0.0, 1.0) * 14.0
    max_gun_dx = np.where(yy < 152.0, 102.0, 88.0)
    is_cannon = (dx <= max_gun_dx) & (yy <= collar_cut_y)
    cannon_w = is_cannon.astype(np.float32) * np.where(yy > (collar_cut_y - 8.0), np.clip((collar_cut_y - yy) / 8.0, 0.0, 1.0), 1.0)

    guns_arr = arr.copy()
    guns_arr[..., 3] *= cannon_w

    body_arr = arr.copy()
    body_arr[..., 3] *= (1.0 - cannon_w)

    # Clear dark side pockets under removed cannon collar and smoothly reconstruct full-shoulder HORNLESS dragon skull
    body_tmp = Image.fromarray(np.clip(body_arr, 0, 255).astype(np.uint8), "RGBA")
    bt_arr = np.array(body_tmp).astype(np.float32)
    bty, btx = np.mgrid[0:682, 0:1024].astype(np.float32)
    dark_pockets = (bty >= 158) & (bty <= 212) & (np.abs(btx - 512.0) >= 42) & (np.abs(btx - 512.0) <= 98) & (bt_arr[..., :3].max(axis=2) < 55.0)
    bt_arr[dark_pockets, 3] = 0.0
    body_tmp = strip_exterior_black_and_defringe(Image.fromarray(np.clip(bt_arr, 0, 255).astype(np.uint8), "RGBA"))

    # Sample wider basalt-gold shoulder/spine plate block so base bridges cleanly out to shoulder joints (`width=156`)
    spine_src = full.crop((434, 214, 590, 336))
    head_crown = spine_src.resize((154, 108), Image.Resampling.LANCZOS).transpose(Image.FLIP_TOP_BOTTOM)
    hc_arr = np.array(head_crown).astype(np.float32)
    hy, hx = np.mgrid[0:hc_arr.shape[0], 0:hc_arr.shape[1]].astype(np.float32)
    taper_half = np.where(hy < 24.0,
                          24.0 * np.sqrt(np.clip((hy + 2.0) / 26.0, 0.02, 1.0)),
                          24.0 + (np.maximum(0.0, hy - 24.0) / 84.0) ** 1.10 * 52.0)
    dist_edge = taper_half - np.abs(hx - 77.0)
    mask_hc = np.clip(dist_edge / 4.0, 0.0, 1.0)
    hc_arr[..., 3] *= mask_hc
    head_crown = Image.fromarray(np.clip(hc_arr, 0, 255).astype(np.uint8), "RGBA")

    body_recon = Image.new("RGBA", (1024, 682), (0, 0, 0, 0))
    body_recon.alpha_composite(head_crown, (512 - head_crown.width // 2, 108))
    body_recon.alpha_composite(body_tmp)

    guns = strip_exterior_black_and_defringe(Image.fromarray(np.clip(guns_arr, 0, 255).astype(np.uint8), "RGBA"))
    body = strip_exterior_black_and_defringe(body_recon)

    # Guarantee deployed full = body + guns composited cleanly aligns identically to uploaded rear art
    deployed = Image.new("RGBA", (1024, 682), (0, 0, 0, 0))
    deployed.alpha_composite(body)
    deployed.alpha_composite(guns)
    # Keep crisp original pixels inside cannon region from full
    deployed.alpha_composite(full)

    show.save(os.path.join(ASSETS, "core-meteor-t9-showcase.png"))
    body.save(os.path.join(ASSETS, "core-meteor-t9-body.png"))
    guns.save(os.path.join(ASSETS, "core-meteor-t9-guns.png"))
    deployed.save(os.path.join(ASSETS, "core-meteor-t9.png"))
    return deployed, body, guns, show


def audit_metrics_and_sheet(rows):
    col_w, row_h = 360, 290
    titles = [
        "1. CHARACTER SHOWCASE",
        "2. IDLE REAR BODY (NO WEAPON)",
        "3. ALIGNED WEAPON LAYER",
        "4. DEPLOYED COMPOSITE",
    ]
    sheet = Image.new("RGB", (col_w * 4, row_h * 3 + 44), (10, 14, 24))
    dr = ImageDraw.Draw(sheet)
    for c, t in enumerate(titles):
        dr.text((c * col_w + 14, 14), t, fill=(254, 240, 138))

    for r_idx, (mode_name, full, body, guns, show) in enumerate(rows):
        y0 = 44 + r_idx * row_h
        for c, im in enumerate([show, body, guns, full]):
            x0 = c * col_w
            dr.rectangle([x0 + 4, y0 + 4, x0 + col_w - 4, y0 + row_h - 4], fill=(16, 20, 34), outline=(56, 70, 104))
            scaled = im.copy()
            scaled.thumbnail((col_w - 20, row_h - 32), Image.Resampling.LANCZOS)
            px = x0 + (col_w - scaled.width) // 2
            py = y0 + (row_h - scaled.height) // 2 + 10
            sheet.paste(scaled, (px, py), scaled)
        dr.text((12, y0 + 10), mode_name, fill=(125, 211, 252))

        fa = np.array(full)[..., 3] > 30
        ba = np.array(body)[..., 3] > 30
        ga = np.array(guns)[..., 3] > 60
        fy, fx = np.where(fa)
        by, bx = np.where(ba)
        gy, gx = np.where(ga)
        gy_c, _ = np.where(ga[:, 492:532])
        gy_l, _ = np.where(ga[:, 340:440])
        gy_r, _ = np.where(ga[:, 584:684])
        c_top = int(gy_c.min()) if len(gy_c) else -1
        l_top = int(gy_l.min()) if len(gy_l) else -1
        r_top = int(gy_r.min()) if len(gy_r) else -1
        print(f"[{mode_name}] Full=[{fx.min()}..{fx.max()}, {fy.min()}..{fy.max()}] Body=[{bx.min()}..{bx.max()}, {by.min()}..{by.max()}] Guns=[{gx.min()}..{gx.max()}, {gy.min()}..{gy.max()}] MuzzleTopY=(C:{c_top}, L:{l_top}, R:{r_top})")

    p_scr = os.path.join(SCRATCH, "v431_approved_layer_audit.png")
    p_art = os.path.join(BRAIN, "v431_approved_layer_audit.png")
    sheet.save(p_scr)
    sheet.save(p_art)
    print("SAVED AUDIT SHEET ->", p_scr)


def main():
    m_full, m_body, m_guns, m_show = build_meteor()
    h_full, h_body, h_guns, h_show = build_helix()
    d_full, d_body, d_guns, d_show = build_dynamo()
    audit_metrics_and_sheet([
        ("METEOR · SUPERNOVA FORGE SOVEREIGN", m_full, m_body, m_guns, m_show),
        ("HELIX · CELESTIAL PRISM PARAGON", h_full, h_body, h_guns, h_show),
        ("DYNAMO · ASTRAL TEMPEST EMPRESS", d_full, d_body, d_guns, d_show),
    ])


if __name__ == "__main__":
    main()
