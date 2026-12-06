import { PublicKey } from "@solana/web3.js";

// ── pm-AMM devnet constants (predict-pm-amm.dev/hackathon.md §1) ──────────
// ⚠️ The SAME program ID also runs on mainnet with real USDC. This app is
// devnet-only: always pair the program with the devnet mUSDC mint + devnet RPC.
export const PROGRAM_ID = new PublicKey(
  "GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y",
);

/** Mock USDC on devnet (6 decimals). Faucet: POST https://pm-amm-devnet.vercel.app/api/faucet */
export const MUSDC_MINT = new PublicKey(
  "3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ",
);

export const RPC_URL =
  (import.meta as any).env?.VITE_RPC_URL ?? "https://api.devnet.solana.com";

export const FAUCET_API = "https://pm-amm-devnet.vercel.app/api/faucet";
export const REFERENCE_APP = "https://pm-amm-devnet.vercel.app";

/** Current market account size for client.fetchAllMarkets(size). See hackathon.md §6. */
export const MARKET_ACCOUNT_SIZE = 443;

/** Public devnet RPC is rate-limited: poll no faster than this, pause when tab hidden. */
export const POLL_MS = 15_000;

export const explorerTx = (sig: string) =>
  `https://solscan.io/tx/${sig}?cluster=devnet`;
export const explorerAccount = (addr: string) =>
  `https://solscan.io/account/${addr}?cluster=devnet`;
