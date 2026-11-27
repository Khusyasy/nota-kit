"""Run RapidOCR PP-OCRv5 Mobile on 100 receipts and save raw boxes+text+conf for apples-to-apples L3+L4+L5 swap."""
import json
import time
from pathlib import Path
from rapidocr import LangDet, LangRec, ModelType, OCRVersion, RapidOCR

import sys
BENCH = Path(__file__).resolve().parent
cord = "--cord" in sys.argv
rows = [json.loads(l) for l in (BENCH / ("cord_labels.jsonl" if cord else "labels.jsonl")).read_text(encoding="utf-8").splitlines() if l.strip()]

eng = RapidOCR(params={
    "Det.ocr_version": OCRVersion.PPOCRV5,
    "Det.model_type": ModelType.MOBILE,
    "Det.lang_type": LangDet.CH,
    "Rec.ocr_version": OCRVersion.PPOCRV5,
    "Rec.model_type": ModelType.MOBILE,
    "Rec.lang_type": LangRec.LATIN,
})

out = []
for r in rows:
    t0 = time.time()
    res = eng(str(BENCH / r["image"]))
    ms = round((time.time() - t0) * 1000)
    ocr_items = []
    if res and res.txts and res.boxes is not None:
        scores = res.scores if res.scores is not None else [1.0] * len(res.txts)
        for bx, txt, sc in zip(res.boxes, res.txts, scores):
            xs = [float(p[0]) for p in bx]
            ys = [float(p[1]) for p in bx]
            ocr_items.append({"text": txt, "conf": float(sc), "box": [min(xs), min(ys), max(xs), max(ys)]})
    out.append({"id": r["id"], "ocr": ocr_items, "ms": ms})

(BENCH / ("cord_raw_ppocrv5.jsonl" if cord else "raw_ppocrv5.jsonl")).write_text("\n".join(json.dumps(x) for x in out) + "\n", encoding="utf-8")
print(f"PP-OCRv5 Mobile raw OCR finished {len(out)} receipts")
