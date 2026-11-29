from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt, label, binary_dilation

ROOT = Path(r"C:\Users\Orlando\.gemini\antigravity\scratch\chrome-taskbar-command-center")
ASSETS = ROOT / "assets"
BRAIN = Path(r"C:\Users\Orlando\.gemini\antigravity\brain\15adc93a-4633-48b3-91ab-72d7cbd3f039")
UP = BRAIN / ".user_uploaded"

FILES = {
    "show": UP / "media_1795911550002_ca5e20ea.jpg",
    "idle": UP / "media_1795911550030_0c65e9e4.png",
    "d_ref": UP / "media_1795911550017_6d8ab8a6.jpg",
    "f_ref": UP / "media_1795911550020_008f107b.jpg",
}


def defringe_from_black(img: Image.Image, black_thresh: float = 20.0, edge_span: float = 32.0, min_comp: int = 45) -> Image.Image:
    rgba = img.convert("RGBA")
    arr = np.array(rgba).astype(np.float32)
    h, w, _ = arr.shape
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
    edge_band = (~ext_bg) & (dist_from_bg <= 2.4) & (max_c < (black_thresh + edge_span))
    ramp = np.clip((max_c - 6.0) / edge_span, 0.0, 1.0)
    alpha_new = np.where(ext_bg, 0.0, 255.0)
    alpha_new = np.where(edge_band, ramp * 255.0, alpha_new)
    alpha_new = np.minimum(alpha_new, alpha)
    alpha_new = np.where(alpha_new < 26.0, 0.0, alpha_new)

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


def defringe_rgba_transparent(img: Image.Image, alpha_cut: float = 28.0, min_comp: int = 55) -> Image.Image:
    """Clean pre-keyed RGBA sprite: hard-strip faint alpha dust (<28), remove specks, unmix faint halo."""
    arr = np.array(img.convert("RGBA")).astype(np.float32)
    h, w, _ = arr.shape
    rgb = arr[..., :3]
    alpha = arr[..., 3]

    # Strip faint dust outside main body
    alpha_clean = np.where(alpha < alpha_cut, 0.0, alpha)

    # Keep only major connected foreground components
    fg_lbl, n_fg = label(alpha_clean > 0.0)
    if n_fg > 1:
        counts = np.bincount(fg_lbl.ravel())
        counts[0] = 0
        keep = counts >= min_comp
        alpha_clean = np.where(keep[fg_lbl], alpha_clean, 0.0)

    # Un-premultiply/clean semi-transparent silhouette edges from solid interior pixels
    solid = alpha_clean >= 230.0
    if np.any(solid):
        dist_s, (iy, ix) = distance_transform_edt(~solid, return_indices=True)
        edge_band = (alpha_clean > 0.0) & (~solid) & (dist_s <= 4.0)
        for ch in range(3):
            nearest = rgb[..., ch][iy, ix]
            w_mix = np.clip((230.0 - alpha_clean) / 200.0, 0.25, 0.85)
            rgb[..., ch] = np.where(edge_band, rgb[..., ch] * (1.0 - w_mix) + nearest * w_mix, rgb[..., ch])

    rgb = np.where((alpha_clean > 0)[..., None], rgb, 0.0)
    out = np.zeros((h, w, 4), dtype=np.uint8)
    out[..., :3] = np.clip(rgb, 0, 255).astype(np.uint8)
    out[..., 3] = np.clip(alpha_clean, 0, 255).astype(np.uint8)
    return Image.fromarray(out, "RGBA")


def knock_enclosed_black_pockets(img: Image.Image, thresh: float = 16.0, min_area: int = 28) -> Image.Image:
    arr = np.array(img.convert("RGBA")).astype(np.float32)
    max_c = arr[..., :3].max(axis=2)
    blk = (max_c <= thresh) & (arr[..., 3] > 20)
    lbl, n = label(blk)
    if n > 0:
        counts = np.bincount(lbl.ravel())
        counts[0] = 0
        mask = (counts >= min_area)[lbl]
        soft = binary_dilation(mask, iterations=1) & (max_c < thresh + 12.0)
        ramp = np.clip((max_c - thresh * 0.7) / 16.0, 0.0, 1.0)
        arr[..., 3] = np.where(mask, 0.0, np.where(soft, arr[..., 3] * ramp, arr[..., 3]))
    return defringe_from_black(Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA"), black_thresh=14.0, edge_span=22.0, min_comp=45)


def extract_showcase():
    raw = Image.open(FILES["show"]).convert("RGBA")
    clean = defringe_from_black(raw, black_thresh=18.0, edge_span=28.0, min_comp=120)
    clean = knock_enclosed_black_pockets(clean, thresh=14.0, min_area=30)
    arr = np.array(clean)
    ys, xs = np.where(arr[..., 3] > 26)
    pad = 8
    crop = clean.crop((
        max(0, int(xs.min()) - pad),
        max(0, int(ys.min()) - pad),
        min(clean.width, int(xs.max()) + pad + 1),
        min(clean.height, int(ys.max()) + pad + 1),
    ))
    out_p = ASSETS / "core-helix-t10-showcase.png"
    crop.save(out_p)
    print(f"Saved showcase: {out_p} size={crop.size}")
    return crop


def extract_idle_and_layers():
    raw_idle = Image.open(FILES["idle"]).convert("RGBA")  # 1024 x 523
    clean = defringe_rgba_transparent(raw_idle, alpha_cut=28.0, min_comp=60)

    canvas = Image.new("RGBA", (1024, 682), (0, 0, 0, 0))
    y_off = 682 - clean.height  # 159px top headroom for extended prism cannon
    ca = np.array(clean)
    ys, xs = np.where(ca[:, :, 3] > 60)
    cx_cur = float((xs.min() + xs.max()) * 0.5)
    dx = int(round(512.0 - cx_cur))
    canvas.alpha_composite(clean, (dx, y_off))

    # Strip any remaining residual background alpha <= 26
    ba = np.array(canvas)
    stray_count = int(((ba[..., 3] > 0) & (ba[..., 3] < 26)).sum())
    if stray_count > 0:
        ba[..., 3] = np.where(ba[..., 3] < 26, 0, ba[..., 3])
        canvas = Image.fromarray(ba, "RGBA")

    body_path = ASSETS / "core-helix-t10-body.png"
    canvas.save(body_path)
    arr_b = np.array(canvas).astype(np.float32)
    stray_after = int(((arr_b[..., 3] > 0) & (arr_b[..., 3] < 26)).sum())
    print(f"Saved rear idle body: {body_path} (y_off={y_off}, dx={dx}, stray={stray_after})")

    h, w, _ = arr_b.shape
    yy, xx = np.mgrid[0:h, 0:w]
    r, g, b, a = arr_b[..., 0], arr_b[..., 1], arr_b[..., 2], arr_b[..., 3]

    # Measure exact squared shoulder rail bore centers (y ~ 260..320 in 1024x682 canvas)
    lum = (r + g + b) / 3.0
    l_sub = (a[255:315, 385:445] > 180) & (lum[255:315, 385:445] < 65)
    ly, lx = np.where(l_sub)
    l_cx = int(round(385 + lx.mean())) if len(lx) else 415
    l_cy = int(round(255 + ly.mean())) if len(ly) else 281
    r_sub = (a[255:315, 579:639] > 180) & (lum[255:315, 579:639] < 65)
    ry, rx = np.where(r_sub)
    r_cx = int(round(579 + rx.mean())) if len(rx) else 609
    r_cy = int(round(255 + ry.mean())) if len(ry) else 281
    # Mirror cleanly around x=512
    sym_dx = int(round(((512 - l_cx) + (r_cx - 512)) * 0.5))
    muzzle_l = (512 - sym_dx, int(round((l_cy + r_cy) * 0.5)))
    muzzle_r = (512 + sym_dx, int(round((l_cy + r_cy) * 0.5)))

    # Measure horn tip & stowed prism cannon top tip
    horn_ys = np.where(a[:, 512] > 80)[0]
    horn_tip_y = int(horn_ys.min()) if len(horn_ys) else y_off
    stowed_muzzle = (512, horn_tip_y + 102)  # Diamond prism muzzle crest behind horn

    # Extract squared shoulder rails overlay (L: x=382..448, R: x=576..642, y=260..396) for independent firing glow & kick
    rail_mask = (a > 24) & (yy >= 258) & (yy <= 398) & (((xx >= 380) & (xx <= 448)) | ((xx >= 576) & (xx <= 644)))
    rails_arr = np.zeros_like(arr_b)
    rails_arr[..., :3] = arr_b[..., :3]
    # Feather bottom of rail mask so recoil overlay blends cleanly into shoulder mount
    bot_fade = np.clip((398.0 - yy) / 26.0, 0.0, 1.0)
    rails_arr[..., 3] = np.where(rail_mask, arr_b[..., 3] * bot_fade, 0.0)
    rails_img = Image.fromarray(np.clip(rails_arr, 0, 255).astype(np.uint8), "RGBA")
    rails_img.save(ASSETS / "core-helix-t10-rails.png")

    # Independent aquamarine/ice-blade crystal shimmer mask (pure icy cyan-blue pixels, excluding pink mane & warm gold trim)
    ice_strength = np.clip((b - r * 0.92 - 28.0) / 95.0, 0.0, 1.0) * np.clip((g + b * 0.6 - 160.0) / 145.0, 0.0, 1.0)
    ice_mask = (a > 40) & (ice_strength > 0.24) & (b > 175) & (r < 175)
    ice_arr = np.zeros_like(arr_b)
    ice_arr[..., :3] = arr_b[..., :3]
    ice_arr[..., 3] = np.where(ice_mask, np.clip(ice_strength * 255.0, 0, 255), 0.0)
    ice_img = Image.fromarray(np.clip(ice_arr, 0, 255).astype(np.uint8), "RGBA")
    ice_img.save(ASSETS / "core-helix-t10-ice.png")
    print(f"Saved rails & ice shimmer px={int(ice_mask.sum())}, muzzleL={muzzle_l}, muzzleR={muzzle_r}, stowed={stowed_muzzle}")
    return canvas, rails_img, ice_img, y_off, muzzle_l, muzzle_r, stowed_muzzle


def extract_deployed_prism_cannon():
    """Extract tall angular central prism cannon from d_ref (6d8ab8a6.jpg), scrub bright vertical laser glare, mirror-symmetrize & align cleanly at x=512."""
    d_raw = np.array(Image.open(FILES["d_ref"]).convert("RGB")).astype(np.float32)  # 576 x 1024
    dh, dw, _ = d_raw.shape
    dyy, dxx = np.mgrid[0:dh, 0:dw]
    dist_c = np.abs(dxx - 512.0)

    # In 6d8ab8a6.jpg:
    # - Flanking curved crystal claw tips rise to y~66..95 around dist_c in [22..64]
    # - Central faceted prism housing spans y~95..238 inside dist_c <= 58..66
    # - The piercing vertical white-cyan beam sits at dist_c <= 14 for y < 128!
    max_c = d_raw.max(axis=2)
    r0, g0, b0 = d_raw[..., 0], d_raw[..., 1], d_raw[..., 2]

    # Foreground geometry envelope for the mechanical prism assembly only (excludes shooting laser spire & deep space nebula)
    env = (
        ((dyy >= 68) & (dyy <= 118) & (dist_c >= 16.0) & (dist_c <= 56.0))
        | ((dyy > 118) & (dyy <= 248) & (dist_c <= 58.0))
    )
    fg = env & ((r0 + g0 * 1.1 + b0 * 0.8) > 160.0) & (max_c > 80.0)

    # Inside y in [114..176], dist_c < 18, replace overly blown laser core with faceted cyan crystal tone from surrounding wall
    clean_rgb = d_raw.copy()
    for py in range(114, 176):
        wall_l = d_raw[py, 488:496].mean(axis=0)
        wall_r = d_raw[py, 528:536].mean(axis=0)
        cool_fill = np.clip(0.5 * (wall_l + wall_r) * np.array([0.82, 0.96, 1.04]), [45, 150, 200], [150, 238, 255])
        for px in range(494, 530):
            if abs(px - 512.0) < 16.0 and min(clean_rgb[py, px]) > 215.0:
                blend = max(0.0, 1.0 - abs(px - 512.0) / 16.0) * 0.78
                clean_rgb[py, px] = clean_rgb[py, px] * (1.0 - blend) + cool_fill * blend

    c_arr = np.zeros((dh, dw, 4), dtype=np.float32)
    c_arr[..., :3] = clean_rgb
    c_arr[..., 3] = np.where(fg, 255.0, 0.0)
    crop = Image.fromarray(np.clip(c_arr, 0, 255).astype(np.uint8), "RGBA").crop((448, 64, 576, 248))
    crop = defringe_from_black(crop, black_thresh=68.0, edge_span=42.0, min_comp=45)

    # Mirror-symmetrize across x center for crisp mechanical prism alignment
    ca = np.array(crop).astype(np.float32)
    right_m = ca[:, ::-1, :]
    sym = np.where(ca[..., 3:4] >= right_m[..., 3:4], ca, right_m)
    both = (ca[..., 3] > 200) & (right_m[..., 3] > 200)
    for ch in range(3):
        sym[..., ch] = np.where(both, 0.5 * ca[..., ch] + 0.5 * right_m[..., ch], sym[..., ch])
    c_sym = Image.fromarray(np.clip(sym, 0, 255).astype(np.uint8), "RGBA")

    # Scale smoothly (0.94x width, 1.18x height) and dock cleanly behind unicorn horn/mane (paste_y=76 .. bot_y=293)
    tw = int(round(c_sym.width * 0.94))
    th = int(round(c_sym.height * 1.18))
    c_resized = c_sym.resize((tw, th), Image.Resampling.LANCZOS)

    guns_canvas = Image.new("RGBA", (1024, 682), (0, 0, 0, 0))
    paste_x = 512 - tw // 2
    paste_y = 76
    guns_canvas.alpha_composite(c_resized, (paste_x, paste_y))

    # Smoothly feather bottom edge so splice behind horn/dorsal prism is invisible
    ga = np.array(guns_canvas).astype(np.float32)
    bot_y = paste_y + th
    for y in range(max(0, bot_y - 34), min(682, bot_y)):
        t_fade = max(0.0, min(1.0, (bot_y - y) / 34.0))
        ga[y, :, 3] *= t_fade
    guns_clean = Image.fromarray(np.clip(ga, 0, 255).astype(np.uint8), "RGBA")
    guns_path = ASSETS / "core-helix-t10-guns.png"
    guns_clean.save(guns_path)

    # Measure extended prism cannon bore mouth (right between the twin claw flanges at top of central prism barrel)
    ays, _ = np.where(ga[:, 494:530, 3] > 120)
    muzzle_y = int(ays.min()) + 6 if len(ays) else 108

    body_img = Image.open(ASSETS / "core-helix-t10-body.png").convert("RGBA")
    comp = Image.new("RGBA", (1024, 682), (0, 0, 0, 0))
    comp.alpha_composite(guns_clean)
    comp.alpha_composite(body_img)
    comp_path = ASSETS / "core-helix-t10.png"
    comp.save(comp_path)
    print(f"Saved guns: {guns_path} (paste_y={paste_y}, bot_y={bot_y}, centerMuzzle=(512, {muzzle_y})) & composite: {comp_path}")
    return guns_clean, comp, muzzle_y


def build_audit_sheet(showcase, body, rails, ice, guns, comp, center_muzzle_y, stowed_muzzle, muzzle_l, muzzle_r, pods, aux):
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
    sheet = Image.new("RGBA", (cw, ch), (10, 14, 24, 255))
    draw = ImageDraw.Draw(sheet)

    panels = [
        ("1. Showcase (ca5e20ea)", showcase, 20, 40, 480, 320, True),
        ("2. Rear Idle (0c65e9e4) + Crosshairs", body, 528, 40, 480, 320, True),
        ("3. Deployed Composite (guns+body)", comp, 1036, 40, 480, 320, True),
        ("4. Extracted Central Prism Cannon", guns, 20, 460, 480, 320, True),
        ("5. Shoulder Rails + Ice Blade Layer", rails, 528, 460, 480, 320, True),
        ("6. Ice Blade Shimmer Mask Only", ice, 1036, 460, 480, 320, False),
    ]

    for title, im, x0, y0, pw, ph, use_check in panels:
        draw.text((x0, y0 - 22), title, fill=(103, 232, 249, 255))
        if use_check:
            sheet.alpha_composite(checker(pw, ph), (x0, y0))
        else:
            draw.rectangle((x0, y0, x0 + pw, y0 + ph), fill=(8, 12, 20, 255))
        scale = min(pw / im.width, ph / im.height)
        nw, nh = int(round(im.width * scale)), int(round(im.height * scale))
        ox = x0 + (pw - nw) // 2
        oy = y0 + (ph - nh) // 2
        res = im.resize((nw, nh), Image.Resampling.LANCZOS)
        sheet.alpha_composite(res, (ox, oy))
        draw.rectangle((x0, y0, x0 + pw, y0 + ph), outline=(56, 189, 248, 180), width=2)

        if "Crosshairs" in title or "Deployed" in title:
            pts = [
                ("ANC", (512, 398), (34, 211, 238, 255)),
                ("STOW", stowed_muzzle, (250, 204, 21, 255)),
                ("CEN", (512, center_muzzle_y), (255, 255, 255, 255)),
                ("L", muzzle_l, (165, 243, 252, 255)),
                ("R", muzzle_r, (165, 243, 252, 255)),
            ] + [(f"P{i+1}", p, (244, 114, 182, 255)) for i, p in enumerate(pods)] + [(f"A{i+1}", p, (125, 211, 252, 255)) for i, p in enumerate(aux)]
            for _, (px, py), col in pts:
                sx = ox + px * scale
                sy = oy + py * scale
                draw.line((sx - 6, sy, sx + 6, sy), fill=col, width=2)
                draw.line((sx, sy - 6, sx, sy + 6), fill=col, width=2)

    out_audit = BRAIN / "v438_helix_t10_layers_audit.png"
    sheet.save(out_audit)
    print(f"Saved audit sheet: {out_audit}")


if __name__ == "__main__":
    show = extract_showcase()
    body, rails, ice, y_off, m_l, m_r, stowed = extract_idle_and_layers()
    guns, comp, cmz_y = extract_deployed_prism_cannon()
    # 6 mirrored wing-crest pod emitters directly along visible wave/ice-blade mounts + 2 outer wingtip aux points
    pods = [(348, 355), (275, 326), (206, 306), (818, 306), (749, 326), (676, 355)]
    aux = [(134, 324), (890, 324)]
    print(f"FINAL HELIX T10 SPEC COORDS: anchor=(512, 398), gunPivotY=318, stowed={stowed}, center=(512, {cmz_y}), muzzleL={m_l}, muzzleR={m_r}, pods={pods}, aux={aux}")
    build_audit_sheet(show, body, rails, ice, guns, comp, cmz_y, stowed, m_l, m_r, pods, aux)
