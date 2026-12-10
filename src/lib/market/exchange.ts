import {
  Candle,
  ExchangeId,
  ExchangePreference,
  HtfTimeframe,
  PerpTicker,
  Timeframe,
} from "@/lib/types";

const EXCLUDED_BASE_ASSETS = new Set([
  // Stablecoins & fiat
  "USDT",
  "USDC",
  "FDUSD",
  "TUSD",
  "USDE",
  "DAI",
  "BUSD",
  "USDP",
  "PYUSD",
  "EUR",
  "EURC",
  "USD1",
  "RLUSD",
  "USTC",
  "USDD",
  "FRAX",
  "GUSD",
  // Tokenized TradFi stocks, ETFs & commodities (keep scanner focused on top crypto coins)
  "NVDA",
  "TSLA",
  "AAPL",
  "MSFT",
  "AMZN",
  "META",
  "GOOGL",
  "GOOG",
  "QQQ",
  "SPY",
  "SOXL",
  "SOXS",
  "MU",
  "COIN",
  "MSTR",
  "AMD",
  "PLTR",
  "NFLX",
  "INTC",
  "TSM",
  "HOOD",
  "CRCL",
  "BABA",
  "GME",
  "AMC",
  "SNDK",
  "SPCX",
  "SKHYNIX",
  "XAU",
  "XAG",
  "PAXG",
  "XAUT",
  "GOLD",
  "SILVER",
  "SPX",
  "NAS100",
  "US30",
]);

const EXCHANGE_FALLBACK_ORDER: ExchangeId[] = [
  "bybit",
  "okx",
  "hyperliquid",
  "binance",
];

const REQUEST_TIMEOUT_MS = 7000;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const memoryCache = new Map<string, CacheEntry<unknown>>();

function getCached<T>(key: string): T | null {
  const entry = memoryCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    memoryCache.delete(key);
    return null;
  }
  return entry.value as T;
}

function setCached<T>(key: string, value: T, ttlMs: number): void {
  memoryCache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

async function fetchJson<T>(
  url: string,
  init?: RequestInit,
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        "User-Agent": "PerpsSetupScanner/1.0",
        ...(init?.headers ?? {}),
      },
      cache: "no-store",
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from ${url}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

function normalizeBaseAsset(raw: string): string {
  return raw.replace(/^1000/, "").toUpperCase();
}

function isExcludedAsset(baseAsset: string): boolean {
  return EXCLUDED_BASE_ASSETS.has(baseAsset.toUpperCase()) ||
    EXCLUDED_BASE_ASSETS.has(normalizeBaseAsset(baseAsset));
}

// ============================================================================
// BYBIT V5 LINEAR PERPS
// ============================================================================

async function fetchBybitTickers(): Promise<PerpTicker[]> {
  interface BybitTickerItem {
    symbol: string;
    lastPrice: string;
    price24hPcnt: string;
    turnover24h: string;
    fundingRate: string;
    openInterestValue: string;
  }
  interface BybitTickerResp {
    retCode: number;
    result?: { list?: BybitTickerItem[] };
  }

  const data = await fetchJson<BybitTickerResp>(
    "https://api.bybit.com/v5/market/tickers?category=linear"
  );
  if (data.retCode !== 0 || !data.result?.list?.length) {
    throw new Error("Bybit tickers response invalid");
  }

  const tickers: PerpTicker[] = [];
  for (const item of data.result.list) {
    if (!item.symbol.endsWith("USDT")) continue;
    const baseAsset = item.symbol.slice(0, -4);
    if (!baseAsset || isExcludedAsset(baseAsset)) continue;

    const lastPrice = Number(item.lastPrice);
    const volume24hUsd = Number(item.turnover24h);
    if (!Number.isFinite(lastPrice) || lastPrice <= 0) continue;
    if (!Number.isFinite(volume24hUsd) || volume24hUsd <= 0) continue;

    const oiUsd = Number(item.openInterestValue);
    tickers.push({
      symbol: item.symbol,
      baseAsset,
      rawSymbol: item.symbol,
      exchange: "bybit",
      lastPrice,
      priceChange24hPct: Number(item.price24hPcnt || 0) * 100,
      volume24hUsd,
      fundingRate: Number(item.fundingRate || 0),
      openInterestUsd: Number.isFinite(oiUsd) && oiUsd > 0 ? oiUsd : null,
    });
  }
  return tickers;
}

async function fetchBybitCandles(
  rawSymbol: string,
  interval: Timeframe | HtfTimeframe,
  limit = 450
): Promise<Candle[]> {
  const intervalMap: Record<Timeframe | HtfTimeframe, string> = {
    "15m": "15",
    "1h": "60",
    "4h": "240",
    "1d": "D",
  };
  interface BybitKlineResp {
    retCode: number;
    result?: { list?: string[][] };
  }

  const url = `https://api.bybit.com/v5/market/kline?category=linear&symbol=${encodeURIComponent(
    rawSymbol
  )}&interval=${intervalMap[interval]}&limit=${Math.min(limit, 1000)}`;
  const data = await fetchJson<BybitKlineResp>(url);
  if (data.retCode !== 0 || !data.result?.list?.length) {
    throw new Error(`Bybit kline failed for ${rawSymbol}`);
  }

  // Bybit returns newest first -> reverse to ascending chronological order
  return data.result.list
    .slice()
    .reverse()
    .map((row) => ({
      time: Math.floor(Number(row[0]) / 1000),
      open: Number(row[1]),
      high: Number(row[2]),
      low: Number(row[3]),
      close: Number(row[4]),
      volume: Number(row[5]),
    }))
    .filter((c) => Number.isFinite(c.close) && c.close > 0);
}

// ============================================================================
// OKX V5 USDT-SWAP
// ============================================================================

async function fetchOkxTickers(): Promise<PerpTicker[]> {
  interface OkxTickerItem {
    instId: string;
    last: string;
    open24h: string;
    volCcy24h: string;
  }
  interface OkxTickerResp {
    code: string;
    data?: OkxTickerItem[];
  }
  interface OkxOiItem {
    instId: string;
    oiCcy: string;
  }
  interface OkxOiResp {
    code: string;
    data?: OkxOiItem[];
  }

  const [tickerResp, oiResp] = await Promise.all([
    fetchJson<OkxTickerResp>(
      "https://www.okx.com/api/v5/market/tickers?instType=SWAP"
    ),
    fetchJson<OkxOiResp>(
      "https://www.okx.com/api/v5/public/open-interest?instType=SWAP"
    ).catch(() => ({ code: "1", data: [] })),
  ]);

  if (tickerResp.code !== "0" || !tickerResp.data?.length) {
    throw new Error("OKX tickers response invalid");
  }

  const oiMap = new Map<string, number>();
  for (const oi of oiResp.data ?? []) {
    const val = Number(oi.oiCcy);
    if (Number.isFinite(val) && val > 0) {
      oiMap.set(oi.instId, val);
    }
  }

  const tickers: PerpTicker[] = [];
  for (const item of tickerResp.data) {
    if (!item.instId.endsWith("-USDT-SWAP")) continue;
    const baseAsset = item.instId.replace("-USDT-SWAP", "");
    if (!baseAsset || isExcludedAsset(baseAsset)) continue;

    const lastPrice = Number(item.last);
    const open24h = Number(item.open24h);
    const volBase = Number(item.volCcy24h);
    if (!Number.isFinite(lastPrice) || lastPrice <= 0) continue;

    const volume24hUsd = volBase * lastPrice;
    if (!Number.isFinite(volume24hUsd) || volume24hUsd <= 0) continue;

    const priceChange24hPct =
      open24h > 0 ? ((lastPrice - open24h) / open24h) * 100 : 0;
    const oiBase = oiMap.get(item.instId);

    tickers.push({
      symbol: `${baseAsset}USDT`,
      baseAsset,
      rawSymbol: item.instId,
      exchange: "okx",
      lastPrice,
      priceChange24hPct,
      volume24hUsd,
      fundingRate: 0,
      openInterestUsd: oiBase ? oiBase * lastPrice : null,
    });
  }

  // Enrich funding rate for top 25 by volume
  tickers.sort((a, b) => b.volume24hUsd - a.volume24hUsd);
  const topSlice = tickers.slice(0, 25);
  await Promise.all(
    topSlice.map(async (t) => {
      try {
        interface OkxFundingResp {
          code: string;
          data?: Array<{ fundingRate: string }>;
        }
        const f = await fetchJson<OkxFundingResp>(
          `https://www.okx.com/api/v5/public/funding-rate?instId=${encodeURIComponent(
            t.rawSymbol
          )}`,
          undefined,
          3500
        );
        const rate = Number(f.data?.[0]?.fundingRate);
        if (Number.isFinite(rate)) t.fundingRate = rate;
      } catch {
        // Non-critical
      }
    })
  );

  return tickers;
}

async function fetchOkxCandles(
  rawSymbol: string,
  interval: Timeframe | HtfTimeframe,
  limit = 450
): Promise<Candle[]> {
  const barMap: Record<Timeframe | HtfTimeframe, string> = {
    "15m": "15m",
    "1h": "1H",
    "4h": "4H",
    "1d": "1D",
  };
  interface OkxCandleResp {
    code: string;
    data?: string[][];
  }

  const firstBatchSize = Math.min(limit, 300);
  const url1 = `https://www.okx.com/api/v5/market/candles?instId=${encodeURIComponent(
    rawSymbol
  )}&bar=${barMap[interval]}&limit=${firstBatchSize}`;
  const resp1 = await fetchJson<OkxCandleResp>(url1);
  if (resp1.code !== "0" || !resp1.data?.length) {
    throw new Error(`OKX candles failed for ${rawSymbol}`);
  }

  let rows = resp1.data;

  // Fetch older history batch if > 300 requested
  if (limit > 300 && rows.length >= 250) {
    const oldestTs = rows[rows.length - 1][0];
    const remaining = Math.min(limit - rows.length, 200);
    try {
      const url2 = `https://www.okx.com/api/v5/market/history-candles?instId=${encodeURIComponent(
        rawSymbol
      )}&bar=${barMap[interval]}&after=${oldestTs}&limit=${remaining}`;
      const resp2 = await fetchJson<OkxCandleResp>(url2, undefined, 4500);
      if (resp2.code === "0" && resp2.data?.length) {
        rows = rows.concat(resp2.data);
      }
    } catch {
      // 300 candles is already sufficient
    }
  }

  const seen = new Set<number>();
  return rows
    .slice()
    .reverse()
    .map((row) => ({
      time: Math.floor(Number(row[0]) / 1000),
      open: Number(row[1]),
      high: Number(row[2]),
      low: Number(row[3]),
      close: Number(row[4]),
      volume: Number(row[5]),
    }))
    .filter((c) => {
      if (!Number.isFinite(c.close) || c.close <= 0 || seen.has(c.time)) {
        return false;
      }
      seen.add(c.time);
      return true;
    });
}

// ============================================================================
// BINANCE FUTURES (USDT-M)
// ============================================================================

async function fetchBinanceTickers(): Promise<PerpTicker[]> {
  interface Binance24h {
    symbol: string;
    lastPrice: string;
    priceChangePercent: string;
    quoteVolume: string;
  }
  interface BinancePremium {
    symbol: string;
    lastFundingRate: string;
  }

  const [tickers24h, premiums] = await Promise.all([
    fetchJson<Binance24h[]>("https://fapi.binance.com/fapi/v1/ticker/24hr"),
    fetchJson<BinancePremium[]>(
      "https://fapi.binance.com/fapi/v1/premiumIndex"
    ).catch(() => []),
  ]);

  if (!Array.isArray(tickers24h) || !tickers24h.length) {
    throw new Error("Binance tickers response invalid");
  }

  const fundingMap = new Map<string, number>();
  for (const p of premiums) {
    const rate = Number(p.lastFundingRate);
    if (Number.isFinite(rate)) fundingMap.set(p.symbol, rate);
  }

  const tickers: PerpTicker[] = [];
  for (const item of tickers24h) {
    if (!item.symbol.endsWith("USDT")) continue;
    const baseAsset = item.symbol.slice(0, -4);
    if (!baseAsset || isExcludedAsset(baseAsset)) continue;

    const lastPrice = Number(item.lastPrice);
    const volume24hUsd = Number(item.quoteVolume);
    if (!Number.isFinite(lastPrice) || lastPrice <= 0) continue;
    if (!Number.isFinite(volume24hUsd) || volume24hUsd <= 0) continue;

    tickers.push({
      symbol: item.symbol,
      baseAsset,
      rawSymbol: item.symbol,
      exchange: "binance",
      lastPrice,
      priceChange24hPct: Number(item.priceChangePercent || 0),
      volume24hUsd,
      fundingRate: fundingMap.get(item.symbol) ?? 0,
      openInterestUsd: null,
    });
  }
  return tickers;
}

async function fetchBinanceCandles(
  rawSymbol: string,
  interval: Timeframe | HtfTimeframe,
  limit = 450
): Promise<Candle[]> {
  const url = `https://fapi.binance.com/fapi/v1/klines?symbol=${encodeURIComponent(
    rawSymbol
  )}&interval=${interval}&limit=${Math.min(limit, 1000)}`;
  const rows = await fetchJson<Array<Array<string | number>>>(url);
  if (!Array.isArray(rows) || !rows.length) {
    throw new Error(`Binance klines failed for ${rawSymbol}`);
  }

  return rows
    .map((row) => ({
      time: Math.floor(Number(row[0]) / 1000),
      open: Number(row[1]),
      high: Number(row[2]),
      low: Number(row[3]),
      close: Number(row[4]),
      volume: Number(row[5]),
    }))
    .filter((c) => Number.isFinite(c.close) && c.close > 0);
}

// ============================================================================
// HYPERLIQUID PERPS
// ============================================================================

async function fetchHyperliquidTickers(): Promise<PerpTicker[]> {
  interface HlUniverseItem {
    name: string;
    isDelisted?: boolean;
  }
  interface HlAssetCtx {
    markPx: string;
    prevDayPx: string;
    dayNtlVlm: string;
    funding: string;
    openInterest: string;
  }

  const resp = await fetchJson<
    [{ universe: HlUniverseItem[] }, HlAssetCtx[]]
  >("https://api.hyperliquid.xyz/info", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "metaAndAssetCtxs" }),
  });

  const universe = resp?.[0]?.universe;
  const ctxs = resp?.[1];
  if (!Array.isArray(universe) || !Array.isArray(ctxs)) {
    throw new Error("Hyperliquid metaAndAssetCtxs invalid");
  }

  const tickers: PerpTicker[] = [];
  for (let i = 0; i < universe.length && i < ctxs.length; i++) {
    const meta = universe[i];
    const ctx = ctxs[i];
    if (meta.isDelisted) continue;
    const baseAsset = meta.name.toUpperCase();
    if (!baseAsset || isExcludedAsset(baseAsset)) continue;

    const lastPrice = Number(ctx.markPx);
    const prevDayPx = Number(ctx.prevDayPx);
    const volume24hUsd = Number(ctx.dayNtlVlm);
    const oiContracts = Number(ctx.openInterest);
    if (!Number.isFinite(lastPrice) || lastPrice <= 0) continue;
    if (!Number.isFinite(volume24hUsd) || volume24hUsd <= 0) continue;

    const priceChange24hPct =
      prevDayPx > 0 ? ((lastPrice - prevDayPx) / prevDayPx) * 100 : 0;

    // Hyperliquid funding is 1h rate -> multiply by 8 for 8h equivalent
    const funding8h = Number(ctx.funding || 0) * 8;
    const oiUsd =
      Number.isFinite(oiContracts) && oiContracts > 0
        ? oiContracts * lastPrice
        : null;

    tickers.push({
      symbol: `${baseAsset}USDT`,
      baseAsset,
      rawSymbol: meta.name,
      exchange: "hyperliquid",
      lastPrice,
      priceChange24hPct,
      volume24hUsd,
      fundingRate: funding8h,
      openInterestUsd: oiUsd,
    });
  }
  return tickers;
}

async function fetchHyperliquidCandles(
  rawSymbol: string,
  interval: Timeframe | HtfTimeframe,
  limit = 450
): Promise<Candle[]> {
  const intervalMsMap: Record<Timeframe | HtfTimeframe, number> = {
    "15m": 15 * 60 * 1000,
    "1h": 60 * 60 * 1000,
    "4h": 4 * 60 * 60 * 1000,
    "1d": 24 * 60 * 60 * 1000,
  };
  const endTime = Date.now();
  const startTime = endTime - intervalMsMap[interval] * (limit + 5);

  interface HlCandle {
    t: number;
    o: string;
    h: string;
    l: string;
    c: string;
    v: string;
  }

  const rows = await fetchJson<HlCandle[]>("https://api.hyperliquid.xyz/info", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      type: "candleSnapshot",
      req: {
        coin: rawSymbol,
        interval,
        startTime,
        endTime,
      },
    }),
  });

  if (!Array.isArray(rows) || !rows.length) {
    throw new Error(`Hyperliquid candles failed for ${rawSymbol}`);
  }

  return rows
    .map((r) => ({
      time: Math.floor(r.t / 1000),
      open: Number(r.o),
      high: Number(r.h),
      low: Number(r.l),
      close: Number(r.c),
      volume: Number(r.v),
    }))
    .filter((c) => Number.isFinite(c.close) && c.close > 0)
    .sort((a, b) => a.time - b.time);
}

// ============================================================================
// PUBLIC UNIFIED INTERFACE WITH AUTO-FALLBACK & CACHING
// ============================================================================

async function fetchTickersFromExchange(
  exchange: ExchangeId
): Promise<PerpTicker[]> {
  const cacheKey = `tickers:${exchange}`;
  const cached = getCached<PerpTicker[]>(cacheKey);
  if (cached) return cached;

  let result: PerpTicker[];
  switch (exchange) {
    case "bybit":
      result = await fetchBybitTickers();
      break;
    case "okx":
      result = await fetchOkxTickers();
      break;
    case "binance":
      result = await fetchBinanceTickers();
      break;
    case "hyperliquid":
      result = await fetchHyperliquidTickers();
      break;
  }

  result.sort((a, b) => b.volume24hUsd - a.volume24hUsd);
  setCached(cacheKey, result, 30_000);
  return result;
}

export async function getTopVolumePerps(
  preference: ExchangePreference = "auto",
  limit = 18,
  minVolumeUsd = 30_000_000
): Promise<{
  exchange: ExchangeId;
  tickers: PerpTicker[];
  fallbackUsed: boolean;
}> {
  const order: ExchangeId[] =
    preference === "auto"
      ? EXCHANGE_FALLBACK_ORDER
      : [preference, ...EXCHANGE_FALLBACK_ORDER.filter((e) => e !== preference)];

  const errors: string[] = [];

  for (let i = 0; i < order.length; i++) {
    const exchange = order[i];
    try {
      const all = await fetchTickersFromExchange(exchange);
      // Filter healthy volume first; if exchange has fewer pairs above threshold, gracefully relax
      const liquid = all.filter((t) => t.volume24hUsd >= minVolumeUsd);
      const selected = (liquid.length >= 8 ? liquid : all).slice(0, limit);
      if (selected.length > 0) {
        return {
          exchange,
          tickers: selected,
          fallbackUsed: preference !== "auto" ? i > 0 : i > 0,
        };
      }
    } catch (err) {
      errors.push(
        `${exchange}: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  throw new Error(
    `Gagal mengambil data pasar dari semua exchange (${errors.join(" | ")})`
  );
}

export async function getCandles(
  exchange: ExchangeId,
  rawSymbol: string,
  interval: Timeframe | HtfTimeframe,
  limit = 450
): Promise<Candle[]> {
  const cacheKey = `candles:${exchange}:${rawSymbol}:${interval}:${limit}`;
  const cached = getCached<Candle[]>(cacheKey);
  if (cached) return cached;

  let candles: Candle[];
  switch (exchange) {
    case "bybit":
      candles = await fetchBybitCandles(rawSymbol, interval, limit);
      break;
    case "okx":
      candles = await fetchOkxCandles(rawSymbol, interval, limit);
      break;
    case "binance":
      candles = await fetchBinanceCandles(rawSymbol, interval, limit);
      break;
    case "hyperliquid":
      candles = await fetchHyperliquidCandles(rawSymbol, interval, limit);
      break;
  }

  setCached(cacheKey, candles, 30_000);
  return candles;
}

export async function findTickerBySymbol(
  symbol: string,
  preference: ExchangePreference = "auto"
): Promise<{ exchange: ExchangeId; ticker: PerpTicker }> {
  const normalized = symbol.toUpperCase().endsWith("USDT")
    ? symbol.toUpperCase()
    : `${symbol.toUpperCase()}USDT`;

  const order: ExchangeId[] =
    preference === "auto"
      ? EXCHANGE_FALLBACK_ORDER
      : [preference, ...EXCHANGE_FALLBACK_ORDER.filter((e) => e !== preference)];

  const errors: string[] = [];
  for (const exchange of order) {
    try {
      const all = await fetchTickersFromExchange(exchange);
      const found = all.find(
        (t) =>
          t.symbol === normalized ||
          t.baseAsset === symbol.toUpperCase() ||
          t.rawSymbol.toUpperCase() === symbol.toUpperCase()
      );
      if (found) {
        return { exchange, ticker: found };
      }
    } catch (err) {
      errors.push(
        `${exchange}: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  throw new Error(
    `Pair ${normalized} tidak ditemukan (${errors.join(" | ") || "not listed"})`
  );
}
