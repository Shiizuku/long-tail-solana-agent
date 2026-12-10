# Superteam submission draft — Long Tail: AI Agents with CoinGecko Data

**Project name:** TailCheck — Solana Token Due-Diligence Agent

**One-liner:** Paste any Solana symbol or mint address; the agent cross-checks
CoinGecko market data against Solana mainnet (supply, mint/freeze authority,
holder concentration), scores the risk with grounded figures, writes a
due-diligence memo, and answers follow-up questions — built for the long tail
where unlisted tokens and live mint authorities are where people get rugged.

**Track fit (AI Agents with CoinGecko Data):** an agent that does real
research work on live market + onchain data. Every number in its memo, risk
score, and chat answers traces to a CoinGecko API response or a Solana RPC
read, cited inline; missing data (unlisted token, rate limit, key-gated
pools) is reported as missing rather than invented — groundedness is the
product. It also monitors: watchlist tokens get a one-click re-check brief.

**What it uses**
- CoinGecko API: search, coin market data, contract lookup by Solana mint,
  30-day market chart, category comparables, onchain DEX pools (key tier
  auto-detected: public / Demo / Analyst).
- Solana: read-only mainnet RPC — token supply, SPL mint-account parsing for
  mint & freeze authority, largest-holder concentration, recent activity.
  No wallet, no signing.

**Demo instructions**
1. `git clone https://github.com/Shiizuku/long-tail-solana-agent.git && cd long-tail-solana-agent && npm start`
2. Open http://localhost:3000 — no API key needed.
3. Analyze `JUP`, then paste a mint address (e.g. BONK
   `DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263`), then ask the agent
   "why did it move?" and "can supply inflate?".
4. Optional: add a free CoinGecko Demo key (or hackathon Analyst key) to
   `.env` to unlock DEX pool liquidity.

**Links**
- Repo: https://github.com/Shiizuku/long-tail-solana-agent
- Live demo: _TODO — deploy (any static+Node host) or link repo per listing rules_
- Demo video (≤3 min): _TODO — record: analyze JUP → paste unknown mint →
  risk flags → ask "why did it move?" → watchlist brief_

**Checklist before submitting (deadline 15 Dec 2026, 23:59 UTC)**
- [ ] Claim free Analyst key via access form (by 12 Dec 23:59 UTC) and test pool data with it
- [ ] Deploy live demo OR confirm repo link is acceptable
- [ ] Record ≤3-min demo video, public link
- [ ] Replace README sample screenshots with real UI screenshots if possible
- [ ] Post progress on X tagging @coingecko_api and @superteam
- [ ] Submit through the track listing: https://superteam.fun/earn/listing/long-tail-ai-agents-with-coingecko-data/
