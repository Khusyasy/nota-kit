"""Generate 100 diverse public synthetic Indonesian receipts with OFL fonts for apples-to-apples benchmarking.
Mixes 2-line items, 1-line items, and items with discounts, plus tilt, blur, and contrast variations.
  python benchmark/generate.py
"""
import json
import random
from pathlib import Path
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont

OUT = Path(__file__).resolve().parent
IMG_DIR = OUT / "images"
IMG_DIR.mkdir(parents=True, exist_ok=True)

FONTS = sorted(Path("D:/Program/PROJECT/receipt-system/fonts").glob("**/*.ttf"))

STORES = [
    "TOKO NUSANTARA JAYA", "WARUNG BERKAH MANDIRI", "MINIMARKET HARAPAN",
    "APOTEK SEHAT SENTOSA", "MART KARYA ABADI", "KOPI KITA BERSAMA",
    "SWALAYAN MULIA", "TOKO SINAR PAGI", "PASAR SWALAYAN CITRA",
    "KOPERASI MAJU MAPAN",
]
ITEMS_POOL = [
    ("BERAS PANDAN 5KG", 75000),
    ("MINYAK GORENG 2L", 34000),
    ("GULA PASIR 1KG", 17500),
    ("SUSU UHT 1L", 19000),
    ("KOPI BUBUK 200G", 24500),
    ("TEH CELUP 25S", 8500),
    ("MIE INSTAN GORENG", 3200),
    ("SABUN MANDI CAIR", 22000),
    ("AIR MINERAL 600ML", 3500),
    ("ROTI TAWAR KUPAS", 16000),
    ("KECAP MANIS 520ML", 21500),
    ("TEPUNG TERIGU 1KG", 14000),
    ("DETERGEN BUBUK 800G", 26500),
    ("BISKUIT KALENG 300G", 32000),
]


def fmt_rp(v):
    return f"{v:,}"


def main():
    rng = random.Random(2026)
    rows = []
    for i in range(1, 101):
        rid = f"r{i:03d}"
        store = STORES[(i - 1) % len(STORES)]
        inv = f"INV-{202600 + i}"
        dt = f"{(i % 28) + 1:02d}-11-2026 {8 + (i % 13):02d}:{(i * 7) % 60:02d}"
        n_items = 2 + (i % 4)
        chosen = rng.sample(ITEMS_POOL, n_items)
        layout = "one_line" if i % 2 == 0 else "two_line"

        items_gt = []
        lines_txt = [store, f"JL. MERDEKA NO. {10 + i}", f"NOTA: {inv}", dt, "-" * 34]
        sub = 0
        for idx, (name, unit_p) in enumerate(chosen):
            qty = 1 + (rng.randrange(3) if unit_p < 30000 else 0)
            line_p = qty * unit_p
            disc_val = 2000 if (i % 5 == 0 and idx == 0 and line_p > 10000) else 0
            disc_str = f"-{fmt_rp(disc_val)}" if disc_val else None
            sub += line_p - disc_val
            items_gt.append({
                "name": name,
                "qty": str(qty),
                "unit_price": fmt_rp(unit_p) if layout == "two_line" else None,
                "discount": disc_str,
                "price": fmt_rp(line_p),
            })
            if layout == "two_line":
                lines_txt.append(name)
                lines_txt.append(f"{qty} x {fmt_rp(unit_p):<12s} {fmt_rp(line_p):>16s}")
            else:
                short_name = name[:18]
                items_gt[-1]["name"] = short_name
                lines_txt.append(f"{short_name:<19s} {qty:>2d} {fmt_rp(line_p):>11s}")
            if disc_str:
                lines_txt.append(f"DISKON               {disc_str:>13s}")

        paid = ((sub + 9999) // 10000) * 10000
        if paid == sub:
            paid += 10000
        change = paid - sub
        lines_txt += [
            "-" * 34,
            f"SUBTOTAL             {fmt_rp(sub):>13s}",
            f"TOTAL                {fmt_rp(sub):>13s}",
            f"TUNAI                {fmt_rp(paid):>13s}",
            f"KEMBALI              {fmt_rp(change):>13s}",
        ]

        h = 60 + len(lines_txt) * 32
        bg = (246 - (i % 14), 245 - (i % 12), 240 - (i % 14))
        img = Image.new("RGB", (480, h), bg)
        draw = ImageDraw.Draw(img)
        font_path = str(FONTS[i % len(FONTS)]) if FONTS else None
        font = ImageFont.truetype(font_path, 18) if font_path else ImageFont.load_default()
        ink = 24 + (i % 35)

        y = 26
        for ln in lines_txt:
            draw.text((22, y), ln, fill=(ink, ink, ink + 2), font=font)
            y += 32

        if i % 3 == 0:
            img = img.rotate(rng.uniform(-2.2, 2.2), expand=True, fillcolor=bg)
        if i % 4 == 0:
            img = img.filter(ImageFilter.GaussianBlur(radius=0.6))
        if i % 5 == 0:
            img = ImageEnhance.Contrast(img).enhance(0.82)

        img_path = IMG_DIR / f"{rid}.jpg"
        img.save(img_path, quality=88)

        rows.append({
            "id": rid,
            "image": f"images/{rid}.jpg",
            "merchant": store,
            "invoice": f"NOTA: {inv}",
            "datetime": dt,
            "subtotal": fmt_rp(sub),
            "total": fmt_rp(sub),
            "paid": fmt_rp(paid),
            "change": fmt_rp(change),
            "items": items_gt,
            "lines": [ln for ln in lines_txt if not set(ln) <= set("-")],
        })

    (OUT / "labels.jsonl").write_text("\n".join(json.dumps(r) for r in rows) + "\n", encoding="utf-8")
    print(f"Generated {len(rows)} diverse synthetic receipts in {OUT}")


if __name__ == "__main__":
    main()
