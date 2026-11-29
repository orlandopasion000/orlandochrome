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
    "idle": UP / "media_1795907423994_c986feaf.jpg",
    "d_ref": UP / "media_1795907423992_63ef51e6.jpg",
    "f_ref": UP / "media_1795907424000_188cb4b3.jpg",
    "show": UP / "media_1795907424008_906adefb.jpg",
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


def knock_enclosed_black_pockets(img: Image.Image, thresh: float = 20.0, min_area: int = 12) -> Image.Image:
    arr = np.array(img.convert("RGBA")).astype(np.float32)
    max_c = arr[..., :3].max(axis=2)
    blk = (max_c <= thresh) & (arr[..., 3] > 20)
    lbl, n = label(blk)
    if n > 0:
        counts = np.bincount(lbl.ravel())
        counts[0] = 0
        big_blk = counts >= min_area
        mask = big_blk[lbl]
        soft = binary_dilation(mask, iterations=1) & (max_c < thresh + 14.0)
        ramp = np.clip((max_c - thresh * 0.7) / 18.0, 0.0, 1.0)
        arr[..., 3] = np.where(mask, 0.0, np.where(soft, arr[..., 3] * ramp, arr[..., 3]))
    return defringe_from_black(Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA"), black_thresh=14.0, edge_span=22.0, min_comp=40)


def center_x_symmetric(img: Image.Image, target_cx: int = 512) -> Image.Image:
    arr = np.array(img)
    cr = arr[160:220, 440:585, 3] > 80
    cys, cxs = np.where(cr)
    cur_cx = float((440 + cxs.mean())) if len(cxs) else 512.0
    dx = int(round(target_cx - cur_cx))
    out = Image.new("RGBA", img.size, (0, 0, 0, 0))
    out.alpha_composite(img, (dx, 0))
    print(f"Centered crown/torso dx={dx} (cur_cx={cur_cx:.1f} -> {target_cx})")
    return out


def extract_showcase():
    raw = Image.open(FILES["show"]).convert("RGBA")
    clean = defringe_from_black(raw, black_thresh=20.0, edge_span=34.0, min_comp=120)
    clean = knock_enclosed_black_pockets(clean, thresh=18.0, min_area=18)
    arr = np.array(clean)
    ys, xs = np.where(arr[..., 3] > 24)
    pad = 8
    crop = clean.crop((
        max(0, int(xs.min()) - pad),
        max(0, int(ys.min()) - pad),
        min(clean.width, int(xs.max()) + pad + 1),
        min(clean.height, int(ys.max()) + pad + 1),
    ))
    out_p = ASSETS / "core-dynamo-t10-showcase.png"
    crop.save(out_p)
    print(f"Saved showcase: {out_p} size={crop.size}")
    return crop


def extract_idle_layers():
    raw_idle = Image.open(FILES["idle"]).convert("RGBA")
    clean = defringe_from_black(raw_idle, black_thresh=20.0, edge_span=32.0, min_comp=90)
    clean = knock_enclosed_black_pockets(clean, thresh=18.0, min_area=16)
    body = center_x_symmetric(clean, 512)
    out_body = ASSETS / "core-dynamo-t10-body.png"
    body.save(out_body)
    print(f"Saved rear idle body: {out_body}")

    arr_b = np.array(body).astype(np.float32)
    h, w, _ = arr_b.shape
    yy, xx = np.mgrid[0:h, 0:w]

    # Separate ONLY the horizontal stowed cannon tubes strictly outside the crown (x in 418..480 and 544..606, y in 211..244)
    # Using exact RGB classification so pink hair/crown/braids are 100% untouched!
    bridge_mask = np.zeros((h, w), dtype=bool)
    bridge_mask[(yy >= 211) & (yy <= 245) & (xx >= 418) & (xx <= 480)] = True
    bridge_mask[(yy >= 211) & (yy <= 245) & (xx >= 544) & (xx <= 606)] = True
    # Protect true pink braids (R > 150, B > 110, R - G > 20)
    pink_braids = (arr_b[..., 0] > 150) & (arr_b[..., 2] > 105) & ((arr_b[..., 0] - arr_b[..., 1]) > 20)
    # Protect central crown jewel & gold crown spikes strictly inside x in [474..550] & y <= 232
    crown_center = (xx >= 476) & (xx <= 548) & (yy <= 228)
    # Protect left & right circular shoulder turbine rings (centered at ~396, 232 and 628, 232)
    ring_l = (xx < 424) & ((xx - 396) ** 2 + (yy - 232) ** 2 < 23 ** 2)
    ring_r = (xx > 600) & ((xx - 628) ** 2 + (yy - 232) ** 2 < 23 ** 2)
    bridge_mask &= ~(pink_braids | crown_center | ring_l | ring_r)

    dist_in = distance_transform_edt(bridge_mask)
    keep_weight = np.where(bridge_mask, np.clip(1.0 - dist_in / 2.2, 0.0, 1.0), 1.0)

    # Isolate right-hand scepter-carbine cleanly using exact grid coordinates:
    # Hand grip/wrist around (588, 358) -> tip at (660, 449)
    p0 = np.array([588.0, 358.0])
    p1 = np.array([660.0, 449.0])
    v = p1 - p0
    L = np.linalg.norm(v)
    uv = v / L
    nv = np.array([-uv[1], uv[0]])
    dx = xx - p0[0]
    dy = yy - p0[1]
    along = dx * uv[0] + dy * uv[1]
    perp = dx * nv[0] + dy * nv[1]
    max_half = np.where(along > 76, np.clip(15.5 - (along - 76) * 0.28, 5.5, 15.5), 15.5)
    in_scep = (along >= -24.0) & (along <= 98.0) & (np.abs(perp) <= max_half) & (arr_b[..., 3] > 28)
    in_scep &= (~pink_braids) & ((perp <= 11.5) | (along <= 24.0))
    slbl, sn = label(in_scep)
    if sn > 0:
        cnts = np.bincount(slbl.ravel()); cnts[0] = 0
        in_scep = (slbl == int(np.argmax(cnts)))

    # Save body-nostow with BOTH horizontal stowed bar AND outer diagonal scepter barrel cleanly removed
    # (the full scepter layer is always drawn at pivot (588, 358) so idle = 100% original and A-fire wrist kick leaves zero ghost tip!)
    scep_outer = binary_dilation(in_scep & (along > 30.0), iterations=2) & (~pink_braids) & (along > 28.0) & (perp <= 13.0)
    dist_scep_in = distance_transform_edt(scep_outer)
    scep_keep = np.where(scep_outer, np.clip(1.0 - dist_scep_in / 1.8, 0.0, 1.0), 1.0)

    nostow_arr = arr_b.copy()
    nostow_arr[..., 3] *= (keep_weight * scep_keep)
    nostow_img = Image.fromarray(np.clip(nostow_arr, 0, 255).astype(np.uint8), "RGBA")
    nostow_img.save(ASSETS / "core-dynamo-t10-body-nostow.png")

    stowed_arr = arr_b.copy()
    stowed_arr[..., 3] *= (1.0 - keep_weight)
    stowed_img = Image.fromarray(np.clip(stowed_arr, 0, 255).astype(np.uint8), "RGBA")
    stowed_img.save(ASSETS / "core-dynamo-t10-stowed-cannon.png")

    scep_arr = np.zeros_like(arr_b)
    scep_arr[in_scep] = arr_b[in_scep]
    scep_img = Image.fromarray(np.clip(scep_arr, 0, 255).astype(np.uint8), "RGBA")
    scep_img.save(ASSETS / "core-dynamo-t10-scepter.png")
    scepter_tip = (660, 449)
    print(f"Extracted scepter: px={int(in_scep.sum())}, outer_erased={int(scep_outer.sum())}, tip={scepter_tip}")

    # Measure 6 turbine centers from clean centered body
    cyan_score = (arr_b[..., 2] + arr_b[..., 1] * 0.8 - arr_b[..., 0] * 1.4)
    t_mask = (arr_b[..., 3] > 100) & (cyan_score > 160) & (xx > 260) & (xx < 764) & (yy > 180) & (yy < 330)
    tlbl, tn = label(t_mask)
    turbines = []
    for i in range(1, tn + 1):
        tys, txs = np.where(tlbl == i)
        if len(txs) >= 250:
            turbines.append((round(float(xs := txs.mean()), 1), round(float(tys.mean()), 1)))
    turbines.sort(key=lambda pt: (pt[0], pt[1]))
    print("Measured centered 6 turbine housings:", turbines)
    return body, nostow_img, stowed_img, scep_img, scepter_tip, turbines


def extract_unfolded_cannon():
    """Extract clean vertical centerline cannon + arched gold shoulder braces from d_ref using tight envelope polygon."""
    d_raw = np.array(Image.open(FILES["d_ref"]).convert("RGB")).astype(np.float32)
    h, w, _ = d_raw.shape
    yy, xx = np.mgrid[0:h, 0:w]

    # From v436_grid_probe.png:
    # - Aperture gold lip is at y=148! Above y=148 is strictly white laser/sparks.
    # - Vertical cannon shaft sits tightly inside:
    #     x in [474..550], y in [148..252] (flanges widen slightly to [466..558] at y in [230..268])
    #     lower cradle sits inside [474..550], y in [268..318] (above her crown at y~318 in d_ref!)
    # - Left arched gold shoulder brace sits inside quad band:
    #     from inner base (474, 290..312) arching up-left to (442, 268..296) then down-left to (390, 316..340)
    #   Define smooth upper & lower arch curve y_top(x), y_bot(x) for x in [386..478]
    dist_c = np.abs(xx - 512.0)
    shaft_box = (
        ((yy >= 152) & (yy <= 228) & (dist_c <= 39.0))
        | ((yy > 228) & (yy <= 272) & (dist_c <= 46.5))
        | ((yy > 272) & (yy <= 314) & (dist_c <= 39.0))
    )
    # Arched brace band on each side (x distance 36..136 from centerline 512) following grid curve:
    # inner edge (dist=38) -> y=296; peak (dist=70) -> y=282; shoulder foot (dist=132) -> y=330
    t_arch = np.clip((dist_c - 34.0) / 98.0, 0.0, 1.0)
    arch_cy = 294.0 - 22.0 * np.sin(t_arch * np.pi) + 42.0 * (t_arch ** 1.45)
    arch_band = (dist_c >= 30.0) & (dist_c <= 138.0) & (np.abs(yy - arch_cy) <= 28.0)

    roi_mask = shaft_box | arch_band
    max_c = d_raw.max(axis=2)
    fg_mask = roi_mask & (max_c > 22.0)

    # Patch white-cyan beam glare strictly along top lip (y in 152..166, x in 494..530) with clean gold lip + deep sapphire core
    clean_rgb = d_raw.copy()
    for py in range(152, 167):
        for px in range(494, 530):
            if clean_rgb[py, px].min() > 175:
                if py <= 155:
                    clean_rgb[py, px] = [218.0, 178.0, 74.0]
                elif py <= 158:
                    clean_rgb[py, px] = [96.0, 155.0, 245.0]
                else:
                    src_y = 168 + (py - 159) // 2
                    clean_rgb[py, px] = d_raw[src_y, px] * np.array([0.55, 0.80, 1.0])

    # Clear background/beam above y=152 completely
    fg_mask &= (yy >= 152)

    c_arr = np.zeros((h, w, 4), dtype=np.float32)
    c_arr[..., :3] = clean_rgb
    c_arr[..., 3] = np.where(fg_mask, 255.0, 0.0)
    c_img = Image.fromarray(np.clip(c_arr, 0, 255).astype(np.uint8), "RGBA")
    c_img = defringe_from_black(c_img, black_thresh=18.0, edge_span=24.0, min_comp=40)

    # Mirror-symmetrize cleanly across x=512 (take crisp right or left half centered)
    ca = np.array(c_img)
    cys, cxs = np.where(ca[:, 474:550, 3] > 100)
    c_center = float(474 + cxs.mean()) if len(cxs) else 512.0
    dx_c = int(round(512 - c_center))
    centered = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    centered.alpha_composite(c_img, (dx_c, 0))

    left_c = centered.crop((0, 0, 512, h))
    right_c = left_c.transpose(Image.FLIP_LEFT_RIGHT)
    sym_c = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    sym_c.alpha_composite(left_c, (0, 0))
    sym_c.alpha_composite(right_c, (512, 0))

    # Align vertically to idle body's shoulder rings (dy_align = -88: aperture at y=64, arch bottom feet at y=240 behind shoulder mounts!)
    dy_align = -88
    s_arr = np.array(sym_c).astype(np.float32)
    guns_canvas = np.zeros_like(s_arr)
    for y in range(h):
        sy = y - dy_align
        if 0 <= sy < h:
            guns_canvas[y] = s_arr[sy]

    # Soften bottom brace insertion only below y=236 where it tucks behind idle's shoulder armor rings
    gy, gx = np.mgrid[0:h, 0:w]
    bot_fade = np.where((gy > 236) & (np.abs(gx - 512) > 48), np.clip(1.0 - (gy - 236) / 16.0, 0.0, 1.0), 1.0)
    guns_canvas[..., 3] *= bot_fade
    mid_fade = np.where((gy > 218) & (np.abs(gx - 512) <= 32), np.clip(1.0 - (gy - 218) / 14.0, 0.0, 1.0), 1.0)
    guns_canvas[..., 3] *= mid_fade

    guns_img = Image.fromarray(np.clip(guns_canvas, 0, 255).astype(np.uint8), "RGBA")
    guns_img.save(ASSETS / "core-dynamo-t10-guns.png")

    gys, gxs = np.where(np.array(guns_img)[..., 3] > 60)
    cannon_top_y = int(gys.min())
    print(f"Saved unfolded centerline cannon+braces: x=[{gxs.min()}..{gxs.max()}], y=[{cannon_top_y}..{gys.max()}]")
    return guns_img, cannon_top_y


def extract_prism():
    """Extract 1 clean upright sapphire-gold Tempest Array prism from f_ref without beam or swirls."""
    f_raw = np.array(Image.open(FILES["f_ref"]).convert("RGB")).astype(np.float32)
    # Use outer-left prism inside tight grid box x=[34..148], y=[168..232]:
    # Tip = (38, 224), rear socket = (134, 190) -> dx=-96, dy=+34
    patch = f_raw[164:236, 30:152].copy()
    ph, pw, _ = patch.shape
    py_g, px_g = np.mgrid[0:ph, 0:pw]
    tip_x, tip_y = 38 - 30, 224 - 164       # (8, 60)
    base_x, base_y = 132 - 30, 190 - 164    # (102, 26)
    ax = np.array([tip_x - base_x, tip_y - base_y], dtype=float)
    L = np.linalg.norm(ax)
    uax = ax / L
    nax = np.array([-uax[1], uax[0]])
    dx = px_g - base_x
    dy = py_g - base_y
    along = dx * uax[0] + dy * uax[1]
    perp = dx * nax[0] + dy * nax[1]

    # Diamond wedge profile from tail bracket (along -8..18) to sharp tip (along 102)
    half_w = np.where(along < 0, 14.0, np.where(along < 26, 16.0 + along * 0.45, np.clip(27.5 * (1.0 - (along - 26) / 76.0), 1.5, 28.0)))
    in_wedge = (along >= -10.0) & (along <= 104.0) & (np.abs(perp) <= half_w)

    # Remove white beam streak exiting behind rear socket (along < 4 and centered)
    r, g, b = patch[..., 0], patch[..., 1], patch[..., 2]
    max_c = patch.max(axis=2)
    solid = in_wedge & (max_c > 50.0) & ~((along < 2) & (r > 180) & (g > 210) & (b > 235))

    p_rgba = np.zeros((ph, pw, 4), dtype=np.uint8)
    p_rgba[..., :3] = patch.astype(np.uint8)
    p_rgba[..., 3] = np.where(solid, 255, 0).astype(np.uint8)
    p_clean = defringe_from_black(Image.fromarray(p_rgba, "RGBA"), black_thresh=26.0, edge_span=28.0, min_comp=120)

    # Rotate so vector from base -> tip points straight UP (0, -1):
    # Current angle of uax = atan2(34, -96) = +160.5 deg; target straight up = -90 deg
    # In PIL rotate(ccw_deg), canvas coords (y down): rotating a vector by -ccw_deg rotates counterclockwise in screen space if +ccw!
    # Wait: math_y_up rotation of vector (ux, uy): angle_y_down = +160.5 -> to become -90 (straight up), subtract 250.5 deg or add 109.5 deg?
    # Let's check: tip (8, 60) is LEFT & DOWN from base (102, 26). Rotating 110 deg CLOCKWISE (PIL rotate(-110)) puts LEFT->UP & DOWN->RIGHT!
    rot_ccw = -110.0
    rotated = p_clean.rotate(rot_ccw, resample=Image.BICUBIC, expand=True)
    ra = np.array(rotated)
    rys, rxs = np.where(ra[..., 3] > 32)
    cropped = rotated.crop((max(0, int(rxs.min()) - 4), max(0, int(rys.min()) - 4), min(rotated.width, int(rxs.max()) + 5), min(rotated.height, int(rys.max()) + 5)))
    # Verify sharp point at top
    ca = np.array(cropped)[..., 3] > 60
    if ca[:ca.shape[0] // 3].sum() > ca[2 * ca.shape[0] // 3:].sum():
        cropped = cropped.rotate(180, expand=True)

    # Center horizontally and mirror-symmetrize neatly around peak x
    cw = max(cropped.width + 8, 96)
    ch = max(cropped.height + 8, 128)
    ca_mask = np.array(cropped)[..., 3] > 80
    top_ys, top_xs = np.where(ca_mask[:cropped.height // 2])
    peak_x = int(round(top_xs.mean())) if len(top_xs) else cropped.width // 2
    sym_p = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
    px = cw // 2 - peak_x
    py = (ch - cropped.height) // 2
    sym_p.alpha_composite(cropped, (px, py))
    left_p = sym_p.crop((0, 0, cw // 2, ch))
    right_p = left_p.transpose(Image.FLIP_LEFT_RIGHT)
    final_p = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
    final_p.alpha_composite(left_p, (0, 0))
    final_p.alpha_composite(right_p, (cw // 2, 0))
    fa = np.array(final_p)
    fys, fxs = np.where(fa[..., 3] > 28)
    final_p = final_p.crop((max(0, int(fxs.min()) - 3), max(0, int(fys.min()) - 3), min(cw, int(fxs.max()) + 4), min(ch, int(fys.max()) + 4)))
    out_prism = ASSETS / "core-dynamo-t10-prism.png"
    final_p.save(out_prism)
    print(f"Saved upright symmetric prism: {out_prism} size={final_p.size}")
    return final_p


def make_checker(w, h, tile=20):
    yy, xx = np.mgrid[0:h, 0:w]
    chk = (((yy // tile) + (xx // tile)) % 2) == 0
    bg = np.zeros((h, w, 3), dtype=np.uint8)
    bg[chk] = [34, 40, 54]
    bg[~chk] = [22, 26, 36]
    return Image.fromarray(bg, "RGB")


def main():
    show = extract_showcase()
    body, nostow, stowed, scepter, scep_tip, turbines = extract_idle_layers()
    guns, cannon_top_y = extract_unfolded_cannon()
    prism = extract_prism()

    deployed = Image.new("RGBA", (1024, 682), (0, 0, 0, 0))
    deployed.alpha_composite(guns, (0, 0))
    deployed.alpha_composite(nostow, (0, 0))
    deployed.alpha_composite(scepter, (0, 0))
    deployed.save(ASSETS / "core-dynamo-t10.png")

    sheet = Image.new("RGB", (1800, 1140), (10, 12, 18))
    draw = ImageDraw.Draw(sheet)

    def place_tile(im_rgba, x, y, tw, th, label_txt, checker=False):
        bg = make_checker(tw, th) if checker else Image.new("RGB", (tw, th), (0, 0, 0))
        scaled = im_rgba.copy()
        scaled.thumbnail((tw - 16, th - 36), Image.Resampling.LANCZOS)
        ox = (tw - scaled.width) // 2
        oy = 28 + (th - 32 - scaled.height) // 2
        bg.paste(scaled, (ox, oy), scaled)
        sheet.paste(bg, (x, y))
        draw.rectangle([x, y, x + tw - 1, y + th - 1], outline=(56, 189, 248))
        draw.text((x + 8, y + 6), label_txt, fill=(224, 242, 254))

    place_tile(show, 20, 20, 560, 350, "1. SHOWCASE (Checker Transparency Check)", checker=True)
    place_tile(body, 600, 20, 560, 350, "2. REAR IDLE (Right-Hand Scepter + Stowed Cannon)", checker=False)
    place_tile(deployed, 1180, 20, 560, 350, "3. REAR DEPLOYED (Checker: Unfolded Cannon + No-Stow Body)", checker=True)

    place_tile(nostow, 20, 390, 560, 350, "4. BODY NO-STOW (Bridge Cleared)", checker=True)
    place_tile(guns, 600, 390, 560, 350, "5. UNFOLDED CENTERLINE CANNON + ARCHED GOLD BRACES", checker=True)
    place_tile(scepter, 1180, 390, 560, 350, f"6. RIGHT-HAND SCEPTER LAYER (tip={scep_tip})", checker=True)

    chk_sub = make_checker(320, 280)
    dep_crown = Image.new("RGBA", (320, 280), (0, 0, 0, 0))
    dep_crown.alpha_composite(deployed.crop((352, 40, 672, 320)))
    chk_sub.paste(dep_crown, (0, 0), dep_crown)
    sheet.paste(chk_sub, (20, 770))
    draw.text((28, 776), "ZOOM: CROWN + ARCHED BRACES + NO-DOUBLE BAR", fill=(253, 224, 71))

    lh_chk = make_checker(220, 280)
    lh_chk.paste(deployed.crop((340, 310, 560, 590)), (0, 0), deployed.crop((340, 310, 560, 590)))
    sheet.paste(lh_chk, (360, 770))
    draw.text((368, 776), "ZOOM: LEFT HAND INTACT", fill=(253, 224, 71))

    rh_chk = make_checker(220, 280)
    rh_chk.paste(deployed.crop((500, 310, 720, 590)), (0, 0), deployed.crop((500, 310, 720, 590)))
    sheet.paste(rh_chk, (600, 770))
    draw.text((608, 776), "ZOOM: RIGHT HAND SCEPTER", fill=(253, 224, 71))

    place_tile(prism, 840, 770, 280, 280, "7. EXTRACTED PRISM", checker=True)

    spec_box = Image.new("RGB", (600, 280), (14, 18, 28))
    sd = ImageDraw.Draw(spec_box)
    sd.text((16, 16), "MEASURED TIER10_SPECS.dynamo (1024x682):", fill=(103, 232, 249))
    sd.text((16, 48), "anchorX: 512, anchorY: 336", fill=(241, 245, 249))
    sd.text((16, 76), f"centerMuzzle (unfolded aperture): (512, {cannon_top_y + 2})", fill=(241, 245, 249))
    sd.text((16, 104), f"scepterTip (right hand): {scep_tip}", fill=(241, 245, 249))
    sd.text((16, 132), "6 Turbines / Pods:", fill=(241, 245, 249))
    for idx, tb in enumerate(turbines):
        sd.text((28, 158 + idx * 18), f"  Pod {idx+1}: {tb}", fill=(165, 243, 252))
    sheet.paste(spec_box, (1140, 770))

    audit_path = BRAIN / "v436_dynamo_t10_layers_audit.png"
    sheet.save(audit_path)
    print(f"Saved updated layer audit sheet: {audit_path}")


if __name__ == "__main__":
    main()
