export type ExchangeId = "bybit" | "okx" | "binance" | "hyperliquid";
export type ExchangePreference = "auto" | ExchangeId;

export type Timeframe = "15m" | "1h" | "4h";
export type HtfTimeframe = "1h" | "4h" | "1d";

export type TradeDirection = "LONG" | "SHORT" | "WAIT";
export type MarketRegime = "UPTREND" | "DOWNTREND" | "RANGING" | "CHOPPY";
export type SetupStrategy = "TREND_PULLBACK" | "BREAKOUT_CONTINUATION" | "RANGE_REVERSION" | "NONE";
export type ConfidenceLevel = "HIGH" | "MEDIUM" | "LOW";

export interface Candle {
  /** Unix timestamp in seconds */
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface PerpTicker {
  /** Normalized symbol e.g. BTCUSDT */
  symbol: string;
  /** Base asset e.g. BTC */
  baseAsset: string;
  /** Exchange-specific symbol e.g. BTC-USDT-SWAP or BTC */
  rawSymbol: string;
  exchange: ExchangeId;
  lastPrice: number;
  priceChange24hPct: number;
  volume24hUsd: number;
  /** 8-hour equivalent funding rate as decimal (e.g. 0.0001 = 0.01%) */
  fundingRate: number;
  openInterestUsd: number | null;
}

export interface TargetLevel {
  price: number;
  pct: number;
  rr: number;
}

export interface ProbabilityMetrics {
  /** Calibrated probability of hitting TP1 before SL (0-100) */
  tp1Prob: number;
  /** Calibrated probability of hitting TP2 before SL (0-100) */
  tp2Prob: number;
  confidence: ConfidenceLevel;
  /** Expected value in R-multiples assuming 50% exit at TP1 + 50% exit at TP2 */
  expectedValueR: number;
  /** Number of historical walk-forward setups evaluated */
  sampleSize: number;
  /** Raw historical win rate for TP1 (0-100) */
  historicalWinRateTp1: number;
  /** Raw historical win rate for TP2 (0-100) */
  historicalWinRateTp2: number;
  /** Historical profit factor from walk-forward backtest */
  profitFactor: number;
}

export interface DerivativesContext {
  /** Funding rate in percent per 8h, e.g. 0.01 = +0.01% */
  fundingRatePct: number;
  fundingBias: "CROWDED_LONG" | "CROWDED_SHORT" | "NEUTRAL";
  openInterestUsd: number | null;
  /** Current candle volume / 20-bar average volume */
  rvol: number;
}

export interface IndicatorSnapshot {
  ema20: number;
  ema50: number;
  ema200: number;
  rsi14: number;
  adx14: number;
  atr14: number;
  atrPct: number;
  vwap: number;
  htfTrend: "BULLISH" | "BEARISH" | "NEUTRAL";
}

export interface TradeSetup {
  symbol: string;
  baseAsset: string;
  exchange: ExchangeId;
  timeframe: Timeframe;
  htfTimeframe: HtfTimeframe;
  currentPrice: number;
  volume24hUsd: number;
  priceChange24hPct: number;
  direction: TradeDirection;
  strategy: SetupStrategy;
  marketRegime: MarketRegime;
  entry: {
    ideal: number;
    zoneLow: number;
    zoneHigh: number;
    type: "LIMIT_PULLBACK" | "MARKET_BREAKOUT" | "NONE";
    distanceFromCurrentPct: number;
  };
  stopLoss: {
    price: number;
    distancePct: number;
  };
  takeProfits: {
    tp1: TargetLevel;
    tp2: TargetLevel;
    tp3: TargetLevel;
  };
  invalidation: {
    price: number;
    rule: string;
  };
  probability: ProbabilityMetrics;
  derivatives: DerivativesContext;
  indicators: IndicatorSnapshot;
  reasons: string[];
  warnings: string[];
  /** Composite ranking score for sorting top setups */
  setupScore: number;
  updatedAt: number;
}

export interface ChartOverlayPoint {
  time: number;
  value: number;
}

export interface ScanResponse {
  exchange: ExchangeId;
  timeframe: Timeframe;
  htfTimeframe: HtfTimeframe;
  scannedCount: number;
  actionableCount: number;
  setups: TradeSetup[];
  updatedAt: number;
  fallbackUsed: boolean;
}

export interface SetupDetailResponse {
  setup: TradeSetup;
  candles: Candle[];
  ema20Series: ChartOverlayPoint[];
  ema50Series: ChartOverlayPoint[];
}

export function getHtfForTimeframe(tf: Timeframe): HtfTimeframe {
  switch (tf) {
    case "15m":
      return "1h";
    case "1h":
      return "4h";
    case "4h":
      return "1d";
  }
}

export function getTimeframeMs(tf: Timeframe | HtfTimeframe): number {
  switch (tf) {
    case "15m":
      return 15 * 60 * 1000;
    case "1h":
      return 60 * 60 * 1000;
    case "4h":
      return 4 * 60 * 60 * 1000;
    case "1d":
      return 24 * 60 * 60 * 1000;
  }
}
