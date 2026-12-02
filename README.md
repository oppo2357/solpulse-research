# SolPulse Research — Solana Launchpad Survival Study & Live Chart Embeds

> **Live Demo**: https://solpulse-research-262249810904.us-central1.run.app  
> **Data by [CoinGecko API](https://www.coingecko.com/en/api)** · Verified on-chain via **Solana Mainnet JSON-RPC**

**SolPulse Research** is an open-source Solana data-journalism platform, empirical launchpad survival study, live self-updating SVG chart embed studio for writers, and noise-filtered daily market brief generator.

Built from scratch starting December 1, 2026 for the **Superteam × CoinGecko Long Tail Hackathon (Analytics, Data & Media Track)**.

---

## Live Screenshots

### 1. Empirical Solana Launchpad Liquidity Survival Study
Live cross-sectional analysis of newly launched Solana pools versus established active DEX markets: depth survival curve (`$1k+` through `$1M+`), spoofed-reserve exclusion, venue-by-venue median TVL & turnover efficiency, and Solana RPC mint-revocation auditing.

![SolPulse Launchpad Survival Study](docs/screenshots/01-survival-study.png)

### 2. Self-Updating Live SVG Chart Studio for Writers
Drop-in live SVG charts (`/embed/chart.svg?pool=<address>&theme=editorial|ink&window=7d`) for Substack, Mirror, blogs, and GitHub READMEs that stay current every time readers open an article.

![SolPulse Writer Chart Studio](docs/screenshots/02-writer-chart-studio.png)

### 3. Automated Daily Solana Market Brief & 4-Post X Thread Generator
Produces publishable Markdown research editions and X threads strictly filtered for real liquidity (`TVL >= $25k`, spoofed pools stripped), including Solana tokenized stocks (`xStocks`).

![SolPulse Daily Brief and X Thread](docs/screenshots/03-daily-brief-thread.png)

---

## Quick Start

```bash
git clone https://github.com/oppo2357/solpulse-research.git
cd solpulse-research
cp .env.example .env
npm install
npm test
npm run dev
# Open http://localhost:3100
```

### Live Embeddable SVG Endpoint
```markdown
![NVDAx/USDC Live Solana Chart](http://localhost:3100/embed/chart.svg?pool=49iMatQtoyabsYAQc8GafVq6aeBFVDxSRH44oiatyyw6&theme=editorial&window=7d)
```

### Headless CLI
```bash
npm run cli -- survival    # JSON survival cohort study
npm run cli -- brief       # Publishable daily Markdown brief
npm run cli -- thread      # Ready-to-post 4-part X thread
```

---

## How CoinGecko API is Used

All pool cohorts, OHLCV price history, tokenized stock (`xStocks`) feeds, and spot prices come live from `src/clients/data.ts` (supporting CoinGecko Analyst/Pro `x-cg-pro-api-key`, Demo, and zero-key public fallback):

- `/networks/solana/new_pools` (pages 1–2): Live newly launched Solana pool cohort for empirical survival curves
- `/networks/solana/trending_pools` & `/networks/solana/pools`: Established active benchmark cohort and daily flow leaders
- `/networks/solana/pools/{address}` & `/ohlcv/{timeframe}`: Powers live self-updating `/embed/chart.svg` cards (`24h`, `7d`, `30d`)
- `/search/pools?query=xStock&network=solana`: Daily tokenized equity pulse
- `/simple/networks/solana/token_price/{SOL}`: Live SOL spot valuation

Every chart, SVG embed, Markdown brief, and X thread displays **Data by CoinGecko API** attribution.

---

## How Solana is Used

1. **Live Mainnet Slot Verification (`getSlot`)**: Stamps every research edition and survival snapshot with its live Solana mainnet slot.
2. **Batch Mint-Authority Revocation Audit (`getMultipleAccounts` `jsonParsed`)**: Directly samples surviving launchpad base mints on Solana mainnet to compute the empirical percentage of launches with revoked `mintAuthority`.

---

## License

MIT License — see [LICENSE](LICENSE). Built from scratch starting December 1, 2026.
