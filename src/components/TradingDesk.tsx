"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  Search,
} from "lucide-react";
import {
  ExchangePreference,
  ScanResponse,
  SetupDetailResponse,
  Timeframe,
  TradeSetup,
} from "@/lib/types";
import {
  formatCompactUsd,
  formatPrice,
  formatSignedPct,
} from "@/lib/format";
import {
  DirectionBadge,
  SetupDetailPanel,
} from "@/components/SetupDetailPanel";

type DirectionFilter = "ALL" | "ACTIONABLE" | "LONG" | "SHORT";

const TIMEFRAMES: { value: Timeframe; label: string; hint: string }[] = [
  { value: "15m", label: "15M", hint: "Scalp" },
  { value: "1h", label: "1H", hint: "Intraday" },
  { value: "4h", label: "4H", hint: "Swing" },
];

const EXCHANGES: { value: ExchangePreference; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "bybit", label: "Bybit" },
  { value: "okx", label: "OKX" },
  { value: "hyperliquid", label: "Hyperliquid" },
  { value: "binance", label: "Binance" },
];

function useIsDesktop(): boolean | null {
  const [isDesktop, setIsDesktop] = useState<boolean | null>(null);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const update = () => setIsDesktop(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  return isDesktop;
}

export function TradingDesk() {
  const isDesktop = useIsDesktop();
  const [timeframe, setTimeframe] = useState<Timeframe>("1h");
  const [exchangePref, setExchangePref] = useState<ExchangePreference>("auto");
  const [filter, setFilter] = useState<DirectionFilter>("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  const [scanData, setScanData] = useState<ScanResponse | null>(null);
  const [scanLoading, setScanLoading] = useState(true);
  const [scanError, setScanError] = useState<string | null>(null);

  const [selectedSymbol, setSelectedSymbol] = useState<string | null>(null);
  const [expandedMobileSymbol, setExpandedMobileSymbol] = useState<
    string | null
  >(null);
  const [detailData, setDetailData] = useState<SetupDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const rowRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const fetchScan = useCallback(
    async (tf: Timeframe, ex: ExchangePreference) => {
      setScanLoading(true);
      setScanError(null);
      try {
        const res = await fetch(
          `/api/scan?timeframe=${tf}&exchange=${ex}&limit=16`,
          { cache: "no-store" }
        );
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error || "Gagal memuat data pasar.");
        }
        const data = json as ScanResponse;
        setScanData(data);

        const defaultPick =
          data.setups.find((s) => s.direction !== "WAIT")?.symbol ??
          data.setups.find((s) => s.baseAsset === "BTC")?.symbol ??
          data.setups[0]?.symbol ??
          null;

        setSelectedSymbol((prev) =>
          prev && data.setups.some((s) => s.symbol === prev)
            ? prev
            : defaultPick
        );
        setExpandedMobileSymbol((prev) => {
          if (prev && data.setups.some((s) => s.symbol === prev)) return prev;
          return defaultPick;
        });
      } catch (err) {
        setScanError(
          err instanceof Error ? err.message : "Gagal terhubung ke server."
        );
      } finally {
        setScanLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    fetchScan(timeframe, exchangePref);
  }, [timeframe, exchangePref, fetchScan]);

  // Fetch chart & full detail for active selected symbol
  useEffect(() => {
    if (!selectedSymbol) return;
    let cancelled = false;
    setDetailLoading(true);

    const activeEx = scanData?.exchange ?? exchangePref;
    fetch(
      `/api/setup/${encodeURIComponent(selectedSymbol)}?timeframe=${timeframe}&exchange=${activeEx}`,
      { cache: "no-store" }
    )
      .then((r) => r.json())
      .then((json) => {
        if (!cancelled && json.setup) {
          setDetailData(json as SetupDetailResponse);
        }
      })
      .catch(() => {
        // Keep list setup data even if chart fetch fails
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedSymbol, timeframe, exchangePref, scanData?.exchange]);

  const filteredSetups = useMemo(() => {
    const list = scanData?.setups ?? [];
    const q = searchQuery.trim().toUpperCase();
    return list.filter((s) => {
      if (filter === "ACTIONABLE" && s.direction === "WAIT") return false;
      if (filter === "LONG" && s.direction !== "LONG") return false;
      if (filter === "SHORT" && s.direction !== "SHORT") return false;
      if (q && !s.symbol.includes(q) && !s.baseAsset.includes(q)) return false;
      return true;
    });
  }, [scanData, filter, searchQuery]);

  const activeSetup: TradeSetup | null = useMemo(() => {
    if (detailData && detailData.setup.symbol === selectedSymbol) {
      return detailData.setup;
    }
    return (
      scanData?.setups.find((s) => s.symbol === selectedSymbol) ??
      scanData?.setups[0] ??
      null
    );
  }, [detailData, scanData, selectedSymbol]);

  const handleCoinClick = (symbol: string) => {
    if (isDesktop === false) {
      if (expandedMobileSymbol === symbol) {
        setExpandedMobileSymbol(null);
        return;
      }
      setSelectedSymbol(symbol);
      setExpandedMobileSymbol(symbol);
      // Smoothly bring the newly expanded coin row right below the sticky header
      requestAnimationFrame(() => {
        setTimeout(() => {
          rowRefs.current[symbol]?.scrollIntoView({
            behavior: "smooth",
            block: "start",
          });
        }, 50);
      });
    } else {
      setSelectedSymbol(symbol);
      setExpandedMobileSymbol(symbol);
    }
  };

  const updatedLabel = scanData
    ? new Date(scanData.updatedAt).toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
    : "-";

  return (
    <div className="min-h-screen flex flex-col">
      {/* Clean Top Bar (Compact on Mobile) */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#090b10]/95 backdrop-blur-md">
        <div className="max-w-[1440px] mx-auto px-3 sm:px-6 py-2.5 sm:py-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400 shrink-0">
              <Activity className="w-4 h-4" />
            </div>
            <div>
              <h1 className="text-sm sm:text-base font-semibold tracking-tight text-slate-100 leading-tight">
                Perps Setup Scanner
              </h1>
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  {scanData
                    ? `${scanData.exchange.toUpperCase()} Perps`
                    : "Menghubungkan..."}
                </span>
                <span className="hidden sm:inline">•</span>
                <span className="hidden sm:inline">Top Volume Coins</span>
                {scanData && (
                  <>
                    <span>•</span>
                    <span className="font-mono-num">{updatedLabel}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 w-full sm:w-auto justify-between sm:justify-end">
            {/* Timeframe Selector */}
            <div className="inline-flex rounded-lg bg-[#11151f] border border-slate-800 p-0.5">
              {TIMEFRAMES.map((tf) => {
                const active = timeframe === tf.value;
                return (
                  <button
                    key={tf.value}
                    onClick={() => setTimeframe(tf.value)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                      active
                        ? "bg-sky-500/20 text-sky-300 border border-sky-500/30"
                        : "text-slate-400 hover:text-slate-200 border border-transparent"
                    }`}
                  >
                    {tf.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2">
              {/* Exchange Selector */}
              <select
                aria-label="Pilih Exchange"
                value={exchangePref}
                onChange={(e) =>
                  setExchangePref(e.target.value as ExchangePreference)
                }
                className="rounded-lg bg-[#11151f] border border-slate-800 px-2 sm:px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-sky-500"
              >
                {EXCHANGES.map((ex) => (
                  <option key={ex.value} value={ex.value}>
                    {ex.label}
                  </option>
                ))}
              </select>

              {/* Refresh */}
              <button
                onClick={() => fetchScan(timeframe, exchangePref)}
                disabled={scanLoading}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700/80 border border-slate-700/80 px-2.5 sm:px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${scanLoading ? "animate-spin" : ""}`}
                />
                <span>Scan</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-3 sm:px-6 py-3.5 sm:py-5">
        {scanError && (
          <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 sm:p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs sm:text-sm text-rose-200">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{scanError}</span>
            </div>
            <button
              onClick={() => fetchScan(timeframe, exchangePref)}
              className="shrink-0 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 px-3 py-1.5 text-xs font-medium text-rose-200"
            >
              Coba Lagi
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* LEFT COLUMN (Desktop) / FULL ACCORDION LIST (Mobile) */}
          <section className="lg:col-span-4 rounded-xl border border-slate-800/80 bg-[#0e1118] overflow-hidden flex flex-col lg:max-h-[calc(100vh-110px)] lg:sticky lg:top-[76px]">
            <div className="p-3 sm:p-3.5 border-b border-slate-800/80 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Top Volume Perps ({scanData?.scannedCount ?? 0})
                </span>
                {scanData && (
                  <span className="text-[11px] font-medium text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-full">
                    {scanData.actionableCount} Setup Aktif
                  </span>
                )}
              </div>

              {/* Search */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari koin (BTC, ETH, SOL...)"
                  className="w-full rounded-lg bg-[#141923] border border-slate-800 pl-8 pr-3 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
                />
              </div>

              {/* Direction Filter Pills */}
              <div className="grid grid-cols-4 gap-1 text-[11px]">
                {(
                  [
                    ["ALL", "Semua"],
                    ["ACTIONABLE", "Aktif"],
                    ["LONG", "Long"],
                    ["SHORT", "Short"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    onClick={() => setFilter(key)}
                    className={`py-1.5 sm:py-1 rounded-md font-medium transition-colors ${
                      filter === key
                        ? "bg-slate-700/90 text-slate-100"
                        : "bg-[#141923] text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Coin List (with inline expandable setup right under clicked coin on mobile) */}
            <div className="lg:overflow-y-auto divide-y divide-slate-800/60 flex-1">
              {scanLoading && !scanData ? (
                <div className="p-4 sm:p-6 space-y-3">
                  {Array.from({ length: 7 }).map((_, i) => (
                    <div
                      key={i}
                      className="h-14 rounded-lg bg-slate-800/40 animate-pulse"
                    />
                  ))}
                </div>
              ) : filteredSetups.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  Tidak ada koin yang sesuai filter saat ini.
                </div>
              ) : (
                filteredSetups.map((item) => {
                  const isDesktopSelected =
                    isDesktop !== false && activeSetup?.symbol === item.symbol;
                  const isMobileExpanded =
                    isDesktop === false && expandedMobileSymbol === item.symbol;
                  const isHighlighted = isDesktopSelected || isMobileExpanded;

                  const rowSetup =
                    isMobileExpanded &&
                    detailData &&
                    detailData.setup.symbol === item.symbol
                      ? detailData.setup
                      : item;

                  return (
                    <div
                      key={item.symbol}
                      ref={(el) => {
                        rowRefs.current[item.symbol] = el;
                      }}
                      className="scroll-mt-[106px]"
                    >
                      <button
                        onClick={() => handleCoinClick(item.symbol)}
                        aria-expanded={
                          isDesktop === false ? isMobileExpanded : undefined
                        }
                        className={`w-full text-left px-3.5 py-3 transition-colors flex items-center justify-between gap-2 ${
                          isHighlighted
                            ? "bg-sky-500/10 border-l-2 border-l-sky-400"
                            : "hover:bg-slate-800/40 border-l-2 border-l-transparent"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-sm text-slate-100">
                              {item.baseAsset}
                            </span>
                            <span className="text-[10px] text-slate-500 font-mono-num">
                              Vol {formatCompactUsd(item.volume24hUsd)}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 mt-0.5 text-xs font-mono-num">
                            <span className="text-slate-300">
                              ${formatPrice(item.currentPrice)}
                            </span>
                            <span
                              className={
                                item.priceChange24hPct >= 0
                                  ? "text-emerald-400 text-[11px]"
                                  : "text-rose-400 text-[11px]"
                              }
                            >
                              {formatSignedPct(item.priceChange24hPct)}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <div className="flex flex-col items-end gap-1">
                            <DirectionBadge direction={item.direction} />
                            {item.direction !== "WAIT" ? (
                              <span className="text-[11px] font-mono-num text-slate-300">
                                Prob{" "}
                                <strong className="text-sky-300">
                                  {item.probability.tp1Prob}%
                                </strong>
                              </span>
                            ) : (
                              <span className="text-[10px] text-slate-500">
                                {item.marketRegime}
                              </span>
                            )}
                          </div>

                          {/* Expand/Collapse Indicator on Mobile */}
                          <span className="lg:hidden text-slate-500 ml-0.5">
                            {isMobileExpanded ? (
                              <ChevronUp className="w-4 h-4 text-sky-400" />
                            ) : (
                              <ChevronDown className="w-4 h-4" />
                            )}
                          </span>
                        </div>
                      </button>

                      {/* INLINE EXPANDABLE DETAIL DIRECTLY UNDER CLICKED COIN ON MOBILE */}
                      {isMobileExpanded && (
                        <div className="lg:hidden">
                          <SetupDetailPanel
                            setup={rowSetup}
                            detailData={detailData}
                            detailLoading={detailLoading}
                            compact
                            onClose={() => setExpandedMobileSymbol(null)}
                          />
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </section>

          {/* RIGHT COLUMN: Desktop Focused Setup Details */}
          <section className="hidden lg:block lg:col-span-8">
            {isDesktop === true ? (
              !activeSetup ? (
                <div className="rounded-xl border border-slate-800/80 bg-[#0e1118] p-12 text-center text-sm text-slate-400">
                  {scanLoading
                    ? "Memindai koin bervolume tinggi dan menghitung kalibrasi probabilitas..."
                    : "Pilih koin di sebelah kiri untuk melihat detail setup trading."}
                </div>
              ) : (
                <SetupDetailPanel
                  setup={activeSetup}
                  detailData={detailData}
                  detailLoading={detailLoading}
                />
              )
            ) : (
              <div className="rounded-xl border border-slate-800/80 bg-[#0e1118] p-12 text-center text-sm text-slate-500">
                Memuat panel setup...
              </div>
            )}
          </section>
        </div>

        {/* Mobile Disclaimer at bottom */}
        <p className="lg:hidden text-[11px] text-slate-500 text-center pt-4 pb-3 px-2">
          Catatan: Probabilitas dihitung secara empiris dari backtest historis
          dan tidak menjamin hasil masa depan. Selalu gunakan Stop Loss &
          manajemen risiko disiplin.
        </p>
      </main>
    </div>
  );
}
