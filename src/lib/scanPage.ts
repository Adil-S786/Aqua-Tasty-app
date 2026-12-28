/** Someone a notebook line can belong to. customer_id is null for a walk-in. */
export type Person = { customer_id: number | null; name: string; price: number | null };

export type Field = "name" | "jars" | "paid";

/** One line of the page. Numbers stay as typed text until the page is saved. */
export type ScanRow = {
  id: string;
  newDate: string | null; // Set when another day starts at this row; "" until a date is chosen
  written: string;
  customer_id: number | null;
  name: string;
  jars: string;
  ownJars: string | null; // null: same as jars
  price: string;
  paid: string;
  check: Field[]; // still yellow: not looked at yet
  error?: string;
  duplicate?: boolean;
  allowDuplicate?: boolean;
};

export type SavedPage = {
  id: number;
  page_date: string; // Several dates are separated by commas
  sales: number;
  jars: number;
  paid: number;
  created_at: string;
  undone_at: string | null;
};

/** Works on http too, unlike crypto.randomUUID. */
export const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

const text = (n: number | null | undefined) => (n === null || n === undefined ? "" : String(n));

export const emptyRow = (): ScanRow => ({
  id: newId(),
  newDate: null,
  written: "",
  customer_id: null,
  name: "",
  jars: "",
  ownJars: null,
  price: "",
  paid: "",
  check: [],
});

/** A row from the server's reading of the photo. */
export const rowFromScan = (r: any): ScanRow => ({
  ...emptyRow(),
  newDate: r.new_date ?? null,
  written: r.written,
  customer_id: r.customer_id,
  name: r.customer_name,
  jars: text(r.jars),
  price: text(r.price),
  paid: text(r.paid),
  check: (["name", "jars", "paid"] as Field[]).filter((f) => r[`check_${f}`]),
});

/** The rows of each day on the page, in order. The first day uses the page date. */
export function daysOf(pageDate: string, rows: ScanRow[]) {
  const days: { date: string; starter: ScanRow | null; rows: ScanRow[] }[] = [
    { date: pageDate, starter: null, rows: [] },
  ];
  rows.forEach((row, i) => {
    if (i > 0 && typeof row.newDate === "string") days.push({ date: row.newDate, starter: row, rows: [] });
    days[days.length - 1].rows.push(row);
  });
  return days;
}

/** What is wrong with a row, or null when it can be saved. */
export function rowProblem(row: ScanRow): string | null {
  const jars = Number(row.jars || 0);
  const paid = Number(row.paid || 0);
  if (!row.name.trim()) return "Choose a customer.";
  if (!Number.isInteger(jars) || jars < 0) return "Jars must be a whole number.";
  if (!(paid >= 0)) return "Check the amount paid.";
  if (!jars && !paid) return "Enter jars or an amount paid, or remove this row.";
  if (jars && (row.price.trim() === "" || !(Number(row.price) >= 0))) return "Enter the price.";
  const own = row.ownJars === null ? jars : Number(row.ownJars || 0);
  if (!Number.isInteger(own) || own < 0 || own > jars) return "Own jars can't be more than jars.";
  return null;
}

/** Shrink a photo so it uploads quickly but the handwriting stays sharp. Returns a JPEG data URL. */
export async function shrinkPhoto(file: File, longestSide = 2000): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, longestSide / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.naturalWidth * scale);
    canvas.height = Math.round(image.naturalHeight * scale);
    canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}
