# Superteam × CoinGecko Long Tail Hackathon — Analytics, Data & Media Track Submission

- **Track**: Analytics, Data & Media with CoinGecko Data
- **Listing URL**: https://superteam.fun/earn/listing/long-tail-analytics-data-and-media-with-coingecko-data/
- **Deadline**: December 15, 2026, 23:59 UTC (Results: December 22, 2026)
- **Prizes**: 1st $3,000 USDC + Lite API ($5,988) · 2nd $2,000 USDC + Lite API · 3rd $1,250 USDC + Lite API

## 1-Command Cloud Run Deploy
```bash
gcloud run deploy solpulse-research \
  --source . \
  --region us-central1 \
  --allow-unauthenticated \
  --set-env-vars="COINGECKO_API_TIER=pro,COINGECKO_API_KEY=<YOUR_ANALYST_KEY>,SOLANA_RPC_URL=https://api.mainnet-beta.solana.com"
```
