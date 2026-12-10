import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Perps Setup Scanner — Clean Perpetuals Trading Setups",
  description:
    "Analisa setup perpetual futures untuk top coin bervolume tinggi dengan Entry, TP, SL, Invalidation, dan probabilitas terkalibrasi berbasis backtest historis.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" className="dark">
      <body className="min-h-screen bg-[#090b10] text-slate-100 selection:bg-sky-500/30 selection:text-sky-200">
        {children}
      </body>
    </html>
  );
}
