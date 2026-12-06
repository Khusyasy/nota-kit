/**
 * Create an on-device receipt reader (text detection, line reading, row grouping, field parsing, and arithmetic checks).
 * @param {object} [options]
 * @param {string} [options.modelsDir] Path or URL containing det.onnx, rec.onnx, l4.onnx, l4_meta.json
 * @param {string} [options.wasmPaths] Path or URL prefix for onnxruntime-web .wasm/.mjs files
 * @param {number} [options.minReceiptScore=0.5] Arithmetic score threshold below which perlu_dicek flags total
 * @param {number} [options.threads] WebAssembly threads (default up to 4 when crossOriginIsolated, else 1)
 * @param {(p: {loaded: number, total: number}) => void} [options.onProgress]
 */
export function createReceiptReader(options?: {
    modelsDir?: string;
    wasmPaths?: string;
    minReceiptScore?: number;
    threads?: number;
    onProgress?: (p: {
        loaded: number;
        total: number;
    }) => void;
}): Promise<{
    ort: typeof ort;
    detector: () => any;
    clearCache: () => Promise<boolean>;
    /**
     * Read a receipt image ({w, h, data} RGBA Uint8Array/Uint8ClampedArray).
     * @param {{w: number, h: number, data: Uint8Array|Uint8ClampedArray}} img
     * @param {{debug?: boolean, skip?: ("l4"|"l5")[], onStep?: (step: string) => void}} [opts]
     */
    readImage(img: {
        w: number;
        h: number;
        data: Uint8Array | Uint8ClampedArray;
    }, opts?: {
        debug?: boolean;
        skip?: ("l4" | "l5")[];
        onStep?: (step: string) => void;
    }): Promise<{
        debug: {
            lines: any[] | {
                text: any;
                row: any;
                conf: any;
                role: string;
                start: boolean;
            }[];
        };
        merchant: any;
        invoice: any;
        datetime: string;
        items: any[] | {
            name: string;
            qty: any;
            unit_price: any;
            discount: any;
            price: any;
        }[];
        subtotal: any;
        discount: any;
        tax: any;
        total: any;
        paid: any;
        change: any;
        perlu_dicek: Record<string, string[]>;
        info: {
            receipt_score: number;
            checks: {
                items_sum: boolean | null;
                subtotal_discount: boolean | null;
                paid_change: boolean | null;
            };
            ms: number;
            versi: string;
        };
        card: {
            w: number;
            h: number;
            data: Uint8Array | Uint8ClampedArray;
        };
    }>;
    status(): Promise<{
        ready: boolean;
        bytes: number;
    }>;
    dispose(): Promise<void>;
}>;
export const VERSION: "0.1.0";
import ort from "#ort";
