"use client";

import { useEffect, useRef } from "react";
import {
  ColorType,
  CrosshairMode,
  LineStyle,
  UTCTimestamp,
  createChart,
} from "lightweight-charts";
import { Candle, ChartOverlayPoint, TradeSetup } from "@/lib/types";

interface SetupChartProps {
  candles: Candle[];
  ema20: ChartOverlayPoint[];
  ema50: ChartOverlayPoint[];
  setup: TradeSetup;
  height?: number;
}

function getPriceFormat(price: number): {
  type: "price";
  precision: number;
  minMove: number;
} {
  const abs = Math.abs(price);
  let precision = 2;
  if (abs >= 10000) precision = 1;
  else if (abs >= 100) precision = 2;
  else if (abs >= 10) precision = 3;
  else if (abs >= 1) precision = 4;
  else if (abs >= 0.1) precision = 5;
  else if (abs >= 0.01) precision = 6;
  else if (abs >= 0.001) precision = 7;
  else precision = 8;

  return {
    type: "price",
    precision,
    minMove: Number(Math.pow(10, -precision).toFixed(precision)),
  };
}

export function SetupChart({
  candles,
  ema20,
  ema50,
  setup,
  height = 360,
}: SetupChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || candles.length === 0) return;

    const chart = createChart(el, {
      width: Math.max(el.clientWidth, 280),
      height,
      layout: {
        background: { type: ColorType.Solid, color: "#0e1118" },
        textColor: "#94a3b8",
        fontFamily: "var(--font-mono), monospace",
        fontSize: 11,
      },
      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: false,
      },
      handleScale: {
        axisPressedMouseMove: true,
        mouseWheel: true,
        pinch: true,
      },
      grid: {
        vertLines: { color: "rgba(30, 41, 59, 0.45)" },
        horzLines: { color: "rgba(30, 41, 59, 0.45)" },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: "rgba(148, 163, 184, 0.4)",
          style: LineStyle.Dashed,
        },
        horzLine: {
          color: "rgba(148, 163, 184, 0.4)",
          style: LineStyle.Dashed,
        },
      },
      rightPriceScale: {
        borderColor: "#1e293b",
        scaleMargins: { top: 0.12, bottom: 0.12 },
      },
      timeScale: {
        borderColor: "#1e293b",
        timeVisible: true,
        secondsVisible: false,
      },
    });

    const priceFormat = getPriceFormat(setup.currentPrice);

    const candleSeries = chart.addCandlestickSeries({
      upColor: "#10b981",
      downColor: "#f43f5e",
      borderUpColor: "#10b981",
      borderDownColor: "#f43f5e",
      wickUpColor: "#10b981",
      wickDownColor: "#f43f5e",
      priceFormat,
    });

    candleSeries.setData(
      candles.map((c) => ({
        time: c.time as UTCTimestamp,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      }))
    );

    if (ema20.length > 0) {
      const ema20Series = chart.addLineSeries({
        color: "rgba(56, 189, 248, 0.75)",
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      });
      ema20Series.setData(
        ema20.map((p) => ({ time: p.time as UTCTimestamp, value: p.value }))
      );
    }

    if (ema50.length > 0) {
      const ema50Series = chart.addLineSeries({
        color: "rgba(167, 139, 250, 0.7)",
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      });
      ema50Series.setData(
        ema50.map((p) => ({ time: p.time as UTCTimestamp, value: p.value }))
      );
    }

    // Plot clear Trade Setup Price Lines
    if (setup.direction !== "WAIT") {
      candleSeries.createPriceLine({
        price: setup.takeProfits.tp2.price,
        color: "#10b981",
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: `TP2 (${setup.takeProfits.tp2.rr}R)`,
      });

      candleSeries.createPriceLine({
        price: setup.takeProfits.tp1.price,
        color: "#34d399",
        lineWidth: 1,
        lineStyle: LineStyle.Dotted,
        axisLabelVisible: true,
        title: `TP1 (${setup.takeProfits.tp1.rr}R)`,
      });

      candleSeries.createPriceLine({
        price: setup.entry.ideal,
        color: "#38bdf8",
        lineWidth: 2,
        lineStyle: LineStyle.Solid,
        axisLabelVisible: true,
        title: "ENTRY",
      });

      candleSeries.createPriceLine({
        price: setup.stopLoss.price,
        color: "#f43f5e",
        lineWidth: 2,
        lineStyle: LineStyle.Solid,
        axisLabelVisible: true,
        title: "SL",
      });

      candleSeries.createPriceLine({
        price: setup.invalidation.price,
        color: "#f59e0b",
        lineWidth: 1,
        lineStyle: LineStyle.Dotted,
        axisLabelVisible: true,
        title: "INVALIDATE",
      });
    } else {
      candleSeries.createPriceLine({
        price: setup.takeProfits.tp1.price,
        color: "rgba(148, 163, 184, 0.55)",
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: "RES",
      });
      candleSeries.createPriceLine({
        price: setup.stopLoss.price,
        color: "rgba(148, 163, 184, 0.55)",
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: "SUP",
      });
    }

    if (candles.length > 72) {
      chart.timeScale().setVisibleLogicalRange({
        from: candles.length - 72,
        to: candles.length + 5,
      });
    } else {
      chart.timeScale().fitContent();
    }

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width } = entry.contentRect;
        if (width > 0) {
          chart.applyOptions({ width });
        }
      }
    });
    resizeObserver.observe(el);

    return () => {
      resizeObserver.disconnect();
      chart.remove();
    };
  }, [candles, ema20, ema50, setup, height]);

  return (
    <div className="rounded-xl border border-slate-800/80 bg-[#0e1118] overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 sm:px-4 py-2 border-b border-slate-800/70 text-xs">
        <div className="flex items-center gap-2.5 text-slate-400">
          <span className="font-medium text-slate-200">
            Chart {setup.symbol} ({setup.timeframe.toUpperCase()})
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-0.5 bg-sky-400 inline-block" /> EMA20
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-0.5 bg-violet-400 inline-block" /> EMA50
          </span>
        </div>
        {setup.direction !== "WAIT" && (
          <div className="flex flex-wrap items-center gap-2.5 text-[11px] text-slate-400">
            <span className="text-sky-400">― Entry</span>
            <span className="text-emerald-400">┄ TP1 / TP2</span>
            <span className="text-rose-400">― SL</span>
            <span className="text-amber-400">┈ Invalidate</span>
          </div>
        )}
      </div>
      <div ref={containerRef} className="w-full" style={{ height }} />
    </div>
  );
}
