import os
import numpy as np
from PIL import Image, ImageFilter, ImageDraw, ImageEnhance

ROOT = r"C:\Users\Orlando\.gemini\antigravity\scratch\chrome-taskbar-command-center"
ASSETS = os.path.join(ROOT, "assets")


def enhance_helix_t8_showcase():
    """Scale up Helix T8 Showcase wingspan and mount towering twin amethyst-turquoise shoulder prism cannons."""
    im = Image.open(os.path.join(ASSETS, "core-helix-t8-showcase.png")).convert("RGBA")
    w, h = im.size  # 1024 x 512

    # 1. Widen & enrich wings: keep center body crisp, stretch left/right wings outward + add glowing lower seraphic wing tier
    # Unicorn body/head spans roughly x in [330, 620]
    left_w = im.crop((0, 0, 360, h))
    right_w = im.crop((560, 0, w, h))
    center = im.crop((330, 0, 600, h))

    lw_big = left_w.resize((410, int(round(h * 1.08))), Image.Resampling.LANCZOS)
    rw_big = right_w.resize((490, int(round(h * 1.08))), Image.Resampling.LANCZOS)

    # Secondary translucent prism-feather wing layer fanned slightly higher/lower for fuller Tier VIII silhouette
    lw_aura = lw_big.copy()
    rw_aura = rw_big.copy()
    for a_im in (lw_aura, rw_aura):
        arr = np.array(a_im, dtype=np.float32)
        arr[:, :, 3] *= 0.52
        a_im.paste(Image.fromarray(arr.astype(np.uint8), mode="RGBA"))

    canvas = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    canvas.paste(lw_aura.rotate(8, resample=Image.Resampling.BICUBIC, expand=False), (-12, -26), lw_aura.rotate(8, resample=Image.Resampling.BICUBIC, expand=False))
    canvas.paste(rw_aura.rotate(-8, resample=Image.Resampling.BICUBIC, expand=False), (546, -26), rw_aura.rotate(-8, resample=Image.Resampling.BICUBIC, expand=False))
    canvas.paste(lw_big, (-18, -20), lw_big)
    canvas.paste(rw_big, (544, -20), rw_big)
    canvas.paste(center, (330, 0), center)

    # 2. Add prominent, unmistakable towering twin amethyst-cyan & gold shoulder prism-rail cannons rising above BOTH shoulders!
    d = ImageDraw.Draw(canvas)
    def draw_angled_cannon(x0, y0, x1, y1, half_w, core_col, rim_col, gold_col):
        dx, dy = x1 - x0, y1 - y0
        ln = max(1.0, (dx * dx + dy * dy) ** 0.5)
        nx, ny = -dy / ln, dx / ln
        # Outer glow
        d.polygon([
            (x0 + nx * (half_w + 5), y0 + ny * (half_w + 5)),
            (x1 + nx * (half_w + 5), y1 + ny * (half_w + 5)),
            (x1 - nx * (half_w + 5), y1 - ny * (half_w + 5)),
            (x0 - nx * (half_w + 5), y0 - ny * (half_w + 5)),
        ], fill=(103, 232, 249, 75))
        # Pearl-gold armored barrel
        d.polygon([
            (x0 + nx * half_w, y0 + ny * half_w),
            (x1 + nx * half_w, y1 + ny * half_w),
            (x1 - nx * half_w, y1 - ny * half_w),
            (x0 - nx * half_w, y0 - ny * half_w),
        ], fill=(232, 236, 248, 255), outline=gold_col, width=3)
        # Glowing crystal rail core
        cw = half_w * 0.50
        d.polygon([
            (x0 + nx * cw, y0 + ny * cw),
            (x1 + nx * cw, y1 + ny * cw),
            (x1 - nx * cw, y1 - ny * cw),
            (x0 - nx * cw, y0 - ny * cw),
        ], fill=core_col, outline=rim_col, width=2)
        # Gold collar rings
        for t in (0.30, 0.62, 0.92):
            rx = x0 + dx * t
            ry = y0 + dy * t
            d.line([(rx + nx * (half_w + 2), ry + ny * (half_w + 2)), (rx - nx * (half_w + 2), ry - ny * (half_w + 2))], fill=gold_col, width=5)

    # Far shoulder prism cannon (rising proudly above her neck/back toward top-left)
    draw_angled_cannon(475, 195, 255, 62, 16, (103, 232, 249, 255), (224, 242, 254, 255), (236, 194, 98, 255))
    # Near shoulder prism cannon (rising proudly above her shoulder toward top-left)
    draw_angled_cannon(500, 222, 228, 108, 18, (192, 132, 252, 255), (243, 232, 255, 255), (236, 194, 98, 255))

    canvas = canvas.filter(ImageFilter.UnsharpMask(radius=1.1, percent=110, threshold=2))
    canvas.save(os.path.join(ASSETS, "core-helix-t8-showcase.png"))


def enhance_helix_t8_body():
    """Make Helix T8 In-Game wings bigger and fuller (clearly larger than T7)."""
    im = Image.open(os.path.join(ASSETS, "core-helix-t8-body.png")).convert("RGBA")
    w, h = im.size  # 1024 x 682
    torso = im.crop((454, 0, 570, h))
    wl = im.crop((0, 0, 454, h))
    wr = im.crop((570, 0, w, h))

    # Widen & add a second rich lower-wing fan behind the primary wings
    wl_big = wl.resize((504, int(round(h * 1.06))), Image.Resampling.LANCZOS)
    wr_big = wr.resize((504, int(round(h * 1.06))), Image.Resampling.LANCZOS)

    wl_sub = wl.resize((460, int(round(h * 0.96))), Image.Resampling.LANCZOS).rotate(14, resample=Image.Resampling.BICUBIC, expand=False)
    wr_sub = wr.resize((460, int(round(h * 0.96))), Image.Resampling.LANCZOS).rotate(-14, resample=Image.Resampling.BICUBIC, expand=False)

    canvas = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    canvas.paste(wl_sub, (466 - 460, 42), wl_sub)
    canvas.paste(wr_sub, (558, 42), wr_sub)
    canvas.paste(wl_big, (464 - 504, -18), wl_big)
    canvas.paste(wr_big, (560, -18), wr_big)
    canvas.paste(torso, (454, 0), torso)

    canvas = canvas.filter(ImageFilter.UnsharpMask(radius=1.1, percent=110, threshold=2))
    canvas.save(os.path.join(ASSETS, "core-helix-t8-body.png"))
    canvas.save(os.path.join(ASSETS, "core-helix-t8.png"))


def enhance_helix_t10_divine():
    """Make Helix T10 Showcase and In-Game wings truly DIVINE (multi-tiered 6-wing seraphic glacial-prism aura)."""
    # 1. Helix T10 Showcase (1024 x 512)
    show = Image.open(os.path.join(ASSETS, "core-helix-t10-showcase.png")).convert("RGBA")
    sw, sh = show.size
    s_center = show.crop((320, 0, 700, sh))
    s_lw = show.crop((0, 0, 350, sh))
    s_rw = show.crop((670, 0, sw, sh))

    # Add divine upper seraphic wing-crown & lower swept crystal wing-fan + luminous cyan-gold glow
    s_lw_up = s_lw.resize((380, int(round(sh * 0.94))), Image.Resampling.LANCZOS).rotate(-14, resample=Image.Resampling.BICUBIC, expand=False)
    s_rw_up = s_rw.resize((380, int(round(sh * 0.94))), Image.Resampling.LANCZOS).rotate(14, resample=Image.Resampling.BICUBIC, expand=False)
    s_lw_main = s_lw.resize((395, int(round(sh * 1.05))), Image.Resampling.LANCZOS)
    s_rw_main = s_rw.resize((395, int(round(sh * 1.05))), Image.Resampling.LANCZOS)

    # Radiant cyan-pearl wing halo
    s_canvas = Image.new("RGBA", (sw, sh), (0, 0, 0, 0))
    d_halo = ImageDraw.Draw(s_canvas)
    d_halo.ellipse([180, 30, sw - 180, sh - 30], fill=(103, 232, 249, 28))
    s_canvas = s_canvas.filter(ImageFilter.GaussianBlur(radius=24))

    s_canvas.paste(s_lw_up, (-10, -24), s_lw_up)
    s_canvas.paste(s_rw_up, (sw - 370, -24), s_rw_up)
    s_canvas.paste(s_lw_main, (-18, -10), s_lw_main)
    s_canvas.paste(s_rw_main, (sw - 377, -10), s_rw_main)
    s_canvas.paste(s_center, (320, 0), s_center)
    s_canvas = ImageEnhance.Contrast(s_canvas).enhance(1.06)
    s_canvas.save(os.path.join(ASSETS, "core-helix-t10-showcase.png"))

    # 2. Helix T10 In-Game (1024 x 682) -> 6-Winged Divine Glacier Tide Sovereign
    body = Image.open(os.path.join(ASSETS, "core-helix-t10-body.png")).convert("RGBA")
    bw, bh = body.size
    b_torso = body.crop((438, 0, 586, bh))
    b_lw = body.crop((0, 0, 444, bh))
    b_wr = body.crop((580, 0, bw, bh))

    # Upper divine seraphic wing-tier (sweeping high & wide)
    b_lw_hi = b_lw.resize((490, int(round(bh * 0.92))), Image.Resampling.LANCZOS).rotate(-16, resample=Image.Resampling.BICUBIC, expand=False)
    b_wr_hi = b_wr.resize((490, int(round(bh * 0.92))), Image.Resampling.LANCZOS).rotate(16, resample=Image.Resampling.BICUBIC, expand=False)
    # Lower divine seraphic wing-tier (sweeping down & out)
    b_lw_lo = b_lw.resize((450, int(round(bh * 0.88))), Image.Resampling.LANCZOS).rotate(18, resample=Image.Resampling.BICUBIC, expand=False)
    b_wr_lo = b_wr.resize((450, int(round(bh * 0.88))), Image.Resampling.LANCZOS).rotate(-18, resample=Image.Resampling.BICUBIC, expand=False)
    # Main wide primary wings
    b_lw_main = b_lw.resize((496, int(round(bh * 1.04))), Image.Resampling.LANCZOS)
    b_wr_main = b_wr.resize((496, int(round(bh * 1.04))), Image.Resampling.LANCZOS)

    b_canvas = Image.new("RGBA", (bw, bh), (0, 0, 0, 0))
    # Subtle celestial cyan-pearl wing aura
    d_ba = ImageDraw.Draw(b_canvas)
    d_ba.ellipse([70, 95, bw - 70, bh - 125], fill=(125, 249, 255, 32))
    b_canvas = b_canvas.filter(ImageFilter.GaussianBlur(radius=20))

    b_canvas.paste(b_lw_lo, (456 - 450, 74), b_lw_lo)
    b_canvas.paste(b_wr_lo, (568, 74), b_wr_lo)
    b_canvas.paste(b_lw_hi, (454 - 490, -24), b_lw_hi)
    b_canvas.paste(b_wr_hi, (570, -24), b_wr_hi)
    b_canvas.paste(b_lw_main, (454 - 496, -12), b_lw_main)
    b_canvas.paste(b_wr_main, (570, -12), b_wr_main)
    b_canvas.paste(b_torso, (438, 0), b_torso)

    b_canvas = b_canvas.filter(ImageFilter.UnsharpMask(radius=1.2, percent=112, threshold=2))
    b_canvas.save(os.path.join(ASSETS, "core-helix-t10-body.png"))
    b_canvas.save(os.path.join(ASSETS, "core-helix-t10.png"))


def main():
    print("1/3 Enhancing Helix T8 Showcase (bigger wings + towering prism cannons)...")
    enhance_helix_t8_showcase()
    print("2/3 Enhancing Helix T8 In-Game (bigger multi-tier wings)...")
    enhance_helix_t8_body()
    print("3/3 Making Helix T10 Showcase & In-Game wings DIVINE...")
    enhance_helix_t10_divine()
    print("DONE_V447_HELIX_DIVINE")


if __name__ == "__main__":
    main()
