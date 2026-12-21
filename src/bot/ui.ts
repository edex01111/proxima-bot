import { InlineKeyboard, type Context } from 'grammy';
import type { AppConfig } from '../config';

export function mainMenu(cfg: AppConfig): InlineKeyboard {
  return new InlineKeyboard()
    .text('👛 Wallets', 'w:menu').text('💰 Funders', 'w:funders').row()
    .text('🚀 Launch', 'l:menu').text('📊 Live Workspace', 'ws:ask').row()
    .text('🤖 Automations', 'a:menu').text('📈 Positions & P&L', 'ps:menu').row()
    .text('🔖 Tracker', 'tr:menu').text('🌐 Networks', 'nw:menu').row()
    .text('⚙️ Settings', 'st:menu').text('🧾 My activity', 'me:act').row()
    .url('📚 Proxima Docs', cfg.links.docs);
}

export const backKb = (to = 'menu', label = '⬅️ Back') => new InlineKeyboard().text(label, to).text('🏠 Menu', 'menu');
export const cancelKb = () => new InlineKeyboard().text('✖️ Cancel', 'x');
export const confirmKb = (label = '✅ Confirm') => new InlineKeyboard().text(label, 'ok').text('✖️ Cancel', 'x');

export function choiceKb(options: [label: string, value: string][], perRow = 3, cancel = true): InlineKeyboard {
  const kb = new InlineKeyboard();
  options.forEach(([label, value], i) => {
    kb.text(label, 'fv:' + value);
    if ((i + 1) % perRow === 0) kb.row();
  });
  if (options.length % perRow !== 0) kb.row();
  if (cancel) kb.text('✖️ Cancel', 'x');
  return kb;
}

export async function show(ctx: Context, html: string, kb?: InlineKeyboard): Promise<void> {
  const opts = { parse_mode: 'HTML' as const, reply_markup: kb, link_preview_options: { is_disabled: true } };
  if (ctx.callbackQuery?.message)
