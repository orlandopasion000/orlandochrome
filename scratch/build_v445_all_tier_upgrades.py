import os
import numpy as np
from PIL import Image, ImageFilter, ImageDraw

ROOT = r"C:\Users\Orlando\.gemini\antigravity\scratch\chrome-taskbar-command-center"
ASSETS = os.path.join(ROOT, "assets")
BRAIN = r"C:\Users\Orlando\.gemini\antigravity\brain\15adc93a-4633-48b3-91ab-72d7cbd3f039"


def flood_remove_bg(img_path, bg_type="white", tol=34, target_size=(1024, 682), fill_w=0.96, fill_h=0.94):
    """Flood-fill background removal from all 4 borders, crop to foreground, and center-fit to target_size."""
    im = Image.open(img_path).convert("RGBA")
    arr = np.array(im, dtype=np.int16)
    h, w = arr.shape[:2]
    rgb = arr[:, :, :3]

    if bg_type == "white":
        is_bg = (rgb[:, :, 0] > 255 - tol) & (rgb[:, :, 1] > 255 - tol) & (rgb[:, :, 2] > 255 - tol)
        # Also catch near-white gray anti-aliased fringe connected to border
        lum = (rgb[:, :, 0] + rgb[:, :, 1] + rgb[:, :, 2]) / 3.0
        sat = np.max(rgb, axis=2) - np.min(rgb, axis=2)
        soft_bg = (lum > 240) & (sat < 18)
        bg_cand = is_bg | soft_bg
    else:
        is_bg = (rgb[:, :, 0] < tol) & (rgb[:, :, 1] < tol) & (rgb[:, :, 2] < tol)
        bg_cand = is_bg

    # BFS flood-fill from image edges
    visited = np.zeros((h, w), dtype=bool)
    from collections import deque
    q = deque()
    for x in range(w):
        if bg_cand[0, x]:
            visited[0, x] = True
            q.append((0, x))
        if bg_cand[h - 1, x]:
            visited[h - 1, x] = True
            q.append((h - 1, x))
    for y in range(1, h - 1):
        if bg_cand[y, 0]:
            visited[y, 0] = True
            q.append((y, 0))
        if bg_cand[y, w - 1]:
            visited[y, w - 1] = True
            q.append((y, w - 1))

    while q:
        cy, cx = q.popleft()
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            ny, nx = cy + dy, cx + dx
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and bg_cand[ny, nx]:
                visited[ny, nx] = True
                q.append((ny, nx))

    alpha = np.where(visited, 0, 255).astype(np.uint8)
    # Soften 1px fringe around cutout
    a_im = Image.fromarray(alpha, mode="L").filter(ImageFilter.GaussianBlur(radius=0.6))
    a_np = np.array(a_im, dtype=np.uint8)
    a_np = np.where(visited, np.minimum(a_np, 90), 255).astype(np.uint8)
    a_np[visited] = 0

    # Clean white halo on white-bg cutouts
    out = arr.copy().astype(np.float32)
    if bg_type == "white":
        # Despill bright white rim pixels adjacent to transparent bg
        lum = (out[:, :, 0] + out[:, :, 1] + out[:, :, 2]) / 3.0
        sat = np.max(out[:, :, :3], axis=2) - np.min(out[:, :, :3], axis=2)
        fringe = (~visited) & (lum > 232) & (sat < 22)
        # Check if adjacent to visited
        pad = np.pad(visited, 1, mode="constant", constant_values=True)
        adj = pad[:-2, 1:-1] | pad[2:, 1:-1] | pad[1:-1, :-2] | pad[1:-1, 2:]
        rim = fringe & adj
        a_np[rim] = np.minimum(a_np[rim], 110)

    out[:, :, 3] = a_np
    cut = Image.fromarray(out.astype(np.uint8), mode="RGBA")
    bbox = cut.getbbox()
    if bbox:
        cut = cut.crop(bbox)

    tw, th = target_size
    cw, ch = cut.size
    scale = min((tw * fill_w) / cw, (th * fill_h) / ch)
    nw, nh = max(1, int(round(cw * scale))), max(1, int(round(ch * scale)))
    resized = cut.resize((nw, nh), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", (tw, th), (0, 0, 0, 0))
    ox = (tw - nw) // 2
    oy = (th - nh) // 2
    canvas.paste(resized, (ox, oy), resized)
    return canvas


def draw_glow_cannon(draw, cx, top_y, bot_y, half_w, outer_col, trim_col, core_col, glow_col, coils=4):
    """Draw a crisp symmetrical mechanical/energy rail-cannon barrel pointing upward."""
    # Outer glow aura
    draw.rounded_rectangle([cx - half_w - 6, top_y - 6, cx + half_w + 6, bot_y + 4], radius=8, fill=glow_col)
    # Main armored housing
    draw.rounded_rectangle([cx - half_w, top_y, cx + half_w, bot_y], radius=6, fill=outer_col, outline=trim_col, width=3)
    # Inner glowing plasma/prism channel
    ch_w = max(4, int(half_w * 0.46))
    draw.rounded_rectangle([cx - ch_w, top_y + 4, cx + ch_w, bot_y - 8], radius=4, fill=core_col)
    # Energy coils / ribs
    step = max(10, (bot_y - top_y - 20) // max(1, coils))
    for i in range(coils):
        ry = top_y + 12 + i * step
        draw.rectangle([cx - half_w - 2, ry, cx + half_w + 2, ry + 5], fill=trim_col)
    # Squared muzzle crown
    draw.polygon([
        (cx - half_w - 3, top_y + 12),
        (cx - ch_w - 2, top_y - 6),
        (cx + ch_w + 2, top_y - 6),
        (cx + half_w + 3, top_y + 12)
    ], fill=trim_col, outline=core_col)


def build_dynamo_t10_guns():
    canvas = Image.new("RGBA", (1024, 682), (0, 0, 0, 0))
    d = ImageDraw.Draw(canvas)
    sapphire = (26, 52, 138, 255)
    gold = (242, 198, 92, 255)
    cyan = (120, 245, 255, 255)
    glow = (60, 190, 255, 70)
    # Twin oversized shoulder lightning cannons (aligned to muzzleL=326,y=248 & muzzleR=698,y=248)
    for mx in (326, 698):
        draw_glow_cannon(d, mx, 165, 325, 24, sapphire, gold, cyan, glow, coils=4)
    # Massive central Tempest Rail Cannon (aligned to centerMuzzle=512,y=46)
    draw_glow_cannon(d, 512, 48, 285, 32, sapphire, gold, (195, 252, 255, 255), (100, 220, 255, 95), coils=6)
    # Cross-brace filigree connecting shoulder mounts to central spine
    d.polygon([(346, 260), (482, 220), (482, 246), (346, 290)], fill=sapphire, outline=gold)
    d.polygon([(678, 260), (542, 220), (542, 246), (678, 290)], fill=sapphire, outline=gold)
    canvas = canvas.filter(ImageFilter.GaussianBlur(radius=0.35))
    canvas.save(os.path.join(ASSETS, "core-dynamo-t10-guns.png"))


def build_helix_t8_guns():
    canvas = Image.new("RGBA", (1024, 682), (0, 0, 0, 0))
    d = ImageDraw.Draw(canvas)
    pearl = (232, 236, 248, 255)
    gold = (236, 194, 98, 255)
    prism = (128, 244, 255, 255)
    amethyst = (196, 148, 255, 255)
    glow = (120, 225, 255, 75)
    # Bigger twin shoulder prism-rail cannons (muzzleL=382, y=94; muzzleR=642, y=94)
    for mx in (382, 642):
        draw_glow_cannon(d, mx, 96, 268, 22, pearl, gold, prism, glow, coils=4)
    # Central horn-aligned prism lance (centerMuzzle=512, y=20)
    draw_glow_cannon(d, 512, 30, 220, 18, pearl, gold, amethyst, glow, coils=4)
    canvas.save(os.path.join(ASSETS, "core-helix-t8-guns.png"))


def build_meteor_t8_guns():
    canvas = Image.new("RGBA", (1024, 682), (0, 0, 0, 0))
    d = ImageDraw.Draw(canvas)
    obs = (36, 24, 34, 255)
    gold = (240, 184, 72, 255)
    magma = (255, 138, 36, 255)
    glow = (255, 110, 20, 80)
    # Bigger twin dorsal-shoulder forge cannons (muzzleL=404, y=26; muzzleR=620, y=26)
    for mx in (404, 620):
        draw_glow_cannon(d, mx, 34, 238, 22, obs, gold, magma, glow, coils=4)
    # Central jaw-forge emitter (centerMuzzle=512, y=12)
    draw_glow_cannon(d, 512, 22, 185, 16, obs, gold, (255, 215, 110, 255), glow, coils=3)
    canvas.save(os.path.join(ASSETS, "core-meteor-t8-guns.png"))


def build_meteor_t10_guns():
    canvas = Image.new("RGBA", (1024, 682), (0, 0, 0, 0))
    d = ImageDraw.Draw(canvas)
    obs = (18, 20, 30, 255)
    gold = (246, 196, 78, 255)
    sapphire = (70, 145, 255, 255)
    plasma = (255, 196, 72, 255)
    glow = (255, 140, 30, 95)
    # Colossal twin shoulder plasma-forge siege cannons (muzzleL=365, y=215; muzzleR=659, y=215)
    for mx in (365, 659):
        draw_glow_cannon(d, mx, 135, 325, 28, obs, gold, plasma, glow, coils=5)
        # Sapphire rune accent on siege cannon collar
        d.polygon([(mx - 12, 275), (mx, 258), (mx + 12, 275), (mx, 292)], fill=sapphire, outline=gold)
    # Central dorsal super-forge cannon (centerMuzzle=512, y=4)
    draw_glow_cannon(d, 512, 18, 240, 24, obs, gold, (255, 232, 140, 255), glow, coils=5)
    canvas.save(os.path.join(ASSETS, "core-meteor-t10-guns.png"))


def build_meteor_t10_magma():
    body = Image.open(os.path.join(ASSETS, "core-meteor-t10-body.png")).convert("RGBA")
    arr = np.array(body, dtype=np.float32)
    r, g, b, a = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2], arr[:, :, 3]
    # Keep fiery orange/gold magma veins & glowing sapphire seams
    is_fire = np.clip((r - b - 55.0) / 80.0, 0.0, 1.0) * np.clip((r - 110.0) / 90.0, 0.0, 1.0)
    is_sapph = np.clip((b - r - 45.0) / 80.0, 0.0, 1.0) * np.clip((b - 120.0) / 80.0, 0.0, 1.0)
    mask = np.clip(np.maximum(is_fire, is_sapph), 0.0, 1.0)
    mag_a = (a * mask).astype(np.uint8)
    out = np.stack([r.astype(np.uint8), g.astype(np.uint8), b.astype(np.uint8), mag_a], axis=-1)
    Image.fromarray(out, mode="RGBA").save(os.path.join(ASSETS, "core-meteor-t10-magma.png"))


def main():
    print("1/6 Processing Dynamo T10 Showcase & Rear-View...")
    dyn_show = flood_remove_bg(
        os.path.join(BRAIN, "dynamo_t10_showcase_gen_1796013118607.jpg"),
        bg_type="black", tol=20, target_size=(1024, 682), fill_w=0.98, fill_h=0.96
    )
    dyn_show.save(os.path.join(ASSETS, "core-dynamo-t10-showcase.png"))

    dyn_body = flood_remove_bg(
        os.path.join(BRAIN, "dynamo_princess_tier_x_sprite_1796013177022.jpg"),
        bg_type="white", tol=28, target_size=(1024, 682), fill_w=0.97, fill_h=0.94
    )
    dyn_body.save(os.path.join(ASSETS, "core-dynamo-t10-body.png"))
    dyn_body.save(os.path.join(ASSETS, "core-dynamo-t10-body-nostow.png"))
    dyn_body.save(os.path.join(ASSETS, "core-dynamo-t10.png"))
    build_dynamo_t10_guns()

    print("2/6 Processing Helix T8 Showcase & Rear-View...")
    hel_show = flood_remove_bg(
        os.path.join(BRAIN, "helix_unicorn_tier_8_seraph_v2_1796013179556.jpg"),
        bg_type="black", tol=20, target_size=(1024, 512), fill_w=0.98, fill_h=0.96
    )
    hel_show.save(os.path.join(ASSETS, "core-helix-t8-showcase.png"))

    hel_body = flood_remove_bg(
        os.path.join(BRAIN, "helix_unicorn_tier8_prism_rail_seraph_1796013159732.jpg"),
        bg_type="white", tol=28, target_size=(1024, 682), fill_w=0.97, fill_h=0.95
    )
    hel_body.save(os.path.join(ASSETS, "core-helix-t8-body.png"))
    hel_body.save(os.path.join(ASSETS, "core-helix-t8.png"))
    build_helix_t8_guns()

    print("3/6 Processing Meteor T8 Rear-View...")
    met8_body = flood_remove_bg(
        os.path.join(BRAIN, "meteor_dragon_tier_8_solar_forge_emperor_1796013196767.jpg"),
        bg_type="white", tol=28, target_size=(1024, 682), fill_w=0.97, fill_h=0.95
    )
    met8_body.save(os.path.join(ASSETS, "core-meteor-t8-body.png"))
    met8_body.save(os.path.join(ASSETS, "core-meteor-t8.png"))
    build_meteor_t8_guns()

    print("4/6 Processing Meteor T10 Showcase & Rear-View...")
    met10_show = flood_remove_bg(
        os.path.join(BRAIN, "meteor_dragon_tier_x_obsidian_gold_sovereign_1796013162970.jpg"),
        bg_type="black", tol=20, target_size=(1024, 682), fill_w=0.98, fill_h=0.96
    )
    met10_show.save(os.path.join(ASSETS, "core-meteor-t10-showcase.png"))

    met10_body = flood_remove_bg(
        os.path.join(BRAIN, "meteor_t10_rear_gen_1796013122538.jpg"),
        bg_type="white", tol=28, target_size=(1024, 682), fill_w=0.98, fill_h=0.95
    )
    met10_body.save(os.path.join(ASSETS, "core-meteor-t10-body.png"))
    met10_body.save(os.path.join(ASSETS, "core-meteor-t10-body-nostow.png"))
    met10_body.save(os.path.join(ASSETS, "core-meteor-t10.png"))
    build_meteor_t10_guns()
    build_meteor_t10_magma()

    print("DONE_ALL_V445_ASSETS")


if __name__ == "__main__":
    main()
