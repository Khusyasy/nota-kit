/**
 * Arithmetic and completeness checks for structured receipt output.
 * Mirrors receipt-system/scripts/eval_l5.py.
 */
/**
 * Parse a printed Indonesian/English money string to a number (or null if unreadable).
 * @param {string|null|undefined} raw
 * @returns {number|null}
 */
export function parseMoney(raw: string | null | undefined): number | null;
/**
 * Compute arithmetic checks, receipt_score, and perlu_dicek flags.
 * @param {Record<string, string|null>} fields
 * @param {Array<{name: string|null, qty: string|null, unit_price: string|null, discount: string|null, price: string|null}>} items
 * @param {number} [minReceiptScore=0.5]
 */
export function computeL5(fields: Record<string, string | null>, items: Array<{
    name: string | null;
    qty: string | null;
    unit_price: string | null;
    discount: string | null;
    price: string | null;
}>, minReceiptScore?: number): {
    checks: {
        items_sum: boolean | null;
        subtotal_discount: boolean | null;
        paid_change: boolean | null;
    };
    receipt_score: number;
    perlu_dicek: Record<string, string[]>;
};
