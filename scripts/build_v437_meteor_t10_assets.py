import math
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt, label, binary_dilation

ROOT = Path(r"C:\Users\Orlando\.gemini\antigravity\scratch\chrome-taskbar-command-center")
ASSETS = ROOT / "assets"
BRAIN = Path(r"C:\Users\Orlando\.gemini\antigravity\brain\15adc93a-4633-48b3-91ab-72d7cbd3f039")
UP = BRAIN / ".user_uploaded"

FILES = {
    "idle": UP / "media_1795907679323_fb847286.jpg",
    "d_ref": UP / "media_1795907679322_42bac3e0.jpg",
    "f_ref": UP / "media_1795907679347_2a1eea9d.jpg",
    "show": UP / "media_1795907679344_19d5d330.jpg",
}


def defringe_from_black(img: Image.Image, black_thresh: float = 20.0, edge_span: float = 34.0, min_comp: int = 36) -> Image.Image:
    rgba = img.convert("RGBA")
    arr = np.array(rgba).astype(np.float32)
    h, w, _ = arr.shape
    rgb = arr[..., :3]
    alpha = arr[..., 3]
    max_c = rgb.max(axis=2)

    cand = (max_c <= black_thresh) | (alpha <= 18.0)
    lbl, _ = label(cand)
    border = set()
    border.update(np.unique(lbl[0, :]).tolist())
    border.update(np.unique(lbl[-1, :]).tolist())
    border.update(np.unique(lbl[:, 0]).tolist())
    border.update(np.unique(lbl[:, -1]).tolist())
    border.discard(0)
    ext_bg = np.isin(lbl, list(border))

    dist_from_bg = distance_transform_edt(~ext_bg)
    edge_band = (~ext_bg) & (dist_from_bg <= 2.4) & (max_c < (black_thresh + edge_span))
    ramp = np.clip((max_c - 7.0) / edge_span, 0.0, 1.0)
    alpha_new = np.where(ext_bg, 0.0, 255.0)
    alpha_new = np.where(edge_band, ramp * 255.0, alpha_new)
    alpha_new = np.minimum(alpha_new, alpha)
    alpha_new = np.where(alpha_new < 22.0, 0.0, alpha_new)

    fg_lbl, n_fg = label(alpha_new > 20.0)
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

    rgb = np.where((alpha_new > 0)[..., None], rgb, 0.0)
    out = np.zeros((h, w, 4), dtype=np.uint8)
    out[..., :3] = np.clip(rgb, 0, 255).astype(np.uint8)
    out[..., 3] = np.clip(alpha_new, 0, 255).astype(np.uint8)
    return Image.fromarray(out, "RGBA")


def knock_enclosed_black_pockets(img: Image.Image, thresh: float = 16.0, min_area: int = 24) -> Image.Image:
    arr = np.array(img.convert("RGBA")).astype(np.float32)
    h, w, _ = arr.shape
    yy, xx = np.mgrid[0:h, 0:w]
    max_c = arr[..., :3].max(axis=2)
    # Protect very dark obsidian wing interiors in middle bands only if small, target pockets between legs/claws/tail & outer crevices
    blk = (max_c <= thresh) & (arr[..., 3] > 20)
    lbl, n = label(blk)
    if n > 0:
        counts = np.bincount(lbl.ravel())
        counts[0] = 0
        big_blk = counts >= min_area
        mask = big_blk[lbl]
        soft = binary_dilation(mask, iterations=1) & (max_c < thresh + 12.0)
        ramp = np.clip((max_c - thresh * 0.7) / 16.0, 0.0, 1.0)
        arr[..., 3] = np.where(mask, 0.0, np.where(soft, arr[..., 3] * ramp, arr[..., 3]))
    return defringe_from_black(Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA"), black_thresh=14.0, edge_span=22.0, min_comp=40)


def extract_showcase():
    raw = Image.open(FILES["show"]).convert("RGBA")
    clean = defringe_from_black(raw, black_thresh=18.0, edge_span=30.0, min_comp=120)
    clean = knock_enclosed_black_pockets(clean, thresh=14.0, min_area=28)
    arr = np.array(clean)
    ys, xs = np.where(arr[..., 3] > 24)
    pad = 8
    crop = clean.crop((
        max(0, int(xs.min()) - pad),
        max(0, int(ys.min()) - pad),
        min(clean.width, int(xs.max()) + pad + 1),
        min(clean.height, int(ys.max()) + pad + 1),
    ))
    out_p = ASSETS / "core-meteor-t10-showcase.png"
    crop.save(out_p)
    print(f"Saved showcase: {out_p} size={crop.size}")
    return crop


def extract_idle_and_magma():
    raw_idle = Image.open(FILES["idle"]).convert("RGBA")  # 1024 x 571
    clean = defringe_from_black(raw_idle, black_thresh=18.0, edge_span=28.0, min_comp=90)
    clean = knock_enclosed_black_pockets(clean, thresh=13.0, min_area=26)

    # Center horizontally at 512 and place into 1024x682 leaving y=0..111 clean headroom for extended cannon
    canvas = Image.new("RGBA", (1024, 682), (0, 0, 0, 0))
    y_off = 682 - clean.height  # 111px top headroom
    # Measure horizontal symmetry center
    ca = np.array(clean)
    ys, xs = np.where(ca[:, :, 3] > 60)
    cx_cur = float((xs.min() + xs.max()) * 0.5)
    dx = int(round(512.0 - cx_cur))
    canvas.alpha_composite(clean, (dx, y_off))

    # Enforce strict hairline symmetry clean-up only within +/-1px edge if needed, keep native organic stone grain
    body_path = ASSETS / "core-meteor-t10-body.png"
    canvas.save(body_path)
    print(f"Saved rear idle body: {body_path} (y_off={y_off}, dx={dx}, cx_cur={cx_cur:.1f})")

    arr_b = np.array(canvas).astype(np.float32)
    h, w, _ = arr_b.shape
    yy, xx = np.mgrid[0:h, 0:w]

    # Separate clean compact hexagonal forge dome in body so deployed extended cannon cleanly replaces it without double rim!
    # In fb847286 (prior to y_off=111):
    # - Hexagonal compact forge top is y=3..85, shoulder collar yoke starts at y~85..140 around x in [425..599]
    # After y_off=111 -> stowed dome strictly inside x in [442..582], y in [108..216] tapering cleanly down behind collar yoke at y=218!
    dist_c = np.abs(xx - 512.0)
    dome_half_w = np.where(yy < 165, 58.0, np.where(yy < 200, 68.0, 56.0))
    stowed_mask = (yy >= 108) & (yy <= 214) & (dist_c <= dome_half_w) & (arr_b[..., 3] > 20)
    dist_st = distance_transform_edt(stowed_mask)
    keep_weight = np.where(stowed_mask, np.clip(1.0 - dist_st / 2.2, 0.0, 1.0), 1.0)

    nostow_arr = arr_b.copy()
    nostow_arr[..., 3] *= keep_weight
    nostow_img = Image.fromarray(np.clip(nostow_arr, 0, 255).astype(np.uint8), "RGBA")
    nostow_img.save(ASSETS / "core-meteor-t10-body-nostow.png")

    stowed_arr = arr_b.copy()
    stowed_arr[..., 3] *= (1.0 - keep_weight)
    stowed_img = Image.fromarray(np.clip(stowed_arr, 0, 255).astype(np.uint8), "RGBA")
    stowed_img.save(ASSETS / "core-meteor-t10-stowed-cannon.png")

    # Independent magma channel mask (bright orange-yellow molten streams & spine fissures, excluding cold blue cobalt & dark basalt)
    r, g, b, a = arr_b[..., 0], arr_b[..., 1], arr_b[..., 2], arr_b[..., 3]
    lava_strength = np.clip((r - b * 1.15 - 75.0) / 110.0, 0.0, 1.0) * np.clip((r + g * 0.5 - 150.0) / 140.0, 0.0, 1.0)
    lava_mask = (a > 40) & (lava_strength > 0.25) & (r > 185) & (b < 95)
    mag_arr = np.zeros_like(arr_b)
    mag_arr[..., :3] = arr_b[..., :3]
    mag_arr[..., 3] = np.where(lava_mask, np.clip(lava_strength * 255.0, 0, 255), 0.0)
    mag_img = Image.fromarray(np.clip(mag_arr, 0, 255).astype(np.uint8), "RGBA")
    mag_img.save(ASSETS / "core-meteor-t10-magma.png")
    print(f"Saved magma mask px={int(lava_mask.sum())}, body-nostow & stowed-cannon")

    # Detect 6 glowing circular wing-root/shoulder medallions (x in [210..425] and [599..814], y in [180..410])
    # Wait: let's measure bright orange orbs inside those joint regions!
    orb_cand = (a > 120) & (r > 205) & (g > 110) & (b < 80) & (yy >= 195) & (yy <= 415) & (((xx >= 200) & (xx <= 425)) | ((xx >= 599) & (xx <= 824)))
    # Check distinct local peaks on left side then mirror accurately
    olbl, on = label(orb_cand)
    joints = []
    for i in range(1, on + 1):
        oys, oxs = np.where(olbl == i)
        if 80 <= len(oxs) <= 1800 and (oys.max() - oys.min()) < 48 and (oxs.max() - oxs.min()) < 48:
            joints.append((round(float(oxs.mean()), 1), round(float(oys.mean()), 1), len(oxs)))
    joints.sort(key=lambda t: t[0])
    print("Detected candidate shoulder/wing joint orbs:", joints)
    return canvas, nostow_img, stowed_img, mag_img, y_off


def extract_deployed_cannon(body_img: Image.Image, y_off: int):
    """Extract tall 4-ring hexagonal gold-and-basalt forge cannon from d_ref, clean laser glare, scale & align cleanly at x=512."""
    d_raw = np.array(Image.open(FILES["d_ref"]).convert("RGB")).astype(np.float32)  # H=1024, W=935
    dh, dw, _ = d_raw.shape
    dyy, dxx = np.mgrid[0:dh, 0:dw]
    dist_c = np.abs(dxx - 467.5)

    # In d_ref (42bac3e0.jpg):
    # - Hexagonal top rim: y in [318..360], dist_c <= 46
    # - 4 stacked hexagonal rings: y in [360..512], widening smoothly from dist_c <= 38..62
    # - Gold shoulder buttresses + collar base: y in [512..615], dist_c <= 94
    max_c = d_raw.max(axis=2)
    col_env = (
        ((dyy >= 316) & (dyy <= 368) & (dist_c <= 48.0))
        | ((dyy > 368) & (dyy <= 475) & (dist_c <= 42.0 + (dyy - 368) * 0.14))
        | ((dyy > 475) & (dyy <= 596) & (dist_c <= 56.0 + (dyy - 475) * 0.34))
    )
    # Exclude dark starfield notches outside the angled outer buttress slopes at y in [510..596]
    # Keep strictly solid armor foreground (warm gold / magma / dark basalt connected to center barrel)
    fg = col_env & (max_c > 32.0)

    # Remove stray spark wisps above the crisp top hexagonal rim (top gold corners peak at ~y=320 around dist_c in [14..42], dip gently or flat across center)
    fg &= ~((dyy < 322) & (dist_c > 28))
    fg &= (dyy >= 319)
    # Suppress bright vertical laser flare pixels along the top hexagonal rim & hollow mouth interior
    clean_rgb = d_raw.copy()
    for py in range(319, 354):
        for px in range(440, 496):
            dc = abs(px - 467.5)
            r0, g0, b0 = clean_rgb[py, px]
            # Strip pure-white/yellow wispy sparks sticking up outside the top hexagonal slope (slope rises from center? No, flat-top hexagon!)
            if py < 323 and min(r0, g0, b0) > 130 and dc < 24:
                fg[py, px] = False
                continue
            if min(r0, g0, b0) > 155 and dc < 26:
                if py <= 327:
                    clean_rgb[py, px] = [212.0, 148.0, 48.0]
                elif py <= 334:
                    clean_rgb[py, px] = [165.0, 74.0, 18.0]
                else:
                    src_y = min(358, py + 14)
                    clean_rgb[py, px] = np.clip(d_raw[src_y, px] * np.array([0.92, 0.68, 0.35]), 0, 255)

    # Build crop RGBA and defringe
    c_arr = np.zeros((dh, dw, 4), dtype=np.float32)
    c_arr[..., :3] = clean_rgb
    c_arr[..., 3] = np.where(fg, 255.0, 0.0)
    c_crop = Image.fromarray(np.clip(c_arr, 0, 255).astype(np.uint8), "RGBA").crop((368, 315, 567, 598))
    c_crop = defringe_from_black(c_crop, black_thresh=18.0, edge_span=24.0, min_comp=40)

    # Mirror-symmetrize left half across center x for dead-even hexagonal geometry
    ca = np.array(c_crop).astype(np.float32)
    cw = ca.shape[1]
    mid = cw // 2
    right_m = ca[:, ::-1, :]
    sym = np.where((ca[..., 3:4] >= right_m[..., 3:4]), ca, right_m)
    # Average RGB in shared opaque center pixels for razor symmetry
    both = (ca[..., 3] > 200) & (right_m[..., 3] > 200)
    for ch in range(3):
        sym[..., ch] = np.where(both, 0.5 * ca[..., ch] + 0.5 * right_m[..., ch], sym[..., ch])
    c_sym = Image.fromarray(np.clip(sym, 0, 255).astype(np.uint8), "RGBA")

    # Scale barrel width at shoulder base to match body's collar opening (~176px wide vs 199px crop) -> scale ~ 0.90, height ~ 255px
    # Place it on 1024x682 so bottom shoulder buttresses seat at y=252 (overlapping behind chest yoke cleanly) and muzzle aperture sits at y~20!
    tw = int(round(c_sym.width * 0.92))
    th = int(round(c_sym.height * 0.88))
    c_resized = c_sym.resize((tw, th), Image.Resampling.LANCZOS)

    guns_canvas = Image.new("RGBA", (1024, 682), (0, 0, 0, 0))
    paste_x = 512 - tw // 2
    paste_y = 14
    guns_canvas.alpha_composite(c_resized, (paste_x, paste_y))

    # Smoothly feather bottom edge (last 18px y = paste_y+th-18 .. paste_y+th) so splice into spine yoke is invisible
    ga = np.array(guns_canvas).astype(np.float32)
    bot_y = paste_y + th
    for y in range(max(0, bot_y - 22), min(682, bot_y)):
        t_fade = max(0.0, min(1.0, (bot_y - y) / 22.0))
        ga[y, :, 3] *= t_fade
    guns_clean = Image.fromarray(np.clip(ga, 0, 255).astype(np.uint8), "RGBA")
    guns_path = ASSETS / "core-meteor-t10-guns.png"
    guns_clean.save(guns_path)

    # Measure exact hexagonal aperture center (y ~ paste_y + 18)
    alpha_band = ga[:, 495:529, 3] > 120
    ays, _ = np.where(alpha_band)
    top_rim_y = int(ays.min()) if len(ays) else 20
    muzzle_y = top_rim_y + 12

    # Save deployed composite core-meteor-t10.png (guns + body_nostow!)
    nostow_img = Image.open(ASSETS / "core-meteor-t10-body-nostow.png").convert("RGBA")
    comp = Image.new("RGBA", (1024, 682), (0, 0, 0, 0))
    comp.alpha_composite(guns_clean)
    comp.alpha_composite(nostow_img)
    comp_path = ASSETS / "core-meteor-t10.png"
    comp.save(comp_path)

    print(f"Saved guns: {guns_path} (paste_y={paste_y}, bot_y={bot_y}, muzzle_y={muzzle_y}) & composite: {comp_path}")
    return guns_clean, comp, muzzle_y


def build_audit_sheet(showcase, body, guns, magma, comp, muzzle_y):
    # Checkerboard background tile helper
    def checker(w, h, s=24):
        yy, xx = np.mgrid[0:h, 0:w]
        c = (((xx // s) + (yy // s)) % 2) == 0
        arr = np.zeros((h, w, 4), dtype=np.uint8)
        arr[..., 0] = np.where(c, 42, 28)
        arr[..., 1] = np.where(c, 46, 32)
        arr[..., 2] = np.where(c, 54, 40)
        arr[..., 3] = 255
        return Image.fromarray(arr, "RGBA")

    cw, ch = 1536, 920
    sheet = Image.new("RGBA", (cw, ch), (10, 13, 22, 255))
    draw = ImageDraw.Draw(sheet)

    panels = [
        ("1. Showcase (19d5d330)", showcase, 20, 40, 480, 320, True),
        ("2. Rear Idle (fb847286) + Crosshairs", body, 528, 40, 480, 320, True),
        ("3. Deployed Composite (guns+body)", comp, 1036, 40, 480, 320, True),
        ("4. Extracted Hexagonal Cannon Only", guns, 20, 460, 480, 320, True),
        ("5. Magma Flow Layer Only", magma, 528, 460, 480, 320, False),
        ("6. Rear Idle Over Dark Arena", body, 1036, 460, 480, 320, False),
    ]

    for title, im, px, py, pw, ph, use_chk in panels:
        bg = checker(pw, ph) if use_chk else Image.new("RGBA", (pw, ph), (6, 9, 18, 255))
        sheet.alpha_composite(bg, (px, py))
        scale = min(pw / im.width, ph / im.height)
        rw, rh = int(round(im.width * scale)), int(round(im.height * scale))
        ox, oy = px + (pw - rw) // 2, py + (ph - rh) // 2
        sheet.alpha_composite(im.resize((rw, rh), Image.Resampling.LANCZOS), (ox, oy))
        draw.rectangle([px, py, px + pw, py + ph], outline=(90, 110, 145, 255), width=2)
        draw.text((px + 8, py - 20), title, fill=(253, 224, 71, 255))

        # Plot alignment crosshairs on panels 2 & 3 (1024x682 reference)
        if title.startswith("2.") or title.startswith("3."):
            pts = [
                ("ANC", 512, 396, (56, 189, 248, 255)),
                ("MUZ_D", 512, muzzle_y, (254, 240, 138, 255)),
                ("MUZ_STOW", 512, 136, (251, 146, 60, 255)),
                ("SH_L", 414, 246, (167, 243, 208, 255)),
                ("SH_R", 610, 246, (167, 243, 208, 255)),
                ("P1", 330, 246, (251, 146, 60, 255)),
                ("P2", 294, 271, (251, 146, 60, 255)),
                ("P3", 306, 342, (251, 146, 60, 255)),
                ("P4", 718, 342, (251, 146, 60, 255)),
                ("P5", 730, 271, (251, 146, 60, 255)),
                ("P6", 694, 246, (251, 146, 60, 255)),
            ]
            for name, rx, ry, col in pts:
                sx = ox + rx * scale
                sy = oy + ry * scale
                draw.ellipse([sx - 4, sy - 4, sx + 4, sy + 4], outline=col, width=2)
                draw.text((sx + 6, sy - 6), name, fill=col)

    out_audit = BRAIN / "v437_meteor_t10_layers_audit.png"
    sheet.save(out_audit)
    print(f"Saved audit sheet: {out_audit}")


if __name__ == "__main__":
    sh = extract_showcase()
    body, nostow, stowed, magma, y_off = extract_idle_and_magma()
    guns, comp, muz_y = extract_deployed_cannon(body, y_off)
    build_audit_sheet(sh, body, guns, magma, comp, muz_y)
