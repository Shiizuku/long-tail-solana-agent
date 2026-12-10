const $ = (id) => document.getElementById(id);
const fmt$ = (n) => n == null ? 'n/a' : '$' + (Math.abs(n) >= 1e9 ? (n/1e9).toFixed(2)+'B' : Math.abs(n) >= 1e6 ? (n/1e6).toFixed(2)+'M' : Math.abs(n) >= 1e3 ? (n/1e3).toFixed(1)+'K' : n.toPrecision(4));
const pct = (n) => n == null ? 'n/a' : `<span class="${n>=0?'up':'down'}">${n>=0?'+':''}${n.toFixed(2)}%</span>`;
let report = null;

async function analyze(q) {
  $('status').textContent = 'Agent gathering CoinGecko + Solana data…';
  $('out').hidden = true;
  try {
    const r = await fetch('/api/analyze?q=' + encodeURIComponent(q));
    const data = await r.json();
    if (!r.ok) throw new Error(data.error || r.status);
    report = data; render(data);
    $('status').textContent = `Done · CoinGecko tier: ${data.apiTier} · ${new Date(data.generatedAt).toLocaleTimeString()}`;
  } catch (e) { $('status').textContent = '⚠ ' + e.message; }
}

function render(r) {
  $('out').hidden = false;
  const m = r.market;
  $('head').innerHTML = `<h2>${r.image ? `<img src="${r.image}" alt="">` : ''} ${r.name} ${r.symbol ? `(${r.symbol})` : ''}</h2>
    ${r.mint ? `<p class="mono">mint: ${r.mint}</p>` : '<p>No Solana mint found on CoinGecko for this coin.</p>'}
    ${m ? `<p class="big">${fmt$(m.price)} <small>24h ${pct(m.change24h)} · 7d ${pct(m.change7d)} · 30d ${pct(m.change30d)}</small></p>
    <p>Market cap ${fmt$(m.marketCap)}${m.rank ? ` · rank #${m.rank}` : ''} · 24h volume ${fmt$(m.volume24h)} · ATH ${fmt$(m.ath)} (${pct(m.athChangePct)})</p>`
    : '<p>No CoinGecko market listing — unlisted long-tail token.</p>'}
    ${r.alternatives.length ? `<p class="dim">Other matches: ${r.alternatives.join(', ')}</p>` : ''}`;

  const s = r.risk.score;
  $('gauge').innerHTML = s == null ? 'n/a' :
    `<div class="bar"><div style="width:${s}%;background:${s<30?'#3fb96b':s<55?'#e0a800':s<75?'#e06c00':'#d93a3a'}"></div></div>
     <p class="big">${s}/100 <small>${r.risk.band}</small></p>`;
  $('factors').innerHTML = '<table>' + r.risk.factors.map(f =>
    `<tr><td>${f.label}</td><td>${f.detail}<br><span class="dim">${f.source}</span></td><td>${f.points}/25</td></tr>`).join('') + '</table>';

  drawSpark(r.chart);
  $('market').innerHTML = m?.categories?.length ? `<p class="dim">Categories: ${m.categories.join(', ')}</p>` : '';

  const oc = r.onchain;
  $('onchain').innerHTML = oc?.supply ? `<table>
    <tr><td>Supply</td><td>${Number(oc.supply.uiAmountString).toLocaleString()} (decimals ${oc.supply.decimals})</td></tr>
    <tr><td>Mint authority</td><td>${oc.mintInfo?.mintAuthority ? '⚠ active — supply can inflate' : '✅ renounced'}</td></tr>
    <tr><td>Freeze authority</td><td>${oc.mintInfo?.freezeAuthority ? '⚠ active' : '✅ none'}</td></tr>
    <tr><td>Top 1 / Top 10 holders</td><td>${oc.top1Pct?.toFixed(1)}% / ${oc.top10Pct?.toFixed(1)}%</td></tr>
    ${oc.recentTx ? `<tr><td>Recent activity</td><td>${oc.recentTx.count} txs, latest ${new Date(oc.recentTx.latestBlockTime*1000).toLocaleString()}</td></tr>` : ''}
    </table>${oc.topHolders ? '<p class="dim">Largest accounts often include DEX pools / exchanges.</p>' : ''}
    ${oc.errors?.length ? `<p class="dim">Unavailable right now: ${oc.errors.join('; ')} (public RPC rate limit — set SOLANA_RPC_URL for a dedicated endpoint)</p>` : ''}`
    : `<p>${(oc?.errors || ['No onchain data']).join('<br>')}</p>`;

  $('pools').innerHTML = r.pools?.length ? '<table>' + r.pools.map(p =>
    `<tr><td>${p.name}</td><td>${p.dex || ''}</td><td>${fmt$(p.reserveUsd)} liq</td><td>${pct(p.priceChange24h)}</td></tr>`).join('') + '</table>'
    : `<p class="dim">${r.poolsNote || 'No pool data.'}</p>`;
  $('peers').innerHTML = r.comparables.length ? '<h3>Category peers</h3><table>' + r.comparables.map(c =>
    `<tr><td>${c.name} (${c.symbol})</td><td>${fmt$(c.marketCap)}</td><td>${pct(c.change24h)}</td></tr>`).join('') + '</table>' : '';

  $('memo').innerHTML = r.memo.split('\n\n').map(p =>
    p.startsWith('## ') ? `<h3>${p.slice(3)}</h3>` : `<p>${p.replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>').replace(/`([^`]+)`/g,'<code>$1</code>').replace(/_(.+?)_/g,'<em>$1</em>')}</p>`).join('');
  $('chatlog').innerHTML = '';
}

function drawSpark(prices) {
  const c = $('spark'), ctx = c.getContext('2d');
  ctx.clearRect(0, 0, c.width, c.height);
  if (!prices?.length) { ctx.fillText('No chart data', 10, 20); return; }
  const min = Math.min(...prices), max = Math.max(...prices), pad = (max - min) * 0.1 || 1;
  ctx.beginPath(); ctx.strokeStyle = prices.at(-1) >= prices[0] ? '#3fb96b' : '#d93a3a'; ctx.lineWidth = 2;
  prices.forEach((p, i) => {
    const x = i / (prices.length - 1) * (c.width - 8) + 4;
    const y = c.height - 8 - (p - min + pad) / (max - min + 2 * pad) * (c.height - 16);
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  });
  ctx.stroke();
}

$('f').onsubmit = (e) => { e.preventDefault(); if ($('q').value.trim()) analyze($('q').value.trim()); };
document.querySelectorAll('.chips button').forEach(b => b.onclick = () => { $('q').value = b.dataset.q; analyze(b.dataset.q); });
$('copy').onclick = () => navigator.clipboard.writeText(report.memo);
$('chatf').onsubmit = async (e) => {
  e.preventDefault();
  const q = $('chatq').value.trim(); if (!q) return;
  $('chatlog').innerHTML += `<p><strong>You:</strong> ${q}</p>`;
  $('chatq').value = '';
  const r = await fetch('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ question: q }) });
  const d = await r.json();
  $('chatlog').innerHTML += `<p><strong>Agent:</strong> ${d.answer || d.error}</p>`;
};

// Watchlist (localStorage) + on-demand brief
const getWatch = () => JSON.parse(localStorage.getItem('tailcheck-watch') || '[]');
$('watch').onclick = () => {
  const w = getWatch(), key = report.mint || report.symbol;
  if (key && !w.includes(key)) { w.push(key); localStorage.setItem('tailcheck-watch', JSON.stringify(w)); }
  renderWatch();
};
function renderWatch() {
  const w = getWatch();
  $('watchlist').innerHTML = w.length ? 'Watching: ' + w.map(x => `<code>${x.length > 20 ? x.slice(0,8)+'…' : x}</code>`).join(' ') : 'No watched tokens yet.';
}
$('brief').onclick = async () => {
  const w = getWatch(); if (!w.length) return;
  $('watchlist').textContent = 'Agent re-checking watched tokens…';
  const rows = [];
  for (const key of w) {
    try {
      const r = await (await fetch('/api/analyze?q=' + encodeURIComponent(key))).json();
      rows.push(`<p><strong>${r.symbol || r.name}</strong> ${fmt$(r.market?.price)} · 24h ${pct(r.market?.change24h)} · risk ${r.risk.score}/100 (${r.risk.band})</p>`);
    } catch (e) { rows.push(`<p>${key}: ${e.message}</p>`); }
  }
  $('watchlist').innerHTML = rows.join('');
};
renderWatch();
