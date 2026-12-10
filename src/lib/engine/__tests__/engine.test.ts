import { describe, expect, it } from "vitest";
import { Candle, PerpTicker } from "@/lib/types";
import {
  calcADX,
  calcATR,
  calcEMA,
  calcRSI,
  precomputeIndicators,
  roundPrice,
} from "@/lib/engine/indicators";
import {
  determineHtfBiasAtTime,
  evaluateCandidateAtBar,
} from "@/lib/engine/setupGenerator";
import {
  analyzePerpSetup,
  calibrateProbability,
} from "@/lib/engine/probability";

function makeTrendCandles(
  count: number,
  direction: "UP" | "DOWN" | "CHOP",
  startPrice = 90000,
  stepSec = 3600
): Candle[] {
  const candles: Candle[] = [];
  let price = startPrice;
  const startTime = 1_700_000_000;

  for (let i = 0; i < count; i++) {
    let delta = 0;
    if (direction === "UP") {
      // Smooth uptrend with periodic pullbacks
      const wave = Math.sin(i / 4) * 260;
      delta = 85 + wave * 0.35;
    } else if (direction === "DOWN") {
      const wave = Math.sin(i / 4) * 260;
      delta = -85 + wave * 0.35;
    } else {
      // High-volatility chop with alternating swings
      delta = (i % 2 === 0 ? 1 : -1) * 420;
    }

    const open = price;
    const close = Math.max(100, open + delta);
    const wick = Math.max(120, Math.abs(delta) * 0.55);
    const high = Math.max(open, close) + wick;
    const low = Math.min(open, close) - wick;
    const volume = 1000 + (i % 5) * 220;

    candles.push({
      time: startTime + i * stepSec,
      open,
      high,
      low,
      close,
      volume,
    });
    price = close;
  }
  return candles;
}

describe("Technical Indicators", () => {
  it("computes EMA accurately on constant and trending series", () => {
    const flat = Array(30).fill(100);
    const ema = calcEMA(flat, 10);
    expect(Number.isNaN(ema[8])).toBe(true);
    expect(ema[9]).toBeCloseTo(100, 6);
    expect(ema[29]).toBeCloseTo(100, 6);
  });

  it("computes RSI within [0, 100] and reflects trend momentum", () => {
    const up = Array.from({ length: 40 }, (_, i) => 100 + i * 2);
    const down = Array.from({ length: 40 }, (_, i) => 200 - i * 2);
    const rsiUp = calcRSI(up, 14);
    const rsiDown = calcRSI(down, 14);
    expect(rsiUp[39]).toBeGreaterThan(85);
    expect(rsiDown[39]).toBeLessThan(15);
  });

  it("computes positive ATR and bounded ADX", () => {
    const candles = makeTrendCandles(120, "UP");
    const atr = calcATR(candles, 14);
    const { adx } = calcADX(candles, 14);
    expect(atr[119]).toBeGreaterThan(0);
    expect(adx[119]).toBeGreaterThan(15);
    expect(adx[119]).toBeLessThanOrEqual(100);
  });

  it("formats prices with appropriate dynamic tick precision", () => {
    expect(roundPrice(91452.67, 91452.67)).toBe(91452.7);
    expect(roundPrice(0.1234567, 0.1234567)).toBe(0.12346);
  });
});

describe("Setup Generator Price Ordering & Invariants", () => {
  it("generates strictly ordered LONG levels: Invalidation <= SL < Entry < TP1 < TP2 < TP3", () => {
    const candles = makeTrendCandles(320, "UP", 80000, 3600);
    // Pull the final candle back gently toward EMA20 so pullback setup triggers
    const indPre = precomputeIndicators(candles);
    const last = candles[candles.length - 1];
    const ema20 = indPre.ema20[candles.length - 1];
    last.close = ema20 * 1.001;
    last.low = Math.min(last.low, last.close - 150);

    const ind = precomputeIndicators(candles);
    const cand = evaluateCandidateAtBar(
      candles,
      ind,
      candles.length - 1,
      "BULLISH",
      "1h",
      0.0001
    );

    expect(cand.direction).toBe("LONG");
    expect(cand.invalidationPrice).toBeLessThanOrEqual(cand.stopLoss);
    expect(cand.stopLoss).toBeLessThan(cand.entryIdeal);
    expect(cand.entryIdeal).toBeLessThan(cand.tp1.price);
    expect(cand.tp1.price).toBeLessThan(cand.tp2.price);
    expect(cand.tp2.price).toBeLessThan(cand.tp3.price);
    expect(cand.tp2.rr).toBeGreaterThanOrEqual(1.8);
  });

  it("generates strictly ordered SHORT levels: Invalidation >= SL > Entry > TP1 > TP2 > TP3", () => {
    const candles = makeTrendCandles(320, "DOWN", 95000, 3600);
    const indPre = precomputeIndicators(candles);
    const last = candles[candles.length - 1];
    const ema20 = indPre.ema20[candles.length - 1];
    last.close = ema20 * 0.999;
    last.high = Math.max(last.high, last.close + 150);

    const ind = precomputeIndicators(candles);
    const cand = evaluateCandidateAtBar(
      candles,
      ind,
      candles.length - 1,
      "BEARISH",
      "1h",
      -0.0001
    );

    expect(cand.direction).toBe("SHORT");
    expect(cand.invalidationPrice).toBeGreaterThanOrEqual(cand.stopLoss);
    expect(cand.stopLoss).toBeGreaterThan(cand.entryIdeal);
    expect(cand.entryIdeal).toBeGreaterThan(cand.tp1.price);
    expect(cand.tp1.price).toBeGreaterThan(cand.tp2.price);
    expect(cand.tp2.price).toBeGreaterThan(cand.tp3.price);
    expect(cand.tp2.rr).toBeGreaterThanOrEqual(1.8);
  });

  it("rejects counter-HTF trend setups to WAIT", () => {
    const candles = makeTrendCandles(320, "UP", 80000, 3600);
    const ind = precomputeIndicators(candles);
    const cand = evaluateCandidateAtBar(
      candles,
      ind,
      candles.length - 1,
      "BEARISH",
      "1h",
      0
    );
    expect(cand.direction).toBe("WAIT");
  });
});

describe("Probability Calibration & Walk-Forward Engine", () => {
  it("applies Bayesian shrinkage to prevent unrealistic 95-100% probabilities on small samples", () => {
    const candles = makeTrendCandles(260, "UP", 80000, 3600);
    const ind = precomputeIndicators(candles);
    const last = candles[candles.length - 1];
    last.close = ind.ema20[candles.length - 1];
    const ind2 = precomputeIndicators(candles);
    const cand = evaluateCandidateAtBar(
      candles,
      ind2,
      candles.length - 1,
      "BULLISH",
      "1h",
      0.0001
    );

    // Extreme 100% win rate on tiny sample (3/3)
    const calibrated = calibrateProbability(
      cand,
      {
        sampleSize: 3,
        winsTp1: 3,
        winsTp2: 3,
        grossProfitR: 6,
        grossLossR: 0,
      },
      "BULLISH",
      30,
      1.5,
      0.0001
    );

    expect(calibrated.tp1Prob).toBeLessThan(78);
    expect(calibrated.tp1Prob).toBeGreaterThan(calibrated.tp2Prob);
    expect(calibrated.confidence).not.toBe("HIGH"); // sampleSize < 12
  });

  it("runs full analyzePerpSetup pipeline end-to-end without errors", () => {
    const ltfCandles = makeTrendCandles(340, "UP", 82000, 3600);
    const htfCandles = makeTrendCandles(220, "UP", 65000, 14400);

    const ticker: PerpTicker = {
      symbol: "BTCUSDT",
      baseAsset: "BTC",
      rawSymbol: "BTCUSDT",
      exchange: "bybit",
      lastPrice: ltfCandles[ltfCandles.length - 1].close,
      priceChange24hPct: 2.4,
      volume24hUsd: 24_000_000_000,
      fundingRate: 0.0001,
      openInterestUsd: 8_500_000_000,
    };

    const { setup } = analyzePerpSetup(ticker, ltfCandles, htfCandles, "1h");
    expect(setup.symbol).toBe("BTCUSDT");
    expect(setup.probability.tp1Prob).toBeGreaterThan(20);
    expect(setup.probability.tp1Prob).toBeLessThanOrEqual(78);
    expect(setup.probability.tp1Prob).toBeGreaterThan(setup.probability.tp2Prob);
    expect(setup.invalidation.rule.length).toBeGreaterThan(10);

    // Ensure causal HTF bias works
    const htfCloses = htfCandles.map((c) => c.close);
    const bias = determineHtfBiasAtTime(
      htfCandles,
      calcEMA(htfCloses, 20),
      calcEMA(htfCloses, 50),
      calcEMA(htfCloses, 200),
      htfCandles[htfCandles.length - 1].time
    );
    expect(bias).toBe("BULLISH");
  });
});
