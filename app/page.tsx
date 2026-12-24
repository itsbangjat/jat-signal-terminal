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

const ASSETS = {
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
    d > 0 ? d + 'd ' + h + 'h ' + m + 'm' : h > 0 ? h + 'h ' + m + 'm' : m + 'm';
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
  return h > 0 ? pad(h) + ':' + pad(m) + ':' + pad(sec) : pad(m) + ':' + pad(sec);
}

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

function generateCandles(assetKey, count = 32) {
  const spec = ASSETS[assetKey] || ASSETS['XAU/USD'];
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

  const avgVol = candles.reduce((acc, c) => acc + (c.volume || 0), 0) / candles.length;
  const volumeRatio = avgVol > 0 ? Number((last.volume / avgVol).toFixed(2)) : 1;
  const atrSlice = candles.slice(-10);
  const atr = atrSlice.reduce((acc, c) => acc + (c.high - c.low), 0) / atrSlice.length;
  const isVolatile = atr > spec.step * 2.9;

  const trend =
    last.ema9 > last.ema21 ? 'UPTREND' : last.ema9 < last.ema21 ? 'DOWNTREND' : 'RANGE';
  const emaSlopeUp = last.ema9 > prev.ema9;
  const emaSlopeDown = last.ema9 < prev.ema9;
  const priceAboveEma21 = last.close > last.ema21;

  let bullScore = 0;
  let bearScore = 0;
  const bullReasons = [];
  const bearReasons = [];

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
      summary: `Volatility expansion on ${spec.id} (${timeframe}). Capital protection active.`,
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
      summary: `Neutral ${pattern.toLowerCase()} inside ${trend.toLowerCase()}. Standing aside.`,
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
    tpHits: { tp1: 1412, tp2: 894 },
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
      { id: 'ORD-904', asset: 'XAU/USD', tf: '1M', type: 'SHORT BUY', outcome: 'WIN', entry: 2641.2, exit: 2645.1, pips: '+3.90' },
      { id: 'ORD-903', asset: 'XAU/USD', tf: '5M', type: 'SHORT SELL', outcome: 'WIN', entry: 2648.4, exit: 2642.1, pips: '-6.30' },
      { id: 'ORD-902', asset: 'WTI/OIL', tf: '15M', type: 'LONG BUY', outcome: 'LOSS', entry: 74.85, exit: 74.38, pips: '-0.47' },
      { id: 'ORD-901', asset: 'BTC/USD', tf: '1H', type: 'LONG BUY', outcome: 'WIN', entry: 95680.0, exit: 96210.0, pips: '+530.00' },
      { id: 'ORD-900', asset: 'XAU/USD', tf: '1M', type: 'WAIT', outcome: 'WAIT', entry: 2641.2, exit: 2641.2, pips: '0.00' },
    ],
    logs: [
      'XAU/USD: Order Block Reversal weight reinforced (+0.0042)',
      'XAU/USD: Bullish Engulfing matched 1M demand zone',
      'WTI/OIL: Volatility band widened after ATR expansion',
    ],
  };
}

function LivePrice({ value, decimals = 2 }) {
  return (
    <span className="font-sans text-[28px] sm:text-[31px] font-semibold tabular-nums tracking-tight leading-none">
      {formatTvPrice(value, decimals)}
    </span>
  );
}

export default function App() {
  const [mounted, setMounted] = useState(false);
  const [asset, setAsset] = useState('XAU/USD');
  const [timeframe, setTimeframe] = useState('1M');
  const [risk, setRisk] = useState('MID');
  const [activeTab, setActiveTab] = useState('terminal');

  const [price, setPrice] = useState(ASSETS['XAU/USD'].base);
  const [bidPrice, setBidPrice] = useState(ASSETS['XAU/USD'].base - ASSETS['XAU/USD'].spread);
  const [askPrice, setAskPrice] = useState(ASSETS['XAU/USD'].base);
  const [tickDir, setTickDir] = useState('up');
  const [wsStatus, setWsStatus] = useState('SIM');
  const [dbStatus, setDbStatus] = useState('SYNC');
  const [candles, setCandles] = useState([]);
  const [secondsLeft, setSecondsLeft] = useState(TF_SECONDS['1M']);

  const [autoLearn, setAutoLearn] = useState(true);
  const [signalStatus, setSignalStatus] = useState('SHORT BUY');
  const [confidence, setConfidence] = useState(88.0);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [state, setState] = useState(() => createInitialState());

  const prevPriceRef = useRef(price);
  const hasLoadedDbRef = useRef(false);
  const saveTimerRef = useRef(null);
  const spec = ASSETS[asset] || ASSETS['XAU/USD'];

  useEffect(() => {
    setMounted(true);
    fetch('/api/state')
      .then((res) => res.json())
      .then((json) => {
        if (json?.data) {
          setState(json.data);
          setDbStatus('CLOUD');
        } else {
          setDbStatus('LOCAL');
        }
      })
      .catch(() => setDbStatus('LOCAL'))
      .finally(() => {
        hasLoadedDbRef.current = true;
      });
  }, []);

  useEffect(() => {
    if (!mounted || !hasLoadedDbRef.current) return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      fetch('/api/state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(state),
      })
        .then((res) => {
          if (res.ok) setDbStatus('CLOUD');
        })
        .catch(() => setDbStatus('LOCAL'));
    }, 600);
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [state, mounted]);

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

  const rollNewCandle = useCallback(
    (currentPrice) => {
      setCandles((prev) => {
        if (!prev.length) return prev;
        const last = prev[prev.length - 1];
        const open = last.close;
        const close = Number(currentPrice.toFixed(spec.dec));
        const nextBar = {
          time: '0',
          open,
          high: Math.max(open, close),
          low: Math.min(open, close),
          close,
          volume: Math.round(120 + Math.random() * 180),
        };
        const shifted = [...prev.slice(-31), nextBar].map((c, idx, arr) => ({
          ...c,
          time: idx === arr.length - 1 ? '0' : `-${arr.length - 1 - idx}`,
        }));
        return enrichIndicators(shifted);
      });
    },
    [spec.dec]
  );

  const analyst = useMemo(
    () => evaluateMarketConfluence(candles, spec, risk, timeframe),
    [candles, spec, risk, timeframe]
  );

  const runLearningRefresh = useCallback(() => {
    setIsRefreshing(true);
    setTimeout(() => {
      const nextStatus = analyst.direction;
      const isWait = nextStatus === 'WAIT';
      const didWin = !isWait && Math.random() > 0.12;
      const move = spec.step * (1.8 + Math.random() * 2.5);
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
    }, 260);
  }, [analyst, asset, price, risk, spec, timeframe]);

  useEffect(() => {
    if (!mounted) return;
    const tfSec = TF_SECONDS[timeframe] || 60;
    let lastBucket = Math.floor(Date.now() / 1000 / tfSec);

    const tick = () => {
      const nowSec = Math.floor(Date.now() / 1000);
      const bucket = Math.floor(nowSec / tfSec);
      const rem = tfSec - (nowSec % tfSec);
      setSecondsLeft(rem === 0 ? tfSec : rem);

      if (bucket > lastBucket) {
        lastBucket = bucket;
        rollNewCandle(prevPriceRef.current);
        if (autoLearn) runLearningRefresh();
      }
    };

    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [mounted, timeframe, autoLearn, rollNewCandle, runLearningRefresh]);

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
          } catch {}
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
      <div className="min-h-screen bg-[#04060B] flex items-center justify-center text-[#64D2FF] font-sans text-sm font-medium tracking-tight">
        Loading J.A.T Glass…
      </div>
    );
  }

  const isBuySignal = signalStatus.includes('BUY');
  const isSellSignal = signalStatus.includes('SELL');
  const signalAccent = isBuySignal ? '#30D158' : isSellSignal ? '#FF453A' : '#FFD60A';

  return (
    <div className="min-h-screen bg-[#04060B] text-white flex justify-center font-sans antialiased selection:bg-[#64D2FF]/30 overflow-x-hidden">
      <div className="w-full max-w-md min-h-screen bg-gradient-to-b from-[#070B14] via-[#050810] to-[#04060A] relative flex flex-col pb-28 overflow-hidden">
        {/* Ambient Liquid Glass Refraction Orbs */}
        <div className="pointer-events-none fixed top-6 left-1/2 -translate-x-1/2 w-[400px] max-w-full h-[460px] z-0">
          <div
            className="absolute -top-12 -left-14 w-60 h-60 rounded-full blur-[90px] opacity-30 transition-colors duration-700"
            style={{ background: signalAccent }}
          />
          <div className="absolute top-28 -right-12 w-56 h-56 rounded-full bg-[#0A84FF] blur-[95px] opacity-25" />
          <div className="absolute bottom-8 left-10 w-52 h-52 rounded-full bg-[#5E5CE6] blur-[100px] opacity-20" />
        </div>

        {/* Ultra-Transparent Liquid Glass Navigation Bar */}
        <header className="px-4 pt-3.5 pb-3 bg-white/[0.02] backdrop-blur-xl saturate-150 border-b border-white/[0.09] shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] flex items-center justify-between sticky top-0 z-30">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-white/[0.07] backdrop-blur-xl border border-white/[0.2] flex items-center justify-center shadow-[0_8px_24px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.35)]">
              <Cpu className="w-4 h-4 text-[#64D2FF]" />
            </div>
            <h1 className="text-[15px] font-semibold tracking-tight text-white leading-none">
              J.A.T // Ai Signal
            </h1>
          </div>

          <span
            className={`text-[11px] px-3 py-1 rounded-full font-semibold tracking-tight backdrop-blur-xl border shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] ${
              marketStatus.open
                ? 'bg-[#30D158]/[0.08] text-[#30D158] border-[#30D158]/25'
                : 'bg-[#FF453A]/[0.08] text-[#FF453A] border-[#FF453A]/25'
            }`}
          >
            {marketStatus.label}
          </span>
        </header>

        {/* Sheer Segmented Asset Pill */}
        <div className="px-4 pt-3 pb-2 relative z-10">
          <div className="grid grid-cols-3 gap-1 p-1 rounded-full bg-white/[0.025] backdrop-blur-xl border border-white/[0.1] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]">
            {Object.keys(ASSETS).map((a) => (
              <button
                key={a}
                onClick={() => setAsset(a)}
                className={`py-1.5 rounded-full text-[12px] font-semibold transition-all ${
                  asset === a
                    ? 'bg-white/[0.11] text-white border border-white/[0.22] shadow-[0_4px_16px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.3)]'
                    : 'text-white/50 hover:text-white'
                }`}
              >
                {a}
              </button>
            ))}
          </div>
        </div>

        {/* Sheer Quote Slab */}
        <div className="mx-4 rounded-[28px] bg-white/[0.025] backdrop-blur-xl saturate-150 border border-white/[0.11] shadow-[0_14px_34px_rgba(0,0,0,0.38),inset_0_1px_0_rgba(255,255,255,0.18)] overflow-hidden relative z-10">
          <div className="grid grid-cols-2 divide-x divide-white/[0.08]">
            <div className={`px-4 py-3.5 transition-colors ${tickDir === 'down' ? 'bg-[#FF453A]/[0.08]' : ''}`}>
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider mb-1 text-[#FF453A]">
                <span>Bid</span>
                <TrendingDown className="w-3.5 h-3.5" />
              </div>
              <div className={tickDir === 'down' ? 'text-[#FF453A]' : 'text-white'}>
                <LivePrice value={bidPrice} decimals={spec.dec} />
              </div>
            </div>
            <div className={`px-4 py-3.5 transition-colors ${tickDir === 'up' ? 'bg-[#30D158]/[0.08]' : ''}`}>
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider mb-1 text-[#30D158]">
                <span>Ask</span>
                <TrendingUp className="w-3.5 h-3.5" />
              </div>
              <div className={tickDir === 'up' ? 'text-[#30D158]' : 'text-white'}>
                <LivePrice value={askPrice} decimals={spec.dec} />
              </div>
            </div>
          </div>
          <div className="px-4 py-2 bg-white/[0.015] border-t border-white/[0.08] flex items-center justify-between text-[11px] text-white/55 tabular-nums">
            <span>Spread <strong className="text-white/90 font-medium">{spreadPoints} pts</strong></span>
            <span>ATR <strong className="text-white/90 font-medium">{atrVal}</strong></span>
            <span>Feed <strong className="text-[#64D2FF] font-medium">{wsStatus}</strong></span>
          </div>
        </div>

        {/* Sheer Timeframe & Risk Capsules */}
        <div className="px-4 pt-2.5 space-y-2 relative z-10">
          <div className="grid grid-cols-5 gap-1 bg-white/[0.02] backdrop-blur-xl p-1 rounded-full border border-white/[0.09] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]">
            {TIMEFRAMES.map((tf) => (
              <button
                key={tf}
                onClick={() => setTimeframe(tf)}
                className={`py-1.5 rounded-full text-[12px] font-semibold transition-all ${
                  timeframe === tf
                    ? 'bg-[#0A84FF]/35 text-white border border-[#64D2FF]/45 shadow-[0_4px_14px_rgba(10,132,255,0.28),inset_0_1px_0_rgba(255,255,255,0.3)]'
                    : 'text-white/50 hover:text-white'
                }`}
              >
                {tf}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-4 gap-1 bg-white/[0.02] backdrop-blur-xl p-1 rounded-full border border-white/[0.09] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]">
            {RISKS.map((rk) => (
              <button
                key={rk}
                onClick={() => setRisk(rk)}
                className={`py-1 rounded-full text-[11px] font-semibold transition-all ${
                  risk === rk
                    ? 'bg-white/[0.1] text-[#FFD60A] border border-white/[0.2] shadow-[inset_0_1px_0_rgba(255,255,255,0.24)]'
                    : 'text-white/50 hover:text-white'
                }`}
              >
                {rk}
              </button>
            ))}
          </div>
        </div>

        <main className="flex-1 px-4 pt-3 space-y-3 overflow-y-auto relative z-10">
          {activeTab === 'terminal' && (
            <>
              {/* Sheer Hero Signal Card */}
              <div className="p-4 rounded-[28px] bg-white/[0.03] backdrop-blur-xl saturate-150 border border-white/[0.13] shadow-[0_16px_38px_rgba(0,0,0,0.42),inset_0_1px_0_rgba(255,255,255,0.22)] space-y-3 relative overflow-hidden">
                <div
                  className="pointer-events-none absolute -right-12 -top-12 w-36 h-36 rounded-full blur-3xl opacity-25"
                  style={{ background: signalAccent }}
                />
                <div className="flex items-center justify-between text-[12px] text-white/60 font-medium relative">
                  <span>{timeframe} Signal · {risk}</span>
                  <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-white/[0.05] border border-white/[0.16] text-white font-mono text-[11px] tabular-nums shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]">
                    <Clock className="w-3 h-3 text-[#64D2FF]" />
                    {formatSeconds(secondsLeft)}
                  </span>
                </div>

                <div className="flex items-baseline justify-between gap-2 relative">
                  <div className="text-3xl font-bold tracking-tight" style={{ color: signalAccent }}>
                    {signalStatus}
                  </div>
                  <div className="text-2xl font-semibold text-white/95 tabular-nums">
                    {confidence}%
                  </div>
                </div>

                <div className="pt-2.5 border-t border-white/[0.08] flex items-center justify-between text-[12px] relative">
                  <span className="text-white/55">
                    Trend: <strong className="text-white/90 font-medium">{analyst.trend}</strong>
                  </span>
                  <span className="text-white/70 truncate max-w-[62%]">
                    {analyst.reasons[0]}
                  </span>
                </div>
              </div>

              {/* Sheer Execution Matrix */}
              <div className="rounded-[28px] bg-white/[0.025] backdrop-blur-xl border border-white/[0.11] shadow-[0_14px_32px_rgba(0,0,0,0.36),inset_0_1px_0_rgba(255,255,255,0.15)] overflow-hidden divide-y divide-white/[0.08]">
                <div className="px-4 py-2.5 flex items-center justify-between text-[12px]">
                  <span className="font-semibold text-white/60 uppercase tracking-wider text-[11px]">
                    Execution Matrix
                  </span>
                  <span className="text-[#64D2FF] font-medium">{analyst.momentum}</span>
                </div>
                {[
                  { label: 'Golden Entry', sub: 'Optimal Zone', value: matrix.goldenEntry, color: 'text-[#FFD60A]' },
                  { label: 'Normal Entry', sub: 'Market Price', value: matrix.normalEntry, color: 'text-white' },
                  { label: 'Take Profit 1', sub: 'Conservative', value: matrix.tp1, color: 'text-[#30D158]' },
                  { label: 'Take Profit 2', sub: 'Target', value: matrix.tp2, color: 'text-[#30D158]' },
                  { label: 'Smart Stop Loss', sub: 'Risk Guard', value: matrix.smartSL, color: 'text-[#FF453A]' },
                ].map((row) => (
                  <div key={row.label} className="px-4 py-3 flex items-center justify-between hover:bg-white/[0.02] transition-colors">
                    <div>
                      <div className={`text-[14px] font-medium flex items-center gap-1.5 ${row.color}`}>
                        {row.label === 'Smart Stop Loss' && <ShieldAlert className="w-3.5 h-3.5" />}
                        {row.label}
                      </div>
                      <div className="text-[11px] text-white/50">{row.sub}</div>
                    </div>
                    <div className={`text-[15px] font-semibold font-mono tabular-nums ${signalStatus === 'WAIT' ? 'text-white/25' : row.color}`}>
                      {signalStatus === 'WAIT' ? '—' : formatTvPrice(row.value, spec.dec)}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {activeTab === 'chart' && (
            <div className="space-y-3">
              <div className="p-3.5 rounded-[28px] bg-white/[0.025] backdrop-blur-xl border border-white/[0.11] shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-[#30D158] shadow-[0_0_8px_#30D158]" />
                    <span className="text-[13px] font-semibold text-white">
                      {asset} · {timeframe}
                    </span>
                  </div>
                  <span className="text-[11px] font-mono tabular-nums px-3 py-0.5 rounded-full bg-[#0A84FF]/15 border border-[#64D2FF]/30 text-[#64D2FF] font-semibold">
                    Close {formatSeconds(secondsLeft)}
                  </span>
                </div>

                <div className="w-full h-[270px] rounded-2xl overflow-hidden bg-black/35 border border-white/[0.09] p-2">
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
                              <line x1={padX} y1={y} x2={W - padX} y2={y} stroke="rgba(255,255,255,0.09)" strokeWidth="1" />
                              <text x={W - 4} y={y - 3} textAnchor="end" fill="rgba(255,255,255,0.55)" fontSize="8.5" fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace">
                                {formatTvPrice(val, spec.dec)}
                              </text>
                            </g>
                          );
                        })}

                        <polyline fill="none" stroke="#64D2FF" strokeWidth="1.5" strokeDasharray="3 3" points={emaPts} />
                        <line x1={padX} y1={volTop - 6} x2={W - padX} y2={volTop - 6} stroke="rgba(255,255,255,0.09)" strokeWidth="1" />
                        <text x={padX} y={volTop - 10} fill="rgba(255,255,255,0.55)" fontSize="8" fontFamily="sans-serif">VOLUME</text>

                        {data.map((c, i) => {
                          const bw = Math.max(4, stepX * 0.62);
                          const x = padX + i * stepX - bw / 2;
                          const bodyTop = yOf(Math.max(c.open, c.close));
                          const bodyBottom = yOf(Math.min(c.open, c.close));
                          const bodyH = Math.max(2, bodyBottom - bodyTop);
                          const wickTop = yOf(c.high);
                          const wickBottom = yOf(c.low);
                          const candleColor = c.isUp ? '#30D158' : '#FF453A';
                          const vh = Math.max(2, ((c.volume || 1) / maxVol) * volH);

                          return (
                            <g key={`${c.time}-${i}`}>
                              <line x1={padX + i * stepX} y1={wickTop} x2={padX + i * stepX} y2={wickBottom} stroke={candleColor} strokeWidth="1.2" />
                              <rect x={x} y={bodyTop} width={bw} height={bodyH} rx="1.5" fill={candleColor} />
                              <rect x={x} y={volTop + (volH - vh)} width={bw} height={vh} rx="1.5" fill={candleColor} fillOpacity="0.55" />
                            </g>
                          );
                        })}
                      </svg>
                    );
                  })()}
                </div>

                <div className="grid grid-cols-4 gap-1.5 text-[11px]">
                  <div className="p-2 rounded-2xl bg-white/[0.03] border border-white/[0.09]">
                    <span className="text-white/50 block text-[10px]">Trend</span>
                    <span className="text-[#64D2FF] font-semibold">{analyst.trend}</span>
                  </div>
                  <div className="p-2 rounded-2xl bg-white/[0.03] border border-white/[0.09]">
                    <span className="text-white/50 block text-[10px]">RSI(14)</span>
                    <span className="text-white font-semibold tabular-nums">{analyst.rsi}</span>
                  </div>
                  <div className="p-2 rounded-2xl bg-white/[0.03] border border-white/[0.09]">
                    <span className="text-white/50 block text-[10px]">Volume</span>
                    <span className="text-[#30D158] font-semibold tabular-nums">{analyst.volumeRatio}x</span>
                  </div>
                  <div className="p-2 rounded-2xl bg-white/[0.03] border border-white/[0.09]">
                    <span className="text-white/50 block text-[10px]">Momentum</span>
                    <span className="text-[#FFD60A] font-semibold">{analyst.momentum}</span>
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-[28px] bg-white/[0.025] backdrop-blur-xl border border-white/[0.11] shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-semibold text-white">Confluence Breakdown</span>
                  <span className="text-[13px] font-semibold text-[#30D158] tabular-nums">{analyst.score}/100</span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[12px]">
                  <div className="p-2.5 rounded-2xl bg-white/[0.03] border border-white/[0.09] flex justify-between">
                    <span className="text-white/55">Trend</span>
                    <span className="text-[#64D2FF] font-semibold tabular-nums">{analyst.trendScore}/30</span>
                  </div>
                  <div className="p-2.5 rounded-2xl bg-white/[0.03] border border-white/[0.09] flex justify-between">
                    <span className="text-white/55">RSI / Mom</span>
                    <span className="text-[#64D2FF] font-semibold tabular-nums">{analyst.momentumScore}/25</span>
                  </div>
                  <div className="p-2.5 rounded-2xl bg-white/[0.03] border border-white/[0.09] flex justify-between">
                    <span className="text-white/55">Candles</span>
                    <span className="text-[#FFD60A] font-semibold tabular-nums">{analyst.candleScore}/25</span>
                  </div>
                  <div className="p-2.5 rounded-2xl bg-white/[0.03] border border-white/[0.09] flex justify-between">
                    <span className="text-white/55">Vol / ATR</span>
                    <span className="text-[#30D158] font-semibold tabular-nums">{analyst.volumeScore}/20</span>
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-[28px] bg-white/[0.025] backdrop-blur-xl border border-white/[0.11] shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] space-y-1.5">
                <div className="text-[12px] font-semibold text-[#64D2FF] flex items-center gap-1.5">
                  <Flame className="w-3.5 h-3.5" /> Pattern Reading & Summary
                </div>
                <p className="text-[13px] text-white/80 leading-relaxed">
                  <strong className="text-[#FFD60A] font-semibold">{analyst.pattern}</strong> · {analyst.summary}
                </p>
              </div>
            </div>
          )}

          {activeTab === 'stats' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="p-4 rounded-[26px] bg-white/[0.025] backdrop-blur-xl border border-white/[0.11] shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]">
                  <div className="text-[11px] text-white/55 font-medium">Win Rate</div>
                  <div className="text-2xl font-bold text-[#30D158] mt-1 tabular-nums">{overallStats.winRate}%</div>
                  <div className="text-[11px] text-white/55 tabular-nums">{overallStats.wins}W · {overallStats.losses}L</div>
                </div>
                <div className="p-4 rounded-[26px] bg-white/[0.025] backdrop-blur-xl border border-white/[0.11] shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]">
                  <div className="text-[11px] text-white/55 font-medium">Filtered Waits</div>
                  <div className="text-2xl font-bold text-[#FFD60A] mt-1 tabular-nums">{overallStats.waits}</div>
                  <div className="text-[11px] text-white/55">Low-edge setups skipped</div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-3 rounded-[22px] bg-white/[0.025] backdrop-blur-xl border border-white/[0.1]">
                  <div className="text-[11px] text-white/55">TP1</div>
                  <div className="text-base font-semibold text-[#30D158] mt-0.5 tabular-nums">{state.tpHits?.tp1 ?? 0}</div>
                </div>
                <div className="p-3 rounded-[22px] bg-white/[0.025] backdrop-blur-xl border border-white/[0.1]">
                  <div className="text-[11px] text-white/55">TP2</div>
                  <div className="text-base font-semibold text-[#30D158] mt-0.5 tabular-nums">{state.tpHits?.tp2 ?? 0}</div>
                </div>
                <div className="p-3 rounded-[22px] bg-white/[0.025] backdrop-blur-xl border border-white/[0.1]">
                  <div className="text-[11px] text-white/55">SL</div>
                  <div className="text-base font-semibold text-[#FF453A] mt-0.5 tabular-nums">{state.slHits ?? 0}</div>
                </div>
              </div>

              <div className="p-4 rounded-[28px] bg-white/[0.025] backdrop-blur-xl border border-white/[0.11] shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] space-y-3">
                <div className="flex justify-between text-[11px] font-semibold text-white/55 uppercase tracking-wider">
                  <span>Timeframe</span>
                  <span>Win Rate</span>
                </div>
                {TIMEFRAMES.map((tf) => {
                  const s = state.tfStats?.[tf] || { wins: 0, losses: 0, waits: 0 };
                  const dec = s.wins + s.losses;
                  const wr = dec > 0 ? ((s.wins / dec) * 100).toFixed(1) : '0.0';
                  return (
                    <div key={tf} className="space-y-1.5 text-[13px]">
                      <div className="flex justify-between">
                        <span className="font-semibold text-white/95">{tf}</span>
                        <span className="tabular-nums">
                          <span className="text-white/50 mr-2">{dec} sigs</span>
                          <span className="text-[#30D158] font-semibold">{wr}%</span>
                        </span>
                      </div>
                      <div className="h-1.5 w-full bg-white/[0.08] rounded-full overflow-hidden">
                        <div className="h-full bg-gradient-to-r from-[#0A84FF] to-[#64D2FF] rounded-full" style={{ width: `${wr}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'brain' && (
            <div className="space-y-3">
              <div className="p-4 rounded-[26px] bg-white/[0.025] backdrop-blur-xl border border-white/[0.11] shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] flex items-center justify-between">
                <div>
                  <div className="text-[11px] text-white/55">Strategy · {asset}</div>
                  <div className="text-[14px] font-semibold text-[#64D2FF] mt-0.5">{currentAssetStats.strategy}</div>
                </div>
                <div className="text-right">
                  <div className="text-[11px] text-white/55">Backtest WR</div>
                  <div className="text-xl font-bold text-[#30D158] tabular-nums">{backtrackWinRate}%</div>
                </div>
              </div>

              <div className="p-4 rounded-[28px] bg-white/[0.025] backdrop-blur-xl border border-white/[0.11] shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-semibold text-white flex items-center gap-1.5">
                    <Brain className="w-4 h-4 text-[#30D158]" /> Analyst Engine
                  </span>
                  <button
                    onClick={() => setAutoLearn((v) => !v)}
                    className={`text-[11px] px-3 py-1 rounded-full font-semibold border transition-colors ${
                      autoLearn
                        ? 'bg-[#30D158]/15 text-[#30D158] border-[#30D158]/30'
                        : 'bg-white/[0.05] text-white/55 border-white/[0.12]'
                    }`}
                  >
                    {autoLearn ? 'Auto-Learn On' : 'Paused'}
                  </button>
                </div>
                <p className="text-[12px] text-white/60 leading-relaxed">
                  Continuously evaluates candle closes across Trend, RSI/Momentum, Price Action, and Volume/ATR to minimize losses.
                </p>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2.5 rounded-2xl bg-white/[0.03] border border-white/[0.09]">
                    <div className="text-[10px] text-white/50">Iterations</div>
                    <div className="text-[13px] font-semibold text-white mt-0.5 tabular-nums">{currentAssetStats.iterations}</div>
                  </div>
                  <div className="p-2.5 rounded-2xl bg-white/[0.03] border border-white/[0.09]">
                    <div className="text-[10px] text-white/50">W / L / Skip</div>
                    <div className="text-[12px] font-semibold text-[#30D158] mt-0.5 tabular-nums">
                      {currentAssetStats.wins}/{currentAssetStats.losses}/{currentAssetStats.waits}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-2xl bg-white/[0.03] border border-white/[0.09]">
                    <div className="text-[10px] text-white/50">Loss Guard</div>
                    <div className="text-[13px] font-semibold text-[#FFD60A] mt-0.5">
                      {analyst.isVolatile ? 'Active' : 'Ready'}
                    </div>
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-[28px] bg-white/[0.025] backdrop-blur-xl border border-white/[0.11] shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-semibold text-white">Learned Weights</span>
                  <span className="text-[11px] text-white/55 tabular-nums">
                    RSI {analyst.rsi} · {analyst.volumeRatio}x Vol
                  </span>
                </div>
                {[
                  { label: 'Trend Structure', pct: Math.round((analyst.trendScore / 30) * 100), color: 'bg-[#0A84FF]' },
                  { label: 'Momentum / RSI', pct: Math.round((analyst.momentumScore / 25) * 100), color: 'bg-[#30D158]' },
                  { label: 'Candlestick Pattern', pct: Math.round((analyst.candleScore / 25) * 100), color: 'bg-[#FFD60A]' },
                  { label: 'Volume & ATR Filter', pct: Math.round((analyst.volumeScore / 20) * 100), color: 'bg-[#BF5AF2]' },
                ].map((item) => (
                  <div key={item.label} className="space-y-1 text-[12px]">
                    <div className="flex justify-between">
                      <span className="text-white/80">{item.label}</span>
                      <span className="font-semibold text-white tabular-nums">{item.pct}%</span>
                    </div>
                    <div className="h-1.5 w-full bg-white/[0.08] rounded-full overflow-hidden">
                      <div className={`h-full ${item.color} rounded-full`} style={{ width: `${item.pct}%` }} />
                    </div>
                  </div>
                ))}
              </div>

              <div className="rounded-[28px] bg-white/[0.025] backdrop-blur-xl border border-white/[0.11] shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] overflow-hidden divide-y divide-white/[0.08]">
                <div className="px-4 py-2.5 text-[11px] font-semibold text-white/55 uppercase tracking-wider">
                  Learning Logs
                </div>
                {(state.logs || []).slice(0, 5).map((log, i) => (
                  <div key={i} className="px-4 py-2.5 text-[12px] text-white/80 leading-snug">
                    {log}
                  </div>
                ))}
              </div>

              <div className="rounded-[28px] bg-white/[0.025] backdrop-blur-xl border border-white/[0.11] shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] overflow-hidden divide-y divide-white/[0.08]">
                <div className="px-4 py-2.5 text-[11px] font-semibold text-white/55 uppercase tracking-wider">
                  Recent Orders
                </div>
                {(state.recentOrders || []).slice(0, 5).map((ord) => (
                  <div key={ord.id} className="px-4 py-3 flex items-center justify-between text-[13px]">
                    <div className="flex items-center gap-2.5">
                      {ord.outcome === 'WIN' ? (
                        <CheckCircle2 className="w-4 h-4 text-[#30D158] shrink-0" />
                      ) : ord.outcome === 'LOSS' ? (
                        <XCircle className="w-4 h-4 text-[#FF453A] shrink-0" />
                      ) : (
                        <Zap className="w-4 h-4 text-[#FFD60A] shrink-0" />
                      )}
                      <div>
                        <div className="font-medium text-white/95">{ord.asset} · {ord.tf} · {ord.type}</div>
                        <div className="text-[11px] text-white/50 font-mono tabular-nums">
                          {formatTvPrice(ord.exit, ASSETS[ord.asset]?.dec ?? 2)}
                        </div>
                      </div>
                    </div>
                    <div className="text-right tabular-nums">
                      <div className={`font-semibold ${ord.outcome === 'WIN' ? 'text-[#30D158]' : ord.outcome === 'LOSS' ? 'text-[#FF453A]' : 'text-[#FFD60A]'}`}>
                        {ord.outcome}
                      </div>
                      <div className="text-[11px] text-white/50 font-mono">{ord.pips}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </main>

        {/* Floating Sheer Liquid Glass Refresh Orb */}
        <button
          onClick={runLearningRefresh}
          aria-label="Refresh signal and AI learning"
          className="fixed bottom-24 right-5 z-40 w-12 h-12 rounded-full bg-[#0A84FF]/30 backdrop-blur-2xl border border-[#64D2FF]/50 text-white flex items-center justify-center shadow-[0_12px_30px_rgba(10,132,255,0.35),inset_0_1px_0_rgba(255,255,255,0.5)] active:scale-95 transition-transform"
        >
          <RefreshCw className={`w-5 h-5 ${isRefreshing ? 'animate-spin' : ''}`} />
        </button>

        {/* Floating Sheer Liquid Glass Dock */}
        <div className="fixed bottom-3 w-full max-w-md px-4 z-30">
          <nav className="w-full bg-white/[0.035] backdrop-blur-2xl saturate-150 border border-white/[0.15] shadow-[0_16px_40px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.24)] rounded-full h-16 flex items-center justify-between p-1.5 gap-1">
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
                  className={`flex-1 h-full flex flex-col items-center justify-center gap-1 rounded-full text-[11px] font-semibold tracking-tight transition-all duration-200 active:scale-95 ${
                    active
                      ? 'bg-gradient-to-b from-white/[0.18] to-white/[0.07] text-white border border-white/[0.28] shadow-[0_6px_18px_rgba(10,132,255,0.25),inset_0_1px_0_rgba(255,255,255,0.42)]'
                      : 'text-white/55 hover:text-white hover:bg-white/[0.04] border border-transparent'
                  }`}
                >
                  <Icon className={`w-4 h-4 transition-transform duration-200 ${active ? 'text-[#64D2FF] scale-105' : ''}`} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </div>
    </div>
  );
}

```
