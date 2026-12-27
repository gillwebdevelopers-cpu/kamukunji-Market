"use client";

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { X } from "lucide-react";

type UploadProgress = (percentage: number) => void;
type UploadTask = (reportProgress: UploadProgress) => Promise<void>;
type UploadState = {
  id: string;
  label: string;
  percentage: number;
  error: string;
  complete: boolean;
};

type BackgroundUploads = {
  startUpload: (label: string, task: UploadTask) => void;
};

const BackgroundUploadsContext = createContext<BackgroundUploads | null>(null);

export function useBackgroundUploads() {
  const context = useContext(BackgroundUploadsContext);
  if (!context) throw new Error("useBackgroundUploads must be used within BackgroundUploadProvider.");
  return context;
}

export default function BackgroundUploadProvider({ children }: { children: ReactNode }) {
  const [uploads, setUploads] = useState<UploadState[]>([]);

  const startUpload = useCallback((label: string, task: UploadTask) => {
    const id = crypto.randomUUID();
    setUploads((current) => [...current, { id, label, percentage: 0, error: "", complete: false }]);
    void task((percentage) => {
      setUploads((current) => current.map((upload) =>
        upload.id === id
          ? { ...upload, percentage: Math.min(99, Math.max(upload.percentage, percentage)) }
          : upload,
      ));
    }).then(() => {
      setUploads((current) => current.map((upload) =>
        upload.id === id ? { ...upload, percentage: 100, complete: true } : upload,
      ));
    }).catch((uploadError: unknown) => {
      setUploads((current) => current.map((upload) =>
        upload.id === id
          ? {
              ...upload,
              error: uploadError instanceof Error ? uploadError.message : "Upload failed.",
            }
          : upload,
      ));
    });
  }, []);

  const dismissUpload = (id: string) => {
    setUploads((current) => current.filter((upload) => upload.id !== id));
  };

  return (
    <BackgroundUploadsContext.Provider value={{ startUpload }}>
      {children}
      {uploads.length > 0 && (
        <aside aria-label="Background uploads" className="fixed bottom-20 right-4 z-[70] w-[min(22rem,calc(100vw-2rem))] space-y-2">
          {uploads.map((upload) => (
            <section key={upload.id} className="rounded-xl border border-amber-400/60 bg-[#0B192C] p-4 text-white shadow-2xl">
              <div className="flex items-start justify-between gap-3">
                <p className="text-sm font-bold">{upload.error ? `${upload.label} failed` : upload.complete ? `${upload.label} published` : upload.label}</p>
                {(upload.error || upload.complete) && (
                  <button type="button" onClick={() => dismissUpload(upload.id)} aria-label={`Dismiss ${upload.label} upload`} className="text-white/70 hover:text-white">
                    <X aria-hidden="true" className="h-4 w-4" />
                  </button>
                )}
              </div>
              {upload.error ? (
                <p role="alert" className="mt-2 text-xs text-red-300">{upload.error}</p>
              ) : (
                <>
                  <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/20">
                    <div className="h-full rounded-full bg-[#F59E0B] transition-[width] duration-200" style={{ width: `${upload.percentage}%` }} />
                  </div>
                  <p className="mt-1 text-right text-xs font-semibold text-amber-300">{upload.percentage}%</p>
                </>
              )}
            </section>
          ))}
        </aside>
      )}
    </BackgroundUploadsContext.Provider>
  );
}
