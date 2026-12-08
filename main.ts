// Tilted Core Basket — BTC Ledger bot (btc-ledger/v1).
//
// Idea: a static, tilted basket bought once and held. On each asset's
// first candle the bot buys a fixed share of total holdings E — ETH 50%,
// SOL 25%, RAY 25% — and then simply holds. In the corrected BTC-quoted
// feed all three assets rise against BTC, and active trading (fees,
// whipsaws, churn) underperforms holding; tilting half the basket into
// ETH concentrates exposure in the strongest of the three while the SOL
// and RAY quarters keep the basket diversified, which keeps drawdown
// shallow. The only exit is a catastrophic stop: if the close falls
// 600 bps (6%) below the fill price (the open of the candle at which the
// position first appears), the whole position is sold.
//
// Protocol (btc-ledger/v1): one JSON candle per line on stdin,
// {"asset":"ETH","t":...,"open":"...","high":"...","low":"...",
// "close":"...","volume":"0"} with prices as integer strings in pBTC; one
// JSON decision per line on stdout, {"action":"hold"} or
// {"action":"buy","pct":N} / {"action":"sell","pct":N} with N an integer
// 20..100, a percent of total holdings E. An order fills at the open of
// the asset's next candle with a 0.3% fee. Start: 1e12 pBTC.
//
// The bot mirrors the ledger exactly (BigInt everywhere, floor division,
// all values non-negative): pending orders fill per asset at that asset's
// next candle open, E is recomputed from the BTC balance plus positions
// at latest closes, and a buy whose spend exceeds the BTC balance minus
// the spend already reserved by pending buys is answered hold instead.
// No imports, no network, no randomness, no clock — fully deterministic.

const SCALE = 1_000_000_000_000n; // pBTC per whole unit; qty unit = 1e-12
const START_BTC = 1_000_000_000_000n;
const FEE_NUM = 9_970n;
const FEE_DEN = 10_000n;

// Frozen parameters (WeightedHold: weights ETH=50, SOL=25, RAY=25;
// catastrophic stop cat=600 bps below the fill price).
const WEIGHTS = new Map<string, number>([
  ["ETH", 50],
  ["SOL", 25],
  ["RAY", 25],
]);
const CAT_BPS = 600n;

const HOLD = '{"action":"hold"}';

interface Pending {
  asset: string;
  side: "buy" | "sell";
  spend: bigint; // buy: pBTC to spend
  qty: bigint; // sell: qty to sell
}

interface StratState {
  closes: bigint[]; // every close seen for this asset, oldest first
  bought: boolean;
  entry: bigint | null; // open of the candle where the position appeared
}

// --- Ledger mirror -------------------------------------------------------

let btc = START_BTC;
const pos = new Map<string, bigint>();
const latest = new Map<string, bigint>();
let pending: Pending[] = [];

function posOf(asset: string): bigint {
  return pos.get(asset) ?? 0n;
}

/** Total holdings E = BTC + sum of positions valued at latest closes. */
function equity(): bigint {
  let e = btc;
  for (const [asset, qty] of pos) {
    const px = latest.get(asset);
    if (px !== undefined) e += (qty * px) / SCALE;
  }
  return e;
}

/**
 * Fill every pending order for `asset` at this candle's open, in queue
 * order; orders for other assets stay pending. A buy that would acquire
 * zero quantity is dropped without taking the BTC.
 */
function fillPending(asset: string, open: bigint): void {
  const rest: Pending[] = [];
  for (const o of pending) {
    if (o.asset !== asset) {
      rest.push(o);
      continue;
    }
    if (o.side === "buy") {
      const qty = (((o.spend * FEE_NUM) / FEE_DEN) * SCALE) / open;
      if (qty > 0n) {
        btc -= o.spend;
        pos.set(asset, posOf(asset) + qty);
      }
    } else {
      const proceeds = ((o.qty * open) / SCALE) * FEE_NUM / FEE_DEN;
      btc += proceeds;
      pos.set(asset, posOf(asset) - o.qty);
    }
  }
  pending = rest;
}

// --- Strategy: Tilted Core Basket ----------------------------------------

const strats = new Map<string, StratState>();

function stratFor(asset: string): StratState {
  let st = strats.get(asset);
  if (st === undefined) {
    st = { closes: [], bought: false, entry: null };
    strats.set(asset, st);
  }
  return st;
}

interface Candidate {
  action: "buy" | "sell";
  pct: number;
}

/**
 * The strategy decision for one candle of `asset`, after the ledger has
 * settled this candle's fills and recorded its close:
 * - record the fill price the first time a position is visible;
 * - on the asset's first candle, buy its fixed basket weight;
 * - otherwise sell everything only on the 600 bps catastrophic stop.
 */
function decide(asset: string, open: bigint, price: bigint, st: StratState): Candidate | null {
  if (posOf(asset) > 0n && st.entry === null) {
    st.entry = open;
  }
  if (!st.bought) {
    st.bought = true;
    const w = WEIGHTS.get(asset);
    if (w === undefined) return null;
    return { action: "buy", pct: w };
  }
  if (st.entry !== null && posOf(asset) > 0n && price * 10_000n <= st.entry * (10_000n - CAT_BPS)) {
    return { action: "sell", pct: 100 };
  }
  return null;
}

/**
 * Process one input line end to end, in the ledger's exact order:
 * 1. fill this asset's pending orders at this candle's open;
 * 2. record the close (latest price + close history);
 * 3. run the strategy;
 * 4. validate the candidate against the ledger and queue it, else hold.
 */
function processLine(line: string): string {
  let c: { asset?: unknown; open?: unknown; close?: unknown };
  try {
    c = JSON.parse(line);
  } catch {
    return HOLD;
  }
  if (c === null || typeof c !== "object") return HOLD;
  const { asset, open, close } = c;
  if (
    typeof asset !== "string" ||
    typeof open !== "string" ||
    typeof close !== "string" ||
    !/^[0-9]{1,20}$/.test(open) ||
    !/^[0-9]{1,20}$/.test(close)
  ) {
    return HOLD;
  }
  const o = BigInt(open);
  const price = BigInt(close);
  if (o === 0n || price === 0n) return HOLD;

  fillPending(asset, o);
  latest.set(asset, price);
  const st = stratFor(asset);
  st.closes.push(price);

  const cand = decide(asset, o, price, st);
  if (cand === null) return HOLD;

  if (cand.action === "buy") {
    const e = equity();
    const spend = (e * BigInt(cand.pct)) / 100n;
    let reserved = 0n;
    for (const p of pending) {
      if (p.side === "buy") reserved += p.spend;
    }
    if (spend <= 0n || spend > btc - reserved) return HOLD;
    pending.push({ asset, side: "buy", spend, qty: 0n });
    return `{"action":"buy","pct":${cand.pct}}`;
  }

  // sell
  const held = posOf(asset);
  if (held === 0n) return HOLD;
  const e = equity();
  let amt = ((e * BigInt(cand.pct)) / 100n) * SCALE / price;
  if (amt >= held) amt = held;
  if (amt === 0n) return HOLD;
  pending.push({ asset, side: "sell", spend: 0n, qty: amt });
  return `{"action":"sell","pct":${cand.pct}}`;
}

// --- I/O -----------------------------------------------------------------

/**
 * Every line of stdin, split on "\n" alone and decoded as UTF-8: an empty
 * line is a line, and a last line with no newline is yielded too. Each line
 * is answered before the next is read, in lockstep with the feed.
 */
async function* stdinLines(): AsyncGenerator<string> {
  let rest: Buffer = Buffer.alloc(0);
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
    rest = rest.length === 0 ? chunk : Buffer.concat([rest, chunk]);
    for (let nl = rest.indexOf(0x0a); nl !== -1; nl = rest.indexOf(0x0a)) {
      yield rest.subarray(0, nl).toString("utf8");
      rest = rest.subarray(nl + 1);
    }
  }
  if (rest.length > 0) yield rest.toString("utf8");
}

for await (const line of stdinLines()) {
  // Wait for the pipe to take the answer before reading on: exactly one
  // line out per line in.
  if (!process.stdout.write(`${processLine(line)}\n`)) {
    await new Promise<void>((resolve) => process.stdout.once("drain", resolve));
  }
}
