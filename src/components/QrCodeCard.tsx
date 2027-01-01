"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Check, Copy, Wifi } from "lucide-react";

interface QrCodeCardProps {
  url: string;
  roomCode: string;
}

export function QrCodeCard({ url, roomCode }: QrCodeCardProps) {
  const [resolvedUrl, setResolvedUrl] = useState<string>(url);
  const [isLanUrl, setIsLanUrl] = useState(false);
  const [dataUrl, setDataUrl] = useState<string>("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    setResolvedUrl(url);
    setIsLanUrl(false);

    // If running locally on localhost/127.0.0.1, rewrite QR URL to this Mac's Wi-Fi LAN IP
    // so phones on the same Wi-Fi network can actually open the invite link!
    try {
      const parsed = new URL(url);
      if (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost") {
        fetch("/api/network-info")
          .then((r) => r.json())
          .then((d: { ok?: boolean; lanIp?: string | null }) => {
            if (!active || !d?.ok || !d.lanIp) return;
            parsed.hostname = d.lanIp;
            setResolvedUrl(parsed.toString());
            setIsLanUrl(true);
          })
          .catch(() => {});
      }
    } catch {
      // ignore invalid URL
    }

    return () => {
      active = false;
    };
  }, [url]);

  useEffect(() => {
    QRCode.toDataURL(resolvedUrl, {
      width: 240,
      margin: 2,
      color: { dark: "#080C17", light: "#f8fafc" },
    })
      .then(setDataUrl)
      .catch(() => {});
  }, [resolvedUrl]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(resolvedUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="rounded-2xl bg-[#101827] border border-[#C6F432]/35 p-5 flex flex-col items-center gap-3 text-center">
      <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#C6F432]">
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
        <div className="font-mono text-2xl sm:text-3xl font-extrabold tracking-[0.28em] text-[#C6F432]">
          {roomCode}
        </div>
        <div className="text-[10px] font-mono text-slate-300 bg-[#080C17] border border-white/10 rounded-lg px-2.5 py-1.5 break-all">
          {resolvedUrl}
        </div>
        {isLanUrl && (
          <div className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-300">
            <Wifi className="w-3 h-3" />
            <span>Phone must be on the same Wi-Fi network</span>
          </div>
        )}
        <button
          type="button"
          onClick={copy}
          className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 px-3 py-2 text-xs font-semibold text-white transition-colors cursor-pointer"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-[#C6F432]" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? "Invite Link Copied!" : "Copy Invite URL"}</span>
        </button>
      </div>
    </div>
  );
}
