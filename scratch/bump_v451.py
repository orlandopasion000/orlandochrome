import json
import os
import glob

root = r"C:\Users\Orlando\.gemini\antigravity\scratch\chrome-taskbar-command-center"
db_path = os.path.join(root, "assets", "core-geometry-db.json")
with open(db_path, "r", encoding="utf-8") as f:
    db = json.load(f)

db["version"] = "arcade451_sovereign_hands"
db["tier10Specs"]["helix"].update({
    "anchorY": 342,
    "gunPivotY": 280,
    "stowedMuzzle": {"x": 512, "y": 80},
    "centerMuzzle": {"x": 512, "y": 80},
    "muzzleL": {"x": 400, "y": 172},
    "muzzleR": {"x": 624, "y": 172},
    "scaleMult": 1.62,
})
with open(db_path, "w", encoding="utf-8") as f:
    json.dump(db, f, indent=2)

for p in [os.path.join(root, f) for f in ("game.js", "app.js", "index.html", "sw.js")] + glob.glob(
    os.path.join(root, "scratch", "verify_*.mjs")
):
    with open(p, "r", encoding="utf-8") as f:
        txt = f.read()
    if "arcade450_space_fix" in txt:
        with open(p, "w", encoding="utf-8") as f:
            f.write(txt.replace("arcade450_space_fix", "arcade451_sovereign_hands"))

print("UPDATED_V451_SAFELY")
