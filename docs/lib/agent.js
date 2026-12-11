// TailCheck agent core: resolve a token, gather CoinGecko market data +
// Solana onchain data, score risk with grounded figures, write a memo,
// and answer follow-up questions. Every number in the output traces to an
// API response; missing data is reported as missing, never invented.
import * as cg from './coingecko.js';
import { isMintAddress, onchainReport } from './solana.js';

// CoinGecko category display names don't always slugify to their IDs, and
// ecosystem/index categories make poor comparables — prefer thematic ones.
const CATEGORY_SLUGS = { 'Meme': 'meme-token', 'Solana Meme': 'solana-meme-coins', 'Dog-Themed': 'dog-themed-coins', 'Decentralized Finance (DeFi)': 'decentralized-finance-defi' };
async function comparablesFor(categories) {
  const ranked = [...categories].sort((a, b) =>
    (/Ecosystem|Index/.test(a) ? 1 : 0) - (/Ecosystem|Index/.test(b) ? 1 : 0));
  let lastErr;
  for (const cat of ranked.slice(0, 3)) {
    const slug = CATEGORY_SLUGS[cat] || cat.replace(/\s*\(.*\)\s*/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    try { const rows = await cg.marketsByCategory(slug); if (rows.length) return { category: cat, rows }; }
    catch (e) { lastErr = e; }
  }
  throw lastErr || new Error('no comparables');
}

const fmt$ = (n) => n == null ? 'n/a' : '$' + (Math.abs(n) >= 1e9 ? (n / 1e9).toFixed(2) + 'B' : Math.abs(n) >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : Math.abs(n) >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : n.toPrecision(4));
const pct = (n) => n == null ? 'n/a' : (n >= 0 ? '+' : '') + n.toFixed(2) + '%';

async function resolve(query) {
  if (isMintAddress(query)) {
    let coinData = null;
    try { coinData = await cg.coinByContract(query); } catch { /* unlisted long-tail token */ }
    return { mint: query, coin: coinData };
  }
  const s = await cg.search(query);
  const coins = (s.coins || []).slice(0, 6);
  if (!coins.length) throw new Error(`No CoinGecko match for "${query}"`);
  // Prefer an exact symbol match, then highest market-cap rank.
  const q = query.toLowerCase();
  coins.sort((a, b) => (b.symbol.toLowerCase() === q) - (a.symbol.toLowerCase() === q) || (a.market_cap_rank ?? 1e9) - (b.market_cap_rank ?? 1e9));
  const coinData = await cg.coin(coins[0].id);
  const mint = coinData.platforms?.solana || null;
  return { mint, coin: coinData, alternatives: coins.slice(1, 4).map(c => `${c.name} (${c.symbol})`) };
}

function riskFactors(m, oc, pools) {
  const f = []; // {label, points (risk 0-25), detail, source}
  const add = (label, points, detail, source) => f.push({ label, points, detail, source });
  if (m) {
    const liqRatio = m.marketCap && m.volume24h != null ? m.volume24h / m.marketCap : null;
    if (liqRatio != null) add('Liquidity (24h volume / market cap)', liqRatio > 0.1 ? 2 : liqRatio > 0.03 ? 8 : liqRatio > 0.01 ? 15 : 22,
      `${fmt$(m.volume24h)} volume vs ${fmt$(m.marketCap)} mcap = ${(liqRatio * 100).toFixed(1)}%`, 'CoinGecko market data');
    if (m.marketCap != null) add('Market size', m.marketCap > 1e9 ? 1 : m.marketCap > 1e8 ? 5 : m.marketCap > 1e7 ? 12 : 20,
      `Market cap ${fmt$(m.marketCap)}${m.rank ? `, rank #${m.rank}` : ''}`, 'CoinGecko market data');
    const vol = Math.max(Math.abs(m.change24h ?? 0), Math.abs(m.change7d ?? 0) / 2);
    add('Volatility', vol < 5 ? 3 : vol < 15 ? 9 : vol < 35 ? 16 : 23,
      `24h ${pct(m.change24h)}, 7d ${pct(m.change7d)}, 30d ${pct(m.change30d)}`, 'CoinGecko market data');
    if (m.athChangePct != null) add('Distance from ATH', m.athChangePct > -30 ? 4 : m.athChangePct > -70 ? 10 : 16,
      `${pct(m.athChangePct)} from ATH of ${fmt$(m.ath)}`, 'CoinGecko market data');
  } else {
    add('Market listing', 22, 'Not listed on CoinGecko — no verified price/market data', 'CoinGecko contract lookup');
  }
  if (oc?.mintInfo) {
    add('Mint authority', oc.mintInfo.mintAuthority ? 18 : 1,
      oc.mintInfo.mintAuthority ? `Still active (${oc.mintInfo.mintAuthority.slice(0, 8)}…) — supply can be inflated` : 'Renounced — supply is fixed',
      'Solana RPC getAccountInfo');
    add('Freeze authority', oc.mintInfo.freezeAuthority ? 15 : 1,
      oc.mintInfo.freezeAuthority ? 'Active — issuer can freeze holder accounts' : 'None — holders cannot be frozen',
      'Solana RPC getAccountInfo');
  }
  if (oc?.top10Pct != null) add('Holder concentration', oc.top10Pct < 25 ? 3 : oc.top10Pct < 45 ? 10 : oc.top10Pct < 65 ? 17 : 24,
    `Top 10 accounts hold ${oc.top10Pct.toFixed(1)}% of supply (top 1: ${oc.top1Pct.toFixed(1)}%)`, 'Solana RPC getTokenLargestAccounts');
  if (pools?.length) {
    const liq = pools.reduce((s, p) => s + (p.reserveUsd || 0), 0);
    add('DEX pool liquidity', liq > 5e6 ? 2 : liq > 5e5 ? 8 : liq > 5e4 ? 16 : 23,
      `${fmt$(liq)} across ${pools.length} Solana pools`, 'CoinGecko onchain pools');
  }
  const score = f.length ? Math.round(f.reduce((s, x) => s + x.points, 0) / (f.length * 25) * 100) : null;
  return { factors: f, score, band: score == null ? 'unknown' : score < 30 ? 'lower risk' : score < 55 ? 'moderate risk' : score < 75 ? 'high risk' : 'very high risk' };
}

export async function analyze(query) {
  const { mint, coin, alternatives } = await resolve(query.trim());
  const md = coin?.market_data;
  const market = md ? {
    price: md.current_price?.usd, marketCap: md.market_cap?.usd, volume24h: md.total_volume?.usd,
    change24h: md.price_change_percentage_24h, change7d: md.price_change_percentage_7d,
    change30d: md.price_change_percentage_30d, ath: md.ath?.usd, athChangePct: md.ath_change_percentage?.usd,
    circulating: md.circulating_supply, totalSupply: md.total_supply, rank: coin.market_cap_rank,
    categories: coin.categories?.filter(Boolean) || [],
  } : null;

  const [chart, onchain, poolsRes, comps] = await Promise.allSettled([
    coin ? cg.marketChart(coin.id, 30) : Promise.reject(new Error('no coin')),
    mint ? onchainReport(mint) : Promise.reject(new Error('no Solana mint found for this coin')),
    mint ? cg.onchainPools(mint) : Promise.reject(new Error('no mint')),
    market?.categories?.length ? comparablesFor(market.categories) : Promise.reject(new Error('no category')),
  ]);
  const pools = poolsRes.status === 'fulfilled'
    ? (poolsRes.value.data || []).slice(0, 6).map(p => ({
        name: p.attributes?.name, dex: p.relationships?.dex?.data?.id,
        reserveUsd: Number(p.attributes?.reserve_in_usd) || null,
        volume24h: Number(p.attributes?.volume_usd?.h24) || null,
        priceChange24h: Number(p.attributes?.price_change_percentage?.h24) || null,
      })) : null;

  const report = {
    query, mint, alternatives: alternatives || [],
    name: coin?.name || 'Unlisted Solana token', symbol: (coin?.symbol || '').toUpperCase(),
    image: coin?.image?.small || null, coingeckoId: coin?.id || null,
    market, chart: chart.status === 'fulfilled' ? chart.value.prices.map(p => p[1]) : null,
    onchain: onchain.status === 'fulfilled' ? onchain.value : { errors: [onchain.reason.message] },
    pools, poolsNote: pools ? null : 'DEX pool data needs a CoinGecko API key (free Demo or hackathon Analyst) — run the Node version with a key to enable.',
    comparables: comps.status === 'fulfilled' ? comps.value.rows.filter(c => c.id !== coin.id).slice(0, 5)
      .map(c => ({ name: c.name, symbol: c.symbol.toUpperCase(), marketCap: c.market_cap, change24h: c.price_change_percentage_24h })) : [],
    comparableCategory: comps.status === 'fulfilled' ? comps.value.category : null,
    apiTier: cg.tier(), generatedAt: new Date().toISOString(),
  };
  report.risk = riskFactors(market, report.onchain, pools);
  report.memo = writeMemo(report);
  return report;
}

function writeMemo(r) {
  const m = r.market, oc = r.onchain, lines = [];
  lines.push(`## ${r.name}${r.symbol ? ` (${r.symbol})` : ''} — due-diligence memo`);
  if (r.mint) lines.push(`Solana mint: \`${r.mint}\``);
  if (m) lines.push(`Price ${fmt$(m.price)} · market cap ${fmt$(m.marketCap)}${m.rank ? ` (rank #${m.rank})` : ''} · 24h volume ${fmt$(m.volume24h)}. Moves: 24h ${pct(m.change24h)}, 7d ${pct(m.change7d)}, 30d ${pct(m.change30d)}; ${pct(m.athChangePct)} from ATH. [CoinGecko]`);
  else lines.push(`No CoinGecko market listing found for this mint — treat any quoted price as unverified. [CoinGecko contract lookup]`);
  if (oc?.supply) lines.push(`Onchain supply ${oc.supply.uiAmountString} (decimals ${oc.supply.decimals}). Mint authority ${oc.mintInfo?.mintAuthority ? 'ACTIVE — supply can grow' : 'renounced'}. Freeze authority ${oc.mintInfo?.freezeAuthority ? 'ACTIVE' : 'none'}. Top-10 holder concentration ${oc.top10Pct != null ? oc.top10Pct.toFixed(1) + '%' : 'n/a'}. [Solana RPC]`);
  if (r.pools?.length) lines.push(`DEX liquidity ${fmt$(r.pools.reduce((s, p) => s + (p.reserveUsd || 0), 0))} across ${r.pools.length} pools; deepest: ${r.pools[0].name}. [CoinGecko onchain]`);
  if (r.comparables.length) lines.push(`Same-category comparables (${r.comparableCategory}): ` + r.comparables.map(c => `${c.symbol} ${fmt$(c.marketCap)} (${pct(c.change24h)} 24h)`).join(', ') + '. [CoinGecko categories]');
  lines.push(`**Risk score ${r.risk.score ?? 'n/a'}/100 — ${r.risk.band}.** Biggest flags: ` +
    [...r.risk.factors].sort((a, b) => b.points - a.points).slice(0, 3).map(f => `${f.label.toLowerCase()} (${f.detail})`).join('; ') + '.');
  lines.push(`_Not financial advice. Figures generated ${r.generatedAt} from CoinGecko API + Solana mainnet RPC._`);
  return lines.join('\n\n');
}

// Grounded Q&A over the last report. Optional LLM rewrite if GEMINI_API_KEY set.
export async function chat(question, r) {
  const q = question.toLowerCase(), m = r.market, oc = r.onchain;
  const has = (...ws) => ws.some(w => q.includes(w));
  let answer;
  if (has('why', 'move', 'pump', 'dump', 'naik', 'turun'))
    answer = `${r.symbol || r.name} moved ${pct(m?.change24h)} in 24h and ${pct(m?.change7d)} in 7d on ${fmt$(m?.volume24h)} of volume (CoinGecko). ` +
      (r.comparables.length ? `Its category peers moved ${r.comparables.map(c => `${c.symbol} ${pct(c.change24h)}`).join(', ')} in the same window, so ${Math.abs(m?.change24h ?? 0) > 10 && r.comparables.every(c => Math.abs(c.change24h ?? 0) < 5) ? 'this looks token-specific rather than sector-wide' : 'part of this tracks the wider category'}.` : 'No category comparables available to separate token-specific from sector moves.');
  else if (has('risk', 'safe', 'rug', 'aman'))
    answer = `Risk score ${r.risk.score}/100 (${r.risk.band}). ` + r.risk.factors.map(f => `${f.label}: ${f.detail} [${f.source}]`).join(' ');
  else if (has('holder', 'whale', 'concentration'))
    answer = oc?.top10Pct != null ? `Top 10 accounts hold ${oc.top10Pct.toFixed(1)}% of supply; the largest holds ${oc.top1Pct.toFixed(1)}% (Solana RPC getTokenLargestAccounts). Note: top accounts often include DEX pools and exchange wallets.` : 'Holder data unavailable for this token.';
  else if (has('liquid', 'pool', 'dex', 'sell'))
    answer = r.pools?.length ? `DEX liquidity totals ${fmt$(r.pools.reduce((s, p) => s + (p.reserveUsd || 0), 0))} across ${r.pools.length} Solana pools (CoinGecko onchain). 24h CEX+DEX volume is ${fmt$(m?.volume24h)}.` : `24h volume is ${fmt$(m?.volume24h)} vs ${fmt$(m?.marketCap)} market cap (CoinGecko). ${r.poolsNote || ''}`;
  else if (has('supply', 'mint', 'inflation', 'freeze'))
    answer = oc?.supply ? `Onchain supply is ${oc.supply.uiAmountString}. Mint authority: ${oc.mintInfo?.mintAuthority ? 'active — issuer can mint more' : 'renounced — fixed supply'}. Freeze authority: ${oc.mintInfo?.freezeAuthority ? 'active' : 'none'}. (Solana RPC)` : 'Onchain supply data unavailable.';
  else if (has('price', 'harga', 'worth', 'mcap', 'market cap'))
    answer = m ? `${r.name} trades at ${fmt$(m.price)} with a ${fmt$(m.marketCap)} market cap${m.rank ? ` (rank #${m.rank})` : ''}, ${pct(m.change24h)} in 24h (CoinGecko).` : 'No CoinGecko price for this token.';
  else if (has('compare', 'peer', 'similar', 'category'))
    answer = r.comparables.length ? `Category: ${r.comparableCategory}. Peers by market cap: ` + r.comparables.map(c => `${c.name} (${c.symbol}) ${fmt$(c.marketCap)}, ${pct(c.change24h)} 24h`).join('; ') + ' (CoinGecko).' : 'No category comparables found.';
  else
    answer = `I can answer grounded questions about ${r.name}: try "why did it move?", "how risky is it?", "who holds it?", "is it liquid?", "can supply inflate?", or "compare it to peers". Headline: price ${fmt$(m?.price)}, risk ${r.risk.score}/100 (${r.risk.band}).`;
  return { answer, llm: false };
}
