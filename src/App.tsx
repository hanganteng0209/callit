import { useCallback, useEffect, useMemo, useState } from "react";
import type { PublicKey } from "@solana/web3.js";
import { decodeName, type MarketAccount, type SwapDirection } from "@pm-amm/sdk";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { useBurnerWallet } from "./hooks/useBurnerWallet";
import { marketState, minOutput, quoteSwap } from "./lib/pm-amm-helpers";
import {
  MARKET_ACCOUNT_SIZE,
  MUSDC_MINT,
  POLL_MS,
  explorerAccount,
  explorerTx,
} from "./lib/constants";
import "./styles.css";

/**
 * CallIt — prediction markets between friends, on the PREDICT pm-AMM (devnet).
 *
 * Core loop implemented for the hackathon:
 *   create a YES/NO market -> copy its share link -> friends open it and trade
 *   with an auto-funded burner wallet -> creator resolves -> winners claim.
 */

type Loaded = { publicKey: PublicKey; account: MarketAccount };
type PositionMap = Record<string, number>;
type LastTx = { label: string; signature: string };

const RAW = 1_000_000;

function bnToUi(value: { toString(): string }): number {
  return Number(value.toString()) / RAW;
}

function fmt(value: number, digits = 2): string {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function shortKey(key: PublicKey | string): string {
  const text = typeof key === "string" ? key : key.toBase58();
  return `${text.slice(0, 4)}…${text.slice(-4)}`;
}

function timeLeft(seconds: number): string {
  if (seconds <= 0) return "ended";
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  if (days > 0) return `${days}d ${hours}h left`;
  if (hours > 0) return `${hours}h ${minutes}m left`;
  return `${Math.max(minutes, 1)}m left`;
}

function initialSelectedMarket(): string | null {
  if (typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get("market");
}

export default function App() {
  const { client, connection, publicKey, balances, status, error, refresh } =
    useBurnerWallet();
  const [allMarkets, setAllMarkets] = useState<Loaded[]>([]);
  const [positions, setPositions] = useState<PositionMap>({});
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [lastTx, setLastTx] = useState<LastTx | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [query, setQuery] = useState("");
  const [selectedPda, setSelectedPda] = useState<string | null>(
    initialSelectedMarket,
  );
  const [copiedPda, setCopiedPda] = useState<string | null>(null);

  const [question, setQuestion] = useState("");
  const [durationHours, setDurationHours] = useState(24);
  const [initialProbability, setInitialProbability] = useState(50);
  const [liquidity, setLiquidity] = useState("50");

  const loadData = useCallback(async () => {
    if (!client) return;
    setLoading(true);
    try {
      const marketsPromise = client.fetchAllMarkets(MARKET_ACCOUNT_SIZE);
      const positionsPromise = publicKey
        ? connection.getParsedTokenAccountsByOwner(publicKey, {
            programId: TOKEN_PROGRAM_ID,
          })
        : Promise.resolve(null);
      const [markets, tokenAccounts] = await Promise.all([
        marketsPromise,
        positionsPromise,
      ]);
      setAllMarkets(markets);
      if (tokenAccounts) {
        const next: PositionMap = {};
        for (const item of tokenAccounts.value) {
          const parsed = item.account.data.parsed as {
            info?: {
              mint?: string;
              tokenAmount?: { uiAmount?: number | null };
            };
          };
          const mint = parsed.info?.mint;
          const amount = parsed.info?.tokenAmount?.uiAmount ?? 0;
          if (mint && amount > 0) next[mint] = amount;
        }
        setPositions(next);
      }
      setLoadError(null);
    } catch (e) {
      console.error("CallIt data load failed", e);
      setLoadError(
        "Devnet data could not be loaded right now. The public RPC may be rate-limited; wait a few seconds and refresh.",
      );
    } finally {
      setLoading(false);
    }
  }, [client, connection, publicKey]);

  useEffect(() => {
    if (!client) return;
    void loadData();
    const id = window.setInterval(() => {
      if (!document.hidden) void loadData();
    }, POLL_MS);
    return () => window.clearInterval(id);
  }, [client, loadData]);

  const musdcMarkets = useMemo(
    () =>
      allMarkets.filter(
        ({ account }) =>
          account.collateralMint.toBase58() === MUSDC_MINT.toBase58(),
      ),
    [allMarkets],
  );

  const now = Math.floor(Date.now() / 1000);
  const liveMarkets = useMemo(
    () =>
      musdcMarkets
        .filter(({ account }) => {
          const state = marketState(account, now);
          return !state.resolved && !state.expired;
        })
        .sort((a, b) => {
          if (a.publicKey.toBase58() === selectedPda) return -1;
          if (b.publicKey.toBase58() === selectedPda) return 1;
          return a.account.endTs.toNumber() - b.account.endTs.toNumber();
        }),
    [musdcMarkets, now, selectedPda],
  );

  const finishedMarkets = useMemo(
    () =>
      musdcMarkets
        .filter(({ account }) => {
          const state = marketState(account, now);
          return state.resolved || state.expired;
        })
        .sort((a, b) => b.account.endTs.toNumber() - a.account.endTs.toNumber()),
    [musdcMarkets, now],
  );

  const visibleLive = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return liveMarkets
      .filter(
        ({ account }) =>
          !needle || decodeName(account.name).toLowerCase().includes(needle),
      )
      .slice(0, 18);
  }, [liveMarkets, query]);

  const stats = useMemo(() => {
    const outcomeTokens = musdcMarkets.reduce(
      (sum, { account }) =>
        sum + bnToUi(account.totalYesDistributed) + bnToUi(account.totalNoDistributed),
      0,
    );
    return {
      total: musdcMarkets.length,
      live: liveMarkets.length,
      resolved: musdcMarkets.filter(({ account }) => account.resolved).length,
      outcomeTokens,
    };
  }, [liveMarkets.length, musdcMarkets]);

  const selectedMarket = selectedPda
    ? musdcMarkets.find(({ publicKey: pda }) => pda.toBase58() === selectedPda)
    : undefined;

  const walletReady = status === "ready" && !!client && !!publicKey;

  async function afterTx(label: string, signature: string) {
    setLastTx({ label, signature });
    setNotice(`${label} confirmed on Solana devnet.`);
    await Promise.allSettled([refresh(), loadData()]);
  }

  function amountFor(pda: string): number {
    const parsed = Number(amounts[pda] ?? "5");
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }

  function quoteFor(market: Loaded, direction: SwapDirection) {
    const pda = market.publicKey.toBase58();
    let amount = amountFor(pda);
    if (direction === "yesToUsdc") {
      amount = Math.min(amount, positions[market.account.yesMint.toBase58()] ?? 0);
    }
    if (direction === "noToUsdc") {
      amount = Math.min(amount, positions[market.account.noMint.toBase58()] ?? 0);
    }
    const raw = Math.floor(amount * RAW);
    if (raw <= 0) return null;
    try {
      return { amount, raw, quote: quoteSwap(market.account, direction, raw) };
    } catch {
      return null;
    }
  }

  async function handleTrade(market: Loaded, direction: SwapDirection) {
    if (!client || !walletReady) return;
    const pda = market.publicKey.toBase58();
    const priced = quoteFor(market, direction);
    if (!priced) {
      setNotice("Enter a valid amount first.");
      return;
    }
    const labels: Record<SwapDirection, string> = {
      usdcToYes: "Buy YES",
      usdcToNo: "Buy NO",
      yesToUsdc: "Sell YES",
      noToUsdc: "Sell NO",
      yesToNo: "Swap YES to NO",
      noToYes: "Swap NO to YES",
    };
    setBusyKey(`${pda}:${direction}`);
    setNotice(null);
    try {
      const signature = await client.send.swap(
        market.publicKey,
        direction,
        priced.raw,
        minOutput(priced.quote),
      );
      await afterTx(labels[direction], signature);
    } catch (e) {
      console.error("Trade failed", e);
      setNotice(
        "That trade did not land. Prices may have moved or the devnet RPC is busy — refresh and try again.",
      );
    } finally {
      setBusyKey(null);
    }
  }

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    if (!client || !walletReady) return;
    const name = question.trim();
    const deposit = Number(liquidity);
    if (!name) {
      setNotice("Write the YES/NO question first.");
      return;
    }
    if (new TextEncoder().encode(name).length > 64) {
      setNotice("Keep the question within 64 bytes so it fits on-chain.");
      return;
    }
    if (!Number.isFinite(deposit) || deposit < 1) {
      setNotice("Seed at least 1 mUSDC of liquidity.");
      return;
    }
    if (balances && deposit > balances.usdc) {
      setNotice(`Your burner has ${fmt(balances.usdc)} mUSDC, so lower the seed amount.`);
      return;
    }

    setBusyKey("create");
    setNotice(null);
    try {
      const created = await client.send.createMarket({
        name,
        durationSecs: durationHours * 3_600,
        initialPriceBps: initialProbability * 100,
        depositUsdc: deposit,
        collateralMint: MUSDC_MINT,
      });
      setSelectedPda(created.marketPda);
      const url = new URL(window.location.href);
      url.searchParams.set("market", created.marketPda);
      window.history.replaceState({}, "", url);
      setQuestion("");
      await afterTx("Market created", created.signature);
    } catch (e) {
      console.error("Create market failed", e);
      setNotice(
        "The market was not created. Check the burner balance, then try again.",
      );
    } finally {
      setBusyKey(null);
    }
  }

  async function handleResolve(market: Loaded, side: "yes" | "no") {
    if (!client || !walletReady) return;
    const pda = market.publicKey.toBase58();
    setBusyKey(`${pda}:resolve:${side}`);
    try {
      const signature = await client.send.resolveMarket(market.publicKey, side);
      await afterTx(`Resolved ${side.toUpperCase()}`, signature);
    } catch (e) {
      console.error("Resolve failed", e);
      setNotice("Resolution did not land. Only the market creator can resolve after the end time.");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleClaim(market: Loaded) {
    if (!client || !walletReady) return;
    const pda = market.publicKey.toBase58();
    setBusyKey(`${pda}:claim`);
    try {
      const signature = await client.send.claimWinnings(market.publicKey);
      await afterTx("Winnings claimed", signature);
    } catch (e) {
      console.error("Claim failed", e);
      setNotice("The claim did not land. Refresh your position and try again.");
    } finally {
      setBusyKey(null);
    }
  }

  async function copyShareLink(pda: string) {
    const url = new URL(window.location.href);
    url.searchParams.set("market", pda);
    try {
      await navigator.clipboard.writeText(url.toString());
      setCopiedPda(pda);
      window.setTimeout(() => setCopiedPda(null), 2_000);
    } catch {
      setNotice(`Copy this market link: ${url.toString()}`);
    }
  }

  function renderMarket(market: Loaded) {
    const { publicKey: pda, account } = market;
    const pdaText = pda.toBase58();
    const state = marketState(account, now);
    const yesPosition = positions[account.yesMint.toBase58()] ?? 0;
    const noPosition = positions[account.noMint.toBase58()] ?? 0;
    const buyYes = quoteFor(market, "usdcToYes");
    const buyNo = quoteFor(market, "usdcToNo");
    const sellYes = quoteFor(market, "yesToUsdc");
    const sellNo = quoteFor(market, "noToUsdc");
    const isCreator = publicKey?.equals(account.authority) ?? false;
    const winningBalance =
      state.winner === "yes" ? yesPosition : state.winner === "no" ? noPosition : 0;

    return (
      <article
        className={`market-card ${selectedPda === pdaText ? "selected" : ""}`}
        key={pdaText}
      >
        <div className="market-topline">
          <span className={`status-chip ${state.resolved ? "resolved" : state.expired ? "ended" : "live"}`}>
            {state.resolved
              ? `Resolved ${state.winner?.toUpperCase()}`
              : state.expired
                ? "Awaiting resolution"
                : "Live"}
          </span>
          <span>{timeLeft(state.secondsLeft)}</span>
        </div>

        <h3>{decodeName(account.name) || "Untitled market"}</h3>

        <div className="probability-row">
          <div>
            <span className="probability">{fmt(state.price * 100, 1)}%</span>
            <span className="probability-label"> YES</span>
          </div>
          <span>{fmt((1 - state.price) * 100, 1)}% NO</span>
        </div>
        <div className="probability-bar" aria-label={`YES probability ${fmt(state.price * 100, 1)} percent`}>
          <span style={{ width: `${Math.min(100, Math.max(0, state.price * 100))}%` }} />
        </div>

        <dl className="market-meta">
          <div>
            <dt>Ends</dt>
            <dd>{new Date(account.endTs.toNumber() * 1_000).toLocaleString()}</dd>
          </div>
          <div>
            <dt>Creator</dt>
            <dd>{isCreator ? "You" : shortKey(account.authority)}</dd>
          </div>
          <div>
            <dt>Your position</dt>
            <dd>
              {fmt(yesPosition)} YES · {fmt(noPosition)} NO
            </dd>
          </div>
        </dl>

        {!state.resolved && !state.expired && (
          <>
            <label className="amount-field">
              Amount (mUSDC or outcome tokens)
              <input
                inputMode="decimal"
                min="0.1"
                step="0.1"
                type="number"
                value={amounts[pdaText] ?? "5"}
                onChange={(event) =>
                  setAmounts((current) => ({ ...current, [pdaText]: event.target.value }))
                }
              />
            </label>
            <div className="trade-grid">
              <button
                className="yes-button"
                disabled={!walletReady || !!busyKey || !buyYes}
                onClick={() => void handleTrade(market, "usdcToYes")}
                type="button"
              >
                Buy YES
                <small>{buyYes ? `≈ ${fmt(buyYes.quote.out / RAW)} YES` : "enter amount"}</small>
              </button>
              <button
                className="no-button"
                disabled={!walletReady || !!busyKey || !buyNo}
                onClick={() => void handleTrade(market, "usdcToNo")}
                type="button"
              >
                Buy NO
                <small>{buyNo ? `≈ ${fmt(buyNo.quote.out / RAW)} NO` : "enter amount"}</small>
              </button>
              {yesPosition > 0 && (
                <button
                  className="ghost-button"
                  disabled={!walletReady || !!busyKey || !sellYes}
                  onClick={() => void handleTrade(market, "yesToUsdc")}
                  type="button"
                >
                  Sell YES
                  <small>{sellYes ? `≈ ${fmt(sellYes.quote.out / RAW)} mUSDC` : ""}</small>
                </button>
              )}
              {noPosition > 0 && (
                <button
                  className="ghost-button"
                  disabled={!walletReady || !!busyKey || !sellNo}
                  onClick={() => void handleTrade(market, "noToUsdc")}
                  type="button"
                >
                  Sell NO
                  <small>{sellNo ? `≈ ${fmt(sellNo.quote.out / RAW)} mUSDC` : ""}</small>
                </button>
              )}
            </div>
          </>
        )}

        {state.expired && !state.resolved && isCreator && (
          <div className="trade-grid">
            <button
              className="yes-button"
              disabled={!walletReady || !!busyKey}
              onClick={() => void handleResolve(market, "yes")}
              type="button"
            >
              Resolve YES
            </button>
            <button
              className="no-button"
              disabled={!walletReady || !!busyKey}
              onClick={() => void handleResolve(market, "no")}
              type="button"
            >
              Resolve NO
            </button>
          </div>
        )}

        {state.expired && !state.resolved && !isCreator && (
          <p className="muted">Trading has ended. The creator still needs to resolve this market.</p>
        )}

        {state.resolved && winningBalance > 0 && (
          <button
            className="primary-button full"
            disabled={!walletReady || !!busyKey}
            onClick={() => void handleClaim(market)}
            type="button"
          >
            Claim {fmt(winningBalance)} mUSDC winnings
          </button>
        )}

        <div className="card-actions">
          <button className="link-button" onClick={() => void copyShareLink(pdaText)} type="button">
            {copiedPda === pdaText ? "Link copied" : "Copy share link"}
          </button>
          <a href={explorerAccount(pdaText)} rel="noreferrer" target="_blank">
            View on explorer
          </a>
        </div>
      </article>
    );
  }

  return (
    <main className="page-shell">
      <header className="hero">
        <div>
          <p className="eyebrow">Solana devnet · PREDICT pm-AMM</p>
          <h1>CallIt 🎯</h1>
          <p className="hero-copy">
            Prediction markets between friends. Create a question, share one link,
            and let everyone trade in a tap — no wallet install and no popups.
          </p>
          <div className="hero-badges">
            <span>Test money only</span>
            <span>Auto-funded burner wallet</span>
            <span>Creator earns half the swap fee</span>
          </div>
        </div>
        <aside className="wallet-card">
          <span>Your burner wallet</span>
          <strong>{publicKey ? shortKey(publicKey) : status}</strong>
          <p>
            {balances
              ? `${fmt(balances.usdc)} mUSDC · ${fmt(balances.sol, 3)} devnet SOL`
              : "Funding your one-tap wallet…"}
          </p>
          {error && <p className="error-text">{error}</p>}
          <button
            className="ghost-button"
            disabled={!walletReady || loading}
            onClick={() => void Promise.allSettled([refresh(), loadData()])}
            type="button"
          >
            {loading ? "Refreshing…" : "Refresh"}
          </button>
        </aside>
      </header>

      {(notice || loadError || lastTx) && (
        <section className={`notice ${loadError ? "notice-error" : ""}`} role="status">
          <p>{loadError ?? notice}</p>
          {lastTx && (
            <a href={explorerTx(lastTx.signature)} rel="noreferrer" target="_blank">
              {lastTx.label}: view transaction
            </a>
          )}
        </section>
      )}

      <section className="stats-grid" aria-label="CallIt on-chain statistics">
        <div><strong>{stats.total}</strong><span>mUSDC markets found</span></div>
        <div><strong>{stats.live}</strong><span>live now</span></div>
        <div><strong>{stats.resolved}</strong><span>resolved</span></div>
        <div><strong>{fmt(stats.outcomeTokens, 0)}</strong><span>outcome tokens issued</span></div>
      </section>

      <section className="create-layout">
        <form className="create-card" onSubmit={(event) => void handleCreate(event)}>
          <p className="eyebrow">Start a market</p>
          <h2>What are you calling?</h2>
          <label>
            YES/NO question
            <input
              maxLength={96}
              onChange={(event) => setQuestion(event.target.value)}
              placeholder="Will BTC close above $100k this week?"
              value={question}
            />
            <small>{new TextEncoder().encode(question.trim()).length}/64 bytes</small>
          </label>
          <div className="form-grid">
            <label>
              Duration
              <select
                onChange={(event) => setDurationHours(Number(event.target.value))}
                value={durationHours}
              >
                <option value={1}>1 hour</option>
                <option value={6}>6 hours</option>
                <option value={24}>1 day</option>
                <option value={72}>3 days</option>
                <option value={168}>7 days</option>
              </select>
            </label>
            <label>
              Seed liquidity (mUSDC)
              <input
                inputMode="decimal"
                min="1"
                onChange={(event) => setLiquidity(event.target.value)}
                step="1"
                type="number"
                value={liquidity}
              />
            </label>
          </div>
          <label>
            Opening YES probability: {initialProbability}%
            <input
              max="95"
              min="5"
              onChange={(event) => setInitialProbability(Number(event.target.value))}
              step="1"
              type="range"
              value={initialProbability}
            />
          </label>
          <button
            className="primary-button full"
            disabled={!walletReady || busyKey === "create"}
            type="submit"
          >
            {busyKey === "create" ? "Creating on devnet…" : "Create market"}
          </button>
          <p className="muted">
            You become the resolver. Share the market link after creation so friends
            can trade against the pm-AMM.
          </p>
        </form>

        <aside className="how-card">
          <p className="eyebrow">How it works</p>
          <ol>
            <li><strong>Create.</strong> Set the question, deadline, opening odds, and seed liquidity.</li>
            <li><strong>Share.</strong> Every market gets a direct link with its on-chain address.</li>
            <li><strong>Trade.</strong> Friends get a funded burner wallet and buy YES or NO in one tap.</li>
            <li><strong>Settle.</strong> The creator resolves after the deadline; winners claim 1 mUSDC per winning token.</li>
          </ol>
          <p>
            The pm-AMM concentrates liquidity around the live probability and withdraws
            it toward expiry, keeping LP losses steadier than a constant-product pool.
          </p>
        </aside>
      </section>

      {selectedPda && (
        <section className="selected-banner">
          <p>
            {selectedMarket
              ? `Showing your shared market first: ${decodeName(selectedMarket.account.name)}`
              : "That shared market could not be found in the current devnet data."}
          </p>
          <button
            className="link-button"
            onClick={() => {
              setSelectedPda(null);
              const url = new URL(window.location.href);
              url.searchParams.delete("market");
              window.history.replaceState({}, "", url);
            }}
            type="button"
          >
            Clear
          </button>
        </section>
      )}

      <section className="markets-section">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Trade now</p>
            <h2>Live markets {loading ? "· loading" : `(${liveMarkets.length})`}</h2>
          </div>
          <input
            aria-label="Search live markets"
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search questions…"
            value={query}
          />
        </div>
        {visibleLive.length > 0 ? (
          <div className="market-grid">{visibleLive.map(renderMarket)}</div>
        ) : (
          <div className="empty-card">
            <h3>No live markets match</h3>
            <p>Create the first one above, then share its link with your friends.</p>
          </div>
        )}
      </section>

      {finishedMarkets.length > 0 && (
        <section className="markets-section">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Settle up</p>
              <h2>Ended & resolved</h2>
            </div>
          </div>
          <div className="market-grid">
            {finishedMarkets.slice(0, 6).map(renderMarket)}
          </div>
        </section>
      )}

      <footer>
        <p>
          CallIt runs only on Solana devnet with mock USDC. It is a hackathon demo,
          not a real-money prediction market.
        </p>
      </footer>
    </main>
  );
}
