import { NextRequest, NextResponse } from "next/server";
import {
  ChartOverlayPoint,
  ExchangePreference,
  SetupDetailResponse,
  Timeframe,
  getHtfForTimeframe,
} from "@/lib/types";
import { findTickerBySymbol, getCandles } from "@/lib/market/exchange";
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

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ symbol: string }> }
) {
  try {
    const { symbol } = await context.params;
    const { searchParams } = new URL(request.url);
    const tfParam = (searchParams.get("timeframe") ?? "1h") as Timeframe;
    const exParam = (searchParams.get("exchange") ?? "auto") as ExchangePreference;

    const timeframe: Timeframe = VALID_TIMEFRAMES.has(tfParam) ? tfParam : "1h";
    const exchangePref: ExchangePreference = VALID_EXCHANGES.has(exParam)
      ? exParam
      : "auto";
    const htfTimeframe = getHtfForTimeframe(timeframe);

    const { exchange, ticker } = await findTickerBySymbol(symbol, exchangePref);
    const [candles, htfCandles] = await Promise.all([
      getCandles(exchange, ticker.rawSymbol, timeframe, 380),
      getCandles(exchange, ticker.rawSymbol, htfTimeframe, 220),
    ]);

    if (candles.length < 60) {
      return NextResponse.json(
        { error: `Data candle untuk ${ticker.symbol} belum mencukupi.` },
        { status: 422 }
      );
    }

    const { setup, indicators } = analyzePerpSetup(
      ticker,
      candles,
      htfCandles,
      timeframe
    );

    // Send latest 160 candles for crisp chart rendering
    const chartSliceStart = Math.max(0, candles.length - 160);
    const chartCandles = candles.slice(chartSliceStart);

    const ema20Series: ChartOverlayPoint[] = [];
    const ema50Series: ChartOverlayPoint[] = [];

    for (let i = chartSliceStart; i < candles.length; i++) {
      const t = candles[i].time;
      if (Number.isFinite(indicators.ema20[i])) {
        ema20Series.push({ time: t, value: indicators.ema20[i] });
      }
      if (Number.isFinite(indicators.ema50[i])) {
        ema50Series.push({ time: t, value: indicators.ema50[i] });
      }
    }

    const payload: SetupDetailResponse = {
      setup,
      candles: chartCandles,
      ema20Series,
      ema50Series,
    };

    return NextResponse.json(payload, {
      headers: {
        "Cache-Control": "public, s-maxage=25, stale-while-revalidate=60",
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal memuat detail setup.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
