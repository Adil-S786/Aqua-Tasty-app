import { forwardRef } from "react";
import { balanceText, formatRupees, type BillRow, type MonthlyBill as Bill } from "@/lib/monthlyBill";

type Props = {
  bill: Bill;
  customer: { name: string; address?: string | null; phone?: string | null };
  jarsDue: number;
};

const cell = "py-2 pl-1 text-right";

function HeadRow({ first, last }: { first: string; last: string }) {
  return (
    <tr className="text-gray-500">
      <th className="py-2 pr-1.5 text-left font-normal w-[28%]">{first}</th>
      <th className={`${cell} font-normal w-[12%]`}>Jars</th>
      <th className={`${cell} font-normal w-[19%]`}>Sales</th>
      <th className={`${cell} font-normal w-[21%]`}>You paid</th>
      <th className={`${cell} font-normal w-[20%]`}>{last}</th>
    </tr>
  );
}

function Row({ row, className = "" }: { row: BillRow; className?: string }) {
  return (
    <tr className={`border-t border-gray-200 ${className}`}>
      <td className="py-2 pr-1.5">{row.label}</td>
      <td className={cell}>{row.jars || "–"}</td>
      <td className={cell}>{row.sales ? formatRupees(row.sales) : "–"}</td>
      <td className={cell}>{row.paid ? formatRupees(row.paid) : "–"}</td>
      <td className={cell}>{balanceText(row.balance)}</td>
    </tr>
  );
}

function BalanceLine({ label, balance }: { label: string; balance: number }) {
  return (
    <tr className="border-t border-gray-200">
      <td colSpan={4} className="py-2 pr-1.5">{label}</td>
      <td className={`${cell} font-semibold`}>{balanceText(balance)}</td>
    </tr>
  );
}

/** Shop name, customer and the amount to pay: the top of every bill. */
export function BillHeader({ bill, customer }: Omit<Props, "jarsDue">) {
  return (
    <>
      <div className="text-center pb-3 border-b border-gray-300">
        <p className="text-xl font-bold text-[#045b68]">Aqua Tasty</p>
        <p className="text-gray-500">Water plant and jar sales</p>
      </div>

      <div className="flex justify-between gap-4 mt-3">
        <div>
          <p className="text-gray-500">Bill to</p>
          <p className="text-base font-semibold">{customer.name}</p>
          {customer.address && <p>{customer.address}</p>}
          {customer.phone && <p>Phone: {customer.phone}</p>}
        </div>
        <div className="text-right whitespace-nowrap">
          <p className="text-gray-500">Bill date</p>
          <p>{bill.billDate}</p>
        </div>
      </div>

      <div
        className={`flex justify-between items-center rounded-lg px-4 py-3 my-4 ${
          bill.amount > 0 ? "bg-red-50 text-red-700" : "bg-green-50 text-green-700"
        }`}
      >
        <span>{bill.amount > 0 ? "Amount to pay" : "Nothing to pay"}</span>
        <span className="text-2xl font-bold">
          {bill.amount < 0 ? `${formatRupees(-bill.amount)} advance` : formatRupees(bill.amount)}
        </span>
      </div>
    </>
  );
}

/** The bill customers receive. Always light: the same markup becomes the PDF. */
const MonthlyBill = forwardRef<HTMLDivElement, Props>(function MonthlyBill(
  { bill, customer, jarsDue },
  ref
) {
  const lastColumn = bill.reconciled ? "Balance" : "Due";

  return (
    <div ref={ref} className="bg-white text-gray-900 text-[13px] p-1">
      <BillHeader bill={bill} customer={customer} />

      {(bill.months.length > 0 || bill.older) && (
        <>
          <h4 className="font-semibold text-sm mt-4 mb-1">Previous months</h4>
          <table className="w-full table-fixed border-collapse">
            <thead>
              <HeadRow first="Month" last={lastColumn} />
            </thead>
            <tbody>
              {bill.older && <BalanceLine {...bill.older} />}
              {bill.months.map((m) => (
                <Row key={m.key} row={m} />
              ))}
            </tbody>
          </table>
        </>
      )}

      <h4 className="font-semibold text-sm mt-5 mb-1">{bill.monthLabel}</h4>
      <table className="w-full table-fixed border-collapse">
        <thead>
          <HeadRow first="Date" last={lastColumn} />
        </thead>
        <tbody>
          {bill.opening && <BalanceLine {...bill.opening} />}
          {bill.days.map((d) => (
            <Row key={d.key} row={d} className={d.paid > 0 ? "text-green-700" : ""} />
          ))}
          {bill.days.length === 0 && (
            <tr className="border-t border-gray-200">
              <td colSpan={5} className="py-2 text-gray-500">
                {!bill.reconciled
                  ? "No unpaid sales this month"
                  : bill.sinceCleared && !bill.months.length
                    ? "No sales or payments after that"
                    : "No sales or payments this month"}
              </td>
            </tr>
          )}
          <Row row={bill.total} className="font-semibold !border-gray-400" />
          {!bill.reconciled && bill.advance > 0 && (
            <BalanceLine label={`Less advance ${formatRupees(bill.advance)}`} balance={bill.amount} />
          )}
        </tbody>
      </table>

      <div className="flex justify-between flex-wrap gap-x-4 gap-y-1 mt-4 text-gray-600">
        {bill.unpaid.length > 0 && (
          <p>Still unpaid: {bill.unpaid.map((u) => `${u.label} ${formatRupees(u.amount)}`).join(", ")}</p>
        )}
        {jarsDue > 0 && <p>Jars to return: {jarsDue}</p>}
      </div>
    </div>
  );
});

export default MonthlyBill;
