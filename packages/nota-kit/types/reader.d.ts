export function findLines(img: any, det: any, ort: any): Promise<number[][][]>;
export function deskewQuads(quads: any): any;
export function groupRows(lines: any): any[];
/**
 * Detect, read, and group lines on an RGBA image {w, h, data}.
 */
export function readReceiptLines(img: any, { det, rec, ort }: {
    det: any;
    rec: any;
    ort: any;
}): Promise<any[]>;
/**
 * On-device receipt OCR: text-box detection, CTC line reading (95 receipt ASCII chars),
 * and baseline deskew + y-overlap row grouping. Pure JS over RGBA {w, h, data} (no DOM).
 */
export const CHARS: "!\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz ";
