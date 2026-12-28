"use client";

import { useMemo, useState } from "react";
import {
    format,
    startOfWeek,
    endOfWeek,
    addDays,
    startOfMonth,
    endOfMonth,
} from "date-fns";

// ---------------------- TYPES ----------------------
export interface Reminder {
    id: number;
    customer_id?: number | null;
    customer_name?: string | null;
    custom_name?: string | null;
    reason: string;
    frequency: number | string;
    next_date: string;
    note?: string | null;
    status: string;
    last_sale_date?: string | null;
    activity_status?: string | null;
}

interface Props {
    reminders: Reminder[];
    type?: "profiled" | "custom";
    loading?: boolean;
    onDateFilterChange?: (value: string) => void;

    onEdit: (r: Reminder) => void;
    onReschedule: (id: number, nextIso: string) => void;
    onSkip: (id: number) => void;
    onComplete: (id: number) => void;
    onRowClick: (r: Reminder) => void;  // ⭐ NEW
}



// ---------------------- COMPONENT ----------------------
export default function ReminderTable({
    reminders = [],
    type = "profiled",
    loading = false,
    onDateFilterChange,
    onEdit,
    onReschedule,
    onSkip,
    onComplete,
    onRowClick,  // ⭐ NEW
}: Props) {
    const [dateFilter, setDateFilter] = useState("today");
    const [statusFilter, setStatusFilter] = useState("all");
    const [search, setSearch] = useState("");
    const [showSuggestions, setShowSuggestions] = useState(false);
    const [notePopup, setNotePopup] = useState<{ id: number; note: string } | null>(null);

    // compute date boundaries
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const todayEnd = addDays(todayStart, 1);
    const tomorrowStart = addDays(todayStart, 1);
    const tomorrowEnd = addDays(todayStart, 2);
    const weekStart = startOfWeek(now, { weekStartsOn: 0 });
    const weekEnd = endOfWeek(now, { weekStartsOn: 0 });
    const upcomingWeekStart = addDays(todayStart, 1);
    const upcomingWeekEnd = addDays(todayStart, 7);
    const monthStart = startOfMonth(now);
    const monthEnd = endOfMonth(now);

    // ---------------------- FILTERING ----------------------
    const filtered = useMemo(() => {
        const out = reminders.filter((r) => {
            // status filter
            if (statusFilter !== "all") {
                // Check if filtering by customer activity status (active/inactive)
                if (statusFilter === "active" || statusFilter === "inactive") {
                    // Filter by customer's activity_status
                    if (r.activity_status !== statusFilter) return false;
                } else {
                    // Filter by reminder status (pending, scheduled, etc.)
                    if ((r.status || "pending") !== statusFilter) return false;
                }
            }

            // search
            const term = search.toLowerCase();
            if (term) {
                const cname = (r.customer_name || r.custom_name || "").toLowerCase();
                const reason = r.reason.toLowerCase();
                if (!cname.includes(term) && !reason.includes(term)) return false;
            }

            // date filter
            const dt = r.next_date ? new Date(r.next_date) : null;
            if (!dt) return dateFilter === "all";

            if (dateFilter === "today") return dt >= todayStart && dt < todayEnd;
            if (dateFilter === "tomorrow") return dt >= tomorrowStart && dt < tomorrowEnd;
            if (dateFilter === "yesterday") {
                const yStart = addDays(todayStart, -1);
                const yEnd = todayStart;
                return dt >= yStart && dt < yEnd;
            }
            if (dateFilter === "week") return dt >= weekStart && dt <= weekEnd;
            if (dateFilter === "upcoming_week")
                return dt >= upcomingWeekStart && dt <= upcomingWeekEnd;
            if (dateFilter === "month") return dt >= monthStart && dt <= monthEnd;

            return true;
        });

        return [...out].sort((a, b) => {
            const da = a.next_date ? new Date(a.next_date).getTime() : 0;
            const db = b.next_date ? new Date(b.next_date).getTime() : 0;
            return da - db;
        });
    }, [reminders, dateFilter, statusFilter, search, todayStart, todayEnd, tomorrowStart, tomorrowEnd, weekStart, weekEnd, upcomingWeekStart, upcomingWeekEnd, monthStart, monthEnd]);

    // ---------------------- RENDER UI ----------------------
    return (
        <div className="mb-6 bg-white rounded-xl shadow p-3">
            {/* Header */}
            <h2 className="text-lg font-semibold text-ocean mb-3">
                {type === "profiled"
                    ? "Upcoming Delivery Reminders"
                    : "Custom Reminders"}
            </h2>

            {/* Search and Filters Column */}
            <div className="space-y-2 mb-3">
                {/* Search Field */}
                <div className="relative">
                    <input
                        className="input !py-1 w-full"
                        placeholder="Search customer..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        onFocus={() => setShowSuggestions(true)}
                        onBlur={() => setTimeout(() => setShowSuggestions(false), 200)}
                    />
                    
                    {/* Suggestions Dropdown */}
                    {showSuggestions && search && (
                        <div className="absolute z-10 w-full mt-1 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg shadow-lg max-h-60 overflow-auto">
                            {Array.from(new Set(reminders.map(r => r.customer_name || r.custom_name)))
                                .filter((name) => name?.toLowerCase().includes(search.toLowerCase()))
                                .slice(0, 10)
                                .map((name) => (
                                    <button
                                        key={name}
                                        className="w-full px-4 py-2 text-left hover:bg-gray-100 dark:hover:bg-gray-700"
                                        onClick={() => {
                                            setSearch(name || "");
                                            setShowSuggestions(false);
                                        }}
                                    >
                                        <span className="font-medium">{name}</span>
                                    </button>
                                ))}
                            {Array.from(new Set(reminders.map(r => r.customer_name || r.custom_name)))
                                .filter((name) => name?.toLowerCase().includes(search.toLowerCase()))
                                .length === 0 && (
                                <div className="px-4 py-2 text-gray-500 text-sm">No matches found</div>
                            )}
                        </div>
                    )}
                </div>

                {/* Filters Row */}
                <div className="grid grid-cols-2 gap-2">
                    <select
                        value={dateFilter}
                        onChange={(e) => {
                            setDateFilter(e.target.value);
                            onDateFilterChange?.(e.target.value);
                        }}
                        className="input !py-1"
                    >
                        <option value="today">Today</option>
                        <option value="tomorrow">Tomorrow</option>
                        <option value="yesterday">Yesterday</option>
                        <option value="week">This Week</option>
                        <option value="upcoming_week">Upcoming 7 Days</option>
                        <option value="month">This Month</option>
                        <option value="all">All</option>
                    </select>

                    <select
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value)}
                        className="input !py-1"
                    >
                        <option value="all">All Status</option>
                        <option value="active">Active</option>
                        <option value="inactive">Inactive</option>
                        <option value="pending">Pending</option>
                        <option value="scheduled">Scheduled</option>
                        <option value="skipped">Skipped</option>
                        <option value="cancelled">Cancelled</option>
                    </select>
                </div>
            </div>

            {/* Table */}
            <div className="overflow-x-auto">
                <table className="w-full text-sm">
                    <thead>
                        <tr className="bg-gray-100 dark:bg-[#0C3C40]">
                            <th className="p-2 text-left w-[25%]">Customer</th>
                            <th className="p-2 text-left w-[12%]">Reason</th>
                            <th className="p-2 w-[18%]">Next Date</th>
                            <th className="p-2 w-[15%]">Last Buy</th>
                            <th className="p-2 w-[12%]">Freq</th>
                            <th className="p-2 w-[18%]">Status</th>
                        </tr>
                    </thead>

                    <tbody className="relative">
                        {loading ? (
                            <tr>
                                <td colSpan={6} className="p-4 text-center">
                                    Loading...
                                </td>
                            </tr>
                        ) : filtered.length === 0 ? (
                            <tr>
                                <td colSpan={6} className="p-4 text-center text-gray-500">
                                    No reminders found.
                                </td>
                            </tr>
                        ) : (
                            filtered.map((r) => (
                                <tr 
                                    key={r.id} 
                                    className="border-b border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-[#0C3C40] cursor-pointer transition-colors"
                                    onClick={() => onRowClick(r)}
                                >
                                    <td className="p-3 w-[25%]">
                                        <div className="flex items-center gap-2">
                                            <span className="font-medium text-gray-900 dark:text-white">
                                                {r.customer_name || r.custom_name}
                                            </span>
                                            {r.note && (
                                                <button
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setNotePopup({ id: r.id, note: r.note || "" });
                                                    }}
                                                    className="text-blue-500 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 text-sm"
                                                    title="View note"
                                                >
                                                    ℹ️
                                                </button>
                                            )}
                                        </div>
                                    </td>

                                    <td className="p-3 w-[12%] capitalize text-gray-700 dark:text-gray-300">
                                        {r.reason}
                                    </td>

                                    <td className="p-3 text-center w-[18%]">
                                        <span className={
                                            new Date(r.next_date) < new Date()
                                                ? "text-red-600 dark:text-red-400 font-semibold"
                                                : "text-gray-700 dark:text-gray-300"
                                        }>
                                            {r.next_date
                                                ? format(new Date(r.next_date), "dd-MMM-yyyy")
                                                : "-"}
                                        </span>
                                    </td>

                                    <td className="p-3 text-center w-[15%] text-gray-700 dark:text-gray-300">
                                        {r.last_sale_date
                                            ? format(new Date(r.last_sale_date), "dd-MMM-yyyy")
                                            : "-"}
                                    </td>

                                    <td className="p-3 w-[12%] text-center text-gray-700 dark:text-gray-300">
                                        {Number(r.frequency) > 0 ? `${r.frequency} days` : "One-time"}
                                    </td>

                                    <td className="p-3 w-[18%] text-center">
                                        {r.activity_status === "inactive" ? (
                                            <span className="inline-block px-2 py-1 rounded-full text-xs font-medium bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400">
                                                Inactive
                                            </span>
                                        ) : (
                                            <span
                                                className={`inline-block px-2 py-1 rounded-full text-xs font-medium ${
                                                    r.status === "completed"
                                                        ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400"
                                                        : r.status === "skipped"
                                                            ? "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400"
                                                            : r.status === "rescheduled"
                                                                ? "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400"
                                                                : "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400"
                                                }`}
                                            >
                                                {r.status}
                                            </span>
                                        )}
                                    </td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>

            {/* Note Popup */}
            {notePopup && (
                <div 
                    className="fixed inset-0 bg-black/50 flex items-center justify-center z-50"
                    onClick={() => setNotePopup(null)}
                >
                    <div 
                        className="bg-white dark:bg-gray-800 rounded-lg shadow-xl p-6 max-w-md w-full mx-4"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-center justify-between mb-4">
                            <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
                                Reminder Note
                            </h3>
                            <button
                                onClick={() => setNotePopup(null)}
                                className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 text-2xl leading-none"
                            >
                                ×
                            </button>
                        </div>
                        <p className="text-gray-700 dark:text-gray-300 whitespace-pre-wrap">
                            {notePopup.note}
                        </p>
                        <div className="mt-6 flex justify-end">
                            <button
                                onClick={() => setNotePopup(null)}
                                className="px-4 py-2 bg-ocean text-white rounded-lg hover:bg-ocean/90 transition-colors"
                            >
                                Close
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
