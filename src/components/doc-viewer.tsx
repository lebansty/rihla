"use client";
import { useEffect, useState } from "react";
import { FileText, RotateCw, X, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/button";

export interface ViewerDoc {
  id: string;
  label: string;
  mimeType: string;
}

/** Document viewer with zoom and rotate (images and PDFs), served through short-lived signed URLs. */
export function DocViewer({ docs }: { docs: ViewerDoc[] }) {
  const [open, setOpen] = useState<ViewerDoc | null>(null);
  const [zoom, setZoom] = useState(1);
  const [rot, setRot] = useState(0);
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setZoom(1);
    setRot(0);
    setUrl(null);
    setError(null);
    fetch(`/api/documents/${open.id}?json=1`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("Could not load document"))))
      .then((d: { url: string }) => setUrl(d.url))
      .catch((e: Error) => setError(e.message));
  }, [open]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      <div className="flex flex-wrap gap-3">
        {docs.map((d) => (
          <button key={d.id} type="button" onClick={() => setOpen(d)} className="group w-36 overflow-hidden rounded-lg border border-navy-100 bg-white text-start hover:border-brand-400" data-testid="doc-thumb">
            {d.mimeType.startsWith("image/") ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/api/documents/${d.id}`} alt={d.label} className="h-24 w-full object-cover" />
            ) : (
              <div className="flex h-24 items-center justify-center bg-navy-50">
                <FileText className="size-8 text-navy-600" />
              </div>
            )}
            <p className="truncate px-2 py-1 text-xs font-medium">{d.label}</p>
          </button>
        ))}
      </div>
      {open && (
        <div className="fixed inset-0 z-[1000] flex flex-col bg-navy-950/90" role="dialog" aria-modal aria-label={open.label} data-testid="doc-viewer">
          <div className="flex items-center gap-2 bg-navy-900 px-4 py-2 text-white">
            <p className="flex-1 truncate font-semibold">{open.label}</p>
            <Button size="icon" variant="ghost" className="text-white hover:bg-white/10" onClick={() => setZoom((z) => Math.max(0.25, z - 0.25))} aria-label="Zoom out">
              <ZoomOut />
            </Button>
            <span className="w-12 text-center text-sm tabular-nums">{Math.round(zoom * 100)}%</span>
            <Button size="icon" variant="ghost" className="text-white hover:bg-white/10" onClick={() => setZoom((z) => Math.min(4, z + 0.25))} aria-label="Zoom in">
              <ZoomIn />
            </Button>
            <Button size="icon" variant="ghost" className="text-white hover:bg-white/10" onClick={() => setRot((r) => (r + 90) % 360)} aria-label="Rotate" data-testid="doc-rotate">
              <RotateCw />
            </Button>
            <Button size="icon" variant="ghost" className="text-white hover:bg-white/10" onClick={() => setOpen(null)} aria-label="Close">
              <X />
            </Button>
          </div>
          <div className="flex flex-1 items-center justify-center overflow-auto p-6">
            {error && <p className="text-white">{error}</p>}
            {!url && !error && <span className="size-8 animate-spin rounded-full border-4 border-white border-t-transparent" />}
            {url && (
              <div style={{ transform: `scale(${zoom}) rotate(${rot}deg)`, transition: "transform .2s" }} className="origin-center">
                {open.mimeType.startsWith("image/") ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={url} alt={open.label} className="max-h-[80vh] max-w-[85vw] bg-white shadow-2xl" />
                ) : (
                  <iframe src={url} title={open.label} className="h-[80vh] w-[min(85vw,800px)] bg-white shadow-2xl" />
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
