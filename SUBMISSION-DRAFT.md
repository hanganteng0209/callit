# CallIt — submission draft

**Event:** Solana Perps & Prediction Markets Hackathon  
**Tracks:** Main track (automatic) + PREDICT Spark — Best use of the pm-AMM  
**Internal submit target:** Monday 8 Dec 2026, 20:00 WIB  
**Hard deadline:** Wednesday 9 Dec 2026, 04:00 WIB

## One-line pitch

CallIt turns any YES/NO question between friends into a shareable prediction market that anyone can trade in one tap, with the PREDICT pm-AMM as the entire pricing, liquidity, settlement, and fee engine.

## What it does

- Create a binary market in under a minute: question, deadline, opening YES probability, and seed liquidity.
- Share a direct market link.
- Friends open the link and receive an auto-funded devnet burner wallet, so there is no wallet install, network switching, or signing popup.
- Buy or sell YES/NO with exact pm-AMM quotes and slippage protection.
- The creator resolves after the deadline; winning tokens claim 1 mUSDC each.
- The home page reads live market state and aggregate outcome-token issuance directly from Solana devnet.

## Why the pm-AMM

Friend-group markets are small, emotional, and most volatile near 50% and near expiry — exactly where constant-product and LMSR pools give liquidity providers badly matched exposure. The pm-AMM concentrates liquidity around the live probability and withdraws it toward expiry, keeping expected arbitrage loss steadier across the market's life. That lets a small seeded market behave sensibly without recruiting a market maker or running an order book. The creator also earns half of the 2% swap fee, aligning the person who starts the conversation with the market's activity.

## How it is built

- Vite + React + TypeScript static app.
- `@pm-amm/sdk` against the deployed devnet program `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`.
- Mock USDC collateral on devnet; no custom Rust program and no backend.
- Official burner-wallet and exact-quote helpers from the PREDICT hackathon kit.
- Market creation, swaps, resolution, and claims all use the SDK's signing API.

## Links to fill before submitting

- Live demo: https://hanganteng0209.github.io/callit/
- Public repository: https://github.com/hanganteng0209/callit
- Demo video (optional): _pending recording_
- Seeded market: https://pm-amm-devnet.vercel.app/market/100330806543673

## Traction numbers to refresh immediately before submitting

Use only numbers visible in the deployed app or verifiable on-chain. Do not estimate users, trades, volume, or fees that the app does not actually read.

- mUSDC markets found: _refresh_
- Live markets: _refresh_
- Resolved markets: _refresh_
- Outcome tokens issued: _refresh_

## Honest scope note

The submitted core is binary friend markets. Bet-vault “challenge a friend” mode is a roadmap extension, not part of the current UI. Resolution is creator-operated, matching the pm-AMM's current manual-resolution model. The app is devnet-only and uses mock USDC.
