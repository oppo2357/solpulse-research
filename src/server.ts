import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COINGECKO_ATTRIBUTION, SolPulseDataClient } from './clients/data.js';
import { runLiveSurvivalStudy } from './analytics/survivalStudy.js';
import { renderEmbeddablePoolSvg } from './analytics/svgChart.js';
import { runLiveDailyBrief } from './analytics/dailyBrief.js';
import type { ApiTier } from './types.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = fs.existsSync(path.resolve(__dirname, '..', 'public'))
  ? path.resolve(__dirname, '..')
  : path.resolve(__dirname, '..', '..');
const PUBLIC_DIR = path.join(PROJECT_ROOT, 'public');

function loadEnv(): void {
  const p = path.join(PROJECT_ROOT, '.env');
  if (!fs.existsSync(p)) return;
  for (const raw of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const k = line.slice(0, eq).trim();
    let v = line.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    if (!(k in process.env)) process.env[k] = v;
  }
}

loadEnv();
const client = new SolPulseDataClient();

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

function sendJson(res: http.ServerResponse, status: number, payload: unknown): void {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, x-coingecko-key, x-coingecko-tier',
  });
  res.end(JSON.stringify(payload));
}

function cgOv(req: http.IncomingMessage): { apiKey?: string; tier?: ApiTier } {
  const k = typeof req.headers['x-coingecko-key'] === 'string' ? req.headers['x-coingecko-key'].trim() : '';
  const t = typeof req.headers['x-coingecko-tier'] === 'string' ? req.headers['x-coingecko-tier'].trim().toLowerCase() : '';
  const tier: ApiTier | undefined = t === 'pro' || t === 'demo' || t === 'public' ? t : undefined;
  return { apiKey: k || undefined, tier };
}

function serveStatic(reqPath: string, res: http.ServerResponse): boolean {
  const clean = reqPath === '/' ? '/index.html' : reqPath;
  const resolved = path.resolve(PUBLIC_DIR, `.${clean}`);
  if (!resolved.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return true;
  }
  if (!fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) return false;
  const ext = path.extname(resolved).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] ?? 'application/octet-stream' });
  fs.createReadStream(resolved).pipe(res);
  return true;
}

async function handleRoute(req: http.IncomingMessage, res: http.ServerResponse, url: URL): Promise<void> {
  const p = url.pathname;
  const ov = cgOv(req);

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, x-coingecko-key, x-coingecko-tier',
    });
    res.end();
    return;
  }

  if (p === '/api/health' && req.method === 'GET') {
    const [slot, solPrice] = await Promise.all([client.getSolanaSlot(), client.getSolPriceUsd(ov)]);
    sendJson(res, 200, {
      status: 'ok',
      service: 'SolPulse Research — Solana Analytics & Live Chart Studio',
      solanaMainnetSlot: slot,
      solPriceUsd: solPrice,
      coingeckoTier: ov.apiKey ? (ov.tier ?? 'pro') : client.getTier(),
      attribution: COINGECKO_ATTRIBUTION,
      timestamp: new Date().toISOString(),
    });
    return;
  }

  if (p === '/api/study/survival' && req.method === 'GET') {
    const study = await runLiveSurvivalStudy(client, ov);
    sendJson(res, 200, study);
    return;
  }

  if (p === '/api/brief/daily' && req.method === 'GET') {
    const brief = await runLiveDailyBrief(client, ov);
    sendJson(res, 200, brief);
    return;
  }

  if (p === '/api/pools/search' && req.method === 'GET') {
    const q = (url.searchParams.get('q') ?? '').trim();
    if (!q) {
      sendJson(res, 400, { error: 'Query parameter `q` is required.' });
      return;
    }
    const pools = await client.searchPools(q, ov);
    sendJson(res, 200, { pools, attribution: COINGECKO_ATTRIBUTION });
    return;
  }

  // Live Self-Updating Embeddable SVG Chart for Substack, Mirror, Blogs, GitHub READMEs
  if (p === '/embed/chart.svg' && req.method === 'GET') {
    const poolAddr = (url.searchParams.get('pool') ?? 'Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE').trim();
    const theme = url.searchParams.get('theme') === 'ink' ? 'ink' : 'editorial';
    const win = url.searchParams.get('window') ?? '7d';
    const timeframe: 'hour' | 'day' = win === '30d' ? 'day' : 'hour';
    const limit = win === '24h' ? 24 : win === '30d' ? 30 : 168;
    const windowLabel = win === '24h' ? '24H HOURLY' : win === '30d' ? '30D DAILY' : '7D HOURLY';

    const [pool, bars] = await Promise.all([
      client.getPool(poolAddr, ov),
      client.getPoolOhlcv(poolAddr, timeframe, limit, ov),
    ]);
    const svg = renderEmbeddablePoolSvg({ pool, bars, theme, windowLabel });
    res.writeHead(200, {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=120',
      'Access-Control-Allow-Origin': '*',
    });
    res.end(svg);
    return;
  }

  sendJson(res, 404, { error: `Unknown endpoint: ${req.method} ${p}` });
}

export function createServer(): http.Server {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
      if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/embed/')) {
        await handleRoute(req, res, url);
        return;
      }
      if (req.method === 'GET' && serveStatic(url.pathname, res)) return;
      if (req.method === 'GET' && serveStatic('/index.html', res)) return;
      res.writeHead(404);
      res.end('Not Found');
    } catch (err) {
      sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
    }
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const port = Number(process.env.PORT ?? 3100);
  const host = process.env.HOST ?? '0.0.0.0';
  createServer().listen(port, host, () => {
    console.log(`[SolPulse Research] Listening on http://${host}:${port} | CoinGecko tier: ${client.getTier()}`);
  });
}
