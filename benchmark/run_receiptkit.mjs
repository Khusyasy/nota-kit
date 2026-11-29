import {readFileSync, writeFileSync} from "node:fs";
import {createRequire} from "node:module";
import {dirname, join, resolve} from "node:path";
import {pathToFileURL} from "node:url";
import jpeg from "jpeg-js";
import {createReceiptReader} from "../packages/receipt-kit/src/index.js";

const req = createRequire(import.meta.url);
const ortDist = pathToFileURL(dirname(req.resolve("onnxruntime-web"))).href + "/";
const benchDir = resolve("benchmark");
const cord = process.argv.includes("--cord");
const rows = readFileSync(join(benchDir, cord ? "cord_labels.jsonl" : "labels.jsonl"), "utf8").trim().split("\n").map(JSON.parse);

const reader = await createReceiptReader({wasmPaths: ortDist});
const out = [];
for (const r of rows) {
  const raw = jpeg.decode(readFileSync(join(benchDir, r.image)), {useTArray: true});
  const res = await reader.readImage({w: raw.width, h: raw.height, data: raw.data}, {debug: true});
  out.push({
    id: r.id,
    text: res ? res.debug.lines.map(l => l.text).join("\n") : "",
    total: res ? res.total : null,
    items: res ? res.items : [],
    receipt_score: res ? res.info.receipt_score : null,
    ms: res ? res.info.ms : 0,
  });
}
await reader.dispose();
writeFileSync(join(benchDir, cord ? "cord_preds_receiptkit.jsonl" : "preds_receiptkit.jsonl"), out.map(x => JSON.stringify(x)).join("\n") + "\n");
console.log(`receipt-kit benchmarked ${out.length} receipts`);
