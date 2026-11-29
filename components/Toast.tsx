"use client";

import { useCallback, useEffect, useState } from "react";

export type ToastMsg = { text: string; kind: "ok" | "warn"; id: number };

export function useToast() {
  const [toast, setToast] = useState<ToastMsg | null>(null);
  const show = useCallback((text: string, kind: "ok" | "warn" = "ok") => setToast({ text, kind, id: Date.now() }), []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.kind === "warn" ? 4500 : 2600);
    return () => clearTimeout(t);
  }, [toast]);
  const node = toast ? (
    <div key={toast.id} className={`toast toast-${toast.kind}`} role="status" onClick={() => setToast(null)}>
      {toast.text}
    </div>
  ) : null;
  return { show, node };
}
