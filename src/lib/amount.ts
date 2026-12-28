/** Amount for totals and lists, with at most 1 decimal: ₹241415.8, ₹20. Bills use formatRupees. */
export const shortRupees = (n: number | null | undefined) => `₹${Number((n || 0).toFixed(1))}`;
