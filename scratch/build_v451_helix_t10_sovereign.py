import os
import numpy as np
from PIL import Image, ImageFilter, ImageEnhance

ROOT = r"C:\Users\Orlando\.gemini\antigravity\scratch\chrome-taskbar-command-center"
ASSETS = os.path.join(ROOT, "assets")


def main():
    # Evolve Helix Tier X In-Game Model directly from Helix Tier IX's beloved, graceful, weapon-free silhouette!
    t9 = Image.open(os.path.join(ASSETS, "core-helix-t9-body.png")).convert("RGBA")
    w, h = t9.size  # 1024 x 682

    # Separate crisp center unicorn body/head/mane/tail (x: 420..604) from left & right wings
    torso = t9.crop((420, 0, 604, h))
    wl = t9.crop((0, 0, 440, h))
    wr = t9.crop((584, 0, w, h))

    # Build a grander, wider, 3-tiered Glacier Tide Sovereign wing span (ice-sapphire & pearl-gold)
    # Upper sweeping glacier blade tier + wider main seraphic wings + lower trailing ice-feather fan
    wl_main = wl.resize((492, int(round(h * 1.06))), Image.Resampling.LANCZOS)
    wr_main = wr.resize((492, int(round(h * 1.06))), Image.Resampling.LANCZOS)

    wl_hi = wl.resize((468, int(round(h * 0.94))), Image.Resampling.LANCZOS).rotate(-11, resample=Image.Resampling.BICUBIC, expand=False)
    wr_hi = wr.resize((468, int(round(h * 0.94))), Image.Resampling.LANCZOS).rotate(11, resample=Image.Resampling.BICUBIC, expand=False)

    canvas = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    canvas.paste(wl_hi, (452 - 468, -22), wl_hi)
    canvas.paste(wr_hi, (572, -22), wr_hi)
    canvas.paste(wl_main, (452 - 492, -12), wl_main)
    canvas.paste(wr_main, (572, -12), wr_main)
    canvas.paste(torso, (420, 0), torso)

    # Shift Tier X palette toward Glacier Tide Sovereign: cool crystalline sapphire-cyan & luminous pearl-silver with rich gold trim
    arr = np.array(canvas, dtype=np.float32)
    r, g, b, a = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2], arr[:, :, 3]
    # Identify turquoise/aqua feathers (high g & b relative to r) -> deepen into rich glacier-sapphire & ice-cyan
    is_aqua = np.clip((g + b - 2.0 * r - 30.0) / 110.0, 0.0, 1.0)
    # Identify dark outer outline/shadow -> deepen to crisp sapphire-slate
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    # Cool ice-crystal tint on feathers while preserving pink mane/tail & gold trim!
    is_pink = np.clip((r - g - 25.0) / 80.0, 0.0, 1.0)
    is_gold = np.clip((r - b - 35.0) / 90.0, 0.0, 1.0) * np.clip((g - b - 10.0) / 70.0, 0.0, 1.0)
    protect = np.clip(np.maximum(is_pink, is_gold), 0.0, 1.0)

    # Enhance glacier-sapphire & icy-cyan feather brilliance
    r_new = r * (1.0 - is_aqua * 0.25) + 32.0 * (is_aqua * 0.25)
    g_new = np.clip(g + is_aqua * 14.0, 0, 255)
    b_new = np.clip(b + is_aqua * 42.0, 0, 255)

    # Subtle pearl-ice luminescence on white armor/wings (where not pink/gold)
    is_white = np.clip((lum - 170.0) / 70.0, 0.0, 1.0) * (1.0 - protect)
    b_new = np.clip(b_new + is_white * 14.0, 0, 255)

    r = r * protect + r_new * (1.0 - protect)
    g = g * protect + g_new * (1.0 - protect)
    b = b * protect + b_new * (1.0 - protect)

    out = Image.fromarray(np.stack([np.clip(r, 0, 255), np.clip(g, 0, 255), np.clip(b, 0, 255), a], axis=-1).astype(np.uint8), mode="RGBA")
    out = ImageEnhance.Contrast(out).enhance(1.06)
    out = out.filter(ImageFilter.UnsharpMask(radius=1.2, percent=115, threshold=2))

    out.save(os.path.join(ASSETS, "core-helix-t10-body.png"))
    out.save(os.path.join(ASSETS, "core-helix-t10.png"))
    print("BUILT_V451_HELIX_T10_SOVEREIGN")


if __name__ == "__main__":
    main()
