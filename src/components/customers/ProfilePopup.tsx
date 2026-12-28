"use client";
import { motion, AnimatePresence } from "framer-motion";
import { useEffect, useMemo, useState, useRef } from "react";
import { X, Printer, DollarSign, Edit, Archive, Link as LinkIcon, Unlink } from "lucide-react";
import toast from "react-hot-toast";
import api from "@/lib/api";
import { Endpoints } from "@/config/endpoints";
import EditProfilePopup from "./EditProfilePopup";
import LinkAccountSheet from "./LinkAccountSheet";
import CombinedBillPopup from "./CombinedBillPopup";
import MonthlyBill from "./MonthlyBill";
import AllEntriesBill from "./AllEntriesBill";
import { allEntriesMessage, balanceText, billMessage, buildDailyEntries, buildMonthlyBill, formatRupees } from "@/lib/monthlyBill";

type BillView = "bill" | "dues" | "payments" | "all";

const SINCE_CLEARED = "bill-since-cleared";

const byNewest = (a: any, b: any) => new Date(b.date).getTime() - new Date(a.date).getTime();

export default function ProfilePopup({
  isOpen,
  onClose,
  customer,
  refreshAll,
  onPayDueClick,
  onUpdateCustomerFromPopup,
  allCustomers = [], // ⭐ NEW: Pass all customers for linking
  onOpenCustomerProfile, // ⭐ NEW: Callback to open another customer's profile

  // ⭐ Walk-in / read-only mode
  disableEdit = false,
}: {
  isOpen: boolean;
  onClose: () => void;
  customer: any;
  refreshAll: () => Promise<void>;
  onPayDueClick?: (customer: any) => void;
  onUpdateCustomerFromPopup: (updated: any) => void;
  allCustomers?: any[]; // ⭐ NEW
  onOpenCustomerProfile?: (customer: any) => void; // ⭐ NEW
  disableEdit?: boolean;
}) {
  const [saleRecords, setSaleRecords] = useState<any[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [advance, setAdvance] = useState(0);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "error">("loading");
  const latestRequest = useRef(0); // Ignore replies from an older request
  const [lastPayment, setLastPayment] = useState<any>(null);
  const [jarDue, setJarDue] = useState<number>(0);
  const [editOpen, setEditOpen] = useState(false);
  const printRef = useRef<HTMLDivElement>(null);
  const allEntriesRef = useRef<HTMLDivElement>(null);
  const [localCustomer, setLocalCustomer] = useState(customer);
  const [billView, setBillView] = useState<BillView>("bill");
  const [sinceCleared, setSinceCleared] = useState(false); // Remembered on this phone

  useEffect(() => {
    try {
      setSinceCleared(localStorage.getItem(SINCE_CLEARED) === "1");
    } catch {} // Storage can be blocked: the full bill is shown
  }, []);

  const changeSinceCleared = (on: boolean) => {
    setSinceCleared(on);
    try {
      localStorage.setItem(SINCE_CLEARED, on ? "1" : "0");
    } catch {}
  };
  
  // ⭐ NEW: Linked accounts state
  const [linkedAccounts, setLinkedAccounts] = useState<any>(null);
  const [linkSheetOpen, setLinkSheetOpen] = useState(false);
  const [combinedBillOpen, setCombinedBillOpen] = useState(false);
  const [showCombined, setShowCombined] = useState(true); // ⭐ NEW: Toggle for combined view (default ON)

  useEffect(() => {
    setLocalCustomer(customer);
  }, [customer]);

  // Load everything the bill needs. Any failure leaves the bill unavailable, so
  // a partly loaded history can never be shared as a finished bill.
  const loadBill = async () => {
    const request = ++latestRequest.current;
    const isStale = () => request !== latestRequest.current;
    setLoadState("loading");

    try {
      if (disableEdit) {
        const { data } = await api.get(`/walkin/bill?name=${encodeURIComponent(customer.name)}`);
        if (isStale()) return;
        if (!data.sales || !data.payments) throw new Error("Backend does not return the full walk-in history");

        setSaleRecords(data.sales);
        setPayments(data.payments);
        setAdvance(0);
        setJarDue(data.jar_due || 0);
        setLastPayment(data.last_payment || null);
      } else {
        const { data: linked } = await api.get(Endpoints.linkedAccounts(customer.id));
        const group = [linked.parent, ...linked.children];
        const accounts = showCombined ? group : group.filter((a: any) => a.id === customer.id);

        const load = (path: (id: number) => string) =>
          Promise.all(accounts.map((a: any) => api.get(path(a.id)).then((res) => res.data || [])));
        const [salesLists, paymentLists, jarLists] = await Promise.all([
          load((id) => `${Endpoints.sales}/history/${id}`),
          load((id) => `${Endpoints.payments}?customer_id=${id}`),
          load((id) => `${Endpoints.jarTracking}?customer_id=${id}`),
        ]);
        if (isStale()) return;

        const nameOf = new Map(accounts.map((a: any) => [a.id, a.name]));
        const allPayments = paymentLists.flat();
        setLinkedAccounts(linked);
        setSaleRecords(salesLists.flat().map((s: any) => ({ ...s, account_name: nameOf.get(s.customer_id) })));
        setPayments(allPayments.map((p: any) => ({ ...p, account_name: nameOf.get(p.customer_id) })));
        setAdvance(accounts.reduce((sum: number, a: any) => sum + (a.advance_payment || 0), 0));
        setJarDue(jarLists.flat().reduce((sum: number, j: any) => sum + (j.current_due_jars || 0), 0));
        setLastPayment([...allPayments].sort(byNewest)[0] || null);
      }
      setLoadState("ready");
    } catch (err) {
      if (isStale()) return;
      console.error("Error loading bill:", err);
      setLoadState("error");
      toast.error("Failed to load the bill");
    }
  };

  useEffect(() => {
    if (isOpen) loadBill();
  }, [isOpen, disableEdit, showCombined]);

  const totalDue = saleRecords.reduce((sum, s) => sum + (s.due_amount || 0), 0);
  const bill = useMemo(
    () => buildMonthlyBill({ sales: saleRecords, payments, advance, sinceCleared }),
    [saleRecords, payments, advance, sinceCleared]
  );

  // Lists for checking on screen. These two are never printed or shared.
  const listRows = (
    billView === "payments"
      ? payments.map((p) => ({ ...p, id: `payment-${p.id}`, isPaymentOnly: true }))
      : saleRecords.filter((s) => s.due_amount > 0)
  ).sort(byNewest);
  const dailyEntries = useMemo(() => buildDailyEntries(saleRecords, payments), [saleRecords, payments]);
  const showAccounts = showCombined && linkedAccounts?.total_accounts > 1;
  const paymentsTotal = payments.reduce((sum, p) => sum + (p.amount_paid || 0), 0);

  // ⭐ NEW: Handle unlink
  const handleUnlink = async () => {
    if (!customer?.id) return;

    if (!confirm(`Unlink ${customer.name} from its parent account?`)) return;

    try {
      const { data } = await api.post(Endpoints.unlinkCustomer(customer.id));
      toast.success(
        "Account unlinked successfully!" +
          (data.advance_moved > 0 ? ` ${formatRupees(data.advance_moved)} advance moved to it.` : "")
      );
      
      // Update local customer state to remove parent_customer_id
      const updatedCustomer = { ...localCustomer, parent_customer_id: null };
      setLocalCustomer(updatedCustomer);
      onUpdateCustomerFromPopup(updatedCustomer);
      
      await loadBill();
      await refreshAll(); // Refresh customer list
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || "Failed to unlink account");
    }
  };

  // -------------------------------------------------------------
  // Print and WhatsApp: the full history when "All Entries" is selected, else the monthly bill
  // -------------------------------------------------------------
  const sharingAll = billView === "all";
  const pdfName = `${localCustomer?.name}_${sharingAll ? "all_entries" : "bill"}.pdf`;

  const canShareBill = () => {
    if (loadState !== "ready") {
      toast.error(loadState === "loading" ? "Bill is still loading" : "Bill could not be loaded");
      return false;
    }
    if (bill.reconciled) return true;
    return confirm(
      `Sales and payments don't match the due by ${formatRupees(Math.abs(bill.difference))}. ` +
        (sharingAll ? "The list has no balance column. Share it anyway?" : "This bill lists unpaid sales only. Share it anyway?")
    );
  };

  // Finishes the PDF here because html2pdf workers are thenable: returning one
  // from an async function would resolve it to undefined.
  const createPDF = async (output: "save" | "blob") => {
    const html2pdf = (await import("html2pdf.js")).default;
    // The full history is split into pages; the monthly bill is one element that html2pdf splits
    const source = sharingAll ? [...(allEntriesRef.current?.children ?? [])] : [printRef.current];
    const pages = source.filter(Boolean).map((el) => el!.cloneNode(true) as HTMLElement);
    if (!pages.length) throw new Error("Bill is not on the page");

    const footer = document.createElement("p");
    footer.style.cssText = "text-align:center;margin-top:20px;font-size:10px;color:#666";
    footer.innerText = `Generated • ${new Date().toLocaleString("en-IN")}`;
    pages[pages.length - 1].appendChild(footer);

    let worker = (html2pdf() as any)
      .set({
        margin: 24,
        filename: pdfName,
        image: { type: "jpeg", quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true },
        jsPDF: { unit: "pt", format: "a4", orientation: "portrait" },
        pagebreak: { mode: ["css", "legacy"], avoid: ["tr", "h4"] },
      })
      .from(pages[0])
      .toPdf();
    for (const page of pages.slice(1)) {
      worker = worker
        .get("pdf")
        .then((pdf: any) => {
          pdf.addPage();
        })
        .from(page)
        .toContainer()
        .toCanvas()
        .toPdf();
    }

    // html2canvas measures text with an image it adds to the page. Tailwind makes
    // images block-level, which throws that off and prints text too low.
    const style = document.createElement("style");
    style.textContent = "body > div > img { display: inline !important; }";
    document.head.appendChild(style);
    try {
      return await (output === "save" ? worker.save() : worker.outputPdf("blob"));
    } finally {
      style.remove();
    }
  };

  const handlePrint = async () => {
    if (!canShareBill()) return;
    toast.loading("Generating PDF...", { id: "pdf" });

    try {
      await createPDF("save");
      toast.success("PDF downloaded!", { id: "pdf" });
    } catch (err) {
      console.error("PDF error:", err);
      toast.error("Failed to generate PDF", { id: "pdf" });
    }
  };

  const handleWhatsAppShare = async () => {
    if (!canShareBill()) return;
    toast.loading("Preparing PDF for WhatsApp...", { id: "whatsapp" });

    try {
      const pdf = await createPDF("blob");
      const file = new File([pdf], pdfName, { type: "application/pdf" });
      const message = sharingAll
        ? allEntriesMessage(localCustomer.name, bill, dailyEntries, jarDue)
        : billMessage(localCustomer.name, bill, jarDue);

      if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: `Bill - ${localCustomer.name}`, text: message });
        toast.success("Shared successfully!", { id: "whatsapp" });
      } else {
        // Fallback: Download PDF and open WhatsApp with text
        const link = document.createElement("a");
        link.href = URL.createObjectURL(pdf);
        link.download = pdfName;
        link.click();
        URL.revokeObjectURL(link.href);

        const phone = localCustomer.phone?.replace(/\D/g, "") || "";
        window.open(`https://wa.me/${phone}?text=${encodeURIComponent(message)}`, "_blank");
        toast.success("PDF downloaded! Opening WhatsApp...", { id: "whatsapp" });
      }
    } catch (err) {
      console.error("WhatsApp share error:", err);
      toast.error("Failed to share bill", { id: "whatsapp" });
    }
  };

  // -------------------------------------------------------------
  // Archive hides a customer or walk-in from the list and keeps their history
  // -------------------------------------------------------------
  const handleArchive = async () => {
    if (loadState !== "ready") {
      toast.error("Wait for the bill to load, then try again.");
      return;
    }
    if (linkedAccounts?.total_accounts > 1) {
      toast.error("This account is linked. Unlink it before archiving.");
      return;
    }
    if (jarDue > 0) {
      toast.error(`Cannot archive: ${jarDue} jar(s) to return. Record the return first.`);
      return;
    }
    const due = formatRupees(totalDue);
    if (
      !confirm(
        totalDue > 0
          ? `${localCustomer.name} still owes ${due}. Settle up and archive?\n\n` +
            `The ${due} they won't pay is removed from the total due and from your sales totals, on the dates of ` +
            "those sales. Payments already received are kept. Restoring them brings the due back."
          : `Archive ${localCustomer.name}?\n\nThey will be hidden from the customer list and their open reminders ` +
          "removed. Sales, payments and totals are kept, and you can restore them at any time."
      )
    ) return;

    try {
      await api.post(disableEdit ? Endpoints.archiveWalkin(customer.name, totalDue) : Endpoints.archiveCustomer(customer.id, totalDue));
      toast.success(totalDue > 0 ? `${due} settled and ${localCustomer.name} archived` : `${localCustomer.name} archived`);
      onClose();
      if (disableEdit) await refreshAll(); // The profile's onClose already refreshes
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || "Archive failed");
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Overlay */}
          <motion.div
            className="fixed inset-0 bg-black/40 z-40 backdrop-blur-sm"
            onClick={onClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          />

          {/* Popup */}
          <motion.div
            className="fixed inset-4 md:inset-10 bg-white dark:bg-[#062E33] rounded-3xl shadow-2xl z-50 overflow-hidden flex flex-col"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            transition={{ type: "spring", stiffness: 200, damping: 25 }}
          >
            {/* Header */}
            <div className="p-4 border-b border-gray-200 dark:border-gray-700">
              {/* Title */}
              <h2 className="text-xl font-semibold text-[#045b68] dark:text-[#B4F2EE] mb-3">
                {disableEdit ? "Walk-in Bill" : `Profile — ${localCustomer?.name}`}
              </h2>

              {/* Action Buttons */}
              <div className="flex items-center gap-2 flex-wrap">
                {/* Print */}
                <button
                  onClick={handlePrint}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700 text-sm transition-colors"
                >
                  <Printer size={16} />
                  Print
                </button>

                {/* WhatsApp Share */}
                <button
                  onClick={handleWhatsAppShare}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#25D366] text-white hover:bg-[#20BA5A] text-sm transition-colors"
                >
                  <img 
                    src="https://img.icons8.com/color/48/whatsapp--v1.png" 
                    alt="WhatsApp"
                    width="16" 
                    height="16"
                    className="inline-block"
                  />
                  WhatsApp
                </button>

                {/* Pay Due */}
                <button
                  onClick={() => onPayDueClick?.(customer)}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 text-sm transition-colors"
                >
                  <DollarSign size={16} />
                  Pay Due
                </button>

                {/* ⭐ NEW: Linked Accounts Buttons (only for profiled customers) */}
                {!disableEdit && (
                  <>
                    {/* Link Account - Show only if customer has no parent */}
                    {!localCustomer.parent_customer_id && (
                      <button
                        onClick={() => setLinkSheetOpen(true)}
                        className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 text-sm transition-colors"
                      >
                        <LinkIcon size={16} />
                        Link
                      </button>
                    )}

                    {/* Unlink Account - Show only if customer has parent */}
                    {localCustomer.parent_customer_id && (
                      <>
                        <button
                          onClick={() => {
                            const parent = allCustomers.find(c => c.id === localCustomer.parent_customer_id);
                            if (parent && onOpenCustomerProfile) {
                              onOpenCustomerProfile(parent); // Parent handler will close and reopen
                            }
                          }}
                          className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-purple-600 text-white hover:bg-purple-700 text-sm transition-colors"
                        >
                          👆 Parent
                        </button>
                        <button
                          onClick={handleUnlink}
                          className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-orange-600 text-white hover:bg-orange-700 text-sm transition-colors"
                        >
                          <Unlink size={16} />
                          Unlink
                        </button>
                      </>
                    )}
                  </>
                )}

                <div className="w-px h-6 bg-gray-300 dark:bg-gray-600 mx-1" />

                {/* Edit (only for profiled customers) */}
                {!disableEdit && (
                  <button
                    onClick={() => setEditOpen(true)}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-500 text-white hover:bg-amber-600 text-sm transition-colors"
                  >
                    <Edit size={16} />
                    Edit
                  </button>
                )}

                {!customer.archived && (
                  <button
                    onClick={handleArchive}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-red-600 text-white hover:bg-red-700 text-sm transition-colors"
                  >
                    <Archive size={16} />
                    Archive
                  </button>
                )}

                {/* Close Button */}
                <div className="w-px h-6 bg-gray-300 dark:bg-gray-600 mx-1" />
                <button 
                  onClick={onClose} 
                  className="p-2 rounded-full hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            {/* Content */}
            <div className="p-3 sm:p-5 overflow-y-auto text-sm flex-1 space-y-4">

              {/* Customer Info */}
              <div className="bg-gray-50 dark:bg-[#0C3C40] rounded-2xl p-4">
                <h3 className="text-lg font-medium text-[#045b68] dark:text-[#B4F2EE] mb-2">
                  Customer Information
                </h3>
                <p><strong>Name:</strong> {localCustomer.name}</p>
                <p><strong>Address:</strong> {localCustomer.address || "—"}</p>
                <p><strong>Phone:</strong> {localCustomer.phone || "—"}</p>
                <p><strong>Delivery Type:</strong> {localCustomer.delivery_type}</p>
                <p><strong>Fixed Price:</strong> ₹{localCustomer.fixed_price_per_jar || "—"}</p>
                <p><strong>Jars Due:</strong> {jarDue}</p>
                {advance > 0 && (
                  <p className="text-green-600 dark:text-green-400 font-semibold">
                    <strong>Advance Payment:</strong> {formatRupees(advance)}
                  </p>
                )}
              </div>

              {/* Bills */}
              <div className="bg-white dark:bg-[#0C3C40] rounded-2xl shadow p-3 sm:p-4">
                <div className="flex justify-between items-center mb-3 gap-3 flex-wrap">
                  <h3 className="text-lg font-medium text-[#045b68] dark:text-[#B4F2EE]">
                    Bill
                  </h3>

                  <div className="flex items-center gap-3">
                    {/* ⭐ NEW: Combined Toggle (only show if has linked accounts) */}
                    {linkedAccounts && linkedAccounts.total_accounts > 1 && (
                      <label className="flex items-center gap-2 text-sm cursor-pointer">
                        <input
                          type="checkbox"
                          checked={showCombined}
                          onChange={(e) => setShowCombined(e.target.checked)}
                          className="w-4 h-4 cursor-pointer"
                        />
                        <span className="text-gray-700 dark:text-gray-300">
                          Combined ({linkedAccounts.total_accounts} accounts)
                        </span>
                      </label>
                    )}

                    {/* Filter Dropdown */}
                    <select
                      value={billView}
                      onChange={(e) => setBillView(e.target.value as BillView)}
                      className="px-3 py-1 text-sm border rounded-lg bg-white dark:bg-[#062E33] dark:text-white"
                    >
                      <option value="bill">Monthly Bill</option>
                      <option value="dues">Only Dues</option>
                      <option value="payments">Only Payments</option>
                      <option value="all">All Entries</option>
                    </select>
                  </div>
                </div>

                {loadState !== "ready" && (
                  <div className="text-center p-4 text-gray-500 dark:text-gray-300">
                    {loadState === "loading" ? (
                      "Loading bill..."
                    ) : (
                      <>
                        Could not load the bill.{" "}
                        <button onClick={loadBill} className="underline text-[#045b68] dark:text-[#B4F2EE]">
                          Try again
                        </button>
                      </>
                    )}
                  </div>
                )}

                {loadState === "ready" && !bill.reconciled && (
                  <p className="mb-3 rounded-lg bg-amber-50 text-amber-800 px-3 py-2">
                    Sales and payments don&apos;t match the due by {formatRupees(Math.abs(bill.difference))}, so
                    the bill lists unpaid sales only.{" "}
                    {!showCombined && linkedAccounts?.total_accounts > 1
                      ? "Linked accounts share payments: tick Combined for the full bill."
                      : "Check this customer's entries before sharing."}
                  </p>
                )}

                {/* Also changes what Print and WhatsApp send. All Entries always has everything. */}
                {loadState === "ready" && billView !== "all" && bill.cleared && (
                  <label className="mb-3 flex items-center justify-between gap-3 rounded-lg bg-[#dffbf7] dark:bg-[#0b3b40] px-3 py-2 cursor-pointer">
                    <span className="text-[#045b68] dark:text-[#B4F2EE]">
                      Hide entries before the balance was cleared
                      <span className="block text-xs opacity-80">
                        {bill.cleared.label}
                        {bill.cleared.balance < 0 && `: ${formatRupees(-bill.cleared.balance)}`}
                      </span>
                    </span>
                    <input
                      type="checkbox"
                      role="switch"
                      checked={sinceCleared}
                      onChange={(e) => changeSinceCleared(e.target.checked)}
                      className="peer sr-only"
                    />
                    <span className="relative h-6 w-11 shrink-0 rounded-full bg-gray-300 transition peer-checked:bg-[#0a7b86] peer-focus-visible:ring-2 after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-5" />
                  </label>
                )}

                {/* Stays on the page while hidden, so Print and WhatsApp can always use it */}
                <div className={loadState === "ready" && billView === "bill" ? "" : "hidden"}>
                  <MonthlyBill ref={printRef} bill={bill} customer={localCustomer} jarsDue={jarDue} />
                </div>

                {loadState === "ready" && billView === "all" && (
                  <div className="hidden">
                    <AllEntriesBill
                      ref={allEntriesRef}
                      bill={bill}
                      entries={dailyEntries}
                      customer={localCustomer}
                      jarsDue={jarDue}
                      showAccounts={showAccounts}
                    />
                  </div>
                )}

                {loadState === "ready" && billView === "all" && (
                  <div className="overflow-x-auto">
                  <table className="w-full text-xs min-[380px]:text-[13px] border-collapse">
                    <thead>
                      <tr>
                        <th className="text-left py-2 pr-1">Date</th>
                        <th className="text-right py-2 pl-1">Jars</th>
                        <th className="text-right py-2 pl-1">Sales</th>
                        <th className="text-right py-2 pl-1">Paid</th>
                        {/* Without matching records a running balance would contradict the due */}
                        {bill.reconciled && <th className="text-right py-2 pl-1">Balance</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {dailyEntries.map((d) => (
                        <tr
                          key={d.key}
                          className={`border-b border-gray-200 dark:border-gray-700 ${
                            d.paid > 0 ? "text-green-700 dark:text-green-400" : ""
                          }`}
                        >
                          <td className="py-2 pr-1">
                            <span className="whitespace-nowrap">{d.label}</span>
                            {showAccounts && (
                              <span className="block text-xs text-gray-500 dark:text-gray-400">{d.account}</span>
                            )}
                          </td>
                          <td className="text-right py-2 pl-1">{d.jars || "–"}</td>
                          <td className="text-right py-2 pl-1">{d.sales ? formatRupees(d.sales) : "–"}</td>
                          <td className="text-right py-2 pl-1">{d.paid ? formatRupees(d.paid) : "–"}</td>
                          {bill.reconciled && <td className="text-right py-2 pl-1">{balanceText(d.balance)}</td>}
                        </tr>
                      ))}
                      {dailyEntries.length === 0 && (
                        <tr>
                          <td colSpan={5} className="text-center p-4 text-gray-500 dark:text-gray-300">
                            No entries yet
                          </td>
                        </tr>
                      )}
                    </tbody>
                    {dailyEntries.length > 0 && (
                      <tfoot>
                        <tr className="font-semibold border-t border-gray-300 dark:border-gray-700">
                          <td className="py-2 pr-1">Total</td>
                          <td className="text-right py-2 pl-1">
                            {dailyEntries.reduce((sum, d) => sum + d.jars, 0)}
                          </td>
                          <td className="text-right py-2 pl-1">
                            {formatRupees(dailyEntries.reduce((sum, d) => sum + d.sales, 0))}
                          </td>
                          <td className="text-right py-2 pl-1">{formatRupees(paymentsTotal)}</td>
                          {bill.reconciled && (
                            <td className="text-right py-2 pl-1">{balanceText(dailyEntries[0].balance)}</td>
                          )}
                        </tr>
                      </tfoot>
                    )}
                  </table>
                  </div>
                )}

                {loadState === "ready" && (billView === "dues" || billView === "payments") && (
                <div className="overflow-x-auto">
                <table className="w-full text-xs min-[380px]:text-[13px] border-collapse">
                  <thead>
                    <tr>
                      <th className="text-left py-2 px-1">Date</th>
                      <th className="text-center py-2 px-1">Jars</th>
                      <th className="text-center py-2 px-1">Total</th>
                      <th className="text-center py-2 px-1">Paid</th>
                      <th className="text-center py-2 px-1">Due</th>
                    </tr>
                  </thead>

                  <tbody>
                    {listRows.map((s) => (
                      <tr key={s.id} className="border-b border-gray-200 dark:border-gray-700">
                        <td className="py-2 px-1">
                          <span className="whitespace-nowrap">
                            {new Date(s.date).toLocaleDateString("en-IN", {
                              day: "2-digit",
                              month: "short",
                              year: "2-digit",
                            })}
                          </span>
                          {showAccounts && (
                            <span className="block text-xs text-gray-500 dark:text-gray-400">{s.account_name}</span>
                          )}
                        </td>
                        <td className="text-center py-2 px-1 text-blue-600">
                          {s.isPaymentOnly ? "—" : (s.total_jars || 0)}
                        </td>
                        <td className="text-center py-2 px-1">
                          {s.isPaymentOnly ? "—" : `₹${s.total_cost}`}
                        </td>
                        <td className="text-center py-2 px-1 text-green-600">
                          ₹{s.amount_paid}
                        </td>
                        <td className="text-center py-2 px-1 text-red-600 font-semibold">
                          {s.isPaymentOnly ? "—" : `₹${Number(s.due_amount || 0).toFixed(0)}`}
                        </td>
                      </tr>
                    ))}

                    {listRows.length === 0 && (
                      <tr>
                        <td colSpan={5} className="text-center p-4 text-gray-500 dark:text-gray-300">
                          No bills to display 🎉
                        </td>
                      </tr>
                    )}
                  </tbody>

                  {listRows.length > 0 && (
                    <tfoot>
                      <tr className="font-semibold border-t border-gray-300 dark:border-gray-700">
                        <td className="py-2 px-1">Total</td>
                        <td className="text-center py-2 px-1 text-blue-700">
                          {billView !== "payments" ? listRows.reduce((sum: number, s: any) => sum + (s.total_jars || 0), 0) : "—"}
                        </td>
                        <td></td><td></td>
                        <td className={`text-center py-2 px-1 ${billView === "payments" ? "text-green-700" : "text-red-700"}`}>
                          {billView === "payments" ? `₹${paymentsTotal.toFixed(2)} Received` : `₹${totalDue.toFixed(2)}`}
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
                </div>
                )}
              </div>

              {/* Last Payment */}
              <div className="bg-gray-50 dark:bg-[#0C3C40] rounded-2xl p-4">
                <h3 className="text-lg font-medium text-[#045b68] dark:text-[#B4F2EE] mb-2">
                  Last Payment
                </h3>

                {lastPayment ? (
                  <>
                    <p><strong>Amount:</strong> ₹{lastPayment.amount_paid}</p>
                    <p>
                      <strong>Date:</strong>{" "}
                      {new Date(lastPayment.date).toLocaleString("en-IN", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </p>
                  </>
                ) : (
                  <p>No payment record found.</p>
                )}
              </div>
            </div>
          </motion.div>

          {/* Edit Popup */}
          {!disableEdit && (
            <EditProfilePopup
              isOpen={editOpen}
              onClose={() => setEditOpen(false)}
              customer={customer}
              onSaved={async (updated) => {
                setLocalCustomer((prev: any) => ({ ...prev, ...updated }));
                onUpdateCustomerFromPopup(updated);
                setEditOpen(false);
                await refreshAll();
              }}
            />
          )}

          {/* ⭐ NEW: Link Account Sheet */}
          {!disableEdit && (
            <LinkAccountSheet
              isOpen={linkSheetOpen}
              onClose={() => setLinkSheetOpen(false)}
              customer={customer}
              allCustomers={allCustomers}
              onLinked={() => {
                loadBill();
                refreshAll();
              }}
            />
          )}

          {/* ⭐ NEW: Combined Bill Popup */}
          {!disableEdit && (
            <CombinedBillPopup
              isOpen={combinedBillOpen}
              onClose={() => setCombinedBillOpen(false)}
              customerId={customer?.id}
            />
          )}
        </>
      )}
    </AnimatePresence>
  );
}
