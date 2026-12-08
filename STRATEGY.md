# Tilted Core Basket — Strategy

## Mechanism

A static, tilted basket bought once and held:

- **Allocation (static weights):** ETH 50% of total holdings E, SOL 25%, RAY 25%.
- **Entry:** each weight is bought on that asset's first candle. The order fills at the open of the asset's next candle, with the protocol's 0.3% fee.
- **Hold:** after the initial buys there is no rotation, no dip-buying, no take-profit. The positions are simply held.
- **Only exit — catastrophic stop:** if an asset's close falls 600 bps (6%) below its fill price (the open of the candle at which the position first appears), the entire position in that asset is sold (sell 100%).

## Parameters

| Parameter | Value |
| --- | --- |
| ETH weight | 50 |
| SOL weight | 25 |
| RAY weight | 25 |
| Catastrophic stop (`cat`) | 600 bps below fill |

All money arithmetic inside the bot is `BigInt` with floor division; the bot mirrors the ledger semantics exactly (pending fills per asset at that asset's next open, equity E recomputed from BTC plus positions at latest closes, pending-buy spend reserved against the BTC balance). No imports, no network, no randomness, no clock — fully deterministic.

## Rationale

In the corrected BTC-quoted feed, all three assets (ETH, SOL, RAY) rise against BTC over the window, and active trading underperforms holding: every extra round trip pays the 0.3% fee twice and risks whipsaw exits from a rising trend. Tilting the basket toward ETH (50%, versus 25% each for SOL and RAY) captures the strongest of the three assets with the largest weight, while the SOL and RAY quarters keep the basket diversified enough that drawdown stays shallow. The 600 bps catastrophic stop is a disaster guard only — deep enough not to trigger on ordinary noise, tight enough to leave a position that has genuinely broken down.

## Local practice results

Scored locally with the corrected BTC-quoted scorer (`scorer_btc.py --halves`) over the full practice window:

- Full score: 1,062,552,986,524
- Half 1: 978,230,308,089
- Half 2: 1,061,427,598,510
- Max drawdown: 1.925%
- Trades: 3 (the three initial basket buys; the catastrophic stop never fired)
