// SolPulse Research — Editorial Analytics & Live SVG Chart Studio Frontend

const state = {
  cgKey: '',
  cgTier: 'public',
  lastStudy: null,
  lastBrief: null,
  embedLoaded: false,
  briefLoaded: false,
};

const $ = (id) => document.getElementById(id);

function fmtUsd(n) {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  return `$${Math.round(n).toLocaleString('en-US')}`;
}

function esc(s) {
  return String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

async function api(url) {
  const headers = {};
  if (state.cgKey) {
    headers['x-coingecko-key'] = state.cgKey;
    headers['x-coingecko-tier'] = state.cgTier;
  }
  const res = await fetch(url, { headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

async function loadHealth() {
  try {
    const h = await api('/api/health');
    $('hdr-slot').textContent = h.solanaMainnetSlot ? h.solanaMainnetSlot.toLocaleString('en-US') : '—';
    $('hdr-sol').textContent = h.solPriceUsd ? `$${h.solPriceUsd.toFixed(2)}` : '—';
  } catch {
    $('hdr-slot').textContent = 'err';
  }
}

function drawSurvivalCurve(depthCurve) {
  const canvas = $('survival-canvas');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(460, Math.round(rect.width || 720));
  const height = 285;
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  canvas.style.height = `${height}px`;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  if (!depthCurve || depthCurve.length === 0) return;

  const padL = 52;
  const padR = 24;
  const padTop = 22;
  const padBot = 36;
  const plotW = width - padL - padR;
  const plotH = height - padTop - padBot;

  const yOf = (pct) => padTop + (1 - pct / 100) * plotH;

  // Grid lines
  ctx.strokeStyle = '#ece7dd';
  ctx.lineWidth = 1;
  ctx.fillStyle = '#767268';
  ctx.font = '11px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  for (const pct of [0, 25, 50, 75, 100]) {
    const y = yOf(pct);
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(width - padR, y);
    ctx.stroke();
    ctx.fillText(`${pct}%`, padL - 8, y + 4);
  }

  // Grouped editorial bar pairs for each depth threshold
  const n = depthCurve.length;
  const groupW = plotW / n;
  const barW = Math.min(34, groupW * 0.34);

  depthCurve.forEach((pt, i) => {
    const center = padL + i * groupW + groupW / 2;

    // New launches bar (burgundy)
    const yNew = yOf(pt.newLaunchPct);
    ctx.fillStyle = '#9b2226';
    ctx.fillRect(center - barW - 2, yNew, barW, yOf(0) - yNew);
    ctx.fillStyle = '#9b2226';
    ctx.textAlign = 'center';
    ctx.font = '10px "JetBrains Mono", monospace';
    ctx.fillText(`${pt.newLaunchPct.toFixed(0)}%`, center - barW / 2 - 2, Math.max(padTop + 10, yNew - 5));

    // Established bar (navy)
    const yEst = yOf(pt.establishedPct);
    ctx.fillStyle = '#1d3557';
    ctx.fillRect(center + 2, yEst, barW, yOf(0) - yEst);
    ctx.fillStyle = '#1d3557';
    ctx.fillText(`${pt.establishedPct.toFixed(0)}%`, center + barW / 2 + 2, Math.max(padTop + 10, yEst - 5));

    // X-axis label
    ctx.fillStyle = '#4a4843';
    ctx.font = '11px "JetBrains Mono", monospace';
    ctx.fillText(pt.label, center, height - 12);
  });
}

async function loadSurvivalStudy() {
  const btn = $('btn-refresh-study');
  btn.disabled = true;
  btn.textContent = 'Computing Live Cohort...';
  try {
    const data = await api('/api/study/survival');
    state.lastStudy = data;
    const h = data.headlineMetrics;

    $('study-timestamp').textContent = `Live snapshot: ${data.sampleSize.totalUniquePools} unique Solana pools (${data.sampleSize.newLaunchCohort} new launches · ${data.sampleSize.establishedCohort} established) · Slot ${data.solanaSlot?.toLocaleString('en-US') ?? '—'}`;
    $('st-surv10k').textContent = `${h.newLaunchSurvival10kPct.toFixed(1)}%`;
    $('st-cohort-n').textContent = `${data.sampleSize.newLaunchCohort} newly launched pools`;
    $('st-new-med').textContent = fmtUsd(h.newLaunchMedianTvlUsd);
    $('st-est-med').textContent = `vs ${fmtUsd(h.establishedMedianTvlUsd)} established`;
    $('st-revoked').textContent = h.sampledRevokedMintPct !== null ? `${h.sampledRevokedMintPct.toFixed(0)}%` : 'N/A';
    $('st-spoofed').textContent = String(data.sampleSize.spoofedFlaggedCount);
    $('st-top-venue').textContent = `Top flow: ${h.topActiveVenueByVolume}`;

    $('study-findings-list').innerHTML = data.editorialFindings.map((f) => `<li>${esc(f)}</li>`).join('');
    drawSurvivalCurve(data.depthCurve);

    $('venue-table-body').innerHTML = data.byVenue
      .map(
        (v) => `
      <tr>
        <td><strong>${esc(v.dexId)}</strong>${v.spoofedCount > 0 ? ` <span class="accent-burgundy mono" style="font-size:11px;">(${v.spoofedCount} spoof stripped)</span>` : ''}</td>
        <td class="num">${v.poolCount}</td>
        <td class="num">${v.survived10kPct.toFixed(1)}%</td>
        <td class="num">${v.survived50kPct.toFixed(1)}%</td>
        <td class="num">${fmtUsd(v.medianReserveUsd)}</td>
        <td class="num">${fmtUsd(v.medianVolume24hUsd)}</td>
        <td class="num"><strong>${fmtUsd(v.totalVolume24hUsd)}</strong></td>
        <td class="num">${v.medianTurnover24h.toFixed(2)}x</td>
        <td class="num">${v.avgBuyRatioPct.toFixed(0)}%</td>
      </tr>`
      )
      .join('');
  } catch (err) {
    $('study-findings-list').innerHTML = `<li class="accent-burgundy">Error: ${esc(err.message)}</li>`;
  } finally {
    btn.disabled = false;
    btn.textContent = 'Recompute Live Cohort Study';
  }
}

function updateEmbedPreview() {
  const pool = $('em-pool').value.trim();
  const theme = $('em-theme').value;
  const win = $('em-window').value;
  const relUrl = `/embed/chart.svg?pool=${encodeURIComponent(pool)}&theme=${encodeURIComponent(theme)}&window=${encodeURIComponent(win)}`;
  const fullUrl = `${window.location.origin}${relUrl}`;

  $('em-preview-img').src = `${relUrl}&_t=${Date.now()}`;
  $('em-open-raw').href = relUrl;
  $('em-md-code').textContent = `![Solana Live Pool Chart — Data by CoinGecko API](${fullUrl})`;
  $('em-html-code').textContent = `<figure>\n  <img src="${fullUrl}" alt="Solana live pool chart powered by CoinGecko API" width="680" />\n  <figcaption>Live data by <a href="https://www.coingecko.com/en/api">CoinGecko API</a> via SolPulse Research</figcaption>\n</figure>`;
  state.embedLoaded = true;
}

async function loadDailyBrief() {
  const btn = $('btn-refresh-brief');
  btn.disabled = true;
  btn.textContent = 'Generating Edition...';
  try {
    const data = await api('/api/brief/daily');
    state.lastBrief = data;
    state.briefLoaded = true;
    $('brief-headline').textContent = data.headline;
    $('brief-md-pre').textContent = data.markdownReport;
    $('brief-thread-list').innerHTML = data.xThread
      .map((t) => `<div class="tweet-card">${esc(t)}</div>`)
      .join('');
  } catch (err) {
    $('brief-md-pre').textContent = `Error: ${err.message}`;
  } finally {
    btn.disabled = false;
    btn.textContent = 'Regenerate Live Daily Brief';
  }
}

function switchTab(id) {
  document.querySelectorAll('.nav-link').forEach((b) => b.classList.toggle('is-active', b.dataset.tab === id));
  document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('is-active', p.id === `panel-${id}`));
  if (id === 'embed' && !state.embedLoaded) updateEmbedPreview();
  if (id === 'brief' && !state.briefLoaded) loadDailyBrief();
}

document.querySelectorAll('.nav-link').forEach((b) => b.addEventListener('click', () => switchTab(b.dataset.tab)));
$('btn-refresh-study').addEventListener('click', loadSurvivalStudy);
$('btn-export-study').addEventListener('click', () => {
  if (!state.lastStudy) return;
  const blob = new Blob([JSON.stringify(state.lastStudy, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `solpulse-survival-study-${Date.now()}.json`;
  a.click();
});

$('btn-render-embed').addEventListener('click', updateEmbedPreview);
document.querySelectorAll('.em-preset').forEach((b) =>
  b.addEventListener('click', () => {
    document.querySelectorAll('.em-preset').forEach((x) => x.classList.remove('is-active'));
    b.classList.add('is-active');
    $('em-pool').value = b.dataset.pool;
    updateEmbedPreview();
  })
);
$('em-theme').addEventListener('change', updateEmbedPreview);
$('em-window').addEventListener('change', updateEmbedPreview);
$('btn-copy-md-embed').addEventListener('click', () => navigator.clipboard?.writeText($('em-md-code').textContent));
$('btn-copy-html-embed').addEventListener('click', () => navigator.clipboard?.writeText($('em-html-code').textContent));

$('btn-refresh-brief').addEventListener('click', loadDailyBrief);
$('btn-copy-brief-md').addEventListener('click', () => navigator.clipboard?.writeText(state.lastBrief?.markdownReport || ''));
$('btn-copy-thread').addEventListener('click', () => navigator.clipboard?.writeText((state.lastBrief?.xThread || []).join('\n\n---\n\n')));

$('btn-open-key').addEventListener('click', () => $('key-modal').classList.remove('is-hidden'));
$('btn-close-key').addEventListener('click', () => $('key-modal').classList.add('is-hidden'));
$('btn-save-key').addEventListener('click', () => {
  state.cgTier = $('cg-tier').value;
  state.cgKey = $('cg-key').value.trim();
  $('key-modal').classList.add('is-hidden');
  loadHealth();
});
$('btn-clear-key').addEventListener('click', () => {
  state.cgKey = '';
  state.cgTier = 'public';
  $('cg-key').value = '';
  $('key-modal').classList.add('is-hidden');
  loadHealth();
});

window.addEventListener('resize', () => {
  if (state.lastStudy) drawSurvivalCurve(state.lastStudy.depthCurve);
});

loadHealth();
loadSurvivalStudy();
