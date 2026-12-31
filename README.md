<h1><img src="https://raw.githubusercontent.com/Khusyasy/nota-kit/main/.github/logo.svg" alt="" width="28" height="28" /> nota-kit</h1>

[![npm version](https://img.shields.io/npm/v/nota-kit)](https://www.npmjs.com/package/nota-kit)
[![license](https://img.shields.io/npm/l/nota-kit)](LICENSE)
[![check](https://github.com/Khusyasy/nota-kit/actions/workflows/check.yml/badge.svg)](https://github.com/Khusyasy/nota-kit/actions/workflows/check.yml)

Read Indonesian shop receipts **offline in the browser or Node** with JavaScript and WebAssembly. Camera guidance, line items, totals, payment fields, and arithmetic checks, all on the user's device. The photo is never uploaded, and after the first load it works without internet.

> **Bahasa Indonesia.** nota-kit adalah library JavaScript OCR struk belanja offline yang jalan langsung di browser. Ambil nama toko, nomor nota, waktu, daftar item (`name`, `qty`, `unit_price`, `discount`, `price`), subtotal, diskon, pajak, total, bayar, kembalian, serta cek aritmetika dari foto langsung di HP atau laptop user. Hasilnya JSON.
>
> - **Privasi.** Foto struk tidak diupload ke server mana pun, tanpa API dan tanpa pihak ketiga. Lebih mudah sesuai UU PDP karena data tidak berpindah tangan.
> - **Offline.** Setelah model diunduh sekali (8,4 MB), tetap jalan tanpa internet.
> - **Gratis.** Tanpa biaya per scan, Apache-2.0, boleh untuk komersial.
>
> Coba [demo](https://nota-kit.khusyasy.my.id), baca [docs](https://nota-kit.khusyasy.my.id/docs), atau lihat [perbandingan OCR struk di JavaScript](https://nota-kit.khusyasy.my.id/docs/ocr-struk-javascript). Untuk pembaca KTP offline di browser, lihat [ktp-kit](https://ktp-kit.khusyasy.my.id).

- **Private by design.** No API, no third party, nothing to send. Your users' receipts never leave their device, which keeps you out of cross-border transfers and processor contracts under UU PDP.
- **Guided capture.** Live page outline detection, checks for distance, contrast, blur and glare, then auto-capture.
- **Uploads too.** Gallery photos, including long portrait receipts.
- **Structured items and arithmetic checks.** Merchant, invoice, datetime, line items (`name`, `qty`, `unit_price`, `discount`, `price`), subtotal, discount, tax, total, paid and change. Fields and totals worth a second look are flagged in `perlu_dicek`.
- **Plug and play, or headless.** A styled `<nota-capture>` web component, React and Vue adapters, or the headless controller for your own UI.
- **Free and open source.** Apache-2.0, commercial use included (see [License](#license)).

Status **0.1.2**. Strong on totals, payment fields, and arithmetic flagging (`perlu_dicek`), while line-item parsing on real receipt photos is still experimental (20.7% exact on CORD v2). Public benchmark numbers are in [benchmark/README.md](benchmark/README.md).

## Install

```bash
npm install nota-kit                 # web component, engine, CLI
npm install @nota-kit/react          # or @nota-kit/vue
npx nota-kit assets public/nota-kit   # copy the models + runtime (8.4 MB, pre-compressed) to where your app serves static files
```

## Use

**Any page (plain HTML, Laravel Blade, Angular, Svelte)**

```html
<script type="module">import "nota-kit/element";</script>
<nota-capture base="/nota-kit/" lang="id"></nota-capture>
<script>
  document.querySelector("nota-capture").addEventListener("nota-result", e => {
    const { merchant, total, items, perlu_dicek, card } = e.detail;
  });
</script>
```

**React**

```jsx
import { NotaCapture } from "@nota-kit/react";
<NotaCapture base="/nota-kit/" onResult={r => save(r)} />
```

**Vue**

```vue
<script setup>import { NotaCapture } from "@nota-kit/vue";</script>
<template><NotaCapture base="/nota-kit/" @result="save" /></template>
```

**Headless (your own UI)**

```jsx
import { useNotaCapture } from "@nota-kit/react";   // same in @nota-kit/vue
const { videoRef, state, shoot, retake, readFile } = useNotaCapture();
// state.status: searching | adjust | hold | reading | done | error
// state.hint, state.corners, state.download {loaded, total}, state.offline {ready, bytes}, state.result
```

**Browser engine**

```js
import { createNotaReader } from "nota-kit";

const reader = await createNotaReader({
  modelsDir: "/nota-kit",
  wasmPaths: "/nota-kit/ort/",
});

const result = await reader.readImage({
  w: canvas.width,
  h: canvas.height,
  data: ctx.getImageData(0, 0, canvas.width, canvas.height).data,
});
```

`readImage` takes a last argument `{ debug: true }` to add detected lines under `debug.lines`, and `{ skip: ["l4"] }` or `{ skip: ["l5"] }` to bypass structure tagging or arithmetic checks.

TypeScript types are included (`NotaResult`, `NotaItem`, `NotaCaptureState`).

Server rendering (Next.js, Nuxt) works because the component renders as an empty `<nota-capture>` and the camera and models start in the browser.

**Node and command line**

```bash
npx nota-kit read photos/*.jpg          # one JSON line per JPEG photo
npx nota-kit read photos/*.jpg --csv > receipts.csv
```

## The result

Unreadable fields are `null`. Monetary values keep their printed formatting, and `parseMoney` converts them to numbers when needed.

```json
{
  "merchant": "TOKO NUSANTARA JAYA",
  "invoice": "INV-2026-0842",
  "datetime": "27-11-2026 14:15",
  "items": [
    { "name": "BERAS PANDAN 5KG", "qty": "1", "unit_price": "75,000", "discount": null, "price": "75,000" }
  ],
  "subtotal": "126,500",
  "discount": null,
  "tax": null,
  "total": "126,500",
  "paid": "150,000",
  "change": "23,500",
  "perlu_dicek": {},
  "info": {
    "receipt_score": 1,
    "checks": { "items_sum": true, "subtotal_discount": null, "paid_change": true },
    "ms": 2223,
    "versi": "0.1.2"
  },
  "card": "Blob (image/jpeg)"
}
```

`perlu_dicek` lists fields worth a second look, with reason codes.

| Code | Meaning |
|---|---|
| `missing_total` | No total value was extracted. |
| `arithmetic_items_sum` | Sum of item prices disagrees with subtotal or total. |
| `arithmetic_subtotal_discount` | Subtotal minus discount disagrees with total. |
| `arithmetic_paid_change` | Paid minus total disagrees with change. |
| `low_receipt_score` | Share of passing arithmetic checks is below `minReceiptScore`. |

`info.checks` stores `true`, `false`, or `null` (when an optional field such as `discount` or `paid`/`change` is absent). `info.receipt_score` (0 to 1) is the share of applicable checks that pass. Below `min-receipt-score` (default 0.5), `<nota-capture>` asks for a retake.

## Styling

The element ships with a default look and icon buttons (each has a label for screen readers). Change it with these hooks.

- CSS variables `--rcp-accent`, `--rcp-ok`, `--rcp-warn`, `--rcp-bg`, `--rcp-fg`, `--rcp-panel`, `--rcp-surface`, `--rcp-muted`, `--rcp-font`
- `::part(...)` video, hint, badge, actions, button, upload, shutter, retake, result, notice, card
- The `data-state` attribute (searching, adjust, hold, reading, done, error)

Add `min-receipt-score="0"` to accept every read, `unstyled` to keep only the layout, and `upload="false"` to hide uploads.

## Speed and several cores

Reading is faster when the page is **cross-origin isolated**, because ONNX Runtime Web can use up to 4 threads. Send these headers on your page.

```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

## Offline

`nota-kit` stores the models and runtime on the device (Cache API, persistent storage requested) the first time. The download is 8.4 MB because the CLI compresses the files with brotli and the browser unpacks them. The element shows the download progress and then "Siap offline". `engine.clearCache()` clears stored assets.

Reading keeps working offline while the page is open. For the page to reload offline, your app needs a service worker such as `apps/demo/sw.js`.

## Privacy

Nothing about the receipt leaves the device. The only requests are downloads of nota-kit's own files. See [PRIVACY.md](PRIVACY.md) for details.

## How it works

Live outline detection (DocAligner, Apache-2.0) guides camera framing and auto-capture -> text lines (PP-OCRv6 small det, Apache-2.0) on the unwarped photo -> each line read by a PP-OCRv6 small reader fine-tuned on synthetic and CORD v2 receipt lines -> line structure tagged by a MobileBiGRU (`l4.onnx`) -> arithmetic checks (`l5.js`).

All public models were trained on synthetic receipts and open CORD v2 (CC-BY-4.0) data only. Benchmark numbers are in [benchmark/README.md](benchmark/README.md).

## Limitations

The structure tagger (`l4.onnx`) is currently trained only on CORD v2 and synthetic receipts. On real Indonesian POS and minimarket layouts, footer, payment method, and phone lines can still leak into `items`, and some real items on long receipts are missed. Improving `l4.onnx` and post-processing on Indonesian layouts is the main focus for upcoming releases.

## Related project

Need offline Indonesian ID card (KTP) OCR in the browser or Node? Check out [ktp-kit](https://github.com/Khusyasy/ktp-kit) ([live demo](https://ktp-kit.khusyasy.my.id)).

## License

[Apache-2.0](LICENSE), free for any use, commercial included. Third-party parts are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
