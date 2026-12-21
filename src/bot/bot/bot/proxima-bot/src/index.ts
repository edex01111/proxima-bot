import { Connection } from '@solana/web3.js';
import { loadConfig } from './config';
import { Store } from './storage/store';
import { WalletService } from './services/wallets';
import { TradingService } from './services/trading';
import { MarketService } from './services/market';
import { LaunchService } from './services/launch';
import { AutomationEngine } from './services/automation';
import { ActivityNotifier, storeSink } from './services/activity';
import { FlowManager } from './bot/flows';
import { createBot, COMMANDS } from './bot/bot';
import type { AppDeps } from './bot/deps';
import { Bot } from 'grammy';

async function main() {
  const config = loadConfig();
  const store = new Store(config.dataFile);
  const connection = new Connection(config.solana.rpcUrl, 'confirmed');
  const wallets = new WalletService(config, store, connection);
  const market = new MarketService(config);
  const trading = new TradingService(config, store, connection, wallets);
  const launches = new LaunchService(config, store, connection, wallets, trading, market);
  const bot = new Bot(config.botToken);
  const activity = new ActivityNotifier((id, html) => bot.api.sendMessage(id, html, { parse_mode: 'HTML', link_preview_options: { is_disabled: true } }), config.adminChatIds, {
    cluster: config.solana.cluster,
    secrets: [config.botToken, config.masterKey, config.jupiterApiKey ?? ''],
    sink: storeSink(store, config.adminPushMode),
  });
  const engine = new AutomationEngine(
    store,
    async (network, token) => { const m = await market.token(network, token); return m ? { priceNative: m.priceNative, marketCap: m.marketCap } : null; },
    async (a, act) => {
      const s = store.settings(a.userId);
      const r = await trading.execute({ wallet: wallets.get(a.userId, a.walletId), network: a.network, token: a.token, side: act.side, amount: act.amount, slippagePct: a.slippagePct, priority: s.priority });
      return { tx: r.tx, quote: r.quoteAmount };
    },
    (a, kind, text) => {
      bot.api.sendMessage(a.userId, '🤖 Automation ' + a.id + ' (' + a.type.toUpperCase() + ' ' + a.side + ' ' + (a.symbol ?? '') + '): ' + kind + '\n' + text).catch(() => undefined);
      activity.report({ icon: kind === 'paused' ? '⏸' : '🤖', title: 'Automation ' + kind, user: { id: a.userId }, details: [a.id + ' ' + a.type + ' ' + a.side, text.slice(0, 160)], category: 'automation' });
    },
  );
  const deps: AppDeps = {
    config, store, connection, wallets, trading, market, launches, automations: engine, activity,
    flows: new FlowManager(), workspace: new Map(), now: Date.now, startedAt: Date.now(),
    downloadFile: async (fileId) => {
      const f = await bot.api.getFile(fileId);
      if (!f.file_path) throw new Error('Telegram returned no file path');
      const res = await fetch('https://api.telegram.org/file/bot' + config.botToken + '/' + f.file_path);
      if (!res.ok) throw new Error('Could not download the image from Telegram');
      const ext = f.file_path.split('.').pop()?.toLowerCase() ?? 'jpg';
      const mime = { png: 'image/png', gif: 'image/gif', webp: 'image/webp', mp4: 'video/mp4', webm: 'video/webm' }[ext] ?? 'image/jpeg';
      return { bytes: new Uint8Array(await res.arrayBuffer()), name: 'image.' + ext, mime };
    },
  };
  createBot(deps, bot);
  await bot.api.setMyCommands(COMMANDS).catch(() => undefined);
  engine.start(config.automationPollMs);
  const me = await bot.api.getMe();
  console.log('[proxima-bot] running as @' + me.username + ' · admin chats: ' + config.adminChatIds.length + ' · push mode: ' + store.getPushMode(config.adminPushMode));
  activity.report({ icon: '🟢', title: 'Bot started', details: ['@' + me.username], category: 'system' });
  const stop = async (sig: string) => {
    console.log('[proxima-bot] ' + sig + ', stopping');
    engine.stop();
    activity.report({ icon: '🔴', title: 'Bot stopping', details: [sig], category: 'system' });
    await activity.flush().catch(() => undefined);
    await bot.stop();
    process.exit(0);
  };
  process.once('SIGINT', () => void stop('SIGINT'));
  process.once('SIGTERM', () => void stop('SIGTERM'));
  await bot.start({ drop_pending_updates: false });
}

main().catch((e) => {
  console.error('[proxima-bot] fatal:', e instanceof Error ? e.message : e);
  process.exit(1);
});
