import type { ApiTier, OhlcvBar, SolanaPoolSnapshot } from '../types.js';

export const COINGECKO_ATTRIBUTION = 'Data by CoinGecko API (https://www.coingecko.com/en/api)';
export const SOL_MINT = 'So11111111111111111111111111111111111111112';

interface CacheEntry<T> {
  expiresAt: number;
  value: T;
}

function num(v: unknown, fb = 0): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const n = Number.parseFloat(v);
    if (Number.isFinite(n)) return n;
  }
  return fb;
}

function stripNet(s: string): string {
  return s.startsWith('solana_') ? s.slice(7) : s;
}

function parsePool(raw: any, cohort: 'new_launch' | 'established_active'): SolanaPoolSnapshot {
  const a = raw?.attributes ?? {};
  const r = raw?.relationships ?? {};
  const name = String(a.name ?? 'UNKNOWN / UNKNOWN');
  const [b, q] = name.split('/').map((x: string) => x.trim());
  const reserveUsd = num(a.reserve_in_usd, 0);
  const volume24hUsd = num(a.volume_usd?.h24, 0);
  const turnover24h = reserveUsd > 0 ? volume24hUsd / reserveUsd : 0;
  const reserveSuspect = reserveUsd >= 50_000_000 && turnover24h < 0.02;

  const created = typeof a.pool_created_at === 'string' ? a.pool_created_at : null;
  let ageHours: number | null = null;
  if (created) {
    const ts = Date.parse(created);
    if (Number.isFinite(ts)) ageHours = Math.max(0, (Date.now() - ts) / 3_600_000);
  }

  return {
    address: String(a.address ?? stripNet(String(raw?.id ?? ''))),
    name,
    dexId: String(r?.dex?.data?.id ?? 'solana-dex'),
    baseSymbol: (b || 'BASE').split(/\s+/)[0],
    quoteSymbol: (q || 'QUOTE').split(/\s+/)[0],
    baseTokenAddress: stripNet(String(r?.base_token?.data?.id ?? '')),
    basePriceUsd: num(a.base_token_price_usd, 0),
    reserveUsd,
    volume24hUsd,
    priceChange24hPct: num(a.price_change_percentage?.h24, 0),
    txBuys24h: num(a.transactions?.h24?.buys, 0),
    txSells24h: num(a.transactions?.h24?.sells, 0),
    poolCreatedAt: created,
    ageHours,
    turnover24h,
    reserveSuspect,
    cohort,
  };
}

export class SolPulseDataClient {
  private readonly apiKey: string;
  private readonly tier: ApiTier;
  private readonly rpcUrl: string;
  private readonly cache = new Map<string, CacheEntry<any>>();
  private readonly ttlMs = 180_000;

  constructor() {
    this.apiKey = (process.env.COINGECKO_API_KEY ?? '').trim();
    const t = (process.env.COINGECKO_API_TIER ?? '').trim().toLowerCase();
    if (this.apiKey && (t === 'pro' || t === 'analyst' || t === 'lite')) this.tier = 'pro';
    else if (this.apiKey && t === 'demo') this.tier = 'demo';
    else if (this.apiKey) this.tier = 'pro';
    else this.tier = 'public';
    this.rpcUrl = (process.env.SOLANA_RPC_URL ?? 'https://api.mainnet-beta.solana.com').trim();
  }

  getTier(): ApiTier {
    return this.tier;
  }

  private async cgFetch<T>(path: string, ov?: { apiKey?: string; tier?: ApiTier }): Promise<T> {
    const key = (ov?.apiKey ?? this.apiKey).trim();
    const tier: ApiTier = key ? (ov?.tier ?? (this.tier === 'public' ? 'pro' : this.tier)) : 'public';
    const clean = path.startsWith('/') ? path : `/${path}`;

    let url = `https://api.geckoterminal.com/api/v2${clean}`;
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'User-Agent': 'SolPulse-Research/1.0',
    };
    if (tier === 'pro' && key) {
      url = `https://pro-api.coingecko.com/api/v3/onchain${clean}`;
      headers['x-cg-pro-api-key'] = key;
    } else if (tier === 'demo' && key) {
      url = `https://api.coingecko.com/api/v3/onchain${clean}`;
      headers['x-cg-demo-api-key'] = key;
    }

    const cacheKey = `${tier}:${url}`;
    const hit = this.cache.get(cacheKey);
    if (hit && hit.expiresAt > Date.now()) return hit.value as T;

    let lastErr: Error | null = null;
    for (let i = 0; i < 3; i++) {
      try {
        const res = await fetch(url, { headers, signal: AbortSignal.timeout(15_000) });
        if (res.status === 429 && i < 2) {
          await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
          continue;
        }
        if ((res.status === 401 || res.status === 403) && tier !== 'public') {
          const fb = await fetch(`https://api.geckoterminal.com/api/v2${clean}`, {
            headers: { Accept: 'application/json', 'User-Agent': 'SolPulse-Research/1.0' },
            signal: AbortSignal.timeout(15_000),
          });
          if (fb.ok) {
            const j = (await fb.json()) as T;
            this.cache.set(cacheKey, { expiresAt: Date.now() + this.ttlMs, value: j });
            return j;
          }
        }
        if (!res.ok) throw new Error(`CoinGecko API HTTP ${res.status}`);
        const json = (await res.json()) as T;
        this.cache.set(cacheKey, { expiresAt: Date.now() + this.ttlMs, value: json });
        return json;
      } catch (err) {
        lastErr = err instanceof Error ? err : new Error(String(err));
        if (i < 2) await new Promise((r) => setTimeout(r, 700 * (i + 1)));
      }
    }
    throw lastErr ?? new Error('CoinGecko request failed');
  }

  async getNewPools(page = 1, ov?: { apiKey?: string; tier?: ApiTier }): Promise<SolanaPoolSnapshot[]> {
    const j = await this.cgFetch<any>(`/networks/solana/new_pools?page=${page}`, ov);
    return (Array.isArray(j?.data) ? j.data : []).map((x: any) => parsePool(x, 'new_launch'));
  }

  async getTrendingPools(page = 1, ov?: { apiKey?: string; tier?: ApiTier }): Promise<SolanaPoolSnapshot[]> {
    const j = await this.cgFetch<any>(`/networks/solana/trending_pools?page=${page}`, ov);
    return (Array.isArray(j?.data) ? j.data : []).map((x: any) => parsePool(x, 'established_active'));
  }

  async getTopPools(page = 1, ov?: { apiKey?: string; tier?: ApiTier }): Promise<SolanaPoolSnapshot[]> {
    const j = await this.cgFetch<any>(`/networks/solana/pools?page=${page}`, ov);
    return (Array.isArray(j?.data) ? j.data : []).map((x: any) => parsePool(x, 'established_active'));
  }

  async searchPools(query: string, ov?: { apiKey?: string; tier?: ApiTier }): Promise<SolanaPoolSnapshot[]> {
    const j = await this.cgFetch<any>(
      `/search/pools?query=${encodeURIComponent(query.trim())}&network=solana&page=1`,
      ov
    );
    return (Array.isArray(j?.data) ? j.data : []).map((x: any) => parsePool(x, 'established_active'));
  }

  async getPool(address: string, ov?: { apiKey?: string; tier?: ApiTier }): Promise<SolanaPoolSnapshot> {
    const clean = stripNet(address.trim());
    const j = await this.cgFetch<any>(`/networks/solana/pools/${encodeURIComponent(clean)}`, ov);
    if (!j?.data) throw new Error(`Pool not found: ${clean}`);
    return parsePool(j.data, 'established_active');
  }

  async getPoolOhlcv(
    address: string,
    timeframe: 'minute' | 'hour' | 'day' = 'hour',
    limit = 168,
    ov?: { apiKey?: string; tier?: ApiTier }
  ): Promise<OhlcvBar[]> {
    const clean = stripNet(address.trim());
    const j = await this.cgFetch<any>(
      `/networks/solana/pools/${encodeURIComponent(clean)}/ohlcv/${timeframe}?aggregate=1&limit=${limit}&currency=usd`,
      ov
    );
    const list: any[] = j?.data?.attributes?.ohlcv_list ?? [];
    return list
      .filter((row) => Array.isArray(row) && row.length >= 6)
      .map((row) => ({
        timestamp: Number(row[0]),
        open: Number(row[1]),
        high: Number(row[2]),
        low: Number(row[3]),
        close: Number(row[4]),
        volumeUsd: Math.max(0, Number(row[5])),
      }))
      .filter((b) => Number.isFinite(b.close) && b.close > 0)
      .sort((a, b) => a.timestamp - b.timestamp);
  }

  async getSolPriceUsd(ov?: { apiKey?: string; tier?: ApiTier }): Promise<number | null> {
    try {
      const j = await this.cgFetch<any>(`/simple/networks/solana/token_price/${SOL_MINT}`, ov);
      const p = num(j?.data?.attributes?.token_prices?.[SOL_MINT], 0);
      return p > 0 ? p : null;
    } catch {
      return null;
    }
  }

  async getSolanaSlot(): Promise<number | null> {
    try {
      const res = await fetch(this.rpcUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getSlot', params: [] }),
        signal: AbortSignal.timeout(8_000),
      });
      const j: any = await res.json();
      return typeof j?.result === 'number' ? j.result : null;
    } catch {
      return null;
    }
  }

  async sampleRevokedMintRate(mints: string[]): Promise<number | null> {
    const unique = [...new Set(mints.filter((m) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(m)))].slice(0, 6);
    if (unique.length === 0) return null;
    try {
      const res = await fetch(this.rpcUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'getMultipleAccounts',
          params: [unique, { encoding: 'jsonParsed' }],
        }),
        signal: AbortSignal.timeout(10_000),
      });
      const j: any = await res.json();
      const vals: any[] = j?.result?.value ?? [];
      let checked = 0;
      let revoked = 0;
      for (const v of vals) {
        const info = v?.data?.parsed?.info;
        if (!info) continue;
        checked++;
        if (info.mintAuthority === null) revoked++;
      }
      return checked > 0 ? (revoked / checked) * 100 : null;
    } catch {
      return null;
    }
  }
}
