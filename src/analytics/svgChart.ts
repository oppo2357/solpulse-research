import type { OhlcvBar, SolanaPoolSnapshot } from '../types.js';

function escXml(s: string): string {
  return String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function fmtCompactUsd(n: number): string {
  if (!Number.isFinite(n)) return '$0';
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  return `$${n.toFixed(0)}`;
}

function fmtPrice(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '$0.00';
  if (n >= 100) return `$${n.toFixed(2)}`;
  if (n >= 1) return `$${n.toFixed(4)}`;
  if (n >= 0.001) return `$${n.toFixed(5)}`;
  return `$${n.toExponential(2)}`;
}

/**
 * Renders a crisp, self-contained, embeddable SVG chart card for Substack/Mirror/blogs/GitHub READMEs.
 * Always updates live when served via `/embed/chart.svg?pool=<address>&theme=editorial|ink`.
 */
export function renderEmbeddablePoolSvg(input: {
  pool: SolanaPoolSnapshot;
  bars: OhlcvBar[];
  theme?: 'editorial' | 'ink';
  windowLabel?: string;
}): string {
  const { pool, bars } = input;
  const dark = input.theme === 'ink';
  const windowLabel = input.windowLabel ?? '7D HOURLY';

  const W = 680;
  const H = 310;
  const bg = dark ? '#11161d' : '#faf8f5';
  const cardBg = dark ? '#18202a' : '#ffffff';
  const border = dark ? '#2a3544' : '#ded9cf';
  const ink = dark ? '#eef2f6' : '#141414';
  const muted = dark ? '#8b99ac' : '#66635c';
  const upCol = dark ? '#10b981' : '#157f57';
  const downCol = dark ? '#ef4444' : '#9b2226';
  const accent = dark ? '#38bdf8' : '#1d3557';

  const closes = bars.map((b) => b.close);
  const firstPx = closes[0] ?? pool.basePriceUsd;
  const lastPx = closes[closes.length - 1] ?? pool.basePriceUsd;
  const periodChangePct = firstPx > 0 ? ((lastPx - firstPx) / firstPx) * 100 : pool.priceChange24hPct;
  const lineCol = periodChangePct >= 0 ? upCol : downCol;

  const padL = 64;
  const padR = 24;
  const plotTop = 86;
  const plotBot = 224;
  const plotW = W - padL - padR;
  const plotH = plotBot - plotTop;

  let minP = closes.length > 0 ? Math.min(...closes) : lastPx * 0.95;
  let maxP = closes.length > 0 ? Math.max(...closes) : lastPx * 1.05;
  if (maxP <= minP) {
    minP *= 0.98;
    maxP *= 1.02;
  }
  const padY = (maxP - minP) * 0.1;
  minP -= padY;
  maxP += padY;

  const pts = closes.map((v, i) => {
    const x = padL + (closes.length > 1 ? (i / (closes.length - 1)) * plotW : plotW / 2);
    const y = plotTop + (1 - (v - minP) / (maxP - minP)) * plotH;
    return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) };
  });

  const linePath = pts.length > 0 ? `M ${pts.map((p) => `${p.x} ${p.y}`).join(' L ')}` : '';
  const areaPath =
    pts.length > 1
      ? `${linePath} L ${pts[pts.length - 1].x} ${plotBot} L ${pts[0].x} ${plotBot} Z`
      : '';

  const totalTx = pool.txBuys24h + pool.txSells24h;
  const buyPct = totalTx > 0 ? (pool.txBuys24h / totalTx) * 100 : 50;
  const barW = 140;
  const buyW = Math.round((buyPct / 100) * barW);

  const gridLines = [0, 0.5, 1].map((frac) => {
    const val = maxP - frac * (maxP - minP);
    const y = (plotTop + frac * plotH).toFixed(1);
    return `
      <line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="${border}" stroke-dasharray="3 3" stroke-width="1"/>
      <text x="${padL - 8}" y="${Number(y) + 4}" text-anchor="end" fill="${muted}" font-family="monospace" font-size="10.5">${escXml(fmtPrice(val))}</text>`;
  });

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${escXml(pool.name)} Solana live chart">
  <defs>
    <linearGradient id="spFill" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${lineCol}" stop-opacity="0.22"/>
      <stop offset="100%" stop-color="${lineCol}" stop-opacity="0.01"/>
    </linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="${bg}" rx="8"/>
  <rect x="8" y="8" width="${W - 16}" height="${H - 16}" fill="${cardBg}" stroke="${border}" stroke-width="1" rx="6"/>

  <!-- Header -->
  <text x="24" y="34" fill="${ink}" font-family="Georgia, serif" font-size="18" font-weight="700">${escXml(pool.name)}</text>
  <text x="24" y="52" fill="${muted}" font-family="monospace" font-size="11">SOLANA · ${escXml(pool.dexId.toUpperCase())} · ${escXml(windowLabel)}</text>

  <text x="${W - 24}" y="34" text-anchor="end" fill="${ink}" font-family="monospace" font-size="18" font-weight="700">${escXml(fmtPrice(lastPx))}</text>
  <text x="${W - 24}" y="52" text-anchor="end" fill="${lineCol}" font-family="monospace" font-size="12" font-weight="700">${periodChangePct >= 0 ? '+' : ''}${periodChangePct.toFixed(2)}% (${escXml(windowLabel)})</text>

  <line x1="24" y1="66" x2="${W - 24}" y2="66" stroke="${border}" stroke-width="1"/>

  <!-- Chart Plot -->
  ${gridLines.join('\n')}
  ${areaPath ? `<path d="${areaPath}" fill="url(#spFill)"/>` : ''}
  ${linePath ? `<path d="${linePath}" fill="none" stroke="${lineCol}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>` : ''}

  <!-- Metrics Footer Strip -->
  <line x1="24" y1="240" x2="${W - 24}" y2="240" stroke="${border}" stroke-width="1"/>
  <text x="24" y="260" fill="${muted}" font-family="monospace" font-size="10">LIQUIDITY (TVL)</text>
  <text x="24" y="276" fill="${ink}" font-family="monospace" font-size="13" font-weight="700">${escXml(fmtCompactUsd(pool.reserveUsd))}</text>

  <text x="160" y="260" fill="${muted}" font-family="monospace" font-size="10">24H VOLUME</text>
  <text x="160" y="276" fill="${ink}" font-family="monospace" font-size="13" font-weight="700">${escXml(fmtCompactUsd(pool.volume24hUsd))}</text>

  <text x="290" y="260" fill="${muted}" font-family="monospace" font-size="10">24H BUY / SELL FLOW</text>
  <rect x="290" y="267" width="${barW}" height="8" fill="${downCol}" rx="2"/>
  <rect x="290" y="267" width="${buyW}" height="8" fill="${upCol}" rx="2"/>
  <text x="438" y="275" fill="${muted}" font-family="monospace" font-size="10.5">${buyPct.toFixed(0)}% B</text>

  <text x="${W - 24}" y="262" text-anchor="end" fill="${accent}" font-family="sans-serif" font-size="10.5" font-weight="700">SolPulse Research</text>
  <text x="${W - 24}" y="277" text-anchor="end" fill="${muted}" font-family="sans-serif" font-size="10">Data by CoinGecko API</text>
</svg>`;
}
