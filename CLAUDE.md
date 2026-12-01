# CLAUDE.md

Guidance for coding agents in `receipt-kit`.

`receipt-kit` reads Indonesian shop receipts on the user's device (browser WASM or Node). npm workspaces:

- `packages/receipt-kit`: `src/reader.js` (L1 DBNet box detection, L2 CTC line reading, L3 deskew & row grouping), `src/l4.js` (MobileBiGRU ONNX tagger + item/field assembly), `src/l5.js` (arithmetic checks & `receipt_score`), `src/engine.js` (`createReceiptReader`, `readImage`), `bin/cli.js` (`read`, `assets`).
- `packages/models`: `@receipt-kit/models`, Apache-2.0 / MIT ONNX files added at release (gitignored).
- `packages/react`, `packages/vue`: React and Vue wrappers (`ReceiptCapture`, `useReceiptCapture`).
- `apps/demo`: `npm run demo` (local static demo on port 38032).

Rules:
- Plain JavaScript with JSDoc, no build step. `.d.ts` files are generated via `npm run types`.
- Public models and demo samples use synthetic receipts and open datasets (CORD v2 CC-BY-4.0) only. Never add private receipt photos, store samples from private sets, or private benchmark numbers to code, docs, tests, or commits.
- Run `npm run check`, `npm run types`, and `npm test` before committing.
