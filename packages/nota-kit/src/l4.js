/**
 * On-device receipt structure tagger (ONNX), item assembler, and field assembler.
 * Mirrors receipt-system/scripts/bench_l4.py, gold_layers.py, and e2e_fields.py.
 */
import {computeL5, parseMoney} from "./l5.js";

const NB_C = 4096;
const NB_W = 2048;

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[i] = c >>> 0;
  }
  return t;
})();

const ENC = new TextEncoder();
function crc32(str) {
  const bytes = ENC.encode(str);
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

const TYPE_RULES = [
  ["time", /^\d{1,2}:\d{2}(:\d{2})?$/],
  ["date", /^(\d{1,4}[-/.]\d{1,2}[-/.]\d{2,4}|\d{1,2}[ -]?(jan|feb|mar|apr|mei|may|jun|jul|agu|aug|sep|okt|oct|nov|des|dec)[a-z]*[ -]?\d{2,4})$/i],
  ["percent", /^\(?-?\d+([.,]\d+)?%\)?$/],
  ["money", /^-?\d{1,3}([.,]\d{3})+-?$/],
  ["number", /^-?\d+([.,]\d+)?-?$/],
  ["digits", /^\d{7,}$/],
  ["code", /^(?=.*\d)(?=.*[A-Za-z]).+$/],
  ["word", /^(?!.*\d)(?=.*[A-Za-z]).+$/],
  ["punct", /^[^\w]+$/],
];
const TYPES = [...TYPE_RULES.map(([n]) => n), "other"];

/**
 * Classify a single whitespace token into a lexical type.
 * @param {string} t
 */
export function tokenType(t) {
  if (/^\d{7,}$/.test(t)) return "digits";
  for (const [name, rx] of TYPE_RULES) if (rx.test(t)) return name;
  return "other";
}

const foldDigits = (s) => s.toLowerCase().replace(/\d/g, "0");

function charGrams(t) {
  const s = `^${foldDigits(t)}$`;
  const out = [];
  for (const n of [2, 3, 4]) {
    for (let i = 0; i <= s.length - n; i++) out.push(crc32(s.slice(i, i + n)) % NB_C);
  }
  return out.length ? out : [0];
}

function wordHashes(t) {
  const ws = foldDigits(t).match(/[a-z0-9]+/g) || [];
  return ws.length ? ws.map((w) => crc32(w) % NB_W) : [0];
}

function lineDenseFeats(L) {
  const nL = Math.max(1, L.length);
  const rowsOrdered = [...new Set(L.map((l) => l.row))].sort((a, b) => a - b);
  const r2idx = new Map(rowsOrdered.map((r, i) => [r, i]));
  const nR = Math.max(1, rowsOrdered.length);
  const rowLines = new Map();
  L.forEach((l, k) => {
    if (!rowLines.has(l.row)) rowLines.set(l.row, []);
    rowLines.get(l.row).push(k);
  });

  const rows = L.map((l, k) => {
    const t = l.text;
    const ty = (l.types && l.types.length) ? l.types : t.trim().split(/\s+/).filter(Boolean).map(tokenType);
    const cnt = TYPES.map((nm) => ty.filter((x) => x === nm).length);
    const rl = rowLines.get(l.row);
    const posL = rl.indexOf(k);
    const posR = rl.length - 1 - posL;
    const rMoney = rl.filter((m) => (L[m].types || []).includes("money")).length;
    const hasMoney = ty.includes("money") ? 1 : 0;
    const digits = (t.match(/\d/g) || []).length;
    const letters = (t.match(/[A-Za-z]/g) || []).length;
    const uppers = (t.match(/[A-Z]/g) || []).length;
    const ln = Math.max(1, t.length);
    const low = t.toLowerCase();
    const tr = t.trim();
    return [
      ...cnt,
      ty.length / 8,
      t.length / 40,
      k / nL,
      r2idx.get(l.row) / nR,
      posL === 0 ? 1 : 0,
      posR === 0 ? 1 : 0,
      posL / 4,
      posR / 4,
      rl.length / 4,
      rMoney / 3,
      (hasMoney && posR === 0) ? 1 : 0,
      digits / ln,
      letters / ln,
      uppers / Math.max(1, letters),
      /\b(rp|idr)\b/.test(low) ? 1 : 0,
      (t.includes("@") || /\d\s*[xX×]\s*\d/.test(t)) ? 1 : 0,
      (tr.startsWith("-") || tr.endsWith("-") || (tr.startsWith("(") && tr.endsWith(")"))) ? 1 : 0,
      (t.includes(":") || t.includes("=")) ? 1 : 0,
      /\b(total|subtotal|sub total|tunai|cash|kembali|change|disc|diskon|hemat|potongan|ppn|dpp|pajak|tax|nota|trx|inv|no\.?|item|qty|pcs)\b/.test(low) ? 1 : 0,
    ];
  });
  const nf = rows[0].length;
  const flat = new Float32Array(L.length * nf);
  rows.forEach((r, i) => flat.set(r, i * nf));
  return {flat, nf};
}

function padBag(lists) {
  const T = lists.length;
  const K = Math.max(1, ...lists.map((a) => a.length));
  const ids = new BigInt64Array(T * K);
  const mask = new Float32Array(T * K);
  for (let t = 0; t < T; t++) {
    for (let k = 0; k < lists[t].length; k++) {
      ids[t * K + k] = BigInt(lists[t][k]);
      mask[t * K + k] = 1.0;
    }
  }
  return {ids, mask, T, K};
}

const QTY_UNIT_RE = /(?<!\d)(\d+(?:[.,]\d+)?)\s*(?:[xX×*]|(?:pcs|pc|psc|buah|btl|bks|kg|gr|g|ltr|ml|pack|kotak|box|set|unit)\b\s*(?:[xX×*@])?)\s*@?\s*(?:rp\.?\s*)?(\d+(?:[.,]\d+)*)/i;
const QTY_AT_RE = /(?<!\d)(\d+(?:[.,]\d+)?)\s+@\s*(?:rp\.?\s*)?(\d+(?:[.,]\d+)*)/i;
const QTY_ONLY_RE = /^[-(]?(\d+(?:[.,]\d+)?)(?:[xX×]|pcs|pc|psc|buah|btl|bks|kg|gr|g|ltr|ml|pack|set|unit)?$/i;
const DISC_RE = /(\(\d+(?:[.,]\d+)*\)|-\d+(?:[.,]\d+)*|\d+(?:[.,]\d+)*-)/g;
const MONEY_RE = /^-?(?:\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{2})?|\d+(?:[.,]\d{1,2})?)-?$/;

function cleanNumTok(tok) {
  let t = tok.trim().replace(/^(?:rp\.?|[@*])/i, "").replace(/[=:]+$/, "");
  if (t.endsWith(",-") || t.endsWith(".-")) t = t.slice(0, -2);
  if (t.endsWith(".") && !/\.\d+$/.test(t.slice(0, -1))) t = t.slice(0, -1);
  return t;
}

function numtok(text, kinds = ["money", "number"]) {
  const found = [];
  for (const raw of text.trim().split(/\s+/)) {
    const ct = cleanNumTok(raw);
    if (!ct) continue;
    const ty = tokenType(ct);
    if (kinds.includes(ty) || (kinds.includes("money") && MONEY_RE.test(ct) && (ct.includes(",") || ct.includes(".")))) {
      found.push(ct);
    }
  }
  return found.length ? found[found.length - 1] : null;
}

function extractDiscount(text, allowPlain = false) {
  const m = text.match(DISC_RE);
  if (m && m.length) return m[m.length - 1];
  if (allowPlain) {
    const toks = text.trim().split(/\s+/).reverse();
    for (const raw of toks) {
      const ct = cleanNumTok(raw);
      if (ct && MONEY_RE.test(ct)) return ct;
    }
  }
  return null;
}

export function assembleItems(L, roles, starts) {
  const items = [];
  let cur = null, pending = false;
  for (let i = 0; i < L.length; i++) {
    const l = L[i], r = roles[i], st = starts[i];
    if (!r.startsWith("item.")) { pending = false; continue; }
    if (r === "item.note") { if (st) pending = true; continue; }
    if (!cur || pending || (st && ["item.name", "item.code", "item.qty", "item.price", "item.unit_price", "item.discount"].includes(r))) {
      cur = {name: [], qty: null, unit_price: null, discount: null, price: null};
      items.push(cur);
      pending = false;
    }
    if (r === "item.name") cur.name.push(l.text);
    else if (r === "item.qty") {
      const m = l.text.match(QTY_UNIT_RE) || l.text.match(QTY_AT_RE);
      if (m) {
        if (cur.qty == null) cur.qty = m[1];
        if (cur.unit_price == null) cur.unit_price = m[2].replace(/\.+$/, "");
      } else {
        if (cur.qty == null) {
          for (const tok of l.text.trim().split(/\s+/)) {
            const mq = tok.match(QTY_ONLY_RE);
            if (mq) { cur.qty = mq[1]; break; }
          }
        }
        if (cur.unit_price == null) {
          const up = numtok(l.text, ["money"]);
          if (up) cur.unit_price = up;
        }
      }
      if (cur.discount == null) {
        const dv = extractDiscount(l.text, false);
        if (dv && /-\d|\(\d|\d-/.test(dv)) cur.discount = dv;
      }
    } else if (r === "item.unit_price") {
      const up = numtok(l.text);
      if (up) cur.unit_price = up;
    } else if (r === "item.discount") {
      const dv = extractDiscount(l.text, true);
      if (dv) cur.discount = dv;
    } else if (r === "item.price") {
      const pv = numtok(l.text);
      if (pv != null) {
        if (cur.price != null && cur.unit_price == null) cur.unit_price = cur.price;
        cur.price = pv;
      }
    }
  }
  return items.map((it) => ({
    name: it.name.join(" ").trim() || null,
    qty: it.qty,
    unit_price: it.unit_price,
    discount: it.discount,
    price: it.price,
  }));
}

const _DATE_PAT = /(?<!\d)(?:\d{1,2}\s+(?:jan|feb|mar|apr|mei|may|jun|jul|agu|aug|sep|okt|oct|nov|des|dec)[a-z!|]*\s+\d{2,4}|\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}|\d{1,2}[- ]?(?:jan|feb|mar|apr|mei|may|jun|jul|agu|aug|sep|okt|oct|nov|des|dec)[a-z!|]*[- ]?\d{2,4})(?!\d)/i;
const _TIME_PAT = /(?<!\d)(\d{1,2}:\d{2}(?::\d{2})?)(?!\d)/;
const _TIME_FULL_PAT = /^\d{1,2}:\d{2}(?::\d{2})?$/;

function extractDatetime(dtLines) {
  if (!dtLines.length) return null;
  let bestPair = null;
  let firstD = null;
  let firstT = null;
  for (const l of dtLines) {
    const txt = l.text;
    const md = _DATE_PAT.exec(txt);
    const mt = _TIME_PAT.exec(txt);
    const dStr = md ? md[0].replace(/^[\[\](),]+|[\[\](),]+$/g, "") : null;
    const tStr = mt ? mt[1] : null;
    if (dStr && firstD === null) firstD = dStr;
    if (tStr && firstT === null) firstT = tStr;
    if (dStr && tStr) {
      if (bestPair === null || tStr.length > bestPair[1].length) bestPair = [dStr, tStr];
    }
  }
  if (bestPair) return `${bestPair[0]} ${bestPair[1]}`;
  if (firstD !== null && firstT !== null) return `${firstD} ${firstT}`;
  if (firstD !== null) return firstD;
  if (firstT !== null) return firstT;
  return null;
}

function shadowNumtok(text) {
  const nt = numtok(text);
  if (nt != null) return nt;
  const toks = text.trim().split(/\s+/).reverse();
  for (const raw of toks) {
    const ct = cleanNumTok(raw);
    if (ct && parseMoney(ct) != null) return raw;
  }
  return null;
}

export function assembleFields(L, roles, locked = {}) {
  const pick = (r) => L.filter((_, i) => roles[i] === r);
  const out = {};
  for (const [k, r] of [
    ["total", "total.value"],
    ["paid", "payment.amount"],
    ["change", "change.value"],
    ["subtotal", "subtotal.value"],
    ["discount", "discount.value"],
    ["tax", "tax"],
  ]) {
    if (k in locked) { out[k] = locked[k]; continue; }
    const vs = (k === "tax" ? [...pick("tax"), ...pick("tax.value")] : pick(r)).map((l) => shadowNumtok(l.text)).filter(Boolean);
    out[k] = vs.length ? vs[0] : null;
  }
  const m = pick("merchant");
  if (m.length) {
    const best = m.reduce((a, b) => ((b._roleProb ?? b.conf ?? 0) > (a._roleProb ?? a.conf ?? 0) ? b : a));
    out.merchant = best.text;
  } else {
    out.merchant = null;
  }
  out.datetime = extractDatetime([...pick("datetime"), ...pick("datetime.date"), ...pick("datetime.time")]);
  const inv = pick("invoice");
  const cand = [];
  for (const l of inv) {
    for (const rawT of l.text.trim().split(/\s+/)) {
      const t = rawT.replace(/^[:=#]+/, "").replace(/[.,;]+$/, "");
      if (/\d/.test(t) && !_TIME_FULL_PAT.test(t)) cand.push(t);
    }
  }
  out.invoice = cand.length ? cand.reduce((a, b) => (b.length > a.length ? b : a)) : null;
  return out;
}

const _HEADER_BLOCK_RE = /(?:(?:^|\b)(?:08\d{2,}|(?:\+?62|02\d)[\s-]?\d{3,})|\b(?:telp|telepon|hp|wa|whatsapp|npwp|jl\.?|jalan|rt\.?\s*\d|rw\.?\s*\d|kel\.?|kec\.?|blok)\b|www\.|https?:\/\/|\S+@\S+|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}|\d{1,2}:\d{2})/i;
const _UNIT_ATTACHED_RE = /^\d+(?:[.,]\d+)?(?:ml|g|gr|gram|kg|l|ltr|pcs|pc|in1|s|mm|cm|oz|pack|btl|bks|sch|box)$/i;
const _UNIT_WORD_RE = /^(?:ml|g|gr|gram|kg|l|ltr|pcs|pc|in1|s|mm|cm|oz|pack|btl|bks|sch|box)$/i;
const _MONEY_TOK_RE = /^(?:rp\.?)?(?:\(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{2})?\)|-?\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{2})?-?)$/i;
const _RP_RE = /^rp\.?$/i;
const _QTY_TOK_RE = /^(\d{1,3}(?:[.,]\d{1,2})?)[xX×*]?$/;
const _X_SEP_RE = /^[xX×*@]$/;

const isMoneyTok = (tok) => _MONEY_TOK_RE.test(tok);
function isQtyTok(tok) {
  if (_UNIT_ATTACHED_RE.test(tok)) return false;
  const m = _QTY_TOK_RE.exec(tok);
  if (!m) return false;
  const v = parseFloat(m[1].replace(",", "."));
  return Number.isFinite(v) && v <= 999;
}

function sliceLine(orig, text, cStart, cEnd, totalLen) {
  const out = {...orig, text, types: text.trim().split(/\s+/).filter(Boolean).map(tokenType)};
  if (Array.isArray(orig.box) && orig.box.length === 4 && totalLen > 0) {
    const [x0, y0, x1, y1] = orig.box;
    const w = x1 - x0;
    out.box = [
      Math.round((x0 + w * (cStart / totalLen)) * 100) / 100,
      y0,
      Math.round((x0 + w * (cEnd / totalLen)) * 100) / 100,
      y1,
    ];
  }
  return out;
}

function splitOneBox(line) {
  const text = line.text || "";
  if (_HEADER_BLOCK_RE.test(text)) return [line];
  const spans = [...text.matchAll(/\S+/g)].map((m) => [m[0], m.index, m.index + m[0].length]);
  if (spans.length < 2) return [line];
  const toks = spans.map((s) => s[0]);
  const L = text.length;

  const groups = [];
  for (let i = 0; i < spans.length;) {
    if (_RP_RE.test(toks[i]) && i + 1 < spans.length && isMoneyTok(toks[i + 1])) {
      groups.push(["money", i, i + 1]);
      i += 2;
    } else if (isMoneyTok(toks[i])) {
      groups.push(["money", i, i]);
      i += 1;
    } else {
      groups.push(["other", i, i]);
      i += 1;
    }
  }
  if (groups.length < 2 || groups[groups.length - 1][0] !== "money") return [line];

  const sliceRange = (a, b) => sliceLine(line, text.slice(spans[a][1], spans[b][2]), spans[a][1], spans[b][2], L);

  if (groups.length >= 2 && groups[groups.length - 2][0] === "money") {
    const pG = groups[groups.length - 1];
    const upG = groups[groups.length - 2];
    const cut = upG[1];
    let qStart = null;
    if (cut >= 2 && _X_SEP_RE.test(toks[cut - 1]) && isQtyTok(toks[cut - 2])) qStart = cut - 2;
    else if (cut >= 1 && isQtyTok(toks[cut - 1]) && !(cut >= 2 && _UNIT_WORD_RE.test(toks[cut - 1]))) qStart = cut - 1;
    const parts = [];
    if (qStart !== null) {
      if (qStart > 0) parts.push([0, qStart - 1]);
      parts.push([qStart, cut - 1]);
    } else if (cut > 0) {
      parts.push([0, cut - 1]);
    }
    parts.push([upG[1], upG[2]], [pG[1], pG[2]]);
    return parts.map(([a, b]) => sliceRange(a, b));
  }

  const pG = groups[groups.length - 1];
  const cut = pG[1];
  if (cut >= 3 && _X_SEP_RE.test(toks[cut - 2]) && isQtyTok(toks[cut - 3]) && /^\d/.test(toks[cut - 1]) && !_UNIT_ATTACHED_RE.test(toks[cut - 1])) {
    const qStart = cut - 3;
    const parts = [];
    if (qStart > 0) parts.push([0, qStart - 1]);
    parts.push([qStart, cut - 1], [pG[1], pG[2]]);
    return parts.map(([a, b]) => sliceRange(a, b));
  }
  if (cut >= 3 && isQtyTok(toks[cut - 1]) && !_UNIT_ATTACHED_RE.test(toks[cut - 2])) {
    return [[0, cut - 2], [cut - 1, cut - 1], [pG[1], pG[2]]].map(([a, b]) => sliceRange(a, b));
  }
  return [[0, cut - 1], [pG[1], pG[2]]].map(([a, b]) => sliceRange(a, b));
}

/**
 * Split fused multi-token OCR boxes (e.g. item name + qty + price) before L4a tagging,
 * interpolating x0/x1 proportionally and blocking product-unit and header/contact patterns.
 */
export function splitMergedBoxes(lines) {
  const out = [];
  for (const l of lines) out.push(...splitOneBox(l));
  return out.map((l, i) => ({...l, n: i + 1}));
}

/**
 * Tag grouped receipt lines with the ONNX structure model and assemble items and fields.
 */
export async function tagAndAssemble(lines, {l4, l4Meta, ort}) {
  if (!lines.length) return {items: [], fields: assembleFields([], []), tagged: []};
  const typed = splitMergedBoxes(lines).map((l) => ({...l, types: l.text.trim().split(/\s+/).filter(Boolean).map(tokenType)}));
  const {flat, nf} = lineDenseFeats(typed);
  const cg = padBag(typed.map((l) => charGrams(l.text)));
  const wg = padBag(typed.map((l) => wordHashes(l.text)));

  const out = await l4.run({
    cg_ids: new ort.Tensor("int64", cg.ids, [1, cg.T, cg.K]),
    cg_mask: new ort.Tensor("float32", cg.mask, [1, cg.T, cg.K]),
    wg_ids: new ort.Tensor("int64", wg.ids, [1, wg.T, wg.K]),
    wg_mask: new ort.Tensor("float32", wg.mask, [1, wg.T, wg.K]),
    feat: new ort.Tensor("float32", flat, [1, typed.length, nf]),
  });

  const roleData = out.role_logits.data;
  const startData = out.start_logits.data;
  const C = l4Meta.labels.length;
  const roles = [];
  const starts = [];
  const probs = [];
  for (let i = 0; i < typed.length; i++) {
    let best = 0, maxLogit = roleData[i * C];
    for (let c = 1; c < C; c++) {
      if (roleData[i * C + c] > maxLogit) { maxLogit = roleData[i * C + c]; best = c; }
    }
    const rowProbs = new Float32Array(C);
    let expSum = 0;
    for (let c = 0; c < C; c++) {
      const e = Math.exp(roleData[i * C + c] - maxLogit);
      rowProbs[c] = e;
      expSum += e;
    }
    for (let c = 0; c < C; c++) rowProbs[c] /= expSum;
    typed[i]._roleProb = rowProbs[best];
    probs.push(rowProbs);
    roles.push(l4Meta.labels[best]);
    starts.push(startData[i] > 0);
  }
  const post = postprocessRoles(typed, roles, starts);
  const reranked = rerankWithL5(typed, post.roles, post.starts, probs, l4Meta.labels);
  return {
    items: reranked.items,
    fields: reranked.fields,
    tagged: typed.map((l, i) => ({text: l.text, row: l.row, conf: l.conf, role: reranked.roles[i], start: reranked.starts[i]})),
  };
}

const FOOTER_LABEL_RES = [
  /^total item\b/i,
  /^total disc/i,
  /^jumlah item\b/i,
  /^ol payment\b/i,
  /^cara bayar\b/i,
  /^bayar online\b/i,
  /^kartu (kredit|debit)\b/i,
  /^powered by\b/i,
  /^-?\s*qris\s*$/i,
  /^member\b/i,
  /^kritik/i,
  /^(pengirim|penerima|referensi|no\.?\s*order)\b/i,
  /^(terima kasih|thank you|lunas)\b/i,
  /^whatsapp\b/i,
  /^alamat\s*:/i,
  /^tgl\.?\s*kirim\b/i,
];
const TOTAL_BELANJA_RE = /^(grand total|total belanja|total bayar)\b/i;

/**
 * Suppress phantom items on footer and summary rows, and remap the amount on
 * a "Total Belanja" row to total.value. The structure model tags these rows
 * as items on real Indonesian layouts (for example "Total Item 0 65,500",
 * "OL Payment 65,000", "- QRIS 65,000"). Pure function, no ONNX needed.
 */
export function postprocessRoles(lines, roles, starts) {
  const outRoles = [...roles];
  const outStarts = [...starts];
  const rows = new Map();
  lines.forEach((l, i) => {
    const r = l.row ?? i;
    if (!rows.has(r)) rows.set(r, []);
    rows.get(r).push(i);
  });
  for (const idxs of rows.values()) {
    const texts = idxs.map((i) => lines[i].text.trim());
    const isTotal = texts.some((t) => TOTAL_BELANJA_RE.test(t));
    const isFooter = texts.some((t) => FOOTER_LABEL_RES.some((re) => re.test(t)));
    if (isTotal) {
      for (const i of idxs) {
        if (outRoles[i] === "item.price" || outRoles[i] === "item.unit_price") {
          outRoles[i] = "total.value";
          outStarts[i] = false;
        } else if (outRoles[i].startsWith("item.")) {
          outRoles[i] = "other";
          outStarts[i] = false;
        }
      }
    } else if (isFooter) {
      for (const i of idxs) {
        if (outRoles[i].startsWith("item.")) {
          outRoles[i] = "other";
          outStarts[i] = false;
        }
      }
    }
  }
  return {roles: outRoles, starts: outStarts};
}

const SUMMARY_ROLE_MAP = {
  total: "total.value",
  subtotal: "subtotal.value",
  paid: "payment.amount",
  change: "change.value",
  discount: "discount.value",
};

const _tol = (v) => (Math.abs(v - Math.round(v)) > 1e-4 ? 0.01 : 1.0);

/**
 * Re-rank summary field candidates using L4a log-prob, L5 arithmetic consistency, and vertical position prior.
 * @param {Array<{text: string, row?: number}>} lines
 * @param {string[]} roles
 * @param {boolean[]} starts
 * @param {Array<Float32Array|number[]>} probs
 * @param {string[]} labels
 * @param {number} [topK=4]
 * @param {number} [minProb=0.08]
 */
export function rerankWithL5(lines, roles, starts, probs, labels, topK = 4, minProb = 0.08) {
  if (!lines.length) {
    return {roles: [...roles], starts: [...starts], fields: assembleFields(lines, roles), items: assembleItems(lines, roles, starts)};
  }
  const l2i = new Map(labels.map((l, i) => [l, i]));
  const rowsOrdered = [...new Set(lines.map((l, i) => l.row ?? i))].sort((a, b) => a - b);
  const r2idx = new Map(rowsOrdered.map((r, i) => [r, i]));
  const nRows = rowsOrdered.length;

  const newRoles = [...roles];
  const newStarts = [...starts];
  const locked = {};

  const pools = {};
  for (const [fk, rname] of Object.entries(SUMMARY_ROLE_MAP)) {
    const cIdx = l2i.get(rname);
    if (cIdx === undefined) { pools[fk] = []; continue; }
    const cands = [];
    const seen = new Set();
    for (let i = 0; i < lines.length; i++) {
      if (newRoles[i] === rname) {
        const nt = shadowNumtok(lines[i].text);
        const val = nt != null ? parseMoney(nt) : null;
        if (val !== null && (val > 0 || ((fk === "change" || fk === "discount") && val >= 0))) {
          const rIdx = r2idx.get(lines[i].row ?? i);
          const rowRel = rIdx / Math.max(1, nRows - 1);
          if (nRows >= 8 && rowRel < 0.25) continue;
          cands.push({idx: i, row: rIdx, rowRel, tok: nt, val, prob: Number(probs[i][cIdx]), argmax: true});
          seen.add(i);
        }
      }
    }
    const scoredAll = [];
    for (let i = 0; i < lines.length; i++) {
      if (seen.has(i)) continue;
      const p = Number(probs[i][cIdx]);
      if (p < minProb) continue;
      const rIdx = r2idx.get(lines[i].row ?? i);
      const rowRel = rIdx / Math.max(1, nRows - 1);
      if (nRows >= 8 && rowRel < 0.25) continue;
      const nt = shadowNumtok(lines[i].text);
      const val = nt != null ? parseMoney(nt) : null;
      if (val !== null && (val > 0 || ((fk === "change" || fk === "discount") && val >= 0))) {
        scoredAll.push({idx: i, row: rIdx, rowRel, tok: nt, val, prob: p, argmax: false});
      }
    }
    scoredAll.sort((a, b) => b.prob - a.prob);
    cands.push(...scoredAll.slice(0, topK));
    pools[fk] = cands;
  }

  const itemsExcludingRows = (exclRows) => {
    if (!exclRows.size) return assembleItems(lines, newRoles, newStarts);
    const mRoles = [...newRoles];
    const mStarts = [...newStarts];
    for (let i = 0; i < lines.length; i++) {
      if (exclRows.has(r2idx.get(lines[i].row ?? i)) && mRoles[i].startsWith("item.")) {
        mRoles[i] = "other";
        mStarts[i] = false;
      }
    }
    return assembleItems(lines, mRoles, mStarts);
  };

  const applyAssignment = (assign) => {
    for (const [fk, cand] of Object.entries(assign)) {
      const rname = SUMMARY_ROLE_MAP[fk];
      const ci = cand.idx;
      const crow = r2idx.get(lines[ci].row ?? ci);
      if (newRoles[ci].startsWith("item.")) {
        for (let i = 0; i < lines.length; i++) {
          if (i !== ci && r2idx.get(lines[i].row ?? i) === crow && newRoles[i].startsWith("item.")) {
            newRoles[i] = "other";
            newStarts[i] = false;
          }
        }
      }
      newRoles[ci] = rname;
      newStarts[ci] = false;
      locked[fk] = cand.tok;
    }
  };

  const baseFields = assembleFields(lines, newRoles, locked);
  const baseItems = assembleItems(lines, newRoles, newStarts);
  const baseL5 = computeL5(baseFields, baseItems);
  const baseClean = baseL5.receipt_score !== null && baseL5.receipt_score >= 0.5 && !Object.values(baseL5.checks).includes(false);

  if (!baseClean) {
    let bestTriple = null;
    for (const t of pools.total) {
      if (baseFields.total != null && !t.argmax && !(baseL5.checks.paid_change === false && t.prob >= 0.25)) continue;
      for (const p of pools.paid) {
        if (p.idx === t.idx || p.val < t.val || t.row > p.row + 1) continue;
        if (baseFields.paid != null && !p.argmax && !(baseL5.checks.paid_change === false && p.prob >= 0.25)) continue;
        for (const c of pools.change) {
          if (c.idx === t.idx || c.idx === p.idx || p.row > c.row + 1) continue;
          if (Math.abs((p.val - c.val) - t.val) <= _tol(t.val)) {
            const gmean = Math.cbrt(t.prob * p.prob * c.prob);
            if (gmean < 0.14) continue;
            if (baseL5.checks.paid_change === false && gmean < 0.25) continue;
            const sc = Math.log(Math.max(1e-6, t.prob)) + Math.log(Math.max(1e-6, p.prob)) + Math.log(Math.max(1e-6, c.prob))
              + 0.25 * (t.rowRel + p.rowRel + c.rowRel) + 0.4 * (Number(t.argmax) + Number(p.argmax) + Number(c.argmax));
            if (!bestTriple || sc > bestTriple.sc) bestTriple = {sc, assign: {total: t, paid: p, change: c}};
          }
        }
      }
    }
    if (bestTriple) applyAssignment(bestTriple.assign);

    let curFields = assembleFields(lines, newRoles, locked);
    if (curFields.total == null) {
      let bestTot = null;
      for (const t of pools.total) {
        const itEx = itemsExcludingRows(new Set([t.row]));
        if (!itEx.length) continue;
        const prices = itEx.map((it) => parseMoney(it.price));
        if (prices.some((pr) => pr === null)) continue;
        if (itEx.length === 1 && t.prob < 0.20) continue;
        const sItems = prices.reduce((a, b) => a + b, 0);
        const itemDiscs = itEx.map((it) => (it.discount != null ? parseMoney(it.discount) : null)).filter((d) => d !== null);
        const sNet = sItems - itemDiscs.reduce((a, b) => a + Math.abs(b), 0);
        if (Math.abs(sItems - t.val) <= _tol(t.val) || Math.abs(sNet - t.val) <= _tol(t.val)) {
          const sc = Math.log(Math.max(1e-6, t.prob)) + 0.3 * t.rowRel + 0.4 * Number(t.argmax);
          if (!bestTot || sc > bestTot.sc) bestTot = {sc, cand: t};
        }
      }
      if (bestTot) applyAssignment({total: bestTot.cand});
    }

    curFields = assembleFields(lines, newRoles, locked);
    const curL5 = computeL5(curFields, assembleItems(lines, newRoles, newStarts));
    if (curL5.checks.subtotal_discount !== true) {
      let bestSd = null;
      for (const s of pools.subtotal) {
        for (const d of pools.discount) {
          if (d.idx === s.idx) continue;
          for (const t of pools.total) {
            if (t.idx === s.idx || t.idx === d.idx || s.row > t.row) continue;
            if (curFields.total != null && !t.argmax) continue;
            if (Math.abs((s.val - Math.abs(d.val)) - t.val) <= _tol(t.val)) {
              const gmean = Math.cbrt(s.prob * d.prob * t.prob);
              if (gmean < 0.16) continue;
              const sc = Math.log(Math.max(1e-6, s.prob)) + Math.log(Math.max(1e-6, d.prob)) + Math.log(Math.max(1e-6, t.prob))
                + 0.25 * (s.rowRel + d.rowRel + t.rowRel);
              if (!bestSd || sc > bestSd.sc) bestSd = {sc, assign: {subtotal: s, discount: d, total: t}};
            }
          }
        }
      }
      if (bestSd) applyAssignment(bestSd.assign);
    }

    curFields = assembleFields(lines, newRoles, locked);
    if (curFields.total == null && pools.total.length) {
      const topT = pools.total.reduce((a, b) => (b.prob > a.prob ? b : a));
      if (topT.prob >= 0.28 && (nRows < 8 || topT.rowRel >= 0.35)) applyAssignment({total: topT});
    }
  }

  return {
    roles: newRoles,
    starts: newStarts,
    fields: assembleFields(lines, newRoles, locked),
    items: assembleItems(lines, newRoles, newStarts),
  };
}
