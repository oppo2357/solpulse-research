export type ApiTier = 'pro' | 'demo' | 'public';

export interface OhlcvBar {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volumeUsd: number;
}

export interface SolanaPoolSnapshot {
  address: string;
  name: string;
  dexId: string;
  baseSymbol: string;
  quoteSymbol: string;
  baseTokenAddress: string;
  basePriceUsd: number;
  reserveUsd: number;
  volume24hUsd: number;
  priceChange24hPct: number;
  txBuys24h: number;
  txSells24h: number;
  poolCreatedAt: string | null;
  ageHours: number | null;
  turnover24h: number;
  reserveSuspect: boolean;
  cohort: 'new_launch' | 'established_active';
}

export interface VenueSurvivalRow {
  dexId: string;
  poolCount: number;
  cleanPoolCount: number;
  spoofedCount: number;
  survived10kPct: number;
  survived50kPct: number;
  medianReserveUsd: number;
  medianVolume24hUsd: number;
  totalVolume24hUsd: number;
  medianTurnover24h: number;
  avgBuyRatioPct: number;
}

export interface DepthSurvivalPoint {
  thresholdUsd: number;
  label: string;
  newLaunchPct: number;
  establishedPct: number;
  newLaunchCount: number;
  establishedCount: number;
}

export interface SurvivalStudyReport {
  generatedAt: string;
  solanaSlot: number | null;
  sampleSize: {
    totalUniquePools: number;
    newLaunchCohort: number;
    establishedCohort: number;
    spoofedFlaggedCount: number;
  };
  headlineMetrics: {
    newLaunchSurvival10kPct: number;
    newLaunchSurvival50kPct: number;
    newLaunchMedianTvlUsd: number;
    establishedMedianTvlUsd: number;
    sampledRevokedMintPct: number | null;
    topActiveVenueByVolume: string;
  };
  depthCurve: DepthSurvivalPoint[];
  byVenue: VenueSurvivalRow[];
  editorialFindings: string[];
  topCleanPools: SolanaPoolSnapshot[];
  attribution: string;
}

export interface DailyBriefReport {
  generatedAt: string;
  solanaSlot: number | null;
  solPriceUsd: number | null;
  headline: string;
  summaryBullets: string[];
  topVolumePools: SolanaPoolSnapshot[];
  topGainers: SolanaPoolSnapshot[];
  topLosers: SolanaPoolSnapshot[];
  xStocksSnapshot: SolanaPoolSnapshot[];
  markdownReport: string;
  xThread: string[];
  attribution: string;
}
