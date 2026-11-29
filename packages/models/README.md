# @receipt-kit/models

Model files used by [receipt-kit](../receipt-kit). You normally don't install this yourself: `receipt-kit` depends on
it, and `npx receipt-kit assets public/receipt-kit` copies the files to where your app serves them.

| File | What | Source and license |
|---|---|---|
| `corners.onnx` | finds the page outline for the live camera guide | DocAligner lcnet100, Apache-2.0, **modified**: weights compressed to int8 |
| `det.onnx` | finds the text lines | PP-OCRv6 small det (PaddleOCR via RapidOCR), Apache-2.0, **modified**: weights compressed to int8 |
| `rec.onnx` | reads each line | PP-OCRv6 small rec, Apache-2.0, **modified**: fine-tuned on synthetic receipt lines and CORD v2 lines (CC-BY-4.0), weights compressed to int8. Carries a watermark. |
| `l4.onnx`, `l4_meta.json` | tags each line (item, price, total, payment...) | MobileBiGRU trained by the author on 800 CORD v2 train receipts and 400 synthetic receipts, Apache-2.0, weights compressed to int8 |

The models were trained only on generated (synthetic) receipts and the public CORD v2 set. No private receipt is in
these files.
