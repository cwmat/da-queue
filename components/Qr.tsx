"use client";

import QRCode from "qrcode";
import { useEffect, useState } from "react";

export function Qr({ value, className }: { value: string; className?: string }) {
  const [svg, setSvg] = useState("");
  useEffect(() => {
    if (!value) return;
    QRCode.toString(value, {
      type: "svg",
      margin: 1,
      errorCorrectionLevel: "M",
      color: { dark: "#050506", light: "#fff5df" },
    }).then(setSvg);
  }, [value]);
  return <div className={`qr ${className ?? ""}`} role="img" aria-label="QR code" dangerouslySetInnerHTML={{ __html: svg }} />;
}
