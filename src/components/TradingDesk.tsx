"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Check,
  Clock,
  Copy,
  RefreshCw,
  Search,
  ShieldAlert,
  Target,
  TrendingDown,
  TrendingUp,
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
  formatTradePlanText,
} from "@/lib/format";
import { SetupChart } from "@/components/SetupChart";
import { RiskCalculator } from "@/components/RiskCalculator";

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

function DirectionBadge({
  direction,
  size = "sm",
}: {
  direction: TradeSetup["direction"];
  size?: "sm" | "lg";
}) {
  const pad = size === "lg" ? "px-3 py-1 text-sm" : "px-2 py-0.5 text-[11px]";
  if (direction === "LONG") {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-md font-semibold tracking-wide bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 ${pad}`}
      >
        <TrendingUp className={size === "lg" ? "w-4 h-4" : "w-3 h-3"} />
        LONG
      </span>
    );
  }
  if (direction === "SHORT") {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-md font-semibold tracking-wide bg-rose-500/15 text-rose-400 border border-rose-500/30 ${pad}`}
      >
        <TrendingDown className={size === "lg" ? "w-4 h-4" : "w-3 h-3"} />
        SHORT
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md font-medium tracking-wide bg-slate-800/90 text-slate-400 border border-slate-700/70 ${pad}`}
    >
      <Clock className={size === "lg" ? "w-4 h-4" : "w-3 h-3"} />
      WAIT
    </span>
  );
}

function RegimeLabel({ regime }: { regime: TradeSetup["marketRegime"] }) {
  const styles: Record<TradeSetup["marketRegime"], string> = {
    UPTREND: "text-emerald-400 bg-emerald-500/10 border-emerald-500/20",
    DOWNTREND: "text-rose-400 bg-rose-500/10 border-rose-500/20",
    RANGING: "text-sky-400 bg-sky-500/10 border-sky-500/20",
    CHOPPY: "text-amber-400 bg-amber-500/10 border-amber-500/20",
  };
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${styles[regime]}`}
    >
      {regime}
    </span>
  );
}

export function TradingDesk() {
  const [timeframe, setTimeframe] = useState<Timeframe>("1h");
  const [exchangePref, setExchangePref] = useState<ExchangePreference>("auto");
  const [filter, setFilter] = useState<DirectionFilter>("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  const [scanData, setScanData] = useState<ScanResponse | null>(null);
  const [scanLoading, setScanLoading] = useState(true);
  const [scanError, setScanError] = useState<string | null>(null);

  const [selectedSymbol, setSelectedSymbol] = useState<string | null>(null);
  const [detailData, setDetailData] = useState<SetupDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [copied, setCopied] = useState(false);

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

        // Preserve selection if still in list; otherwise pick best actionable or BTCUSDT
        setSelectedSymbol((prev) => {
          if (prev && data.setups.some((s) => s.symbol === prev)) return prev;
          const firstActionable = data.setups.find((s) => s.direction !== "WAIT");
          if (firstActionable) return firstActionable.symbol;
          const btc = data.setups.find((s) => s.baseAsset === "BTC");
          return btc?.symbol ?? data.setups[0]?.symbol ?? null;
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

  // Fetch chart & full detail for selected symbol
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
        // Fallback: keep list setup data even if chart fetch fails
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

  const handleCopy = async () => {
    if (!activeSetup) return;
    try {
      await navigator.clipboard.writeText(formatTradePlanText(activeSetup));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure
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
      {/* Clean Top Bar */}
      <header className="sticky top-0 z-20 border-b border-slate-800/80 bg-[#090b10]/90 backdrop-blur-md">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400">
              <Activity className="w-4 h-4" />
            </div>
            <div>
              <h1 className="text-sm sm:text-base font-semibold tracking-tight text-slate-100 leading-tight">
                Perps Setup Scanner
              </h1>
              <div className="flex items-center gap-2 text-[11px] text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  {scanData
                    ? `${scanData.exchange.toUpperCase()} Perps`
                    : "Menghubungkan..."}
                </span>
                <span>•</span>
                <span>Top Volume Coins</span>
                {scanData && (
                  <>
                    <span className="hidden sm:inline">•</span>
                    <span className="hidden sm:inline font-mono-num">
                      Update {updatedLabel}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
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

            {/* Exchange Selector */}
            <select
              aria-label="Pilih Exchange"
              value={exchangePref}
              onChange={(e) =>
                setExchangePref(e.target.value as ExchangePreference)
              }
              className="rounded-lg bg-[#11151f] border border-slate-800 px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-sky-500"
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
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700/80 border border-slate-700/80 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${scanLoading ? "animate-spin" : ""}`}
              />
              <span>Scan</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-5">
        {scanError && (
          <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-sm text-rose-200">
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
          {/* LEFT COLUMN: Top Volume Coins Scanner List */}
          <section className="lg:col-span-4 rounded-xl border border-slate-800/80 bg-[#0e1118] overflow-hidden flex flex-col lg:max-h-[calc(100vh-110px)] lg:sticky lg:top-[76px]">
            <div className="p-3.5 border-b border-slate-800/80 space-y-2.5">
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
                    className={`py-1 rounded-md font-medium transition-colors ${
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

            {/* Coin List */}
            <div className="overflow-y-auto divide-y divide-slate-800/60 flex-1">
              {scanLoading && !scanData ? (
                <div className="p-6 space-y-3">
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
                  const isSelected = activeSetup?.symbol === item.symbol;
                  return (
                    <button
                      key={item.symbol}
                      onClick={() => setSelectedSymbol(item.symbol)}
                      className={`w-full text-left px-3.5 py-3 transition-colors flex items-center justify-between gap-2 ${
                        isSelected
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

                      <div className="flex flex-col items-end gap-1 shrink-0">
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
                    </button>
                  );
                })
              )}
            </div>
          </section>

          {/* RIGHT COLUMN: Focused Setup Details */}
          <section className="lg:col-span-8 space-y-4">
            {!activeSetup ? (
              <div className="rounded-xl border border-slate-800/80 bg-[#0e1118] p-12 text-center text-sm text-slate-400">
                {scanLoading
                  ? "Memindai koin bervolume tinggi dan menghitung kalibrasi probabilitas..."
                  : "Pilih koin di sebelah kiri untuk melihat detail setup trading."}
              </div>
            ) : (
              <>
                {/* Hero Header Card */}
                <div className="rounded-xl border border-slate-800/80 bg-[#0e1118] p-4 sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                          {activeSetup.baseAsset}
                          <span className="text-slate-500 font-normal text-base">
                            /USDT
                          </span>
                        </h2>
                        <DirectionBadge
                          direction={activeSetup.direction}
                          size="lg"
                        />
                        <RegimeLabel regime={activeSetup.marketRegime} />
                        <span className="text-[11px] px-2 py-0.5 rounded-md bg-slate-800/80 border border-slate-700/70 text-slate-300">
                          HTF {activeSetup.htfTimeframe.toUpperCase()}:{" "}
                          <strong
                            className={
                              activeSetup.indicators.htfTrend === "BULLISH"
                                ? "text-emerald-400"
                                : activeSetup.indicators.htfTrend === "BEARISH"
                                ? "text-rose-400"
                                : "text-slate-300"
                            }
                          >
                            {activeSetup.indicators.htfTrend}
                          </strong>
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 text-xs text-slate-400 font-mono-num">
                        <span className="text-base font-semibold text-slate-100">
                          ${formatPrice(activeSetup.currentPrice)}
                        </span>
                        <span
                          className={`inline-flex items-center gap-0.5 ${
                            activeSetup.priceChange24hPct >= 0
                              ? "text-emerald-400"
                              : "text-rose-400"
                          }`}
                        >
                          {activeSetup.priceChange24hPct >= 0 ? (
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          ) : (
                            <ArrowDownRight className="w-3.5 h-3.5" />
                          )}
                          {formatSignedPct(activeSetup.priceChange24hPct)} (24j)
                        </span>
                        <span>
                          Vol 24j:{" "}
                          <strong className="text-slate-200">
                            {formatCompactUsd(activeSetup.volume24hUsd)}
                          </strong>
                        </span>
                        <span>
                          Funding:{" "}
                          <strong
                            className={
                              activeSetup.derivatives.fundingBias ===
                              "CROWDED_LONG"
                                ? "text-amber-400"
                                : activeSetup.derivatives.fundingBias ===
                                  "CROWDED_SHORT"
                                ? "text-sky-400"
                                : "text-slate-200"
                            }
                          >
                            {formatSignedPct(
                              activeSetup.derivatives.fundingRatePct,
                              4
                            )}
                          </strong>
                        </span>
                      </div>
                    </div>

                    <button
                      onClick={handleCopy}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors"
                    >
                      {copied ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          <span className="text-emerald-300">Tersalin</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy Setup</span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* CORE 4-BOX ACTIONABLE LEVELS */}
                  {activeSetup.direction !== "WAIT" ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 mt-5">
                      {/* 1. ENTRY */}
                      <div className="rounded-xl bg-[#131823] border border-sky-500/25 p-3.5">
                        <div className="flex items-center justify-between text-[11px] font-medium text-sky-400 uppercase tracking-wider">
                          <span>Entry</span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-300">
                            {activeSetup.entry.type === "LIMIT_PULLBACK"
                              ? "Limit"
                              : "Market"}
                          </span>
                        </div>
                        <div className="text-xl font-bold font-mono-num text-white mt-1.5">
                          ${formatPrice(activeSetup.entry.ideal)}
                        </div>
                        <div className="text-[11px] font-mono-num text-slate-400 mt-1">
                          Zona: ${formatPrice(activeSetup.entry.zoneLow)} – $
                          {formatPrice(activeSetup.entry.zoneHigh)}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          Jarak dr harga skrg:{" "}
                          <span className="font-mono-num text-slate-300">
                            {formatSignedPct(
                              activeSetup.entry.distanceFromCurrentPct
                            )}
                          </span>
                        </div>
                      </div>

                      {/* 2. TAKE PROFIT */}
                      <div className="rounded-xl bg-[#131823] border border-emerald-500/25 p-3.5">
                        <div className="flex items-center justify-between text-[11px] font-medium text-emerald-400 uppercase tracking-wider">
                          <span className="inline-flex items-center gap-1">
                            <Target className="w-3 h-3" /> Take Profit
                          </span>
                          <span className="text-[10px] text-emerald-300">
                            R:R 1:{activeSetup.takeProfits.tp2.rr}
                          </span>
                        </div>
                        <div className="mt-2 space-y-1.5 font-mono-num text-xs">
                          <div className="flex items-center justify-between">
                            <span className="text-slate-400">TP1</span>
                            <span className="font-semibold text-emerald-300">
                              ${formatPrice(activeSetup.takeProfits.tp1.price)}
                            </span>
                            <span className="text-[10px] text-emerald-400/80">
                              +{activeSetup.takeProfits.tp1.pct}% (
                              {activeSetup.takeProfits.tp1.rr}R)
                            </span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-slate-400">TP2</span>
                            <span className="font-semibold text-emerald-400">
                              ${formatPrice(activeSetup.takeProfits.tp2.price)}
                            </span>
                            <span className="text-[10px] text-emerald-400/80">
                              +{activeSetup.takeProfits.tp2.pct}% (
                              {activeSetup.takeProfits.tp2.rr}R)
                            </span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-slate-400">TP3</span>
                            <span className="text-slate-300">
                              ${formatPrice(activeSetup.takeProfits.tp3.price)}
                            </span>
                            <span className="text-[10px] text-slate-400">
                              +{activeSetup.takeProfits.tp3.pct}% (
                              {activeSetup.takeProfits.tp3.rr}R)
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* 3. STOP LOSS */}
                      <div className="rounded-xl bg-[#131823] border border-rose-500/25 p-3.5">
                        <div className="flex items-center justify-between text-[11px] font-medium text-rose-400 uppercase tracking-wider">
                          <span>Stop Loss</span>
                          <span className="text-[10px] font-mono-num text-rose-300">
                            -{activeSetup.stopLoss.distancePct}%
                          </span>
                        </div>
                        <div className="text-xl font-bold font-mono-num text-rose-400 mt-1.5">
                          ${formatPrice(activeSetup.stopLoss.price)}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-1.5 leading-relaxed">
                          SL struktural + buffer ATR. Geser SL ke Entry (BE)
                          setelah TP1 tercapai.
                        </div>
                      </div>

                      {/* 4. INVALIDATION */}
                      <div className="rounded-xl bg-[#131823] border border-amber-500/30 p-3.5">
                        <div className="flex items-center justify-between text-[11px] font-medium text-amber-400 uppercase tracking-wider">
                          <span className="inline-flex items-center gap-1">
                            <ShieldAlert className="w-3 h-3" /> Invalidation
                          </span>
                          <span className="text-[10px] text-amber-300">
                            Close {activeSetup.timeframe.toUpperCase()}
                          </span>
                        </div>
                        <div className="text-xl font-bold font-mono-num text-amber-300 mt-1.5">
                          ${formatPrice(activeSetup.invalidation.price)}
                        </div>
                        <div className="text-[11px] text-amber-200/80 mt-1.5 leading-snug">
                          {activeSetup.invalidation.rule}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-4 rounded-xl bg-[#131823] border border-slate-700/70 p-4">
                      <div className="flex items-start gap-3">
                        <Clock className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                        <div>
                          <div className="text-sm font-semibold text-slate-200">
                            WAIT — Belum Ada Setup Probabilitas Tinggi
                          </div>
                          <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                            {activeSetup.reasons[0] ||
                              activeSetup.invalidation.rule}
                          </p>
                          <p className="text-xs text-amber-300/90 mt-1.5">
                            {activeSetup.invalidation.rule}
                          </p>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Calibrated Probability & Walk-Forward Proof Bar */}
                  <div className="mt-4 rounded-xl bg-[#11151f] border border-slate-800/80 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                        <BarChart3 className="w-4 h-4 text-sky-400" />
                        <span>Kalibrasi Probabilitas (Backtest Historis)</span>
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold ${
                            activeSetup.probability.confidence === "HIGH"
                              ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                              : activeSetup.probability.confidence === "MEDIUM"
                              ? "bg-sky-500/15 text-sky-300 border-sky-500/30"
                              : "bg-slate-800 text-slate-400 border-slate-700"
                          }`}
                        >
                          {activeSetup.probability.confidence} CONFIDENCE
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-4 text-xs font-mono-num">
                        <div>
                          <span className="text-slate-400">Prob TP1: </span>
                          <strong className="text-emerald-400 text-sm">
                            {activeSetup.probability.tp1Prob}%
                          </strong>
                        </div>
                        <div>
                          <span className="text-slate-400">Prob TP2: </span>
                          <strong className="text-sky-400 text-sm">
                            {activeSetup.probability.tp2Prob}%
                          </strong>
                        </div>
                        <div>
                          <span className="text-slate-400">EV: </span>
                          <strong
                            className={
                              activeSetup.probability.expectedValueR > 0
                                ? "text-emerald-400 text-sm"
                                : "text-rose-400 text-sm"
                            }
                          >
                            {activeSetup.probability.expectedValueR >= 0
                              ? "+"
                              : ""}
                            {activeSetup.probability.expectedValueR}R
                          </strong>
                        </div>
                      </div>
                    </div>

                    {/* Visual probability progress bar */}
                    <div className="mt-2.5 h-2 rounded-full bg-slate-800 overflow-hidden flex">
                      <div
                        className="bg-emerald-500 transition-all duration-300"
                        style={{
                          width: `${Math.min(100, activeSetup.probability.tp2Prob)}%`,
                        }}
                        title={`TP2 Prob: ${activeSetup.probability.tp2Prob}%`}
                      />
                      <div
                        className="bg-sky-400/80 transition-all duration-300"
                        style={{
                          width: `${Math.max(
                            0,
                            activeSetup.probability.tp1Prob -
                              activeSetup.probability.tp2Prob
                          )}%`,
                        }}
                        title={`TP1 Prob: ${activeSetup.probability.tp1Prob}%`}
                      />
                    </div>

                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 font-mono-num">
                      <span>
                        Walk-forward sample:{" "}
                        <strong className="text-slate-200">
                          {activeSetup.probability.sampleSize} trade
                        </strong>{" "}
                        | Hist Win TP1:{" "}
                        <strong className="text-slate-200">
                          {activeSetup.probability.historicalWinRateTp1}%
                        </strong>{" "}
                        | Profit Factor:{" "}
                        <strong className="text-slate-200">
                          {activeSetup.probability.profitFactor}
                        </strong>
                      </span>
                      <span className="text-[10px] text-slate-500">
                        Bayesian-calibrated (tanpa lookahead bias)
                      </span>
                    </div>
                  </div>
                </div>

                {/* Interactive Candlestick Chart */}
                {detailData && detailData.setup.symbol === activeSetup.symbol ? (
                  <SetupChart
                    candles={detailData.candles}
                    ema20={detailData.ema20Series}
                    ema50={detailData.ema50Series}
                    setup={activeSetup}
                  />
                ) : (
                  <div className="rounded-xl border border-slate-800/80 bg-[#0e1118] h-[402px] flex items-center justify-center text-xs text-slate-500">
                    {detailLoading
                      ? `Memuat chart ${activeSetup.symbol}...`
                      : "Chart tidak tersedia."}
                  </div>
                )}

                {/* Bottom Grid: Analysis Reasons & Risk Calculator */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Reasons & Market Context */}
                  <div className="rounded-xl border border-slate-800/80 bg-[#0e1118] p-4 space-y-3">
                    <div className="text-sm font-semibold text-slate-200">
                      Kondisi Pasar & Analisa Teknikal
                    </div>

                    <ul className="space-y-2 text-xs text-slate-300 leading-relaxed">
                      {activeSetup.reasons.map((reason, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="w-1.5 h-1.5 rounded-full bg-sky-400 mt-1.5 shrink-0" />
                          <span>{reason}</span>
                        </li>
                      ))}
                    </ul>

                    {activeSetup.warnings.length > 0 && (
                      <div className="rounded-lg bg-amber-500/10 border border-amber-500/25 p-2.5 space-y-1">
                        {activeSetup.warnings.map((warn, idx) => (
                          <div
                            key={idx}
                            className="flex items-start gap-2 text-[11px] text-amber-200"
                          >
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                            <span>{warn}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Compact Technical Snapshot Pills */}
                    <div className="grid grid-cols-3 gap-2 pt-1 text-[11px] font-mono-num">
                      <div className="rounded-lg bg-[#141923] px-2.5 py-2 border border-slate-800/70">
                        <div className="text-slate-500">RSI (14)</div>
                        <div className="text-slate-200 font-semibold mt-0.5">
                          {activeSetup.indicators.rsi14}
                        </div>
                      </div>
                      <div className="rounded-lg bg-[#141923] px-2.5 py-2 border border-slate-800/70">
                        <div className="text-slate-500">ADX (14)</div>
                        <div className="text-slate-200 font-semibold mt-0.5">
                          {activeSetup.indicators.adx14}
                        </div>
                      </div>
                      <div className="rounded-lg bg-[#141923] px-2.5 py-2 border border-slate-800/70">
                        <div className="text-slate-500">RVOL / ATR</div>
                        <div className="text-slate-200 font-semibold mt-0.5">
                          {activeSetup.derivatives.rvol}x •{" "}
                          {activeSetup.indicators.atrPct}%
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Risk & Position Size Calculator */}
                  <RiskCalculator setup={activeSetup} />
                </div>

                {/* Subtle Disclaimer */}
                <p className="text-[11px] text-slate-500 text-center pb-2">
                  Catatan: Probabilitas dihitung secara empiris dari backtest
                  historis dan tidak menjamin hasil masa depan. Selalu gunakan
                  Stop Loss & manajemen risiko disiplin.
                </p>
              </>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
