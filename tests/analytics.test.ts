import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeSurvivalStudy } from '../src/analytics/survivalStudy.js';
import { renderEmbeddablePoolSvg } from '../src/analytics/svgChart.js';
import { composeDailyBrief } from '../src/analytics/dailyBrief.js';
import type { OhlcvBar, SolanaPoolSnapshot } from '../src/types.js';

function makePool(overrides: Partial<SolanaPoolSnapshot> = {}): SolanaPoolSnapshot {
  return {
    address: `pool_${Math.random().toString(36).slice(2, 8)}`,
    name: 'TEST / SOL',
    dexId: 'pump-fun',
    baseSymbol: 'TEST',
    quoteSymbol: 'SOL',
    baseTokenAddress: 'Mint111111111111111111111111111111111111111',
    basePriceUsd: 0.01,
    reserveUsd: 2_000,
    volume24hUsd: 500,
    priceChange24hPct: -12,
    txBuys24h: 20,
    txSells24h: 30,
    poolCreatedAt: new Date().toISOString(),
    ageHours: 1,
    turnover24h: 0.25,
    reserveSuspect: false,
    cohort: 'new_launch',
    ...overrides,
  };
}

describe('Solana Launchpad Survival Study Engine', () => {
  it('computes depth survival curve monotonically and strips spoofed reserves from TVL metrics', () => {
    const pools: SolanaPoolSnapshot[] = [
      makePool({ address: 'p1', reserveUsd: 800, cohort: 'new_launch', dexId: 'pump-fun' }),
      makePool({ address: 'p2', reserveUsd: 15_000, cohort: 'new_launch', dexId: 'pump-fun' }),
      makePool({ address: 'p3', reserveUsd: 75_000, cohort: 'new_launch', dexId: 'raydium-launchlab' }),
      makePool({ address: 'p4', reserveUsd: 2_000_000_000, volume24hUsd: 100_000, reserveSuspect: true, cohort: 'new_launch', dexId: 'raydium-clmm' }),
      makePool({ address: 'p5', reserveUsd: 2_500_000, volume24hUsd: 6_000_000, cohort: 'established_active', dexId: 'orca' }),
    ];

    const report = computeSurvivalStudy({ pools, solanaSlot: 476_440_000, sampledRevokedMintPct: 100 });
    assert.equal(report.sampleSize.newLaunchCohort, 4);
    assert.equal(report.sampleSize.spoofedFlaggedCount, 1);
    // Out of 4 new launches, 2 clean pools (p2, p3) hold >= $10k => 50%
    assert.equal(report.headlineMetrics.newLaunchSurvival10kPct, 50);
    // Monotonically non-increasing depth curve
    for (let i = 1; i < report.depthCurve.length; i++) {
      assert.ok(report.depthCurve[i].newLaunchPct <= report.depthCurve[i - 1].newLaunchPct);
    }
    assert.ok(report.editorialFindings.length >= 4);
  });
});

describe('Embeddable Live SVG Chart Renderer', () => {
  it('generates valid XML SVG with CoinGecko attribution and price curve', () => {
    const pool = makePool({ name: 'NVDAx / USDC', dexId: 'raydium-clmm', reserveUsd: 2_500_000, volume24hUsd: 4_100_000, basePriceUsd: 155.2 });
    const bars: OhlcvBar[] = [
      { timestamp: 1700000000, open: 150, high: 152, low: 149, close: 151, volumeUsd: 100_000 },
      { timestamp: 1700003600, open: 151, high: 156, low: 150, close: 155.2, volumeUsd: 250_000 },
    ];
    const svg = renderEmbeddablePoolSvg({ pool, bars, theme: 'editorial' });
    assert.ok(svg.startsWith('<?xml version="1.0"'));
    assert.ok(svg.includes('<svg'));
    assert.ok(svg.includes('NVDAx / USDC'));
    assert.ok(svg.includes('Data by CoinGecko API'));
    assert.ok(svg.includes('<path d="M '));
  });
});

describe('Automated Daily Research Brief & X Thread Generator', () => {
  it('excludes sub-$25k micro-cap pump noise and formats clean Markdown + 4-part X thread', () => {
    const pools = [
      makePool({ address: 'noise', name: 'SCAM / SOL', reserveUsd: 500, volume24hUsd: 900, priceChange24hPct: 9999 }),
      makePool({ address: 'real1', name: 'SOL / USDC', dexId: 'orca', reserveUsd: 19_000_000, volume24hUsd: 70_000_000, priceChange24hPct: 4.2, cohort: 'established_active' }),
      makePool({ address: 'real2', name: 'JUP / SOL', dexId: 'meteora', reserveUsd: 1_600_000, volume24hUsd: 1_100_000, priceChange24hPct: -2.8, cohort: 'established_active' }),
    ];
    const xStocks = [
      makePool({ address: 'xs1', name: 'NVDAx / USDC', baseSymbol: 'NVDAx', dexId: 'raydium-clmm', reserveUsd: 2_400_000, volume24hUsd: 4_300_000, basePriceUsd: 154.5 }),
    ];

    const brief = composeDailyBrief({ pools, xStocks, solanaSlot: 476_440_000, solPriceUsd: 72.5 });
    assert.equal(brief.topGainers.some((p) => p.name === 'SCAM / SOL'), false);
    assert.equal(brief.topVolumePools[0].name, 'SOL / USDC');
    assert.equal(brief.xStocksSnapshot[0].baseSymbol, 'NVDAx');
    assert.equal(brief.xThread.length, 4);
    assert.ok(brief.markdownReport.includes('Data by CoinGecko API'));
  });
});
