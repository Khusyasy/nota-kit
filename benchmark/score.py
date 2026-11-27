"""Score BOTH Raw OCR (token recall + nominal tokens) AND Swapped Pipeline+OCR (same L3+L4+L5)."""
import collections
import json
import re
import sys
from pathlib import Path

BENCH = Path(__file__).resolve().parent
CORD = "--cord" in sys.argv
gold = {r["id"]: r for r in map(json.loads, (BENCH / ("cord_labels.jsonl" if CORD else "labels.jsonl")).read_text(encoding="utf-8").splitlines())}
MONEY_TOK = re.compile(r"^-?\d{1,3}(?:[.,]\d{3})+$")


def score_file(name, path):
    preds = [json.loads(l) for l in path.read_text(encoding="utf-8").splitlines() if l.strip()]
    e0_hit = e0_tot = nom_hit = nom_tot = tot_ok = tot_den = it_read = it_fin = it_tot = sc_ok = ms_sum = 0
    for p in preds:
        g = gold[p["id"]]
        gt_toks = [w for ln in g["lines"] for w in re.findall(r"\S+", ln)]
        pr_toks = re.findall(r"\S+", p.get("text", ""))
        e0_hit += sum((collections.Counter(gt_toks) & collections.Counter(pr_toks)).values())
        e0_tot += len(gt_toks)

        gt_nom = [w for w in gt_toks if MONEY_TOK.match(w)]
        pr_nom = [w for w in pr_toks if MONEY_TOK.match(w)]
        nom_hit += sum((collections.Counter(gt_nom) & collections.Counter(pr_nom)).values())
        nom_tot += len(gt_nom)

        if g.get("total"):
            tot_den += 1
            tot_ok += int(p.get("total") == g["total"])
        sc_ok += int(p.get("receipt_score") == 1)

        gi = [(x["name"], x["qty"], x["unit_price"], x["discount"], x["price"]) for x in g["items"]]
        pi = [(x.get("name"), x.get("qty"), x.get("unit_price"), x.get("discount"), x.get("price")) for x in (p.get("items") or [])]
        it_tot += len(gi)
        it_read += sum((collections.Counter(gi) & collections.Counter(pi)).values())
        it_fin += sum((collections.Counter([x[1:] for x in gi]) & collections.Counter([x[1:] for x in pi])).values())
        ms_sum += p.get("ms", 0)

    n = len(preds)
    return {
        "name": name, "n": n, "tot_den": tot_den,
        "e0": 100 * e0_hit / max(1, e0_tot),
        "nom": 100 * nom_hit / max(1, nom_tot),
        "tot": 100 * tot_ok / max(1, tot_den), "tot_ok": tot_ok,
        "it_read": 100 * it_read / max(1, it_tot),
        "it_fin": 100 * it_fin / max(1, it_tot),
        "l5": 100 * sc_ok / n,
        "ms": ms_sum / n,
    }


def main():
    pfx = "cord_" if CORD else ""
    rows = []
    for label, fname in [
        ("receipt-kit (WASM)", f"{pfx}preds_receiptkit.jsonl"),
        ("PP-OCRv5 Mobile + L4", f"{pfx}preds_ppocrv5_l4.jsonl"),
        ("Tesseract.js + L4", f"{pfx}preds_tesseract_l4.jsonl"),
    ]:
        p = BENCH / fname
        if p.exists():
            rows.append(score_file(label, p))

    ds_name = "100 CORD v2 test receipts (CC-BY-4.0)" if CORD else "100 diverse synthetic receipts"
    print(f"\n=== 1. Raw OCR Evaluation ({ds_name}) ===")
    for r in rows:
        print(f"  {r['name']:22s} | E0={r['e0']:5.1f}% | Nominal={r['nom']:5.1f}% | {r['ms']:6.0f} ms/img")

    print(f"\n=== 2. Pipeline + OCR Evaluation (Same L3+L4+L5, swapped OCR) ===")
    for r in rows:
        print(f"  {r['name']:22s} | total={r['tot_ok']:3d}/{r['tot_den']} ({r['tot']:5.1f}%) | "
              f"items_read={r['it_read']:5.1f}% | items_fin={r['it_fin']:5.1f}% | L5_ok={r['l5']:5.1f}%")


if __name__ == "__main__":
    main()
