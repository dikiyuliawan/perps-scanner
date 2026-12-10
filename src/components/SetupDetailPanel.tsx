"use client";

import { useState } from "react";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Check,
  Clock,
  Copy,
  ShieldAlert,
  Target,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";
import { SetupDetailResponse, TradeSetup } from "@/lib/types";
import {
  formatCompactUsd,
  formatPrice,
  formatSignedPct,
  formatTradePlanText,
} from "@/lib/format";
import { SetupChart } from "@/components/SetupChart";
import { RiskCalculator } from "@/components/RiskCalculator";

export function DirectionBadge({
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

export function RegimeLabel({ regime }: { regime: TradeSetup["marketRegime"] }) {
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

interface SetupDetailPanelProps {
  setup: TradeSetup;
  detailData: SetupDetailResponse | null;
  detailLoading: boolean;
  compact?: boolean;
  onClose?: () => void;
}

export function SetupDetailPanel({
  setup,
  detailData,
  detailLoading,
  compact = false,
  onClose,
}: SetupDetailPanelProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(formatTradePlanText(setup));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const chartReady = detailData && detailData.setup.symbol === setup.symbol;

  return (
    <div
      className={
        compact
          ? "bg-[#0a0d14] border-t border-slate-800/80 px-3 py-3.5 space-y-3"
          : "space-y-4"
      }
    >
      {/* Hero / Compact Summary Card */}
      <div
        className={
          compact
            ? "space-y-3"
            : "rounded-xl border border-slate-800/80 bg-[#0e1118] p-4 sm:p-5"
        }
      >
        {compact ? (
          /* Mobile compact action & context bar */
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <RegimeLabel regime={setup.marketRegime} />
              <span className="text-[11px] px-2 py-0.5 rounded-md bg-slate-800/80 border border-slate-700/70 text-slate-300">
                HTF {setup.htfTimeframe.toUpperCase()}:{" "}
                <strong
                  className={
                    setup.indicators.htfTrend === "BULLISH"
                      ? "text-emerald-400"
                      : setup.indicators.htfTrend === "BEARISH"
                      ? "text-rose-400"
                      : "text-slate-300"
                  }
                >
                  {setup.indicators.htfTrend}
                </strong>
              </span>
              <span className="text-[11px] font-mono-num text-slate-400">
                Fund:{" "}
                <strong
                  className={
                    setup.derivatives.fundingBias === "CROWDED_LONG"
                      ? "text-amber-400"
                      : setup.derivatives.fundingBias === "CROWDED_SHORT"
                      ? "text-sky-400"
                      : "text-slate-200"
                  }
                >
                  {formatSignedPct(setup.derivatives.fundingRatePct, 4)}
                </strong>
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                onClick={handleCopy}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2.5 py-1 text-[11px] font-medium text-slate-200 transition-colors"
              >
                {copied ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-400" />
                    <span className="text-emerald-300">Tersalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span>Copy</span>
                  </>
                )}
              </button>
              {onClose && (
                <button
                  onClick={onClose}
                  aria-label="Tutup detail"
                  className="inline-flex items-center justify-center rounded-lg bg-slate-800/80 hover:bg-slate-700 border border-slate-700 p-1 text-slate-400 hover:text-slate-200 transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        ) : (
          /* Desktop full hero header */
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                  {setup.baseAsset}
                  <span className="text-slate-500 font-normal text-base">
                    /USDT
                  </span>
                </h2>
                <DirectionBadge direction={setup.direction} size="lg" />
                <RegimeLabel regime={setup.marketRegime} />
                <span className="text-[11px] px-2 py-0.5 rounded-md bg-slate-800/80 border border-slate-700/70 text-slate-300">
                  HTF {setup.htfTimeframe.toUpperCase()}:{" "}
                  <strong
                    className={
                      setup.indicators.htfTrend === "BULLISH"
                        ? "text-emerald-400"
                        : setup.indicators.htfTrend === "BEARISH"
                        ? "text-rose-400"
                        : "text-slate-300"
                    }
                  >
                    {setup.indicators.htfTrend}
                  </strong>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 text-xs text-slate-400 font-mono-num">
                <span className="text-base font-semibold text-slate-100">
                  ${formatPrice(setup.currentPrice)}
                </span>
                <span
                  className={`inline-flex items-center gap-0.5 ${
                    setup.priceChange24hPct >= 0
                      ? "text-emerald-400"
                      : "text-rose-400"
                  }`}
                >
                  {setup.priceChange24hPct >= 0 ? (
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  ) : (
                    <ArrowDownRight className="w-3.5 h-3.5" />
                  )}
                  {formatSignedPct(setup.priceChange24hPct)} (24j)
                </span>
                <span>
                  Vol 24j:{" "}
                  <strong className="text-slate-200">
                    {formatCompactUsd(setup.volume24hUsd)}
                  </strong>
                </span>
                <span>
                  Funding:{" "}
                  <strong
                    className={
                      setup.derivatives.fundingBias === "CROWDED_LONG"
                        ? "text-amber-400"
                        : setup.derivatives.fundingBias === "CROWDED_SHORT"
                        ? "text-sky-400"
                        : "text-slate-200"
                    }
                  >
                    {formatSignedPct(setup.derivatives.fundingRatePct, 4)}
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
        )}

        {/* CORE 4-BOX ACTIONABLE LEVELS */}
        {setup.direction !== "WAIT" ? (
          <div
            className={`grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-3 ${
              compact ? "" : "mt-5"
            }`}
          >
            {/* 1. ENTRY (Mobile row 1 left, Desktop col 1) */}
            <div className="col-span-1 xl:order-1 rounded-xl bg-[#131823] border border-sky-500/25 p-3 sm:p-3.5">
              <div className="flex items-center justify-between text-[11px] font-medium text-sky-400 uppercase tracking-wider">
                <span>Entry</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-300">
                  {setup.entry.type === "LIMIT_PULLBACK" ? "Limit" : "Market"}
                </span>
              </div>
              <div className="text-lg sm:text-xl font-bold font-mono-num text-white mt-1.5">
                ${formatPrice(setup.entry.ideal)}
              </div>
              <div className="text-[11px] font-mono-num text-slate-400 mt-1 break-words">
                Zona: ${formatPrice(setup.entry.zoneLow)} – $
                {formatPrice(setup.entry.zoneHigh)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Jarak:{" "}
                <span className="font-mono-num text-slate-300">
                  {formatSignedPct(setup.entry.distanceFromCurrentPct)}
                </span>
              </div>
            </div>

            {/* 3. STOP LOSS (Mobile row 1 right for instant Entry vs SL view, Desktop col 3) */}
            <div className="col-span-1 xl:order-3 rounded-xl bg-[#131823] border border-rose-500/25 p-3 sm:p-3.5">
              <div className="flex items-center justify-between text-[11px] font-medium text-rose-400 uppercase tracking-wider">
                <span>Stop Loss</span>
                <span className="text-[10px] font-mono-num text-rose-300">
                  -{setup.stopLoss.distancePct}%
                </span>
              </div>
              <div className="text-lg sm:text-xl font-bold font-mono-num text-rose-400 mt-1.5">
                ${formatPrice(setup.stopLoss.price)}
              </div>
              <div className="text-[11px] text-slate-400 mt-1.5 leading-snug">
                SL struktural + ATR. Geser ke BE saat TP1 kena.
              </div>
            </div>

            {/* 2. TAKE PROFIT (Mobile full width so 3 rows never wrap, Desktop col 2) */}
            <div className="col-span-2 sm:col-span-1 xl:order-2 rounded-xl bg-[#131823] border border-emerald-500/25 p-3 sm:p-3.5">
              <div className="flex items-center justify-between text-[11px] font-medium text-emerald-400 uppercase tracking-wider">
                <span className="inline-flex items-center gap-1">
                  <Target className="w-3 h-3" /> Take Profit
                </span>
                <span className="text-[10px] text-emerald-300">
                  R:R 1:{setup.takeProfits.tp2.rr}
                </span>
              </div>
              <div className="mt-2 space-y-1.5 font-mono-num text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">TP1</span>
                  <span className="font-semibold text-emerald-300">
                    ${formatPrice(setup.takeProfits.tp1.price)}
                  </span>
                  <span className="text-[10px] text-emerald-400/80">
                    +{setup.takeProfits.tp1.pct}% ({setup.takeProfits.tp1.rr}R)
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">TP2</span>
                  <span className="font-semibold text-emerald-400">
                    ${formatPrice(setup.takeProfits.tp2.price)}
                  </span>
                  <span className="text-[10px] text-emerald-400/80">
                    +{setup.takeProfits.tp2.pct}% ({setup.takeProfits.tp2.rr}R)
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">TP3</span>
                  <span className="text-slate-300">
                    ${formatPrice(setup.takeProfits.tp3.price)}
                  </span>
                  <span className="text-[10px] text-slate-400">
                    +{setup.takeProfits.tp3.pct}% ({setup.takeProfits.tp3.rr}R)
                  </span>
                </div>
              </div>
            </div>

            {/* 4. INVALIDATION (Mobile full width for crisp rule reading, Desktop col 4) */}
            <div className="col-span-2 sm:col-span-1 xl:order-4 rounded-xl bg-[#131823] border border-amber-500/30 p-3 sm:p-3.5">
              <div className="flex items-center justify-between text-[11px] font-medium text-amber-400 uppercase tracking-wider">
                <span className="inline-flex items-center gap-1">
                  <ShieldAlert className="w-3 h-3" /> Invalidation
                </span>
                <span className="text-[10px] text-amber-300">
                  Close {setup.timeframe.toUpperCase()}
                </span>
              </div>
              <div className="text-lg sm:text-xl font-bold font-mono-num text-amber-300 mt-1.5">
                ${formatPrice(setup.invalidation.price)}
              </div>
              <div className="text-[11px] text-amber-200/85 mt-1.5 leading-snug">
                {setup.invalidation.rule}
              </div>
            </div>
          </div>
        ) : (
          <div
            className={`rounded-xl bg-[#131823] border border-slate-700/70 p-3.5 sm:p-4 ${
              compact ? "" : "mt-4"
            }`}
          >
            <div className="flex items-start gap-2.5">
              <Clock className="w-4 h-4 sm:w-5 sm:h-5 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <div className="text-xs sm:text-sm font-semibold text-slate-200">
                  WAIT — Belum Ada Setup Probabilitas Tinggi
                </div>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                  {setup.reasons[0] || setup.invalidation.rule}
                </p>
                <p className="text-xs text-amber-300/90 mt-1.5">
                  {setup.invalidation.rule}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Calibrated Probability & Walk-Forward Proof Bar */}
        <div
          className={`rounded-xl bg-[#11151f] border border-slate-800/80 p-3 sm:p-3.5 ${
            compact ? "" : "mt-4"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-200">
              <BarChart3 className="w-4 h-4 text-sky-400 shrink-0" />
              <span>Kalibrasi Probabilitas</span>
              <span
                className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold ${
                  setup.probability.confidence === "HIGH"
                    ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                    : setup.probability.confidence === "MEDIUM"
                    ? "bg-sky-500/15 text-sky-300 border-sky-500/30"
                    : "bg-slate-800 text-slate-400 border-slate-700"
                }`}
              >
                {setup.probability.confidence}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs font-mono-num">
              <div>
                <span className="text-slate-400">TP1: </span>
                <strong className="text-emerald-400">
                  {setup.probability.tp1Prob}%
                </strong>
              </div>
              <div>
                <span className="text-slate-400">TP2: </span>
                <strong className="text-sky-400">
                  {setup.probability.tp2Prob}%
                </strong>
              </div>
              <div>
                <span className="text-slate-400">EV: </span>
                <strong
                  className={
                    setup.probability.expectedValueR > 0
                      ? "text-emerald-400"
                      : "text-rose-400"
                  }
                >
                  {setup.probability.expectedValueR >= 0 ? "+" : ""}
                  {setup.probability.expectedValueR}R
                </strong>
              </div>
            </div>
          </div>

          <div className="mt-2 h-2 rounded-full bg-slate-800 overflow-hidden flex">
            <div
              className="bg-emerald-500 transition-all duration-300"
              style={{
                width: `${Math.min(100, setup.probability.tp2Prob)}%`,
              }}
              title={`TP2 Prob: ${setup.probability.tp2Prob}%`}
            />
            <div
              className="bg-sky-400/80 transition-all duration-300"
              style={{
                width: `${Math.max(
                  0,
                  setup.probability.tp1Prob - setup.probability.tp2Prob
                )}%`,
              }}
              title={`TP1 Prob: ${setup.probability.tp1Prob}%`}
            />
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-slate-400 font-mono-num">
            <span>
              Sample:{" "}
              <strong className="text-slate-200">
                {setup.probability.sampleSize} trade
              </strong>{" "}
              | Win TP1:{" "}
              <strong className="text-slate-200">
                {setup.probability.historicalWinRateTp1}%
              </strong>{" "}
              | PF:{" "}
              <strong className="text-slate-200">
                {setup.probability.profitFactor}
              </strong>
            </span>
            <span className="text-[10px] text-slate-500">
              Bayesian walk-forward
            </span>
          </div>
        </div>
      </div>

      {/* Interactive Candlestick Chart */}
      {chartReady ? (
        <SetupChart
          candles={detailData.candles}
          ema20={detailData.ema20Series}
          ema50={detailData.ema50Series}
          setup={setup}
          height={compact ? 260 : 360}
        />
      ) : (
        <div
          className="rounded-xl border border-slate-800/80 bg-[#0e1118] flex items-center justify-center text-xs text-slate-500"
          style={{ height: compact ? 302 : 402 }}
        >
          {detailLoading
            ? `Memuat chart ${setup.symbol}...`
            : "Chart tidak tersedia."}
        </div>
      )}

      {/* Bottom Grid: Analysis Reasons & Risk Calculator */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
        {/* Reasons & Market Context */}
        <div className="rounded-xl border border-slate-800/80 bg-[#0e1118] p-3.5 sm:p-4 space-y-3">
          <div className="text-sm font-semibold text-slate-200">
            Kondisi Pasar & Analisa Teknikal
          </div>

          <ul className="space-y-2 text-xs text-slate-300 leading-relaxed">
            {setup.reasons.map((reason, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-sky-400 mt-1.5 shrink-0" />
                <span>{reason}</span>
              </li>
            ))}
          </ul>

          {setup.warnings.length > 0 && (
            <div className="rounded-lg bg-amber-500/10 border border-amber-500/25 p-2.5 space-y-1">
              {setup.warnings.map((warn, idx) => (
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
                {setup.indicators.rsi14}
              </div>
            </div>
            <div className="rounded-lg bg-[#141923] px-2.5 py-2 border border-slate-800/70">
              <div className="text-slate-500">ADX (14)</div>
              <div className="text-slate-200 font-semibold mt-0.5">
                {setup.indicators.adx14}
              </div>
            </div>
            <div className="rounded-lg bg-[#141923] px-2.5 py-2 border border-slate-800/70">
              <div className="text-slate-500">RVOL / ATR</div>
              <div className="text-slate-200 font-semibold mt-0.5">
                {setup.derivatives.rvol}x • {setup.indicators.atrPct}%
              </div>
            </div>
          </div>
        </div>

        {/* Risk & Position Size Calculator */}
        <RiskCalculator setup={setup} />
      </div>

      {!compact && (
        <p className="text-[11px] text-slate-500 text-center pb-2">
          Catatan: Probabilitas dihitung secara empiris dari backtest historis
          dan tidak menjamin hasil masa depan. Selalu gunakan Stop Loss &
          manajemen risiko disiplin.
        </p>
      )}
    </div>
  );
}
