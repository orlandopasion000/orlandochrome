import os
import numpy as np
from PIL import Image, ImageFilter

ROOT = r"C:\Users\Orlando\.gemini\antigravity\scratch\chrome-taskbar-command-center"
ASSETS = os.path.join(ROOT, "assets")


def darken_to_obsidian_gold(im):
    arr = np.array(im.convert("RGBA"), dtype=np.float32)
    r, g, b, a = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2], arr[:, :, 3]
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    is_hot = np.clip((lum - 145.0) / 70.0, 0.0, 1.0)
    is_gold = np.clip((r - b - 70.0) / 85.0, 0.0, 1.0) * np.clip((lum - 95.0) / 80.0, 0.0, 1.0)
    warm = np.maximum(is_hot, is_gold * 0.85)
    obs_r = r * 0.24 + 6.0
    obs_g = g * 0.25 + 7.0
    obs_b = b * 0.34 + 12.0
    hot_r = np.clip(r * 1.16 + 20.0, 0, 255)
    hot_g = np.clip(g * 1.08 + 8.0, 0, 255)
    hot_b = np.clip(b * 0.78, 0, 255)
    nr = np.clip(obs_r * (1.0 - warm) + hot_r * warm, 0, 255)
    ng = np.clip(obs_g * (1.0 - warm) + hot_g * warm, 0, 255)
    nb = np.clip(obs_b * (1.0 - warm) + hot_b * warm, 0, 255)
    return Image.fromarray(np.stack([nr, ng, nb, a], axis=-1).astype(np.uint8), mode="RGBA")


def main():
    # Build 100% painterly Obsidian-Gold Meteor T10 cannons from T9 center forge + T7 shoulder cannons
    t9 = Image.open(os.path.join(ASSETS, "core-meteor-t9-guns.png")).convert("RGBA")
    t7 = Image.open(os.path.join(ASSETS, "core-meteor-t7-guns.png")).convert("RGBA")

    t9_obs = darken_to_obsidian_gold(t9)
    t7_obs = darken_to_obsidian_gold(t7)

    # Extract left & right painterly shoulder cannons from t7_obs (crop around x=320..460 and x=564..704, y=0..210)
    c_l = t7_obs.crop((320, 0, 460, 210))
    c_r = t7_obs.crop((564, 0, 704, 210))
    # Resize slightly larger for Tier X shoulder siege cannons
    c_l = c_l.resize((126, 189), Image.Resampling.LANCZOS)
    c_r = c_r.resize((126, 189), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", (1024, 682), (0, 0, 0, 0))
    # Place shoulder cannons at x=365 and x=659 (matching TIER10_SPECS.meteor.muzzleL/R)
    canvas.paste(c_l, (365 - 63, 130), c_l)
    canvas.paste(c_r, (659 - 63, 130), c_r)
    # Place painterly central dorsal forge cannon on top
    canvas.paste(t9_obs, (0, 14), t9_obs)

    canvas = canvas.filter(ImageFilter.UnsharpMask(radius=1.0, percent=108, threshold=2))
    canvas.save(os.path.join(ASSETS, "core-meteor-t10-guns.png"))
    print("BUILT_PAINTERLY_METEOR_T10_GUNS")


if __name__ == "__main__":
    main()
