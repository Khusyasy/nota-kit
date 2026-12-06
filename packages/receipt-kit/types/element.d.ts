declare const ReceiptCapture_base: {
    new (): {};
};
export class ReceiptCapture extends ReceiptCapture_base {
    static get observedAttributes(): string[];
    connectedCallback(): void;
    unsubscribe: () => boolean;
    setup(): void;
    ui: {
        video: any;
        overlay: any;
        badge: any;
        hint: any;
        file: any;
        upload: any;
        shutter: any;
        sample: any;
        retake: any;
        card: any;
        notice: any;
    };
    readerPromise: Promise<{
        ort: typeof import("onnxruntime-web");
        detector: () => any;
        clearCache: () => Promise<boolean>;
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
    capture: {
        readonly state: {
            status: string;
        };
        subscribe(fn: any): () => boolean;
        start(): Promise<void>;
        stop(): void;
        shoot: (...a: any[]) => Promise<any>;
        readFile: (...a: any[]) => Promise<any>;
        readUrl: (...a: any[]) => Promise<any>;
        setDownload(download: any): void;
        setOffline(offline: any): void;
        retake(): void;
    };
    disconnectedCallback(): void;
    attributeChangedCallback(): void;
    get messages(): {
        loading: string;
        noCamera: string;
        find: string;
        frame: string;
        closer: string;
        flat: string;
        glare: string;
        blur: string;
        hold: string;
        reading: string;
        noDoc: string;
        noDocPhoto: string;
        failed: string;
        notImage: string;
        local: (s: any) => string;
        offline: (mb: any) => string;
        download: (p: any, mb: any) => string;
        shutter: string;
        upload: string;
        retake: string;
    } | {
        loading: string;
        noCamera: string;
        find: string;
        frame: string;
        closer: string;
        flat: string;
        glare: string;
        blur: string;
        hold: string;
        reading: string;
        noDoc: string;
        noDocPhoto: string;
        failed: string;
        notImage: string;
        local: (s: any) => string;
        offline: (mb: any) => string;
        download: (p: any, mb: any) => string;
        shutter: string;
        upload: string;
        retake: string;
    };
    render(s: any): void;
    previewed: any;
    shown: any;
    notice(r: any): string;
    draw(q: any, ok: any): void;
    show(r: any): Promise<void>;
}
export {};
