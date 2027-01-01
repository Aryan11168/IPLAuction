import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { FranchiseTemplate, PlayerRole } from "./types";

export const LAKH = 100_000;
export const CRORE = 10_000_000;

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Formats integer Indian Rupees into broadcast-friendly strings.
 * Examples:
 *  - 130_00_00_000 -> "₹130 Cr"
 *  - 19_75_00_000  -> "₹19.75 Cr"
 *  - 50_00_000     -> "₹50 L"
 *  - 5_00_000      -> "₹5 L"
 */
export function formatINR(rupees: number, compact = true): string {
  const safe = Math.max(0, Math.round(rupees));
  if (safe === 0) return "₹0";
  if (safe >= CRORE) {
    const cr = safe / CRORE;
    const formatted = Number.isInteger(cr)
      ? cr.toString()
      : cr.toFixed(2).replace(/\.?0+$/, "");
    return compact ? `₹${formatted} Cr` : `₹${formatted} Crore`;
  }
  if (safe >= LAKH) {
    const l = safe / LAKH;
    const formatted = Number.isInteger(l)
      ? l.toString()
      : l.toFixed(2).replace(/\.?0+$/, "");
    return compact ? `₹${formatted} L` : `₹${formatted} Lakh`;
  }
  return `₹${safe.toLocaleString("en-IN")}`;
}

export function formatIncrement(rupees: number): string {
  return `+${formatINR(rupees)}`;
}

export function getCountryFlag(country: string): string {
  const flags: Record<string, string> = {
    India: "🇮🇳",
    Australia: "🇦🇺",
    England: "🏴󠁧󠁢󠁥󠁮󠁧󠁿",
    "South Africa": "🇿🇦",
    "West Indies": "🌴",
    "New Zealand": "🇳🇿",
    Pakistan: "🇵🇰",
    "Sri Lanka": "🇱🇰",
    Afghanistan: "🇦🇫",
    Bangladesh: "🇧🇩",
    Zimbabwe: "🇿🇼",
    Ireland: "🇮🇪",
    Netherlands: "🇳🇱",
    Nepal: "🇳🇵",
    Scotland: "🏴󠁧󠁢󠁳󠁣󠁴󠁿",
    USA: "🇺🇸",
  };
  return flags[country] || "🏏";
}

export function getCountryCode(country: string): string {
  const codes: Record<string, string> = {
    India: "IND",
    Australia: "AUS",
    England: "ENG",
    "South Africa": "SA",
    "West Indies": "WI",
    "New Zealand": "NZ",
    Pakistan: "PAK",
    "Sri Lanka": "SL",
    Afghanistan: "AFG",
    Bangladesh: "BAN",
    Zimbabwe: "ZIM",
    Ireland: "IRE",
    Netherlands: "NED",
    Nepal: "NEP",
  };
  return codes[country] || country.slice(0, 3).toUpperCase();
}

export function getRoleMeta(role: PlayerRole): {
  short: string;
  label: string;
  badgeClass: string;
  accentHex: string;
} {
  switch (role) {
    case "Batter":
      return {
        short: "BAT",
        label: "Batter",
        badgeClass: "bg-sky-500/20 text-sky-300 border-sky-400/40",
        accentHex: "#38BDF8",
      };
    case "Wicketkeeper":
      return {
        short: "WK",
        label: "Wicketkeeper",
        badgeClass: "bg-violet-500/20 text-violet-300 border-violet-400/40",
        accentHex: "#A78BFA",
      };
    case "All-Rounder":
      return {
        short: "AR",
        label: "All-Rounder",
        badgeClass: "bg-amber-500/20 text-amber-300 border-amber-400/40",
        accentHex: "#F5B942",
      };
    case "Fast Bowler":
      return {
        short: "PACE",
        label: "Fast Bowler",
        badgeClass: "bg-rose-500/20 text-rose-300 border-rose-400/40",
        accentHex: "#FB7185",
      };
    case "Spinner":
      return {
        short: "SPIN",
        label: "Spinner",
        badgeClass: "bg-emerald-500/20 text-emerald-300 border-emerald-400/40",
        accentHex: "#34D399",
      };
  }
}

export const FRANCHISES: FranchiseTemplate[] = [
  {
    id: "csk",
    code: "CSK",
    name: "Chennai Super Kings",
    shortName: "Chennai",
    city: "Chennai",
    primaryColor: "#EAB308",
    secondaryColor: "#1E3A8A",
    accentColor: "#FDE047",
    defaultPersonality: "balanced",
  },
  {
    id: "mi",
    code: "MI",
    name: "Mumbai Indians",
    shortName: "Mumbai",
    city: "Mumbai",
    primaryColor: "#2563EB",
    secondaryColor: "#1E3A8A",
    accentColor: "#F5B942",
    defaultPersonality: "aggressive",
  },
  {
    id: "rcb",
    code: "RCB",
    name: "Royal Challengers Bengaluru",
    shortName: "Bengaluru",
    city: "Bengaluru",
    primaryColor: "#DC2626",
    secondaryColor: "#111827",
    accentColor: "#F5B942",
    defaultPersonality: "aggressive",
  },
  {
    id: "kkr",
    code: "KKR",
    name: "Kolkata Knight Riders",
    shortName: "Kolkata",
    city: "Kolkata",
    primaryColor: "#7C3AED",
    secondaryColor: "#2E1065",
    accentColor: "#FBBF24",
    defaultPersonality: "analytics",
  },
  {
    id: "srh",
    code: "SRH",
    name: "Sunrisers Hyderabad",
    shortName: "Hyderabad",
    city: "Hyderabad",
    primaryColor: "#EA580C",
    secondaryColor: "#1C1917",
    accentColor: "#FB923C",
    defaultPersonality: "aggressive",
  },
  {
    id: "dc",
    code: "DC",
    name: "Delhi Capitals",
    shortName: "Delhi",
    city: "Delhi",
    primaryColor: "#0284C7",
    secondaryColor: "#1E293B",
    accentColor: "#F43F5E",
    defaultPersonality: "balanced",
  },
  {
    id: "rr",
    code: "RR",
    name: "Rajasthan Royals",
    shortName: "Rajasthan",
    city: "Jaipur",
    primaryColor: "#DB2777",
    secondaryColor: "#1E3A8A",
    accentColor: "#F472B6",
    defaultPersonality: "analytics",
  },
  {
    id: "pbks",
    code: "PBKS",
    name: "Punjab Kings",
    shortName: "Punjab",
    city: "Mohali",
    primaryColor: "#E11D48",
    secondaryColor: "#334155",
    accentColor: "#E2E8F0",
    defaultPersonality: "aggressive",
  },
  {
    id: "gt",
    code: "GT",
    name: "Gujarat Titans",
    shortName: "Gujarat",
    city: "Ahmedabad",
    primaryColor: "#0D9488",
    secondaryColor: "#0F172A",
    accentColor: "#F5B942",
    defaultPersonality: "economical",
  },
  {
    id: "lsg",
    code: "LSG",
    name: "Lucknow Super Giants",
    shortName: "Lucknow",
    city: "Lucknow",
    primaryColor: "#06B6D4",
    secondaryColor: "#1E293B",
    accentColor: "#F97316",
    defaultPersonality: "economical",
  },
];

export function generateRoomCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // unambiguous characters
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function csvEscape(value: string | number | null | undefined): string {
  let s = value === null || value === undefined ? "" : String(value);
  // Defend spreadsheet apps against CSV formula injection
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}
