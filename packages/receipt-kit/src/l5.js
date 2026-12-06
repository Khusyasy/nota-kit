/**
 * Arithmetic and completeness checks for structured receipt output.
 * Mirrors receipt-system/scripts/eval_l5.py.
 */

const SHADOW_OCR_MAP = {O: "0", o: "0", I: "1", l: "1", S: "5", B: "8"};
const SHADOW_ALLOWED_RE = /^[0-9.,OoIlSB]+$/;

function parseMoneyClean(s) {
  if (!s || !/\d/.test(s)) return null;
  if (/[.,]\d{2}$/.test(s) && !/[.,]\d{3}$/.test(s)) {
    const dec = s[s.length - 3];
    const thou = dec === "." ? "," : ".";
    s = s.split(thou).join("").replace(dec, ".");
  } else {
    s = s.replace(/[.,]/g, "");
  }
  const v = Number(s);
  return Number.isFinite(v) ? v : null;
}

/**
 * Parse a printed Indonesian/English money string to a number (or null if unreadable).
 * @param {string|null|undefined} raw
 * @returns {number|null}
 */
export function parseMoney(raw) {
  if (!raw || raw.includes("■") || raw.includes("?")) return null;
  let s = String(raw).trim();
  const neg = s.startsWith("-") || s.endsWith("-") || (s.startsWith("(") && s.endsWith(")"));
  s = s.replace(/^[()\-=\s]+|[()\-=\s]+$/g, "");
  s = s.replace(/^(?:rp\.?|idr)\s*/i, "").replace(/\s*(?:rp\.?|idr)$/i, "");
  s = s.replace(/^[()\-=\s]+|[()\-=\s]+$/g, "");
  let v = parseMoneyClean(s);
  if (v === null && s && SHADOW_ALLOWED_RE.test(s)) {
    const digits = (s.match(/\d/g) || []).length;
    const confs = (s.match(/[OoIlSB]/g) || []).length;
    const hasSep = s.includes(".") || s.includes(",");
    if (digits >= 2 && confs >= 1 && (hasSep || (s.length >= 4 && confs <= 1))) {
      v = parseMoneyClean(s.replace(/[OoIlSB]/g, (c) => SHADOW_OCR_MAP[c]));
    }
  }
  if (v === null) return null;
  return neg ? -v : v;
}

/**
 * Compute arithmetic checks, receipt_score, and perlu_dicek flags.
 * @param {Record<string, string|null>} fields
 * @param {Array<{name: string|null, qty: string|null, unit_price: string|null, discount: string|null, price: string|null}>} items
 * @param {number} [minReceiptScore=0.5]
 */
export function computeL5(fields, items, minReceiptScore = 0.5) {
  const total = parseMoney(fields.total);
  const subtotal = parseMoney(fields.subtotal);
  const paid = parseMoney(fields.paid);
  const change = parseMoney(fields.change);
  const disc = parseMoney(fields.discount);

  const prices = items.map((it) => parseMoney(it.price));
  const itemDiscs = items.map((it) => (it.discount != null ? parseMoney(it.discount) : null)).filter((d) => d != null);
  /** @type {{items_sum: boolean|null, subtotal_discount: boolean|null, paid_change: boolean|null}} */
  const checks = {items_sum: null, subtotal_discount: null, paid_change: null};

  if (items.length && prices.every((p) => p != null) && (subtotal != null || total != null)) {
    const sItems = prices.reduce((a, b) => a + b, 0);
    const sNet = sItems - itemDiscs.reduce((a, b) => a + Math.abs(b), 0);
    const targets = [subtotal, total].filter((t) => t != null);
    const tol = targets.some((t) => Math.abs(t - Math.round(t)) > 1e-4) ? 0.01 : 1.0;
    const ok = targets.some((t) => Math.abs(sItems - t) <= tol || Math.abs(sNet - t) <= tol);
    checks.items_sum = ok;
  }

  if (subtotal != null && total != null && disc != null) {
    const tol = Math.abs(total - Math.round(total)) > 1e-4 ? 0.01 : 1.0;
    checks.subtotal_discount = Math.abs((subtotal - Math.abs(disc)) - total) <= tol;
  }

  if (total != null && paid != null && change != null) {
    const tol = Math.abs(total - Math.round(total)) > 1e-4 ? 0.01 : 1.0;
    checks.paid_change = Math.abs((paid - change) - total) <= tol;
  }

  const active = Object.values(checks).filter((v) => v !== null);
  const receipt_score = active.length ? active.filter(Boolean).length / active.length : null;

  /** @type {Record<string, string[]>} */
  const perlu_dicek = {};
  const flag = (field, code) => {
    (perlu_dicek[field] ??= []).push(code);
  };
  if (total == null) flag("total", "missing_total");
  if (checks.items_sum === false) flag("total", "arithmetic_items_sum");
  if (checks.subtotal_discount === false) flag("total", "arithmetic_subtotal_discount");
  if (checks.paid_change === false) flag("change", "arithmetic_paid_change");
  if (receipt_score != null && receipt_score < minReceiptScore) {
    flag("total", "low_receipt_score");
  }

  return {
    checks,
    receipt_score,
    perlu_dicek,
  };
}
