import {
  Candle,
  MarketRegime,
  SetupStrategy,
  TargetLevel,
  Timeframe,
  TradeDirection,
} from "@/lib/types";
import {
  findSwingStructure,
  PrecomputedIndicators,
  roundNum,
  roundPrice,
} from "@/lib/engine/indicators";

export type HtfBias = "BULLISH" | "BEARISH" | "NEUTRAL";

export interface CandidateSetup {
  direction: TradeDirection;
  strategy: SetupStrategy;
  marketRegime: MarketRegime;
  entryIdeal: number;
  entryZoneLow: number;
  entryZoneHigh: number;
  entryType: "LIMIT_PULLBACK" | "MARKET_BREAKOUT" | "NONE";
  stopLoss: number;
  stopLossPct: number;
  tp1: TargetLevel;
  tp2: TargetLevel;
  tp3: TargetLevel;
  invalidationPrice: number;
  invalidationRule: string;
  reasons: string[];
  warnings: string[];
}

interface SlBounds {
  minPct: number;
  maxPct: number;
  maxChopAtrPct: number;
}

function getTimeframeBounds(tf: Timeframe): SlBounds {
  switch (tf) {
    case "15m":
      return { minPct: 0.4, maxPct: 2.8, maxChopAtrPct: 3.5 };
    case "1h":
      return { minPct: 0.65, maxPct: 4.5, maxChopAtrPct: 5.5 };
    case "4h":
      return { minPct: 1.2, maxPct: 7.5, maxChopAtrPct: 9.0 };
  }
}

export function determineHtfBiasAtTime(
  htfCandles: Candle[],
  htfEma20: number[],
  htfEma50: number[],
  htfEma200: number[],
  timestampSec: number
): HtfBias {
  // Find latest HTF candle with time <= timestampSec (strictly causal)
  let idx = -1;
  for (let i = htfCandles.length - 1; i >= 0; i--) {
    if (htfCandles[i].time <= timestampSec) {
      idx = i;
      break;
    }
  }
  if (idx < 25) return "NEUTRAL";

  const close = htfCandles[idx].close;
  const e20 = htfEma20[idx];
  const e50 = htfEma50[idx];
  const e200 = htfEma200[idx];
  const e50Prev = htfEma50[Math.max(0, idx - 5)];

  if (!Number.isFinite(e20) || !Number.isFinite(e50)) return "NEUTRAL";

  let score = 0;
  if (close > e50) score += 1;
  else score -= 1;

  if (e20 > e50) score += 1;
  else score -= 1;

  if (Number.isFinite(e50Prev)) {
    if (e50 > e50Prev * 1.001) score += 1;
    else if (e50 < e50Prev * 0.999) score -= 1;
  }

  if (Number.isFinite(e200)) {
    if (close > e200) score += 1;
    else score -= 1;
  }

  if (score >= 2) return "BULLISH";
  if (score <= -2) return "BEARISH";
  return "NEUTRAL";
}

function buildWaitCandidate(
  price: number,
  atr: number,
  regime: MarketRegime,
  support: number,
  resistance: number,
  tf: Timeframe,
  reason: string,
  warnings: string[]
): CandidateSetup {
  const safeAtr = Number.isFinite(atr) && atr > 0 ? atr : price * 0.01;
  const sl = roundPrice(support > 0 && support < price ? support : price - safeAtr * 1.5, price);
  const tp1Price = roundPrice(resistance > price ? resistance : price + safeAtr * 1.5, price);
  const tp2Price = roundPrice(price + safeAtr * 2.5, price);
  const tp3Price = roundPrice(price + safeAtr * 4.0, price);

  return {
    direction: "WAIT",
    strategy: "NONE",
    marketRegime: regime,
    entryIdeal: roundPrice(price, price),
    entryZoneLow: roundPrice(price - safeAtr * 0.2, price),
    entryZoneHigh: roundPrice(price + safeAtr * 0.2, price),
    entryType: "NONE",
    stopLoss: sl,
    stopLossPct: roundNum(Math.abs((price - sl) / price) * 100, 2),
    tp1: { price: tp1Price, pct: roundNum(((tp1Price - price) / price) * 100, 2), rr: 1.5 },
    tp2: { price: tp2Price, pct: roundNum(((tp2Price - price) / price) * 100, 2), rr: 2.5 },
    tp3: { price: tp3Price, pct: roundNum(((tp3Price - price) / price) * 100, 2), rr: 4.0 },
    invalidationPrice: sl,
    invalidationRule: `Belum ada setup aktif di ${tf}. Tunggu konfirmasi breakout di atas ${roundPrice(
      resistance,
      price
    )} atau pullback terstruktur ke support ${roundPrice(support, price)}.`,
    reasons: [reason],
    warnings,
  };
}

/**
 * Strictly causal setup evaluator for a single bar `i`.
 * Used BOTH for live setup generation and historical walk-forward backtesting.
 */
export function evaluateCandidateAtBar(
  candles: Candle[],
  ind: PrecomputedIndicators,
  i: number,
  htfBias: HtfBias,
  timeframe: Timeframe,
  fundingRate = 0
): CandidateSetup {
  const c = candles[i];
  const price = c.close;
  const ema20 = ind.ema20[i];
  const ema50 = ind.ema50[i];
  const ema200 = ind.ema200[i];
  const rsi = ind.rsi14[i];
  const atr = ind.atr14[i];
  const adx = ind.adx14[i];
  const plusDI = ind.plusDI[i];
  const minusDI = ind.minusDI[i];
  const vwap = ind.vwap[i];
  const rvol = ind.rvol[i];

  const bounds = getTimeframeBounds(timeframe);
  const swing = findSwingStructure(candles, i, 3, 3, 72);
  const support = swing.nearestSupport ?? swing.recentLow;
  const resistance = swing.nearestResistance ?? swing.recentHigh;

  const warnings: string[] = [];
  if (fundingRate > 0.0005) {
    warnings.push(
      `Funding rate positif tinggi (+${roundNum(fundingRate * 100, 3)}%/8j) — posisi Long ramai, waspada long squeeze.`
    );
  } else if (fundingRate < -0.0003) {
    warnings.push(
      `Funding rate negatif (${roundNum(fundingRate * 100, 3)}%/8j) — posisi Short ramai, waspada short squeeze.`
    );
  }

  if (
    !Number.isFinite(ema20) ||
    !Number.isFinite(ema50) ||
    !Number.isFinite(rsi) ||
    !Number.isFinite(atr) ||
    !Number.isFinite(adx) ||
    atr <= 0
  ) {
    return buildWaitCandidate(
      price,
      price * 0.01,
      "CHOPPY",
      support,
      resistance,
      timeframe,
      "Data historis candle belum mencukupi untuk analisa lengkap.",
      warnings
    );
  }

  const atrPct = (atr / price) * 100;

  // 1. Classify Market Regime
  let marketRegime: MarketRegime = "CHOPPY";
  if (atrPct > bounds.maxChopAtrPct && adx < 20) {
    marketRegime = "CHOPPY";
  } else if (adx >= 19 && ema20 > ema50 && plusDI > minusDI) {
    marketRegime = "UPTREND";
  } else if (adx >= 19 && ema20 < ema50 && minusDI > plusDI) {
    marketRegime = "DOWNTREND";
  } else if (adx < 19) {
    marketRegime = "RANGING";
  } else {
    marketRegime = "CHOPPY";
  }

  if (marketRegime === "CHOPPY") {
    return buildWaitCandidate(
      price,
      atr,
      marketRegime,
      support,
      resistance,
      timeframe,
      `Kondisi pasar sedang choppy (ADX ${roundNum(adx, 1)}, tren EMA & momentum belum searah).`,
      warnings
    );
  }

  // 2. Identify Candidate Direction & Strategy
  let direction: TradeDirection = "WAIT";
  let strategy: SetupStrategy = "NONE";
  const reasons: string[] = [];

  const distFromEma20Atr = (price - ema20) / atr;
  const hasEma200 = Number.isFinite(ema200);

  // Recent 12-bar breakout levels (excluding current bar)
  let prev12High = -Infinity;
  let prev12Low = Infinity;
  for (let k = Math.max(0, i - 12); k < i; k++) {
    if (candles[k].high > prev12High) prev12High = candles[k].high;
    if (candles[k].low < prev12Low) prev12Low = candles[k].low;
  }

  if (marketRegime === "UPTREND") {
    const macroOk = htfBias !== "BEARISH" && (!hasEma200 || price > ema200 * 0.992);
    if (!macroOk) {
      return buildWaitCandidate(
        price,
        atr,
        marketRegime,
        support,
        resistance,
        timeframe,
        `Tren ${timeframe} naik tetapi timeframe lebih besar masih bearish — rawan bull trap.`,
        warnings
      );
    }

    // Strategy A: Pullback to value (EMA20 / VWAP / EMA50)
    if (distFromEma20Atr >= -1.35 && distFromEma20Atr <= 1.1 && rsi >= 38 && rsi <= 66) {
      direction = "LONG";
      strategy = "TREND_PULLBACK";
      reasons.push(
        `Struktur Uptrend terkonfirmasi (EMA20 > EMA50, ADX ${roundNum(adx, 1)}) searah bias HTF ${htfBias}.`
      );
      reasons.push(
        `Harga berada di zona value pullback dekat EMA20 (${roundPrice(ema20, price)}) dengan RSI sehat (${roundNum(rsi, 1)}).`
      );
    }
    // Strategy B: Momentum breakout continuation with volume
    else if (
      adx >= 23 &&
      rvol >= 1.2 &&
      price >= prev12High - 0.25 * atr &&
      rsi >= 52 &&
      rsi <= 72 &&
      distFromEma20Atr <= 2.1
    ) {
      direction = "LONG";
      strategy = "BREAKOUT_CONTINUATION";
      reasons.push(
        `Breakout lanjutan tren naik (ADX ${roundNum(adx, 1)}) didukung lonjakan volume ${roundNum(rvol, 2)}x rata-rata.`
      );
      reasons.push(
        `Harga menembus area resistance minor ${roundPrice(prev12High, price)} searah tren HTF ${htfBias}.`
      );
    } else {
      return buildWaitCandidate(
        price,
        atr,
        marketRegime,
        support,
        resistance,
        timeframe,
        `Tren sedang naik namun harga sudah terlalu jauh dari EMA20 (overextended, RSI ${roundNum(rsi, 1)}). Tunggu pullback sehat.`,
        warnings
      );
    }
  } else if (marketRegime === "DOWNTREND") {
    const macroOk = htfBias !== "BULLISH" && (!hasEma200 || price < ema200 * 1.008);
    if (!macroOk) {
      return buildWaitCandidate(
        price,
        atr,
        marketRegime,
        support,
        resistance,
        timeframe,
        `Tren ${timeframe} turun namun timeframe lebih besar masih bullish — hindari short melawan tren utama.`,
        warnings
      );
    }

    if (distFromEma20Atr <= 1.35 && distFromEma20Atr >= -1.1 && rsi >= 34 && rsi <= 62) {
      direction = "SHORT";
      strategy = "TREND_PULLBACK";
      reasons.push(
        `Struktur Downtrend terkonfirmasi (EMA20 < EMA50, ADX ${roundNum(adx, 1)}) searah bias HTF ${htfBias}.`
      );
      reasons.push(
        `Harga melakukan retest ke zona supply / EMA20 (${roundPrice(ema20, price)}) dengan RSI ${roundNum(rsi, 1)}.`
      );
    } else if (
      adx >= 23 &&
      rvol >= 1.2 &&
      price <= prev12Low + 0.25 * atr &&
      rsi >= 28 &&
      rsi <= 48 &&
      distFromEma20Atr >= -2.1
    ) {
      direction = "SHORT";
      strategy = "BREAKOUT_CONTINUATION";
      reasons.push(
        `Breakdown lanjutan tren turun (ADX ${roundNum(adx, 1)}) dengan konfirmasi volume ${roundNum(rvol, 2)}x rata-rata.`
      );
      reasons.push(
        `Harga menembus support minor ${roundPrice(prev12Low, price)} searah tren HTF ${htfBias}.`
      );
    } else {
      return buildWaitCandidate(
        price,
        atr,
        marketRegime,
        support,
        resistance,
        timeframe,
        `Tren sedang turun namun harga sudah terlalu jauh di bawah EMA20 (oversold, RSI ${roundNum(rsi, 1)}). Tunggu pantulan retest.`,
        warnings
      );
    }
  } else if (marketRegime === "RANGING") {
    const nearSupport = price <= support + 1.05 * atr;
    const nearResistance = price >= resistance - 1.05 * atr;

    if (nearSupport && rsi <= 40 && htfBias !== "BEARISH") {
      direction = "LONG";
      strategy = "RANGE_REVERSION";
      reasons.push(
        `Pasar bergerak sideways (ADX ${roundNum(adx, 1)}) dan harga menyentuh area support kuat ${roundPrice(support, price)}.`
      );
      reasons.push(
        `Momentum jenuh jual (RSI ${roundNum(rsi, 1)}) membuka peluang pantulan mean-reversion ke VWAP (${roundPrice(vwap, price)}).`
      );
    } else if (nearResistance && rsi >= 60 && htfBias !== "BULLISH") {
      direction = "SHORT";
      strategy = "RANGE_REVERSION";
      reasons.push(
        `Pasar bergerak sideways (ADX ${roundNum(adx, 1)}) dan harga menguji resistance kuat ${roundPrice(resistance, price)}.`
      );
      reasons.push(
        `Momentum jenuh beli (RSI ${roundNum(rsi, 1)}) membuka peluang koreksi menuju VWAP (${roundPrice(vwap, price)}).`
      );
    } else {
      return buildWaitCandidate(
        price,
        atr,
        marketRegime,
        support,
        resistance,
        timeframe,
        `Pasar sideways di tengah range (Support ${roundPrice(support, price)} – Resistance ${roundPrice(resistance, price)}). R:R tidak optimal di area tengah.`,
        warnings
      );
    }
  }

  // 3. Compute Precise Entry, SL, TP1/TP2/TP3, and Invalidation
  let entryIdealRaw = price;
  let entryType: "LIMIT_PULLBACK" | "MARKET_BREAKOUT" = "LIMIT_PULLBACK";

  if (direction === "LONG") {
    if (strategy === "BREAKOUT_CONTINUATION") {
      entryIdealRaw = price;
      entryType = "MARKET_BREAKOUT";
    } else if (strategy === "TREND_PULLBACK") {
      const valueAnchor = Math.max(ema20, support + 0.2 * atr);
      // If price is slightly above valueAnchor, set realistic pullback limit within 0.55*ATR
      entryIdealRaw =
        price > valueAnchor
          ? Math.max(valueAnchor, price - 0.55 * atr)
          : price;
      entryType = entryIdealRaw < price * 0.999 ? "LIMIT_PULLBACK" : "MARKET_BREAKOUT";
    } else {
      entryIdealRaw = Math.max(support + 0.2 * atr, price - 0.35 * atr);
      entryIdealRaw = Math.min(entryIdealRaw, price);
      entryType = entryIdealRaw < price * 0.999 ? "LIMIT_PULLBACK" : "MARKET_BREAKOUT";
    }

    const zoneHalf = Math.min(0.2 * atr, entryIdealRaw * 0.0035);
    const entryIdeal = roundPrice(entryIdealRaw, price);
    const entryZoneLow = roundPrice(entryIdealRaw - zoneHalf, price);
    const entryZoneHigh = roundPrice(entryIdealRaw + zoneHalf, price);

    // Structural Stop Loss below swing support with ATR buffer
    const structuralAnchor =
      swing.nearestSupport !== null &&
      swing.nearestSupport < entryIdealRaw &&
      entryIdealRaw - swing.nearestSupport <= 3.2 * atr
        ? swing.nearestSupport
        : entryIdealRaw - 1.35 * atr;

    const rawSl = structuralAnchor - 0.45 * atr;
    const minRisk = Math.max(0.85 * atr, entryIdealRaw * (bounds.minPct / 100));
    const maxRisk = Math.min(3.2 * atr, entryIdealRaw * (bounds.maxPct / 100));
    const clampedRisk = Math.min(Math.max(entryIdealRaw - rawSl, minRisk), maxRisk);

    const stopLoss = roundPrice(entryIdealRaw - clampedRisk, price);
    const actualRisk = entryIdeal - stopLoss;
    if (actualRisk <= 0) {
      return buildWaitCandidate(
        price,
        atr,
        marketRegime,
        support,
        resistance,
        timeframe,
        "Jarak stop loss terlalu sempit untuk eksekusi aman.",
        warnings
      );
    }

    // Invalidation level: strict structural failure at or just beyond SL
    const invalidationPrice = roundPrice(stopLoss - 0.15 * atr, price);

    // Targets
    const tp1Raw = entryIdeal + actualRisk * 1.5;
    let tp2Raw = entryIdeal + actualRisk * 2.5;
    if (
      swing.nearestResistance !== null &&
      swing.nearestResistance > entryIdeal + actualRisk * 2.0 &&
      swing.nearestResistance < entryIdeal + actualRisk * 3.4
    ) {
      tp2Raw = swing.nearestResistance;
    }
    const tp3Raw = Math.max(entryIdeal + actualRisk * 4.0, tp2Raw + actualRisk * 1.2);

    const tp1Price = roundPrice(tp1Raw, price);
    const tp2Price = roundPrice(tp2Raw, price);
    const tp3Price = roundPrice(tp3Raw, price);

    const tp1RR = roundNum((tp1Price - entryIdeal) / actualRisk, 2);
    const tp2RR = roundNum((tp2Price - entryIdeal) / actualRisk, 2);
    const tp3RR = roundNum((tp3Price - entryIdeal) / actualRisk, 2);

    if (tp2RR < 1.8) {
      return buildWaitCandidate(
        price,
        atr,
        marketRegime,
        support,
        resistance,
        timeframe,
        `Risk/Reward menuju resistance terdekat hanya 1:${tp2RR} (di bawah minimum 1:1.8).`,
        warnings
      );
    }

    const stopLossPct = roundNum((actualRisk / entryIdeal) * 100, 2);
    reasons.push(
      `Stop Loss terlindung di bawah struktur support (${stopLoss}) dengan Risk/Reward 1:${tp2RR} ke TP2.`
    );
    if (rvol >= 1.15) {
      reasons.push(`Aktivitas volume aktif (${roundNum(rvol, 2)}x rata-rata 20 candle).`);
    }

    return {
      direction: "LONG",
      strategy,
      marketRegime,
      entryIdeal,
      entryZoneLow,
      entryZoneHigh,
      entryType,
      stopLoss,
      stopLossPct,
      tp1: {
        price: tp1Price,
        pct: roundNum(((tp1Price - entryIdeal) / entryIdeal) * 100, 2),
        rr: tp1RR,
      },
      tp2: {
        price: tp2Price,
        pct: roundNum(((tp2Price - entryIdeal) / entryIdeal) * 100, 2),
        rr: tp2RR,
      },
      tp3: {
        price: tp3Price,
        pct: roundNum(((tp3Price - entryIdeal) / entryIdeal) * 100, 2),
        rr: tp3RR,
      },
      invalidationPrice,
      invalidationRule: `Setup LONG batal jika candle ${timeframe} close di bawah ${invalidationPrice} (struktur bullish patah), atau jika harga menyentuh TP1 (${tp1Price}) lebih dulu sebelum entry terisi.`,
      reasons,
      warnings,
    };
  }

  // SHORT setup
  if (strategy === "BREAKOUT_CONTINUATION") {
    entryIdealRaw = price;
    entryType = "MARKET_BREAKOUT";
  } else if (strategy === "TREND_PULLBACK") {
    const valueAnchor = Math.min(ema20, resistance - 0.2 * atr);
    entryIdealRaw =
      price < valueAnchor
        ? Math.min(valueAnchor, price + 0.55 * atr)
        : price;
    entryType = entryIdealRaw > price * 1.001 ? "LIMIT_PULLBACK" : "MARKET_BREAKOUT";
  } else {
    entryIdealRaw = Math.min(resistance - 0.2 * atr, price + 0.35 * atr);
    entryIdealRaw = Math.max(entryIdealRaw, price);
    entryType = entryIdealRaw > price * 1.001 ? "LIMIT_PULLBACK" : "MARKET_BREAKOUT";
  }

  const zoneHalf = Math.min(0.2 * atr, entryIdealRaw * 0.0035);
  const entryIdeal = roundPrice(entryIdealRaw, price);
  const entryZoneLow = roundPrice(entryIdealRaw - zoneHalf, price);
  const entryZoneHigh = roundPrice(entryIdealRaw + zoneHalf, price);

  const structuralAnchor =
    swing.nearestResistance !== null &&
    swing.nearestResistance > entryIdealRaw &&
    swing.nearestResistance - entryIdealRaw <= 3.2 * atr
      ? swing.nearestResistance
      : entryIdealRaw + 1.35 * atr;

  const rawSl = structuralAnchor + 0.45 * atr;
  const minRisk = Math.max(0.85 * atr, entryIdealRaw * (bounds.minPct / 100));
  const maxRisk = Math.min(3.2 * atr, entryIdealRaw * (bounds.maxPct / 100));
  const clampedRisk = Math.min(Math.max(rawSl - entryIdealRaw, minRisk), maxRisk);

  const stopLoss = roundPrice(entryIdealRaw + clampedRisk, price);
  const actualRisk = stopLoss - entryIdeal;
  if (actualRisk <= 0) {
    return buildWaitCandidate(
      price,
      atr,
      marketRegime,
      support,
      resistance,
      timeframe,
      "Jarak stop loss terlalu sempit untuk eksekusi aman.",
      warnings
    );
  }

  const invalidationPrice = roundPrice(stopLoss + 0.15 * atr, price);

  const tp1Raw = Math.max(entryIdeal - actualRisk * 1.5, entryIdeal * 0.05);
  let tp2Raw = Math.max(entryIdeal - actualRisk * 2.5, entryIdeal * 0.05);
  if (
    swing.nearestSupport !== null &&
    swing.nearestSupport < entryIdeal - actualRisk * 2.0 &&
    swing.nearestSupport > entryIdeal - actualRisk * 3.4
  ) {
    tp2Raw = swing.nearestSupport;
  }
  const tp3Raw = Math.max(
    Math.min(entryIdeal - actualRisk * 4.0, tp2Raw - actualRisk * 1.2),
    entryIdeal * 0.02
  );

  const tp1Price = roundPrice(tp1Raw, price);
  const tp2Price = roundPrice(tp2Raw, price);
  const tp3Price = roundPrice(tp3Raw, price);

  const tp1RR = roundNum((entryIdeal - tp1Price) / actualRisk, 2);
  const tp2RR = roundNum((entryIdeal - tp2Price) / actualRisk, 2);
  const tp3RR = roundNum((entryIdeal - tp3Price) / actualRisk, 2);

  if (tp2RR < 1.8) {
    return buildWaitCandidate(
      price,
      atr,
      marketRegime,
      support,
      resistance,
      timeframe,
      `Risk/Reward menuju support terdekat hanya 1:${tp2RR} (di bawah minimum 1:1.8).`,
      warnings
    );
  }

  const stopLossPct = roundNum((actualRisk / entryIdeal) * 100, 2);
  reasons.push(
    `Stop Loss terlindung di atas struktur resistance (${stopLoss}) dengan Risk/Reward 1:${tp2RR} ke TP2.`
  );
  if (rvol >= 1.15) {
    reasons.push(`Tekanan volume aktif (${roundNum(rvol, 2)}x rata-rata 20 candle).`);
  }

  return {
    direction: "SHORT",
    strategy,
    marketRegime,
    entryIdeal,
    entryZoneLow,
    entryZoneHigh,
    entryType,
    stopLoss,
    stopLossPct,
    tp1: {
      price: tp1Price,
      pct: roundNum(((entryIdeal - tp1Price) / entryIdeal) * 100, 2),
      rr: tp1RR,
    },
    tp2: {
      price: tp2Price,
      pct: roundNum(((entryIdeal - tp2Price) / entryIdeal) * 100, 2),
      rr: tp2RR,
    },
    tp3: {
      price: tp3Price,
      pct: roundNum(((entryIdeal - tp3Price) / entryIdeal) * 100, 2),
      rr: tp3RR,
    },
    invalidationPrice,
    invalidationRule: `Setup SHORT batal jika candle ${timeframe} close di atas ${invalidationPrice} (struktur bearish patah), atau jika harga menyentuh TP1 (${tp1Price}) lebih dulu sebelum entry terisi.`,
    reasons,
    warnings,
  };
}
