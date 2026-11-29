// prepack guard: refuse to publish @receipt-kit/models unless every model file is present.
import fs from "node:fs";
const need = ["corners.onnx", "det.onnx", "rec.onnx", "l4.onnx", "l4_meta.json"];
const missing = need.filter(f => !fs.existsSync(f) || fs.statSync(f).size < 100);
if (missing.length) {
  console.error(`@receipt-kit/models: missing ${missing.join(", ")}. Add the release models before packing.`);
  process.exit(1);
}
