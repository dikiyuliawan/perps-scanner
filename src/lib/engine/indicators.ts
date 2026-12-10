import { Candle } from "@/lib/types";

export function roundPrice(price: number, reference?: number): number {
  const ref = Math.abs(reference ?? price);
  if (!Number.isFinite(price) || ref === 0) return 0;

  let decimals = 2;
  if (ref >= 10000) decimals = 1;
  else if (ref >= 100) decimals = 2;
  else if (ref >= 10) decimals = 3;
  else if (ref >= 1) decimals = 4;
  else if (ref >= 0.1) decimals = 5;
  else if (ref >= 0.01) decimals = 6;
  else if (ref >= 0.001) decimals = 7;
  else decimals = 8;

  const factor = Math.pow(10, decimals);
  return Math.round(price * factor) / factor;
}

export function roundNum(val: number, decimals = 2): number {
  if (!Number.isFinite(val)) return 0;
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

export function calcEMA(values: number[], period: number): number[] {
  const result = new Array<number>(values.length).fill(NaN);
  if (values.length < period || period <= 0) return result;

  let sum = 0;
  for (let i = 0; i < period; i++) {
    sum += values[i];
  }
  let ema = sum / period;
  result[period - 1] = ema;

  const k = 2 / (period + 1);
  for (let i = period; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
    result[i] = ema;
  }
  return result;
}

export function calcRSI(closes: number[], period = 14): number[] {
  const result = new Array<number>(closes.length).fill(NaN);
  if (closes.length <= period) return result;

  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gainSum += diff;
    else lossSum += Math.abs(diff);
  }

  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  result[period] =
    avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? Math.abs(diff) : 0;

    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;

    result[i] =
      avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return result;
}

export function calcATR(candles: Candle[], period = 14): number[] {
  const result = new Array<number>(candles.length).fill(NaN);
  if (candles.length <= period) return result;

  const tr = new Array<number>(candles.length).fill(0);
  tr[0] = candles[0].high - candles[0].low;
  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    const prevClose = candles[i - 1].close;
    tr[i] = Math.max(
      c.high - c.low,
      Math.abs(c.high - prevClose),
      Math.abs(c.low - prevClose)
    );
  }

  let sum = 0;
  for (let i = 1; i <= period; i++) sum += tr[i];
  let atr = sum / period;
  result[period] = atr;

  for (let i = period + 1; i < candles.length; i++) {
    atr = (atr * (period - 1) + tr[i]) / period;
    result[i] = atr;
  }
  return result;
}

export function calcADX(
  candles: Candle[],
  period = 14
): { adx: number[]; plusDI: number[]; minusDI: number[] } {
  const len = candles.length;
  const adx = new Array<number>(len).fill(NaN);
  const plusDI = new Array<number>(len).fill(NaN);
  const minusDI = new Array<number>(len).fill(NaN);
  if (len <= period * 2) return { adx, plusDI, minusDI };

  const tr = new Array<number>(len).fill(0);
  const plusDM = new Array<number>(len).fill(0);
  const minusDM = new Array<number>(len).fill(0);

  for (let i = 1; i < len; i++) {
    const curr = candles[i];
    const prev = candles[i - 1];
    tr[i] = Math.max(
      curr.high - curr.low,
      Math.abs(curr.high - prev.close),
      Math.abs(curr.low - prev.close)
    );
    const upMove = curr.high - prev.high;
    const downMove = prev.low - curr.low;
    plusDM[i] = upMove > downMove && upMove > 0 ? upMove : 0;
    minusDM[i] = downMove > upMove && downMove > 0 ? downMove : 0;
  }

  let smoothTR = 0;
  let smoothPlusDM = 0;
  let smoothMinusDM = 0;
  for (let i = 1; i <= period; i++) {
    smoothTR += tr[i];
    smoothPlusDM += plusDM[i];
    smoothMinusDM += minusDM[i];
  }

  const dx = new Array<number>(len).fill(NaN);
  for (let i = period; i < len; i++) {
    if (i > period) {
      smoothTR = smoothTR - smoothTR / period + tr[i];
      smoothPlusDM = smoothPlusDM - smoothPlusDM / period + plusDM[i];
      smoothMinusDM = smoothMinusDM - smoothMinusDM / period + minusDM[i];
    }

    const pdi = smoothTR > 0 ? (smoothPlusDM / smoothTR) * 100 : 0;
    const mdi = smoothTR > 0 ? (smoothMinusDM / smoothTR) * 100 : 0;
    plusDI[i] = pdi;
    minusDI[i] = mdi;

    const diSum = pdi + mdi;
    dx[i] = diSum > 0 ? (Math.abs(pdi - mdi) / diSum) * 100 : 0;
  }

  let dxSum = 0;
  const firstAdxIdx = period * 2 - 1;
  for (let i = period; i <= firstAdxIdx; i++) {
    dxSum += dx[i];
  }
  let smoothAdx = dxSum / period;
  adx[firstAdxIdx] = smoothAdx;

  for (let i = firstAdxIdx + 1; i < len; i++) {
    smoothAdx = (smoothAdx * (period - 1) + dx[i]) / period;
    adx[i] = smoothAdx;
  }

  return { adx, plusDI, minusDI };
}

export function calcRollingVWAP(candles: Candle[], window = 48): number[] {
  const result = new Array<number>(candles.length).fill(NaN);
  let pvSum = 0;
  let vSum = 0;

  for (let i = 0; i < candles.length; i++) {
    const typical = (candles[i].high + candles[i].low + candles[i].close) / 3;
    pvSum += typical * candles[i].volume;
    vSum += candles[i].volume;

    if (i >= window) {
      const old = candles[i - window];
      const oldTypical = (old.high + old.low + old.close) / 3;
      pvSum -= oldTypical * old.volume;
      vSum -= old.volume;
    }

    result[i] = vSum > 0 ? pvSum / vSum : candles[i].close;
  }

  return result;
}

export function calcRVOL(candles: Candle[], lookback = 20): number[] {
  const result = new Array<number>(candles.length).fill(1);
  if (candles.length <= lookback) return result;

  let volSum = 0;
  for (let i = 0; i < lookback; i++) volSum += candles[i].volume;

  for (let i = lookback; i < candles.length; i++) {
    const avg = volSum / lookback;
    result[i] = avg > 0 ? candles[i].volume / avg : 1;
    volSum = volSum - candles[i - lookback].volume + candles[i].volume;
  }
  return result;
}

export interface SwingStructure {
  nearestSupport: number | null;
  nearestResistance: number | null;
  recentLow: number;
  recentHigh: number;
}

/**
 * Strictly causal pivot finder: only considers pivots fully confirmed
 * at or before `endIndex` (pivot index <= endIndex - right).
 */
export function findSwingStructure(
  candles: Candle[],
  endIndex: number,
  left = 3,
  right = 3,
  lookback = 72
): SwingStructure {
  const refPrice = candles[endIndex].close;
  const start = Math.max(left, endIndex - lookback);
  const maxPivotIdx = endIndex - right;

  const swingLows: number[] = [];
  const swingHighs: number[] = [];

  for (let p = start; p <= maxPivotIdx; p++) {
    let isLow = true;
    let isHigh = true;
    const pLow = candles[p].low;
    const pHigh = candles[p].high;

    for (let k = p - left; k <= p + right; k++) {
      if (k === p) continue;
      if (candles[k].low < pLow) isLow = false;
      if (candles[k].high > pHigh) isHigh = false;
      if (!isLow && !isHigh) break;
    }

    if (isLow) swingLows.push(pLow);
    if (isHigh) swingHighs.push(pHigh);
  }

  let recentLow = Infinity;
  let recentHigh = -Infinity;
  const recentStart = Math.max(0, endIndex - 24);
  for (let i = recentStart; i <= endIndex; i++) {
    if (candles[i].low < recentLow) recentLow = candles[i].low;
    if (candles[i].high > recentHigh) recentHigh = candles[i].high;
  }

  const supportsBelow = swingLows.filter((l) => l < refPrice);
  const resistancesAbove = swingHighs.filter((h) => h > refPrice);

  const nearestSupport =
    supportsBelow.length > 0 ? Math.max(...supportsBelow) : null;
  const nearestResistance =
    resistancesAbove.length > 0 ? Math.min(...resistancesAbove) : null;

  return {
    nearestSupport,
    nearestResistance,
    recentLow,
    recentHigh,
  };
}

export interface PrecomputedIndicators {
  ema20: number[];
  ema50: number[];
  ema200: number[];
  rsi14: number[];
  atr14: number[];
  adx14: number[];
  plusDI: number[];
  minusDI: number[];
  vwap: number[];
  rvol: number[];
}

export function precomputeIndicators(candles: Candle[]): PrecomputedIndicators {
  const closes = candles.map((c) => c.close);
  const ema20 = calcEMA(closes, 20);
  const ema50 = calcEMA(closes, 50);
  const ema200 = calcEMA(closes, 200);
  const rsi14 = calcRSI(closes, 14);
  const atr14 = calcATR(candles, 14);
  const { adx, plusDI, minusDI } = calcADX(candles, 14);
  const vwap = calcRollingVWAP(candles, 48);
  const rvol = calcRVOL(candles, 20);

  return {
    ema20,
    ema50,
    ema200,
    rsi14,
    atr14,
    adx14: adx,
    plusDI,
    minusDI,
    vwap,
    rvol,
  };
}
