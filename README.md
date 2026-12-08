# Tilted Core Basket

[![make.fun · u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/aslfahim/btc-ledger-boskong/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/aslfahim/btc-ledger-boskong/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

A BTC Ledger (btc-ledger/v1) trading bot that buys a static, tilted basket once — ETH 50% of total holdings, SOL 25%, RAY 25% — on each asset's first candle, and then holds. Its only exit is a catastrophic stop at 600 bps below the fill price. See [STRATEGY.md](STRATEGY.md) for the full mechanism and rationale.

## Run

```sh
node main.ts
```

The bot reads one JSON candle per line on stdin and writes exactly one JSON decision per line on stdout (`{"action":"hold"}`, `{"action":"buy","pct":N}`, or `{"action":"sell","pct":N}`). It is deterministic: no imports, no network, no randomness, no clock, and all money arithmetic in `BigInt`.

## License

MIT — see [LICENSE](LICENSE).
