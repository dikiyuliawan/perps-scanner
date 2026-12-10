import { TradeSetup } from "@/lib/types";

export function formatPrice(price: number): string {
  if (!Number.isFinite(price)) return "-";
  const abs = Math.abs(price);
  let decimals = 2;
  if (abs >= 10000) decimals = 1;
  else if (abs >= 100) decimals = 2;
  else if (abs >= 10) decimals = 3;
  else if (abs >= 1) decimals = 4;
  else if (abs >= 0.1) decimals = 5;
  else if (abs >= 0.01) decimals = 6;
  else if (abs >= 0.001) decimals = 7;
  else decimals = 8;

  return price.toLocaleString("en-US", {
    minimumFractionDigits: Math.min(decimals, 2),
    maximumFractionDigits: decimals,
  });
}

export function formatCompactUsd(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return "-";
  if (val >= 1e9) return `$${(val / 1e9).toFixed(2)}B`;
  if (val >= 1e6) return `$${(val / 1e6).toFixed(1)}M`;
  if (val >= 1e3) return `$${(val / 1e3).toFixed(0)}K`;
  return `$${val.toFixed(0)}`;
}

export function formatSignedPct(val: number, decimals = 2): string {
  if (!Number.isFinite(val)) return "0%";
  const sign = val > 0 ? "+" : "";
  return `${sign}${val.toFixed(decimals)}%`;
}

export function formatTradePlanText(setup: TradeSetup): string {
  if (setup.direction === "WAIT") {
    return [
      `${setup.symbol} (${setup.timeframe.toUpperCase()}) — WAIT / NO TRADE`,
      `Harga: $${formatPrice(setup.currentPrice)} | Regime: ${setup.marketRegime}`,
      `Catatan: ${setup.invalidation.rule}`,
    ].join("\n");
  }

  return [
    `${setup.symbol} PERPS — ${setup.direction} (${setup.timeframe.toUpperCase()})`,
    `Probabilitas: ${setup.probability.tp1Prob}% (TP1) | ${setup.probability.tp2Prob}% (TP2) | EV: ${setup.probability.expectedValueR >= 0 ? "+" : ""}${setup.probability.expectedValueR}R`,
    `Entry Zone: $${formatPrice(setup.entry.zoneLow)} - $${formatPrice(setup.entry.zoneHigh)} (Ideal: $${formatPrice(setup.entry.ideal)})`,
    `TP1: $${formatPrice(setup.takeProfits.tp1.price)} (${formatSignedPct(setup.takeProfits.tp1.pct)} | ${setup.takeProfits.tp1.rr}R)`,
    `TP2: $${formatPrice(setup.takeProfits.tp2.price)} (${formatSignedPct(setup.takeProfits.tp2.pct)} | ${setup.takeProfits.tp2.rr}R)`,
    `TP3: $${formatPrice(setup.takeProfits.tp3.price)} (${formatSignedPct(setup.takeProfits.tp3.pct)} | ${setup.takeProfits.tp3.rr}R)`,
    `Stop Loss: $${formatPrice(setup.stopLoss.price)} (-${setup.stopLoss.distancePct}%)`,
    `Invalidation: $${formatPrice(setup.invalidation.price)} — ${setup.invalidation.rule}`,
  ].join("\n");
}
