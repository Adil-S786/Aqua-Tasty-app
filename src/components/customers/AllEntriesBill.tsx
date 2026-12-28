import { forwardRef } from "react";
import { balanceText, formatRupees, type DailyEntry, type MonthlyBill } from "@/lib/monthlyBill";
import { BillHeader } from "./MonthlyBill";

type Props = {
  bill: MonthlyBill;
  entries: DailyEntry[];
  customer: { name: string; address?: string | null; phone?: string | null };
  jarsDue: number;
  showAccounts: boolean;
};

// An A4 page holds about 1050px of this layout. The first page also has the header, the last the totals.
const PAGE = 940;
const FIRST_PAGE = 700;

/**
 * The full history as sent to the customer, newest first like the screen. Each child is one
 * PDF page: a long history as a single image is too big for iPhones and comes out blank.
 */
const AllEntriesBill = forwardRef<HTMLDivElement, Props>(function AllEntriesBill(
  { bill, entries, customer, jarsDue, showAccounts },
  ref
) {
  const rowHeight = showAccounts ? 44 : 28;
  const first = Math.floor(FIRST_PAGE / rowHeight);
  const perPage = Math.floor(PAGE / rowHeight);
  const pages = [entries.slice(0, first)];
  for (let i = first; i < entries.length; i += perPage) pages.push(entries.slice(i, i + perPage));

  // Without matching records a running balance would contradict the amount to pay
  const showBalance = bill.reconciled;
  const total = (field: "jars" | "sales" | "paid") => entries.reduce((sum, e) => sum + e[field], 0);
  const cell = "pl-1 text-right";

  return (
    <div ref={ref}>
      {pages.map((rows, page) => (
        <div key={page} className="bg-white text-gray-900 text-[13px] p-1">
          {page === 0 && <BillHeader bill={bill} customer={customer} />}
          <div className="flex justify-between mb-1">
            <h4 className="font-semibold text-sm">{page === 0 ? "All entries" : `${customer.name}: all entries`}</h4>
            {pages.length > 1 && (
              <span className="text-gray-500">
                Page {page + 1} of {pages.length}
              </span>
            )}
          </div>
          <table className="w-full table-fixed border-collapse">
            <thead>
              <tr className="text-gray-500" style={{ height: 28 }}>
                <th className="text-left font-normal w-[28%]">Date</th>
                <th className={`${cell} font-normal w-[12%]`}>Jars</th>
                <th className={`${cell} font-normal`}>Sales</th>
                <th className={`${cell} font-normal`}>You paid</th>
                {showBalance && <th className={`${cell} font-normal`}>Balance</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((e) => (
                <tr
                  key={e.key}
                  style={{ height: rowHeight }}
                  className={`border-t border-gray-200 ${e.paid > 0 ? "text-green-700" : ""}`}
                >
                  <td className="whitespace-nowrap">
                    {e.label}
                    {showAccounts && <span className="block text-xs text-gray-500">{e.account}</span>}
                  </td>
                  <td className={cell}>{e.jars || "–"}</td>
                  <td className={cell}>{e.sales ? formatRupees(e.sales) : "–"}</td>
                  <td className={cell}>{e.paid ? formatRupees(e.paid) : "–"}</td>
                  {showBalance && <td className={cell}>{balanceText(e.balance)}</td>}
                </tr>
              ))}
              {entries.length === 0 && (
                <tr className="border-t border-gray-200">
                  <td colSpan={5} className="py-2 text-gray-500">No entries yet</td>
                </tr>
              )}
              {page === pages.length - 1 && entries.length > 0 && (
                <tr className="border-t border-gray-400 font-semibold" style={{ height: 28 }}>
                  <td>Total</td>
                  <td className={cell}>{total("jars")}</td>
                  <td className={cell}>{formatRupees(total("sales"))}</td>
                  <td className={cell}>{formatRupees(total("paid"))}</td>
                  {showBalance && <td className={cell}>{balanceText(entries[0].balance)}</td>}
                </tr>
              )}
            </tbody>
          </table>
          {page === pages.length - 1 && jarsDue > 0 && <p className="mt-3 text-gray-600">Jars to return: {jarsDue}</p>}
        </div>
      ))}
    </div>
  );
});

export default AllEntriesBill;
