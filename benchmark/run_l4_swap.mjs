/**
 * Feed raw OCR outputs (raw_ppocrv5.jsonl and raw_tesseract.jsonl) through the EXACT SAME
 * receipt-kit L3 (groupRows) + L4 (MobileBiGRU ONNX) + L5 (computeL5) pipeline for apples-to-apples comparison.
 */
import {readFileSync, writeFileSync} from "node:fs";
import {createRequire} from "node:module";
import {dirname, join, resolve} from "node:path";
import {pathToFileURL} from "node:url";
import ort from "../packages/receipt-kit/src/ort.server.js";
import {groupRows} from "../packages/receipt-kit/src/reader.js";
import {tagAndAssemble} from "../packages/receipt-kit/src/l4.js";
import {computeL5} from "../packages/receipt-kit/src/l5.js";

const req = createRequire(import.meta.url);
ort.env.wasm.wasmPaths = pathToFileURL(dirname(req.resolve("onnxruntime-web"))).href + "/";
const modelsDir = dirname(req.resolve("@receipt-kit/models/package.json"));
const l4Meta = JSON.parse(readFileSync(join(modelsDir, "l4_meta.json"), "utf8"));
const l4 = await ort.InferenceSession.create(new Uint8Array(readFileSync(join(modelsDir, "l4.onnx"))), {executionProviders: ["wasm"]});

const benchDir = resolve("benchmark");

async function runSwap(inName, outName) {
  const rows = readFileSync(join(benchDir, inName), "utf8").trim().split("\n").map(JSON.parse);
  const out = [];
  for (const r of rows) {
    const lines = groupRows(r.ocr);
    const {items, fields} = await tagAndAssemble(lines, {l4, l4Meta, ort});
    const l5 = computeL5(fields, items, 0.5);
    out.push({
      id: r.id,
      text: lines.map(l => l.text).join("\n"),
      total: fields.total,
      items,
      receipt_score: l5.receipt_score,
      ms: r.ms,
    });
  }
  writeFileSync(join(benchDir, outName), out.map(x => JSON.stringify(x)).join("\n") + "\n");
  console.log(`Swapped L4+L5 finished ${inName} -> ${outName} (${out.length} docs)`);
}

const cord = process.argv.includes("--cord");
const pfx = cord ? "cord_" : "";
await runSwap(`${pfx}raw_ppocrv5.jsonl`, `${pfx}preds_ppocrv5_l4.jsonl`);
await runSwap(`${pfx}raw_tesseract.jsonl`, `${pfx}preds_tesseract_l4.jsonl`);
await l4.release();
