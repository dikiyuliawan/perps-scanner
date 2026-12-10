"use client";

import { useState } from "react";
import { Calculator } from "lucide-react";
import { TradeSetup } from "@/lib/types";

interface RiskCalculatorProps {
  setup: TradeSetup;
}

export function RiskCalculator({ setup }: RiskCalculatorProps) {
  const [equity, setEquity] = useState<string>("1000");
  const [riskPct, setRiskPct] = useState<string>("1");

  const equityNum = Math.max(0, Number(equity) || 0);
  const riskPctNum = Math.max(0.1, Math.min(20, Number(riskPct) || 0));
  const riskUsd = equityNum * (riskPctNum / 100);

  const slDistPct = Math.max(setup.stopLoss.distancePct, 0.1);
  const positionSizeUsd = riskUsd / (slDistPct / 100);
  const qty = setup.entry.ideal > 0 ? positionSizeUsd / setup.entry.ideal : 0;

  // Safe max leverage keeps liquidation buffer >= 2.2x SL distance
  const safeMaxLeverage = Math.max(
    1,
    Math.min(20, Math.floor(100 / (slDistPct * 2.2)))
  );
  const marginNeeded = positionSizeUsd / Math.max(1, safeMaxLeverage);

  const estProfitTp1 = riskUsd * setup.takeProfits.tp1.rr;
  const estProfitTp2 = riskUsd * setup.takeProfits.tp2.rr;

  return (
    <div className="rounded-xl border border-slate-800/80 bg-[#0e1118] p-4">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
          <Calculator className="w-4 h-4 text-sky-400" />
          <span>Kalkulator Risiko & Leverage</span>
        </div>
        <span className="text-[11px] text-slate-500">
          SL {setup.stopLoss.distancePct}%
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3 mb-3.5">
        <label className="block">
          <span className="text-[11px] text-slate-400 block mb-1">
            Modal (USDT)
          </span>
          <input
            type="number"
            min="10"
            step="100"
            value={equity}
            onChange={(e) => setEquity(e.target.value)}
            className="w-full rounded-lg bg-[#141923] border border-slate-700/80 px-2.5 py-1.5 text-sm font-mono-num text-slate-100 focus:outline-none focus:border-sky-500"
          />
        </label>
        <label className="block">
          <span className="text-[11px] text-slate-400 block mb-1">
            Risiko / Trade (%)
          </span>
          <input
            type="number"
            min="0.25"
            max="10"
            step="0.25"
            value={riskPct}
            onChange={(e) => setRiskPct(e.target.value)}
            className="w-full rounded-lg bg-[#141923] border border-slate-700/80 px-2.5 py-1.5 text-sm font-mono-num text-slate-100 focus:outline-none focus:border-sky-500"
          />
        </label>
      </div>

      <div className="grid grid-cols-2 gap-2.5 text-xs">
        <div className="rounded-lg bg-[#141923] p-2.5 border border-slate-800/70">
          <div className="text-slate-400 text-[11px]">Max Risiko (SL)</div>
          <div className="font-mono-num font-semibold text-rose-400 text-sm mt-0.5">
            -${riskUsd.toFixed(2)}
          </div>
        </div>
        <div className="rounded-lg bg-[#141923] p-2.5 border border-slate-800/70">
          <div className="text-slate-400 text-[11px]">Max Leverage Aman</div>
          <div className="font-mono-num font-semibold text-sky-400 text-sm mt-0.5">
            ≤ {safeMaxLeverage}x
          </div>
        </div>
        <div className="rounded-lg bg-[#141923] p-2.5 border border-slate-800/70">
          <div className="text-slate-400 text-[11px]">Position Size</div>
          <div className="font-mono-num font-semibold text-slate-100 text-sm mt-0.5">
            ${positionSizeUsd.toFixed(0)}
          </div>
          <div className="text-[10px] text-slate-500 font-mono-num">
            ≈ {qty < 1 ? qty.toFixed(4) : qty.toFixed(2)} {setup.baseAsset}
          </div>
        </div>
        <div className="rounded-lg bg-[#141923] p-2.5 border border-slate-800/70">
          <div className="text-slate-400 text-[11px]">Est. Profit TP1 / TP2</div>
          <div className="font-mono-num font-semibold text-emerald-400 text-sm mt-0.5">
            +${estProfitTp1.toFixed(1)} / +${estProfitTp2.toFixed(1)}
          </div>
          <div className="text-[10px] text-slate-500 font-mono-num">
            Margin @ {safeMaxLeverage}x: ${marginNeeded.toFixed(0)}
          </div>
        </div>
      </div>
    </div>
  );
}
