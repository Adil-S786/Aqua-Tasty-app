"use client";
import { useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { Camera, Image as ImageIcon, Undo2 } from "lucide-react";
import api from "@/lib/api";
import { Endpoints } from "@/config/endpoints";
import { shortRupees } from "@/lib/amount";
import TopNav from "@/components/TopNav";
import DrawerMenu from "@/components/DrawerMenu";
import ScanRowCard from "@/components/scan/ScanRowCard";
import {
  daysOf,
  emptyRow,
  newId,
  rowFromScan,
  rowProblem,
  shrinkPhoto,
  type Person,
  type SavedPage,
  type ScanRow,
} from "@/lib/scanPage";

type Draft = { key: string; date: string; total: number | null; rows: ScanRow[] };

const DRAFT = "scan-draft"; // Kept on the phone, so a reload doesn't lose the checked rows

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** "2 Sept 2026", or "2 Sept 2026 + 3 Sept 2026" for a page with several days. */
const longDate = (value: string) =>
  value
    .split(",")
    .map((day) =>
      new Date(`${day}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
    )
    .join(" + ");

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

const sumOf = (rows: ScanRow[], field: "jars" | "paid") => rows.reduce((sum, r) => sum + (Number(r[field]) || 0), 0);

const errorText = (error: any, fallback: string) =>
  typeof error?.response?.data?.detail === "string" ? error.response.data.detail : fallback;

export default function ScanPage() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [zoomed, setZoomed] = useState(false);
  const [reading, setReading] = useState(false);
  const [readError, setReadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [undoing, setUndoing] = useState<number | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [pages, setPages] = useState<SavedPage[]>([]);
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);

  const loadPages = async () => {
    const res = await api.get(Endpoints.scanPages);
    setPages(res.data || []);
  };

  useEffect(() => {
    loadPages().catch(() => toast.error("Could not load saved pages"));
    try {
      const kept = JSON.parse(localStorage.getItem(DRAFT) || "null");
      if (kept?.rows?.length) {
        setDraft(kept);
        api.get(Endpoints.scanPeople).then((res) => setPeople(res.data || [])).catch(() => {});
      }
    } catch {
      localStorage.removeItem(DRAFT);
    }
  }, []);

  const keep = (next: Draft | null) => {
    setDraft(next);
    try {
      if (next) localStorage.setItem(DRAFT, JSON.stringify(next));
      else localStorage.removeItem(DRAFT);
    } catch {
      // Private browsing can refuse storage: the page still works
    }
  };

  const sendPhoto = async (dataUrl: string) => {
    setReading(true);
    setReadError(null);
    try {
      const res = await api.post(Endpoints.scanRead, { image: dataUrl.split(",")[1], mime_type: "image/jpeg" });
      setPeople(res.data.people);
      if (!res.data.rows.length) {
        setReadError("No sales found on this photo. Take it again, closer and in better light.");
        return;
      }
      keep({
        key: newId() + newId(),
        date: res.data.date || "",
        total: res.data.total_paid,
        rows: res.data.rows.map(rowFromScan),
      });
    } catch (error) {
      setReadError(errorText(error, "Could not read the photo. Check the internet and try again."));
    } finally {
      setReading(false);
    }
  };

  const readPhoto = async (file?: File) => {
    if (!file) return;
    if (draft && !confirm("Leave the page you are checking? Its rows are not saved.")) return;
    try {
      const small = await shrinkPhoto(file);
      keep(null); // Its photo is about to be replaced
      setPhoto(small);
      await sendPhoto(small);
    } catch {
      toast.error("Could not open this photo. Choose another one.");
    }
  };

  const changeRow = (id: string, changes: Partial<ScanRow>) => {
    if (!draft) return;
    const edited = ["name", "jars", "price", "paid", "ownJars", "newDate"].some((k) => k in changes);
    keep({
      ...draft,
      rows: draft.rows.map((r) =>
        r.id === id
          ? { ...r, ...(edited ? { error: undefined, duplicate: false, allowDuplicate: false } : {}), ...changes }
          : r
      ),
    });
  };

  const save = async () => {
    if (!draft || saving) return;
    const days = daysOf(draft.date, draft.rows);
    if (days.some((d) => !d.date)) return toast.error("Choose every date marked in yellow.");
    if (days.some((d) => d.date > today())) return toast.error("A date is in the future.");
    const monthsBack = new Date();
    monthsBack.setDate(monthsBack.getDate() - 60);
    const old = days.filter((d) => new Date(`${d.date}T00:00:00`) < monthsBack).map((d) => longDate(d.date));
    if (old.length && !confirm(`${old.join(" and ")} is more than 2 months ago. Is the date right, with the right year?`)) return;
    const dateOf = new Map(days.flatMap((d) => d.rows.map((r) => [r.id, d.date] as const)));

    const checkedRows = draft.rows.map((r) => ({ ...r, error: rowProblem(r) ?? undefined, duplicate: false }));
    if (checkedRows.some((r) => r.error)) {
      keep({ ...draft, rows: checkedRows });
      return toast.error("Fix the rows marked in red.");
    }
    const yellow = draft.rows.filter((r) => r.check.length).length;
    if (yellow && !confirm(`${plural(yellow, "row")} still ${yellow === 1 ? "has" : "have"} yellow boxes. Save anyway?`)) return;

    setSaving(true);
    try {
      const res = await api.post(Endpoints.scanPages, {
        key: draft.key,
        page_date: draft.date,
        rows: draft.rows.map((r) => {
          const jars = Number(r.jars || 0);
          return {
            sale_date: dateOf.get(r.id),
            written: r.check.includes("name") ? null : r.written || null, // Learn only from checked names
            customer_id: r.customer_id,
            customer_name: r.name.trim(),
            jars,
            own_jars: r.ownJars === null ? jars : Number(r.ownJars || 0),
            price: r.price.trim() === "" ? null : Number(r.price),
            paid: Number(r.paid || 0),
            allow_duplicate: Boolean(r.allowDuplicate),
          };
        }),
      });
      toast.success(res.data.already_saved ? "This page was already saved" : `Saved ${plural(res.data.sales, "sale")}`);
      keep(null);
      setPhoto(null);
      window.scrollTo({ top: 0 });
      loadPages().catch(() => {});
    } catch (error: any) {
      const detail = error?.response?.data?.detail;
      if (detail?.rows) {
        const problems = new Map<number, any>(detail.rows.map((p: any) => [p.row, p]));
        keep({
          ...draft,
          rows: draft.rows.map((r, i) => ({
            ...r,
            error: problems.get(i)?.message,
            duplicate: Boolean(problems.get(i)?.duplicate),
          })),
        });
        toast.error(detail.message, { duration: 6000 });
      } else {
        toast.error(errorText(error, "Not saved. Check the internet and tap Save all again: it won't save twice."), {
          duration: 6000,
        });
      }
    } finally {
      setSaving(false);
    }
  };

  const undo = async (page: SavedPage) => {
    if (undoing) return;
    if (
      !confirm(
        `Undo the ${longDate(page.page_date)} page? Its ${plural(page.sales, "sale")} and ${shortRupees(page.paid)} paid will be removed.`
      )
    )
      return;
    setUndoing(page.id);
    try {
      const res = await api.post(Endpoints.undoScanPage(page.id));
      const later = res.data.changed_since;
      toast.success(
        later
          ? `Page undone. ${plural(later, "customer")} had newer changes: only this page's entries were removed.`
          : "Page undone. Everything is back as it was.",
        { duration: 6000 }
      );
      await loadPages();
    } catch (error) {
      toast.error(errorText(error, "Could not undo. Nothing was changed. Try again."), { duration: 6000 });
    } finally {
      setUndoing(null);
    }
  };

  // A removed row that started a day hands its date to the next row of that day
  const removeRow = (row: ScanRow) => {
    if (!draft) return;
    const i = draft.rows.findIndex((r) => r.id === row.id);
    const next = draft.rows[i + 1];
    keep({
      ...draft,
      rows: draft.rows
        .map((r) => (r === next && i > 0 && row.newDate != null && r.newDate == null ? { ...r, newDate: row.newDate } : r))
        .filter((r) => r.id !== row.id),
    });
  };

  const rows = draft?.rows ?? [];
  const days = draft ? daysOf(draft.date, rows) : [];
  const totalJars = sumOf(rows, "jars");
  const totalPaid = sumOf(rows, "paid");

  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // So the same photo can be chosen again
    readPhoto(file);
  };

  return (
    <main className="pt-2">
      <TopNav onMenuClick={() => setMenuOpen(true)} />
      <DrawerMenu isOpen={menuOpen} onClose={() => setMenuOpen(false)} />

      <div className="mx-auto max-w-2xl space-y-4 p-4">
        <h1 className="text-xl font-semibold text-[#045b68]">Scan Notebook Page</h1>

        <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={pick} />
        <input ref={galleryRef} type="file" accept="image/*" className="hidden" onChange={pick} />
        <div className="grid grid-cols-2 gap-3">
          <button className="btn flex items-center justify-center gap-2" disabled={reading} onClick={() => cameraRef.current?.click()}>
            <Camera size={20} /> Take photo
          </button>
          <button
            className="flex items-center justify-center gap-2 rounded-[18px] border border-[#0a7b86] bg-white p-3 font-semibold text-[#045b68]"
            disabled={reading}
            onClick={() => galleryRef.current?.click()}
          >
            <ImageIcon size={20} /> Choose photo
          </button>
        </div>

        {photo && (
          <div className={draft && !reading ? "sticky top-0 z-20" : ""}>
            <div className="h-[30vh] overflow-auto rounded-xl border bg-white shadow">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={photo}
                alt="Notebook page"
                onClick={() => setZoomed(!zoomed)}
                className={zoomed ? "w-[200%] max-w-none" : "w-full"}
              />
            </div>
          </div>
        )}

        {reading && <div className="card text-center text-[#045b68]">Reading the page… this can take up to 2 minutes.</div>}

        {photo && readError && !reading && (
          <div className="card space-y-3 text-center">
            <p className="text-red-700">{readError}</p>
            <button className="btn w-full" onClick={() => sendPhoto(photo)}>
              Try again with this photo
            </button>
          </div>
        )}

        {draft && !reading && (
          <>
            <div className="card space-y-2">
              <label className="block text-sm text-gray-600">
                {days.length > 1 ? "First date" : "Page date"}
                <input
                  type="date"
                  className={`input ${draft.date ? "" : "!border-yellow-500 !bg-yellow-100"}`}
                  max={today()}
                  value={draft.date}
                  onChange={(e) => keep({ ...draft, date: e.target.value })}
                />
              </label>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                <span>Rows: <b>{rows.length}</b></span>
                <span>Jars: <b>{totalJars}</b></span>
                <span>Paid: <b>{shortRupees(totalPaid)}</b></span>
                {draft.total !== null && <span className="text-gray-600">Total in book: <b>{shortRupees(draft.total)}</b></span>}
              </div>
              <p className="text-xs text-gray-600">
                {days.length > 1 && `This page has ${days.length} dates: check each one. `}
                Yellow boxes need checking. Tap one to mark it checked, or change it. Nothing is saved until you tap Save all.
              </p>
            </div>

            {days.map((day) => (
              <div key={day.starter?.id ?? "first"} className="space-y-4">
                {day.starter && (
                  <div className="rounded-2xl border-2 border-[#0a7b86] bg-[#dffbf7] p-3">
                    <label className="block text-sm font-medium text-[#045b68]">
                      New date from here
                      <input
                        type="date"
                        className={`input ${day.date ? "" : "!border-yellow-500 !bg-yellow-100"}`}
                        max={today()}
                        value={day.date}
                        onChange={(e) => changeRow(day.starter!.id, { newDate: e.target.value })}
                      />
                    </label>
                    <div className="mt-2 flex items-center justify-between gap-3 text-sm">
                      <span>
                        {plural(day.rows.length, "row")} · {plural(sumOf(day.rows, "jars"), "jar")} ·{" "}
                        {shortRupees(sumOf(day.rows, "paid"))} paid
                      </span>
                      <button
                        className="shrink-0 text-red-600 underline"
                        onClick={() => changeRow(day.starter!.id, { newDate: null })}
                      >
                        Remove date
                      </button>
                    </div>
                  </div>
                )}
                {day.rows.map((row, i) => (
                  <ScanRowCard
                    key={row.id}
                    row={row}
                    number={rows.indexOf(row) + 1}
                    people={people}
                    onChange={(changes) => changeRow(row.id, changes)}
                    onRemove={() => removeRow(row)}
                    onNewDate={i === 0 ? undefined : () => changeRow(row.id, { newDate: "" })}
                  />
                ))}
              </div>
            ))}

            <button
              className="w-full rounded-xl border border-dashed border-[#0a7b86] py-3 font-medium text-[#045b68]"
              onClick={() => keep({ ...draft, rows: [...rows, emptyRow()] })}
            >
              + Add row
            </button>
            <div className="grid grid-cols-3 gap-3">
              <button
                className="rounded-[18px] border border-red-300 bg-white font-medium text-red-600"
                disabled={saving}
                onClick={() => {
                  if (confirm("Throw away these rows? Nothing has been saved.")) {
                    keep(null);
                    setPhoto(null);
                  }
                }}
              >
                Discard
              </button>
              <button className="btn col-span-2 disabled:opacity-60" disabled={saving || !rows.length} onClick={save}>
                {saving ? "Saving…" : "Save all"}
              </button>
            </div>
          </>
        )}

        {!draft && !reading && (
          <div className="card">
            <h2 className="mb-2 font-semibold text-[#045b68]">Saved pages</h2>
            {pages.length === 0 && <p className="text-sm text-gray-500">No pages saved yet.</p>}
            {pages.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-3 border-t py-2">
                <div className={`min-w-0 ${p.undone_at ? "text-gray-400" : ""}`}>
                  <div className="font-medium">{longDate(p.page_date)}</div>
                  <div className="text-xs">
                    {plural(p.sales, "sale")} · {plural(p.jars, "jar")} · {shortRupees(p.paid)} paid
                  </div>
                </div>
                {p.undone_at ? (
                  <span className="shrink-0 text-sm text-gray-500">Undone</span>
                ) : (
                  <button
                    className="flex shrink-0 items-center gap-1 rounded-lg border border-red-300 px-3 py-2 text-sm font-medium text-red-600 disabled:opacity-50"
                    disabled={undoing !== null}
                    onClick={() => undo(p)}
                  >
                    <Undo2 size={16} /> {undoing === p.id ? "Undoing…" : "Undo"}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
