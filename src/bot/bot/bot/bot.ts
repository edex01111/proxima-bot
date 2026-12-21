import { Bot, type Context } from 'grammy';
import type { AppDeps } from './deps';
import { mainMenu, say, uid } from './ui';
import { captureUpdate } from './capture';
import { registerWallets } from './handlers/wallets';
import { registerLaunch } from './handlers/launch';
import { registerWorkspace } from './handlers/workspace';
import { registerMisc, helpText } from './handlers/misc';
import { actorOf, sanitizeError } from '../services/activity';
import { esc } from '../utils/format';
import type { FlowInput } from './flows';

export const COMMANDS: { command: string; description: string }[] = [
  { command: 'menu', description: 'Main menu' },
  { command: 'wallets', description: 'Wallets, folders, funding, withdraw' },
  { command: 'funders', description: 'Funder wallets' },
  { command: 'launch', description: 'Create a launch' },
  { command: 'clone', description: 'Clone a token into a new launch' },
  { command: 'import', description: 'Import an existing token' },
  { command: 'trade', description: 'Live Workspace for a token' },
  { command: 'automations', description: 'DCA, limit orders, TP/SL' },
  { command: 'positions', description: 'Positions & P&L' },
  { command: 'tracker', description: 'Tracked addresses' },
  { command: 'networks', description: 'Networks & launchpads' },
  { command: 'settings', description: 'Slippage, priority, quick buttons' },
  { command: 'help', description: 'Help & docs coverage' },
  { command: 'cancel', description: 'Cancel the current step' },
];

export function createBot(d: AppDeps, bot = new Bot(d.config.botToken)): Bot {
  const secrets = [d.config.botToken, d.config.masterKey].filter(Boolean);

  const onError = async (ctx: Context, error: unknown) => {
    const msg = sanitizeError(error, secrets);
    try {
      if (ctx.callbackQuery) await ctx.answerCallbackQuery().catch(() => undefined);
      await ctx.reply('⚠️ ' + esc(msg), { parse_mode: 'HTML' });
    } catch { /* ignore */ }
    if (!/Please send|must be|required|not found|Fix first|Format|Use |Select|Open a token|Slippage|percent|amount/i.test(msg)) d.activity.report({ icon: '⚠️', title: 'Error', user: actorOf(ctx.from), details: [msg], category: 'error' });
  };

  // Error boundary: every handler error becomes a friendly reply (and an admin event if unexpected).
  bot.use(async (ctx, next) => {
    try { await next(); } catch (e) { await onError(ctx, e); }
  });

  bot.use(async (ctx, next) => {
    captureUpdate(ctx, d as any);
    if (ctx.from && ctx.chat?.type === 'private' && d.store.isNewUser(ctx.from.id)) {
      d.store.user(ctx.from.id);
      d.activity.report({ icon: '👋', title: 'New user', user: actorOf(ctx.from), category: 'user' });
    }
    await next();
  });

  const home = async (ctx: Context) => {
    d.flows.clear(uid(ctx));
    await show(ctx, '🪐 <b>Proxima Bot</b>\nWallets & Funders · Launch builder (' + 8 + ' networks) · Live trading workspace · Automations\n\n⚠️ Trades and launches use real funds on mainnet. Keys are encrypted at rest.', mainMenu(d.config));
  };
  bot.command(['start', 'menu'], home);
  bot.callbackQuery('menu', home);
  bot.command('cancel', async (ctx) => { d.flows.clear(uid(ctx)); await say(ctx, 'Cancelled.', mainMenu(d.config)); });
  bot.callbackQuery('x', async (ctx) => { d.flows.clear(uid(ctx)); await ctx.answerCallbackQuery('Cancelled'); await show(ctx, 'Cancelled.', mainMenu(d.config)); });
  bot.callbackQuery('ok', async (ctx) => {
    const act = d.flows.takePending(uid(ctx));
    await ctx.answerCallbackQuery();
    if (!act) return say(ctx, 'Nothing to confirm (it may have expired).');
    await act();
  });

  registerWallets(bot, d);
  registerLaunch(bot, d);
  registerWorkspace(bot, d);
  registerMisc(bot, d);

  const route = async (ctx: Context, input: FlowInput) => {
    const u = uid(ctx);
    const st = d.flows.get(u);
    if (!st || st.step === 'confirm') return false;
    const h = d.flows.handler(st.name);
    if (!h) return false;
    await h(ctx, st, input);
    return true;
  };
  bot.callbackQuery(/^fv:(.*)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    if (!(await route(ctx, { text: ctx.match[1], fromButton: true }))) await say(ctx, 'That step expired. /menu');
  });
  bot.on('message', async (ctx) => {
    const m = ctx.message;
    const photo = m.photo?.[m.photo.length - 1];
    const doc = m.document ? { fileId: m.document.file_id, fileName: m.document.file_name, fileSize: m.document.file_size } : photo ? { fileId: photo.file_id, fileName: 'image.jpg', fileSize: photo.file_size } : undefined;
    const handled = await route(ctx, { text: m.text ?? m.caption, document: doc, messageId: m.message_id });
    if (!handled && m.text && !m.text.startsWith('/')) {
      const t = m.text.trim();
      if (/^(0x[0-9a-fA-F]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})$/.test(t)) return void (await ctx.reply('Open this token?', { reply_markup: { inline_keyboard: [[{ text: '📊 Live Workspace', callback_data: 'ws:ask' }]] } }), d.flows.start(uid(ctx), 'ws_open', 'addr', {}), await route(ctx, { text: t }));
      await say(ctx, helpText());
    }
  });

  bot.catch(async (err) => onError(err.ctx, err.error));
  return bot;
}
