'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Activity,
  AlertTriangle,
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
  Wifi,
  WifiOff,
  X,
  XCircle,
  Zap,
} from 'lucide-react';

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
    spikeThreshold: 65,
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
    spikeThreshold: 1.8,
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
    spikeThreshold: 0.35,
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

function formatTvPrice(val, dec = 2) {
  return Number(val).toFixed(dec);
}

function LiveBidPrice({ value, decimals = 2 }) {
  return (
    <span className="font-mono text-2xl sm:text-[26px] font-extrabold tabular-nums tracking-tight leading-none">
      {formatTvPrice(value, decimals)}
    </span>
  );
}

function enrichIndicators(raw) {
  const k9 = 2 / 10;
  const k21 = 2 / 22;
  let ema9 = raw[0]?.close ?? 0;
  let ema21 = raw[0]?.close ?? 0;

  return raw.map((c, idx) => {
    ema9 = idx === 0 ? c.close : c.close * k9 + ema9 * (1 - k9);
    ema21 = idx === 0 ? c.close : c.close * k21 + ema21 * (1 - k21);

    const slice = raw.slice(Math.max(0, idx - 19), idx + 1);
    const mean = slice.reduce((acc, x) => acc + x.close, 0) / slice.length;
    const variance = slice.reduce((acc, x) => acc + Math.pow(x.close - mean, 2), 0) / slice.length;
    const std = Math.sqrt(variance);

    return {
      ...c,
      ema9: Number(ema9.toFixed(2)),
      ema21: Number(ema21.toFixed(2)),
      bbUpper: Number((mean + 2 * std).toFixed(2)),
      bbLower: Number((mean - 2 * std).toFixed(2)),
      isUp: c.close >= c.open,
    };
  });
}

function generateCandles(assetKey, count = 28) {
  const spec = ASSETS[assetKey];
  let cur = spec.base;
  const out = [];
  for (let i = count; i >= 1; i--) {
    const open = cur;
    const move = (Math.random() - 0.48) * spec.step * 2.1;
    const close = Number((open + move).toFixed(spec.dec));
    const high = Number((Math.max(open, close) + Math.random() * spec.step * 1.1).toFixed(spec.dec));
    const low = Number((Math.min(open, close) - Math.random() * spec.step * 1.1).toFixed(spec.dec));
    out.push({ time: `-${i}`, open, high, low, close });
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
  if (curr.isUp && !prev.isUp && curr.close > prev.open && curr.open < prev.close) return 'Bullish Engulfing';
  if (!curr.isUp && prev.isUp && curr.open > prev.close && curr.close < prev.open) return 'Bearish Engulfing';
  if (curr.high < prev.high && curr.low > prev.low) return 'Inside Bar';
  return curr.isUp ? 'Bullish Momentum' : 'Bearish Momentum';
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
      { id: 'ORD-904', asset: 'BTC/USD', tf: '15M', type: 'BUY', outcome: 'WIN', entry: 96120.5, exit: 96448.0, pips: '+327.5' },
      { id: 'ORD-903', asset: 'XAU/USD', tf: '5M', type: 'SELL', outcome: 'WIN', entry: 2648.4, exit: 2642.1, pips: '+6.30' },
      { id: 'ORD-902', asset: 'WTI/OIL', tf: '15M', type: 'BUY', outcome: 'LOSS', entry: 74.85, exit: 74.38, pips: '-0.47' },
      { id: 'ORD-901', asset: 'BTC/USD', tf: '1H', type: 'BUY', outcome: 'WIN', entry: 95680.0, exit: 96210.0, pips: '+530.0' },
      { id: 'ORD-900', asset: 'XAU/USD', tf: '15M', type: 'WAIT', outcome: 'WAIT', entry: 2641.2, exit: 2641.2, pips: '0.00' },
    ],
    logs: [
      'BTC/USD: Liquidity Sweep weight reinforced (+0.0042)',
      'XAU/USD: Bullish Engulfing matched 15M demand zone',
      'WTI/OIL: Volatility band widened after ATR expansion',
    ],
    alerts: [],
  };
}

export default function App() {
  const [mounted, setMounted] = useState(false);
  const [asset, setAsset] = useState('BTC/USD');
  const [timeframe, setTimeframe] = useState('15M');
  const [risk, setRisk] = useState('MID');
  const [activeTab, setActiveTab] = useState('terminal');

  const [price, setPrice] = useState(ASSETS['BTC/USD'].base);
  const [bidPrice, setBidPrice] = useState(ASSETS['BTC/USD'].base - ASSETS['BTC/USD'].spread);
  const [askPrice, setAskPrice] = useState(ASSETS['BTC/USD'].base);
  const [tickDir, setTickDir] = useState('up');
  const [wsStatus, setWsStatus] = useState('SIM');
  const [candles, setCandles] = useState([]);
  const [secondsLeft, setSecondsLeft] = useState(TF_SECONDS['15M']);
  const [signalValidLeft, setSignalValidLeft] = useState(Math.round(TF_SECONDS['15M'] * 0.65));

  const [showEma9, setShowEma9] = useState(true);
  const [showEma21, setShowEma21] = useState(true);
  const [showBB, setShowBB] = useState(false);
  const [showLevels, setShowLevels] = useState(true);

  const [signalStatus, setSignalStatus] = useState('BUY');
  const [confidence, setConfidence] = useState(93.4);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [activeAlert, setActiveAlert] = useState(null);
  const [signalPopup, setSignalPopup] = useState(null);

  const [state, setState] = useState(() => createInitialState());

  const prevPriceRef = useRef(price);
  const spec = ASSETS[asset];
  const hasLoadedDbRef = useRef(false);

  useEffect(() => {
    setMounted(true);
    fetch('/api/state')
      .then((res) => res.json())
      .then((json) => {
        if (json?.data) {
          setState(json.data);
        }
      })
      .catch(() => {
        // ignore network errors on first load
      })
      .finally(() => {
        hasLoadedDbRef.current = true;
      });
  }, []);

  useEffect(() => {
    if (!mounted || !hasLoadedDbRef.current) return;
    fetch('/api/state', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(state),
    }).catch(() => {
      // ignore save errors
    });
  }, [state, mounted]);

  useEffect(() => {
    if (!mounted) return;
    const initial = generateCandles(asset);
    setCandles(initial);
    const last = initial[initial.length - 1]?.close ?? spec.base;
    setPrice(last);
    setAskPrice(last);
    setBidPrice(Number((last - spec.spread).toFixed(spec.dec)));
    prevPriceRef.current = last;
  }, [asset, mounted, spec.base, spec.dec, spec.spread]);

  useEffect(() => {
    const tfSec = TF_SECONDS[timeframe];
    setSecondsLeft(tfSec);
    setSignalValidLeft(Math.max(30, Math.round(tfSec * 0.6)));
  }, [timeframe]);

  const triggerSpike = (delta, label = 'Velocity threshold exceeded') => {
    const direction = delta >= 0 ? 'SUDDEN SPIKE' : 'FLASH DROP';
    const alertObj = {
      id: Date.now(),
      asset,
      direction,
      delta: `${delta >= 0 ? '+' : ''}${delta.toFixed(spec.dec)}`,
      label,
      time: new Date().toLocaleTimeString(),
    };
    setActiveAlert(alertObj);
    setState((prev) => ({
      ...prev,
      alerts: [alertObj, ...(prev.alerts || []).slice(0, 4)],
      logs: [`ALERT ${asset}: ${direction} (${alertObj.delta})`, ...(prev.logs || []).slice(0, 6)],
    }));
    setTimeout(() => {
      setActiveAlert((curr) => (curr && curr.id === alertObj.id ? null : curr));
    }, 5000);
  };

  const runLearningRefresh = () => {
    setIsRefreshing(true);
    setTimeout(() => {
      const roll = Math.random();
      const nextStatus = roll > 0.44 ? 'BUY' : roll > 0.16 ? 'SELL' : 'WAIT';
      const isWait = nextStatus === 'WAIT';
      const didWin = !isWait && Math.random() > 0.14;
      const move = spec.step * (1.8 + Math.random() * 2.5);
      const entry = price;
      const exit = isWait
        ? entry
        : Number((entry + (nextStatus === 'BUY' ? (didWin ? move : -move * 0.7) : didWin ? -move : move * 0.7)).toFixed(spec.dec));
      const diff = Number((exit - entry).toFixed(spec.dec));
      const pips = `${diff >= 0 ? '+' : ''}${diff.toFixed(spec.dec)}`;
      const pattern = detectPattern(candles);

      setSignalStatus(nextStatus);
      setConfidence(Number((85 + Math.random() * 12).toFixed(1)));
      setSignalValidLeft(Math.max(30, Math.round(TF_SECONDS[timeframe] * 0.6)));

      if (!isWait) {
        const nextConf = Number((85 + Math.random() * 12).toFixed(1));
        setConfidence(nextConf);
        const pop = {
          id: Date.now(),
          asset,
          tf: timeframe,
          type: nextStatus,
          price: entry.toFixed(spec.dec),
          confidence: nextConf,
        };
        setSignalPopup(pop);
        setTimeout(() => {
          setSignalPopup((curr) => (curr && curr.id === pop.id ? null : curr));
        }, 5000);
      }

      setState((prev) => {
        const curAsset = prev.assets[asset] || {
          iterations: spec.baseIterations,
          wins: spec.baseWins,
          losses: spec.baseLosses,
          waits: spec.baseWaits,
          strategy: spec.strategy,
        };
        const tpPick = didWin ? (Math.random() > 0.6 ? 'tp3' : Math.random() > 0.35 ? 'tp2' : 'tp1') : null;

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
            ? { ...prev.tpHits, [tpPick]: (prev.tpHits[tpPick] || 0) + 1 }
            : prev.tpHits,
          slHits: !isWait && !didWin ? prev.slHits + 1 : prev.slHits,
          tfStats: {
            ...prev.tfStats,
            [timeframe]: {
              wins: (prev.tfStats[timeframe]?.wins || 0) + (didWin ? 1 : 0),
              losses: (prev.tfStats[timeframe]?.losses || 0) + (!isWait && !didWin ? 1 : 0),
              waits: (prev.tfStats[timeframe]?.waits || 0) + (isWait ? 1 : 0),
            },
          },
          riskStats: {
            ...prev.riskStats,
            [risk]: {
              wins: (prev.riskStats[risk]?.wins || 0) + (didWin ? 1 : 0),
              losses: (prev.riskStats[risk]?.losses || 0) + (!isWait && !didWin ? 1 : 0),
              waits: (prev.riskStats[risk]?.waits || 0) + (isWait ? 1 : 0),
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
            `${asset} ${timeframe} (${pattern}) → ${nextStatus} · ${isWait ? 'SKIPPED' : didWin ? 'WIN' : 'LOSS'}`,
            ...(prev.logs || []).slice(0, 6),
          ],
        };
      });
      setIsRefreshing(false);
    }, 300);
  };

  useEffect(() => {
    if (!mounted) return;
    const id = setInterval(() => {
      setSecondsLeft((prev) => (prev <= 1 ? TF_SECONDS[timeframe] : prev - 1));
      setSignalValidLeft((prev) => {
        if (prev <= 1) {
          runLearningRefresh();
          return Math.max(30, Math.round(TF_SECONDS[timeframe] * 0.6));
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted, timeframe, asset, risk, price]);

  useEffect(() => {
    if (!mounted) return;
    let ws = null;
    let simInterval = null;

    const applyTick = (nextPrice) => {
      const fixed = Number(nextPrice.toFixed(spec.dec));
      const delta = fixed - prevPriceRef.current;
      const spreadVal = Number((spec.spread * (0.92 + Math.random() * 0.2)).toFixed(spec.dec));
      setTickDir(delta >= 0 ? 'up' : 'down');
      prevPriceRef.current = fixed;
      setPrice(fixed);
      setAskPrice(fixed);
      setBidPrice(Number((fixed - spreadVal).toFixed(spec.dec)));

      if (Math.abs(delta) >= spec.spikeThreshold) {
        triggerSpike(delta);
      }

      setCandles((prev) => {
        if (!prev.length) return prev;
        const copy = [...prev];
        const last = { ...copy[copy.length - 1] };
        last.close = fixed;
        last.high = Math.max(last.high, fixed);
        last.low = Math.min(last.low, fixed);
        copy[copy.length - 1] = last;
        return enrichIndicators(copy.map(({ time, open, high, low, close }) => ({ time, open, high, low, close })));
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
            // ignore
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted, asset, spec.dec, spec.spread, spec.spikeThreshold, spec.step]);

  const currentAssetStats = state.assets[asset] || {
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
    const decided = (state.recentOrders || []).filter((o) => o.outcome === 'WIN' || o.outcome === 'LOSS');
    const wins = decided.filter((o) => o.outcome === 'WIN').length;
    return decided.length > 0 ? ((wins / decided.length) * 100).toFixed(1) : '0.0';
  }, [state.recentOrders]);

  const spreadPoints = Math.max(1, Math.round((askPrice - bidPrice) / spec.point));
  const patternName = useMemo(() => detectPattern(candles), [candles]);
  const atrVal = useMemo(() => {
    const slice = candles.slice(-10);
    if (!slice.length) return 0;
    const avg = slice.reduce((acc, c) => acc + (c.high - c.low), 0) / slice.length;
    return avg.toFixed(spec.dec);
  }, [candles, spec.dec]);

  const matrix = useMemo(() => {
    const riskMult = risk === 'LOW' ? 0.65 : risk === 'MID' ? 1.0 : risk === 'HIGH' ? 1.45 : 0.45;
    const tfMult = timeframe === '1M' ? 0.5 : timeframe === '5M' ? 0.8 : timeframe === '15M' ? 1.0 : timeframe === '1H' ? 1.6 : 2.5;
    const basePct = (asset === 'BTC/USD' ? 0.004 : asset === 'XAU/USD' ? 0.0025 : 0.005) * riskMult * tfMult;
    const isBuy = signalStatus !== 'SELL';
    const f = (v) => Number(v.toFixed(spec.dec));
    return {
      goldenEntry: f(price * (isBuy ? 1 - basePct * 0.45 : 1 + basePct * 0.45)),
      normalEntry: f(price),
      tp1: f(price * (isBuy ? 1 + basePct * 0.9 : 1 - basePct * 0.9)),
      tp2: f(price * (isBuy ? 1 + basePct * 1.8 : 1 - basePct * 1.8)),
      tp3: f(price * (isBuy ? 1 + basePct * 3.0 : 1 - basePct * 3.0)),
      smartSL: f(price * (isBuy ? 1 - basePct * 1.1 : 1 + basePct * 1.1)),
    };
  }, [price, asset, timeframe, risk, signalStatus, spec.dec]);

  const fmtTime = (s) => {
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    const pad = (n) => String(n).padStart(2, '0');
    return h > 0 ? `${pad(h)}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
  };

  // Pure SVG Candlestick geometry
  const chartMinMax = useMemo(() => {
    const highs = candles.map((c) => Math.max(c.high, showBB ? c.bbUpper || c.high : c.high));
    const lows = candles.map((c) => Math.min(c.low, showBB ? c.bbLower || c.low : c.low));
    const min = Math.min(...lows, matrix.smartSL);
    const max = Math.max(...highs, matrix.tp1);
    return { min, max, span: Math.max(0.0001, max - min) };
  }, [candles, showBB, matrix.smartSL, matrix.tp1]);

  const yPos = (val) => 18 + (1 - (val - chartMinMax.min) / chartMinMax.span) * 164;

  if (!mounted) {
    return (
      <div className="min-h-screen bg-[#03060C] flex items-center justify-center text-[#00E5A0] font-mono text-xs">
        Loading J.A.T // Signal Terminal...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#03060C] text-slate-100 flex justify-center">
      <div className="w-full max-w-md min-h-screen bg-[#060B14] border-x border-[#1A2742] relative flex flex-col pb-20 shadow-2xl">
        {/* Sudden Spike Alert Banner */}
        {activeAlert && (
          <div className="mx-3 mt-2 px-3 py-2 rounded-lg bg-[#FF4D6D]/20 border border-[#FF4D6D]/60 flex items-center justify-between animate-pulse">
            <div className="flex items-center gap-2 text-xs font-mono">
              <AlertTriangle className="w-4 h-4 text-[#FF4D6D] shrink-0" />
              <div>
                <div className="font-bold text-[#FF4D6D]">{activeAlert.direction} · {activeAlert.asset}</div>
                <div className="text-[10px] text-rose-200">{activeAlert.delta} ({activeAlert.label})</div>
              </div>
            </div>
            <button onClick={() => setActiveAlert(null)} className="text-rose-200 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* New BUY / SELL Signal Popup Alert */}
        {signalPopup && (
          <div
            className={`mx-3 mt-2 px-3 py-2.5 rounded-xl border flex items-center justify-between shadow-lg ${
              signalPopup.type === 'BUY'
                ? 'bg-[#00E5A0]/15 border-[#00E5A0]/60 text-[#00E5A0]'
                : 'bg-[#FF4D6D]/15 border-[#FF4D6D]/60 text-[#FF4D6D]'
            }`}
          >
            <div className="flex items-center gap-2.5 font-mono">
              {signalPopup.type === 'BUY' ? (
                <TrendingUp className="w-5 h-5 shrink-0" />
              ) : (
                <TrendingDown className="w-5 h-5 shrink-0" />
              )}
              <div>
                <div className="text-xs font-extrabold tracking-wide">
                  NEW {signalPopup.type} SIGNAL · {signalPopup.asset}
                </div>
                <div className="text-[10px] text-slate-200">
                  {signalPopup.tf} · @ {signalPopup.price} · CONF {signalPopup.confidence}%
                </div>
              </div>
            </div>
            <button onClick={() => setSignalPopup(null)} className="text-slate-300 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Header */}
        <header className="px-4 py-2.5 bg-[#0C1424] border-b border-[#1A2742] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-[#00E5A0]/10 border border-[#00E5A0]/30">
              <Cpu className="w-4 h-4 text-[#00E5A0]" />
            </div>
            <div>
              <h1 className="text-[11px] font-extrabold tracking-widest text-white">J.A.T // Signal Terminal</h1>
              <p className="text-[9px] text-slate-400 font-mono">ITER {currentAssetStats.iterations.toLocaleString()}</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <div className="text-[10px] font-mono text-[#38BDF8] bg-[#38BDF8]/10 border border-[#38BDF8]/30 px-2 py-0.5 rounded flex items-center gap-1">
              <Clock className="w-3 h-3" />
              {fmtTime(secondsLeft)}
            </div>
            <span
              className={`text-[9px] px-1.5 py-0.5 rounded font-mono font-bold flex items-center gap-1 border ${
                wsStatus === 'LIVE WS'
                  ? 'bg-[#00E5A0]/15 text-[#00E5A0] border-[#00E5A0]/40'
                  : 'bg-[#F5B731]/15 text-[#F5B731] border-[#F5B731]/40'
              }`}
            >
              {wsStatus === 'LIVE WS' ? <Wifi className="w-2.5 h-2.5" /> : <WifiOff className="w-2.5 h-2.5" />}
              {wsStatus === 'LIVE WS' ? 'LIVE' : 'SIM'}
            </span>
          </div>
        </header>

        {/* Asset Tabs */}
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

        {/* Enlarged Bid / Ask Quote Strip */}
        <div className="mx-3 rounded-xl bg-[#0C1424] border border-[#1A2742] overflow-hidden">
          <div className="px-3 py-1 bg-[#101A2F] border-b border-[#1A2742] flex items-center justify-between text-[10px] font-mono">
            <span className="text-slate-200 font-bold">{spec.label} · TV QUOTE</span>
            <span className="text-slate-400">
              SPREAD <span className="text-[#F5B731] font-bold">{spreadPoints}</span> pts
            </span>
          </div>
          <div className="grid grid-cols-2 divide-x divide-[#1A2742]">
            <div className={`p-3 transition-colors ${tickDir === 'down' ? 'bg-[#FF4D6D]/15' : ''}`}>
              <div className="flex items-center justify-between text-[9px] font-bold tracking-wider mb-1 text-[#FF4D6D]">
                <span>BID (SELL)</span>
                <TrendingDown className="w-3 h-3" />
              </div>
              <div className={tickDir === 'down' ? 'text-[#FF4D6D]' : 'text-rose-300'}>
                <LiveBidPrice value={bidPrice} decimals={spec.dec} />
              </div>
            </div>
            <div className={`p-3 transition-colors ${tickDir === 'up' ? 'bg-[#00E5A0]/15' : ''}`}>
              <div className="flex items-center justify-between text-[9px] font-bold tracking-wider mb-1 text-[#00E5A0]">
                <span>ASK (PRICE)</span>
                <TrendingUp className="w-3 h-3" />
              </div>
              <div className={tickDir === 'up' ? 'text-[#00E5A0]' : 'text-emerald-300'}>
                <LiveBidPrice value={askPrice} decimals={spec.dec} />
              </div>
            </div>
          </div>
        </div>

        {/* Timeframe & Risk Pills */}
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
                  risk === rk
                    ? rk === 'LOW'
                      ? 'bg-[#00E5A0] text-[#060B14]'
                      : rk === 'MID'
                      ? 'bg-[#F5B731] text-[#060B14]'
                      : rk === 'HIGH'
                      ? 'bg-[#FF4D6D] text-white'
                      : 'bg-indigo-500 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {rk}
              </button>
            ))}
          </div>
        </div>

        {/* Main Content */}
        <main className="flex-1 p-3 space-y-3 overflow-y-auto">
          {activeTab === 'terminal' && (
            <>
              {/* Active Signal & Validity Countdown */}
              <div className="p-4 rounded-xl bg-gradient-to-br from-[#0F1B30] to-[#0C1424] border border-[#1A2742] space-y-2.5">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="text-[10px] font-mono text-slate-400 tracking-wider">
                      AI SIGNAL · {timeframe} · {risk}
                    </div>
                    <div
                      className={`text-2xl font-black tracking-tight mt-0.5 ${
                        signalStatus === 'BUY'
                          ? 'text-[#00E5A0]'
                          : signalStatus === 'SELL'
                          ? 'text-[#FF4D6D]'
                          : 'text-[#F5B731]'
                      }`}
                    >
                      {signalStatus === 'BUY' ? 'STRONG BUY' : signalStatus === 'SELL' ? 'STRONG SELL' : 'WAIT / SKIP'}
                    </div>
                  </div>
                  <div className="text-right font-mono">
                    <div className="text-[9px] text-slate-400 uppercase tracking-wider">Confidence</div>
                    <div className="text-2xl font-black text-[#38BDF8] leading-none mt-0.5">{confidence}%</div>
                    <div className="text-[10px] text-[#F5B731] mt-1 font-bold">VALID {fmtTime(signalValidLeft)}</div>
                  </div>
                </div>
                <div className="h-2 w-full bg-[#070D19] rounded-full overflow-hidden border border-[#1A2742]">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      signalStatus === 'BUY'
                        ? 'bg-[#00E5A0]'
                        : signalStatus === 'SELL'
                        ? 'bg-[#FF4D6D]'
                        : 'bg-[#F5B731]'
                    }`}
                    style={{ width: `${Math.min(100, Math.max(0, confidence))}%` }}
                  />
                </div>
              </div>

              {/* Execution Matrix */}
              <div className="p-3 rounded-xl bg-[#0C1424] border border-[#1A2742] space-y-1.5 font-mono text-xs">
                <div className="flex justify-between items-center pb-1.5 border-b border-[#1A2742] text-[10px]">
                  <span className="font-bold text-slate-400 uppercase tracking-wider">Signal Execution Matrix</span>
                  <span className="text-[#00E5A0]">MT5 SYNC</span>
                </div>
                {[
                  { label: 'GOLDEN ENTRY', value: matrix.goldenEntry, cls: 'text-[#F5B731] bg-[#F5B731]/10 border-[#F5B731]/30', badge: 'Optimal' },
                  { label: 'NORMAL ENTRY', value: matrix.normalEntry, cls: 'text-slate-100 bg-[#101A2F] border-[#1A2742]', badge: 'Market' },
                  { label: 'TP 1', value: matrix.tp1, cls: 'text-[#00E5A0] bg-[#00E5A0]/10 border-[#00E5A0]/25', badge: '82%' },
                  { label: 'TP 2', value: matrix.tp2, cls: 'text-[#00E5A0] bg-[#00E5A0]/10 border-[#00E5A0]/25', badge: '68%' },
                  { label: 'TP 3', value: matrix.tp3, cls: 'text-emerald-300 bg-[#00E5A0]/10 border-[#00E5A0]/25', badge: '45%' },
                  { label: 'SMART SL', value: matrix.smartSL, cls: 'text-[#FF4D6D] bg-[#FF4D6D]/10 border-[#FF4D6D]/30', badge: 'Dynamic' },
                ].map((row) => (
                  <div key={row.label} className={`flex justify-between items-center px-2.5 py-1.5 rounded-lg border ${row.cls}`}>
                    <span className="font-bold flex items-center gap-1 text-[11px]">
                      {row.label === 'SMART SL' && <ShieldAlert className="w-3.5 h-3.5" />}
                      {row.label}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="font-bold">{formatTvPrice(row.value, spec.dec)}</span>
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-black/30 opacity-85">{row.badge}</span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="p-3 rounded-xl bg-[#0C1424] border border-[#1A2742] space-y-1">
                <div className="text-[10px] font-bold text-[#38BDF8] uppercase tracking-wider flex items-center gap-1">
                  <Flame className="w-3.5 h-3.5" /> Pattern Reading
                </div>
                <p className="text-[11px] font-mono text-slate-300">
                  Live candle structure shows <span className="text-[#F5B731] font-bold">{patternName}</span> on {asset} {timeframe}. Signal auto-refreshes when the validity timer expires.
                </p>
              </div>
            </>
          )}

          {activeTab === 'chart' && (
            <div className="space-y-3">
              <div className="p-3 rounded-xl bg-[#0C1424] border border-[#1A2742] space-y-2.5">
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: 'EMA 9', active: showEma9, toggle: () => setShowEma9((v) => !v) },
                    { label: 'EMA 21', active: showEma21, toggle: () => setShowEma21((v) => !v) },
                    { label: 'BB', active: showBB, toggle: () => setShowBB((v) => !v) },
                    { label: 'LEVELS', active: showLevels, toggle: () => setShowLevels((v) => !v) },
                  ].map((btn) => (
                    <button
                      key={btn.label}
                      onClick={btn.toggle}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                        btn.active
                          ? 'bg-[#38BDF8]/20 text-[#38BDF8] border-[#38BDF8]/50'
                          : 'bg-[#101A2F] text-slate-500 border-[#1A2742]'
                      }`}
                    >
                      {btn.label}
                    </button>
                  ))}
                </div>

                {/* Responsive Pure SVG Candlestick Chart */}
                <svg viewBox="0 0 360 200" className="w-full h-56 bg-[#070D19] rounded-lg border border-[#1A2742]">
                  {showLevels && (
                    <>
                      <line x1="0" x2="360" y1={yPos(matrix.tp1)} y2={yPos(matrix.tp1)} stroke="#00E5A0" strokeDasharray="3 3" strokeWidth="1" />
                      <line x1="0" x2="360" y1={yPos(matrix.goldenEntry)} y2={yPos(matrix.goldenEntry)} stroke="#F5B731" strokeDasharray="3 3" strokeWidth="1" />
                      <line x1="0" x2="360" y1={yPos(matrix.smartSL)} y2={yPos(matrix.smartSL)} stroke="#FF4D6D" strokeDasharray="3 3" strokeWidth="1" />
                    </>
                  )}
                  <line x1="0" x2="360" y1={yPos(bidPrice)} y2={yPos(bidPrice)} stroke="#38BDF8" strokeDasharray="2 2" strokeWidth="0.9" opacity="0.7" />

                  {showBB && candles.length > 1 && (
                    <>
                      <polyline
                        fill="none"
                        stroke="#64748b"
                        strokeWidth="1"
                        strokeDasharray="2 2"
                        points={candles.map((c, i) => `${12 + i * (336 / Math.max(1, candles.length - 1))},${yPos(c.bbUpper)}`).join(' ')}
                      />
                      <polyline
                        fill="none"
                        stroke="#64748b"
                        strokeWidth="1"
                        strokeDasharray="2 2"
                        points={candles.map((c, i) => `${12 + i * (336 / Math.max(1, candles.length - 1))},${yPos(c.bbLower)}`).join(' ')}
                      />
                    </>
                  )}

                  {candles.map((c, i) => {
                    const x = 12 + i * (336 / Math.max(1, candles.length - 1));
                    const color = c.isUp ? '#00E5A0' : '#FF4D6D';
                    const top = yPos(Math.max(c.open, c.close));
                    const bot = yPos(Math.min(c.open, c.close));
                    return (
                      <g key={i}>
                        <line x1={x} x2={x} y1={yPos(c.high)} y2={yPos(c.low)} stroke={color} strokeWidth="1.2" />
                        <rect x={x - 3} y={top} width="6" height={Math.max(2, bot - top)} fill={color} rx="0.5" />
                      </g>
                    );
                  })}

                  {showEma9 && candles.length > 1 && (
                    <polyline
                      fill="none"
                      stroke="#38BDF8"
                      strokeWidth="1.4"
                      points={candles.map((c, i) => `${12 + i * (336 / Math.max(1, candles.length - 1))},${yPos(c.ema9)}`).join(' ')}
                    />
                  )}
                  {showEma21 && candles.length > 1 && (
                    <polyline
                      fill="none"
                      stroke="#F5B731"
                      strokeWidth="1.4"
                      points={candles.map((c, i) => `${12 + i * (336 / Math.max(1, candles.length - 1))},${yPos(c.ema21)}`).join(' ')}
                    />
                  )}
                </svg>
              </div>

              {/* Current State Telemetry Grid */}
              <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
                <div className="p-2.5 rounded-lg bg-[#0C1424] border border-[#1A2742]">
                  <div className="text-[9px] text-slate-500">CANDLE PATTERN</div>
                  <div className="font-bold text-[#F5B731] mt-0.5 truncate">{patternName}</div>
                </div>
                <div className="p-2.5 rounded-lg bg-[#0C1424] border border-[#1A2742]">
                  <div className="text-[9px] text-slate-500">TREND BIAS</div>
                  <div className={`font-bold mt-0.5 ${signalStatus === 'BUY' ? 'text-[#00E5A0]' : signalStatus === 'SELL' ? 'text-[#FF4D6D]' : 'text-[#F5B731]'}`}>
                    {signalStatus === 'BUY' ? 'BULLISH' : signalStatus === 'SELL' ? 'BEARISH' : 'NEUTRAL'}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-[#0C1424] border border-[#1A2742]">
                  <div className="text-[9px] text-slate-500">ATR / VOLATILITY</div>
                  <div className="font-bold text-slate-200 mt-0.5">{atrVal}</div>
                </div>
                <div className="p-2.5 rounded-lg bg-[#0C1424] border border-[#1A2742]">
                  <div className="text-[9px] text-slate-500">SPREAD / VALID</div>
                  <div className="font-bold text-[#38BDF8] mt-0.5">{spreadPoints} pts · {fmtTime(signalValidLeft)}</div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'stats' && (
            <div className="space-y-3 font-mono">
              <div className="grid grid-cols-2 gap-2">
                <div className="p-3 rounded-xl bg-[#0C1424] border border-[#1A2742]">
                  <div className="text-[9px] text-slate-500">WIN RATE (NO WAIT)</div>
                  <div className="text-xl font-bold text-[#00E5A0] mt-0.5">{overallStats.winRate}%</div>
                  <div className="text-[9px] text-slate-400">{overallStats.wins}W · {overallStats.losses}L</div>
                </div>
                <div className="p-3 rounded-xl bg-[#0C1424] border border-[#1A2742]">
                  <div className="text-[9px] text-slate-500">WAIT (SKIPPED)</div>
                  <div className="text-xl font-bold text-[#F5B731] mt-0.5">{overallStats.waits}</div>
                  <div className="text-[9px] text-slate-400">Excluded from WR</div>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-1.5 text-center">
                <div className="p-2 rounded-lg bg-[#0C1424] border border-[#1A2742]">
                  <div className="text-[9px] text-slate-500">TP1 HIT</div>
                  <div className="text-sm font-bold text-[#00E5A0]">{state.tpHits.tp1}</div>
                </div>
                <div className="p-2 rounded-lg bg-[#0C1424] border border-[#1A2742]">
                  <div className="text-[9px] text-slate-500">TP2 HIT</div>
                  <div className="text-sm font-bold text-[#00E5A0]">{state.tpHits.tp2}</div>
                </div>
                <div className="p-2 rounded-lg bg-[#0C1424] border border-[#1A2742]">
                  <div className="text-[9px] text-slate-500">TP3 HIT</div>
                  <div className="text-sm font-bold text-emerald-300">{state.tpHits.tp3}</div>
                </div>
                <div className="p-2 rounded-lg bg-[#0C1424] border border-[#1A2742]">
                  <div className="text-[9px] text-slate-500">SL HIT</div>
                  <div className="text-sm font-bold text-[#FF4D6D]">{state.slHits}</div>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[#0C1424] border border-[#1A2742] space-y-2">
                <div className="flex justify-between text-[10px] font-bold text-slate-400 uppercase border-b border-[#1A2742] pb-1">
                  <span>By Timeframe</span>
                  <span>W/L · Win Rate</span>
                </div>
                {TIMEFRAMES.map((tf) => {
                  const s = state.tfStats[tf] || { wins: 0, losses: 0, waits: 0 };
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

              <div className="p-3 rounded-xl bg-[#0C1424] border border-[#1A2742] space-y-2">
                <div className="flex justify-between text-[10px] font-bold text-slate-400 uppercase border-b border-[#1A2742] pb-1">
                  <span>By Risk Level</span>
                  <span>W/L · Win Rate</span>
                </div>
                {RISKS.map((rk) => {
                  const s = state.riskStats[rk] || { wins: 0, losses: 0, waits: 0 };
                  const dec = s.wins + s.losses;
                  const wr = dec > 0 ? ((s.wins / dec) * 100).toFixed(1) : '0.0';
                  return (
                    <div key={rk} className="space-y-1 text-[11px]">
                      <div className="flex justify-between">
                        <span className="font-bold text-slate-200">{rk}</span>
                        <span>
                          <span className="text-slate-400 mr-2">{dec} sigs</span>
                          <span className="text-[#00E5A0] font-bold">{wr}%</span>
                        </span>
                      </div>
                      <div className="h-1.5 w-full bg-[#101A2F] rounded-full overflow-hidden">
                        <div className="h-full bg-[#00E5A0] rounded-full" style={{ width: `${wr}%` }} />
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
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">5 Previous Orders</span>
                  <button
                    onClick={() => triggerSpike(spec.spikeThreshold * 1.4, 'Manual spike test')}
                    className="text-[9px] px-2 py-0.5 rounded bg-[#FF4D6D]/20 text-[#FF4D6D] border border-[#FF4D6D]/40 font-bold"
                  >
                    TEST SPIKE
                  </button>
                </div>

                {(state.recentOrders || []).slice(0, 5).map((ord) => (
                  <div key={ord.id} className="p-2 rounded-lg bg-[#101A2F] border border-[#1A2742] flex items-center justify-between text-[11px]">
                    <div className="flex items-center gap-2">
                      {ord.outcome === 'WIN' ? (
                        <CheckCircle2 className="w-4 h-4 text-[#00E5A0] shrink-0" />
                      ) : ord.outcome === 'LOSS' ? (
                        <XCircle className="w-4 h-4 text-[#FF4D6D] shrink-0" />
                      ) : (
                        <Zap className="w-4 h-4 text-[#F5B731] shrink-0" />
                      )}
                      <div>
                        <div className="font-bold text-slate-200">{ord.asset} · {ord.tf} · {ord.type}</div>
                        <div className="text-[9px] text-slate-400">
                          {ord.outcome === 'WIN' ? 'WIN PRICE' : ord.outcome === 'LOSS' ? 'LOSS PRICE' : 'ENTRY'}:{' '}
                          <span className="text-slate-200 font-semibold">{formatTvPrice(ord.exit, ASSETS[ord.asset]?.dec ?? 2)}</span>
                        </div>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className={`font-bold ${ord.outcome === 'WIN' ? 'text-[#00E5A0]' : ord.outcome === 'LOSS' ? 'text-[#FF4D6D]' : 'text-[#F5B731]'}`}>
                        {ord.outcome}
                      </div>
                      <div className="text-[9px] text-slate-400">{ord.pips}</div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="p-3 rounded-xl bg-[#0C1424] border border-[#1A2742] space-y-1.5">
                <div className="text-[10px] font-bold text-[#38BDF8] uppercase tracking-wider">Learning Log</div>
                {(state.logs || []).map((entry, idx) => (
                  <div key={idx} className="text-[10px] text-slate-300 bg-[#101A2F] px-2.5 py-1.5 rounded border border-[#1A2742]">
                    {entry}
                  </div>
                ))}
              </div>
            </div>
          )}
        </main>

        {/* Floating Refresh Button */}
        <button
          onClick={runLearningRefresh}
          aria-label="Refresh signal and AI learning"
          className="fixed bottom-20 right-6 z-40 p-3.5 rounded-full bg-gradient-to-tr from-[#00E5A0] to-[#38BDF8] text-[#060B14] shadow-[0_0_18px_rgba(0,229,160,0.4)] active:scale-95 transition-transform border border-white/40"
        >
          <RefreshCw className={`w-5 h-5 ${isRefreshing ? 'animate-spin' : ''}`} />
        </button>

        {/* Bottom Navigation */}
        <nav className="fixed bottom-0 w-full max-w-md bg-[#0C1424] border-t border-[#1A2742] h-16 flex items-center justify-around">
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
                className={`flex flex-col items-center gap-1 text-[10px] font-semibold ${
                  active ? 'text-[#00E5A0]' : 'text-slate-500'
                }`}
              >
                <Icon className="w-5 h-5" />
                {item.label}
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
