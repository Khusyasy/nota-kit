# Privacy notes

For developers and compliance teams evaluating receipt-kit. This describes what the library does. It is not legal advice, and you remain the controller of the data your users give you.

## What leaves the device

**Nothing about the receipt.** The photo, detected lines, items, totals, and metadata are processed in the browser (or in your own Node process) and are only handed to your code through the `receipt-result` event or the return value of `readImage` / `readFrame`. What you do with them next is up to you.

The only network requests receipt-kit makes are **downloads of its own files** from the `base` URL you configure (models and runtime), and only until they are stored on the device. There is no telemetry, no analytics, and no third-party calls. You can verify this in the browser's Network panel, or by reading a receipt in airplane mode.

## What is stored on the device

- The model files and runtime (about 9.6 MB compressed download) in the Cache API, under the cache name `receipt-kit-0.1.0`. receipt-kit asks the browser for persistent storage so they are not evicted. `engine.clearCache()` removes them.
- **No receipt images and no extracted values are stored** by receipt-kit. They live in memory until your page drops them.

## Camera

The camera is opened only while `<receipt-capture>` (or `capture.start()`) is active, and released by `capture.stop()` or when the element is removed. Browsers show their own camera indicator and permission prompt.

## Why this helps under UU PDP (UU 27/2022)

- **No processor and no cross-border transfer for reading the receipt.** A cloud OCR service would be a data processor, and one abroad a cross-border transfer (Pasal 56). With receipt-kit, reading happens on the user's own device.
- **Data minimisation.** Receipts can carry member numbers, cashier names, card digits, and phone numbers. Your backend can receive only the fields you need instead of the receipt photo, if your process allows it.
- **You still need** a legal basis and a privacy notice for collecting receipt data in the first place, and the usual security for whatever you store.

## The models

The public line reader and structure tagger were trained only on **generated (synthetic) receipts and the public CORD v2 dataset (CC-BY-4.0)**. The page-outline and text-line models are open-source models (Apache-2.0), compressed to int8 and otherwise unchanged. No private receipt photo is contained in the model files.
