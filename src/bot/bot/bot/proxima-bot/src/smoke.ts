// Live read-only smoke test of the public APIs the bot uses (no keys, no transactions).
import { MarketService } from '../src/services/market';
import { evmChains } from '../src/config';
const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const m = new MarketService({ evm: evmChains() });
const t = await m.token('solana', BONK);
console.log('DexScreener:', t?.symbol, 'mcap', Math.round(t?.marketCap ?? 0));
const q = await fetch('https://lite-api.jup.ag/swap/v1/quote?inputMint=So11111111111111111111111111111111111111112&outputMint=' + BONK + '&amount=10000000&slippageBps=100').then((r) => r.json());
console.log('Jupiter quote outAmount:', q.outAmount);
