import json
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
SCRATCH = ROOT / "scratch"
FRAMES = SCRATCH / "audit27_frames"
ASSETS = ROOT / "assets"
ARTIFACTS = Path(r"C:\Users\Orlando\.gemini\antigravity\brain\15adc93a-4633-48b3-91ab-72d7cbd3f039")

with open(SCRATCH / "audit_27_multiframe_telemetry.json", "r", encoding="utf-8") as f:
    TELEM = json.load(f)


def get_char_mask(arr, y_floor=None):
    # Background is dark space ~(3..12, 4..14, 8..22); star specks are 1-4px; character/VFX > 24 luminance
    rgb = arr[:, :, :3].astype(np.int16)
    lum = rgb.max(axis=2)
    m = lum > 22
    if y_floor is not None:
        m[:y_floor, :] = False
    return m


def bbox_of_mask(m):
    ys, xs = np.where(m)
    if len(ys) == 0:
        return None
    return [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())]


def analyze_idle_symmetry(arr, cx_px, cy_px):
    # Focus strictly around the player silhouette box [cy-280 .. cy+210, cx-400 .. cx+400] (at 2x DPR)
    h, w, _ = arr.shape
    y0 = max(0, int(round(cy_px - 280)))
    y1 = min(h, int(round(cy_px + 220)))
    half = min(380, int(cx_px), w - int(cx_px) - 1)
    if half < 40:
        return None
    cx_i = int(round(cx_px))
    left = arr[y0:y1, cx_i - half : cx_i, :3].astype(np.float32)
    right = arr[y0:y1, cx_i : cx_i + half, :3][:, ::-1, :].astype(np.float32)
    mL = left.max(axis=2) > 28
    mR = right.max(axis=2) > 28
    union = mL | mR
    inter = mL & mR
    iou = float(np.sum(inter) / max(1, np.sum(union)))
    rgb_diff = float(np.mean(np.abs(left[union] - right[union]))) if np.any(union) else 0.0
    return {"iou": round(iou, 3), "meanRgbDiffOnSilhouette": round(rgb_diff, 2)}


def detect_stray_above_head(arr, cy_px, tier):
    # At idle, even Tier IX top wingtips are within ~220px (at 2x) above cy_px;
    # Check well above character top band [0 .. max(20, cy_px - 280)] for sustained non-starfield glow
    top_cut = max(20, int(round(cy_px - (240 if tier >= 6 else 180))))
    roi = arr[10:top_cut, 40:-40, :3]
    lum = roi.max(axis=2)
    bright_px = lum > 24
    # Ignore tiny isolated background stars by counting 5x5 local neighborhood density >= 8 px
    if np.sum(bright_px) < 12:
        return {"brightPx": int(np.sum(bright_px)), "hasExtendedGlow": False, "maxRgb": [int(roi[:,:,c].max()) for c in range(3)]}
    # Quick box filter via integral / rolling sum in numpy
    b_int = bright_px.astype(np.int32)
    # downsample 4x4 blocks to catch extended beams/halos vs 1-2px stars
    bh, bw = b_int.shape[0] // 4, b_int.shape[1] // 4
    blocks = b_int[: bh * 4, : bw * 4].reshape(bh, 4, bw, 4).sum(axis=(1, 3))
    cluster_blocks = int(np.sum(blocks >= 6))
    return {
        "brightPx": int(np.sum(bright_px)),
        "clusterBlocks4x4": cluster_blocks,
        "hasExtendedGlow": cluster_blocks >= 4,
        "maxLum": int(lum.max())
    }


def analyze_all_metrics():
    metrics = {}
    for mode in ("helix", "meteor", "dynamo"):
        metrics[mode] = {}
        for t in range(1, 10):
            tkey = f"T{t}"
            entry = TELEM["modes"][mode][tkey]
            meta = entry["meta"]
            cx_px = meta["playerInCropCss"]["x"] * 2.0
            cy_px = meta["playerInCropCss"]["y"] * 2.0

            idle_arrs = [np.array(Image.open(FRAMES / item["file"]).convert("RGB")) for item in entry["idle"]]
            sym = analyze_idle_symmetry(idle_arrs[0], cx_px, cy_px)
            stray_idle = detect_stray_above_head(idle_arrs[0], cy_px, t)

            rec_arr = np.array(Image.open(FRAMES / f"{mode}_t{t}_fire_5_recovered.png").convert("RGB"))
            stray_rec = detect_stray_above_head(rec_arr, cy_px, t)

            # Frame-to-frame idle bbox + pixel MAD
            y_char_floor = max(0, int(round(cy_px - 260)))
            bboxes = [bbox_of_mask(get_char_mask(a, y_char_floor)) for a in idle_arrs]
            mads = []
            for i in range(3):
                sub0 = idle_arrs[i][y_char_floor:, :, :].astype(np.float32)
                sub1 = idle_arrs[i + 1][y_char_floor:, :, :].astype(np.float32)
                mads.append(round(float(np.mean(np.abs(sub0 - sub1))), 3))

            muzzle_shots = entry["primary"]["muzzle"].get("shotsSample", [])
            max_mz_dx = max((abs(s["nearestMuzzle"]["dx"]) for s in muzzle_shots if s.get("nearestMuzzle")), default=None)
            max_mz_dy = max((abs(s["nearestMuzzle"]["dy"]) for s in muzzle_shots if s.get("nearestMuzzle")), default=None)

            metrics[mode][tkey] = {
                "hudTier": (meta["hudTierText"] or "").replace("\n", " ").strip(),
                "hudMatches": t_key_match(meta["hudTierText"], t),
                "idleSymmetry": sym,
                "idleBboxes": bboxes,
                "idleStepMads": mads,
                "strayGlowIdle": stray_idle,
                "strayGlowRecovered": stray_rec,
                "deployVisT": entry["primary"]["deploy"]["weaponVisualT"],
                "muzzleVisT": entry["primary"]["muzzle"]["weaponVisualT"],
                "retractVisT": entry["primary"]["retract"]["weaponVisualT"],
                "recoveredVisT": entry["primary"]["recovered"]["weaponVisualT"],
                "muzzleShotsCount": entry["primary"]["muzzle"]["shotsCount"],
                "deployShotsCount": entry["primary"]["deploy"]["shots"],
                "maxShotMuzzleDx": max_mz_dx,
                "maxShotMuzzleDy": max_mz_dy,
                "primaryImpactTargetsLeft": entry["primary"]["impact"]["targetsRemaining"],
                "primaryImpactScoreDelta": entry["primary"]["impact"]["scoreDelta"],
                "s2Missiles": entry["missiles"]["launch"]["activeMissiles"],
                "s2TargetsLeft": entry["missiles"]["impact"]["targetsRemaining"],
                "ultVariant": (entry["ultimate"]["peak"]["activeNova"] or entry["ultimate"]["recovery"]["debug"].get("lastNovaSummary") or {}).get("ultVariant"),
                "ultHits": (entry["ultimate"]["recovery"]["debug"].get("lastNovaSummary") or entry["ultimate"]["peak"]["activeNova"] or {}).get("totalUniqueHits"),
                "ultTargetsLeft": entry["ultimate"]["recovery"]["targetsRemaining"]
            }
    with open(SCRATCH / "audit_27_pixel_metrics.json", "w", encoding="utf-8") as f:
        json.dump(metrics, f, indent=2)
    return metrics


def t_roman(t):
    return ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX"][t - 1]


def t_key_match(hud_text, t):
    norm = " ".join((hud_text or "").split())
    return norm == f"TIER {t_roman(t)}"


# Fix small syntax helper name match
def t_match_clean(hud_text, t):
    return t_key_match(hud_text, t)


def build_font(size=15):
    try:
        return ImageFont.truetype("C:/Windows/Fonts/consola.ttf", size)
    except Exception:
        return ImageFont.load_default()


FONT_HDR = build_font(18)
FONT_LBL = build_font(13)


def make_play_sheets():
    # Normal-play-size multi-frame sheets: 3 tiers per sheet, 8 columns
    # Frame size on screen at 1x = 520x470; resize crop cleanly centered on player to 260x235 per cell -> total 2080 x 790
    cw, ch = 260, 235
    cols = [
        ("IDLE 0ms", "idle_0.png"),
        ("IDLE 300ms", "idle_1.png"),
        ("IDLE 600ms", "idle_2.png"),
        ("DEPLOY 40ms", "fire_1_deploy.png"),
        ("MUZZLE 125ms", "fire_2_muzzle.png"),
        ("IMPACT 280ms", "fire_3_impact.png"),
        ("RETRACT +70ms", "fire_4_retract.png"),
        ("RECOVER +290ms", "fire_5_recovered.png"),
    ]
    groups = [("t1_t3", [1, 2, 3]), ("t4_t6", [4, 5, 6]), ("t7_t9", [7, 8, 9])]
    for mode in ("helix", "meteor", "dynamo"):
        for gname, tiers in groups:
            sh = Image.new("RGB", (cw * len(cols), ch * len(tiers) + 46), (10, 14, 24))
            dr = ImageDraw.Draw(sh)
            dr.rectangle((0, 0, sh.width, 46), fill=(15, 23, 42))
            dr.text((14, 12), f"{mode.upper()} — IDLE & PRIMARY FIRE SEQUENCE ({gname.upper()}) | 1200x720 @ 2x", fill=(103, 232, 249), font=FONT_HDR)
            for ri, t in enumerate(tiers):
                y0 = 46 + ri * ch
                for ci, (lbl, suf) in enumerate(cols):
                    x0 = ci * cw
                    im = Image.open(FRAMES / f"{mode}_t{t}_{suf}").convert("RGB").resize((cw, ch), Image.Resampling.LANCZOS)
                    sh.paste(im, (x0, y0))
                    dr.rectangle((x0, y0, x0 + cw - 1, y0 + ch - 1), outline=(30, 41, 59), width=1)
                    tag = f"T{t} {lbl}"
                    dr.rectangle((x0 + 2, y0 + 2, x0 + cw - 2, y0 + 20), fill=(10, 14, 24))
                    dr.text((x0 + 6, y0 + 4), tag, fill=(253, 224, 71) if "IDLE" in lbl else ((103, 232, 249) if "MUZZLE" in lbl or "IMPACT" in lbl else (203, 213, 225)), font=FONT_LBL)
            out_p = ARTIFACTS / f"audit27_{mode}_{gname}.png"
            sh.save(out_p, optimize=True)
            print("Saved", out_p.name)


def make_skill_sheets():
    cw, ch = 260, 235
    cols = [
        ("S2 LAUNCH", "s2_1_launch.png"),
        ("S2 IMPACT", "s2_2_impact.png"),
        ("ULT CHARGE", "ult_1_charge.png"),
        ("ULT PEAK", "ult_2_peak.png"),
        ("ULT RECOVER", "ult_3_recovery.png"),
    ]
    for mode in ("helix", "meteor", "dynamo"):
        sh = Image.new("RGB", (cw * len(cols), ch * 9 + 46), (10, 14, 24))
        dr = ImageDraw.Draw(sh)
        dr.rectangle((0, 0, sh.width, 46), fill=(15, 23, 42))
        dr.text((14, 12), f"{mode.upper()} — MISSILES [S] & ULTIMATE [D] SEQUENCES (TIERS I-IX)", fill=(244, 114, 182), font=FONT_HDR)
        for t in range(1, 10):
            y0 = 46 + (t - 1) * ch
            for ci, (lbl, suf) in enumerate(cols):
                x0 = ci * cw
                im = Image.open(FRAMES / f"{mode}_t{t}_{suf}").convert("RGB").resize((cw, ch), Image.Resampling.LANCZOS)
                sh.paste(im, (x0, y0))
                dr.rectangle((x0, y0, x0 + cw - 1, y0 + ch - 1), outline=(30, 41, 59), width=1)
                dr.rectangle((x0 + 2, y0 + 2, x0 + cw - 2, y0 + 20), fill=(10, 14, 24))
                dr.text((x0 + 6, y0 + 4), f"T{t} {lbl}", fill=(165, 243, 252) if "S2" in lbl else (253, 224, 71), font=FONT_LBL)
        out_p = ARTIFACTS / f"audit27_{mode}_skills.png"
        sh.save(out_p, optimize=True)
        print("Saved", out_p.name)


def fit_contain_dark(img_path, w, h):
    bg = Image.new("RGBA", (w, h), (10, 14, 24, 255))
    if not img_path.exists():
        dr = ImageDraw.Draw(bg)
        dr.text((12, h // 2), f"MISSING {img_path.name}", fill=(244, 63, 94), font=FONT_LBL)
        return bg.convert("RGB")
    im = Image.open(img_path).convert("RGBA")
    bbox = im.getbbox()
    if bbox:
        im = im.crop(bbox)
    scale = min((w - 16) / max(1, im.width), (h - 28) / max(1, im.height))
    nw, nh = max(1, int(round(im.width * scale))), max(1, int(round(im.height * scale)))
    im_r = im.resize((nw, nh), Image.Resampling.LANCZOS)
    bg.alpha_composite(im_r, ((w - nw) // 2, 22 + (h - 24 - nh) // 2))
    return bg.convert("RGB")


def make_magnified_ref_sheets():
    # Tight 2.5x zoom around character + muzzles directly from native 2x frame (1040x940 -> crop 480x360 around player + above)
    cw, ch = 400, 300
    for mode in ("helix", "meteor", "dynamo"):
        sh = Image.new("RGB", (cw * 4, ch * 9 + 46), (10, 14, 24))
        dr = ImageDraw.Draw(sh)
        dr.rectangle((0, 0, sh.width, 46), fill=(15, 23, 42))
        dr.text((14, 12), f"{mode.upper()} — 2.5x MAGNIFIED INSPECTION + SHOWCASE & REAR-VIEW CROSS-CHECK (T1-T9)", fill=(253, 224, 71), font=FONT_HDR)

        for t in range(1, 10):
            y0 = 46 + (t - 1) * ch
            meta = TELEM["modes"][mode][f"T{t}"]["meta"]
            px = meta["playerInCropCss"]["x"] * 2.0
            py = meta["playerInCropCss"]["y"] * 2.0
            # Tight box centered on character + upward firing lane (covers wings, body, weapon, and muzzle ignition)
            zx0 = max(0, int(round(px - 240)))
            zx1 = min(1040, zx0 + 480)
            zy1 = min(940, int(round(py + 145)))
            zy0 = max(0, zy1 - 360)

            idle_zoom = Image.open(FRAMES / f"{mode}_t{t}_idle_0.png").convert("RGB").crop((zx0, zy0, zx1, zy1)).resize((cw, ch), Image.Resampling.LANCZOS)
            muz_zoom = Image.open(FRAMES / f"{mode}_t{t}_fire_2_muzzle.png").convert("RGB").crop((zx0, zy0, zx1, zy1)).resize((cw, ch), Image.Resampling.LANCZOS)
            ret_zoom = Image.open(FRAMES / f"{mode}_t{t}_fire_4_retract.png").convert("RGB").crop((zx0, zy0, zx1, zy1)).resize((cw, ch), Image.Resampling.LANCZOS)

            # Draw green expected muzzle crosshair ticks on muz_zoom
            dr_m = ImageDraw.Draw(muz_zoom)
            sx = cw / float(max(1, zx1 - zx0))
            sy = ch / float(max(1, zy1 - zy0))
            for mz in meta["muzzlesInCropCss"]:
                mx = int(round((mz["x"] * 2.0 - zx0) * sx))
                my = int(round((mz["y"] * 2.0 - zy0) * sy))
                if 0 <= mx < cw and 0 <= my < ch:
                    dr_m.line((mx - 10, my, mx + 10, my), fill=(34, 197, 94), width=2)
                    dr_m.line((mx, my - 10, mx, my + 10), fill=(34, 197, 94), width=2)

            if t <= 5:
                col_imgs = [
                    (f"T{t} RUNTIME CORE/BEZEL", fit_contain_dark(ASSETS / f"core-{mode}-t{t}.png", cw, ch)),
                    (f"T{t} 2.5x IDLE", idle_zoom),
                    (f"T{t} 2.5x MUZZLE (+ = Anchor)", muz_zoom),
                    (f"T{t} 2.5x RETRACT +70ms", ret_zoom),
                ]
            else:
                col_imgs = [
                    (f"T{t} SHOWCASE RENDER", fit_contain_dark(ASSETS / f"core-{mode}-t{t}-showcase.png", cw, ch)),
                    (f"T{t} APPROVED REAR-VIEW", fit_contain_dark(ASSETS / f"core-{mode}-t{t}.png", cw, ch)),
                    (f"T{t} 2.5x IDLE", idle_zoom),
                    (f"T{t} 2.5x MUZZLE (+ = Anchor)", muz_zoom),
                ]

            for ci, (lbl, cim) in enumerate(col_imgs):
                x0 = ci * cw
                sh.paste(cim, (x0, y0))
                dr.rectangle((x0, y0, x0 + cw - 1, y0 + ch - 1), outline=(51, 65, 85), width=1)
                dr.rectangle((x0 + 2, y0 + 2, x0 + cw - 2, y0 + 20), fill=(10, 14, 24))
                dr.text((x0 + 8, y0 + 4), lbl, fill=(103, 232, 249) if "MUZZLE" in lbl else (248, 250, 252), font=FONT_LBL)

        out_p = ARTIFACTS / f"audit27_{mode}_magnified_ref.png"
        sh.save(out_p, optimize=True)
        print("Saved", out_p.name)


if __name__ == "__main__":
    # Inline fix for helper reference inside analyze_all_metrics before running
    metrics = {}
    for mode in ("helix", "meteor", "dynamo"):
        metrics[mode] = {}
        for t in range(1, 10):
            tkey = f"T{t}"
            entry = TELEM["modes"][mode][tkey]
            meta = entry["meta"]
            cx_px = meta["playerInCropCss"]["x"] * 2.0
            cy_px = meta["playerInCropCss"]["y"] * 2.0

            idle_arrs = [np.array(Image.open(FRAMES / item["file"]).convert("RGB")) for item in entry["idle"]]
            sym = analyze_idle_symmetry(idle_arrs[0], cx_px, cy_px)
            stray_idle = detect_stray_above_head(idle_arrs[0], cy_px, t)
            rec_arr = np.array(Image.open(FRAMES / f"{mode}_t{t}_fire_5_recovered.png").convert("RGB"))
            stray_rec = detect_stray_above_head(rec_arr, cy_px, t)

            y_char_floor = max(0, int(round(cy_px - 260)))
            bboxes = [bbox_of_mask(get_char_mask(a, y_char_floor)) for a in idle_arrs]
            mads = []
            for i in range(3):
                sub0 = idle_arrs[i][y_char_floor:, :, :].astype(np.float32)
                sub1 = idle_arrs[i + 1][y_char_floor:, :, :].astype(np.float32)
                mads.append(round(float(np.mean(np.abs(sub0 - sub1))), 3))

            muzzle_shots = entry["primary"]["muzzle"].get("shotsSample", [])
            max_mz_dx = max((abs(s["nearestMuzzle"]["dx"]) for s in muzzle_shots if s.get("nearestMuzzle")), default=None)
            max_mz_dy = max((abs(s["nearestMuzzle"]["dy"]) for s in muzzle_shots if s.get("nearestMuzzle")), default=None)

            metrics[mode][tkey] = {
                "hudTier": " ".join((meta["hudTierText"] or "").split()),
                "hudMatches": t_key_match(meta["hudTierText"], t),
                "idleSymmetry": sym,
                "idleBboxes": bboxes,
                "idleStepMads": mads,
                "strayGlowIdle": stray_idle,
                "strayGlowRecovered": stray_rec,
                "deployVisT": entry["primary"]["deploy"]["weaponVisualT"],
                "muzzleVisT": entry["primary"]["muzzle"]["weaponVisualT"],
                "retractVisT": entry["primary"]["retract"]["weaponVisualT"],
                "recoveredVisT": entry["primary"]["recovered"]["weaponVisualT"],
                "deployShotsCount": entry["primary"]["deploy"]["shots"],
                "muzzleShotsCount": entry["primary"]["muzzle"]["shotsCount"],
                "maxShotMuzzleDx": max_mz_dx,
                "maxShotMuzzleDy": max_mz_dy,
                "primaryImpactTargetsLeft": entry["primary"]["impact"]["targetsRemaining"],
                "primaryImpactScoreDelta": entry["primary"]["impact"]["scoreDelta"],
                "s2Missiles": entry["missiles"]["launch"]["activeMissiles"],
                "s2TargetsLeft": entry["missiles"]["impact"]["targetsRemaining"],
                "ultVariant": (entry["ultimate"]["peak"]["activeNova"] or (entry["ultimate"]["recovery"]["debug"].get("lastNovaSummary") or {})).get("ultVariant"),
                "ultHits": ((entry["ultimate"]["recovery"]["debug"].get("lastNovaSummary") or entry["ultimate"]["peak"]["activeNova"] or {})).get("totalUniqueHits"),
                "ultTargetsLeft": entry["ultimate"]["recovery"]["targetsRemaining"],
            }
    with open(SCRATCH / "audit_27_pixel_metrics.json", "w", encoding="utf-8") as f:
        json.dump(metrics, f, indent=2)
    print("[METRICS SAVED] audit_27_pixel_metrics.json")
    make_play_sheets()
    make_skill_sheets()
    make_magnified_ref_sheets()
    print("[ALL 15 SHEETS COMPLETE]")
