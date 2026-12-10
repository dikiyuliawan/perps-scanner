# Perps Setup Scanner

A Next.js web application for scanning top-volume crypto perpetual futures pairs and generating structured trading setups complete with **Entry zones**, **Take Profit targets (TP1/TP2/TP3)**, **Stop Loss**, **Invalidation rules**, and **walk-forward calibrated probabilities**.

## Features

- **Multi-Exchange Market Feed with Auto-Fallback**  
  Fetches live perpetual futures tickers, funding rates, open interest, and OHLCV candles from **Bybit**, **OKX**, **Hyperliquid**, and **Binance** (USDT-M) with automatic fallback and in-memory + HTTP edge caching. Automatically filters out stablecoins and tokenized TradFi assets to keep the scanner focused on liquid crypto pairs.
- **Multi-Timeframe Setup Engine**  
  Supports `15m` (Scalp, `1h` HTF), `1h` (Intraday, `4h` HTF), and `4h` (Swing, `1d` HTF). Evaluates market regimes (`UPTREND`, `DOWNTREND`, `RANGING`, `CHOPPY`), EMA 20/50/200 alignment, RSI (14), ADX (14), ATR (14), VWAP, relative volume (RVOL), and funding bias across strategies (`TREND_PULLBACK`, `BREAKOUT_CONTINUATION`, `RANGE_REVERSION`).
- **Walk-Forward Calibrated Probabilities**  
  Runs a strictly causal bar-by-bar historical walk-forward backtest (with limit-fill simulation and conservative SL-first tie-breaking) to estimate TP1/TP2 probabilities, expected value (EV in R-multiples), profit factor, and confidence rating (`HIGH`, `MEDIUM`, `LOW`).
- **Interactive Candlestick Charts**  
  Powered by TradingView's `lightweight-charts` with EMA 20 / EMA 50 overlays and horizontal levels for Entry, TP1, TP2, Stop Loss, and Invalidation. Configured for smooth vertical scrolling and pinch-zoom on mobile devices.
- **Risk & Position Size Calculator**  
  Calculates max risk per trade, notional position size, asset quantity, safe max leverage (preserving a `>= 2.2x` SL liquidation buffer), margin requirement, and estimated TP1/TP2 profit. Includes one-click **Copy Setup** for trade journaling.
- **Responsive Desktop & Mobile Layout**  
  Uses a two-column sticky master-detail layout on desktop (`>= 1024px`) and an inline expandable accordion per coin row with compact charts and smooth auto-scrolling on mobile viewports.

## Tech Stack

- **Framework:** Next.js 15 (App Router), React 19, TypeScript 5
- **Styling:** Tailwind CSS v4, Lucide React icons
- **Charting:** `lightweight-charts`
- **Testing:** Vitest

## Getting Started

### Prerequisites

- Node.js 20+
- npm

### Installation & Development

```bash
# Install dependencies
npm install

# Start the development server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

### Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start Next.js development server |
| `npm run build` | Build the production bundle |
| `npm start` | Start the production server |
| `npm test` | Run unit tests once with Vitest |
| `npm run test:watch` | Run Vitest in watch mode |

## API Endpoints

### `GET /api/scan`

Scans top-volume perpetual pairs and returns ranked setups (actionable setups sorted by composite score, followed by `WAIT` pairs sorted by 24h volume).

**Query parameters:**
- `timeframe`: `15m` | `1h` | `4h` (default: `1h`)
- `exchange`: `auto` | `bybit` | `okx` | `hyperliquid` | `binance` (default: `auto`)
- `limit`: `5`–`25` (default: `16`)

### `GET /api/setup/:symbol`

Returns full setup details along with the latest 160 candles and EMA 20/50 overlay series for charting.

**Query parameters:**
- `timeframe`: `15m` | `1h` | `4h` (default: `1h`)
- `exchange`: `auto` | `bybit` | `okx` | `hyperliquid` | `binance` (default: `auto`)

## Project Structure

```text
src/
├── app/
│   ├── api/
│   │   ├── scan/route.ts              # Multi-coin scanner endpoint
│   │   └── setup/[symbol]/route.ts    # Single-pair setup & chart data endpoint
│   ├── globals.css
│   ├── layout.tsx
│   └── page.tsx
├── components/
│   ├── RiskCalculator.tsx             # Position sizing & safe leverage calculator
│   ├── SetupChart.tsx                 # Interactive lightweight-charts component
│   ├── SetupDetailPanel.tsx           # Reusable desktop & compact mobile setup panel
│   └── TradingDesk.tsx                # Main responsive trading desk & mobile accordion
└── lib/
    ├── engine/
    │   ├── __tests__/engine.test.ts   # Unit tests for indicators & setup engine
    │   ├── indicators.ts              # EMA, RSI, ADX, ATR, VWAP, swing structure
    │   ├── probability.ts             # Walk-forward backtest & Bayesian calibration
    │   └── setupGenerator.ts          # Regime detection & entry/TP/SL generation
    ├── market/
    │   └── exchange.ts                # Bybit, OKX, Hyperliquid & Binance adapters
    ├── format.ts                      # Price, percentage, and trade-plan formatters
    └── types.ts                       # Shared TypeScript interfaces
```

## Disclaimer

All probabilities and metrics are computed empirically from historical walk-forward backtests and do not guarantee future performance. This tool is provided for informational and analytical purposes only and is not financial advice. Always use a Stop Loss and disciplined risk management.
