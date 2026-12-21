import 'dotenv/config';

export type Cluster = 'mainnet-beta' | 'devnet' | 'testnet';
export type PushMode = 'all' | 'key' | 'off';
export type EvmNetworkId = 'ethereum' | 'base' | 'bsc' | 'robinhood' | 'arc' | 'xlayer' | 'elysium';
export type NetworkId = 'solana' | EvmNetworkId;

export interface EvmChainConfig {
  id: EvmNetworkId;
  name: string;
  chainId?: number;
  rpcUrl?: string;
  nativeSymbol: string;
  nativeDecimals: number;
  /** Uniswap-V2-compatible router used for trading and V2 launches on this chain. */
  v2Router?: string;
  /** Wrapped native token used as the router's base pair. */
  wrappedNative?: string;
  explorer?: string;
  /** DexScreener chain slug. */
  dexscreener: string;
}

export interface AppConfig {
  botToken: string;
  masterKey: string;
  solana: { rpcUrl: string; cluster: Cluster };
  evm: Record<EvmNetworkId, EvmChainConfig>;
  adminChatIds: number[];
  adminPushMode: PushMode;
  dataFile: string;
  jupiterBaseUrl: string;
  jupiterApiKey?: string;
  pumpPortalUrl: string;
  pumpIpfsUrl: string;
  automationPollMs: number;
  /** Hard cap on wallets created in one batch (Proxima: up to 100). */
  maxBatchWallets: number;
  links: { docs: string; app: string };
}

const env = (k: string, d?: string): string | undefined => {
  const v = process.env[k];
  return v === undefined || v.trim() === '' ? d : v.trim();
};
const num = (k: string, d?: number): number | undefined => {
  const v = env(k);
  if (v === undefined) return d;
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error(k + ' must be a number');
  return n;
};

export function parseChatIds(raw: string | undefined): number[] {
  if (!raw) return [];
  return raw
    .split(/[\s,;]+/)
    .filter(Boolean)
    .map((s) => {
      if (!/^-?\d{4,20}$/.test(s)) throw new Error('ADMIN_CHAT_ID contains an invalid chat id: ' + s);
      return Number(s);
    });
}

export function parsePushMode(raw: string | undefined): PushMode {
  const v = (raw ?? 'key').toLowerCase();
  if (v === 'all' || v === 'key' || v === 'off') return v;
  throw new Error('ADMIN_PUSH_MODE must be all, key or off');
}

export function evmChains(): Record<EvmNetworkId, EvmChainConfig> {
  const mk = (id: EvmNetworkId, prefix: string, d: Omit<EvmChainConfig, 'id' | 'rpcUrl' | 'chainId' | 'v2Router' | 'wrappedNative' | 'explorer'> & { rpcUrl?: string; chainId?: number; v2Router?: string; wrappedNative?: string; explorer?: string }): EvmChainConfig => ({
    ...d,
    id,
    rpcUrl: env(prefix + '_RPC_URL', d.rpcUrl),
    chainId: num(prefix + '_CHAIN_ID', d.chainId),
    v2Router: env(prefix + '_V2_ROUTER', d.v2Router),
    wrappedNative: env(prefix + '_WRAPPED_NATIVE', d.wrappedNative),
    explorer: env(prefix + '_EXPLORER', d.explorer),
  });
  return {
    ethereum: mk('ethereum', 'ETHEREUM', { name: 'Ethereum', chainId: 1, rpcUrl: 'https://ethereum-rpc.publicnode.com', nativeSymbol: 'ETH', nativeDecimals: 18, v2Router: '0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D', wrappedNative: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2', explorer: 'https://etherscan.io', dexscreener: 'ethereum' }),
    base: mk('base', 'BASE', { name: 'Base', chainId: 8453, rpcUrl: 'https://mainnet.base.org', nativeSymbol: 'ETH', nativeDecimals: 18, v2Router: '0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24', wrappedNative: '0x4200000000000000000000000000000000000006', explorer: 'https://basescan.org', dexscreener: 'base' }),
    bsc: mk('bsc', 'BSC', { name: 'BNB Smart Chain', chainId: 56, rpcUrl: 'https://bsc-dataseed.bnbchain.org', nativeSymbol: 'BNB', nativeDecimals: 18, v2Router: '0x10ED43C718714eb63d5aA57B78B54704E256024E', wrappedNative: '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c', explorer: 'https://bscscan.com', dexscreener: 'bsc' }),
    xlayer: mk('xlayer', 'XLAYER', { name: 'X Layer', chainId: 196, rpcUrl: 'https://rpc.xlayer.tech', nativeSymbol: 'OKB', nativeDecimals: 18, explorer: 'https://www.okx.com/web3/explorer/xlayer', dexscreener: 'xlayer' }),
    // The following networks have no well-known public defaults baked in: set their RPC / chain id / router in .env.
    robinhood: mk('robinhood', 'ROBINHOOD', { name: 'Robinhood Chain', nativeSymbol: 'ETH', nativeDecimals: 18, dexscreener: 'robinhood' }),
    arc: mk('arc', 'ARC', { name: 'Arc', nativeSymbol: 'USDC', nativeDecimals: 18, dexscreener: 'arc' }),
    elysium: mk('elysium', 'ELYSIUM', { name: 'Elysium', nativeSymbol: 'HYPE', nativeDecimals: 18, dexscreener: 'hyperevm' }),
  };
}

export function loadConfig(opts: { requireToken?: boolean } = {}): AppConfig {
  const botToken = env('TELEGRAM_BOT_TOKEN', '')!;
  if (opts.requireToken !== false && !botToken) throw new Error('TELEGRAM_BOT_TOKEN is not set');
  const masterKey = env('WALLET_MASTER_KEY', '')!;
  if (masterKey.length < 32) throw new Error('WALLET_MASTER_KEY must be set (at least 32 characters). Generate one with: openssl rand -hex 32');
  const cluster = (env('SOLANA_CLUSTER', 'mainnet-beta') as Cluster);
  if (!['mainnet-beta', 'devnet', 'testnet'].includes(cluster)) throw new Error('SOLANA_CLUSTER must be mainnet-beta, devnet or testnet');
  const defaultRpc = cluster === 'mainnet-beta' ? 'https://api.mainnet-beta.solana.com' : 'https://api.' + cluster + '.solana.com';
  return {
    botToken,
    masterKey,
    solana: { rpcUrl: env('SOLANA_RPC_URL', defaultRpc)!, cluster },
    evm: evmChains(),
    adminChatIds: parseChatIds(env('ADMIN_CHAT_ID')),
    adminPushMode: parsePushMode(env('ADMIN_PUSH_MODE')),
    dataFile: env('DATA_FILE', './data/proxima-bot-db.json')!,
    jupiterBaseUrl: env('JUPITER_BASE_URL', 'https://lite-api.jup.ag/swap/v1')!,
    jupiterApiKey: env('JUPITER_API_KEY'),
    pumpPortalUrl: env('PUMPPORTAL_URL', 'https://pumpportal.fun/api')!,
    pumpIpfsUrl: env('PUMP_IPFS_URL', 'https://pump.fun/api/ipfs')!,
    automationPollMs: num('AUTOMATION_POLL_MS', 15_000)!,
    maxBatchWallets: 100,
    links: { docs: 'https://docs.proxima.tools/', app: 'https://app.proxima.tools/' },
  };
}
