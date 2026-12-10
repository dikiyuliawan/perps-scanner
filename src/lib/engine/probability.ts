import {
  Candle,
  ConfidenceLevel,
  PerpTicker,
  ProbabilityMetrics,
  Timeframe,
  TradeSetup,
  getHtfForTimeframe,
} from "@/lib/types";
import {
  calcEMA,
  precomputeIndicators,
  PrecomputedIndicators,
  roundNum,
} from "@/lib/engine/indicators";
import {
  CandidateSetup,
  determineHtfBiasAtTime,
  evaluateCandidateAtBar,
  HtfBias,
} from "@/lib/engine/setupGenerator";

interface BacktestStats {
  sampleSize: number;
  winsTp1: number;
  winsTp2: number;
  grossProfitR: number;
  grossLossR: number;
}

/**
 * Strictly causal walk-forward backtest over historical candles.
 * Simulates the exact candidate setup rules bar-by-bar with realistic limit-fill
 * and conservative same-candle SL-first tie breaking.
 */
export function runWalkForwardBacktest(
  candles: Candle[],
  ind: PrecomputedIndicators,
  htfCandles: Candle[],
  htfEma20: number[],
  htfEma50: number[],
  htfEma200: number[],
  timeframe: Timeframe,
  targetDirection?: "LONG" | "SHORT"
): BacktestStats {
  const stats: BacktestStats = {
    sampleSize: 0,
    winsTp1: 0,
    winsTp2: 0,
    grossProfitR: 0,
    grossLossR: 0,
  };

  const len = candles.length;
  if (len < 120) return stats;

  const startBar = Math.max(60, len - 280);
  const endBar = len - 12;
  const maxFillWaitBars = 6;
  const maxHoldBars = 40;
  const cooldownBars = 4;

  let nextAllowedBar = startBar;

  for (let i = startBar; i <= endBar; i++) {
    if (i < nextAllowedBar) continue;

    const htfBias = determineHtfBiasAtTime(
      htfCandles,
      htfEma20,
      htfEma50,
      htfEma200,
      candles[i].time
    );

    const cand = evaluateCandidateAtBar(candles, ind, i, htfBias, timeframe, 0);
    if (cand.direction === "WAIT") continue;
    if (targetDirection && cand.direction !== targetDirection) continue;

    // 1. Wait for entry fill (market enters next open; limit waits up to maxFillWaitBars)
    let fillBar = -1;
    if (cand.entryType === "MARKET_BREAKOUT") {
      fillBar = i + 1;
    } else {
      for (let f = i + 1; f <= Math.min(i + maxFillWaitBars, len - 2); f++) {
        const bar = candles[f];
        if (cand.direction === "LONG") {
          // Cancelled if invalidated or TP1 hit before pullback
          if (bar.close < cand.invalidationPrice || bar.high >= cand.tp1.price) {
            break;
          }
          if (bar.low <= cand.entryZoneHigh && bar.high >= cand.entryZoneLow) {
            fillBar = f;
            break;
          }
        } else {
          if (bar.close > cand.invalidationPrice || bar.low <= cand.tp1.price) {
            break;
          }
          if (bar.high >= cand.entryZoneLow && bar.low <= cand.entryZoneHigh) {
            fillBar = f;
            break;
          }
        }
      }
    }

    if (fillBar === -1) continue;

    // 2. Simulate outcome forward from fillBar + 1
    let hitTp1 = false;
    let hitTp2 = false;
    let hitSl = false;
    let resolved = false;

    const holdEnd = Math.min(fillBar + maxHoldBars, len - 1);
    for (let j = fillBar + 1; j <= holdEnd; j++) {
      const bar = candles[j];
      if (cand.direction === "LONG") {
        // Conservative: check SL first if both SL and TP touched in same candle
        if (bar.low <= cand.stopLoss) {
          hitSl = true;
          resolved = true;
          break;
        }
        if (!hitTp1 && bar.high >= cand.tp1.price) {
          hitTp1 = true;
        }
        if (bar.high >= cand.tp2.price) {
          hitTp2 = true;
          resolved = true;
          break;
        }
      } else {
        if (bar.high >= cand.stopLoss) {
          hitSl = true;
          resolved = true;
          break;
        }
        if (!hitTp1 && bar.low <= cand.tp1.price) {
          hitTp1 = true;
        }
        if (bar.low <= cand.tp2.price) {
          hitTp2 = true;
          resolved = true;
          break;
        }
      }
    }

    // Only count trades that reached at least TP1, TP2, or SL (or evaluate mark-to-market at horizon)
    stats.sampleSize += 1;
    if (hitTp1) stats.winsTp1 += 1;
    if (hitTp2) stats.winsTp2 += 1;

    // Calculate realized R using 50% TP1 + 50% TP2 management
    let realizedR = 0;
    if (hitTp2) {
      realizedR = 0.5 * cand.tp1.rr + 0.5 * cand.tp2.rr;
    } else if (hitTp1 && hitSl) {
      realizedR = 0.5 * cand.tp1.rr - 0.5 * 1.0;
    } else if (hitTp1 && !resolved) {
      realizedR = 0.5 * cand.tp1.rr;
    } else if (hitSl) {
      realizedR = -1.0;
    } else {
      // Mark to market at horizon end
      const exitClose = candles[holdEnd].close;
      const risk = Math.abs(cand.entryIdeal - cand.stopLoss);
      if (risk > 0) {
        const diff =
          cand.direction === "LONG"
            ? exitClose - cand.entryIdeal
            : cand.entryIdeal - exitClose;
        realizedR = Math.max(-1, Math.min(cand.tp2.rr, diff / risk));
      }
    }

    if (realizedR >= 0) stats.grossProfitR += realizedR;
    else stats.grossLossR += Math.abs(realizedR);

    nextAllowedBar = fillBar + cooldownBars;
  }

  return stats;
}

/**
 * Calibrates win probabilities using Bayesian Beta-Binomial shrinkage
 * toward theoretical R:R priors + bounded live confluence adjustment.
 */
export function calibrateProbability(
  cand: CandidateSetup,
  stats: BacktestStats,
  htfBias: HtfBias,
  adx: number,
  rvol: number,
  fundingRate: number
): ProbabilityMetrics {
  const priorStrength = 10; // Bayesian shrinkage weight to prevent small-sample overfitting

  // Theoretical breakeven baseline adjusted slightly for trend edge
  const priorTp1 = 1 / (1 + cand.tp1.rr); // ~0.40 for 1.5R
  const priorTp2 = 1 / (1 + cand.tp2.rr); // ~0.286 for 2.5R

  const baseTp1 =
    (stats.winsTp1 + priorStrength * priorTp1) /
    (stats.sampleSize + priorStrength);
  const baseTp2 =
    (stats.winsTp2 + priorStrength * priorTp2) /
    (stats.sampleSize + priorStrength);

  // Bounded live confluence adjustment (-0.08 to +0.08)
  let adj = 0;
  if (cand.direction === "LONG") {
    if (htfBias === "BULLISH") adj += 0.035;
    if (fundingRate > 0.0005) adj -= 0.04;
    else if (fundingRate < -0.0003) adj += 0.025;
  } else if (cand.direction === "SHORT") {
    if (htfBias === "BEARISH") adj += 0.035;
    if (fundingRate < -0.0003) adj -= 0.04;
    else if (fundingRate > 0.0005) adj += 0.025;
  }

  if (cand.strategy !== "RANGE_REVERSION" && adx >= 25) adj += 0.02;
  if (rvol >= 1.25) adj += 0.015;
  if (stats.sampleSize >= 12 && stats.grossProfitR > stats.grossLossR * 1.25) {
    adj += 0.015;
  }

  adj = Math.max(-0.08, Math.min(0.08, adj));

  const calibratedTp1 = Math.max(0.25, Math.min(0.78, baseTp1 + adj));
  const calibratedTp2 = Math.max(
    0.15,
    Math.min(calibratedTp1 - 0.06, Math.min(0.62, baseTp2 + adj * 0.8))
  );

  // Expected Value in R (50% exit at TP1, 50% exit at TP2)
  const evTp1Leg = calibratedTp1 * cand.tp1.rr - (1 - calibratedTp1) * 1;
  const evTp2Leg = calibratedTp2 * cand.tp2.rr - (1 - calibratedTp2) * 1;
  const expectedValueR = roundNum(0.5 * evTp1Leg + 0.5 * evTp2Leg, 2);

  const rawWinTp1 =
    stats.sampleSize > 0
      ? roundNum((stats.winsTp1 / stats.sampleSize) * 100, 1)
      : roundNum(priorTp1 * 100, 1);
  const rawWinTp2 =
    stats.sampleSize > 0
      ? roundNum((stats.winsTp2 / stats.sampleSize) * 100, 1)
      : roundNum(priorTp2 * 100, 1);

  const profitFactor =
    stats.grossLossR > 0
      ? roundNum(stats.grossProfitR / stats.grossLossR, 2)
      : stats.grossProfitR > 0
      ? 2.5
      : 1.0;

  let confidence: ConfidenceLevel = "LOW";
  if (stats.sampleSize >= 12 && expectedValueR >= 0.25 && calibratedTp1 >= 0.52) {
    confidence = "HIGH";
  } else if (stats.sampleSize >= 6 && expectedValueR >= 0.08) {
    confidence = "MEDIUM";
  }

  return {
    tp1Prob: roundNum(calibratedTp1 * 100, 1),
    tp2Prob: roundNum(calibratedTp2 * 100, 1),
    confidence,
    expectedValueR,
    sampleSize: stats.sampleSize,
    historicalWinRateTp1: rawWinTp1,
    historicalWinRateTp2: rawWinTp2,
    profitFactor,
  };
}

/**
 * Full pipeline: computes indicators, evaluates current setup, runs causal
 * walk-forward backtest, calibrates probabilities, and builds TradeSetup.
 */
export function analyzePerpSetup(
  ticker: PerpTicker,
  candles: Candle[],
  htfCandles: Candle[],
  timeframe: Timeframe
): {
  setup: TradeSetup;
  indicators: PrecomputedIndicators;
} {
  const htfTimeframe = getHtfForTimeframe(timeframe);
  const ind = precomputeIndicators(candles);

  const htfCloses = htfCandles.map((c) => c.close);
  const htfEma20 = calcEMA(htfCloses, 20);
  const htfEma50 = calcEMA(htfCloses, 50);
  const htfEma200 = calcEMA(htfCloses, 200);

  const lastIdx = candles.length - 1;
  const lastCandle = candles[lastIdx];
  const currentPrice = ticker.lastPrice > 0 ? ticker.lastPrice : lastCandle.close;

  const htfBias = determineHtfBiasAtTime(
    htfCandles,
    htfEma20,
    htfEma50,
    htfEma200,
    lastCandle.time
  );

  const cand = evaluateCandidateAtBar(
    candles,
    ind,
    lastIdx,
    htfBias,
    timeframe,
    ticker.fundingRate
  );

  // Backtest matching setups (fallback to both directions if directional sample < 5)
  let btStats = runWalkForwardBacktest(
    candles,
    ind,
    htfCandles,
    htfEma20,
    htfEma50,
    htfEma200,
    timeframe,
    cand.direction === "WAIT" ? undefined : cand.direction
  );
  if (cand.direction !== "WAIT" && btStats.sampleSize < 5) {
    btStats = runWalkForwardBacktest(
      candles,
      ind,
      htfCandles,
      htfEma20,
      htfEma50,
      htfEma200,
      timeframe,
      undefined
    );
  }

  const adxVal = Number.isFinite(ind.adx14[lastIdx]) ? ind.adx14[lastIdx] : 15;
  const rvolVal = Number.isFinite(ind.rvol[lastIdx]) ? ind.rvol[lastIdx] : 1;

  const probability = calibrateProbability(
    cand,
    btStats,
    htfBias,
    adxVal,
    rvolVal,
    ticker.fundingRate
  );

  // Enforce positive mathematical expectancy filter
  let finalDirection = cand.direction;
  const reasons = [...cand.reasons];
  const warnings = [...cand.warnings];
  let invalidationRule = cand.invalidationRule;

  if (finalDirection !== "WAIT" && probability.expectedValueR <= 0) {
    finalDirection = "WAIT";
    warnings.push(
      `Expected Value historis negatif (${probability.expectedValueR}R) — setup ditahan agar tidak memaksa entry.`
    );
    invalidationRule = `Setup ditahan (WAIT) karena backtest historis belum mendukung EV positif (${probability.expectedValueR}R).`;
  }

  const fundingPct = roundNum(ticker.fundingRate * 100, 4);
  const fundingBias: "CROWDED_LONG" | "CROWDED_SHORT" | "NEUTRAL" =
    ticker.fundingRate > 0.0005
      ? "CROWDED_LONG"
      : ticker.fundingRate < -0.0003
      ? "CROWDED_SHORT"
      : "NEUTRAL";

  const entryDistPct =
    currentPrice > 0
      ? roundNum(((cand.entryIdeal - currentPrice) / currentPrice) * 100, 2)
      : 0;

  // Composite score for ranking actionable setups on top
  let setupScore = 0;
  if (finalDirection !== "WAIT") {
    setupScore =
      100 +
      probability.tp1Prob * 0.8 +
      probability.expectedValueR * 45 +
      Math.min(Math.log10(Math.max(ticker.volume24hUsd, 1)) * 2, 25);
  } else {
    setupScore =
      Math.min(Math.log10(Math.max(ticker.volume24hUsd, 1)) * 4, 45) +
      probability.tp1Prob * 0.2;
  }

  const atrVal = Number.isFinite(ind.atr14[lastIdx]) ? ind.atr14[lastIdx] : 0;

  const setup: TradeSetup = {
    symbol: ticker.symbol,
    baseAsset: ticker.baseAsset,
    exchange: ticker.exchange,
    timeframe,
    htfTimeframe,
    currentPrice,
    volume24hUsd: ticker.volume24hUsd,
    priceChange24hPct: roundNum(ticker.priceChange24hPct, 2),
    direction: finalDirection,
    strategy: finalDirection === "WAIT" ? "NONE" : cand.strategy,
    marketRegime: cand.marketRegime,
    entry: {
      ideal: cand.entryIdeal,
      zoneLow: cand.entryZoneLow,
      zoneHigh: cand.entryZoneHigh,
      type: finalDirection === "WAIT" ? "NONE" : cand.entryType,
      distanceFromCurrentPct: entryDistPct,
    },
    stopLoss: {
      price: cand.stopLoss,
      distancePct: cand.stopLossPct,
    },
    takeProfits: {
      tp1: cand.tp1,
      tp2: cand.tp2,
      tp3: cand.tp3,
    },
    invalidation: {
      price: cand.invalidationPrice,
      rule: invalidationRule,
    },
    probability,
    derivatives: {
      fundingRatePct: fundingPct,
      fundingBias,
      openInterestUsd: ticker.openInterestUsd,
      rvol: roundNum(rvolVal, 2),
    },
    indicators: {
      ema20: Number.isFinite(ind.ema20[lastIdx]) ? ind.ema20[lastIdx] : currentPrice,
      ema50: Number.isFinite(ind.ema50[lastIdx]) ? ind.ema50[lastIdx] : currentPrice,
      ema200: Number.isFinite(ind.ema200[lastIdx]) ? ind.ema200[lastIdx] : currentPrice,
      rsi14: roundNum(Number.isFinite(ind.rsi14[lastIdx]) ? ind.rsi14[lastIdx] : 50, 1),
      adx14: roundNum(adxVal, 1),
      atr14: atrVal,
      atrPct: currentPrice > 0 ? roundNum((atrVal / currentPrice) * 100, 2) : 0,
      vwap: Number.isFinite(ind.vwap[lastIdx]) ? ind.vwap[lastIdx] : currentPrice,
      htfTrend: htfBias,
    },
    reasons,
    warnings,
    setupScore: roundNum(setupScore, 2),
    updatedAt: Date.now(),
  };

  return { setup, indicators: ind };
}
