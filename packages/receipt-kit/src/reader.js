/**
 * On-device receipt OCR: text-box detection, CTC line reading (95 receipt ASCII chars),
 * and baseline deskew + y-overlap row grouping. Pure JS over RGBA {w, h, data} (no DOM).
 */

export const CHARS = "!\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz ";
const LINE_H = 48;
const MAX_W = 480;

function homography(src, dst) {
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i], [u, v] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  for (let c = 0; c < 8; c++) {
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
    if (Math.abs(A[c][c]) < 1e-12) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
    for (let r = 0; r < 8; r++) if (r !== c) {
      const f = A[r][c] / A[c][c];
      for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k];
      b[r] -= f * b[c];
    }
  }
  return [...b.map((v, i) => (Math.abs(A[i][i]) < 1e-12 ? 0 : v / A[i][i])), 1];
}

function resize(src, sw, sh, W, H) {
  const axis = (n, N) => {
    const s = n / N, taps = [];
    for (let i = 0; i < N; i++) {
      if (s > 1) {
        const a = i * s, b = a + s, t = [];
        for (let k = Math.floor(a); k < Math.ceil(b); k++) {
          t.push([Math.min(k, n - 1), (Math.min(b, k + 1) - Math.max(a, k)) / s]);
        }
        taps.push(t);
      } else {
        const x = Math.max((i + 0.5) * s - 0.5, 0), k = Math.min(Math.floor(x), n - 1), f = x - k;
        taps.push([[k, 1 - f], [Math.min(k + 1, n - 1), f]]);
      }
    }
    return taps;
  };
  const tx = axis(sw, W), ty = axis(sh, H), tmp = new Float32Array(W * sh), out = new Float32Array(W * H);
  for (let y = 0; y < sh; y++) for (let x = 0; x < W; x++) {
    let v = 0;
    for (const [k, f] of tx[x]) v += src[y * sw + k] * f;
    tmp[y * W + x] = v;
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let v = 0;
    for (const [k, f] of ty[y]) v += tmp[k * W + x] * f;
    out[y * W + x] = v;
  }
  return out;
}

const channel = ({w, h, data}, c) => Float32Array.from({length: w * h}, (_, i) => data[i * 4 + c]);
const grey = ({w, h, data}) => Float32Array.from({length: w * h},
  (_, i) => 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]);

function minAreaRect(pts) {
  pts = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => {
    const h = [];
    for (const p of list) {
      while (h.length >= 2 && cross(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop();
      h.push(p);
    }
    return h.slice(0, -1);
  };
  const hull = pts.length < 3 ? pts : [...half(pts), ...half(pts.slice().reverse())];
  let best = null;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i], b = hull[(i + 1) % hull.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ux = len ? (b[0] - a[0]) / len : 1, uy = len ? (b[1] - a[1]) / len : 0;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [x, y] of hull) {
      const u = x * ux + y * uy, v = -x * uy + y * ux;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    const area = (u1 - u0) * (v1 - v0);
    if (!best || area < best.area) best = {area, ux, uy, u0, u1, v0, v1};
  }
  const {ux, uy, u0, u1, v0, v1} = best, at = (u, v) => [u * ux - v * uy, u * uy + v * ux];
  return {corners: [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)], w: u1 - u0, h: v1 - v0};
}

function miniBox(corners) {
  const p = corners.slice().sort((a, b) => a[0] - b[0]);
  const [i1, i4] = p[1][1] > p[0][1] ? [0, 1] : [1, 0], [i2, i3] = p[3][1] > p[2][1] ? [2, 3] : [3, 2];
  return [p[i1], p[i2], p[i3], p[i4]];
}

function grow(corners, d) {
  const cx = corners.reduce((s, p) => s + p[0], 0) / 4, cy = corners.reduce((s, p) => s + p[1], 0) / 4;
  const ex = [corners[1][0] - corners[0][0], corners[1][1] - corners[0][1]];
  const ey = [corners[3][0] - corners[0][0], corners[3][1] - corners[0][1]];
  const lx = Math.hypot(...ex) || 1, ly = Math.hypot(...ey) || 1;
  const ux = ex.map((v) => v / lx), uy = ey.map((v) => v / ly), hx = lx / 2 + d, hy = ly / 2 + d;
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) =>
    [cx + sx * hx * ux[0] + sy * hy * uy[0], cy + sx * hx * ux[1] + sy * hy * uy[1]]);
}

export async function findLines(img, det, ort) {
  const {w, h} = img;
  let ratio = Math.min(w, h) < 736 ? 736 / Math.min(w, h) : 1;
  if (Math.max(w * ratio, h * ratio) > 2048) ratio = 2048 / Math.max(w, h);
  const W = Math.max(Math.round(Math.floor(w * ratio) / 32) * 32, 32);
  const H = Math.max(Math.round(Math.floor(h * ratio) / 32) * 32, 32);
  const x = new Float32Array(3 * W * H);
  [2, 1, 0].forEach((c, k) => {
    const r = resize(channel(img, c), w, h, W, H);
    for (let i = 0; i < W * H; i++) x[k * W * H + i] = r[i] / 127.5 - 1;
  });
  const out = await det.run({[det.inputNames[0]]: new ort.Tensor("float32", x, [1, 3, H, W])});
  const prob = out[det.outputNames[0]].data;
  const bit = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let xx = 0; xx < W; xx++) {
    bit[y * W + xx] = prob[y * W + xx] > 0.3 || (xx && prob[y * W + xx - 1] > 0.3) ||
      (y && prob[(y - 1) * W + xx] > 0.3) || (xx && y && prob[(y - 1) * W + xx - 1] > 0.3) ? 1 : 0;
  }
  const seen = new Uint8Array(W * H), boxes = [];
  for (let s = 0; s < W * H; s++) {
    if (!bit[s] || seen[s]) continue;
    const rows = new Map(), stack = [s];
    seen[s] = 1;
    while (stack.length) {
      const p = stack.pop(), px = p % W, py = (p - px) / W, r = rows.get(py);
      if (r) { r[0] = Math.min(r[0], px); r[1] = Math.max(r[1], px); } else rows.set(py, [px, px]);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const qx = px + dx, qy = py + dy, q = qy * W + qx;
        if (qx >= 0 && qy >= 0 && qx < W && qy < H && bit[q] && !seen[q]) { seen[q] = 1; stack.push(q); }
      }
    }
    const pts = [...rows].flatMap(([y, [a, b]]) => [[a, y], [b, y]]);
    const r = minAreaRect(pts);
    if (Math.min(r.w, r.h) < 3) continue;
    const box = miniBox(r.corners);
    const ib = box.map(([px, py]) => [Math.trunc(px), Math.trunc(py)]);
    const bx0 = Math.min(Math.max(Math.floor(Math.min(...box.map((p) => p[0]))), 0), W - 1);
    const bx1 = Math.min(Math.max(Math.ceil(Math.max(...box.map((p) => p[0]))), 0), W - 1);
    const by0 = Math.min(Math.max(Math.floor(Math.min(...box.map((p) => p[1]))), 0), H - 1);
    const by1 = Math.min(Math.max(Math.ceil(Math.max(...box.map((p) => p[1]))), 0), H - 1);
    const inside = (px, py) => {
      let pos = 0, neg = 0;
      for (let i = 0; i < 4; i++) {
        const [ax, ay] = ib[i], [bx, by] = ib[(i + 1) % 4], c = (bx - ax) * (py - ay) - (by - ay) * (px - ax);
        if (c > 0) pos++; else if (c < 0) neg++;
      }
      return !(pos && neg);
    };
    let sum = 0, cnt = 0;
    for (let y = by0; y <= by1; y++) for (let xx = bx0; xx <= bx1; xx++) {
      if (inside(xx, y)) { sum += prob[y * W + xx]; cnt++; }
    }
    if (!cnt || sum / cnt < 0.5) continue;
    const d = r.w * r.h * 1.6 / (2 * (r.w + r.h));
    if (Math.min(r.w, r.h) + 2 * d < 5) continue;
    const big = miniBox(grow(box, d)).map(([px, py]) =>
      [Math.min(Math.max(Math.round(px / W * w), 0), w), Math.min(Math.max(Math.round(py / H * h), 0), h)]);
    const byX = big.slice().sort((a, b) => a[0] - b[0]);
    const [tl, bl] = byX.slice(0, 2).sort((a, b) => a[1] - b[1]);
    const [tr, br] = byX.slice(2).sort((a, b) => a[1] - b[1]);
    const q = [tl, tr, br, bl].map(([px, py]) => [Math.trunc(Math.min(Math.max(px, 0), w - 1)), Math.trunc(Math.min(Math.max(py, 0), h - 1))]);
    if (Math.trunc(Math.hypot(q[0][0] - q[1][0], q[0][1] - q[1][1])) <= 3 ||
        Math.trunc(Math.hypot(q[0][0] - q[3][0], q[0][1] - q[3][1])) <= 3) continue;
    boxes.push(q);
  }
  boxes.sort((a, b) => a[0][1] - b[0][1]);
  return boxes;
}

function lineInput(g, cw, ch, b) {
  const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  const w = Math.trunc(Math.max(dist(b[0], b[1]), dist(b[3], b[2])));
  const h = Math.trunc(Math.max(dist(b[0], b[3]), dist(b[1], b[2])));
  if (w < 4 || h < 4) return null;
  const Hm = homography([[0, 0], [w, 0], [w, h], [0, h]], b), crop = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const z = Hm[6] * x + Hm[7] * y + Hm[8], sx = (Hm[0] * x + Hm[1] * y + Hm[2]) / z, sy = (Hm[3] * x + Hm[4] * y + Hm[5]) / z;
    const x0 = Math.floor(sx), y0 = Math.floor(sy), fx = sx - x0, fy = sy - y0;
    const at = (xx, yy) => g[Math.min(Math.max(yy, 0), ch - 1) * cw + Math.min(Math.max(xx, 0), cw - 1)];
    crop[y * w + x] = (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
  }
  const W = Math.min(Math.max(Math.round(w * (LINE_H / Math.max(1, h))), 8), MAX_W);
  const r = resize(crop, w, h, W, LINE_H), x = new Float32Array(3 * W * LINE_H);
  for (let i = 0; i < W * LINE_H; i++) x[i] = x[W * LINE_H + i] = x[2 * W * LINE_H + i] = Math.round(r[i]) / 127.5 - 1;
  return [x, W];
}

function decodeCTC(logp, T, C) {
  let out = "", prev = 0, conf = 1;
  for (let t = 0; t < T; t++) {
    let k = 0;
    for (let c = 1; c < C; c++) if (logp[t * C + c] > logp[t * C + k]) k = c;
    const p = Math.exp(logp[t * C + k]);
    if (k !== prev && k !== 0) {
      out += CHARS[k - 1];
      conf = Math.min(conf, p);
    }
    prev = k;
  }
  return [out.trim(), conf];
}

export function deskewQuads(quads) {
  const angles = [];
  for (const q of quads) {
    const dx = q[1][0] - q[0][0], dy = q[1][1] - q[0][1];
    const w = Math.hypot(dx, dy), h = Math.hypot(q[3][0] - q[0][0], q[3][1] - q[0][1]);
    if (w >= Math.max(20, 1.8 * h)) {
      const a = Math.atan2(dy, dx);
      if (Math.abs(a) <= (25 * Math.PI) / 180) angles.push(a);
    }
  }
  angles.sort((a, b) => a - b);
  const ang = angles.length >= 3 ? angles[Math.floor(angles.length / 2)] : 0;
  const c = Math.cos(-ang), s = Math.sin(-ang);
  return quads.map((q) => {
    const xs = q.map((p) => p[0] * c - p[1] * s);
    const ys = q.map((p) => p[0] * s + p[1] * c);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  });
}

export function groupRows(lines) {
  const order = lines.map((_, i) => i).sort((a, b) =>
    (lines[a].box[1] + lines[a].box[3]) / 2 - (lines[b].box[1] + lines[b].box[3]) / 2);
  const rows = [];
  let cur = null;
  for (const i of order) {
    const [y0, y1] = [lines[i].box[1], lines[i].box[3]];
    if (cur) {
      const ov = Math.min(y1, cur[1]) - Math.max(y0, cur[0]);
      if (ov >= 0.5 * Math.min(y1 - y0, cur[1] - cur[0])) {
        const last = rows[rows.length - 1];
        last.push(i);
        cur = [
          last.reduce((s, m) => s + lines[m].box[1], 0) / last.length,
          last.reduce((s, m) => s + lines[m].box[3], 0) / last.length,
        ];
        continue;
      }
    }
    cur = [y0, y1];
    rows.push([i]);
  }
  const out = [];
  rows.forEach((idxs, r) => {
    idxs.sort((a, b) => lines[a].box[0] - lines[b].box[0]);
    for (const i of idxs) out.push({...lines[i], row: r});
  });
  return out;
}

/**
 * Detect, read, and group lines on an RGBA image {w, h, data}.
 */
export async function readReceiptLines(img, {det, rec, ort}) {
  const quads = await findLines(img, det, ort);
  if (!quads.length) return [];
  const g = grey(img);
  const boxes = deskewQuads(quads);
  const raw = [];
  for (let i = 0; i < quads.length; i++) {
    const inp = lineInput(g, img.w, img.h, quads[i]);
    if (!inp) continue;
    const [x, W] = inp;
    const out = await rec.run({[rec.inputNames[0]]: new ort.Tensor("float32", x, [1, 3, LINE_H, W])});
    const y = out[rec.outputNames[0]];
    const [text, conf] = decodeCTC(y.data, y.dims[1], y.dims[2]);
    if (text) raw.push({text, conf, box: boxes[i]});
  }
  return groupRows(raw);
}
