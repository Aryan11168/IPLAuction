import type { Metadata, Viewport } from "next";
import { Inter, Space_Grotesk } from "next/font/google";
import { ThemeProvider } from "@/components/ThemeProvider";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Auction Arena — Real-Time Multiplayer Cricket Auction",
  description:
    "Host and play live 10-franchise IPL & Legends cricket auctions with friends on phones, smart AI managers, customizable rules, QR room joining, and 100-point squad rankings.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#060b18",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${spaceGrotesk.variable} dark`}>
      <body className="font-sans antialiased text-[var(--text-primary)] min-h-dvh selection:bg-amber-400/30 selection:text-amber-100">
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
