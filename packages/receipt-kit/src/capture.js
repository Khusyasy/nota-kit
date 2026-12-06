/**
 * Generic headless camera capture: live quality checks (blur, motion, glare, frame stability),
 * burst sharpest-frame picker, auto-capture, and image upload fallback.
 * Supports an optional custom `config.detect(src)` for corner-based documents (e.g. ID cards),
 * or defaults to full-frame / center-ROI stability for receipts and general documents.
 */

/**
 * @typedef {object} ReceiptCaptureState
 * @property {"idle"|"starting"|"searching"|"adjust"|"hold"|"reading"|"done"|"error"} status
 * @property {string} [hint]
 * @property {string} [step]
 * @property {Array<[number, number]>|null} [corners]
 * @property {{loaded: number, total: number}} [download]
 * @property {{ready: boolean, bytes: number}} [offline]
 * @property {import("./engine.js").ReceiptResult} [result]
 * @property {string} [error]
 * @property {unknown} [detail]
 */

export const DEFAULTS = {
  minConf: 0.3,        // heatmap peak needed for each corner (DocAligner)
  margin: 0.015,       // corners must be inside the frame (fraction of width/height)
  minArea: 0.15,       // the receipt must fill this much of the frame
  parallel: 0.78,      // shorter/longer of opposite edges; lower = tilted
  minContrast: 16,     // min luma std-dev inside paper quad (filters blank paper)
  sharp: 0.08,         // worst-direction sharpness / contrast on ROI
  motion: 0.45,        // worst / best direction sharpness (hand-shake check)
  glare: 0.08,         // max share of near-white pixels
  stableFrames: 3,     // consecutive sharp & still frames before auto-capture
  stableMs: 600,       // minimum hold duration before auto-capture
  stableMove: 0.03,    // max corner speed, fraction of the frame diagonal per second
  burst: 4,            // frames taken at capture time, sharpest frame is read
  minScore: 0.5,       // min receipt_score (below this asks for a retake)
  roiInset: 0.12,      // frame inset fraction for quality assessment fallback
  detect: null,        // optional async (videoOrCanvas) => 4-point corners | null
  assessCorners: null, // optional (corners, video) => {ok, hint}
};

export const MESSAGES = {
  id: {
    loading: "Memuat model...",
    noCamera: "Kamera tidak bisa dibuka. Izinkan akses kamera lalu muat ulang.",
    find: "Arahkan kamera ke struk",
    frame: "Pastikan seluruh struk masuk ke bingkai",
    closer: "Dekatkan kamera ke struk",
    flat: "Pegang kamera sejajar dengan struk",
    glare: "Ada pantulan cahaya, geser posisi struk",
    blur: "Gambar buram, tahan kamera",
    hold: "Tahan sebentar...",
    reading: "Membaca struk di perangkat ini...",
    noDoc: "Teks struk tidak terdeteksi, coba lagi",
    noDocPhoto: "Teks struk tidak ditemukan di foto ini. Coba foto lain.",
    failed: "Gagal membaca, coba lagi",
    notImage: "Berkas ini bukan foto. Pilih foto JPEG atau PNG.",
    local: s => `Dibaca di perangkat ini dalam ${s} detik. Foto tidak dikirim ke mana pun.`,
    offline: mb => `Siap offline · ${mb} MB tersimpan di perangkat`,
    download: (p, mb) => `Mengunduh model ${p}% (${mb} MB)`,
    shutter: "Ambil foto",
    upload: "Unggah foto",
    retake: "Ambil ulang",
  },
  en: {
    loading: "Loading models...",
    noCamera: "Can't open the camera. Allow camera access and reload.",
    find: "Point the camera at the receipt",
    frame: "Fit the whole receipt inside the frame",
    closer: "Move closer to the receipt",
    flat: "Hold the camera parallel to the receipt",
    glare: "Glare on the receipt, move it a little",
    blur: "Image is blurry, hold still",
    hold: "Hold still...",
    reading: "Reading the receipt on this device...",
    noDoc: "No receipt text found, try again",
    noDocPhoto: "No receipt text found in this photo. Try another one.",
    failed: "Couldn't read it, try again",
    notImage: "This file isn't a photo. Pick a JPEG or PNG.",
    local: s => `Read on this device in ${s} s. The photo was not sent anywhere.`,
    offline: mb => `Ready offline · ${mb} MB stored on this device`,
    download: (p, mb) => `Downloading models ${p}% (${mb} MB)`,
    shutter: "Take photo",
    upload: "Upload photo",
    retake: "Retake",
  },
};

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const makeCanvas = (w, h) => Object.assign(document.createElement("canvas"), {width: w, height: h});
const nextFrame = v => new Promise(r => v.requestVideoFrameCallback ? v.requestVideoFrameCallback(() => r())
  : requestAnimationFrame(() => r()));

function orderCorners(pts) {
  const cx = pts.reduce((a, p) => a + p[0], 0) / 4, cy = pts.reduce((a, p) => a + p[1], 0) / 4;
  let q = [...pts].sort((a, b) => Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx));
  let s = 0;
  q.forEach((p, i) => { if (p[0] + p[1] < q[s][0] + q[s][1]) s = i; });
  q = [...q.slice(s), ...q.slice(0, s)];
  return dist(q[1], q[0]) < dist(q[3], q[0]) ? [...q.slice(1), q[0]] : q;
}

/**
 * Create a generic headless camera & upload capture controller.
 * @param {object} o
 * @param {HTMLVideoElement} o.video
 * @param {Promise<any>|any} o.reader Promise or instance of createReceiptReader()
 * @param {Partial<typeof DEFAULTS>} [o.config]
 */
export function createCapture({video, reader, config = {}}) {
  const cfg = {...DEFAULTS, ...config};
  const listeners = new Set();
  let state = {status: "idle"};
  let eng = null, detSession = null;
  let prev = null, prevLuma = null, prevT = 0, stableT = 0, stable = 0;
  let running = false, stream, gen = 0, paused = false;
  const set = patch => { state = {...state, ...patch}; listeners.forEach(f => f(state)); };

  const S = 256, inX = makeCanvas(S, S).getContext("2d", {willReadFrequently: true}), detIn = new Float32Array(3 * S * S);
  async function detectDoc(src = video) {
    if (cfg.detect) return cfg.detect(src);
    if (!detSession || !eng?.ort) return null;
    inX.drawImage(src, 0, 0, S, S);
    const d = inX.getImageData(0, 0, S, S).data;
    for (let i = 0, p = 0; i < S * S; i++, p += 4) {
      detIn[i] = d[p + 2] / 255; detIn[S * S + i] = d[p + 1] / 255; detIn[2 * S * S + i] = d[p] / 255;
    }
    const out = (await detSession.run({img: new eng.ort.Tensor("float32", detIn, [1, 3, S, S])})).heatmap;
    const [, , H, W] = out.dims, hm = out.data, vw = src.videoWidth ?? src.width, vh = src.videoHeight ?? src.height, pts = [];
    for (let k = 0; k < 4; k++) {
      const off = k * H * W;
      let best = 0, bi = 0;
      for (let i = 0; i < H * W; i++) if (hm[off + i] > best) { best = hm[off + i]; bi = i; }
      if (best < cfg.minConf) return null;
      const bx = bi % W, by = (bi / W) | 0;
      let sx = 0, sy = 0, sw = 0;
      for (let y = Math.max(0, by - 6); y <= Math.min(H - 1, by + 6); y++)
        for (let x = Math.max(0, bx - 6); x <= Math.min(W - 1, bx + 6); x++) {
          const v = hm[off + y * W + x];
          if (v >= cfg.minConf) { sx += v * x; sy += v * y; sw += v; }
        }
      pts.push([(sx / sw + 0.5) * vw / W, (sy / sw + 0.5) * vh / H]);
    }
    return orderCorners(pts);
  }

  const px = makeCanvas(1, 1).getContext("2d", {willReadFrequently: true});
  function defaultROI(src) {
    const vw = src.videoWidth ?? src.width, vh = src.videoHeight ?? src.height;
    const dx = vw * cfg.roiInset, dy = vh * cfg.roiInset;
    return [[dx, dy], [vw - dx, dy], [vw - dx, vh - dy], [dx, vh - dy]];
  }

  function pixelStats(q, src = video) {
    const xs = q.map(p => p[0]), ys = q.map(p => p[1]);
    let x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const w = 240, h = Math.max(3, Math.round(w * (y1 - y0) / Math.max(1, x1 - x0)));
    px.canvas.width = w; px.canvas.height = h;
    px.drawImage(src, x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0), 0, 0, w, h);
    const d = px.getImageData(0, 0, w, h).data, g = new Float32Array(w * h);
    let bright = 0, m = 0, m2 = 0, ex = 0, ey = 0, e1 = 0, e2 = 0, n = 0;
    for (let i = 0, p = 0; i < w * h; i++, p += 4) {
      g[i] = 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2];
      if (g[i] > 245) bright++;
      m += g[i]; m2 += g[i] * g[i];
    }
    for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
      const i = y * w + x, a = g[i];
      ex += (g[i + 1] - a) ** 2; ey += (g[i + w] - a) ** 2;
      e1 += (g[i + w + 1] - a) ** 2 / 2; e2 += (g[i + w] - g[i + 1]) ** 2 / 2;
      n++;
    }
    const variance = Math.max(m2 / (w * h) - (m / (w * h)) ** 2, 1e-6);
    const lo = Math.min(ex, ey, e1, e2);
    return {sharp: lo / n / variance, motion: lo / Math.max(ex, ey, e1, e2, 1e-6), glare: bright / (w * h), contrast: Math.sqrt(variance), luma: g};
  }

  function frameDiff(g) {
    if (!prevLuma || prevLuma.length !== g.length) { prevLuma = g; return 1; }
    let s = 0;
    for (let i = 0; i < g.length; i += 8) s += Math.abs(g[i] - prevLuma[i]);
    prevLuma = g;
    return s / (Math.ceil(g.length / 8) * 255);
  }

  function assess(q) {
    if (!q) return {hint: "find", move: 1};
    if (cfg.assessCorners) {
      const custom = cfg.assessCorners(q, video, pixelStats);
      if (custom) return custom;
    }
    const vw = video.videoWidth, vh = video.videoHeight, m = cfg.margin;
    if (q.some(([x, y]) => x < m * vw || x > (1 - m) * vw || y < m * vh || y > (1 - m) * vh)) return {hint: "frame"};
    const area = Math.abs(q.reduce((a, p, i) => a + p[0] * q[(i + 1) % 4][1] - q[(i + 1) % 4][0] * p[1], 0)) / 2 / (vw * vh);
    if (area < cfg.minArea) return {hint: "closer", area};
    const top = dist(q[0], q[1]), bot = dist(q[3], q[2]), left = dist(q[0], q[3]), right = dist(q[1], q[2]);
    const par = Math.min(Math.min(top, bot) / Math.max(top, bot), Math.min(left, right) / Math.max(left, right));
    if (par < cfg.parallel) return {hint: "flat", area, par};
    const {sharp, motion, glare, contrast, luma} = pixelStats(q);
    const move = frameDiff(luma);
    const info = {area, par, sharp, motion, glare, contrast, move};
    if (contrast < cfg.minContrast) return {hint: "find", ...info};
    if (glare > cfg.glare) return {hint: "glare", ...info};
    if (sharp < cfg.sharp || motion < cfg.motion) return {hint: "blur", ...info};
    return {ok: true, hint: "hold", ...info};
  }

  const kick = () => { const g = ++gen; requestAnimationFrame(() => loop(g)); };

  async function loop(g) {
    if (g !== gen || !running || state.status === "reading" || state.status === "done") return;
    if (!detSession && !cfg.detect) {
      try {
        eng ??= await reader;
        detSession ??= await eng.detector?.();
      } catch (e) { set({status: "error", error: "failed", detail: e}); return; }
      if (g !== gen) return;
    }
    let q;
    try { q = await detectDoc(video); }
    catch (e) { set({status: "error", error: "failed", detail: e}); return; }
    if (g !== gen) return;
    const a = assess(q), now = performance.now();
    const move = q && prev
      ? Math.max(...q.map((p, i) => dist(p, prev[i]))) / Math.hypot(video.videoWidth, video.videoHeight) / Math.max((now - prevT) / 1000, 1e-3)
      : (a.move ?? 1);
    prev = q; prevT = now;
    if (a.ok && move < cfg.stableMove) { if (!stable++) stableT = now; } else stable = 0;
    set({status: !q ? "searching" : a.ok ? "hold" : "adjust", hint: a.hint, corners: q, quality: {...a, move, stable}});
    if (q && a.ok && stable >= cfg.stableFrames && now - stableT >= cfg.stableMs) return shoot(q);
    requestAnimationFrame(() => loop(g));
  }

  async function finish(readFn, preview, miss) {
    set({status: "reading", hint: "reading", preview});
    await new Promise(r => { requestAnimationFrame(() => setTimeout(r, 0)); setTimeout(r, 100); });
    try {
      const eng = await reader;
      const r = await readFn(eng, step => set({status: "reading", hint: "reading", step, preview}));
      const score = r?.info?.receipt_score;
      const scoreOk = r && (score == null || score >= cfg.minScore);
      if (r && scoreOk) {
        set({status: "done", result: {...r, card: preview}});
        return r;
      }
      set({status: "error", error: miss});
      return null;
    } catch (e) {
      set({status: "error", error: "failed", detail: e});
      return null;
    }
  }

  let busy = false;
  const once = fn => async (...a) => {
    if (busy) return null;
    busy = true;
    try { return await fn(...a); } finally { busy = false; }
  };

  const shoot = once(async q => {
    gen++;
    if (!video.videoWidth || !video.videoHeight) { set({status: "error", error: "noCamera"}); return null; }
    const vw = video.videoWidth, vh = video.videoHeight;
    const cx = makeCanvas(vw, vh).getContext("2d", {willReadFrequently: true});
    const roi = q ?? defaultROI(video);
    let best = -1, data;
    for (let i = 0; i < Math.max(1, cfg.burst); i++) {
      if (i) await nextFrame(video);
      cx.drawImage(video, 0, 0);
      const s = pixelStats(roi, cx.canvas).sharp;
      if (s > best) { best = s; data = cx.getImageData(0, 0, vw, vh).data; }
    }
    const frame = {w: vw, h: vh, data};
    return finish((eng, onStep) => eng.readImage(frame, {onStep}), frame, "noDoc");
  });

  const readBitmap = async bmp => {
    try {
      const f = Math.min(1, 3000 / Math.max(bmp.width, bmp.height));
      const w = Math.round(bmp.width * f), h = Math.round(bmp.height * f);
      const cx = makeCanvas(w, h).getContext("2d");
      cx.drawImage(bmp, 0, 0, w, h);
      const img = {w, h, data: cx.getImageData(0, 0, w, h).data};
      return finish((eng, onStep) => eng.readImage(img, {onStep}), img, "noDocPhoto");
    } finally {
      bmp.close?.();
    }
  };

  const readFile = once(async fileOrBlob => {
    let bmp;
    try { bmp = await createImageBitmap(fileOrBlob, {imageOrientation: "from-image"}); }
    catch (e) { set({status: "error", error: "notImage", detail: e}); return null; }
    return readBitmap(bmp);
  });

  const readUrl = once(async url => {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Failed to fetch ${url}`);
      const bmp = await createImageBitmap(await res.blob(), {imageOrientation: "from-image"});
      return readBitmap(bmp);
    } catch (e) {
      set({status: "error", error: "failed", detail: e});
      return null;
    }
  });

  async function openCamera() {
    const size = {width: {ideal: 1920}, height: {ideal: 1080}};
    const open = v => navigator.mediaDevices.getUserMedia({audio: false, video: v});
    stream = await open({facingMode: {ideal: "environment"}, ...size});
    const lens = label => +(/camera2? (\d+), facing back/.exec(label)?.[1] ?? NaN);
    const now = lens(stream.getVideoTracks()[0]?.label);
    if (now > 0) {
      const main = (await navigator.mediaDevices.enumerateDevices())
        .filter(d => d.kind === "videoinput" && lens(d.label) < now).sort((a, b) => lens(a.label) - lens(b.label))[0];
      if (main) {
        stream.getTracks().forEach(t => t.stop());
        stream = await open({deviceId: {exact: main.deviceId}, ...size}).catch(() => open({facingMode: {ideal: "environment"}, ...size}));
      }
    }
    video.srcObject = stream;
    video.setAttribute("playsinline", "");
    video.muted = true;
    await video.play();
    running = true; prev = null; prevLuma = null; stable = 0;
  }

  function closeCamera() { running = false; gen++; stream?.getTracks().forEach(t => t.stop()); stream = undefined; }

  async function onVisibility() {
    if (document.hidden && stream) { closeCamera(); paused = true; }
    else if (!document.hidden && paused) {
      paused = false;
      try { await openCamera(); if (state.status !== "reading" && state.status !== "done") kick(); }
      catch (e) { set({status: "error", error: "noCamera", detail: e}); }
    }
  }

  return {
    get state() { return state; },
    subscribe(fn) { listeners.add(fn); fn(state); return () => listeners.delete(fn); },
    async start() {
      set({status: "starting", hint: "loading"});
      document.addEventListener("visibilitychange", onVisibility);
      try {
        await openCamera();
        set({status: "searching", hint: "find"});
        kick();
      } catch (e) {
        set({status: "error", error: e.name === "NotAllowedError" || e.name === "NotFoundError" ? "noCamera" : "failed", detail: e});
      }
    },
    stop() {
      document.removeEventListener("visibilitychange", onVisibility);
      closeCamera(); paused = false; set({status: "idle"});
    },
    shoot,
    readFile,
    readUrl,
    setDownload(download) { set({download}); },
    setOffline(offline) { set({offline}); },
    retake() { prev = null; prevLuma = null; stable = 0; set({status: "searching", hint: "find", result: undefined, error: undefined}); kick(); },
  };
}
