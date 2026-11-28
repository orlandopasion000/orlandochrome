from collections import deque
import numpy as np
from PIL import Image
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets"
SCRATCH = ROOT / "scratch"


def polish_dynamo_t7_shoulders():
    full = np.array(Image.open(ASSETS / "core-dynamo-t7.png").convert("RGBA"))
    body_cur = np.array(Image.open(ASSETS / "core-dynamo-t7-body.png").convert("RGBA"))
    guns = np.array(Image.open(ASSETS / "core-dynamo-t7-guns.png").convert("RGBA"))
    h, w, _ = full.shape

    # Ensure zero accidental hand/cuff fragments exist in guns inside x=406..618, y=0..185
    guns[0:185, 406:618] = 0

    # Rebuild upper shoulder/hand region of body directly from full.png (zero horizontal smearing!)
    body_new = body_cur.copy()
    body_new[0:260, 345:679] = full[0:260, 345:679]

    # Subtract exact curved gun silhouette from body_new with a smooth 1px feather
    g_alpha = guns[:, :, 3]
    hard_gun = g_alpha > 24
    body_new[hard_gun] = 0

    edge_gun = (g_alpha > 0) & (g_alpha <= 24)
    if np.any(edge_gun):
        scale = np.clip((24.0 - g_alpha[edge_gun]) / 24.0, 0.0, 1.0)
        body_new[edge_gun, 3] = np.round(body_new[edge_gun, 3].astype(np.float32) * scale).astype(np.uint8)

    # Connected-component BFS from main torso (x=512, y=300) to strip tiny detached cannon-rim specks
    mask = body_new[:, :, 3] > 10
    visited = np.zeros((h, w), dtype=bool)
    comp_id = np.zeros((h, w), dtype=np.int32)
    cid = 0
    comp_sizes = {}
    for sy in range(h):
        for sx in range(w):
            if mask[sy, sx] and not visited[sy, sx]:
                cid += 1
                q = deque([(sy, sx)])
                visited[sy, sx] = True
                comp_id[sy, sx] = cid
                sz = 0
                min_y = sy
                while q:
                    cy, cx = q.popleft()
                    sz += 1
                    if cy < min_y:
                        min_y = cy
                    if cy > 0 and mask[cy - 1, cx] and not visited[cy - 1, cx]:
                        visited[cy - 1, cx] = True
                        comp_id[cy - 1, cx] = cid
                        q.append((cy - 1, cx))
                    if cy + 1 < h and mask[cy + 1, cx] and not visited[cy + 1, cx]:
                        visited[cy + 1, cx] = True
                        comp_id[cy + 1, cx] = cid
                        q.append((cy + 1, cx))
                    if cx > 0 and mask[cy, cx - 1] and not visited[cy, cx - 1]:
                        visited[cy, cx - 1] = True
                        comp_id[cy, cx - 1] = cid
                        q.append((cy, cx - 1))
                    if cx + 1 < w and mask[cy, cx + 1] and not visited[cy, cx + 1]:
                        visited[cy, cx + 1] = True
                        comp_id[cy, cx + 1] = cid
                        q.append((cy, cx + 1))
                comp_sizes[cid] = (sz, min_y)

    removed_islands = 0
    for c_k, (sz, min_y) in comp_sizes.items():
        if sz < 800 and min_y < 240:
            body_new[comp_id == c_k] = 0
            removed_islands += 1

    Image.fromarray(body_new).save(ASSETS / "core-dynamo-t7-body.png")
    Image.fromarray(guns).save(ASSETS / "core-dynamo-t7-guns.png")

    out = Image.new("RGBA", (304 * 3, 210), (14, 18, 30, 255))
    out.alpha_composite(Image.fromarray(full).crop((360, 100, 664, 310)), (0, 0))
    out.alpha_composite(Image.fromarray(body_new).crop((360, 100, 664, 310)), (304, 0))
    out.alpha_composite(Image.fromarray(guns).crop((360, 100, 664, 310)), (608, 0))
    out.save(SCRATCH / "debug_t7_compare2.png")
    print(f"[T7 polish] Clean mask subtraction done; removed {removed_islands} small detached islands (total comps={cid}).")


if __name__ == "__main__":
    polish_dynamo_t7_shoulders()
