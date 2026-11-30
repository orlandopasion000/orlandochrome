import os
import glob

root = r"C:\Users\Orlando\.gemini\antigravity\scratch\chrome-taskbar-command-center"
for p in [os.path.join(root, f) for f in ("game.js", "app.js", "index.html", "sw.js", "assets/core-geometry-db.json")] + glob.glob(
    os.path.join(root, "scratch", "verify_*.mjs")
):
    with open(p, "r", encoding="utf-8") as f:
        txt = f.read()
    if "arcade451_sovereign_hands" in txt:
        with open(p, "w", encoding="utf-8") as f:
            f.write(txt.replace("arcade451_sovereign_hands", "arcade452_sovereign_final"))
print("BUMPED_V452_SAFELY")
