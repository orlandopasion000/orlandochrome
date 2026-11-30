import os
import numpy as np
from PIL import Image, ImageFilter, ImageEnhance, ImageDraw

ROOT = r"C:\Users\Orlando\.gemini\antigravity\scratch\chrome-taskbar-command-center"
ASSETS = os.path.join(ROOT, "assets")
BRAIN = r"C:\Users\Orlando\.gemini\antigravity\brain\15adc93a-4633-48b3-91ab-72d7cbd3f039"

# Build Grand Tier X Meteor Dragon Rear-View from Tier IX's colossal 4-tiered wing & broad dragon silhouette
# transformed into the Obsidian-Black, Molten-Gold, and Cobalt-Sapphire Sovereign Dragon matching Tier X Showcase!
t9_body = Image.open(os.path.join(ASSETS, "core-meteor-t9-body.png")).convert("RGBA")
arr = np.array(t9_body, dtype=np.float32)
r, g, b, a = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2], arr[:, :, 3]
h, w = r.shape

# Coordinates normalized for subtle wing-root cobalt crystal seams & chest/spine core
yy, xx = np.mgrid[0:h, 0:w]
cx, cy = 512.0, 325.0
dist_center = np.hypot((xx - cx) / 140.0, (yy - cy) / 160.0)
spine_band = np.exp(-((xx - cx) / 28.0) ** 2) * (yy > 190) * (yy < 540)
wing_root_l = np.exp(-(((xx - 375.0) / 55.0) ** 2 + ((yy - 275.0) / 48.0) ** 2))
wing_root_r = np.exp(-(((xx - 649.0) / 55.0) ** 2 + ((yy - 275.0) / 48.0) ** 2))
cobalt_zone = np.clip(wing_root_l + wing_root_r, 0.0, 1.0)

lum = 0.299 * r + 0.587 * g + 0.114 * b
# Separate bright molten gold / white-hot magma fissures vs armor plates
# High luminance OR strong yellow-gold hue -> molten gold / magma seams
is_hot_magma = np.clip((lum - 148.0) / 70.0, 0.0, 1.0)
is_gold_trim = np.clip((r - b - 75.0) / 90.0, 0.0, 1.0) * np.clip((lum - 95.0) / 80.0, 0.0, 1.0)
warm_keep = np.maximum(is_hot_magma, is_gold_trim * 0.85)

# Transform armor plates into deep matte Obsidian-Black (#0c0d14 .. #222534) with sharp highlight ridges
obs_r = r * 0.24 + 6.0
obs_g = g * 0.25 + 7.0
obs_b = b * 0.34 + 12.0

# Subtle deep cobalt-sapphire crystal accents at wing-root shoulders (matching Tier X Showcase!)
c_glow = cobalt_zone * (1.0 - warm_keep) * np.clip((lum - 45.0) / 90.0, 0.0, 1.0)
obs_r = obs_r * (1.0 - c_glow * 0.65) + 28.0 * (c_glow * 0.65)
obs_g = obs_g * (1.0 - c_glow * 0.65) + 92.0 * (c_glow * 0.65)
obs_b = obs_b * (1.0 - c_glow * 0.65) + 235.0 * (c_glow * 0.65)

# Boost blazing molten-gold & fiery magma seams
hot_r = np.clip(r * 1.18 + 22.0, 0, 255)
hot_g = np.clip(g * 1.10 + 10.0, 0, 255)
hot_b = np.clip(b * 0.78, 0, 255)

nr = obs_r * (1.0 - warm_keep) + hot_r * warm_keep
ng = obs_g * (1.0 - warm_keep) + hot_g * warm_keep
nb = obs_b * (1.0 - warm_keep) + hot_b * warm_keep

# Add crisp molten-gold chest/spine core glow
nr = np.clip(nr + spine_band * 55.0 * warm_keep, 0, 255)
ng = np.clip(ng + spine_band * 36.0 * warm_keep, 0, 255)

out_arr = np.stack([nr, ng, nb, a], axis=-1).astype(np.uint8)
out_im = Image.fromarray(out_arr, mode="RGBA")
out_im = out_im.filter(ImageFilter.UnsharpMask(radius=1.4, percent=115, threshold=3))

# Save grand Obsidian Black Dragon rear-view across all Tier X Meteor body slots
out_im.save(os.path.join(ASSETS, "core-meteor-t10-body.png"))
out_im.save(os.path.join(ASSETS, "core-meteor-t10-body-nostow.png"))
out_im.save(os.path.join(ASSETS, "core-meteor-t10.png"))

# Also build matching pulsing magma overlay layer (core-meteor-t10-magma.png) containing ONLY glowing magma & cobalt seams
mag_a = (a * np.clip(warm_keep * 1.2 + c_glow * 0.9, 0.0, 1.0)).astype(np.uint8)
mag_arr = np.stack([nr.astype(np.uint8), ng.astype(np.uint8), nb.astype(np.uint8), mag_a], axis=-1)
Image.fromarray(mag_arr, mode="RGBA").save(os.path.join(ASSETS, "core-meteor-t10-magma.png"))

# Align Tier X guns (re-using Tier IX's 3-barrel dorsal + shoulder forge cannon geometry darkened to Obsidian & Gold)
t9_guns = Image.open(os.path.join(ASSETS, "core-meteor-t9-guns.png")).convert("RGBA")
g_arr = np.array(t9_guns, dtype=np.float32)
gr, gg, gb, ga = g_arr[:, :, 0], g_arr[:, :, 1], g_arr[:, :, 2], g_arr[:, :, 3]
glum = 0.299 * gr + 0.587 * gg + 0.114 * gb
g_warm = np.maximum(np.clip((glum - 140.0) / 70.0, 0.0, 1.0), np.clip((gr - gb - 70.0) / 85.0, 0.0, 1.0) * 0.85)
gnr = (gr * 0.26 + 8.0) * (1.0 - g_warm) + np.clip(gr * 1.18 + 20.0, 0, 255) * g_warm
gng = (gg * 0.26 + 8.0) * (1.0 - g_warm) + np.clip(gg * 1.10 + 10.0, 0, 255) * g_warm
gnb = (gb * 0.34 + 12.0) * (1.0 - g_warm) + np.clip(gb * 0.80, 0, 255) * g_warm
Image.fromarray(np.stack([np.clip(gnr,0,255), np.clip(gng,0,255), np.clip(gnb,0,255), ga], axis=-1).astype(np.uint8), mode="RGBA").save(os.path.join(ASSETS, "core-meteor-t10-guns.png"))

# Preview sheet comparing Showcase vs Grand Rear Model
prev = Image.new("RGBA", (1024 * 2, 682), (10, 14, 24, 255))
sc = Image.open(os.path.join(ASSETS, "core-meteor-t10-showcase.png")).convert("RGBA")
prev.paste(sc, (0, 0), sc)
prev.paste(out_im, (1024, 0), out_im)
prev.convert("RGB").save(os.path.join(BRAIN, "v444_meteor_t10_grand_preview.png"))
print("SAVED_GRAND_METEOR_T10_ASSETS")
