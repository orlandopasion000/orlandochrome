import os
import numpy as np
from PIL import Image, ImageFilter, ImageEnhance
from collections import deque

ROOT = r"C:\Users\Orlando\.gemini\antigravity\scratch\chrome-taskbar-command-center"
ASSETS = os.path.join(ROOT, "assets")
BRAIN = r"C:\Users\Orlando\.gemini\antigravity\brain\15adc93a-4633-48b3-91ab-72d7cbd3f039"

def remove_black_bg_floodfill(im_rgb, thresh=22, soft_band=26):
    """Flood-fill exterior black background cleanly without eating dark interior armor!"""
    arr = np.array(im_rgb.convert("RGBA"), dtype=np.uint8)
    h, w, _ = arr.shape
    lum = (0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2])
    bg = np.zeros((h, w), dtype=bool)
    visited = np.zeros((h, w), dtype=bool)
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            if lum[y, x] <= thresh:
                visited[y, x] = True
                q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if not visited[y, x] and lum[y, x] <= thresh:
                visited[y, x] = True
                q.append((y, x))
    while q:
        cy, cx = q.popleft()
        bg[cy, cx] = True
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            ny, nx = cy + dy, cx + dx
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx]:
                if lum[ny, nx] <= thresh:
                    visited[ny, nx] = True
                    q.append((ny, nx))

    # Dilate slightly to get soft transition band around exterior boundary
    bg_img = Image.fromarray((bg * 255).astype(np.uint8), mode="L")
    dilated = np.array(bg_img.filter(ImageFilter.MaxFilter(5))) > 128
    edge_band = dilated & (~bg)

    alpha = np.where(bg, 0.0, 255.0)
    # Soft ramp only on exterior edge pixels that are dark
    ramp = np.clip((lum - thresh) / float(soft_band), 0.0, 1.0) * 255.0
    alpha = np.where(edge_band & (lum < thresh + soft_band), np.minimum(alpha, ramp), alpha)

    # Remove residual black color fringe on semi-transparent edge pixels
    arr[:, :, 3] = np.clip(alpha, 0, 255).astype(np.uint8)
    return Image.fromarray(arr, mode="RGBA")

def fit_rgba_canvas(im, target_w=1024, target_h=682, pad_x=22, pad_y=18):
    bbox = im.getbbox()
    if not bbox:
        return Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))
    cropped = im.crop(bbox)
    cw, ch = cropped.size
    avail_w = target_w - pad_x * 2
    avail_h = target_h - pad_y * 2
    sc = min(avail_w / cw, avail_h / ch)
    nw = max(1, int(round(cw * sc)))
    nh = max(1, int(round(ch * sc)))
    resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)
    out = Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))
    ox = (target_w - nw) // 2
    oy = (target_h - nh) // 2
    out.paste(resized, (ox, oy), resized)
    return out

# 1. Process Helix Tier X In-Game Body
helix_raw_path = os.path.join(BRAIN, "helix_t10_body_raw_1796007998563.jpg")
helix_raw = Image.open(helix_raw_path).convert("RGB")
helix_rgba = remove_black_bg_floodfill(helix_raw, thresh=20, soft_band=24)
helix_fit = fit_rgba_canvas(helix_rgba, 1024, 682, pad_x=18, pad_y=18)
helix_fit.save(os.path.join(ASSETS, "core-helix-t10-body.png"))
helix_fit.save(os.path.join(ASSETS, "core-helix-t10.png"))
print("Saved core-helix-t10-body.png & core-helix-t10.png")

# 2. Process Meteor Tier X Black Dragon Showcase
met_sc_raw_path = os.path.join(BRAIN, "meteor_t10_showcase_black_raw_v3_1796008023073.jpg")
met_sc_raw = Image.open(met_sc_raw_path).convert("RGB")
met_sc_rgba = remove_black_bg_floodfill(met_sc_raw, thresh=16, soft_band=20)
met_sc_fit = fit_rgba_canvas(met_sc_rgba, 1024, 682, pad_x=20, pad_y=16)
met_sc_fit.save(os.path.join(ASSETS, "core-meteor-t10-showcase.png"))
print("Saved core-meteor-t10-showcase.png")

# 3. Transform Meteor Tier X Rear-View Body + Guns into Obsidian-Black & Molten-Gold Sovereign Dragon
def transform_to_obsidian_dragon(im_path, out_paths):
    im = Image.open(im_path).convert("RGBA")
    arr = np.array(im, dtype=np.float32)
    r, g, b, a = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2], arr[:, :, 3]
    lum = 0.299 * r + 0.587 * g + 0.114 * b

    # Detect warm molten gold / orange magma pixels (high R relative to B, warm hue)
    warm_mask = np.clip((r - b - 28.0) / 70.0, 0.0, 1.0) * np.clip((r + g * 0.6 - 110.0) / 140.0, 0.0, 1.0)
    # Detect cool dark/slate/indigo stone scales (not warm)
    stone_mask = (1.0 - warm_mask)

    # Darken stone scales into deep obsidian-black (#0c0c14 .. #222330) while preserving specular rim detail
    obs_scale = 0.40
    nr_stone = r * obs_scale * 0.90
    ng_stone = g * obs_scale * 0.90
    nb_stone = b * obs_scale * 0.96

    # Intensify molten gold & fiery magma seams
    nr_warm = np.clip(r * 1.16 + 14.0, 0, 255)
    ng_warm = np.clip(g * 1.12 + 6.0, 0, 255)
    nb_warm = np.clip(b * 0.85, 0, 255)

    nr = nr_stone * stone_mask + nr_warm * warm_mask
    ng = ng_stone * stone_mask + ng_warm * warm_mask
    nb = nb_stone * stone_mask + nb_warm * warm_mask

    # Crisp contrast boost on obsidian highlights
    out_arr = np.stack([
        np.clip(nr, 0, 255),
        np.clip(ng, 0, 255),
        np.clip(nb, 0, 255),
        a
    ], axis=-1).astype(np.uint8)
    out_im = Image.fromarray(out_arr, mode="RGBA")
    # Slight sharpness punch so obsidian scales read crisply at gameplay scale
    out_im = out_im.filter(ImageFilter.UnsharpMask(radius=1.2, percent=95, threshold=4))
    for op in out_paths:
        out_im.save(op)

transform_to_obsidian_dragon(
    os.path.join(ASSETS, "core-meteor-t10-body.png"),
    [
        os.path.join(ASSETS, "core-meteor-t10-body.png"),
        os.path.join(ASSETS, "core-meteor-t10-body-nostow.png"),
        os.path.join(ASSETS, "core-meteor-t10.png")
    ]
)
transform_to_obsidian_dragon(
    os.path.join(ASSETS, "core-meteor-t10-guns.png"),
    [os.path.join(ASSETS, "core-meteor-t10-guns.png")]
)
print("Saved Obsidian Black Dragon Tier X rear assets")

# Composite visual preview sheet for immediate inspection
preview = Image.new("RGBA", (1024 * 2, 682 * 2), (10, 14, 24, 255))
p_hx = Image.open(os.path.join(ASSETS, "core-helix-t10-body.png")).convert("RGBA")
p_mt_sc = Image.open(os.path.join(ASSETS, "core-meteor-t10-showcase.png")).convert("RGBA")
p_mt_bd = Image.open(os.path.join(ASSETS, "core-meteor-t10-body.png")).convert("RGBA")
p_mt_gn = Image.open(os.path.join(ASSETS, "core-meteor-t10-guns.png")).convert("RGBA")
preview.paste(p_hx, (0, 0), p_hx)
preview.paste(p_mt_sc, (1024, 0), p_mt_sc)
preview.paste(p_mt_bd, (0, 682), p_mt_bd)
preview.paste(p_mt_gn, (1024, 682), p_mt_gn)
preview.convert("RGB").save(os.path.join(BRAIN, "v443_assets_preview.png"))
print("Saved v443_assets_preview.png")
