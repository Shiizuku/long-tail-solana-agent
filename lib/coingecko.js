// CoinGecko API client. Works keyless (public, rate-limited), with a free
// Demo key, or with a Pro/Analyst key (e.g. the hackathon Analyst access).
// Key type is auto-detected from the env vars; see .env.example.

const cache = new Map();
const TTL = 60_000;

function config() {
  if (process.env.COINGECKO_PRO_API_KEY)
    return { base: 'https://pro-api.coingecko.com/api/v3', headers: { 'x-cg-pro-api-key': process.env.COINGECKO_PRO_API_KEY }, tier: 'pro' };
  if (process.env.COINGECKO_DEMO_API_KEY)
    return { base: 'https://api.coingecko.com/api/v3', headers: { 'x-cg-demo-api-key': process.env.COINGECKO_DEMO_API_KEY }, tier: 'demo' };
  return { base: 'https://api.coingecko.com/api/v3', headers: {}, tier: 'public' };
}

async function cg(path) {
  const hit = cache.get(path);
  if (hit && Date.now() - hit.at < TTL) return hit.data;
  const { base, headers } = config();
  const res = await fetch(base + path, { headers: { accept: 'application/json', ...headers } });
  if (res.status === 429) throw Object.assign(new Error('CoinGecko rate limit hit — wait a minute or add a free Demo/Analyst key in .env'), { code: 'RATE_LIMIT' });
  if (res.status === 401) throw Object.assign(new Error('CoinGecko endpoint needs an API key (onchain data). Add COINGECKO_DEMO_API_KEY or COINGECKO_PRO_API_KEY to .env'), { code: 'NEEDS_KEY' });
  if (!res.ok) throw new Error(`CoinGecko ${res.status} on ${path}`);
  const data = await res.json();
  cache.set(path, { at: Date.now(), data });
  return data;
}

export const tier = () => config().tier;
export const search = (q) => cg(`/search?query=${encodeURIComponent(q)}`);
export const coin = (id) => cg(`/coins/${id}?localization=false&tickers=false&market_data=true&community_data=false&developer_data=false&sparkline=false`);
export const coinByContract = (mint) => cg(`/coins/solana/contract/${mint}`);
export const marketChart = (id, days = 30) => cg(`/coins/${id}/market_chart?vs_currency=usd&days=${days}`);
export const marketsByCategory = (cat) => cg(`/coins/markets?vs_currency=usd&category=${encodeURIComponent(cat)}&order=market_cap_desc&per_page=8&page=1&price_change_percentage=24h,7d`);
export const trending = () => cg(`/search/trending`);
// Onchain (GeckoTerminal) data — needs a key; callers degrade gracefully.
export const onchainToken = (mint) => cg(`/onchain/networks/solana/tokens/${mint}`);
export const onchainPools = (mint) => cg(`/onchain/networks/solana/tokens/${mint}/pools?page=1`);
