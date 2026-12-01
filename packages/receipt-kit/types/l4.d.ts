/**
 * Classify a single whitespace token into a lexical type.
 * @param {string} t
 */
export function tokenType(t: string): string | RegExp;
export function assembleItems(L: any, roles: any, starts: any): {
    name: string;
    qty: any;
    unit_price: any;
    discount: any;
    price: any;
}[];
export function assembleFields(L: any, roles: any): {
    merchant: any;
    datetime: string;
    invoice: any;
};
/**
 * Split fused multi-token OCR boxes (e.g. item name + qty + price) before L4a tagging,
 * interpolating x0/x1 proportionally and blocking product-unit and header/contact patterns.
 */
export function splitMergedBoxes(lines: any): any[];
/**
 * Tag grouped receipt lines with the ONNX structure model and assemble items and fields.
 */
export function tagAndAssemble(lines: any, { l4, l4Meta, ort }: {
    l4: any;
    l4Meta: any;
    ort: any;
}): Promise<{
    items: {
        name: string;
        qty: any;
        unit_price: any;
        discount: any;
        price: any;
    }[];
    fields: {
        merchant: any;
        datetime: string;
        invoice: any;
    };
    tagged: {
        text: any;
        row: any;
        conf: any;
        role: any;
        start: any;
    }[];
}>;
/**
 * Suppress phantom items on footer and summary rows, and remap the amount on
 * a "Total Belanja" row to total.value. The structure model tags these rows
 * as items on real Indonesian layouts (for example "Total Item 0 65,500",
 * "OL Payment 65,000", "- QRIS 65,000"). Pure function, no ONNX needed.
 */
export function postprocessRoles(lines: any, roles: any, starts: any): {
    roles: any[];
    starts: any[];
};
