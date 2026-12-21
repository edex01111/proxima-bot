import type { Context } from 'grammy';

export interface FlowState {
  name: string;
  step: string;
  data: Record<string, any>;
  updatedAt: number;
}

export interface FlowInput {
  text?: string;
  fromButton?: boolean;
  document?: { fileId: string; fileName?: string; fileSize?: number };
  forwardChatId?: number;
  messageId?: number;
}

export type FlowHandler = (ctx: Context, state: FlowState, input: FlowInput) => Promise<void>;
export type PendingAction = () => Promise<void>;

export const FLOW_TTL_MS = 15 * 60_000;

/** Per-user, in-memory conversation state for multi-step wizards (with expiry). */
export class FlowManager {
  private states = new Map<number, FlowState>();
  private handlers = new Map<string, FlowHandler>();

  constructor(private readonly now: () => number = Date.now) {}

  register(name: string, handler: FlowHandler): void {
    this.handlers.set(name, handler);
  }

  handler(name: string): FlowHandler | undefined {
    return this.handlers.get(name);
  }

  start(userId: number, name: string, step: string, data: Record<string, any> = {}): FlowState {
    const s = { name, step, data, updatedAt: this.now() };
    this.states.set(userId, s);
    return s;
  }

  get(userId: number): FlowState | undefined {
    const s = this.states.get(userId);
    if (s && this.now() - s.updatedAt > FLOW_TTL_MS) {
      this.states.delete(userId);
      return undefined;
    }
    return s;
  }

  next(userId: number, step: string, patch: Record<string, any> = {}): FlowState {
    const s = this.get(userId);
    if (!s) throw new Error('This action expired. Start again from /menu.');
    s.step = step;
    Object.assign(s.data, patch);
    s.updatedAt = this.now();
    return s;
  }

  /** Puts the flow into a confirmation step; the action only runs when the user taps ✅ Confirm. */
  confirm(userId: number, action: PendingAction): void {
    const s = this.get(userId) ?? this.start(userId, 'confirm', 'confirm');
    s.step = 'confirm';
    s.data.pending = action;
    s.updatedAt = this.now();
  }

  /** Atomically takes and clears the pending action so it can never run twice. */
  takePending(userId: number): PendingAction | undefined {
    const s = this.get(userId);
    if (!s || s.step !== 'confirm' || typeof s.data.pending !== 'function') return undefined;
    this.states.delete(userId);
    return s.data.pending as PendingAction;
  }

  clear(userId: number): boolean {
    return this.states.delete(userId);
  }
}
