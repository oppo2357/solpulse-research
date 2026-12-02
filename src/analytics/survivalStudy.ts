import { COINGECKO_ATTRIBUTION, SolPulseDataClient } from '../clients/data.js';
import type {
  ApiTier,
  DepthSurvivalPoint,
  SolanaPoolSnapshot,
  SurvivalStudyReport,
  VenueSurvivalRow,
} from '../types.js';

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[m - 1] + s[m]) / 2 : s[m];
}

const DEPTH_THRESHOLDS: Array<{ thresholdUsd: number; label: string }> = [
  { thresholdUsd: 1_000, label: '$1k+' },
  { thresholdUsd: 5_000, label: '$5k+' },
  { thresholdUsd: 10_000, label: '$10k+' },
  { thresholdUsd: 25_000, label: '$25k+' },
  { thresholdUsd: 100_000, label: '$100k+' },
  { thresholdUsd: 1_000_000, label: '$1M+' },
];

export function computeSurvivalStudy(input: {
  pools: SolanaPoolSnapshot[];
  solanaSlot: number | null;
  sampledRevokedMintPct: number | null;
}): SurvivalStudyReport {
  const uniqueMap = new Map<string, SolanaPoolSnapshot>();
  for (const p of input.pools) {
    if (!p.address) continue;
    // Prefer new_launch label if pool appeared in new launches feed
    const prev = uniqueMap.get(p.address);
    if (!prev || (prev.cohort !== 'new_launch' && p.cohort === 'new_launch')) {
      uniqueMap.set(p.address, p);
    }
  }

  const all = [...uniqueMap.values()];
  const newLaunches = all.filter((p) => p.cohort === 'new_launch');
  const established = all.filter((p) => p.cohort === 'established_active');
  const spoofedFlaggedCount = all.filter((p) => p.reserveSuspect).length;

  const cleanNew = newLaunches.filter((p) => !p.reserveSuspect);
  const cleanEst = established.filter((p) => !p.reserveSuspect);

  const depthCurve: DepthSurvivalPoint[] = DEPTH_THRESHOLDS.map((t) => {
    const newCnt = cleanNew.filter((p) => p.reserveUsd >= t.thresholdUsd).length;
    const estCnt = cleanEst.filter((p) => p.reserveUsd >= t.thresholdUsd).length;
    return {
      thresholdUsd: t.thresholdUsd,
      label: t.label,
      newLaunchPct: newLaunches.length > 0 ? (newCnt / newLaunches.length) * 100 : 0,
      establishedPct: established.length > 0 ? (estCnt / established.length) * 100 : 0,
      newLaunchCount: newCnt,
      establishedCount: estCnt,
    };
  });

  // Group by DEX / launchpad venue
  const venueGroups = new Map<string, SolanaPoolSnapshot[]>();
  for (const p of all) {
    const list = venueGroups.get(p.dexId) ?? [];
    list.push(p);
    venueGroups.set(p.dexId, list);
  }

  const byVenue: VenueSurvivalRow[] = [...venueGroups.entries()]
    .map(([dexId, list]) => {
      const clean = list.filter((p) => !p.reserveSuspect);
      const survived10k = clean.filter((p) => p.reserveUsd >= 10_000).length;
      const survived50k = clean.filter((p) => p.reserveUsd >= 50_000).length;
      const buyRatios = list
        .filter((p) => p.txBuys24h + p.txSells24h > 0)
        .map((p) => (p.txBuys24h / (p.txBuys24h + p.txSells24h)) * 100);
      return {
        dexId,
        poolCount: list.length,
        cleanPoolCount: clean.length,
        spoofedCount: list.length - clean.length,
        survived10kPct: list.length > 0 ? (survived10k / list.length) * 100 : 0,
        survived50kPct: list.length > 0 ? (survived50k / list.length) * 100 : 0,
        medianReserveUsd: median(clean.map((p) => p.reserveUsd)),
        medianVolume24hUsd: median(clean.map((p) => p.volume24hUsd)),
        totalVolume24hUsd: clean.reduce((a, p) => a + p.volume24hUsd, 0),
        medianTurnover24h: median(clean.map((p) => p.turnover24h)),
        avgBuyRatioPct: buyRatios.length > 0 ? buyRatios.reduce((a, b) => a + b, 0) / buyRatios.length : 50,
      };
    })
    .sort((a, b) => b.totalVolume24hUsd - a.totalVolume24hUsd);

  const newLaunchSurvival10kPct = depthCurve.find((d) => d.thresholdUsd === 10_000)?.newLaunchPct ?? 0;
  const newLaunchSurvival50kPct = depthCurve.find((d) => d.thresholdUsd === 50_000)?.newLaunchPct ??
    (newLaunches.length > 0
      ? (cleanNew.filter((p) => p.reserveUsd >= 50_000).length / newLaunches.length) * 100
      : 0);

  const newLaunchMedianTvlUsd = median(cleanNew.map((p) => p.reserveUsd));
  const establishedMedianTvlUsd = median(cleanEst.map((p) => p.reserveUsd));
  const topActiveVenueByVolume = byVenue[0]?.dexId ?? 'N/A';

  const editorialFindings: string[] = [
    `Only ${newLaunchSurvival10kPct.toFixed(1)}% of newly launched Solana pools (${newLaunches.length} sampled) currently hold >= $10,000 in clean liquidity; median launch TVL sits at $${Math.round(newLaunchMedianTvlUsd).toLocaleString('en-US')}.`,
    `Established active Solana pools exhibit a median clean TVL of $${Math.round(establishedMedianTvlUsd).toLocaleString('en-US')} — ${(establishedMedianTvlUsd / Math.max(1, newLaunchMedianTvlUsd)).toFixed(1)}x deeper than fresh launches.`,
    `${topActiveVenueByVolume} leads clean 24h order flow in this snapshot ($${Math.round(byVenue[0]?.totalVolume24hUsd ?? 0).toLocaleString('en-US')} across ${byVenue[0]?.cleanPoolCount ?? 0} verified pools).`,
  ];

  if (spoofedFlaggedCount > 0) {
    editorialFindings.push(
      `Anomaly filter excluded ${spoofedFlaggedCount} spoofed/inflated-reserve pool(s) from TVL statistics to prevent distorted averages.`
    );
  }
  if (input.sampledRevokedMintPct !== null) {
    editorialFindings.push(
      `Solana Mainnet RPC audit (getMultipleAccounts): ${input.sampledRevokedMintPct.toFixed(0)}% of sampled surviving launch mints have revoked mintAuthority.`
    );
  }

  const topCleanPools = all
    .filter((p) => !p.reserveSuspect && p.reserveUsd >= 10_000)
    .sort((a, b) => b.volume24hUsd - a.volume24hUsd)
    .slice(0, 12);

  return {
    generatedAt: new Date().toISOString(),
    solanaSlot: input.solanaSlot,
    sampleSize: {
      totalUniquePools: all.length,
      newLaunchCohort: newLaunches.length,
      establishedCohort: established.length,
      spoofedFlaggedCount,
    },
    headlineMetrics: {
      newLaunchSurvival10kPct,
      newLaunchSurvival50kPct,
      newLaunchMedianTvlUsd,
      establishedMedianTvlUsd,
      sampledRevokedMintPct: input.sampledRevokedMintPct,
      topActiveVenueByVolume,
    },
    depthCurve,
    byVenue,
    editorialFindings,
    topCleanPools,
    attribution: COINGECKO_ATTRIBUTION,
  };
}

export async function runLiveSurvivalStudy(
  client: SolPulseDataClient,
  ov?: { apiKey?: string; tier?: ApiTier }
): Promise<SurvivalStudyReport> {
  // Fetch 2 pages of new launches + trending + top pools politely
  const [newP1, trending, topPools, slot] = await Promise.all([
    client.getNewPools(1, ov).catch(() => []),
    client.getTrendingPools(1, ov).catch(() => []),
    client.getTopPools(1, ov).catch(() => []),
    client.getSolanaSlot(),
  ]);
  await new Promise((r) => setTimeout(r, 250));
  const newP2 = await client.getNewPools(2, ov).catch(() => []);

  const combined = [...newP1, ...newP2, ...trending, ...topPools];
  const sampleMints = [...newP1, ...newP2]
    .filter((p) => p.reserveUsd >= 5_000)
    .map((p) => p.baseTokenAddress);
  const sampledRevokedMintPct = await client.sampleRevokedMintRate(sampleMints);

  return computeSurvivalStudy({
    pools: combined,
    solanaSlot: slot,
    sampledRevokedMintPct,
  });
}
