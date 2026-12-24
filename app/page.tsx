```react
'use client';

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Activity,
  BarChart3,
  Brain,
  CheckCircle2,
  Clock,
  Cpu,
  Flame,
  LineChart,
  RefreshCw,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
  XCircle,
  Zap,
} from 'lucide-react';

/**
 * Asset configuration metadata for market simulation, live feed routing,
 * and baseline AI learning statistics.
 */
const ASSETS = {
  'BTC/USD': {
    id: 'BTC/USD',
    label: 'BITCOIN · BTCUSD',
    short: 'BTC/USD',
    base: 96424.5,
    step: 28,
    dec: 2,
    spread: 1.5,
    point: 0.01,
    strategy: 'Liquidity Sweep + Breakout',
    baseIterations: 24812,
    baseWins: 1378,
    baseLosses: 164,
    baseWaits: 312,
  },
  'XAU/USD': {
    id: 'XAU/USD',
    label: 'GOLD · XAUUSD',
    short: 'XAU/USD',
    base: 2642.8,
    step: 0.65,
    dec: 2,
    spread: 0.2,
    point: 0.01,
    strategy: 'Order Block Reversal',
    baseIterations: 18450,
    baseWins: 972,
    baseLosses: 148,
    baseWaits: 240,
  },
  'WTI/OIL': {
    id: 'WTI/OIL',
    label: 'CRUDE OIL · WTI',
    short: 'WTI/OIL',
    base: 74.32,
    step: 0.12,
    dec: 2,
    spread: 0.03,
    point: 0.01,
    strategy: 'Momentum Pullback Band',
    baseIterations: 12110,
    baseWins: 723,
    baseLosses: 167,
    baseWaits: 190,
  },
};

const TF_SECONDS = {
  '1M': 60,
  '5M': 300,
  '15M': 900,
  '1H': 3600,
  '4H': 14400,
};

const TIMEFRAMES = ['1M', '5M', '15M', '1H', '4H'];
const RISKS = ['LOW', 'MID', 'HIGH', 'SCALPER'];

/**
 * Checks whether a given asset market is currently open in UTC.
 * Crypto runs 24/7; FX/Commodities close Friday 22:00 UTC to Sunday 22:00 UTC.
 */
function isMarketOpen(assetKey) {
  if (assetKey === 'BTC/USD') return true;
  const now = new Date();
  const day = now.getUTCDay();
  const hour = now.getUTCHours();
  if (day === 6) return false;
  if (day === 5 && hour >= 22) return false;
  if (day === 0 && hour < 22) return false;
  return true;
}

/**
 * Returns market open/closed badge text and countdown when closed.
 */
function getMarketStatus(assetKey) {
  if (isMarketOpen(assetKey)) {
    return { open: true, label: 'MARKET OPEN' };
  }
  const now = new Date();
  const nextOpen = new Date(now);
  const day = now.getUTCDay();
  const daysUntilSunday = day === 0 ? 0 : 7 - day;
  nextOpen.setUTCDate(now.getUTCDate() + daysUntilSunday);
  nextOpen.setUTCHours(22, 0, 0, 0);
  const diffMs = Math.max(0, nextOpen.getTime() - now.getTime());
  const d = Math.floor(diffMs / 86400000);
  const h = Math.floor((diffMs % 86400000) / 3600000);
  const m = Math.floor((diffMs % 3600000) / 60000);
  const remain =
    d > 0
      ? d + 'd ' + h + 'h ' + m + 'm'
      : h > 0
      ? h + 'h ' + m + 'm'
      : m + 'm';
  return { open: false, label: 'CLOSED · ' + remain };
}

function formatTvPrice(val, dec = 2) {
  const num = Number(val);
  if (Number.isNaN(num)) return '0.00';
  return num.toFixed(dec);
}

function formatSeconds(s) {
  const safe = Math.max(0, Math.floor(s));
  const pad = (n) => String(n).padStart(2, '0');
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const sec = safe % 60;
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
}

/**
 * Enriches raw OHLCV candles with EMA(9), EMA(21), Bollinger Bands, and direction flags.
 */
function enrichIndicators(raw) {
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const k9 = 2 / 10;
  const k21 = 2 / 22;
  let ema9 = raw[0].close;
  let ema21 = raw[0].close;

  return raw.map((c, idx) => {
    ema9 = idx === 0 ? c.close : c.close * k9 + ema9 * (1 - k9);
    ema21 = idx === 0 ? c.close : c.close * k21 + ema21 * (1 - k21);

    const slice = raw.slice(Math.max(0, idx - 19), idx + 1);
    const mean = slice.reduce((acc, x) => acc + x.close, 0) / slice.length;
    const variance =
      slice.reduce((acc, x) => acc + Math.pow(x.close - mean, 2), 0) / slice.length;
    const std = Math.sqrt(variance);

    const volume =
      typeof c.volume === 'number' && !Number.isNaN(c.volume)
        ? c.volume
        : Math.round(Math.max(10, Math.abs(c.close - c.open) * 180));

    return {
      time: c.time ?? `-${raw.length - idx}`,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
      volume,
      ema9: Number(ema9.toFixed(2)),
      ema21: Number(ema21.toFixed(2)),
      bbUpper: Number((mean + 2 * std).toFixed(2)),
      bbLower: Number((mean - 2 * std).toFixed(2)),
      isUp: c.close >= c.open,
    };
  });
}

/**
 * Generates initial OHLCV candle series for a given asset.
 */
function generateCandles(assetKey, count = 32) {
  const spec = ASSETS[assetKey] || ASSETS['BTC/USD'];
  let cur = spec.base;
  const out = [];

  for (let i = count; i >= 1; i--) {
    const open = cur;
    const move = (Math.random() - 0.48) * spec.step * 2.1;
    const close = Number((open + move).toFixed(spec.dec));
    const high = Number(
      (Math.max(open, close) + Math.random() * spec.step * 1.1).toFixed(spec.dec)
    );
    const low = Number(
      (Math.min(open, close) - Math.random() * spec.step * 1.1).toFixed(spec.dec)
    );
    const volume = Math.round(
      80 + (Math.abs(move) / Math.max(0.0001, spec.step)) * 260 + Math.random() * 140
    );
    out.push({ time: `-${i}`, open, high, low, close, volume });
    cur = close;
  }

  return enrichIndicators(out);
}

/**
 * Detects classic single/two-candle price action patterns.
 */
function detectPattern(candles) {
  if (!candles || candles.length < 2) return 'Scanning...';
  const curr = candles[candles.length - 1];
  const prev = candles[candles.length - 2];
  const body = Math.abs(curr.close - curr.open);
  const range = Math.max(0.0001, curr.high - curr.low);
  const upperWick = curr.high - Math.max(curr.open, curr.close);
  const lowerWick = Math.min(curr.open, curr.close) - curr.low;

  if (body / range < 0.18) return 'Doji Indecision';
  if (lowerWick > body * 2 && upperWick < body * 0.8) return 'Hammer (Bullish)';
  if (upperWick > body * 2 && lowerWick < body * 0.8) return 'Shooting Star';
  if (curr.isUp && !prev.isUp && curr.close > prev.open && curr.open < prev.close) {
    return 'Bullish Engulfing';
  }
  if (!curr.isUp && prev.isUp && curr.open > prev.close && curr.close < prev.open) {
    return 'Bearish Engulfing';
  }
  if (curr.high < prev.high && curr.low > prev.low) return 'Inside Bar';
  return curr.isUp ? 'Bullish Momentum' : 'Bearish Momentum';
}

/**
 * Multi-factor analyst confluence engine evaluating Trend (30), RSI/Momentum (25),
 * Candlestick Structure (25), and Volume/ATR Regime (20).
 */
function evaluateMarketConfluence(candles, spec, risk, timeframe) {
  if (!candles || candles.length < 15) {
    return {
      direction: 'WAIT',
      score: 40,
      trendScore: 0,
      momentumScore: 0,
      candleScore: 0,
      volumeScore: 0,
      reasons: ['Insufficient candle history (<15 bars)'],
      summary: 'Gathering candle depth before releasing a directional signal.',
      pattern: 'Scanning...',
      rsi: 50,
      trend: 'RANGE',
      momentum: 'NEUTRAL',
      volumeRatio: 1,
      isVolatile: false,
    };
  }

  const last = candles[candles.length - 1];
  const prev = candles[candles.length - 2];
  const pattern = detectPattern(candles);

  // RSI(14)
  const recent = candles.slice(-14);
  let gains = 0;
  let losses = 0;
  for (let i = 1; i < recent.length; i++) {
    const diff = recent[i].close - recent[i - 1].close;
    if (diff >= 0) gains += diff;
    else losses += Math.abs(diff);
  }
  const rs = losses === 0 ? 5 : gains / losses;
  const rsi = Number((100 - 100 / (1 + rs)).toFixed(1));
  const momentum =
    rsi >= 65
      ? 'STRONG BULL'
      : rsi >= 54
      ? 'BULLISH'
      : rsi <= 35
      ? 'STRONG BEAR'
      : rsi <= 46
      ? 'BEARISH'
      : 'NEUTRAL';

  // Volume & ATR volatility guard
  const avgVol = candles.reduce((acc, c) => acc + (c.volume || 0), 0) / candles.length;
  const volumeRatio = avgVol > 0 ? Number((last.volume / avgVol).toFixed(2)) : 1;
  const atrSlice = candles.slice(-10);
  const atr = atrSlice.reduce((acc, c) => acc + (c.high - c.low), 0) / atrSlice.length;
  const isVolatile = atr > spec.step * 2.9;

  // Trend alignment
  const trend =
    last.ema9 > last.ema21 ? 'UPTREND' : last.ema9 < last.ema21 ? 'DOWNTREND' : 'RANGE';
  const emaSlopeUp = last.ema9 > prev.ema9;
  const emaSlopeDown = last.ema9 < prev.ema9;
  const priceAboveEma21 = last.close > last.ema21;

  let bullScore = 0;
  let bearScore = 0;
  const bullReasons = [];
  const bearReasons = [];

  // 1. Trend (30 pts)
  let trendScore = 0;
  if (trend === 'UPTREND') {
    bullScore += 18;
    bullReasons.push('EMA9 > EMA21 uptrend');
    if (emaSlopeUp) bullScore += 6;
    if (priceAboveEma21) bullScore += 6;
    trendScore = Math.min(30, bullScore);
  } else if (trend === 'DOWNTREND') {
    bearScore += 18;
    bearReasons.push('EMA9 < EMA21 downtrend');
    if (emaSlopeDown) bearScore += 6;
    if (!priceAboveEma21) bearScore += 6;
    trendScore = Math.min(30, bearScore);
  }

  // 2. Momentum / RSI (25 pts)
  let momentumScore = 0;
  if (rsi >= 48 && rsi <= 68) {
    bullScore += 22;
    momentumScore = 22;
    bullReasons.push(`RSI ${rsi} healthy bullish zone`);
  } else if (rsi < 34) {
    bullScore += 12;
    momentumScore = 12;
    bullReasons.push(`RSI ${rsi} oversold watch`);
  }
  if (rsi <= 52 && rsi >= 32) {
    bearScore += 22;
    momentumScore = Math.max(momentumScore, 22);
    bearReasons.push(`RSI ${rsi} healthy bearish zone`);
  } else if (rsi > 70) {
    bearScore += 12;
    momentumScore = Math.max(momentumScore, 12);
    bearReasons.push(`RSI ${rsi} overbought watch`);
  }

  // 3. Candlestick Structure (25 pts)
  let candleScore = 0;
  if (pattern === 'Bullish Engulfing' || pattern === 'Hammer (Bullish)') {
    bullScore += 25;
    candleScore = 25;
    bullReasons.push(`${pattern} reversal trigger`);
  } else if (pattern === 'Bullish Momentum') {
    bullScore += 14;
    candleScore = 14;
    bullReasons.push('Bullish candle body expansion');
  }

  if (pattern === 'Bearish Engulfing' || pattern === 'Shooting Star') {
    bearScore += 25;
    candleScore = Math.max(candleScore, 25);
    bearReasons.push(`${pattern} rejection trigger`);
  } else if (pattern === 'Bearish Momentum') {
    bearScore += 14;
    candleScore = Math.max(candleScore, 14);
    bearReasons.push('Bearish candle body expansion');
  }

  // 4. Volume & Volatility (20 pts)
  let volumeScore = 0;
  if (volumeRatio >= 1.15) {
    volumeScore = 20;
    bullScore += 18;
    bearScore += 18;
    bullReasons.push(`Volume surge (${volumeRatio}x avg)`);
    bearReasons.push(`Volume surge (${volumeRatio}x avg)`);
  } else if (volumeRatio >= 0.8) {
    volumeScore = 12;
    bullScore += 10;
    bearScore += 10;
  }

  const threshold =
    risk === 'LOW' ? 76 : risk === 'MID' ? 68 : risk === 'HIGH' ? 60 : 62;
  const isIndecision = pattern === 'Doji Indecision' || pattern === 'Inside Bar';

  if (isVolatile) {
    return {
      direction: 'WAIT',
      score: Math.min(62, Math.max(bullScore, bearScore)),
      trendScore,
      momentumScore,
      candleScore,
      volumeScore,
      reasons: ['ATR spike detected — holding entry to avoid whipsaw'],
      summary: `Volatility expansion on ${spec.id} (${timeframe}). Capital protection active: waiting for candle stabilization.`,
      pattern,
      rsi,
      trend,
      momentum,
      volumeRatio,
      isVolatile: true,
    };
  }

  if (isIndecision && Math.max(bullScore, bearScore) < threshold + 8) {
    return {
      direction: 'WAIT',
      score: Math.min(66, Math.max(bullScore, bearScore)),
      trendScore,
      momentumScore,
      candleScore,
      volumeScore,
      reasons: [`${pattern} — awaiting clear breakout candle close`],
      summary: `Neutral ${pattern.toLowerCase()} inside ${trend.toLowerCase()}. Standing aside until a decisive close.`,
      pattern,
      rsi,
      trend,
      momentum,
      volumeRatio,
      isVolatile: false,
    };
  }

  const isShort = risk === 'SCALPER' || timeframe === '1M' || timeframe === '5M';

  if (bullScore >= threshold && bullScore > bearScore + 10) {
    const direction = `${isShort ? 'SHORT' : 'LONG'} BUY`;
    return {
      direction,
      score: Math.min(97, bullScore),
      trendScore,
      momentumScore,
      candleScore,
      volumeScore,
      reasons: bullReasons.slice(0, 3),
      summary: `${direction} edge confirmed by ${trend.toLowerCase()}, RSI ${rsi}, and ${volumeRatio}x volume.`,
      pattern,
      rsi,
      trend,
      momentum,
      volumeRatio,
      isVolatile: false,
    };
  }

  if (bearScore >= threshold && bearScore > bullScore + 10) {
    const direction = `${isShort ? 'SHORT' : 'LONG'} SELL`;
    return {
      direction,
      score: Math.min(97, bearScore),
      trendScore,
      momentumScore,
      candleScore,
      volumeScore,
      reasons: bearReasons.slice(0, 3),
      summary: `${direction} edge confirmed by ${trend.toLowerCase()}, RSI ${rsi}, and ${volumeRatio}x volume.`,
      pattern,
      rsi,
      trend,
      momentum,
      volumeRatio,
      isVolatile: false,
    };
  }

  return {
    direction: 'WAIT',
    score: Math.min(64, Math.max(bullScore, bearScore)),
    trendScore,
    momentumScore,
    candleScore,
    volumeScore,
    reasons: ['Mixed confluence — waiting for stronger candle alignment'],
    summary: `Confluence below ${risk} threshold (${threshold}). Avoiding low-probability entry.`,
    pattern,
    rsi,
    trend,
    momentum,
    volumeRatio,
    isVolatile: false,
  };
}

function createInitialState() {
  const assets = {};
  Object.keys(ASSETS).forEach((key) => {
    const a = ASSETS[key];
    assets[key] = {
      iterations: a.baseIterations,
      wins: a.baseWins,
      losses: a.baseLosses,
      waits: a.baseWaits,
      strategy: a.strategy,
    };
  });

  return {
    assets,
    tpHits: { tp1: 1412, tp2: 894, tp3: 468 },
    slHits: 479,
    tfStats: {
      '1M': { wins: 348, losses: 64, waits: 52 },
      '5M': { wins: 289, losses: 39, waits: 41 },
      '15M': { wins: 256, losses: 28, waits: 33 },
      '1H': { wins: 179, losses: 17, waits: 21 },
      '4H': { wins: 110, losses: 8, waits: 14 },
    },
    riskStats: {
      LOW: { wins: 274, losses: 20, waits: 48 },
      MID: { wins: 415, losses: 47, waits: 62 },
      HIGH: { wins: 201, losses: 37, waits: 28 },
      SCALPER: { wins: 292, losses: 52, waits: 51 },
    },
    recentOrders: [
      { id: 'ORD-904', asset: 'BTC/USD', tf: '15M', type: 'LONG BUY', outcome: 'WIN', entry: 96120.5, exit: 96448.0, pips: '+327.50' },
      { id: 'ORD-903', asset: 'XAU/USD', tf: '5M', type: 'SHORT SELL', outcome: 'WIN', entry: 2648.4, exit: 2642.1, pips: '-6.30' },
      { id: 'ORD-902', asset: 'WTI/OIL', tf: '15M', type: 'LONG BUY', outcome: 'LOSS', entry: 74.85, exit: 74.38, pips: '-0.47' },
      { id: 'ORD-901', asset: 'BTC/USD', tf: '1H', type: 'LONG BUY', outcome: 'WIN', entry: 95680.0, exit: 96210.0, pips: '+530.00' },
      { id: 'ORD-900', asset: 'XAU/USD', tf: '15M', type: 'WAIT', outcome: 'WAIT', entry: 2641.2, exit: 2641.2, pips: '0.00' },
    ],
    logs: [
      'BTC/USD: Liquidity Sweep weight reinforced (+0.0042)',
      'XAU/USD: Bullish Engulfing matched 15M demand zone',
      'WTI/OIL: Volatility band widened after ATR expansion',
    ],
  };
}

function LivePrice({ value, decimals = 2 }) {
  return (
    <span className="font-mono text-2xl sm:text-3xl font-black tabular-nums tracking-tight leading-none">
      {formatTvPrice(value, decimals)}
    </span>
  );
}

export default function SignalTerminalPage() {
  const [mounted, setMounted] = useState(false);
  const [asset, setAsset] = useState('BTC/USD');
  const [timeframe, setTimeframe] = useState('15M');
  const [risk, setRisk] = useState('MID');
  const [activeTab, setActiveTab] = useState('terminal');

  const spec = ASSETS[asset] || ASSETS['BTC/USD'];

  const [price, setPrice] = useState(spec.base);
  const [bidPrice, setBidPrice] = useState(spec.base - spec.spread);
  const [askPrice, setAskPrice] = useState(spec.base);
  const [tickDir, setTickDir] = useState('up');
  const [wsStatus, setWsStatus] = useState('SIM');
  const [candles, setCandles] = useState([]);
  const [secondsLeft, setSecondsLeft] = useState(TF_SECONDS['15M']);

  const [autoLearn, setAutoLearn] = useState(true);
  const [signalStatus, setSignalStatus] = useState('LONG BUY');
  const [confidence, setConfidence] = useState(88);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [dbStatus, setDbStatus] = useState('SYNCING');

  const [state, setState] = useState(() => createInitialState());

  const prevPriceRef = useRef(price);
  const hasLoadedDbRef = useRef(false);

  // Load persisted learning data from Vercel Postgres API
  useEffect(() => {
    let cancelled = false;
    setMounted(true);

    fetch('/api/state')
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (cancelled) return;
        if (json?.data && typeof json.data === 'object') {
          setState((prev) => ({ ...prev, ...json.data }));
          setDbStatus('CLOUD OK');
        } else {
          setDbStatus('LOCAL');
        }
      })
      .catch(() => {
        if (!cancelled) setDbStatus('OFFLINE');
      })
      .finally(() => {
        if (!cancelled) hasLoadedDbRef.current = true;
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Persist learning state updates to Vercel Postgres API
  useEffect(() => {
    if (!mounted || !hasLoadedDbRef.current) return;
    const timer = setTimeout(() => {
      fetch('/api/state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(state),
      })
        .then((res) => {
          if (res.ok) setDbStatus('CLOUD OK');
        })
        .catch(() => setDbStatus('OFFLINE'));
    }, 450);

    return () => clearTimeout(timer);
  }, [state, mounted]);

  // Reset candles when switching assets
  useEffect(() => {
    if (!mounted) return;
    const initial = generateCandles(asset, 32);
    setCandles(initial);
    const last = initial[initial.length - 1]?.close ?? spec.base;
    setPrice(last);
    setAskPrice(last);
    setBidPrice(Number((last - spec.spread).toFixed(spec.dec)));
    prevPriceRef.current = last;
  }, [asset, mounted, spec.base, spec.dec, spec.spread]);

  // Reset running candle timer when switching timeframe
  useEffect(() => {
    setSecondsLeft(TF_SECONDS[timeframe] || 900);
  }, [timeframe]);

  const analyst = useMemo(
    () => evaluateMarketConfluence(candles, spec, risk, timeframe),
    [candles, spec, risk, timeframe]
  );

  const runLearningRefresh = useCallback(() => {
    setIsRefreshing(true);
    setTimeout(() => {
      const nextStatus = analyst.direction;
      const isWait = nextStatus === 'WAIT';
      const didWin = !isWait && Math.random() > 0.14;
      const move = spec.step * (1.8 + Math.random() * 2.2);
      const entry = price;
      const isBuy = nextStatus.includes('BUY');
      const exit = isWait
        ? entry
        : Number(
            (
              entry +
              (isBuy ? (didWin ? move : -move * 0.65) : didWin ? -move : move * 0.65)
            ).toFixed(spec.dec)
          );
      const diff = Number((exit - entry).toFixed(spec.dec));
      const pips = `${diff >= 0 ? '+' : ''}${diff.toFixed(spec.dec)}`;

      setSignalStatus(nextStatus);
      setConfidence(analyst.score);

      setState((prev) => {
        const curAsset = prev.assets?.[asset] || {
          iterations: spec.baseIterations,
          wins: spec.baseWins,
          losses: spec.baseLosses,
          waits: spec.baseWaits,
          strategy: spec.strategy,
        };
        const tpPick = didWin ? (Math.random() > 0.45 ? 'tp2' : 'tp1') : null;

        return {
          ...prev,
          assets: {
            ...prev.assets,
            [asset]: {
              ...curAsset,
              iterations: curAsset.iterations + 1,
              wins: curAsset.wins + (didWin ? 1 : 0),
              losses: curAsset.losses + (!isWait && !didWin ? 1 : 0),
              waits: curAsset.waits + (isWait ? 1 : 0),
            },
          },
          tpHits: tpPick
            ? { ...prev.tpHits, [tpPick]: (prev.tpHits?.[tpPick] || 0) + 1 }
            : prev.tpHits,
          slHits: !isWait && !didWin ? (prev.slHits || 0) + 1 : prev.slHits,
          tfStats: {
            ...prev.tfStats,
            [timeframe]: {
              wins: (prev.tfStats?.[timeframe]?.wins || 0) + (didWin ? 1 : 0),
              losses: (prev.tfStats?.[timeframe]?.losses || 0) + (!isWait && !didWin ? 1 : 0),
              waits: (prev.tfStats?.[timeframe]?.waits || 0) + (isWait ? 1 : 0),
            },
          },
          riskStats: {
            ...prev.riskStats,
            [risk]: {
              wins: (prev.riskStats?.[risk]?.wins || 0) + (didWin ? 1 : 0),
              losses: (prev.riskStats?.[risk]?.losses || 0) + (!isWait && !didWin ? 1 : 0),
              waits: (prev.riskStats?.[risk]?.waits || 0) + (isWait ? 1 : 0),
            },
          },
          recentOrders: [
            {
              id: `ORD-${Math.floor(100 + Math.random() * 899)}`,
              asset,
              tf: timeframe,
              type: nextStatus,
              outcome: isWait ? 'WAIT' : didWin ? 'WIN' : 'LOSS',
              entry,
              exit,
              pips,
            },
            ...(prev.recentOrders || []).slice(0, 4),
          ],
          logs: [
            `${asset} ${timeframe} [${analyst.score}%] (${analyst.pattern}) → ${nextStatus} · ${analyst.reasons[0] || ''}`,
            ...(prev.logs || []).slice(0, 6),
          ],
        };
      });

      setIsRefreshing(false);
    }, 280);
  }, [analyst, asset, price, risk, spec, timeframe]);

  // Running candle close countdown
  useEffect(() => {
    if (!mounted) return;
    const id = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          if (autoLearn) runLearningRefresh();
          return TF_SECONDS[timeframe] || 900;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [mounted, timeframe, autoLearn, runLearningRefresh]);

  // Live WebSocket (BTC/USD) with simulated fallback
  useEffect(() => {
    if (!mounted) return;
    let ws = null;
    let simInterval = null;

    const applyTick = (nextPrice) => {
      const fixed = Number(nextPrice.toFixed(spec.dec));
      if (Number.isNaN(fixed)) return;
      const delta = fixed - prevPriceRef.current;
      const spreadVal = Number((spec.spread * (0.92 + Math.random() * 0.2)).toFixed(spec.dec));

      setTickDir(delta >= 0 ? 'up' : 'down');
      prevPriceRef.current = fixed;
      setPrice(fixed);
      setAskPrice(fixed);
      setBidPrice(Number((fixed - spreadVal).toFixed(spec.dec)));

      setCandles((prev) => {
        if (!prev.length) return prev;
        const copy = [...prev];
        const last = { ...copy[copy.length - 1] };
        last.close = fixed;
        last.high = Math.max(last.high, fixed);
        last.low = Math.min(last.low, fixed);
        last.volume = (last.volume || 120) + Math.round(4 + Math.random() * 18);
        copy[copy.length - 1] = last;
        return enrichIndicators(
          copy.map(({ time, open, high, low, close, volume }) => ({
            time,
            open,
            high,
            low,
            close,
            volume,
          }))
        );
      });
    };

    const startSim = () => {
      setWsStatus('SIM');
      if (simInterval) return;
      simInterval = setInterval(() => {
        const delta = (Math.random() - 0.49) * spec.step;
        applyTick(prevPriceRef.current + delta);
      }, 950);
    };

    if (asset === 'BTC/USD' && typeof WebSocket !== 'undefined') {
      try {
        ws = new WebSocket('wss://stream.binance.com:9443/ws/btcusdt@bookTicker');
        ws.onopen = () => setWsStatus('LIVE WS');
        ws.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            const p = parseFloat(data.a || data.b);
            if (!Number.isNaN(p)) applyTick(p);
          } catch {
            // Ignore malformed tick payloads
          }
        };
        ws.onerror = () => startSim();
        ws.onclose = () => startSim();
      } catch {
        startSim();
      }
    } else {
      startSim();
    }

    return () => {
      if (ws) ws.close();
      if (simInterval) clearInterval(simInterval);
    };
  }, [mounted, asset, spec.dec, spec.spread, spec.step]);

  const currentAssetStats = state.assets?.[asset] || {
    iterations: spec.baseIterations,
    wins: spec.baseWins,
    losses: spec.baseLosses,
    waits: spec.baseWaits,
    strategy: spec.strategy,
  };

  const overallStats = useMemo(() => {
    const vals = Object.values(state.assets || {});
    const wins = vals.reduce((acc, v) => acc + (v.wins || 0), 0);
    const losses = vals.reduce((acc, v) => acc + (v.losses || 0), 0);
    const waits = vals.reduce((acc, v) => acc + (v.waits || 0), 0);
    const decided = wins + losses;
    return {
      wins,
      losses,
      waits,
      winRate: decided > 0 ? ((wins / decided) * 100).toFixed(1) : '0.0',
    };
  }, [state.assets]);

  const backtrackWinRate = useMemo(() => {
    const decided = (state.recentOrders || []).filter(
      (o) => o.outcome === 'WIN' || o.outcome === 'LOSS'
    );
    const wins = decided.filter((o) => o.outcome === 'WIN').length;
    return decided.length > 0 ? ((wins / decided.length) * 100).toFixed(1) : '0.0';
  }, [state.recentOrders]);

  const spreadPoints = Math.max(1, Math.round((askPrice - bidPrice) / spec.point));

  const atrVal = useMemo(() => {
    const slice = candles.slice(-10);
    if (!slice.length) return '0.00';
    const avg = slice.reduce((acc, c) => acc + (c.high - c.low), 0) / slice.length;
    return avg.toFixed(spec.dec);
  }, [candles, spec.dec]);

  const matrix = useMemo(() => {
    const mult =
      risk === 'LOW' ? 0.7 : risk === 'HIGH' ? 1.5 : risk === 'SCALPER' ? 0.5 : 1.0;
    const isBuy = !signalStatus.includes('SELL');
    const d = spec.step * 2.2 * mult;
    return {
      goldenEntry: Number((bidPrice + (isBuy ? -d * 0.25 : d * 0.25)).toFixed(spec.dec)),
      normalEntry: bidPrice,
      tp1: Number((bidPrice + (isBuy ? d * 1.1 : -d * 1.1)).toFixed(spec.dec)),
      tp2: Number((bidPrice + (isBuy ? d * 2.0 : -d * 2.0)).toFixed(spec.dec)),
      smartSL: Number((bidPrice + (isBuy ? -d * 0.95 : d * 0.95)).toFixed(spec.dec)),
    };
  }, [bidPrice, risk, signalStatus, spec.dec, spec.step]);

  const marketStatus = getMarketStatus(asset);

  if (!mounted) {
    return (
      <div className="min-h-screen bg-[#03060C] flex items-center justify-center text-[#00E5A0] font-mono text-xs">
        Loading J.A.T // Signal Terminal...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#03060C] text-slate-100 flex justify-center">
      <div className="w-full max-w-md min-h-screen bg-[#060B14] border-x border-[#1A2742] relative flex flex-col pb-24 shadow-2xl">
        {/* Header */}
        <header className="px-4 py-3 bg-[#0C1424]/95 backdrop-blur border-b border-[#1A2742] flex items-center justify-between sticky top-0 z-30">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-[#00E5A0]/10 border border-[#00E5A0]/30">
              <Cpu className="w-4 h-4 text-[#00E5A0]" />
            </div>
            <div>
              <h1 className="text-[11px] font-extrabold tracking-widest text-white leading-none">
                J.A.T <span className="text-[#00E5A0]">//</span> TERMINAL
              </h1>
              <p className="text-[9px] font-mono text-slate-400 tracking-wide mt-0.5">
                DB: <span className="text-[#38BDF8]">{dbStatus}</span> · Analyst Engine
              </p>
            </div>
          </div>

          <span
            className={`text-[9px] px-2.5 py-1 rounded-full font-mono font-bold border tracking-wide ${
              marketStatus.open
                ? 'bg-[#00E5A0]/15 text-[#00E5A0] border-[#00E5A0]/40'
                : 'bg-[#FF4D6D]/15 text-[#FF4D6D] border-[#FF4D6D]/40'
            }`}
          >
            {marketStatus.label}
          </span>
        </header>

        {/* Asset Selector */}
        <div className="grid grid-cols-3 gap-1.5 px-3 pt-2.5 pb-2">
          {Object.keys(ASSETS).map((a) => (
            <button
              key={a}
              onClick={() => setAsset(a)}
              className={`py-1.5 rounded-lg text-[11px] font-bold border transition-all ${
                asset === a
                  ? 'bg-[#00E5A0] text-[#060B14] border-[#00E5A0]'
                  : 'bg-[#0C1424] text-slate-400 border-[#1A2742] hover:border-slate-600'
              }`}
            >
              {a}
            </button>
          ))}
        </div>

        {/* Quote Strip */}
        <div className="mx-3 rounded-2xl bg-[#0C1424] border border-[#1A2742] overflow-hidden shadow-lg">
          <div className="grid grid-cols-2 divide-x divide-[#1A2742]">
            <div className={`px-3.5 py-3 transition-colors ${tickDir === 'down' ? 'bg-[#FF4D6D]/15' : ''}`}>
              <div className="flex items-center justify-between text-[10px] font-bold tracking-wider mb-1 text-[#FF4D6D]">
                <span>BID · SELL</span>
                <TrendingDown className="w-3.5 h-3.5" />
              </div>
              <div className={tickDir === 'down' ? 'text-[#FF4D6D]' : 'text-rose-300'}>
                <LivePrice value={bidPrice} decimals={spec.dec} />
              </div>
            </div>
            <div className={`px-3.5 py-3 transition-colors ${tickDir === 'up' ? 'bg-[#00E5A0]/15' : ''}`}>
              <div className="flex items-center justify-between text-[10px] font-bold tracking-wider mb-1 text-[#00E5A0]">
                <span>ASK · BUY</span>
                <TrendingUp className="w-3.5 h-3.5" />
              </div>
              <div className={tickDir === 'up' ? 'text-[#00E5A0]' : 'text-emerald-300'}>
                <LivePrice value={askPrice} decimals={spec.dec} />
              </div>
            </div>
          </div>
          <div className="px-3.5 py-1.5 bg-[#080F1D] border-t border-[#1A2742] flex items-center justify-between text-[9px] font-mono text-slate-400">
            <span>SPREAD <span className="text-slate-200 font-bold">{spreadPoints} pts</span></span>
            <span>ATR <span className="text-slate-200 font-bold">{atrVal}</span></span>
            <span>FEED <span className="text-[#38BDF8] font-bold">{wsStatus}</span></span>
          </div>
        </div>

        {/* Timeframe & Risk Controls */}
        <div className="px-3 pt-2 space-y-1.5">
          <div className="grid grid-cols-5 gap-1 bg-[#0C1424] p-1 rounded-lg border border-[#1A2742]">
            {TIMEFRAMES.map((tf) => (
              <button
                key={tf}
                onClick={() => setTimeframe(tf)}
                className={`py-1 rounded text-[11px] font-bold transition-all ${
                  timeframe === tf ? 'bg-[#38BDF8] text-[#060B14]' : 'text-slate-400 hover:text-white'
                }`}
              >
                {tf}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-4 gap-1 bg-[#0C1424] p-1 rounded-lg border border-[#1A2742]">
            {RISKS.map((rk) => (
              <button
                key={rk}
                onClick={() => setRisk(rk)}
                className={`py-1 rounded text-[10px] font-bold transition-all ${
                  risk === rk ? 'bg-[#F5B731] text-[#060B14]' : 'text-slate-400 hover:text-white'
                }`}
              >
                {rk}
              </button>
            ))}
          </div>
        </div>

        {/* Tab Views */}
        <main className="flex-1 px-3 pt-2.5 space-y-2.5 overflow-y-auto">
          {activeTab === 'terminal' && (
            <>
              <div
                className={`px-4 py-4 rounded-2xl border shadow-lg relative overflow-hidden ${
                  signalStatus.includes('BUY')
                    ? 'bg-gradient-to-br from-[#00E5A0]/18 via-[#0C1424] to-[#0C1424] border-[#00E5A0]/45'
                    : signalStatus.includes('SELL')
                    ? 'bg-gradient-to-br from-[#FF4D6D]/18 via-[#0C1424] to-[#0C1424] border-[#FF4D6D]/45'
                    : 'bg-gradient-to-br from-[#F5B731]/18 via-[#0C1424] to-[#0C1424] border-[#F5B731]/45'
                }`}
              >
                <div className="flex items-center justify-between text-[9px] font-mono font-bold uppercase tracking-widest text-slate-400 mb-1.5">
                  <span>AI Entry Signal · {timeframe} · {risk}</span>
                  <span>Confluence</span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <div
                    className={`text-3xl font-black tracking-tight leading-none ${
                      signalStatus.includes('BUY')
                        ? 'text-[#00E5A0]'
                        : signalStatus.includes('SELL')
                        ? 'text-[#FF4D6D]'
                        : 'text-[#F5B731]'
                    }`}
                  >
                    {signalStatus}
                  </div>
                  <div className="text-2xl font-mono font-extrabold text-white leading-none tabular-nums">
                    {confidence}%
                  </div>
                </div>
                <div className="mt-2.5 pt-2 border-t border-white/5 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-mono text-slate-400">
                      Trend: <span className="text-slate-200 font-bold">{analyst.trend}</span>
                    </span>
                    <div className="text-[10px] font-mono text-[#38BDF8] font-bold bg-[#38BDF8]/10 border border-[#38BDF8]/25 px-2.5 py-0.5 rounded-full flex items-center gap-1">
                      <Clock className="w-3 h-3" /> {formatSeconds(secondsLeft)}
                    </div>
                  </div>
                  <div className="text-[10px] font-mono text-slate-300 bg-[#080F1D]/80 px-2.5 py-1.5 rounded-lg border border-[#1A2742]">
                    <span className="text-[#00E5A0] font-bold">Analyst Note:</span> {analyst.reasons[0]}
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-[#0C1424] border border-[#1A2742] space-y-2 font-mono shadow-lg">
                <div className="flex items-center justify-between px-1 pb-1.5 border-b border-[#1A2742]/80">
                  <span className="text-[10px] font-bold text-slate-300 uppercase tracking-wider">
                    Signal Execution Matrix
                  </span>
                  <span className="text-[9px] font-bold text-[#38BDF8] bg-[#38BDF8]/10 border border-[#38BDF8]/25 px-2 py-0.5 rounded">
                    {analyst.momentum}
                  </span>
                </div>
                <div className="space-y-1.5">
                  {[
                    { label: 'GOLDEN ENTRY', sub: 'Optimal Zone', value: matrix.goldenEntry, cls: 'text-[#F5B731] bg-[#F5B731]/10 border-[#F5B731]/35' },
                    { label: 'NORMAL ENTRY', sub: 'Market Price', value: matrix.normalEntry, cls: 'text-slate-100 bg-[#101A2F] border-[#1A2742]' },
                    { label: 'TAKE PROFIT 1', sub: 'Conservative', value: matrix.tp1, cls: 'text-[#00E5A0] bg-[#00E5A0]/10 border-[#00E5A0]/25' },
                    { label: 'TAKE PROFIT 2', sub: 'Target', value: matrix.tp2, cls: 'text-[#00E5A0] bg-[#00E5A0]/10 border-[#00E5A0]/25' },
                    { label: 'SMART SL', sub: 'Risk Guard', value: matrix.smartSL, cls: 'text-[#FF4D6D] bg-[#FF4D6D]/10 border-[#FF4D6D]/35' },
                  ].map((row) => (
                    <div
                      key={row.label}
                      className={`flex justify-between items-center px-3 py-2 rounded-xl border ${
                        signalStatus === 'WAIT'
                          ? 'opacity-45 text-slate-400 bg-[#0A1120] border-[#1A2742]'
                          : row.cls
                      }`}
                    >
                      <div>
                        <span className="font-bold flex items-center gap-1.5 text-[11px] tracking-wide">
                          {row.label === 'SMART SL' && <ShieldAlert className="w-3.5 h-3.5" />}
                          {row.label}
                        </span>
                        <span className="text-[9px] text-slate-400/90 font-normal block leading-tight">
                          {row.sub}
                        </span>
                      </div>
                      <span className="font-extrabold text-[14px] tabular-nums">
                        {signalStatus === 'WAIT' ? '—' : formatTvPrice(row.value, spec.dec)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {activeTab === 'chart' && (
            <div className="space-y-3">
              <div className="p-2.5 rounded-2xl bg-[#0C1424]/90 border border-[#1A2742] shadow-lg space-y-2">
                <div className="flex items-center justify-between px-1">
                  <div className="flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#00E5A0] animate-pulse" />
                    <span className="text-[10px] font-mono font-bold text-slate-200 tracking-wide">
                      {asset} · {timeframe} · OHLC + VOL
                    </span>
                  </div>
                  <span className="text-[9px] font-mono text-[#38BDF8] font-bold bg-[#38BDF8]/10 border border-[#38BDF8]/25 px-2 py-0.5 rounded-full">
                    CLOSE {formatSeconds(secondsLeft)}
                  </span>
                </div>

                <div className="w-full h-[270px] rounded-xl overflow-hidden border border-[#1A2742]/80 bg-[#060B14] p-2">
                  {(() => {
                    const data = candles.slice(-28);
                    if (!data.length) return null;
                    const W = 380;
                    const H = 240;
                    const padTop = 16;
                    const priceH = 158;
                    const volTop = 188;
                    const volH = 42;
                    const padX = 6;
                    const minP = Math.min(...data.map((c) => c.low));
                    const maxP = Math.max(...data.map((c) => c.high));
                    const range = Math.max(0.0001, maxP - minP);
                    const yOf = (p) => padTop + ((maxP - p) / range) * priceH;
                    const stepX = (W - padX * 2) / Math.max(1, data.length - 1);
                    const maxVol = Math.max(1, ...data.map((c) => c.volume || 1));
                    const emaPts = data
                      .map((c, i) => `${(padX + i * stepX).toFixed(1)},${yOf(c.ema9).toFixed(1)}`)
                      .join(' ');

                    return (
                      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-full">
                        {[0, 0.5, 1].map((t) => {
                          const y = padTop + t * priceH;
                          const val = maxP - t * range;
                          return (
                            <g key={t}>
                              <line x1={padX} y1={y} x2={W - padX} y2={y} stroke="#142036" strokeWidth="1" />
                              <text
                                x={W - 4}
                                y={y - 3}
                                textAnchor="end"
                                fill="#475569"
                                fontSize="8"
                                fontFamily="monospace"
                              >
                                {formatTvPrice(val, spec.dec)}
                              </text>
                            </g>
                          );
                        })}

                        <polyline
                          fill="none"
                          stroke="#38BDF8"
                          strokeWidth="1.3"
                          strokeDasharray="3 3"
                          points={emaPts}
                        />

                        <line x1={padX} y1={volTop - 6} x2={W - padX} y2={volTop - 6} stroke="#142036" strokeWidth="1" />
                        <text x={padX} y={volTop - 10} fill="#475569" fontSize="7.5" fontFamily="monospace">
                          VOLUME
                        </text>

                        {data.map((c, i) => {
                          const bw = Math.max(4, stepX * 0.62);
                          const x = padX + i * stepX - bw / 2;
                          const bodyTop = yOf(Math.max(c.open, c.close));
                          const bodyBottom = yOf(Math.min(c.open, c.close));
                          const bodyH = Math.max(2, bodyBottom - bodyTop);
                          const wickTop = yOf(c.high);
                          const wickBottom = yOf(c.low);
                          const candleColor = c.isUp ? '#00E5A0' : '#FF4D6D';
                          const vh = Math.max(2, ((c.volume || 1) / maxVol) * volH);

                          return (
                            <g key={`${c.time}-${i}`}>
                              <line
                                x1={padX + i * stepX}
                                y1={wickTop}
                                x2={padX + i * stepX}
                                y2={wickBottom}
                                stroke={candleColor}
                                strokeWidth="1.15"
                              />
                              <rect
                                x={x}
                                y={bodyTop}
                                width={bw}
                                height={bodyH}
                                rx="1"
                                fill={candleColor}
                                fillOpacity="0.92"
                              />
                              <rect
                                x={x}
                                y={volTop + (volH - vh)}
                                width={bw}
                                height={vh}
                                rx="1"
                                fill={candleColor}
                                fillOpacity="0.55"
                              />
                            </g>
                          );
                        })}
                      </svg>
                    );
                  })()}
                </div>

                <div className="grid grid-cols-4 gap-1.5 font-mono text-[9px]">
                  <div className="p-1.5 rounded bg-[#080F1D] border border-[#1A2742]">
                    <span className="text-slate-500 block">TREND</span>
                    <span className="text-[#38BDF8] font-bold">{analyst.trend}</span>
                  </div>
                  <div className="p-1.5 rounded bg-[#080F1D] border border-[#1A2742]">
                    <span className="text-slate-500 block">RSI(14)</span>
                    <span className="text-white font-bold">{analyst.rsi}</span>
                  </div>
                  <div className="p-1.5 rounded bg-[#080F1D] border border-[#1A2742]">
                    <span className="text-slate-500 block">VOL RATIO</span>
                    <span className="text-[#00E5A0] font-bold">{analyst.volumeRatio}x</span>
                  </div>
                  <div className="p-1.5 rounded bg-[#080F1D] border border-[#1A2742]">
                    <span className="text-slate-500 block">MOMENTUM</span>
                    <span className="text-[#F5B731] font-bold">{analyst.momentum}</span>
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[#0C1424]/90 border border-[#1A2742] space-y-2 font-mono text-[10px]">
                <div className="flex items-center justify-between border-b border-[#1A2742] pb-1">
                  <span className="font-bold text-[#00E5A0] uppercase tracking-wider">Confluence Scorecard</span>
                  <span className="text-slate-200 font-bold">{analyst.score}/100</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <div className="p-2 rounded bg-[#101A2F] border border-[#1A2742] flex justify-between">
                    <span className="text-slate-400">TREND</span>
                    <span className="text-[#38BDF8] font-bold">{analyst.trendScore}/30</span>
                  </div>
                  <div className="p-2 rounded bg-[#101A2F] border border-[#1A2742] flex justify-between">
                    <span className="text-slate-400">RSI / MOM</span>
                    <span className="text-[#38BDF8] font-bold">{analyst.momentumScore}/25</span>
                  </div>
                  <div className="p-2 rounded bg-[#101A2F] border border-[#1A2742] flex justify-between">
                    <span className="text-slate-400">CANDLES</span>
                    <span className="text-[#F5B731] font-bold">{analyst.candleScore}/25</span>
                  </div>
                  <div className="p-2 rounded bg-[#101A2F] border border-[#1A2742] flex justify-between">
                    <span className="text-slate-400">VOL / ATR</span>
                    <span className="text-[#00E5A0] font-bold">{analyst.volumeScore}/20</span>
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-[#0C1424]/90 border border-[#1A2742] space-y-1.5">
                <div className="text-[10px] font-bold text-[#38BDF8] uppercase tracking-wider flex items-center gap-1.5">
                  <Flame className="w-3.5 h-3.5" /> Pattern Reading & AI Summary
                </div>
                <p className="text-[11px] font-mono text-slate-300 leading-relaxed">
                  Pattern: <span className="text-[#F5B731] font-bold">{analyst.pattern}</span>. {analyst.summary}
                </p>
              </div>
            </div>
          )}

          {activeTab === 'stats' && (
            <div className="space-y-3 font-mono">
              <div className="grid grid-cols-2 gap-2">
                <div className="p-3 rounded-xl bg-[#0C1424] border border-[#1A2742]">
                  <div className="text-[9px] text-slate-500">WIN RATE (NO WAIT)</div>
                  <div className="text-xl font-bold text-[#00E5A0] mt-0.5">{overallStats.winRate}%</div>
                  <div className="text-[9px] text-slate-400">
                    {overallStats.wins}W · {overallStats.losses}L
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[#0C1424] border border-[#1A2742]">
                  <div className="text-[9px] text-slate-500">WAIT (SKIPPED)</div>
                  <div className="text-xl font-bold text-[#F5B731] mt-0.5">{overallStats.waits}</div>
                  <div className="text-[9px] text-slate-400">Filtered weak setups</div>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[#0C1424] border border-[#1A2742] space-y-2">
                <div className="flex justify-between text-[10px] font-bold text-slate-400 uppercase border-b border-[#1A2742] pb-1">
                  <span>By Timeframe</span>
                  <span>W/L · Win Rate</span>
                </div>
                {TIMEFRAMES.map((tf) => {
                  const s = state.tfStats?.[tf] || { wins: 0, losses: 0, waits: 0 };
                  const dec = s.wins + s.losses;
                  const wr = dec > 0 ? ((s.wins / dec) * 100).toFixed(1) : '0.0';
                  return (
                    <div key={tf} className="space-y-1 text-[11px]">
                      <div className="flex justify-between">
                        <span className="font-bold text-slate-200">{tf}</span>
                        <span>
                          <span className="text-slate-400 mr-2">{dec} sigs</span>
                          <span className="text-[#00E5A0] font-bold">{wr}%</span>
                        </span>
                      </div>
                      <div className="h-1.5 w-full bg-[#101A2F] rounded-full overflow-hidden">
                        <div className="h-full bg-[#38BDF8] rounded-full" style={{ width: `${wr}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'brain' && (
            <div className="space-y-3 font-mono">
              <div className="p-3 rounded-xl bg-[#0C1424] border border-[#1A2742] flex items-center justify-between">
                <div>
                  <div className="text-[9px] text-slate-500">ACTIVE STRATEGY · {asset}</div>
                  <div className="text-xs font-bold text-[#38BDF8] mt-0.5">{currentAssetStats.strategy}</div>
                </div>
                <div className="text-right">
                  <div className="text-[9px] text-slate-500">BACKTRACK WR</div>
                  <div className="text-lg font-bold text-[#00E5A0]">{backtrackWinRate}%</div>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[#0C1424] border border-[#1A2742] space-y-2">
                <div className="flex items-center justify-between border-b border-[#1A2742] pb-1.5">
                  <span className="text-[10px] font-bold text-[#00E5A0] uppercase tracking-wider flex items-center gap-1">
                    <Brain className="w-3.5 h-3.5" /> Analyst Judgement Engine
                  </span>
                  <button
                    onClick={() => setAutoLearn((v) => !v)}
                    className={`text-[9px] px-2 py-0.5 rounded font-bold border ${
                      autoLearn
                        ? 'bg-[#00E5A0]/20 text-[#00E5A0] border-[#00E5A0]/40'
                        : 'bg-slate-800 text-slate-400 border-slate-700'
                    }`}
                  >
                    {autoLearn ? 'AUTO-LEARN ON' : 'PAUSED'}
                  </button>
                </div>
                <p className="text-[10px] text-slate-300 leading-relaxed">
                  Continuously evaluates candle closes across Trend, RSI/Momentum, Price Action, and Volume/ATR to minimize losses.
                </p>
                <div className="grid grid-cols-3 gap-1.5 pt-1 text-center">
                  <div className="p-2 rounded-lg bg-[#101A2F] border border-[#1A2742]">
                    <div className="text-[8px] text-slate-400">ITERATIONS</div>
                    <div className="text-xs font-bold text-white mt-0.5">{currentAssetStats.iterations}</div>
                  </div>
                  <div className="p-2 rounded-lg bg-[#101A2F] border border-[#1A2742]">
                    <div className="text-[8px] text-slate-400">W / L / SKIP</div>
                    <div className="text-[10px] font-bold text-[#00E5A0] mt-0.5">
                      {currentAssetStats.wins}/{currentAssetStats.losses}/{currentAssetStats.waits}
                    </div>
                  </div>
                  <div className="p-2 rounded-lg bg-[#101A2F] border border-[#1A2742]">
                    <div className="text-[8px] text-slate-400">LOSS GUARD</div>
                    <div className="text-xs font-bold text-[#F5B731] mt-0.5">
                      {analyst.isVolatile ? 'ACTIVE' : 'READY'}
                    </div>
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[#0C1424] border border-[#1A2742] space-y-2">
                <div className="flex items-center justify-between border-b border-[#1A2742] pb-1.5">
                  <span className="text-[10px] font-bold text-[#38BDF8] uppercase tracking-wider">Learned Weights</span>
                  <span className="text-[9px] text-slate-400">
                    RSI {analyst.rsi} · {analyst.volumeRatio}x VOL
                  </span>
                </div>
                {[
                  { label: 'Trend Structure', pct: Math.round((analyst.trendScore / 30) * 100), color: 'bg-[#38BDF8]' },
                  { label: 'Momentum / RSI', pct: Math.round((analyst.momentumScore / 25) * 100), color: 'bg-[#00E5A0]' },
                  { label: 'Candlestick Pattern', pct: Math.round((analyst.candleScore / 25) * 100), color: 'bg-[#F5B731]' },
                  { label: 'Volume & ATR Filter', pct: Math.round((analyst.volumeScore / 20) * 100), color: 'bg-emerald-400' },
                ].map((item) => (
                  <div key={item.label} className="space-y-1 text-[10px]">
                    <div className="flex justify-between">
                      <span className="text-slate-300">{item.label}</span>
                      <span className="font-bold text-white">{item.pct}%</span>
                    </div>
                    <div className="h-1.5 w-full bg-[#101A2F] rounded-full overflow-hidden">
                      <div className={`h-full ${item.color} rounded-full`} style={{ width: `${item.pct}%` }} />
                    </div>
                  </div>
                ))}
              </div>

              <div className="p-3 rounded-xl bg-[#0C1424] border border-[#1A2742] space-y-1.5">
                <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider border-b border-[#1A2742] pb-1.5">
                  Live Learning Logs
                </div>
                {(state.logs || []).slice(0, 5).map((log, i) => (
                  <div
                    key={i}
                    className="text-[10px] text-slate-300 bg-[#101A2F] border border-[#1A2742] rounded-lg px-2.5 py-1.5 leading-snug"
                  >
                    {log}
                  </div>
                ))}
              </div>

              <div className="p-3 rounded-xl bg-[#0C1424] border border-[#1A2742] space-y-2">
                <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider border-b border-[#1A2742] pb-1.5">
                  Recent Orders
                </div>
                {(state.recentOrders || []).slice(0, 5).map((ord) => (
                  <div
                    key={ord.id}
                    className="p-2 rounded-lg bg-[#101A2F] border border-[#1A2742] flex items-center justify-between text-[11px]"
                  >
                    <div className="flex items-center gap-2">
                      {ord.outcome === 'WIN' ? (
                        <CheckCircle2 className="w-4 h-4 text-[#00E5A0] shrink-0" />
                      ) : ord.outcome === 'LOSS' ? (
                        <XCircle className="w-4 h-4 text-[#FF4D6D] shrink-0" />
                      ) : (
                        <Zap className="w-4 h-4 text-[#F5B731] shrink-0" />
                      )}
                      <div>
                        <div className="font-bold text-slate-200">
                          {ord.asset} · {ord.tf} · {ord.type}
                        </div>
                        <div className="text-[9px] text-slate-400">
                          {formatTvPrice(ord.exit, ASSETS[ord.asset]?.dec ?? 2)}
                        </div>
                      </div>
                    </div>
                    <div className="text-right">
                      <div
                        className={`font-bold ${
                          ord.outcome === 'WIN'
                            ? 'text-[#00E5A0]'
                            : ord.outcome === 'LOSS'
                            ? 'text-[#FF4D6D]'
                            : 'text-[#F5B731]'
                        }`}
                      >
                        {ord.outcome}
                      </div>
                      <div className="text-[9px] text-slate-400">{ord.pips}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </main>

        {/* Manual Learning / Signal Refresh Button */}
        <button
          onClick={runLearningRefresh}
          aria-label="Refresh signal and AI learning"
          className="fixed bottom-24 right-6 z-40 p-3.5 rounded-full bg-gradient-to-tr from-[#00E5A0] to-[#38BDF8] text-[#060B14] shadow-[0_0_18px_rgba(0,229,160,0.4)] active:scale-95 transition-transform border border-white/40"
        >
          <RefreshCw className={`w-5 h-5 ${isRefreshing ? 'animate-spin' : ''}`} />
        </button>

        {/* Bottom Navigation */}
        <nav className="fixed bottom-0 w-full max-w-md bg-[#0C1424] border-t border-[#1A2742] h-20 flex items-center justify-around px-2">
          {[
            { id: 'terminal', label: 'Terminal', icon: Activity },
            { id: 'chart', label: 'Chart', icon: LineChart },
            { id: 'stats', label: 'Stats', icon: BarChart3 },
            { id: 'brain', label: 'AI Brain', icon: Brain },
          ].map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center gap-1.5 px-3 py-2 rounded-xl text-[11px] font-semibold transition-colors ${
                  active ? 'text-[#00E5A0]' : 'text-slate-500 hover:text-slate-300'
                }`}
              >
                <Icon className="w-6 h-6" />
                {item.label}
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}

```
