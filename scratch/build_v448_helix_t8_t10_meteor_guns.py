import os
import sys
import numpy as np
from PIL import Image, ImageFilter, ImageDraw, ImageEnhance

ROOT = r"C:\Users\Orlando\.gemini\antigravity\scratch\chrome-taskbar-command-center"
ASSETS = os.path.join(ROOT, "assets")
BRAIN = r"C:\Users\Orlando\.gemini\antigravity\brain\15adc93a-4633-48b3-91ab-72d7cbd3f039"
UPLOADS = os.path.join(BRAIN, ".user_uploaded")

sys.path.insert(0, os.path.join(ROOT, "scratch"))
from build_v445_all_tier_upgrades import flood_remove_bg


def center_fit_rgba(img_path, target_size, fill_w=0.98, fill_h=0.96):
    """Fit an already-transparent PNG (or white-bg PNG) cleanly centered into target_size."""
    im = Image.open(img_path).convert("RGBA")
    arr = np.array(im)
    # Check if corners are opaque white (needs flood removal) or already transparent
    corners_opaque = (arr[0, 0, 3] > 200) and (arr[0, -1, 3] > 200)
    if corners_opaque:
        return flood_remove_bg(img_path, bg_type="white", tol=24, target_size=target_size, fill_w=fill_w, fill_h=fill_h)
    bbox = im.getbbox()
    if bbox:
        im = im.crop(bbox)
    tw, th = target_size
    cw, ch = im.size
    scale = min((tw * fill_w) / cw, (th * fill_h) / ch)
    nw, nh = max(1, int(round(cw * scale))), max(1, int(round(ch * scale)))
    resized = im.resize((nw, nh), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (tw, th), (0, 0, 0, 0))
    canvas.paste(resized, ((tw - nw) // 2, (th - nh) // 2), resized)
    return canvas


def build_sculpted_meteor_t10_guns():
    """Replace straight-line block barrels with sculpted obsidian-gold dragon-forge maw cannons."""
    canvas = Image.new("RGBA", (1024, 682), (0, 0, 0, 0))
    d = ImageDraw.Draw(canvas)
    obs = (18, 20, 30, 255)
    gold = (246, 196, 78, 255)
    sapphire = (70, 145, 255, 255)
    plasma = (255, 196, 72, 255)

    def draw_dragon_maw_cannon(cx, top_y, bot_y, half_w, is_center=False):
        # Tapered organic armored dragon-maw barrel (wider flared collar, serrated gold ribs)
        pts = [
            (cx - half_w * 0.72, top_y + 10),
            (cx - half_w * 0.45, top_y - 4),
            (cx + half_w * 0.45, top_y - 4),
            (cx + half_w * 0.72, top_y + 10),
            (cx + half_w * 1.05, (top_y + bot_y) * 0.5),
            (cx + half_w * 0.90, bot_y),
            (cx - half_w * 0.90, bot_y),
            (cx - half_w * 1.05, (top_y + bot_y) * 0.5),
        ]
        d.polygon(pts, fill=obs, outline=gold, width=3)
        # Inner fiery magma throat
        cw = half_w * 0.44
        d.polygon([
            (cx - cw * 0.65, top_y + 6),
            (cx + cw * 0.65, top_y + 6),
            (cx + cw, bot_y - 12),
            (cx - cw, bot_y - 12),
        ], fill=plasma)
        # Curved molten-gold chevron ribs (organic, no flat rectangles)
        for ry in range(top_y + 26, bot_y - 18, 24):
            d.line([(cx - half_w, ry + 6), (cx, ry - 4), (cx + half_w, ry + 6)], fill=gold, width=4)
        if not is_center:
            d.polygon([(cx - 10, bot_y - 38), (cx, bot_y - 54), (cx + 10, bot_y - 38), (cx, bot_y - 22)], fill=sapphire, outline=gold)

    draw_dragon_maw_cannon(365, 138, 320, 26, is_center=False)
    draw_dragon_maw_cannon(659, 138, 320, 26, is_center=False)
    draw_dragon_maw_cannon(512, 24, 235, 22, is_center=True)
    canvas.save(os.path.join(ASSETS, "core-meteor-t10-guns.png"))


def main():
    print("1/4 Installing user-approved Helix T8 Showcase...")
    h8_show = center_fit_rgba(os.path.join(UPLOADS, "media_1796020339672_e7f99f27.png"), (1024, 512), fill_w=0.98, fill_h=0.96)
    h8_show.save(os.path.join(ASSETS, "core-helix-t8-showcase.png"))

    print("2/4 Installing user-approved Helix T8 In-Game...")
    h8_body = center_fit_rgba(os.path.join(UPLOADS, "media_1796020339680_3f250dc0.png"), (1024, 682), fill_w=0.98, fill_h=0.95)
    h8_body.save(os.path.join(ASSETS, "core-helix-t8-body.png"))
    h8_body.save(os.path.join(ASSETS, "core-helix-t8.png"))

    print("3/4 Restoring & sharpening Helix T10 Showcase and In-Game (crisp full-span divine wings)...")
    h10_show = flood_remove_bg(
        os.path.join(UPLOADS, "media_1795911550002_ca5e20ea.jpg"),
        bg_type="black", tol=18, target_size=(1024, 512), fill_w=0.99, fill_h=0.97
    )
    h10_show = ImageEnhance.Contrast(h10_show).enhance(1.06)
    h10_show = h10_show.filter(ImageFilter.UnsharpMask(radius=1.2, percent=115, threshold=2))
    h10_show.save(os.path.join(ASSETS, "core-helix-t10-showcase.png"))

    h10_body = center_fit_rgba(os.path.join(UPLOADS, "media_1795911550030_0c65e9e4.png"), (1024, 682), fill_w=0.99, fill_h=0.96)
    h10_body = ImageEnhance.Contrast(h10_body).enhance(1.05)
    h10_body = h10_body.filter(ImageFilter.UnsharpMask(radius=1.2, percent=115, threshold=2))
    h10_body.save(os.path.join(ASSETS, "core-helix-t10-body.png"))
    h10_body.save(os.path.join(ASSETS, "core-helix-t10.png"))

    print("4/4 Sculpting organic Meteor T10 dragon-forge maw cannons...")
    build_sculpted_meteor_t10_guns()
    print("DONE_V448_ASSETS")


if __name__ == "__main__":
    main()
