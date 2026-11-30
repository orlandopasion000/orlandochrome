import os
import sys
import numpy as np
from PIL import Image, ImageFilter

ROOT = r"C:\Users\Orlando\.gemini\antigravity\scratch\chrome-taskbar-command-center"
ASSETS = os.path.join(ROOT, "assets")
sys.path.insert(0, os.path.join(ROOT, "scratch"))
from build_v449_painterly_t10_guns import darken_to_obsidian_gold


def main():
    t9_guns = darken_to_obsidian_gold(Image.open(os.path.join(ASSETS, "core-meteor-t9-guns.png")).convert("RGBA"))
    t7_guns = darken_to_obsidian_gold(Image.open(os.path.join(ASSETS, "core-meteor-t7-guns.png")).convert("RGBA"))

    # 1. Add 2 outer wing-mounted obsidian-gold plasma-forge cannons to core-meteor-t10-guns.png (total 5 heavy cannons!)
    guns = Image.open(os.path.join(ASSETS, "core-meteor-t10-guns.png")).convert("RGBA")
    c_l = t7_guns.crop((320, 0, 460, 210)).resize((98, 148), Image.Resampling.LANCZOS)
    c_r = t7_guns.crop((564, 0, 704, 210)).resize((98, 148), Image.Resampling.LANCZOS)
    # Outer wing cannon pods at x=230 and x=794
    guns.paste(c_l, (230 - 49, 178), c_l)
    guns.paste(c_r, (794 - 49, 178), c_r)
    guns.save(os.path.join(ASSETS, "core-meteor-t10-guns.png"))

    # 2. Add sleek stowed wing-shoulder obsidian-gold cannon pods onto Meteor T10 In-Game body (keeping dragon intact!)
    body = Image.open(os.path.join(ASSETS, "core-meteor-t10-body.png")).convert("RGBA")
    pod_l = t7_guns.crop((320, 0, 460, 210)).resize((78, 118), Image.Resampling.LANCZOS).rotate(12, resample=Image.Resampling.BICUBIC, expand=True)
    pod_r = t7_guns.crop((564, 0, 704, 210)).resize((78, 118), Image.Resampling.LANCZOS).rotate(-12, resample=Image.Resampling.BICUBIC, expand=True)
    # Place behind/tucked onto the inner wing-shoulder armor without covering the dragon's head or wings
    new_body = Image.new("RGBA", body.size, (0, 0, 0, 0))
    new_body.paste(pod_l, (340 - pod_l.width // 2, 165), pod_l)
    new_body.paste(pod_r, (684 - pod_r.width // 2, 165), pod_r)
    new_body.paste(body, (0, 0), body)
    new_body.save(os.path.join(ASSETS, "core-meteor-t10-body.png"))
    new_body.save(os.path.join(ASSETS, "core-meteor-t10-body-nostow.png"))
    new_body.save(os.path.join(ASSETS, "core-meteor-t10.png"))

    # 3. Add twin secondary outer-wing obsidian-gold cannons & dorsal forge turret onto Meteor T10 Showcase!
    show = Image.open(os.path.join(ASSETS, "core-meteor-t10-showcase.png")).convert("RGBA")
    turret_l = t7_guns.crop((320, 0, 460, 210)).resize((96, 144), Image.Resampling.LANCZOS).rotate(26, resample=Image.Resampling.BICUBIC, expand=True)
    turret_r = t7_guns.crop((564, 0, 704, 210)).resize((96, 144), Image.Resampling.LANCZOS).rotate(-26, resample=Image.Resampling.BICUBIC, expand=True)
    dorsal = t9_guns.crop((380, 0, 644, 200)).resize((156, 118), Image.Resampling.LANCZOS)

    new_show = Image.new("RGBA", show.size, (0, 0, 0, 0))
    # Mount additional wing cannons & dorsal forge behind shoulder cannons without altering the dragon
    new_show.paste(turret_l, (240, 125), turret_l)
    new_show.paste(turret_r, (660, 110), turret_r)
    new_show.paste(dorsal, (416, 48), dorsal)
    new_show.paste(show, (0, 0), show)
    new_show.save(os.path.join(ASSETS, "core-meteor-t10-showcase.png"))
    print("ADDED_MORE_METEOR_T10_WEAPONS")


if __name__ == "__main__":
    main()
