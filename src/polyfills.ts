// Must run before any Solana/pm-AMM import (ESM imports are hoisted, so
// main.tsx imports this file first, then dynamically imports ./App).
// Source: predict-pm-amm.dev/hackathon.md §6 "Browser Buffer" gotcha.
import { Buffer } from "buffer";

if (typeof globalThis.Buffer === "undefined") {
  globalThis.Buffer = Buffer;
}
