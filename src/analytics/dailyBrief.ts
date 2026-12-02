import { COINGECKO_ATTRIBUTION, SolPulseDataClient } from '../clients/data.js';
import type { ApiTier, DailyBriefReport, SolanaPoolSnapshot } from '../types.js';

function fmtUsd(n: number): string {
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  return `$${n.toFixed(0)}`;
}

export function composeDailyBrief(input: {
  pools: SolanaPoolSnapshot[];
  xStocks: SolanaPoolSnapshot[];
  solanaSlot: number | null;
  solPriceUsd: number | null;
}): DailyBriefReport {
  const unique = new Map<string, SolanaPoolSnapshot>();
  for (const p of input.pools) {
    if (!p.address || p.reserveSuspect) continue;
    if (p.reserveUsd < 25_000) continue; // strict real-liquidity floor to filter fake micro-cap pumps
    unique.set(p.address, p);
  }

  const liquid = [...unique.values()];
  const topVolumePools = [...liquid].sort((a, b) => b.volume24hUsd - a.volume24hUsd).slice(0, 6);
  const topGainers = [...liquid]
    .filter((p) => p.priceChange24hPct > 0)
    .sort((a, b) => b.priceChange24hPct - a.priceChange24hPct)
    .slice(0, 5);
  const topLosers = [...liquid]
    .filter((p) => p.priceChange24hPct < 0)
    .sort((a, b) => a.priceChange24hPct - b.priceChange24hPct)
    .slice(0, 5);

  const cleanXStocks = input.xStocks
    .filter((p) => !p.reserveSuspect && p.reserveUsd >= 10_000 && p.baseSymbol.toUpperCase().endsWith('X'))
    .sort((a, b) => b.volume24hUsd - a.volume24hUsd)
    .slice(0, 6);

  const generatedAt = new Date().toISOString();
  const dateStr = generatedAt.slice(0, 10);
  const topVol = topVolumePools[0];
  const topGain = topGainers[0];

  const headline = topVol
    ? `Solana Long-Tail Pulse (${dateStr}): ${topVol.name} Leads Flow at ${fmtUsd(topVol.volume24hUsd)} as SOL Trades $${input.solPriceUsd?.toFixed(2) ?? '—'}`
    : `Solana Long-Tail Market Pulse (${dateStr})`;

  const summaryBullets: string[] = [
    `SOL spot trades at $${input.solPriceUsd?.toFixed(2) ?? 'N/A'} (Solana Mainnet Slot ${input.solanaSlot?.toLocaleString('en-US') ?? 'N/A'}).`,
    topVol
      ? `Highest verified 24h DEX flow: ${topVol.name} (${topVol.dexId}) with ${fmtUsd(topVol.volume24hUsd)} volume on ${fmtUsd(topVol.reserveUsd)} TVL (${topVol.turnover24h.toFixed(1)}x turnover).`
      : 'No liquid volume leader in snapshot.',
    topGain
      ? `Strongest liquid mover (TVL >= $25k): ${topGain.name} at +${topGain.priceChange24hPct.toFixed(1)}% over 24h on ${fmtUsd(topGain.volume24hUsd)} volume.`
      : 'Flat 24h performance across liquid pools.',
    cleanXStocks.length > 0
      ? `Solana tokenized stocks (xStocks): ${cleanXStocks.length} active pools tracked led by ${cleanXStocks[0].name} (${fmtUsd(cleanXStocks[0].volume24hUsd)} 24h vol).`
      : 'Tokenized equities snapshot pending.',
  ];

  const markdownReport = [
    `# ${headline}`,
    `*Published ${generatedAt.slice(0, 16)} UTC · ${COINGECKO_ATTRIBUTION}*`,
    ``,
    `## Key Takeaways`,
    ...summaryBullets.map((b) => `- ${b}`),
    ``,
    `## Top Liquid Solana Pools by 24h Volume (TVL >= $25k, Spoof-Filtered)`,
    ...topVolumePools.map(
      (p, i) =>
        `${i + 1}. **${p.name}** (\`${p.dexId}\`): ${fmtUsd(p.volume24hUsd)} vol · ${fmtUsd(p.reserveUsd)} TVL · ${p.priceChange24hPct >= 0 ? '+' : ''}${p.priceChange24hPct.toFixed(2)}% (24h)`
    ),
    ``,
    `## Solana Tokenized Equities (xStocks) Pulse`,
    ...(cleanXStocks.length
      ? cleanXStocks.map(
          (p) =>
            `- **${p.name}** (\`${p.dexId}\`): $${p.basePriceUsd.toFixed(2)} · TVL ${fmtUsd(p.reserveUsd)} · 24h Vol ${fmtUsd(p.volume24hUsd)}`
        )
      : ['- No active xStocks returned in current window.']),
    ``,
    `---`,
    `${COINGECKO_ATTRIBUTION} · Verified on-chain via Solana Mainnet JSON-RPC.`,
  ].join('\n');

  const xThread: string[] = [
    `1/ ${headline}\n\nFiltered strictly for real depth (TVL >= $25k, spoofed reserves stripped). Here is what actually moved on Solana today 🧵👇\n\nData by @coingecko API`,
    `2/ Top Liquid Solana Order Flow (24h):\n${topVolumePools
      .slice(0, 4)
      .map((p) => `• ${p.name} (${p.dexId}): ${fmtUsd(p.volume24hUsd)} vol | ${fmtUsd(p.reserveUsd)} TVL`)
      .join('\n')}`,
    `3/ Biggest Liquid Movers (No $500-TVL Pump Noise):\nGainers:\n${topGainers
      .slice(0, 3)
      .map((p) => `• ${p.name}: +${p.priceChange24hPct.toFixed(1)}% (${fmtUsd(p.volume24hUsd)} vol)`)
      .join('\n') || '• None'}\nPullbacks:\n${topLosers
      .slice(0, 2)
      .map((p) => `• ${p.name}: ${p.priceChange24hPct.toFixed(1)}%`)
      .join('\n') || '• None'}`,
    `4/ Tokenized Stocks (xStocks) on Solana:\n${cleanXStocks
      .slice(0, 4)
      .map((p) => `• ${p.name}: $${p.basePriceUsd.toFixed(2)} | ${fmtUsd(p.volume24hUsd)} 24h vol`)
      .join('\n') || '• Tracking Raydium/Meteora xStocks pools'}\n\nFull live survival study & embeddable SVG charts via SolPulse Research · Data by CoinGecko API.`,
  ];

  return {
    generatedAt,
    solanaSlot: input.solanaSlot,
    solPriceUsd: input.solPriceUsd,
    headline,
    summaryBullets,
    topVolumePools,
    topGainers,
    topLosers,
    xStocksSnapshot: cleanXStocks,
    markdownReport,
    xThread,
    attribution: COINGECKO_ATTRIBUTION,
  };
}

export async function runLiveDailyBrief(
  client: SolPulseDataClient,
  ov?: { apiKey?: string; tier?: ApiTier }
): Promise<DailyBriefReport> {
  const [trending, topPools, xStocks, slot, solPriceUsd] = await Promise.all([
    client.getTrendingPools(1, ov).catch(() => []),
    client.getTopPools(1, ov).catch(() => []),
    client.searchPools('xStock', ov).catch(() => []),
    client.getSolanaSlot(),
    client.getSolPriceUsd(ov),
  ]);

  return composeDailyBrief({
    pools: [...trending, ...topPools],
    xStocks,
    solanaSlot: slot,
    solPriceUsd,
  });
}
