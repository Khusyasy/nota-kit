/**
 * Create a generic headless camera & upload capture controller.
 * @param {object} o
 * @param {HTMLVideoElement} o.video
 * @param {Promise<any>|any} o.reader Promise or instance of createReceiptReader()
 * @param {Partial<typeof DEFAULTS>} [o.config]
 */
export function createCapture({ video, reader, config }: {
    video: HTMLVideoElement;
    reader: Promise<any> | any;
    config?: Partial<typeof DEFAULTS>;
}): {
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
export namespace DEFAULTS {
    let minConf: number;
    let margin: number;
    let minArea: number;
    let parallel: number;
    let minContrast: number;
    let sharp: number;
    let motion: number;
    let glare: number;
    let stableFrames: number;
    let stableMs: number;
    let stableMove: number;
    let burst: number;
    let minScore: number;
    let roiInset: number;
    let detect: any;
    let assessCorners: any;
}
export namespace MESSAGES {
    namespace id {
        export let loading: string;
        export let noCamera: string;
        export let find: string;
        export let frame: string;
        export let closer: string;
        export let flat: string;
        let glare_1: string;
        export { glare_1 as glare };
        export let blur: string;
        export let hold: string;
        export let reading: string;
        export let noDoc: string;
        export let noDocPhoto: string;
        export let failed: string;
        export let notImage: string;
        export function local(s: any): string;
        export function offline(mb: any): string;
        export function download(p: any, mb: any): string;
        export let shutter: string;
        export let upload: string;
        export let retake: string;
    }
    namespace en {
        let loading_1: string;
        export { loading_1 as loading };
        let noCamera_1: string;
        export { noCamera_1 as noCamera };
        let find_1: string;
        export { find_1 as find };
        let frame_1: string;
        export { frame_1 as frame };
        let closer_1: string;
        export { closer_1 as closer };
        let flat_1: string;
        export { flat_1 as flat };
        let glare_2: string;
        export { glare_2 as glare };
        let blur_1: string;
        export { blur_1 as blur };
        let hold_1: string;
        export { hold_1 as hold };
        let reading_1: string;
        export { reading_1 as reading };
        let noDoc_1: string;
        export { noDoc_1 as noDoc };
        let noDocPhoto_1: string;
        export { noDocPhoto_1 as noDocPhoto };
        let failed_1: string;
        export { failed_1 as failed };
        let notImage_1: string;
        export { notImage_1 as notImage };
        export function local_1(s: any): string;
        export { local_1 as local };
        export function offline_1(mb: any): string;
        export { offline_1 as offline };
        export function download_1(p: any, mb: any): string;
        export { download_1 as download };
        let shutter_1: string;
        export { shutter_1 as shutter };
        let upload_1: string;
        export { upload_1 as upload };
        let retake_1: string;
        export { retake_1 as retake };
    }
}
export type ReceiptCaptureState = {
    status: "idle" | "starting" | "searching" | "adjust" | "hold" | "reading" | "done" | "error";
    hint?: string;
    step?: string;
    corners?: Array<[number, number]> | null;
    download?: {
        loaded: number;
        total: number;
    };
    offline?: {
        ready: boolean;
        bytes: number;
    };
    result?: import("./engine.js").ReceiptResult;
    error?: string;
    detail?: unknown;
};
