# CallIt — prediction markets between friends

**Solana Perps & Prediction Markets Hackathon** · main track + PREDICT Spark bounty
**Hard deadline: Tue 8 Dec 2026, 4:00pm ET = Wed 9 Dec 04:00 WIB.** Internal target: submit by **Mon 8 Dec 20:00 WIB**.

> **Spark plan — resolved 4 Dec (read before building anything "perps"):**
> Han's decision was "main track AND PREDICT Spark in one submission." That is
> exactly what this design already does — every submission is auto-entered in the
> main track, and the submit form lets you select the Spark sponsor track. **No
> separate perp build is needed or useful:** the live hackathon page (fetched
> directly, 4 Dec 14:47 UTC) lists the Spark bounty as *"Best use of the pm-AMM —
> $1,000 investment"*, judged by the Spark team on pm-AMM traction/integration.
> PREDICT has exactly one product — the open-source pm-AMM (sparkfun-labs/pm-amm);
> **there is no PREDICT perp DEX or perp SDK** (MetaDAO proposal PREDICT-002 moved
> exactly $1,000 to sponsor this bounty). A circulating claim that Spark is $5,000
> and requires a "perp DEX API/SDK" appears nowhere on the live page and matches no
> public source — see RESEARCH.md addendum. Integrating Drift/Phoenix perps would
> earn zero Spark credit, so it is **descoped**. Optional stretch only, if time
> remains after everything else: a read-only perps funding/mark ticker in the
> stats bar as main-track decoration.

## Concept

Anyone can create a YES/NO prediction market in under a minute and share a link.
Friends open the link and trade in **one tap** — a burner wallet is created in their
browser and auto-funded with devnet mUSDC, so there is no wallet install, no devnet
switching, no popups. A planned second mode, **Challenge a friend**, would use the pm-AMM *bet
vault*: two (or a few) friends stake on opposite sides, stakes set the odds, winner
takes the pot, and part of the pot becomes a tradable AMM market. It is roadmap
scope, not part of the current submitted UI.

Everything trades on the **PREDICT pm-AMM** (Paradigm's uniform-LVR AMM for outcome
tokens) — it is the core of the product, not a side feature: market creation, pricing,
swaps, LP, resolution and claims all go through `@pm-amm/sdk` against the deployed
program `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y` on **devnet**.

### Why the pm-AMM (the bounty's "why" — reuse this in the submission text)

- Outcome tokens get most volatile near 50% and near expiry. A constant-product AMM
  or LMSR gives LPs badly matched liquidity and near-certain losses at expiry.
- The pm-AMM concentrates liquidity around the current price and (dynamic variant)
  withdraws it as √(T−t) towards expiry, so expected arbitrage losses (LVR) are a
  **constant fraction of pool value** at every price and every point in time.
- Practical result for CallIt: a friend-group market with $50 of liquidity behaves
  sanely for its whole life, the creator earns 50% of the 2% swap fee, and
  YES + NO always redeem 1:1 for USDC — no order book, no market maker to recruit.

## Architecture

```
Browser (Vite + React + TS, deployed on Vercel)
  ├─ useBurnerWallet (vendored from the official kit) → in-browser keypair,
  │    auto-funded via faucet API (1,000 mUSDC + SOL drip), signs with no popups
  ├─ @pm-amm/sdk PmAmmClient → createMarket / swap / depositLiquidity /
  │    resolveMarket / claimWinnings / bet-vault flow / flows.createGroup
  ├─ lib/pm-amm-helpers.ts (vendored) → quoteSwap (exact quotes, fee included),
  │    minOutput (1% slippage), marketState (live price), fetchMarkets (batched reads)
  └─ Solana devnet RPC (public by default; Helius/OrbitFlare free plans optional)

Builder wallet (scripts/quickstart-index.cjs, official) → seeds the featured
markets from OUR wallet (never from visitor burners), resolves them at expiry.
No custom on-chain program. No backend. No database — state is the chain.
```

Key files: `src/App.tsx` (create/share/trade/resolve/claim UI + on-chain stats),
`src/styles.css`, `src/hooks/useBurnerWallet.ts` + `src/hooks/burner.ts`
(official burner kit), `src/lib/pm-amm-helpers.ts` (official helpers),
`src/lib/constants.ts` (devnet constants), `scripts/quickstart-index.cjs`
(official zero→live-market script), and `SUBMISSION-DRAFT.md`.

## Run it

```bash
# 1. Smoke test the engine first (creates ./devnet-wallet.json, funds it,
#    creates a market with 50 mUSDC, buys YES, prints the market link)
cd scripts && cp quickstart-package.json package.json && npm install && node quickstart-index.cjs

# 2. The app
cd .. && npm install && npm run dev        # http://localhost:5173
npm run build && npx vercel deploy         # or any static host
```

Faucet (per wallet, 1 claim/hour): `POST https://pm-amm-devnet.vercel.app/api/faucet`
with `{"wallet":"<pubkey>"}` → 1,000 mUSDC + a devnet SOL drip.

## Gotchas (from the official kit — read before debugging)

- **Units:** `send.*` takes human USDC units (`50` = 50 mUSDC) **except**
  `send.swap` / `send.redeemPair`, which take raw 6-dp units (`5_000_000` = 5).
- **Quotes:** never hand-roll. Stored reserves are stale by `lastAccrualTs`;
  hand-quoting over-promises and swaps fail with `SlippageExceeded (6007)`.
  Always `quoteSwap()` → `minOutput()`.
- **RPC limits:** batch reads (`fetchMarkets`), poll ≥ 15 s, pause when tab hidden.
- **Resolution is manual:** the market creator resolves after `endTs`. Markets ≥ 300 s.
- **Listing:** `client.fetchAllMarkets(443)`; devnet holds ~46 expired test markets —
  filter on `endTs` / resolved (App.tsx does).
- **Same program ID exists on mainnet with real USDC.** Devnet only: mUSDC mint
  `3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ` + devnet RPC, always.

## Status and checklist to the deadline

Seed status (5 Dec): devnet SOL landed in the builder wallet and the first market
was created on-chain (PDA `8KMFXkyBsNukUNE5ynvLdZP5W75S63LWdEoUdQaNAbx5`,
marketId `100330806543673`). The builder wallet is that market's authority.

Core UI status (7 Dec): market creation, direct share links, live-market search,
exact-quote buy/sell YES/NO, creator resolution, winner claims, positions, and
aggregate on-chain market/outcome-token stats are implemented. `npm run build`
passes and the production bundle serves locally. A fresh live-browser pass against
devnet is still required after deployment; do not treat the local build alone as
end-to-end proof.

- [x] Seed the first devnet market.
- [x] Implement create/share/trade/resolve/claim core loop.
- [x] Add honest aggregate stats read from market accounts.
- [x] Draft submission copy in `SUBMISSION-DRAFT.md`.
- [ ] Deploy the static app and run a fresh-browser end-to-end pass.
- [ ] Publish the repository after confirming wallet files and `.env` files are ignored.
- [ ] Seed additional sensible markets only if they will genuinely be shared/tested;
      do not manufacture traction with self-trading loops.
- [ ] Record a ≤3-minute demo video if time remains.
- [ ] **Han links a Solana wallet on hackathons.solana.com** (required to submit
      and receive prizes).
- [ ] **Mon 8 Dec** — refresh traction numbers from the deployed app and submit
      before 20:00 WIB, selecting **PREDICT Spark** on the form (hard close
      04:00 WIB Tue 9 Dec). Edits are allowed until close.
