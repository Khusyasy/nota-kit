#!/usr/bin/env node
import {copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync} from "node:fs";
import {createRequire} from "node:module";
import {basename, dirname, join, resolve} from "node:path";
import {pathToFileURL} from "node:url";
import zlib from "node:zlib";
import jpeg from "jpeg-js";
import {createNotaReader} from "../src/engine.js";

const req = createRequire(import.meta.url);
const [cmd, ...args] = process.argv.slice(2);

function usage() {
  console.log("Usage:\n  nota-kit assets <targetDir>\n  nota-kit read <image.jpg | folder | glob> [--csv] [--models <dir>]");
  process.exit(cmd ? 1 : 0);
}

if (cmd === "assets") {
  const outArg = args[0];
  if (!outArg) usage();
  const out = resolve(outArg);
  const modelsDir = dirname(req.resolve("@nota-kit/models/package.json"));
  const ortDist = dirname(req.resolve("onnxruntime-web"));
  const brotliWasm = join(dirname(req.resolve("brotli-dec-wasm")), "pkg/brotli_dec_wasm_bg.wasm");
  mkdirSync(join(out, "ort"), {recursive: true});
  const packBr = b => zlib.brotliCompressSync(b, {params: {[zlib.constants.BROTLI_PARAM_QUALITY]: 11, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: b.length}});
  const sizes = {};
  for (const f of ["det.onnx", "rec.onnx", "l4.onnx", "corners.onnx"]) {
    const dest = join(out, `${f}.br`);
    writeFileSync(dest, packBr(readFileSync(join(modelsDir, f))));
    sizes[`${f}.br`] = statSync(dest).size;
  }
  copyFileSync(join(modelsDir, "l4_meta.json"), join(out, "l4_meta.json"));
  sizes["l4_meta.json"] = statSync(join(out, "l4_meta.json")).size;
  writeFileSync(join(out, "brotli-dec.wasm.gz"), zlib.gzipSync(readFileSync(brotliWasm), {level: 9}));
  sizes["brotli-dec.wasm.gz"] = statSync(join(out, "brotli-dec.wasm.gz")).size;
  const simdMjs = join(ortDist, "ort-wasm-simd-threaded.mjs");
  if (existsSync(simdMjs)) copyFileSync(simdMjs, join(out, "ort", "ort-wasm-simd-threaded.mjs"));
  const simdWasmSrc = join(ortDist, "ort-wasm-simd-threaded.wasm");
  if (existsSync(simdWasmSrc)) {
    const destBr = join(out, "ort", "ort-wasm-simd-threaded.wasm.br");
    writeFileSync(destBr, packBr(readFileSync(simdWasmSrc)));
    sizes["ort/ort-wasm-simd-threaded.wasm.br"] = statSync(destBr).size;
  }
  writeFileSync(join(out, "sizes.json"), JSON.stringify(sizes));
  console.log(`Copied nota-kit models & ORT WASM assets to ${out}`);
} else if (cmd === "read" && args.length) {
  let modelsDir;
  const inputs = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--models") {
      if (i + 1 >= args.length || args[i + 1].startsWith("--")) usage();
      modelsDir = args[++i];
    } else if (!args[i].startsWith("--")) inputs.push(args[i]);
  }
  if (!inputs.length) usage();
  const JPEG = /\.jpe?g$/i;
  const list = dir => readdirSync(dir).sort().map(f => join(dir, f));
  const expand = a => {
    const p = resolve(a);
    if (existsSync(p) && statSync(p).isDirectory()) return list(p).filter(f => JPEG.test(f));
    const name = basename(a);
    if (!/[*?]/.test(name)) return [p];
    const re = new RegExp("^" + name.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".") + "$", "i");
    const dir = resolve(dirname(a));
    return existsSync(dir) ? list(dir).filter(f => re.test(basename(f))) : [];
  };
  const files = inputs.flatMap(expand);
  if (!files.length) {
    console.error("nota-kit read: no JPEG photos found in " + inputs.join(" "));
    process.exit(1);
  }
  const csv = args.includes("--csv");
  const ortDist = pathToFileURL(dirname(req.resolve("onnxruntime-web"))).href + "/";
  const reader = await createNotaReader({modelsDir, wasmPaths: ortDist});
  const cols = ["file", "merchant", "invoice", "datetime", "subtotal", "discount", "tax", "total", "paid", "change", "perlu_dicek", "receipt_score", "error"];
  const cell = v => {
    const s = String(v ?? "");
    return `"${(/^[=+\t\r@]/.test(s) ? "'" + s : s).replace(/"/g, '""')}"`;
  };
  if (csv) console.log(cols.join(","));
  let okCount = 0;
  for (const file of files) {
    let out;
    try {
      const raw = jpeg.decode(readFileSync(file), {useTArray: true, formatAsRGBA: true, maxMemoryUsageInMB: 1024});
      const r = await reader.readImage({w: raw.width, h: raw.height, data: raw.data});
      out = r ? {file, ...r, receipt_score: r.info.receipt_score, card: undefined} : {file, error: "no receipt found"};
      if (r) okCount++;
    } catch (e) {
      out = {file, error: e.message.includes("SOI") ? "only JPEG photos are supported" : e.message};
    }
    if (csv) {
      console.log(cols.map(c => cell(c === "perlu_dicek" && out[c]
        ? Object.entries(out[c]).map(([f, why]) => `${f}:${why.join("+")}`).join(" ")
        : out[c])).join(","));
    } else {
      console.log(JSON.stringify(files.length === 1 ? {...out, file: undefined} : out, null, files.length === 1 ? 2 : 0));
    }
  }
  await reader.dispose();
  if (okCount === 0) process.exit(1);
} else {
  usage();
}
