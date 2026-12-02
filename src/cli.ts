#!/usr/bin/env node
import { SolPulseDataClient } from './clients/data.js';
import { runLiveSurvivalStudy } from './analytics/survivalStudy.js';
import { runLiveDailyBrief } from './analytics/dailyBrief.js';

async function main(): Promise<void> {
  const cmd = process.argv[2] ?? 'help';
  const client = new SolPulseDataClient();

  if (cmd === 'survival') {
    const study = await runLiveSurvivalStudy(client);
    console.log(JSON.stringify(study, null, 2));
    return;
  }

  if (cmd === 'brief') {
    const brief = await runLiveDailyBrief(client);
    console.log(brief.markdownReport);
    return;
  }

  if (cmd === 'thread') {
    const brief = await runLiveDailyBrief(client);
    console.log(brief.xThread.join('\n\n---\n\n'));
    return;
  }

  console.log(`SolPulse Research CLI — Data by CoinGecko API + Solana RPC

Usage:
  npm run cli -- survival    # Output live Solana Launchpad Survival Study JSON
  npm run cli -- brief       # Output daily Solana Long-Tail Markdown research brief
  npm run cli -- thread      # Output ready-to-publish X research thread
`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
