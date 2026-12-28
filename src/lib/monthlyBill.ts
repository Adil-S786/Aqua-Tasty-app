// Builds the customer bill: earlier months as one line each, the current month
// day by day, with a running balance. Pure functions, no React or API calls.

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const MAX_PREVIOUS_MONTHS = 12;
const MAX_UNPAID_MONTHS = 6;
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export type BillSale = {
  date: string;
  total_jars?: number | null;
  total_cost?: number | null;
  due_amount?: number | null;
};

export type BillPayment = { date: string; amount_paid?: number | null };

export type BillRow = {
  key: string;
  label: string;
  jars: number;
  sales: number;
  paid: number;
  balance: number;
};

export type MonthlyBill = {
  monthLabel: string;
  billDate: string;
  /** What the customer owes now. Negative means they have an advance. */
  amount: number;
  advance: number;
  /**
   * True when sales minus payments equals the recorded due. When false, `months`
   * and `days` list unpaid sales only, and `balance` is that row's own due.
   */
  reconciled: boolean;
  difference: number;
  /** The last day that ended with nothing owed, or null if there is none (or the history doesn't add up). */
  cleared: { label: string; balance: number } | null;
  /** True when the bill leaves out everything up to `cleared`. */
  sinceCleared: boolean;
  /** Balance carried in from before the listed months, if any were left out. */
  older: { label: string; balance: number } | null;
  months: BillRow[];
  opening: { label: string; balance: number } | null;
  days: BillRow[];
  total: BillRow;
  unpaid: { label: string; amount: number }[];
};

const round = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** YYYY-MM-DD in IST. Dates without a time zone are UTC. */
export function istDay(value: string | Date): string {
  let date: Date;
  if (value instanceof Date) {
    date = value;
  } else {
    const hasZone = /(Z|[+-]\d{2}:?\d{2})$/i.test(value);
    date = new Date(hasZone || !value.includes("T") ? value : `${value}Z`);
  }
  return new Date(date.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** "Oct 2026": short enough for the first column on a phone. */
function monthName(key: string) {
  const [year, month] = key.split("-");
  return `${MONTHS[Number(month) - 1].slice(0, 3)} ${year}`;
}

const dayName = (key: string) =>
  `${Number(key.slice(8, 10))} ${MONTHS[Number(key.slice(5, 7)) - 1].slice(0, 3)}`;

export const formatRupees = (n: number) =>
  `₹${round(n).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

type Entry = { day: string; jars: number; sales: number; paid: number; due: number };

function groupBy(entries: Entry[], keyOf: (e: Entry) => string) {
  const groups = new Map<string, Entry>();
  for (const e of entries) {
    const key = keyOf(e);
    const g = groups.get(key) ?? { day: key, jars: 0, sales: 0, paid: 0, due: 0 };
    g.jars += e.jars;
    g.sales += e.sales;
    g.paid += e.paid;
    g.due += e.due;
    groups.set(key, g);
  }
  return [...groups.values()].sort((a, b) => a.day.localeCompare(b.day));
}

export function buildMonthlyBill({
  sales,
  payments,
  advance = 0,
  sinceCleared = false,
  now = new Date(),
}: {
  sales: BillSale[];
  payments: BillPayment[];
  advance?: number;
  /** Start after the last day the balance was zero or in advance. */
  sinceCleared?: boolean;
  now?: Date;
}): MonthlyBill {
  const today = istDay(now);
  const year = today.slice(0, 4);
  const currentMonth = today.slice(0, 7);
  const monthLabel = `${MONTHS[Number(today.slice(5, 7)) - 1]} ${year}`;

  const saleEntries: Entry[] = sales.map((s) => ({
    day: istDay(s.date),
    jars: s.total_jars || 0,
    sales: s.total_cost || 0,
    paid: 0,
    due: s.due_amount || 0,
  }));
  const paymentEntries: Entry[] = payments.map((p) => ({
    day: istDay(p.date),
    jars: 0,
    sales: 0,
    paid: p.amount_paid || 0,
    due: 0,
  }));

  const sum = (list: Entry[], field: "sales" | "paid" | "due") =>
    list.reduce((total, e) => total + e[field], 0);

  const totalDue = sum(saleEntries, "due");
  const amount = round(totalDue - advance);
  const difference = round(sum(saleEntries, "sales") - sum(paymentEntries, "paid") - amount);
  const reconciled = Math.abs(difference) < 1;

  // When the history doesn't add up, fall back to unpaid sales, which always do.
  const entries = reconciled
    ? [...saleEntries, ...paymentEntries]
    : saleEntries.filter((e) => e.due > 0).map((e) => ({ ...e, paid: e.sales - e.due }));

  let clearedDay = "";
  let clearedBalance = 0;
  if (reconciled) {
    let balance = 0;
    for (const g of groupBy(entries, (e) => e.day)) {
      balance += g.sales - g.paid;
      if (round(balance) <= 0) [clearedDay, clearedBalance] = [g.day, balance];
    }
  }
  const cleared = clearedDay
    ? {
        label: `${round(clearedBalance) < 0 ? "Advance" : "All paid"} on ${dayName(clearedDay)} ${clearedDay.slice(0, 4)}`,
        balance: round(clearedBalance),
      }
    : null;
  const shorten = sinceCleared && cleared !== null;
  const listed = shorten ? entries.filter((e) => e.day > clearedDay) : entries;

  const isCurrent = (e: Entry) => e.day.slice(0, 7) >= currentMonth;
  const monthGroups = groupBy(listed.filter((e) => !isCurrent(e)), (e) => e.day.slice(0, 7));
  const dayGroups = groupBy(listed.filter(isCurrent), (e) => e.day);

  let running = shorten ? clearedBalance : 0;
  const toRow = (g: Entry, label: string): BillRow => {
    running += g.sales - g.paid;
    return {
      key: g.day,
      label,
      jars: g.jars,
      sales: round(g.sales),
      paid: round(g.paid),
      balance: round(reconciled ? running : g.due),
    };
  };

  const allMonths = monthGroups.map((g) => toRow(g, monthName(g.day)));
  const months = allMonths.slice(-MAX_PREVIOUS_MONTHS);
  const hidden = allMonths.slice(0, allMonths.length - months.length);
  const older = hidden.length
    ? {
        label: `${reconciled ? "Balance" : "Due"} before ${months[0].label}`,
        balance: reconciled
          ? hidden[hidden.length - 1].balance
          : round(hidden.reduce((t, m) => t + m.balance, 0)),
      }
    : shorten && months.length
      ? cleared
      : null;

  const openingBalance = round(running);
  const opening = months.length
    ? {
        label: reconciled ? `Balance from ${months[months.length - 1].label}` : "Due from previous months",
        balance: openingBalance,
      }
    : shorten
      ? cleared
      : null;

  const days = dayGroups.map((g) => toRow(g, dayName(g.day)));
  const total: BillRow = {
    key: "total",
    label: "Total",
    jars: days.reduce((t, d) => t + d.jars, 0),
    sales: round(days.reduce((t, d) => t + d.sales, 0)),
    paid: round(days.reduce((t, d) => t + d.paid, 0)),
    balance: round(running),
  };

  const unpaidMonths =
    amount > 0 && advance <= 0
      ? groupBy(saleEntries.filter((e) => e.due > 0), (e) => e.day.slice(0, 7)).map((g) => ({
          label: monthName(g.day),
          amount: round(g.due),
        }))
      : [];
  // Keep the line short: older unpaid months are added together.
  const extra = Math.max(0, unpaidMonths.length - MAX_UNPAID_MONTHS);
  const unpaid = extra
    ? [
        {
          label: `before ${unpaidMonths[extra].label}`,
          amount: round(unpaidMonths.slice(0, extra).reduce((t, m) => t + m.amount, 0)),
        },
        ...unpaidMonths.slice(extra),
      ]
    : unpaidMonths;

  return {
    monthLabel,
    billDate: `${dayName(today)} ${year}`,
    amount,
    advance,
    reconciled,
    difference,
    cleared,
    sinceCleared: shorten,
    older,
    months,
    opening,
    days,
    total,
    unpaid,
  };
}

type WithAccount = { customer_id?: number | null; account_name?: string };
export type DailyEntry = BillRow & { account: string };

/**
 * Full history, newest first: one row per day, or per account per day for
 * linked accounts, with that day's sales and payments together.
 */
export function buildDailyEntries(
  sales: (BillSale & WithAccount)[],
  payments: (BillPayment & WithAccount)[]
): DailyEntry[] {
  const rows = new Map<string, DailyEntry>();
  const rowFor = (e: { date: string } & WithAccount) => {
    const day = istDay(e.date);
    const key = `${day}/${e.customer_id ?? ""}`;
    let row = rows.get(key);
    if (!row) {
      row = {
        key,
        label: `${dayName(day)} ${day.slice(0, 4)}`,
        account: e.account_name || "",
        jars: 0,
        sales: 0,
        paid: 0,
        balance: 0,
      };
      rows.set(key, row);
    }
    return row;
  };

  for (const s of sales) {
    const row = rowFor(s);
    row.jars += s.total_jars || 0;
    row.sales += s.total_cost || 0;
  }
  for (const p of payments) rowFor(p).paid += p.amount_paid || 0;

  let running = 0;
  return [...rows.values()]
    .sort((a, b) => a.key.localeCompare(b.key))
    .map((r) => {
      running += r.sales - r.paid;
      return { ...r, sales: round(r.sales), paid: round(r.paid), balance: round(running) };
    })
    .reverse();
}

function closingLines(bill: MonthlyBill, jarsDue: number): string[] {
  const lines = [bill.amount > 0 ? `*Amount to pay: ${formatRupees(bill.amount)}*` : "*Nothing to pay*"];
  if (bill.amount < 0) lines.push(`Your advance: ${formatRupees(-bill.amount)}`);
  if (jarsDue > 0) lines.push(`Jars to return: ${jarsDue}`);
  return [...lines, "", "Thank you!"];
}

/** Text sent with the PDF on WhatsApp, with the same figures as the bill. */
export function billMessage(name: string, bill: MonthlyBill, jarsDue: number): string {
  const lines = [`Hi ${name},`, "", `Your Aqua Tasty bill, ${bill.billDate}:`];
  if (bill.reconciled) {
    if (bill.sinceCleared && !bill.months.length && bill.cleared) {
      // Starts part-way through a month, so the figures are not the whole month's
      const { label, balance } = bill.cleared;
      lines.push(balance < 0 ? `${label}: ${formatRupees(-balance)}` : label);
      lines.push(`Sales after that: ${formatRupees(bill.total.sales)}`);
      lines.push(`You paid after that: ${formatRupees(bill.total.paid)}`);
    } else {
      if (bill.opening) lines.push(`Previous balance: ${balanceText(bill.opening.balance)}`);
      lines.push(`${bill.monthLabel} sales: ${formatRupees(bill.total.sales)}`);
      lines.push(`You paid in ${bill.monthLabel}: ${formatRupees(bill.total.paid)}`);
    }
  }
  return [...lines, ...closingLines(bill, jarsDue)].join("\n");
}

/** Text sent with the "All Entries" PDF. entries are newest first. */
export function allEntriesMessage(name: string, bill: MonthlyBill, entries: DailyEntry[], jarsDue: number): string {
  const lines = [`Hi ${name},`, "", `All your Aqua Tasty entries, up to ${bill.billDate}:`];
  if (entries.length) {
    lines.push(`From: ${entries[entries.length - 1].label}`);
    lines.push(`Total sales: ${formatRupees(entries.reduce((t, e) => t + e.sales, 0))}`);
    lines.push(`You paid: ${formatRupees(entries.reduce((t, e) => t + e.paid, 0))}`);
  }
  return [...lines, ...closingLines(bill, jarsDue)].join("\n");
}

/** Balances below zero are money the customer has paid ahead. */
export const balanceText = (n: number) =>
  n < 0 ? `${formatRupees(-n)} advance` : formatRupees(n);
