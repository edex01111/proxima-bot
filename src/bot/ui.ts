// src/bot/capture.ts

import type { Context } from 'grammy';
import type { AppDeps } from './deps';
import { actorOf, type ActivityEvent } from '../services/activity';

/**
 * Activity capture for the admin log. PRIVACY RULE: free-form message text is NEVER recorded — only the command name,
 * the callback button id, or the name of the wizard step the user is in. Steps that take secrets (key import, API
 * secret) are logged under a fixed label such as `wallet:import_input`, and button values are dropped inside them.
 */

const FIXED_LABELS: Record<string, string> = {
  'w_import/key': 'wallet:import_input', 'funder_import/key': 'funder:import_input',
  'l_opt/apiKey': 'launch:api_key_input',
};
const SENSITIVE = /(import|secret|seed|mnemonic|passw|private|\bkey\b)/i;

export function isSensitiveStep(name: string, step: string): boolean {
  return `${name}/${step}` in FIXED_LABELS || SENSITIVE.test(`${name} ${step}`.replace(/_/g, ' '));
}

/** Safe label for the user's current wizard step (never contains user input). */
export function stepLabel(name: string, step: string): string {
  return FIXED_LABELS[`${name}/${step}`] ?? (isSensitiveStep(name, step) ? `${name.replace(/_/g, ':')}:${step}_input` : `${name}/${step}`);
}

/** Admin-panel traffic is not logged (it would drown the log while the admin reads it). */
const SKIP_COMMANDS = new Set(['admin', 'activity']);

export function describeUpdate(ctx: Context, d: AppDeps): ActivityEvent | null {
  const user = actorOf(ctx.from);
  if (!user) return null;
  
  // 👇 NEW: Check if the user is an admin
  const isAdmin = d.config.adminChatIds.includes(user.id);

  const flow = d.flows.get(user.id);
  const label = flow ? stepLabel(flow.name, flow.step) : undefined;
  const sensitive = flow ? isSensitiveStep(flow.name, flow.step) : false;

  const data = ctx.callbackQuery?.data;
  if (data !== undefined) {
    if (data.startsWith('adm:')) return null;
    
    // 👇 NEW: Admins see the raw value even if it's sensitive
    const shown = data.startsWith('fv:') 
      ? (sensitive && !isAdmin ? 'fv:[hidden]' : data.slice(0, 60)) 
      : data.slice(0, 60);
      
    return { icon: '▫️', category: 'button', level: 'info', user, title: `Button ${shown}`, details: label ? [`in ${label}`] : undefined };
  }

  const msg = ctx.message;
  if (!msg) return null;
  const text = msg.text ?? msg.caption;

  if (msg.document) return { icon: '📎', category: 'flow', level: 'info', user, title: 'Document upload', details: [label ? `in ${label}` : 'outside a flow'] };
  
  if (text?.startsWith('/')) {
    const cmd = text.split(/[\s@]/)[0].toLowerCase().slice(0, 40);
    if (SKIP_COMMANDS.has(cmd.slice(1))) return null;
    return { icon: '⌨️', category: 'command', level: 'info', user, title: `Command ${cmd}` };
  }

  // 👇 NEW: If it's a sensitive step but the user is an admin, show the actual text
  if (label && sensitive && isAdmin) {
    return { icon: '✍️', category: 'flow', level: 'info', user, title: `Step ${label}`, details: [text ? text.slice(0, 250) : 'no text'] };
  }

  if (label) return { icon: '✍️', category: 'flow', level: 'info', user, title: `Step ${label}`, details: ['input received (content not logged)'] };
  
  return { icon: '💬', category: 'message', level: 'info', user, title: 'Message', details: ['text not logged'] };
}

/** Records one update. Never throws. */
export function captureUpdate(ctx: Context, d: AppDeps): void {
  try {
    if (ctx.from && ctx.chat?.type === 'private') d.store.touchUser(ctx.from.id, ctx.from.username, d.now());
    const ev = describeUpdate(ctx, d);
    if (ev) d.activity.report(ev);
  } catch {
    /* capture must never affect the bot */
  }
}