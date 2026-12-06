# Third-party notices

| Part | Source | License | Use here |
|---|---|---|---|
| PP-OCRv6 small text recognizer | [PaddlePaddle/PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR), weights via [RapidOCR](https://github.com/RapidAI/RapidOCR) | Apache-2.0 | **Modified**: fine-tuned on synthetic receipt lines and CORD v2 lines, weights compressed to int8. Shipped as `rec.onnx`. |
| PP-OCRv6 small text detector | [PaddlePaddle/PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR) via [RapidOCR](https://github.com/RapidAI/RapidOCR) | Apache-2.0 | **Modified**: weights compressed to int8 (weight-only), shipped as `det.onnx`. `reader.js` re-implements RapidOCR's pre- and post-processing. |
| DocAligner lcnet100 corner model | [DocsaidLab/DocAligner](https://github.com/DocsaidLab/DocAligner) | Apache-2.0 | **Modified**: weights compressed to int8 (weight-only), shipped as `corners.onnx`. Used only for the live camera outline and auto-capture. |
| CORD v2 receipts | [NAVER CLOVA (`naver-clova-ix/cord-v2`)](https://huggingface.co/datasets/naver-clova-ix/cord-v2) | [CC-BY-4.0](https://creativecommons.org/licenses/by/4.0/) | Training data for `rec.onnx` and `l4.onnx` (800 train receipts for the structure tagger). No CORD images ship in the packages. |
| onnxruntime-web | Microsoft | MIT, see [LICENSES/MIT-onnxruntime.txt](LICENSES/MIT-onnxruntime.txt) | Runtime dependency. `receipt-kit assets` copies its unmodified v1.20.1 WebAssembly files to `ort/`. |
| brotli-dec-wasm | Yulong Ming (myl7) | MIT or Apache-2.0, see [LICENSES/MIT-brotli-dec-wasm.txt](LICENSES/MIT-brotli-dec-wasm.txt) | Brotli decoder for browsers without native brotli, shipped as `brotli-dec.js` and `brotli-dec.wasm.gz`. |
| jpeg-js | jpeg-js contributors | BSD-3-Clause, see [LICENSES/BSD-3-Clause-jpeg-js.txt](LICENSES/BSD-3-Clause-jpeg-js.txt) | JPEG decoding in the CLI. |

The Apache-2.0 text is in [LICENSES/Apache-2.0.txt](LICENSES/Apache-2.0.txt).
