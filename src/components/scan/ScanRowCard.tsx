"use client";
import { useState } from "react";
import { Trash2 } from "lucide-react";
import { type Field, type Person, type ScanRow } from "@/lib/scanPage";

/** One notebook line. Every cell can be edited; yellow ones have not been checked yet. */
export default function ScanRowCard({
  row,
  number,
  people,
  onChange,
  onRemove,
  onNewDate,
}: {
  row: ScanRow;
  number: number;
  people: Person[];
  onChange: (changes: Partial<ScanRow>) => void;
  onRemove: () => void;
  onNewDate?: () => void; // Missing on a row that already starts a day
}) {
  const [searching, setSearching] = useState(false);

  const typed = row.name.trim().toLowerCase();
  const matches = searching
    ? people.filter((p) => p.name.toLowerCase().includes(typed)).slice(0, 8)
    : [];

  const checked = (field: Field) => row.check.filter((f) => f !== field);
  const cell = (yellow: boolean) =>
    `w-full min-w-0 rounded-lg border px-2 py-2 ${
      yellow ? "bg-yellow-100 border-yellow-500" : "bg-white border-[#e8e2d8]"
    }`;

  const choose = (person: Person) => {
    onChange({
      customer_id: person.customer_id,
      name: person.name,
      price: person.price === null ? row.price : String(person.price),
      check: checked("name"),
    });
    setSearching(false);
  };

  const typeName = (name: string) => {
    // The same name typed in full is that customer; anything else is a walk-in
    const same = people.find((p) => p.name.trim().toLowerCase() === name.trim().toLowerCase());
    onChange({
      name,
      customer_id: same?.customer_id ?? null,
      ...(same && same.price !== null ? { price: String(same.price) } : {}),
      check: checked("name"),
    });
    setSearching(true);
  };

  const jars = Number(row.jars || 0);
  const status = !row.name.trim() ? "" : row.customer_id ? "" : "Walk-in";

  return (
    <div className={`card !p-3 ${row.error ? "ring-2 ring-red-400" : ""}`}>
      <div className="flex items-center justify-between gap-2 text-xs text-gray-500">
        <span className="min-w-0 break-words">
          {number}. {row.written ? <>Book: <b className="text-gray-700">{row.written}</b></> : "Added by you"}
          {status && <span className="ml-2 rounded-full bg-gray-200 px-2 py-0.5 text-gray-700">{status}</span>}
        </span>
        <button onClick={onRemove} aria-label={`Remove row ${number}`} className="shrink-0 p-1 text-red-600">
          <Trash2 size={18} />
        </button>
      </div>

      <div className="relative mt-1">
        <input
          aria-label="Customer"
          className={cell(row.check.includes("name"))}
          placeholder="Customer name"
          value={row.name}
          onChange={(e) => typeName(e.target.value)}
          onFocus={(e) => {
            e.target.select();
            onChange({ check: checked("name") });
          }}
          onBlur={() => setTimeout(() => setSearching(false), 150)}
        />
        {matches.length > 0 && (
          <ul className="absolute z-30 mt-1 max-h-60 w-full overflow-auto rounded-lg border bg-white shadow-lg">
            {matches.map((p) => (
              <li key={`${p.customer_id}-${p.name}`}>
                <button
                  className="flex w-full justify-between gap-2 px-3 py-2 text-left hover:bg-[#dffbf7]"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choose(p)}
                >
                  <span className="min-w-0 break-words">{p.name}</span>
                  <span className="shrink-0 text-sm text-gray-500">
                    {p.customer_id ? "" : "walk-in "}
                    {p.price !== null && `₹${p.price}`}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-2 grid grid-cols-4 gap-2">
        <label className="text-xs text-gray-600">
          Jars
          <input
            inputMode="numeric"
            className={cell(row.check.includes("jars"))}
            value={row.jars}
            onFocus={() => onChange({ check: checked("jars") })}
            onChange={(e) => onChange({ jars: e.target.value, check: checked("jars") })}
          />
        </label>
        <label className="text-xs text-gray-600">
          Own jars
          <input
            inputMode="numeric"
            className={cell(false)}
            value={row.ownJars ?? row.jars}
            onChange={(e) => onChange({ ownJars: e.target.value })}
          />
        </label>
        <label className="text-xs text-gray-600">
          Price
          <input
            inputMode="decimal"
            className={cell(jars > 0 && row.price === "")}
            value={row.price}
            onChange={(e) => onChange({ price: e.target.value })}
          />
        </label>
        <label className="text-xs text-gray-600">
          Paid
          <input
            inputMode="decimal"
            className={cell(row.check.includes("paid"))}
            value={row.paid}
            onFocus={() => onChange({ check: checked("paid") })}
            onChange={(e) => onChange({ paid: e.target.value, check: checked("paid") })}
          />
        </label>
      </div>

      {onNewDate && (
        <button onClick={onNewDate} className="mt-2 text-xs text-[#045b68] underline">
          New date starts here
        </button>
      )}

      {!jars && Number(row.paid) > 0 && <p className="mt-1 text-xs text-gray-600">No jars: saved as a payment only.</p>}

      {row.error && (
        <div className="mt-2 text-sm text-red-700">
          {row.error}
          {row.duplicate && (
            <button
              className="ml-2 font-semibold underline"
              onClick={() => onChange({ allowDuplicate: true, error: undefined })}
            >
              It&apos;s a real second sale
            </button>
          )}
        </div>
      )}
      {row.allowDuplicate && !row.error && <p className="mt-1 text-xs text-gray-600">Will be saved as a second sale.</p>}
    </div>
  );
}
