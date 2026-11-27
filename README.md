# receipt-kit

Offline Indonesian receipt OCR in the browser and Node (JavaScript and WebAssembly). Reads merchant name, invoice number, date and time, line items (`name`, `qty`, `unit_price`, `discount`, `price`), subtotal, discount, tax, total, paid, change, and arithmetic trust checks (`receipt_score`, `perlu_dicek`) directly on the user's device with no server upload.

## Features

- Runs 100% client-side on `onnxruntime-web` (WebAssembly) or in Node.js.
- Compact int8 ONNX pipeline (~6.7 MB total across `det.onnx`, `rec.onnx`, and `l4.onnx`).
- Arithmetic verification (`items_sum`, `subtotal_discount`, `paid_change`) returning `receipt_score` and per-field `perlu_dicek` flags (`{ field: [reasons] }`).
- Plain JavaScript with JSDoc and generated TypeScript declarations.

## Installation

```bash
npm install receipt-kit
```

Copy the ONNX models and ONNX Runtime WASM files into your static public folder when using in a browser:

```bash
npx receipt-kit assets public/receipt-kit
```

## Browser usage

```js
import {createReceiptReader} from "receipt-kit";

const reader = await createReceiptReader({
  modelsDir: "/receipt-kit",
  wasmPaths: "/receipt-kit/ort/",
});

const result = await reader.readImage({
  w: canvas.width,
  h: canvas.height,
  data: ctx.getImageData(0, 0, canvas.width, canvas.height).data,
});

console.log(result.total, result.items, result.info.receipt_score, result.perlu_dicek);
```

## Node CLI

```bash
npx receipt-kit read path/to/receipt.jpg
```

## Local demo

```bash
npm run demo
```

Open `http://127.0.0.1:38032` and click **Pakai Struk Contoh** or drop a receipt image.

## Privacy and license

All inference happens locally on the device (`PRIVACY.md`). Code and public models are released under the Apache-2.0 License (`LICENSE`, `NOTICE`, `THIRD_PARTY_NOTICES.md`). Public models are trained on synthetic receipts and open datasets (CORD v2 CC-BY-4.0) only.
