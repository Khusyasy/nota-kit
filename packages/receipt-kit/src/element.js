/**
 * <receipt-capture>: camera guidance, upload, and on-device receipt reading.
 * Mirrors <ktp-capture> from ktp-kit with a generic capture controller.
 *
 *   <receipt-capture base="/receipt-kit/" lang="id"></receipt-capture>
 *   el.addEventListener("receipt-result", e => save(e.detail))
 */
import {createReceiptReader} from "./engine.js";
import {createCapture, MESSAGES} from "./capture.js";

const svg = d => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICONS = {
  upload: svg('<rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>'),
  retake: svg('<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>'),
};

const STYLE = `
:host { --rcp-accent: #579be8; --rcp-ok: #579be8; --rcp-warn: #fff; --rcp-bg: #000; --rcp-fg: #fff;
  --rcp-panel: rgba(0,0,0,.6); --rcp-surface: #111; --rcp-muted: #a3a3a3; --rcp-font: system-ui, sans-serif;
  display: block; position: relative; overflow: hidden; background: var(--rcp-bg); color: var(--rcp-fg);
  font: 16px/1.4 var(--rcp-font); min-height: 320px; aspect-ratio: var(--rcp-ratio, 3 / 4); }
video, canvas { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; }
.hint { position: absolute; top: 12px; left: 50%; transform: translateX(-50%); width: max-content;
  max-width: calc(100% - 24px); box-sizing: border-box; padding: 8px 14px; border-radius: 999px; background: var(--rcp-panel);
  -webkit-backdrop-filter: blur(8px); backdrop-filter: blur(8px); text-align: center; font-size: 14px; font-weight: 500;
  line-height: 1.35; transition: background-color .25s, color .25s; }
.hint:empty { display: none; }
:host([data-state=adjust]) .hint { color: var(--rcp-warn); }
:host([data-state=hold]) .hint, :host([data-state=reading]) .hint { background: var(--rcp-ok); color: #fff; }
.badge { position: absolute; top: 52px; right: 8px; padding: 4px 10px; border-radius: 999px; font-size: 12px;
  background: var(--rcp-panel); }
.badge:empty { display: none; }
.actions { position: absolute; left: 16px; right: 16px; bottom: 16px; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; }
button { font: inherit; border: 0; padding: 0; cursor: pointer; color: var(--rcp-fg); display: grid; place-items: center;
  -webkit-tap-highlight-color: transparent; transition: transform .15s, background-color .15s, opacity .15s; }
button:hover { opacity: .9; }
button.icon:active { transform: scale(.92); }
button.icon { width: 48px; height: 48px; border-radius: 50%; background: var(--rcp-panel); }
button.shutter { width: 64px; height: 64px; border-radius: 50%; background: var(--rcp-fg);
  box-shadow: 0 0 0 4px var(--rcp-panel), 0 0 0 6px var(--rcp-fg); }
button.shutter:active { transform: scale(.94); }
button:focus-visible { outline: 3px solid var(--rcp-accent); outline-offset: 3px; }
button.sample { justify-self: end; padding: 8px 12px; border-radius: 999px; background: var(--rcp-panel); font-size: 13px; }
.result { position: absolute; inset: 0; display: none; flex-direction: column; gap: 12px; padding: 12px 16px 16px;
  overflow: auto; background: var(--rcp-surface); }
:host([data-state=reading]) .result, :host([data-state=done]) .result { display: flex; animation: rcp-in .28s ease-out; }
.card { animation: rcp-in .3s ease-out; }
@keyframes rcp-in { from { opacity: 0; transform: translateY(8px); } }
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; } }
.bar { display: flex; align-items: center; gap: 12px; }
.notice { flex: 1; white-space: pre-line; font-size: 14px; color: var(--rcp-muted); }
.card { display: block; position: static; flex: none; width: 100%; height: auto; border-radius: 8px; }
[hidden] { display: none !important; }
`;
const LAYOUT_ONLY = `:host { display: block; position: relative; } video, canvas { width: 100%; }
.result { display: none; } :host([data-state=reading]) .result, :host([data-state=done]) .result { display: block; }
[hidden] { display: none !important; }`;

export class ReceiptCapture extends (globalThis.HTMLElement ?? class {}) {
  static get observedAttributes() { return ["lang", "upload", "sample"]; }

  connectedCallback() {
    if (!this.shadowRoot) this.setup();
    this.unsubscribe = this.capture.subscribe(s => this.render(s));
    this.capture.start();
  }

  setup() {
    const root = this.attachShadow({mode: "open"});
    root.innerHTML = `<style>${this.hasAttribute("unstyled") ? LAYOUT_ONLY : STYLE}</style>
      <video part="video" playsinline muted></video><canvas></canvas>
      <div class="badge" part="badge"></div>
      <div class="actions" part="actions">
        <button class="icon" part="button upload" data-k="upload" type="button">${ICONS.upload}</button>
        <button class="shutter" part="button shutter" data-k="shutter" type="button"></button>
        <button class="sample" part="button sample" data-k="sample" type="button"></button>
      </div>
      <div class="hint" part="hint"></div>
      <input type="file" accept="image/*" hidden>
      <div class="result" part="result">
        <div class="bar"><div class="notice" part="notice" aria-live="polite"></div>
          <button class="icon" part="button retake" data-k="retake" type="button">${ICONS.retake}</button></div>
        <canvas class="card" part="card" role="img" aria-label="Receipt"></canvas>
      </div>`;
    const $ = s => root.querySelector(s);
    this.ui = {
      video: $("video"), overlay: $("canvas"), badge: $(".badge"), hint: $(".hint"), file: $("input[type=file]"),
      upload: $("[data-k=upload]"), shutter: $("[data-k=shutter]"), sample: $("[data-k=sample]"),
      retake: $("[data-k=retake]"), card: $(".card"), notice: $(".notice"),
    };
    const base = this.getAttribute("base") || "/receipt-kit/";
    const minScore = this.getAttribute("min-receipt-score");
    this.readerPromise = createReceiptReader({
      modelsDir: base.replace(/\/$/, ""),
      wasmPaths: base.endsWith("/") ? `${base}ort/` : `${base}/ort/`,
      minReceiptScore: minScore === null ? 0.5 : +minScore,
      onProgress: p => this.capture?.setDownload?.(p),
    });
    this.readerPromise.then(async eng => {
      if (eng?.status) this.capture?.setOffline?.(await eng.status());
    }).catch(() => {});
    this.capture = createCapture({
      video: this.ui.video,
      reader: this.readerPromise,
      config: minScore === null ? {} : {minScore: +minScore},
    });
    this.ui.video.addEventListener("loadedmetadata", () => {
      const {videoWidth: w, videoHeight: h} = this.ui.video;
      if (w && h) this.style.setProperty("--rcp-ratio", w > h ? "3 / 4" : `${w} / ${h}`);
    });
    this.ui.upload.onclick = () => this.ui.file.click();
    this.ui.file.onchange = e => { const f = e.target.files[0]; e.target.value = ""; if (f) this.capture.readFile(f); };
    this.ui.shutter.onclick = () => this.capture.shoot();
    this.ui.retake.onclick = () => this.capture.retake();
    this.ui.sample.onclick = () => {
      const u = this.getAttribute("sample");
      if (u) this.capture.readUrl(u);
    };
  }

  disconnectedCallback() {
    clearTimeout(this._retryTimer);
    this.unsubscribe?.();
    this.capture?.stop();
    this.readerPromise?.then(r => r?.dispose?.()).catch(() => {});
  }
  attributeChangedCallback() { if (this.capture) this.render(this.capture.state); }
  get messages() { return MESSAGES[this.getAttribute("lang") === "en" ? "en" : "id"]; }

  render(s) {
    const t = this.messages, ui = this.ui, en = this.getAttribute("lang") === "en";
    this.dataset.state = s.status;
    ui.upload.hidden = this.getAttribute("upload") === "false";
    ui.sample.hidden = !this.getAttribute("sample");
    ui.sample.textContent = en ? "Sample" : "Contoh";
    for (const k of ["upload", "shutter", "retake"]) { ui[k].setAttribute("aria-label", t[k]); ui[k].title = t[k]; }
    ui.hint.textContent = s.status === "error" ? t[s.error] || t.failed : t[s.hint] || "";
    const mb = b => (b / 1e6).toFixed(0);
    ui.badge.textContent = s.offline?.ready ? t.offline(mb(s.offline.bytes))
      : s.download?.total ? t.download(Math.round(100 * s.download.loaded / s.download.total), mb(s.download.total)) : "";
    this.draw(s.corners, s.status === "hold");
    this.dispatchEvent(new CustomEvent("receipt-state", {detail: s}));
    if (s.status === "reading") {
      if (s.preview && s.preview !== this.previewed) {
        this.previewed = s.preview;
        paint(ui.card, s.preview);
      }
      ui.notice.textContent = s.step || t.reading;
      ui.retake.hidden = true;
    }
    if (s.status === "error") {
      this.dispatchEvent(new CustomEvent("receipt-error", {detail: {error: s.error, detail: s.detail}}));
      if (s.error === "noDoc" || s.error === "noDocPhoto") {
        clearTimeout(this._retryTimer);
        this._retryTimer = setTimeout(() => this.capture?.state.status === "error" && this.capture.retake(), 2500);
      }
    }
    if (s.status === "done" && s.result !== this.shown) this.show((this.shown = s.result));
    else if (s.status === "done") ui.notice.textContent = this.notice(s.result);
  }

  notice(r) {
    const t = this.messages, en = this.getAttribute("lang") === "en";
    return t.local((r.info.ms / 1000).toFixed(1).replace(".", en ? "." : ","));
  }

  draw(q, ok) {
    const c = this.ui.overlay, v = this.ui.video, x = c.getContext("2d");
    if (!v.videoWidth || !v.videoHeight) return;
    if (c.width !== v.videoWidth || c.height !== v.videoHeight) { c.width = v.videoWidth; c.height = v.videoHeight; }
    x.clearRect(0, 0, c.width, c.height);
    if (!q) return;
    x.lineWidth = Math.max(4, c.width / 150);
    x.strokeStyle = getComputedStyle(this).getPropertyValue(ok ? "--rcp-ok" : "--rcp-warn").trim() || (ok ? "#579be8" : "#fff");
    x.beginPath();
    q.forEach(([px, py], i) => i ? x.lineTo(px, py) : x.moveTo(px, py));
    x.closePath();
    x.stroke();
  }

  async show(r) {
    const t = this.messages, ui = this.ui;
    paint(ui.card, r.card);
    const blob = await new Promise(res => toCanvas(r.card).toBlob(res, "image/jpeg", 0.9));
    ui.retake.hidden = false;
    ui.notice.textContent = this.notice(r);
    const detail = {...r, card: blob};
    this.dispatchEvent(new CustomEvent("receipt-result", {detail}));
  }
}

function paint(c, {w, h, data}) {
  c.width = w; c.height = h;
  c.getContext("2d").putImageData(new ImageData(data, w, h), 0, 0);
}

function toCanvas({w, h, data}) {
  const c = Object.assign(document.createElement("canvas"), {width: w, height: h});
  c.getContext("2d").putImageData(new ImageData(data, w, h), 0, 0);
  return c;
}

if (globalThis.customElements && !customElements.get("receipt-capture")) {
  customElements.define("receipt-capture", ReceiptCapture);
}
