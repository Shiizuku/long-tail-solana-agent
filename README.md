# 🔎 TailCheck — Solana Token Due-Diligence Agent

Built for the **Superteam × CoinGecko "Long Tail" hackathon** (AI Agents with
CoinGecko Data track), 1–15 Dec 2026.

Paste a Solana token symbol or mint address. TailCheck's agent gathers live
CoinGecko market data **and** Solana mainnet onchain data, scores the token's
risk with fully grounded figures, writes a due-diligence memo you can copy
anywhere, answers follow-up questions ("why did it move?", "can supply
inflate?", "who holds it?"), and keeps a watchlist brief. Every number traces
to an API response — missing data is reported as missing, never invented.
That matters most exactly where this hackathon points: the long tail of
small, newly-listed, and unlisted Solana tokens, where a wrong figure is a rug.

## Run it (30 seconds, zero keys)

Requires Node.js ≥ 18. No dependencies to install.

```bash
git clone https://github.com/Shiizuku/long-tail-solana-agent.git
cd long-tail-solana-agent
npm start
# open http://localhost:3000
```

Try `JUP`, `BONK`, or paste any Solana mint address (e.g. BONK's
`DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263`). Unlisted mints still get an
onchain-only report — the agent says plainly that no verified market data
exists instead of making a price up.

### Optional keys (`.env`, see `.env.example`)

| Variable | Effect |
|---|---|
| _(none)_ | CoinGecko public API, rate-limited; everything except DEX pools works |
| `COINGECKO_DEMO_API_KEY` | Free Demo key: higher limits + onchain DEX pool data |
| `COINGECKO_PRO_API_KEY` | Pro/Analyst key (hackathon builders get Analyst free until 31 Dec 2026) |
| `SOLANA_RPC_URL` | Your own RPC endpoint (public mainnet-beta rate-limits holder queries) |
| `PORT` | Default `3000` |

## What the agent does

1. **Resolve** — symbol → CoinGecko search (exact-symbol match preferred) →
   Solana mint from the coin's platform data; or mint → CoinGecko contract
   lookup, with an honest "unlisted" path.
2. **Gather** — CoinGecko price/market cap/volume/ATH/categories, 30-day
   market chart, same-category comparables, onchain DEX pools (with key);
   Solana RPC supply, mint/freeze authority parsed from the mint account,
   largest-holder concentration, recent activity.
3. **Score** — transparent 0–100 risk score from up to 8 weighted factors
   (liquidity ratio, market size, volatility, ATH distance, mint authority,
   freeze authority, holder concentration, DEX liquidity). Each factor shows
   its figure and its source.
4. **Report** — a copyable Markdown memo, a dashboard with sparkline, and a
   grounded Q&A chat. Watchlist tokens can be re-checked in one brief.

Responses are cached for 60s and every upstream failure degrades to a clear
message (rate limit, key needed, RPC limit) instead of a broken page.

## How CoinGecko API is used

CoinGecko data is the product's market brain — the risk score, memo, peers,
and "why did it move" answers are all computed from it:

- `GET /search` — resolve symbols/names to coin IDs
- `GET /coins/{id}` — price, market cap, volume, 24h/7d/30d moves, ATH,
  categories, and the Solana mint address (`platforms.solana`)
- `GET /coins/solana/contract/{mint}` — identify tokens by mint address,
  including detecting unlisted long-tail tokens
- `GET /coins/{id}/market_chart` — 30-day price sparkline
- `GET /coins/markets?category=…` — same-category comparables (with
  display-name → category-ID mapping and thematic-category preference)
- `GET /onchain/networks/solana/tokens/{mint}/pools` — DEX pool liquidity
  (Demo/Analyst key; the app runs without it and says so)

Key tiers auto-detect: public → Demo (`x-cg-demo-api-key`) → Pro/Analyst
(`x-cg-pro-api-key`, `pro-api.coingecko.com`). Attribution "Data by CoinGecko
API" is shown in the UI footer and memo sources are cited inline.

## How Solana is used

Read-only mainnet JSON-RPC (no wallet, no signing, no funds ever move):

- `getTokenSupply` — true onchain supply/decimals
- `getAccountInfo` on the mint — parses the SPL mint layout to detect live
  **mint authority** (supply can inflate) and **freeze authority** (issuer
  can freeze holders), the two classic long-tail rug vectors
- `getTokenLargestAccounts` — top-1/top-10 holder concentration
- `getSignaturesForAddress` — recent onchain activity

## Architecture

```
public/          single-page UI (vanilla JS, canvas sparkline)
server.js        zero-dependency Node HTTP server + .env loader
lib/agent.js     resolve → gather → risk score → memo → grounded chat
lib/coingecko.js CoinGecko client (tier auto-detect, 60s cache)
lib/solana.js    Solana RPC reads + SPL mint parsing
```

## Screenshots

Sample agent output (live data, captured during development):

![BONK memo](docs/screenshots/bonk-memo.png)
![JUP risk factors](docs/screenshots/jup-risk.png)

## Notes

- Built from scratch during the hackathon window (Dec 2026).
- Not financial advice. Risk scores are heuristics over public data; the
  memo always shows the underlying figures so you can judge for yourself.
- MIT licensed.
