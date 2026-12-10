import { NextRequest, NextResponse } from "next/server";
import {
  ExchangePreference,
  ScanResponse,
  Timeframe,
  TradeSetup,
  getHtfForTimeframe,
} from "@/lib/types";
import { getCandles, getTopVolumePerps } from "@/lib/market/exchange";
import { analyzePerpSetup } from "@/lib/engine/probability";

export const dynamic = "force-dynamic";
export const preferredRegion = "sin1";
export const maxDuration = 60;

const VALID_TIMEFRAMES = new Set<Timeframe>(["15m", "1h", "4h"]);
const VALID_EXCHANGES = new Set<ExchangePreference>([
  "auto",
  "bybit",
  "okx",
  "binance",
  "hyperliquid",
]);

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T) => Promise<R | null>
): Promise<R[]> {
  const results: R[] = [];
  let cursor = 0;

  async function worker() {
    while (cursor < items.length) {
      const idx = cursor++;
      try {
        const res = await fn(items[idx]);
        if (res !== null) results.push(res);
      } catch {
        // Skip single failing coin without breaking full scan
      }
    }
  }

  const workers = Array.from(
    { length: Math.min(concurrency, items.length) },
    () => worker()
  );
  await Promise.all(workers);
  return results;
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const tfParam = (searchParams.get("timeframe") ?? "1h") as Timeframe;
    const exParam = (searchParams.get("exchange") ?? "auto") as ExchangePreference;
    const limitParam = Number(searchParams.get("limit") ?? 16);

    const timeframe: Timeframe = VALID_TIMEFRAMES.has(tfParam) ? tfParam : "1h";
    const exchangePref: ExchangePreference = VALID_EXCHANGES.has(exParam)
      ? exParam
      : "auto";
    const limit = Number.isFinite(limitParam)
      ? Math.max(5, Math.min(25, Math.floor(limitParam)))
      : 16;

    const htfTimeframe = getHtfForTimeframe(timeframe);
    const { exchange, tickers, fallbackUsed } = await getTopVolumePerps(
      exchangePref,
      limit
    );

    const setups = await mapWithConcurrency<typeof tickers[number], TradeSetup>(
      tickers,
      4,
      async (ticker) => {
        const [candles, htfCandles] = await Promise.all([
          getCandles(exchange, ticker.rawSymbol, timeframe, 360),
          getCandles(exchange, ticker.rawSymbol, htfTimeframe, 220),
        ]);
        if (candles.length < 80 || htfCandles.length < 40) return null;
        const { setup } = analyzePerpSetup(ticker, candles, htfCandles, timeframe);
        return setup;
      }
    );

    // Sort: actionable setups first (highest score), then WAIT sorted by 24h volume
    setups.sort((a, b) => {
      const aAct = a.direction !== "WAIT" ? 1 : 0;
      const bAct = b.direction !== "WAIT" ? 1 : 0;
      if (aAct !== bAct) return bAct - aAct;
      if (aAct === 1) return b.setupScore - a.setupScore;
      return b.volume24hUsd - a.volume24hUsd;
    });

    const actionableCount = setups.filter((s) => s.direction !== "WAIT").length;

    const payload: ScanResponse = {
      exchange,
      timeframe,
      htfTimeframe,
      scannedCount: setups.length,
      actionableCount,
      setups,
      updatedAt: Date.now(),
      fallbackUsed,
    };

    return NextResponse.json(payload, {
      headers: {
        "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60",
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Terjadi kesalahan saat memindai pasar.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
