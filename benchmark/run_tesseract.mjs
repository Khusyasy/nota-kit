import {readFileSync, writeFileSync} from "node:fs";
import {join, resolve} from "node:path";
import {createWorker} from "tesseract.js";

const benchDir = resolve("benchmark");
const cord = process.argv.includes("--cord");
const rows = readFileSync(join(benchDir, cord ? "cord_labels.jsonl" : "labels.jsonl"), "utf8").trim().split("\n").map(JSON.parse);
const worker = await createWorker("eng");

const out = [];
for (const r of rows) {
  const t0 = performance.now();
  const ret = await worker.recognize(join(benchDir, r.image), {}, {blocks: true});
  const ms = Math.round(performance.now() - t0);
  const ocr = [];
  for (const blk of ret.data.blocks || []) {
    for (const para of blk.paragraphs || []) {
      for (const ln of para.lines || []) {
        const txt = (ln.text || "").trim();
        if (!txt) continue;
        const b = ln.bbox || {x0: 0, y0: 0, x1: 100, y1: 20};
        ocr.push({
          text: txt,
          conf: (ln.confidence ?? 80) / 100,
          box: [b.x0, b.y0, b.x1, b.y1],
        });
      }
    }
  }
  out.push({id: r.id, text: ret.data.text || "", ocr, ms});
}
await worker.terminate();
writeFileSync(join(benchDir, cord ? "cord_raw_tesseract.jsonl" : "raw_tesseract.jsonl"), out.map(x => JSON.stringify(x)).join("\n") + "\n");
console.log(`tesseract.js raw OCR finished ${out.length} receipts`);
