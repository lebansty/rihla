"use client";
import { useEffect, useId, useRef, useState } from "react";
import { Camera, FileText, Upload, X } from "lucide-react";
import imageCompression from "browser-image-compression";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/primitives";
import { DIAL_CODES, joinPhone } from "@/lib/phone";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

export function PhoneInput({ value, onChange, id, disabled }: { value: { dial: string; local: string }; onChange: (v: { dial: string; local: string }) => void; id?: string; disabled?: boolean }) {
  return (
    <div className="flex gap-2">
      <Select aria-label="Country code" className="w-28 shrink-0" value={value.dial} disabled={disabled} onChange={(e) => onChange({ ...value, dial: e.target.value })}>
        {DIAL_CODES.map((d) => (
          <option key={d.dial} value={d.dial}>
            {d.country} {d.dial}
          </option>
        ))}
      </Select>
      <Input id={id} type="tel" inputMode="numeric" autoComplete="tel-national" placeholder={value.dial === "+91" ? "98765 43210" : "50 123 4567"} value={value.local} disabled={disabled} onChange={(e) => onChange({ ...value, local: e.target.value.replace(/[^\d\s]/g, "") })} />
    </div>
  );
}

export const phoneValue = (v: { dial: string; local: string }) => joinPhone(v.dial, v.local);

export function OtpInput({ value, onChange, autoFocus, id }: { value: string; onChange: (v: string) => void; autoFocus?: boolean; id?: string }) {
  return (
    <Input
      id={id}
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))}
      inputMode="numeric"
      autoComplete="one-time-code"
      autoFocus={autoFocus}
      placeholder="••••••"
      className="h-14 text-center font-mono text-2xl tracking-[0.5em]"
      aria-label="One-time code"
    />
  );
}

const MAX_BYTES = 5 * 1024 * 1024;

/** File picker with "Take photo" (camera) and "Choose file"; compresses photos below 1.5 MB and shows a thumbnail. */
export function FileUpload({
  label,
  value,
  onChange,
  allowPdf = true,
  required,
  error,
  testId,
}: {
  label: string;
  value: File | null;
  onChange: (f: File | null) => void;
  allowPdf?: boolean;
  required?: boolean;
  error?: string;
  testId?: string;
}) {
  const t = useT();
  const id = useId();
  const cameraRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    if (value && value.type.startsWith("image/")) {
      const url = URL.createObjectURL(value);
      setPreview(url);
      return () => URL.revokeObjectURL(url);
    }
    setPreview(null);
  }, [value]);

  async function handle(file: File | undefined) {
    setLocalError(null);
    if (!file) return;
    const okType = file.type.startsWith("image/") || (allowPdf && file.type === "application/pdf");
    if (!okType) return setLocalError(allowPdf ? "Use a JPG, PNG or PDF file" : "Use a photo (JPG or PNG)");
    let out = file;
    if (file.type.startsWith("image/") && (file.size > 1.4 * 1024 * 1024 || !["image/jpeg", "image/png"].includes(file.type))) {
      setBusy(true);
      try {
        const blob = await imageCompression(file, { maxSizeMB: 1.4, maxWidthOrHeight: 2200, useWebWorker: true, fileType: "image/jpeg", initialQuality: 0.82 });
        out = new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
      } catch {
        setLocalError("Could not process this photo. Try another one.");
        setBusy(false);
        return;
      }
      setBusy(false);
    }
    if (out.size > MAX_BYTES) return setLocalError("File must be 5 MB or smaller");
    onChange(out);
  }

  const err = localError ?? error;
  return (
    <div className="flex flex-col gap-1.5" data-testid={testId}>
      <span className="text-sm font-medium text-navy-800">
        {label}
        {required ? <span className="text-red-500"> *</span> : null}
      </span>
      <div className={cn("flex items-center gap-3 rounded-lg border border-dashed p-3", err ? "border-red-300 bg-red-50/40" : "border-navy-100 bg-navy-50/40")}>
        <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-md bg-white ring-1 ring-navy-100">
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="Preview" className="size-full object-cover" />
          ) : value ? (
            <FileText className="size-7 text-navy-600" />
          ) : (
            <Upload className="size-6 text-slate-300" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          {value ? (
            <div className="flex items-center gap-2">
              <p className="truncate text-sm font-medium">{value.name}</p>
              <span className="shrink-0 text-xs text-slate-500">{(value.size / 1024 / 1024).toFixed(2)} MB</span>
              <button type="button" className="ms-auto rounded p-1 text-slate-400 hover:text-red-600" onClick={() => onChange(null)} aria-label="Remove file">
                <X className="size-4" />
              </button>
            </div>
          ) : (
            <p className="text-xs text-slate-500">{allowPdf ? "Photo or PDF, max 5 MB" : "Photo, max 5 MB"}</p>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="brand" onClick={() => cameraRef.current?.click()} loading={busy}>
              <Camera /> {t("upload.takePhoto")}
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => fileRef.current?.click()} disabled={busy}>
              <Upload /> {value ? t("upload.replace") : t("upload.chooseFile")}
            </Button>
          </div>
        </div>
      </div>
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => void handle(e.target.files?.[0]).finally(() => (e.target.value = ""))} />
      <input id={id} ref={fileRef} type="file" accept={allowPdf ? "image/jpeg,image/png,application/pdf" : "image/jpeg,image/png"} className="hidden" data-testid={testId ? `${testId}-input` : undefined} onChange={(e) => void handle(e.target.files?.[0]).finally(() => (e.target.value = ""))} />
      {err ? <p className="text-sm text-red-600">{err}</p> : null}
    </div>
  );
}
