import os
import numpy as np
from PIL import Image, ImageFilter, ImageDraw, ImageEnhance

ROOT = r"C:\Users\Orlando\.gemini\antigravity\scratch\chrome-taskbar-command-center"
ASSETS = os.path.join(ROOT, "assets")


def fix_meteor_t10_body_hornless():
    im = Image.open(os.path.join(ASSETS, "core-meteor-t10-body.png")).convert("RGBA")
    arr = np.array(im, dtype=np.uint8)
    h, w = arr.shape[:2]

    # Erase the left & right curved horns cleanly outside the sleek head/neck silhouette
    # Left horn region: x in [410, 489], y in [42, 122]
    # Right horn region: x in [535, 615], y in [42, 122]
    # Also taper along the neck contour so the head/neck edge stays smooth and natural
    yy, xx = np.mgrid[0:h, 0:w]

    # Define sleek neck/head half-width envelope for y in [40, 125]
    # At y=40 head width half is ~26px (x=486..538); at y=75 neck half is ~24px; at y=125 neck half is ~30px
    for y in range(42, 125):
        if y < 65:
            half_w = 24.0 + (65 - y) * 0.15
        elif y < 95:
            half_w = 23.0 + (y - 65) * 0.10
        else:
            half_w = 26.0 + (y - 95) * 0.20
        cx = 512.0
        # Erase pixels outside [cx - half_w, cx + half_w] in the horn zone
        mask_l = (xx[y] >= 405) & (xx[y] < cx - half_w)
        mask_r = (xx[y] > cx + half_w) & (xx[y] <= 620)
        arr[y, mask_l, 3] = 0
        arr[y, mask_r, 3] = 0

        # For the horn-root overlap right on the cheek edge (golden pixels within 6px of edge),
        # darken/convert golden horn-root pixels to matte obsidian-black armor so no yellow stub remains
        edge_band = ((xx[y] >= cx - half_w) & (xx[y] <= cx - half_w + 14)) | (
            (xx[y] >= cx + half_w - 14) & (xx[y] <= cx + half_w)
        )
        if y <= 76:
            r = arr[y, :, 0].astype(np.float32)
            g = arr[y, :, 1].astype(np.float32)
            b = arr[y, :, 2].astype(np.float32)
            is_gold_root = edge_band & ((r - b) > 35) & (r > 95)
            arr[y, is_gold_root, 0] = np.clip(r[is_gold_root] * 0.20 + 10, 0, 255).astype(np.uint8)
            arr[y, is_gold_root, 1] = np.clip(g[is_gold_root] * 0.22 + 11, 0, 255).astype(np.uint8)
            arr[y, is_gold_root, 2] = np.clip(b[is_gold_root] * 0.35 + 18, 0, 255).astype(np.uint8)

    out = Image.fromarray(arr, mode="RGBA")
    out.save(os.path.join(ASSETS, "core-meteor-t10-body.png"))
    out.save(os.path.join(ASSETS, "core-meteor-t10-body-nostow.png"))
    out.save(os.path.join(ASSETS, "core-meteor-t10.png"))

    # Rebuild magma glow mask to match hornless body
    m_arr = np.array(out, dtype=np.float32)
    r, g, b, a = m_arr[:, :, 0], m_arr[:, :, 1], m_arr[:, :, 2], m_arr[:, :, 3]
    is_fire = np.clip((r - b - 55.0) / 80.0, 0.0, 1.0) * np.clip((r - 110.0) / 90.0, 0.0, 1.0)
    is_sapph = np.clip((b - r - 45.0) / 80.0, 0.0, 1.0) * np.clip((b - 120.0) / 80.0, 0.0, 1.0)
    mask = np.clip(np.maximum(is_fire, is_sapph), 0.0, 1.0)
    mag_a = (a * mask).astype(np.uint8)
    Image.fromarray(np.stack([r.astype(np.uint8), g.astype(np.uint8), b.astype(np.uint8), mag_a], axis=-1), mode="RGBA").save(
        os.path.join(ASSETS, "core-meteor-t10-magma.png")
    )


def fix_meteor_t10_showcase_hornless():
    im = Image.open(os.path.join(ASSETS, "core-meteor-t10-showcase.png")).convert("RGBA")
    arr = np.array(im, dtype=np.uint8)
    h, w = arr.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]

    # 1. Remove tall upward golden crown horns above the brow (y < 142, x in [445, 550])
    # Keep a low sleek obsidian/gold brow ridge at y in [142..156], erase tall spikes above y=140
    top_spikes = (xx >= 445) & (xx <= 550) & (yy < 142)
    arr[top_spikes, 3] = 0

    # 2. Remove the large curved horn sweeping up/right behind the head (x in [528, 588], y in [100, 162])
    right_horn = (xx >= 526) & (xx <= 592) & (yy >= 100) & (yy <= 162)
    arr[right_horn, 3] = 0

    # 3. Also remove the small side cheek horn spikes at (x=532..565, y=162..195) if protruding past skull
    cheek_spikes = (xx >= 534) & (xx <= 570) & (yy >= 162) & (yy <= 198)
    r = arr[:, :, 0].astype(np.float32)
    g = arr[:, :, 1].astype(np.float32)
    b = arr[:, :, 2].astype(np.float32)
    gold_cheek = cheek_spikes & ((r - b) > 35) & (r > 100)
    arr[gold_cheek, 3] = 0

    # 4. Sculpt a sleek, low obsidian-black brow armor cap over y=[134..148], x=[466..528]
    # so the top of the head looks cleanly finished and armored, not flat-cut
    out = Image.fromarray(arr, mode="RGBA")
    d = ImageDraw.Draw(out)
    d.polygon([
        (466, 146), (484, 134), (506, 135), (528, 146), (518, 152), (476, 152)
    ], fill=(22, 24, 34, 255), outline=(140, 108, 48, 255))
    out.save(os.path.join(ASSETS, "core-meteor-t10-showcase.png"))


def build_meteor_t8_from_t7_evolution():
    """Build Meteor T8 In-Game directly from Tier VII's crimson-gold-cobalt hornless dragon,
    widening the wingspan and enriching magma/cobalt armor so it clearly evolves from T7!"""
    t7 = Image.open(os.path.join(ASSETS, "core-meteor-t7-body.png")).convert("RGBA")
    w, h = t7.size  # 1024 x 682
    cx = 512

    # Split into center torso/head (x: 444..580) and left/right wings (x < 444, x > 580)
    # Stretch each wing outward by 1.15x while keeping the body/head crisp and unstretched
    torso = t7.crop((444, 0, 580, h))
    wing_l = t7.crop((0, 0, 444, h))
    wing_r = t7.crop((580, 0, w, h))

    # Stretch wings slightly wider & taller for grander Tier VIII silhouette
    wl_new = wing_l.resize((504, int(round(h * 1.04))), Image.Resampling.LANCZOS)
    wr_new = wing_r.resize((504, int(round(h * 1.04))), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    # Paste left wing so its inner edge meets x=456 (slightly tucked behind torso shoulder)
    canvas.paste(wl_new, (456 - 504, -12), wl_new)
    # Paste right wing so its inner edge meets x=568
    canvas.paste(wr_new, (568, -12), wr_new)
    # Paste crisp unstretched torso/head/tail on top
    canvas.paste(torso, (444, 0), torso)

    # Enhance fiery magma & metallic contrast for Tier VIII Solar Forge Emperor
    arr = np.array(canvas, dtype=np.float32)
    r, g, b, a = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2], arr[:, :, 3]
    # Boost warm fiery crimson-orange & molten gold highlights, keep cobalt-blue spine crisp
    is_warm = np.clip((r - b - 30.0) / 80.0, 0.0, 1.0)
    r = np.clip(r + is_warm * 18.0, 0, 255)
    g = np.clip(g + is_warm * 10.0, 0, 255)
    # Sharpen slightly
    out = Image.fromarray(np.stack([r, g, b, a], axis=-1).astype(np.uint8), mode="RGBA")
    out = out.filter(ImageFilter.UnsharpMask(radius=1.2, percent=110, threshold=3))
    out.save(os.path.join(ASSETS, "core-meteor-t8-body.png"))
    out.save(os.path.join(ASSETS, "core-meteor-t8.png"))


def main():
    print("1/3 Removing horns from Meteor T10 Body & Magma...")
    fix_meteor_t10_body_hornless()
    print("2/3 Removing horns from Meteor T10 Showcase...")
    fix_meteor_t10_showcase_hornless()
    print("3/3 Rebuilding Meteor T8 In-Game from Tier VII crimson-gold-cobalt evolution...")
    build_meteor_t8_from_t7_evolution()
    print("DONE_V446_METEOR_FIXES")


if __name__ == "__main__":
    main()
