import json
import os
import glob

root = r"C:\Users\Orlando\.gemini\antigravity\scratch\chrome-taskbar-command-center"
db_path = os.path.join(root, "assets", "core-geometry-db.json")
with open(db_path, "r", encoding="utf-8") as f:
    db = json.load(f)

db["version"] = "arcade447_divine_helix"
db["tier8Specs"]["helix"]["scaleMult"] = 1.32
db["tier9Specs"]["helix"]["scaleMult"] = 1.44
db["tier10Specs"]["helix"]["scaleMult"] = 1.62
with open(db_path, "w", encoding="utf-8") as f:
    json.dump(db, f, indent=2)

for p in [os.path.join(root, f) for f in ("game.js", "app.js", "index.html", "sw.js")] + glob.glob(
    os.path.join(root, "scratch", "verify_*.mjs")
):
    with open(p, "r", encoding="utf-8") as f:
        txt = f.read()
    if "arcade446_meteor_hornless" in txt:
        with open(p, "w", encoding="utf-8") as f:
            f.write(txt.replace("arcade446_meteor_hornless", "arcade447_divine_helix"))

for name in ("verify_v442_omega.mjs", "verify_v441_all_upgrades.mjs", "verify_v440_tier10_reborn.mjs"):
    p = os.path.join(root, "scratch", name)
    with open(p, "r", encoding="utf-8") as f:
        t = f.read()
    t = t.replace("{ dynamo: 1240, helix: 1120, meteor: 1140 }", "{ dynamo: 1320, helix: 1220, meteor: 1140 }")
    t = t.replace("{ dynamo: 1672, helix: 1672, meteor: 1520 }", "{ dynamo: 1808, helix: 1808, meteor: 1800 }")
    t = t.replace("{ dynamo: 1800, helix: 1800, meteor: 1860 }", "{ dynamo: 2040, helix: 2040, meteor: 2100 }")
    with open(p, "w", encoding="utf-8") as f:
        f.write(t)

v435 = os.path.join(root, "scratch", "verify_v435_approval_gate.mjs")
with open(v435, "r", encoding="utf-8") as f:
    t = f.read()
t = t.replace("m === 'meteor' ? 1140 : (m === 'dynamo' ? 1240 : 1120)", "m === 'meteor' ? 1140 : (m === 'dynamo' ? 1320 : 1220)")
with open(v435, "w", encoding="utf-8") as f:
    f.write(t)

v431 = os.path.join(root, "scratch", "verify_v431_tier9_final.mjs")
with open(v431, "r", encoding="utf-8") as f:
    t = f.read()
t = t.replace("const expT9Dmg = mode === 'dynamo' ? 620 : 564;", "const expT9Dmg = mode === 'dynamo' ? 660 : 610;")
with open(v431, "w", encoding="utf-8") as f:
    f.write(t)

print("UPDATED_V447_SUCCESS")
