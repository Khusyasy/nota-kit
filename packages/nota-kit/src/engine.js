import ort from "#ort";
import {readReceiptLines} from "./reader.js";
import {tagAndAssemble} from "./l4.js";
import {computeL5} from "./l5.js";

export const VERSION = "0.1.1";
// Bump only when model or runtime asset bytes change, so JS patch releases keep cached assets.
const CACHE = "nota-kit-v1";
const FILES = {
  det: "det.onnx.br",
  rec: "rec.onnx.br",
  l4: "l4.onnx.br",
  corners: "corners.onnx.br",
  meta: "l4_meta.json",
  wasm: "ort/ort-wasm-simd-threaded.wasm.br",
  mjs: "ort/ort-wasm-simd-threaded.mjs",
  brotli: "brotli-dec.wasm.gz",
};
const plain = f => f.replace(/\.(gz|br)$/, "");
const isNode = typeof process !== "undefined" && Boolean(process.versions?.node);
const assetUrl = (base, name) => base.endsWith("/") ? `${base}${name}` : `${base}/${name}`;

async function gunzip(b) {
  try {
    return await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  } catch { return b; }
}

async function loadAsset(base, name, sizes, onBytes = () => {}, unbrotli = null) {
  if (isNode && !/^https?:\/\//i.test(base)) {
    const {readFile} = await import("node:fs/promises");
    const {join} = await import("node:path");
    const buf = new Uint8Array(await readFile(join(base, plain(name))));
    onBytes(buf.byteLength, buf.byteLength);
    return buf;
  }
  const unpack = async b => name.endsWith(".br") && unbrotli ? new Uint8Array(await unbrotli(b))
    : name.endsWith(".gz") ? new Uint8Array(await gunzip(b)) : new Uint8Array(b);
  const url = assetUrl(base, name);
  const cache = globalThis.caches ? await caches.open(CACHE).catch(() => null) : null;
  const hit = cache && await cache.match(url);
  if (hit) {
    const b = await hit.arrayBuffer();
    onBytes(b.byteLength, b.byteLength);
    return unpack(b);
  }
  let usedUrl = url;
  let res = await fetch(url, {cache: "no-cache"});
  if (!res.ok && name !== plain(name)) {
    usedUrl = assetUrl(base, plain(name));
    res = await fetch(usedUrl, {cache: "no-cache"});
  }
  if (!res.ok) throw new Error(`Failed to fetch ${url}: ${res.status}`);
  const ct = res.headers.get("content-type") || "";
  if (/\btext\/html\b/i.test(ct)) {
    throw new Error(`nota-kit: ${usedUrl} returned HTML instead of asset (check "base" / "modelsDir" path)`);
  }
  const finishLoad = usedUrl.endsWith(".br") || usedUrl.endsWith(".gz")
    ? unpack
    : (b => new Uint8Array(b));
  const known = sizes?.[name];
  if (!res.body) {
    const b = await res.arrayBuffer();
    onBytes(b.byteLength, b.byteLength);
    await cache?.put(usedUrl, new Response(b)).catch(() => {});
    return finishLoad(b);
  }
  const parts = [], rd = res.body.getReader();
  for (let got = 0; ;) {
    const {done, value} = await rd.read();
    if (done) break;
    parts.push(value);
    got += value.length;
    onBytes(got, known || got);
  }
  const blob = new Blob(parts);
  await cache?.put(usedUrl, new Response(blob)).catch(() => {});
  return finishLoad(await blob.arrayBuffer());
}

/**
 * Create an on-device receipt reader (text detection, line reading, row grouping, field parsing, and arithmetic checks).
 * @param {object} [options]
 * @param {string} [options.modelsDir] Path or URL containing det.onnx, rec.onnx, l4.onnx, l4_meta.json
 * @param {string} [options.wasmPaths] Path or URL prefix for onnxruntime-web .wasm/.mjs files
 * @param {number} [options.minReceiptScore=0.5] Arithmetic score threshold below which perlu_dicek flags total
 * @param {number} [options.threads] WebAssembly threads (default up to 4 when crossOriginIsolated, else 1)
 * @param {(p: {loaded: number, total: number}) => void} [options.onProgress]
 */
export async function createNotaReader(options = {}) {
  const minReceiptScore = options.minReceiptScore ?? 0.5;
  const onProgress = options.onProgress ?? (() => {});
  const isolated = globalThis.crossOriginIsolated === true;
  ort.env.wasm.numThreads = options.threads ?? (isolated ? Math.min(4, globalThis.navigator?.hardwareConcurrency || 1) : 1);
  let modelsDir = options.modelsDir;
  if (!modelsDir && isNode) {
    const {createRequire} = await import("node:module");
    const {dirname} = await import("node:path");
    const req = createRequire(import.meta.url);
    modelsDir = dirname(req.resolve("@nota-kit/models/package.json"));
  }
  if (!modelsDir) modelsDir = "./nota-kit";
  if (options.wasmPaths) ort.env.wasm.wasmPaths = options.wasmPaths;

  const sizes = isNode && !/^https?:\/\//i.test(modelsDir)
    ? {}
    : await fetch(assetUrl(modelsDir, "sizes.json"), {cache: "no-cache"}).then(r => (r.ok ? r.json() : {})).catch(() => ({}));
  let decoder;
  const unbrotli = async b => {
    const u = new Uint8Array(b);
    try {
      return await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream("brotli"))).arrayBuffer();
    } catch (e) {
      if (!(e instanceof TypeError)) return b;
    }
    decoder ??= Promise.all([import("./brotli-dec.js"), loadAsset(modelsDir, FILES.brotli, sizes)]).then(([m, wasm]) => {
      m.initSync({module: new Uint8Array(wasm)});
      return m;
    }).catch(e => { decoder = undefined; throw e; });
    const m = await decoder;
    try { return m.decompress(u).buffer; } catch { return b; }
  };

  const bytes = {};
  const tick = k => (g, t) => {
    bytes[k] = [g, t || g];
    let loaded = 0, total = 0;
    for (const [lg, lt] of Object.values(bytes)) { loaded += lg; total += lt; }
    onProgress({loaded, total});
  };

  const useNodeFs = isNode && !/^https?:\/\//i.test(modelsDir);
  if (!useNodeFs) {
    const absUrl = (base, name) => new URL(assetUrl(base, name), globalThis.location?.href).href;
    const ortBase = typeof options.wasmPaths === "string" ? options.wasmPaths : assetUrl(modelsDir, "ort/");
    const wasmBin = await loadAsset(modelsDir, FILES.wasm, sizes, tick("wasm"), unbrotli).catch(() => null);
    if (wasmBin) {
      ort.env.wasm.wasmBinary = wasmBin.buffer;
      ort.env.wasm.wasmPaths = typeof options.wasmPaths === "object" && options.wasmPaths
        ? options.wasmPaths
        : {
            mjs: absUrl(ortBase, "ort-wasm-simd-threaded.mjs"),
            wasm: absUrl(ortBase, "ort-wasm-simd-threaded.wasm"),
          };
    }
  }

  const [detBuf, recBuf, l4Buf, metaBuf] = await Promise.all([
    loadAsset(modelsDir, FILES.det, sizes, tick("det"), unbrotli),
    loadAsset(modelsDir, FILES.rec, sizes, tick("rec"), unbrotli),
    loadAsset(modelsDir, FILES.l4, sizes, tick("l4"), unbrotli),
    loadAsset(modelsDir, FILES.meta, sizes, tick("meta"), unbrotli),
  ]);
  // Warm corners.onnx.br into Cache API in the browser without creating a WASM session until the camera opens.
  const cornersBufPromise = !useNodeFs
    ? loadAsset(modelsDir, FILES.corners, sizes, tick("corners"), unbrotli).catch(() => null)
    : null;
  await globalThis.navigator?.storage?.persist?.().catch(() => {});

  const l4Meta = JSON.parse(new TextDecoder().decode(metaBuf));
  const sessOpts = {executionProviders: ["wasm"]};
  const [det, rec, l4] = await Promise.all([
    ort.InferenceSession.create(detBuf, sessOpts),
    ort.InferenceSession.create(recBuf, sessOpts),
    ort.InferenceSession.create(l4Buf, sessOpts),
  ]);

  let cornersPromise;
  const detector = () => cornersPromise ??= (async () => {
    const buf = (await cornersBufPromise) || await loadAsset(modelsDir, FILES.corners, sizes, tick("corners"), unbrotli);
    return ort.InferenceSession.create(buf, {executionProviders: ["wasm"]});
  })().catch(e => { cornersPromise = undefined; throw e; });

  /**
   * @typedef {object} NotaItem
   * @property {string|null} name
   * @property {string|null} qty
   * @property {string|null} unit_price
   * @property {string|null} discount
   * @property {string|null} price
   */
  /**
   * @typedef {object} NotaResult
   * @property {string|null} merchant
   * @property {string|null} invoice
   * @property {string|null} datetime
   * @property {NotaItem[]} items
   * @property {string|null} subtotal
   * @property {string|null} discount
   * @property {string|null} tax
   * @property {string|null} total
   * @property {string|null} paid
   * @property {string|null} change
   * @property {Record<string, string[]>} perlu_dicek
   * @property {{receipt_score: number|null, checks: {items_sum: boolean|null, subtotal_discount: boolean|null, paid_change: boolean|null}, ms: number, versi: string}} info
   * @property {{w: number, h: number, data: Uint8Array|Uint8ClampedArray}|Blob} card
   * @property {{lines: Array<{text: string, row: number, conf: number, role?: string, start?: boolean}>}} [debug]
   */

  return {
    /** @type {any} */
    ort,
    detector,
    clearCache: () => globalThis.caches?.delete(CACHE),
    /**
     * Read a receipt image ({w, h, data} RGBA Uint8Array/Uint8ClampedArray).
     * @param {{w: number, h: number, data: Uint8Array|Uint8ClampedArray}} img
     * @param {{debug?: boolean, skip?: ("l4"|"l5")[], onStep?: (step: string) => void}} [opts]
     * @returns {Promise<NotaResult|null>}
     */
    async readImage(img, opts = {}) {
      const t0 = performance.now();
      const skip = new Set(opts?.skip || []);
      opts?.onStep?.("Mendeteksi & membaca teks...");
      const lines = await readReceiptLines(img, {det, rec, ort});
      if (!lines.length) return null;
      opts?.onStep?.("Menyusun item & cek aritmatika...");
      const {items, fields, tagged} = skip.has("l4")
        ? {items: [], fields: {merchant: null, invoice: null, datetime: null, subtotal: null, discount: null, tax: null, total: null, paid: null, change: null}, tagged: lines}
        : await tagAndAssemble(lines, {l4, l4Meta, ort});
      const l5 = skip.has("l5")
        ? {receipt_score: null, checks: {items_sum: null, subtotal_discount: null, paid_change: null}, perlu_dicek: {}}
        : computeL5(fields, items, minReceiptScore);
      return {
        merchant: fields.merchant,
        invoice: fields.invoice,
        datetime: fields.datetime,
        items,
        subtotal: fields.subtotal,
        discount: fields.discount,
        tax: fields.tax,
        total: fields.total,
        paid: fields.paid,
        change: fields.change,
        perlu_dicek: l5.perlu_dicek,
        info: {
          receipt_score: l5.receipt_score,
          checks: l5.checks,
          ms: Math.round(performance.now() - t0),
          versi: VERSION,
        },
        card: img,
        ...(opts?.debug && {debug: {lines: tagged}}),
      };
    },
    async status() {
      if (isNode || !globalThis.caches) return {ready: isNode, bytes: 0};
      const cache = await caches.open(CACHE).catch(() => null);
      if (!cache) return {ready: false, bytes: 0};
      const tracked = [FILES.det, FILES.rec, FILES.l4, FILES.meta, FILES.wasm, FILES.corners];
      let n = 0, totalBytes = 0;
      for (const f of tracked) {
        const hit = await cache.match(assetUrl(modelsDir, f));
        if (hit) { n++; totalBytes += (await hit.blob()).size; }
      }
      return {ready: n === tracked.length, bytes: totalBytes};
    },
    async dispose() {
      const c = await cornersPromise?.catch(() => null);
      await Promise.all([det.release(), rec.release(), l4.release(), c?.release()]);
    },
  };
}
