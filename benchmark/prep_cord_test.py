"""Extract the 100 public CORD v2 test receipts (CC-BY-4.0) into benchmark/cord_images/ and cord_labels.jsonl.
  python benchmark/prep_cord_test.py
"""
import io
import json
from pathlib import Path
import pyarrow.parquet as pq
from PIL import Image

BENCH = Path(__file__).resolve().parent
IMG_DIR = BENCH / "cord_images"
IMG_DIR.mkdir(parents=True, exist_ok=True)
PARQUET = Path("D:/Program/PROJECT/receipt-system/dataset/cord-v2/data/test-00000-of-00001-9c204eb3f4e11791.parquet")


def norm_str(v):
    if v is None:
        return None
    if isinstance(v, list):
        v = " ".join(str(x) for x in v if x)
    s = str(v).strip()
    return s or None


def main():
    tbl = pq.read_table(PARQUET)
    rows = []
    for i in range(len(tbl)):
        rid = f"c{i+1:03d}"
        img_bytes = tbl["image"][i].as_py()["bytes"]
        im = Image.open(io.BytesIO(img_bytes)).convert("RGB")
        # Cap max dimension at 1600px like phone captures
        if max(im.size) > 1600:
            im.thumbnail((1600, 1600), Image.LANCZOS)
        rel = f"cord_images/{rid}.jpg"
        im.save(BENCH / rel, quality=90)

        gt = json.loads(tbl["ground_truth"][i].as_py())
        lines = []
        for vl in gt.get("valid_line", []):
            txt = " ".join(w.get("text", "") for w in vl.get("words", []) if w.get("text"))
            if txt.strip():
                lines.append(txt.strip())

        parse = gt.get("gt_parse", {})
        tot_obj = parse.get("total") or {}
        if isinstance(tot_obj, list):
            tot_obj = tot_obj[0] if tot_obj else {}
        total_val = norm_str(tot_obj.get("total_price"))

        menu = parse.get("menu") or []
        if isinstance(menu, dict):
            menu = [menu]
        items = []
        for it in menu:
            if not isinstance(it, dict):
                continue
            p = norm_str(it.get("price"))
            if p is None:
                continue
            items.append({
                "name": norm_str(it.get("nm")),
                "qty": norm_str(it.get("cnt")),
                "unit_price": norm_str(it.get("unitprice")),
                "discount": norm_str(it.get("discountprice")),
                "price": p,
            })

        rows.append({
            "id": rid,
            "image": rel,
            "total": total_val,
            "items": items,
            "lines": lines,
        })

    (BENCH / "cord_labels.jsonl").write_text("\n".join(json.dumps(r) for r in rows) + "\n", encoding="utf-8")
    print(f"Prepared {len(rows)} CORD v2 test receipts in {BENCH}")


if __name__ == "__main__":
    main()
