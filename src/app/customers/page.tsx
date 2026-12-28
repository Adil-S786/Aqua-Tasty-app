"use client";
import { useEffect, useMemo, useState } from "react";
import axios from "axios";
import TopNav from "@/components/TopNav";
import DrawerMenu from "@/components/DrawerMenu";
import SaleFormSheet from "@/components/sales/SaleFormSheet";
import PayDueSheet from "@/components/sales/PayDueSheet";
import ReturnJarSheet from "@/components/sales/ReturnJarSheet";
import CustomerActionSheet from "@/app/customers/CustomerActionSheet";
import AddCustomerSheet from "@/components/customers/AddCustomerSheet";
import ProfilePopup from "@/components/customers/ProfilePopup"; // ✅ NEW
import api from "@/lib/api";
import { Endpoints } from "@/config/endpoints";
import { shortRupees } from "@/lib/amount";
import { linkedIds } from "@/lib/linkedAccounts";
import toast from "react-hot-toast";

type Customer = {
    id: number;
    name: string;
    phone?: string | null;
    address?: string | null;
    fixed_price_per_jar?: number | null;
    delivery_type?: "self" | "delivery";
    activity_status?: string;
    total_due?: number; // ⭐ Added for backend response
    parent_customer_id?: number | null; // ⭐ Added for linked accounts
    archived?: boolean;
};

type CustomerSales = {
    customer_id: number | null;
    customer_name: string | null;
    total_due: number;
    last_buy_date: string;
};

type Sale = {
    id: number;
    customer_id: number | null;
    customer_name: string | null;
    total_jars: number;
    our_jars: number;
    total_cost: number;
    amount_paid: number;
    due_amount: number;
    date: string;
};

type JarTrack = {
    id: number;
    customer_id: number | null;
    customer_name: string | null;
    current_due_jars: number;
};

type Row = {
    id: number | null;
    name: string;
    is_profiled: boolean;
    current_due_jars: number;
    total_due: number;
    last_buy_date: string | null;
    delivery_type?: "self" | "delivery";
    phone?: string | null;
    fixed_price_per_jar?: number | null;
    address?: string | null;
    activity_status?: string;
    archived: boolean;
};

export default function CustomersPage() {
    const [open, setOpen] = useState(false);
    const [search, setSearch] = useState("");
    const [showSuggestions, setShowSuggestions] = useState(false);
    const [filter, setFilter] = useState<
        "all" | "due" | "jar-due" | "profiled" | "walkin" | "active" | "inactive" | "onetime" | "occasional" | "was_regular" | "no_pattern"
    >("all");
    const [sortBy, setSortBy] = useState<"jars" | "amount" | "recent">("jars");

    // raw data
    const [customers, setCustomers] = useState<Customer[]>([]);
    const [sales, setSales] = useState<CustomerSales[]>([]);
    const [jarTrack, setJarTrack] = useState<JarTrack[]>([]);
    const [archivedWalkins, setArchivedWalkins] = useState<string[]>([]);
    const [showArchived, setShowArchived] = useState(false);

    // action states
    const [actionOpen, setActionOpen] = useState(false);
    const [selectedRow, setSelectedRow] = useState<Row | null>(null);

    // sheets
    const [saleSheetOpen, setSaleSheetOpen] = useState(false);
    const [salePrefillName, setSalePrefillName] = useState<string | null>(null);

    const [paySheetOpen, setPaySheetOpen] = useState(false);
    const [payTargetSale, setPayTargetSale] = useState<Sale | null>(null);

    const [returnSheetOpen, setReturnSheetOpen] = useState(false);

    const [addSheetOpen, setAddSheetOpen] = useState(false);
    const [convertWalkInName, setConvertWalkInName] = useState<string | null>(
        null
    );

    const [walkinBillCustomer, setWalkinBillCustomer] = useState<any>(null);
    const [walkinBillOpen, setWalkinBillOpen] = useState(false);


    // ✅ NEW for Profile Popup
    const [profileOpen, setProfileOpen] = useState(false);
    const [selectedCustomer, setSelectedCustomer] = useState<any>(null);

    // fetchers
    const fetchCustomers = async () => {
        const res = await api.get("/customers");
        setCustomers(res.data || []);
    };
    const fetchSales = async () => {
        const res = await api.get(Endpoints.salesByCustomer);
        setSales(res.data || []);
    };
    const fetchJarTrack = async () => {
        const res = await api.get("/jartracking");
        setJarTrack(res.data || []);
    };

    const fetchArchivedWalkins = async () => {
        const res = await api.get(Endpoints.archivedWalkins);
        setArchivedWalkins(res.data || []);
    };

    const refreshAll = async () => {
        await Promise.all([fetchCustomers(), fetchSales(), fetchJarTrack(), fetchArchivedWalkins()]);
    };

    useEffect(() => {
        refreshAll();
    }, []);

    // ------------------ BUILD ROWS -------------------
    const allRows: Row[] = useMemo(() => {
        const byId: Record<number, Row> = {};
        const walkinMap: Record<string, Row> = {};

        for (const c of customers) {
            const jt = jarTrack.find((j) => j.customer_id === c.id);
            const custSales = sales.find((s) => s.customer_id === c.id);
            const total_due = c.total_due ?? custSales?.total_due ?? 0;
            byId[c.id] = {
                id: c.id,
                name: c.name,
                is_profiled: true,
                current_due_jars: jt?.current_due_jars || 0,
                total_due,
                last_buy_date: custSales?.last_buy_date || null,
                delivery_type: (c.delivery_type as any) || "self",
                phone: c.phone || null,
                fixed_price_per_jar: c.fixed_price_per_jar ?? null,
                address: c.address || null,
                activity_status: c.activity_status || "no_pattern",
                archived: Boolean(c.archived),
            };
        }

        // Walk-in group
        const walkinSales = sales.filter((s) => !s.customer_id && s.customer_name);
        for (const s of walkinSales) {
            const key = (s.customer_name || "").trim();
            if (!key) continue;
            if (!walkinMap[key]) {
                walkinMap[key] = {
                    id: null,
                    name: key,
                    is_profiled: false,
                    current_due_jars: 0,
                    total_due: 0,
                    last_buy_date: s.last_buy_date || null,
                    archived: archivedWalkins.includes(key.toLowerCase()),
                };
            }
            walkinMap[key].total_due += s.total_due || 0;
            if (
                walkinMap[key].last_buy_date &&
                new Date(s.last_buy_date).getTime() >
                new Date(walkinMap[key].last_buy_date!).getTime()
            ) {
                walkinMap[key].last_buy_date = s.last_buy_date;
            }
        }

        // add jar due for walkins
        for (const jt of jarTrack) {
            if (!jt.customer_id && jt.customer_name) {
                const k = jt.customer_name.trim();
                if (!walkinMap[k]) {
                    walkinMap[k] = {
                        id: null,
                        name: k,
                        is_profiled: false,
                        current_due_jars: jt.current_due_jars || 0,
                        total_due: 0,
                        last_buy_date: null,
                        archived: archivedWalkins.includes(k.toLowerCase()),
                    };
                } else {
                    walkinMap[k].current_due_jars = jt.current_due_jars || 0;
                }
            }
        }

        return [...Object.values(byId), ...Object.values(walkinMap)];
    }, [customers, sales, jarTrack, archivedWalkins]);

    // Someone who owes again (for example after a payment is deleted) is never hidden
    const isHidden = (r: Row) => r.archived && r.total_due <= 0 && r.current_due_jars <= 0;
    const archivedCount = allRows.filter(isHidden).length;

    const rows: Row[] = useMemo(() => {
        // filters
        const filtered = allRows
            .filter((r) => isHidden(r) === showArchived)
            .filter((r) => r.name.toLowerCase().includes(search.toLowerCase()))
            .filter((r) => {
                if (filter === "due") return (r.total_due || 0) > 0;
                if (filter === "jar-due") return (r.current_due_jars || 0) > 0;
                if (filter === "profiled") return r.is_profiled;
                if (filter === "walkin") return !r.is_profiled;
                // Activity status filters
                if (filter === "active") return r.activity_status === "active";
                if (filter === "inactive") return r.activity_status === "inactive";
                if (filter === "onetime") return r.activity_status === "onetime";
                if (filter === "occasional") return r.activity_status === "occasional";
                if (filter === "was_regular") return r.activity_status === "was_regular";
                if (filter === "no_pattern") return r.activity_status === "no_pattern";
                return true;
            });

        // sort
        if (sortBy === "jars") {
            filtered.sort(
                (a, b) => (b.current_due_jars || 0) - (a.current_due_jars || 0)
            );
        } else if (sortBy === "amount") {
            filtered.sort((a, b) => (b.total_due || 0) - (a.total_due || 0));
        } else if (sortBy === "recent") {
            filtered.sort(
                (a, b) =>
                    new Date(b.last_buy_date || 0).getTime() -
                    new Date(a.last_buy_date || 0).getTime()
            );
        }

        return filtered;
    }, [allRows, showArchived, search, filter, sortBy]);

    // ------------------ SUMMARY -------------------
    const summary = useMemo(() => {
        const total_customers = rows.length;
        const active_count = rows.filter(r => r.activity_status === "active").length;
        const walkin_count = rows.filter(r => !r.is_profiled).length;
        const total_due = rows.reduce((sum, r) => sum + (r.total_due || 0), 0);
        const total_jar_due = rows.reduce((sum, r) => sum + (r.current_due_jars || 0), 0);

        return {
            total_customers,
            active_count,
            walkin_count,
            total_due,
            total_jar_due,
        };
    }, [rows]);

    // ------------------ ACTIONS -------------------
    const openActions = (row: Row) => {
        setSelectedRow(row);
        setActionOpen(true);
    };

    const beginProfileOrConvert = (row: Row) => {
        if (row.is_profiled) {
            // ⭐ Fetch the selected customer object
            const customer = customers.find((c) => c.id === row.id);

            // ⭐ Important: clone object to force re-render of ProfilePopup
            setSelectedCustomer(customer ? { ...customer } : null);

            // ⭐ Open Profile Popup
            setProfileOpen(true);

        } else {
            // ⭐ Walk-in → Convert sheet
            setConvertWalkInName(row.name);
            setAddSheetOpen(true);
        }
    };

    // Linked accounts share dues, so any of them can pay for the group
    const openPayDue = (customer: { id: number; name: string }) => {
        const ids = linkedIds(customer.id, customers);
        if (!sales.some((s) => s.customer_id && ids.includes(s.customer_id) && s.total_due > 0)) {
            alert("No pending due found for this customer.");
            return;
        }
        setPayTargetSale({
            id: 0,
            customer_id: customer.id,
            customer_name: customer.name,
            profile_name: customer.name,
            total_jars: 0,
            our_jars: 0,
            total_cost: 0,
            amount_paid: 0,
            due_amount: 0,
            date: new Date().toISOString(),
        } as Sale);
        setPaySheetOpen(true);
    };

    const openWalkinPayDue = (name: string) => {
        if (!sales.some((s) => !s.customer_id && s.customer_name === name && s.total_due > 0)) {
            alert("No pending dues for this walk-in customer.");
            return;
        }
        setPayTargetSale({
            id: 0,
            customer_id: null,
            customer_name: name,
            total_jars: 0,
            our_jars: 0,
            total_cost: 0,
            amount_paid: 0,
            due_amount: 0,
            date: new Date().toISOString(),
        } as Sale);
        setPaySheetOpen(true);
    };

    const beginPayDue = (row: Row) => {
        if (row.is_profiled && row.id) {
            openPayDue({ id: row.id, name: row.name });
            return;
        }

        openWalkinPayDue(row.name);
    };

    const beginReturnJar = (row: Row) => {
        const pseudoSale = {
            id: 0,
            customer_id: row.is_profiled ? row.id : null,
            customer_name: row.is_profiled ? null : row.name,
            total_jars: 0,
            our_jars: 0,
            total_cost: 0,
            amount_paid: 0,
            due_amount: 0,
            date: new Date().toISOString(),
        } as Sale;
        setPayTargetSale(pseudoSale);
        setReturnSheetOpen(true);
    };

    const beginSellAgain = (row: Row) => {
        setSalePrefillName(row.name);
        setSaleSheetOpen(true);
    };

    const handleMarkInactive = async (row: Row) => {
        if (!row.is_profiled || !row.id) {
            toast.error("Only profiled customers can be marked inactive");
            return;
        }

        if (!confirm(`Mark ${row.name} as inactive?`)) return;

        try {
            await api.post(`${Endpoints.customers}/${row.id}/mark-inactive`);
            toast.success(`${row.name} marked as inactive`);
            setActionOpen(false);
            await refreshAll();
        } catch (err) {
            toast.error("Failed to mark customer as inactive");
        }
    };

    const switchList = (archived: boolean) => {
        setShowArchived(archived);
        setSearch("");
        setFilter("all");
        window.scrollTo(0, 0);
    };

    const handleRestore = async (row: Row) => {
        try {
            const { data } = await api.post(
                row.id ? Endpoints.restoreCustomer(row.id) : Endpoints.restoreWalkin(row.name)
            );
            toast.success(
                data.reopened_due > 0
                    ? `${row.name} restored, with ₹${data.reopened_due.toFixed(2)} due again`
                    : `${row.name} restored`
            );
            await refreshAll();
        } catch (err) {
            toast.error("Failed to restore customer");
        }
    };

    const handleRefreshStatuses = async () => {
        toast.loading("Refreshing activity statuses...", { id: "refresh" });
        try {
            const res = await api.post(`${Endpoints.customers}/update-activity-status`);
            toast.success(`Updated! ${JSON.stringify(res.data.summary)}`, { id: "refresh", duration: 5000 });
            await refreshAll();
        } catch (err) {
            toast.error("Failed to refresh statuses", { id: "refresh" });
        }
    };

    // ------------------ RENDER -------------------
    return (
        <main className="pt-2">
            <TopNav onMenuClick={() => setOpen(true)} />
            <DrawerMenu isOpen={open} onClose={() => setOpen(false)} />

            <div className="p-4 space-y-3 pb-24">
                <h1 className="text-xl font-semibold text-[#045b68]">
                    {showArchived ? "Archived Customers" : "Customers"}
                </h1>

                {/* Search */}
                <div className="relative">
                    <input
                        className="input"
                        placeholder="Search customer..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        onFocus={() => setShowSuggestions(true)}
                        onBlur={() => setTimeout(() => setShowSuggestions(false), 200)}
                    />
                    
                    {/* Suggestions Dropdown */}
                    {showSuggestions && search && (
                        <div className="absolute z-10 w-full mt-1 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg shadow-lg max-h-60 overflow-auto">
                            {rows
                                .filter((r) => r.name.toLowerCase().includes(search.toLowerCase()))
                                .slice(0, 10)
                                .map((r) => (
                                    <button
                                        key={r.id || r.name}
                                        className="w-full px-4 py-2 text-left hover:bg-gray-100 dark:hover:bg-gray-700 flex justify-between items-center"
                                        onClick={() => {
                                            setSearch(r.name);
                                            setShowSuggestions(false);
                                        }}
                                    >
                                        <span className="font-medium">{r.name}</span>
                                        <span className="text-xs text-gray-500">
                                            {r.is_profiled ? "Profiled" : "Walk-in"}
                                        </span>
                                    </button>
                                ))}
                            {rows.filter((r) => r.name.toLowerCase().includes(search.toLowerCase())).length === 0 && (
                                <div className="px-4 py-2 text-gray-500 text-sm">No matches found</div>
                            )}
                        </div>
                    )}
                </div>

                {/* Filters */}
                <div className="grid grid-cols-2 gap-2">
                    <select
                        value={filter}
                        onChange={(e) => setFilter(e.target.value as any)}
                        className="input"
                    >
                        <option value="all">All Customers</option>
                        <option value="due">Due Amount</option>
                        <option value="jar-due">Due Jars</option>
                        <option value="profiled">Profiled</option>
                        <option value="walkin">Walk-in</option>
                        <optgroup label="Activity Status">
                            <option value="active">🟢 Active (buying regularly)</option>
                            <option value="was_regular">🟡 Was Regular (3+ weeks)</option>
                            <option value="occasional">🟠 Occasional (2 times)</option>
                            <option value="onetime">🔵 One-time</option>
                            <option value="inactive">🔴 Inactive</option>
                            <option value="no_pattern">⚪ No Pattern</option>
                        </optgroup>
                    </select>

                    <select
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value as any)}
                        className="input"
                    >
                        <option value="jars">Sort: Jar Due ↓</option>
                        <option value="amount">Sort: Amount Due ↓</option>
                        <option value="recent">Sort: Recent Purchase</option>
                    </select>
                </div>

                {/* Summary */}
                {!showArchived && (
                    <div className="bg-white/60 backdrop-blur-xl p-3 rounded-xl shadow-md">
                        <div className="grid grid-cols-[repeat(4,auto)] justify-between gap-3">
                            <div>
                                <div className="text-sm text-gray-600">Total</div>
                                <div className="text-lg font-semibold">{summary.total_customers}</div>
                            </div>
                            <div>
                                <div className="text-sm text-gray-600">Active</div>
                                <div className="text-lg font-semibold text-green-600">{summary.active_count}</div>
                            </div>
                            <div>
                                <div className="text-sm text-gray-600">Total Due</div>
                                <div className="text-lg font-semibold text-red-600">{shortRupees(summary.total_due)}</div>
                            </div>
                            <div>
                                <div className="text-sm text-gray-600">Jar Due</div>
                                <div className="text-lg font-semibold text-blue-700">{summary.total_jar_due}</div>
                            </div>
                        </div>
                    </div>
                )}

                {/* Table */}
                <div className="bg-white/65 backdrop-blur-md p-3 rounded-2xl shadow-md overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead className="text-[#055f6a]">
                            <tr>
                                <th className="text-left p-2">Name</th>
                                <th className="text-center p-2">Jar Due</th>
                                <th className="text-right p-2">₹ Due</th>
                                <th className="text-right p-2">Last Buy</th>
                                {showArchived && <th className="p-2" />}
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((r) => (
                                <tr
                                    key={`${r.is_profiled ? r.id : "walkin"}-${r.name}`}
                                    className="border-t border-gray-200 active:bg-gray-100 cursor-pointer"
                                    onClick={() => openActions(r)}
                                >
                                    <td className="flex items-center gap-1 p-2">
                                        <span
                                            className={`w-2.5 h-2.5 shrink-0 rounded-full ${r.is_profiled ? "bg-green-600" : "bg-gray-500"
                                                }`}
                                        />
                                        {r.name}
                                    </td>
                                    <td className="p-2 text-center text-blue-700">
                                        {r.current_due_jars}
                                    </td>
                                    <td className="p-2 text-right text-red-600">
                                        {shortRupees(r.total_due)}
                                    </td>
                                    <td className="p-2 text-right whitespace-nowrap">
                                        {r.last_buy_date
                                            ? new Date(r.last_buy_date).toLocaleDateString("en-IN", {
                                                day: "2-digit",
                                                month: "short",
                                                year: showArchived ? "2-digit" : undefined,
                                            })
                                            : "-"}
                                    </td>
                                    {showArchived && (
                                        <td className="p-2 text-right">
                                            <button
                                                className="px-3 py-1.5 rounded-lg bg-green-600 text-white text-xs font-semibold"
                                                onClick={(e) => {
                                                    e.stopPropagation(); // Don't open the row's menu
                                                    handleRestore(r);
                                                }}
                                            >
                                                Restore
                                            </button>
                                        </td>
                                    )}
                                </tr>
                            ))}
                            {showArchived && rows.length === 0 && (
                                <tr>
                                    <td colSpan={5} className="p-4 text-center text-gray-500">
                                        No archived customers
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>

                <button
                    onClick={() => switchList(!showArchived)}
                    className="block mx-auto py-2 text-sm text-[#045b68] underline whitespace-nowrap"
                >
                    {showArchived ? "← Back to customers" : `Show archived customers (${archivedCount})`}
                </button>

                {/* Refresh Status Button - Fixed Lower Left */}
                <button
                    onClick={handleRefreshStatuses}
                    className="fixed bottom-5 left-5 px-4 py-3 bg-blue-600 text-white text-sm rounded-full hover:bg-blue-700 transition-colors shadow-lg z-10 flex items-center gap-2"
                >
                    🔄 Refresh Status
                </button>

                {/* Add Customer Button - Fixed Lower Right */}
                <button
                    className="fixed bottom-5 right-5 btn text-lg px-6 py-3 rounded-full shadow-lg z-10"
                    onClick={() => {
                        setConvertWalkInName(null);
                        setAddSheetOpen(true);
                    }}
                >
                    + Add Customer
                </button>
            </div>

            {/* Action Sheet */}
            <CustomerActionSheet
                isOpen={actionOpen}
                onClose={() => setActionOpen(false)}
                row={selectedRow}
                onSellAgain={() => {
                    setActionOpen(false);
                    if (selectedRow) beginSellAgain(selectedRow);
                }}
                onPayDue={() => {
                    setActionOpen(false);
                    if (selectedRow) beginPayDue(selectedRow);
                }}
                onReturnJar={() => {
                    setActionOpen(false);
                    if (selectedRow) beginReturnJar(selectedRow);
                }}
                onProfileOrConvert={() => {
                    setActionOpen(false);
                    if (selectedRow) beginProfileOrConvert(selectedRow);
                }}
                onViewBill={() => {
                    setActionOpen(false);

                    // Build a temporary customer-like object for popup
                    setWalkinBillCustomer({
                        id: null,
                        name: selectedRow?.name,
                        phone: null,
                        address: null,
                        fixed_price_per_jar: null,
                        delivery_type: "self",
                        archived: selectedRow?.archived,
                    });

                    setWalkinBillOpen(true);
                }}
                onMarkInactive={() => {
                    if (selectedRow) handleMarkInactive(selectedRow);
                }}
            />

            {/* Sheets */}
            <SaleFormSheet
                isOpen={saleSheetOpen}
                onClose={() => setSaleSheetOpen(false)}
                customerName={salePrefillName || undefined}
                customers={customers}
                sales={sales}
                refreshAll={refreshAll}
            />

            {payTargetSale && (
                <PayDueSheet
                    isOpen={paySheetOpen}
                    onClose={() => setPaySheetOpen(false)}
                    sale={payTargetSale}
                    onPaid={refreshAll}
                />
            )}

            {payTargetSale && (
                <ReturnJarSheet
                    isOpen={returnSheetOpen}
                    onClose={() => setReturnSheetOpen(false)}
                    sale={payTargetSale}
                    refreshData={refreshAll}
                />
            )}

            {/* // ONLY THE UPDATED onSaved SECTION — rest of file remains EXACTLY the same */}

            <AddCustomerSheet
                isOpen={addSheetOpen}
                onClose={() => setAddSheetOpen(false)}
                prefillName={convertWalkInName || ""}
                onSaved={async (result) => {
                    // result = { mode: "add" | "convert", data: payload }

                    if (result.mode === "convert") {
                        // directly convert — no extra customer create
                        try {
                            await api.post(Endpoints.convertWalkin, result.data);
                            toast.success("Walk-in converted!");
                        } catch (err: any) {
                            toast.error(err.response?.data?.detail || "Conversion failed");
                            return;
                        }
                    } else {
                        toast.success("Customer added!");
                    }

                    await refreshAll();
                }}
            />


            {/* ✅ Profile Popup */}
            {profileOpen && selectedCustomer && (
                <ProfilePopup
                    key={`profile-${selectedCustomer.id}`}
                    isOpen={profileOpen}
                    onClose={() => {
                        setProfileOpen(false);
                        // Don't touch selectedCustomer after this: another profile may be open by then
                        refreshAll();
                    }}
                    customer={{ ...selectedCustomer }}
                    refreshAll={refreshAll}
                    allCustomers={customers}

                    // ⭐ NEW: Navigate to another customer's profile
                    onOpenCustomerProfile={(cust) => {
                        // Close and reopen with new customer to force re-render
                        setProfileOpen(false);
                        setTimeout(() => {
                            setSelectedCustomer({ ...cust });
                            setProfileOpen(true);
                        }, 50);
                    }}

                    // ⭐ NEW FIX — pass updated data back
                    onUpdateCustomerFromPopup={(updated) => {
                        setSelectedCustomer((prev: Customer | null) => ({
                            ...prev!,
                            ...updated,
                        }));
                    }}

                    onPayDueClick={(cust) => {
                        setProfileOpen(false);
                        openPayDue(cust);
                    }}
                />
            )}
            {walkinBillOpen && walkinBillCustomer && (
                <ProfilePopup
                    key={walkinBillCustomer.name}

                    isOpen={walkinBillOpen}
                    onClose={() => setWalkinBillOpen(false)}

                    // Walk-in data (read only)
                    customer={{ ...walkinBillCustomer }}

                    // Disable saving/editing actions
                    disableEdit={true}

                    // Required props but disabled
                    refreshAll={refreshAll}
                    onUpdateCustomerFromPopup={() => { }}

                    onPayDueClick={(cust) => {
                        setWalkinBillOpen(false);
                        openWalkinPayDue(cust.name);
                    }}
                />
            )}

        </main>
    );
}
