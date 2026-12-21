import type { Connection } from '@solana/web3.js';
import type { AppConfig, NetworkId } from '../config';
import type { Store } from '../storage/store';
import type { WalletService } from '../services/wallets';
import type { TradingService } from '../services/trading';
import type { MarketService } from '../services/market';
import type { LaunchService } from '../services/launch';
import type { AutomationEngine } from '../services/automation';
import type { ActivityNotifier } from '../services/activity';
import type { FlowManager } from './flows';

export interface AppDeps {
  config: AppConfig;
  store: Store;
  connection: Connection;
  wallets: WalletService;
  trading: TradingService;
  market: MarketService;
  launches: LaunchService;
  automations: AutomationEngine;
  activity: ActivityNotifier;
  flows: FlowManager;
  /** Current Live Workspace token per user. */
  workspace: Map<number, { network: NetworkId; token: string }>;
  downloadFile: (fileId: string) => Promise<{ bytes: Uint8Array; name: string; mime: string }>;
  now: () => number;
  startedAt: number;
}
