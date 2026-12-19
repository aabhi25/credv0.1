"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import Papa from "papaparse";
import { Download, FileSpreadsheet, Loader2, UploadCloud } from "lucide-react";
import { Button, inputClass } from "@/components/ui";
import { MAX_BULK_ROWS, UPLOAD_CHUNK_ROWS, type UploadRow } from "@/lib/bulk/constants";
import { createBulkUpload, finishBulkUpload, uploadBulkRows } from "./actions";

const COLUMNS = ["name", "mobile", "pan", "dob", "address", "pincode", "state", "income"] as const;

// Common header spellings, e.g. "PIN Code", "Date of Birth", "Monthly Income".
const HEADER_ALIASES: Record<string, (typeof COLUMNS)[number]> = {
  fullname: "name",
  customername: "name",
  applicantname: "name",
  phone: "mobile",
  mobileno: "mobile",
  mobilenumber: "mobile",
  panno: "pan",
  pannumber: "pan",
  dateofbirth: "dob",
  pin: "pincode",
  postal: "pincode",
  postalcode: "pincode",
  monthlyincome: "income",
};

const normaliseHeader = (h: string) => {
  const key = h.trim().toLowerCase().replace(/[^a-z]/g, "");
  return HEADER_ALIASES[key] ?? key;
};

const EXAMPLE = ["Asha Verma", "9876543210", "ABCDE1234F", "14/05/1990", '"12 MG Road, Indiranagar, Bengaluru"', "560038", "Karnataka", "65000"];
const TRIES = 3;

type Program = { id: string; name: string; needsIncome: boolean; blocked: string | null };
type Parsed = { fileName: string; rows: UploadRow[] };

export function NewBulkUpload({ programs, initialProgram }: { programs: Program[]; initialProgram?: string }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [programId, setProgramId] = useState(programs.some((p) => p.id === initialProgram) ? initialProgram! : (programs[0]?.id ?? ""));
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [sent, setSent] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);

  const program = programs.find((p) => p.id === programId);
  const columns = program?.needsIncome ? COLUMNS : COLUMNS.filter((c) => c !== "income");
  const template = [columns, EXAMPLE.slice(0, columns.length)].map((r) => r.join(",")).join("\n");
  const uploading = sent !== null;

  const read = (file: File) => {
    setError(null);
    setParsed(null);
    if (!/\.csv$/i.test(file.name)) {
      setError("Upload a CSV file. In Excel, use File → Save As → CSV.");
      return;
    }
    setReading(true);
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: "greedy",
      transformHeader: normaliseHeader,
      complete: (result) => {
        setReading(false);
        const missing = columns.filter((c) => !result.meta.fields?.includes(c));
        if (missing.length) return setError(`Missing column(s): ${missing.join(", ")}. Download the template to see the columns.`);
        if (result.data.length === 0) return setError("The file has no rows.");
        if (result.data.length > MAX_BULK_ROWS) {
          return setError(
            `This file has ${result.data.length.toLocaleString("en-IN")} rows; the most in one file is ${MAX_BULK_ROWS.toLocaleString("en-IN")}. Split it into smaller files.`,
          );
        }
        const cut = (v: unknown) => String(v ?? "").slice(0, 300);
        setParsed({
          fileName: file.name,
          rows: result.data.map((r) => ({
            name: cut(r.name),
            mobile: cut(r.mobile),
            pan: cut(r.pan),
            dob: cut(r.dob),
            address: cut(r.address),
            state: cut(r.state),
            pincode: cut(r.pincode),
            monthlyIncome: cut(r.income),
          })),
        });
      },
      error: (err) => {
        setReading(false);
        setError(err.message);
      },
    });
  };

  const upload = async () => {
    if (!parsed || !program) return;
    setError(null);
    setSent(0);
    try {
      const created = await createBulkUpload(program.id, parsed.fileName, parsed.rows.length);
      if (!created.id) throw new Error(created.error ?? "Couldn't start the upload");
      for (let start = 0; start < parsed.rows.length; start += UPLOAD_CHUNK_ROWS) {
        const chunk = parsed.rows.slice(start, start + UPLOAD_CHUNK_ROWS);
        // Line numbers count the header as line 1, like a spreadsheet.
        for (let attempt = 1; ; attempt++) {
          const res = await uploadBulkRows(created.id, start + 2, chunk).catch(() => ({ error: "The connection dropped" }));
          if (!res.error) break;
          if (attempt >= TRIES) throw new Error(`Upload stopped at row ${start + 2}: ${res.error}`);
          await new Promise((r) => setTimeout(r, 1000 * attempt));
        }
        setSent(Math.min(start + UPLOAD_CHUNK_ROWS, parsed.rows.length));
      }
      const done = await finishBulkUpload(created.id);
      if (done.error) throw new Error(done.error);
      router.push(`/admin/bulk/${created.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The upload failed. Try again.");
      setSent(null);
    }
  };

  if (programs.length === 0) return <p className="p-5 text-sm text-slate-500">Create a program first; each bulk check runs against one.</p>;

  return (
    <div className="space-y-4 p-5">
      <label className="block max-w-sm">
        <span className="mb-1 block text-xs font-medium text-slate-600">Program</span>
        <select value={programId} onChange={(e) => setProgramId(e.target.value)} disabled={uploading} className={inputClass}>
          {programs.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        {program?.blocked && <span className="mt-1 block text-xs text-amber-700">Checks can&apos;t run on this program now: {program.blocked}.</span>}
      </label>

      <div
        role="button"
        tabIndex={0}
        onClick={() => !uploading && inputRef.current?.click()}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && !uploading && inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const file = e.dataTransfer.files[0];
          if (file && !uploading) read(file);
        }}
        className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors ${
          dragging ? "border-navy-500 bg-navy-50" : "border-slate-300 hover:border-navy-300 hover:bg-slate-50"
        }`}
      >
        {reading ? (
          <Loader2 className="h-8 w-8 animate-spin text-navy-500" />
        ) : parsed ? (
          <FileSpreadsheet className="h-8 w-8 text-navy-700" />
        ) : (
          <UploadCloud className="h-8 w-8 text-navy-500" />
        )}
        <p className="mt-3 text-sm font-medium text-slate-800">
          {reading ? "Reading the file…" : parsed ? `${parsed.fileName} · ${parsed.rows.length.toLocaleString("en-IN")} rows` : "Drop a CSV here or click to browse"}
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Columns: {columns.join(", ")}
          {program?.needsIncome && " (monthly)"} · up to {MAX_BULK_ROWS.toLocaleString("en-IN")} rows
        </p>
        <a
          href={`data:text/csv;charset=utf-8,${encodeURIComponent(template)}`}
          download="credcap-bulk-template.csv"
          onClick={(e) => e.stopPropagation()}
          className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-navy-700 hover:text-navy-900"
        >
          <Download className="h-3.5 w-3.5" /> Download template
        </a>
        <input
          ref={inputRef}
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) read(file);
            e.target.value = "";
          }}
        />
      </div>

      {error && <p className="rounded-lg bg-rose-50 px-4 py-2.5 text-sm text-rose-700 ring-1 ring-rose-200">{error}</p>}

      {uploading && parsed && (
        <div>
          <div className="mb-1 flex justify-between text-xs text-slate-600">
            <span>Uploading and checking the rows…</span>
            <span className="tabular-nums">
              {sent.toLocaleString("en-IN")} of {parsed.rows.length.toLocaleString("en-IN")}
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-navy-700 transition-all" style={{ width: `${(sent / parsed.rows.length) * 100}%` }} />
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={upload} disabled={!parsed || uploading || reading}>
          {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <UploadCloud className="h-4 w-4" />}
          {uploading ? "Uploading…" : "Upload and review"}
        </Button>
        <p className="text-xs text-slate-500">Nothing is sent to the bureau yet: you&apos;ll see what will be checked first.</p>
      </div>
    </div>
  );
}
