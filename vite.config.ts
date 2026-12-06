import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// pm-AMM gotchas baked in:
// - exactly ONE copy of @solana/web3.js (peer deps) or PublicKey instanceof breaks
// - Buffer polyfill lives in src/polyfills.ts and is imported first in main.tsx
export default defineConfig({
  base: "./",
  plugins: [react()],
  define: {
    global: "globalThis",
  },
  server: { port: 5173 },
});
