"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Check, Copy } from "lucide-react";

interface QrCodeCardProps {
  url: string;
  roomCode: string;
}

export function QrCodeCard({ url, roomCode }: QrCodeCardProps) {
  const [dataUrl, setDataUrl] = useState<string>("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    QRCode.toDataURL(url, {
      width: 220,
      margin: 2,
      color: { dark: "#060b18", light: "#f8fafc" },
    })
      .then(setDataUrl)
      .catch(() => {});
  }, [url]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="stadium-panel-gold rounded-2xl p-5 flex flex-col items-center gap-3 text-center">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-300">
        Scan to Join from Phone
      </p>
      <div className="rounded-xl overflow-hidden bg-slate-50 p-2 shadow-inner">
        {dataUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={dataUrl}
            alt={`QR code to join auction room ${roomCode}`}
            className="w-44 h-44 sm:w-48 sm:h-48"
          />
        ) : (
          <div className="w-44 h-44 flex items-center justify-center text-slate-600 text-xs">
            Generating QR…
          </div>
        )}
      </div>
      <div className="w-full space-y-2">
        <div className="font-mono text-2xl sm:text-3xl font-extrabold tracking-[0.28em] text-amber-300">
          {roomCode}
        </div>
        <button
          type="button"
          onClick={copy}
          className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-slate-600/60 px-3 py-2 text-xs font-medium text-slate-100 transition-colors cursor-pointer"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? "Invite Link Copied!" : "Copy Invite URL"}</span>
        </button>
      </div>
    </div>
  );
}
