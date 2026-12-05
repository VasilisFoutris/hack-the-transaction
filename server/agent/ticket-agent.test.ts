import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import agent from '../../netlify/functions/agent';
import type { CheckoutDeps } from '../checkout/decide';
import { getStore, memoryStore } from '../store';
import { fakeStripe, mariaWithMandate, secrets } from './testing';
import { MARIA_PROMPT, parseAgentBody, replyFor, runTicketAgent } from './ticket-agent';

const now = new Date('2026-12-05T12:00:00.000Z');

let dir: string;
beforeEach(() => {
  vi.stubEnv('DEMO_RECORD', '');
  vi.stubEnv('DEMO_FORCE_REPLAY', '');
  dir = mkdtempSync(join(tmpdir(), 'cosign-agent-'));
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

async function setup() {
  const store = memoryStore();
  const stripe = fakeStripe();
  const deps: CheckoutDeps = { store, secrets, pay: { secretKey: 'sk_test_x', makeClient: stripe.makeClient }, now: () => now, recordingsDir: dir };
  const maria = await mariaWithMandate(store);
  return { store, stripe, deps, maria };
}

describe('runTicketAgent without a key (scripted)', () => {
  it('buys for real through the tool and answers seed: true', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', '');
    const { deps, maria, stripe } = await setup();
    const out = await runTicketAgent({ prompt: MARIA_PROMPT, passToken: maria.token, signed: maria.signed }, deps);
    expect(out).toMatchObject({ decision: { outcome: 'allowed', reason: 'ok', used: 1, cap: 2 }, replayed: false, seed: true });
    expect(out.reply).toBe('I bought one derby ticket for €60, within your mandate. Your cap shows 1 of 2.');
    expect(out.steps).toHaveLength(1);
    expect(out.steps[0]).toMatchObject({ tool: 'buy_ticket', input: { qty: 1, maxPriceCents: 8000 } });
    expect(stripe.intents.create).toHaveBeenCalledTimes(1);
  });

  it('asks for approval on a €120 ticket', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', '');
    const { deps, maria } = await setup();
    const out = await runTicketAgent({ prompt: 'A premium seat', passToken: maria.token, signed: maria.signed, priceCents: 12000 }, deps);
    expect(out.decision).toMatchObject({ outcome: 'ask', reason: 'outside_mandate' });
    expect(out.reply).toBe('This ticket costs €120, more than the €80 your mandate allows, so I asked you to approve it.');
  });
});

describe('runTicketAgent with a key', () => {
  it('uses the live model reply and the real decision from its tool call', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'test-placeholder');
    const { deps, maria } = await setup();
    const create = vi.fn()
      .mockResolvedValueOnce({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'tu_1', name: 'buy_ticket', input: { event: 'derby-2026-12-13', qty: 1, maxPriceCents: 8000 } }] })
      .mockResolvedValueOnce({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'Bought one derby ticket for €60.' }] });
    const out = await runTicketAgent({ prompt: 'live test prompt one', passToken: maria.token, signed: maria.signed }, deps, { messages: { create } } as never);
    expect(out).toMatchObject({ reply: 'Bought one derby ticket for €60.', decision: { outcome: 'allowed', used: 1 }, replayed: false, seed: false });
    expect(out.steps).toHaveLength(1);
  });

  it('falls back to the scripted agent when the model fails, so the decision is still computed now', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'test-placeholder');
    const { deps, maria, stripe } = await setup();
    const create = vi.fn(async () => { throw new Error('overloaded'); });
    const out = await runTicketAgent({ prompt: 'live test prompt with no recording', passToken: maria.token, signed: maria.signed }, deps, { messages: { create } } as never);
    expect(out).toMatchObject({ decision: { outcome: 'allowed', used: 1 }, seed: true });
    expect(stripe.intents.create).toHaveBeenCalledTimes(1);
  });

  it('keeps the decision of a live run that bought before failing, and never buys twice', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'test-placeholder');
    const { deps, maria, stripe } = await setup();
    const create = vi.fn()
      .mockResolvedValueOnce({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'tu_1', name: 'buy_ticket', input: { event: 'derby-2026-12-13', qty: 1, maxPriceCents: 8000 } }] })
      .mockRejectedValueOnce(new Error('overloaded'));
    const out = await runTicketAgent({ prompt: 'live test prompt that fails late', passToken: maria.token, signed: maria.signed }, deps, { messages: { create } } as never);
    expect(out).toMatchObject({ decision: { outcome: 'allowed', used: 1 }, seed: true });
    expect(stripe.intents.create).toHaveBeenCalledTimes(1);
  });
});

describe('replyFor', () => {
  it('has a sentence for every refusal', () => {
    const d = { pseudonym: 'ps_x', used: 2, cap: 2 };
    expect(replyFor({ ...d, outcome: 'refused', reason: 'cap_full' }, 6000, 8000)).toBe('I did not buy it because you already hold 2 of 2 tickets for this match.');
    expect(replyFor({ ...d, outcome: 'refused', reason: 'bad_signature' }, 6000, 8000)).toContain('no mandate signed');
    expect(replyFor({ ...d, outcome: 'step_up', reason: 'shared_card' }, 6000, 8000)).toContain('extra check');
  });
});

describe('parseAgentBody', () => {
  it('needs a prompt and a pass token and checks priceCents', () => {
    expect(parseAgentBody({})).toBe('prompt is required, at most 2000 characters');
    expect(parseAgentBody({ prompt: 'x'.repeat(2001), passToken: 't' })).toBe('prompt is required, at most 2000 characters');
    expect(parseAgentBody({ prompt: 'p' })).toBe('passToken is required');
    expect(parseAgentBody({ prompt: 'p', passToken: 't', priceCents: 12.5 })).toBe('priceCents must be a whole number of cents');
    expect(parseAgentBody({ prompt: 'p', passToken: 't', priceCents: 12000 })).toEqual({ prompt: 'p', passToken: 't', priceCents: 12000 });
  });
});

describe('the agent function', () => {
  beforeEach(async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', '');
    vi.stubEnv('STRIPE_SECRET_KEY', '');
    vi.stubEnv('PASS_TOKEN_SECRET', 'fn-pass-secret');
    vi.stubEnv('PSEUDONYM_SECRET', 'fn-pseudonym-secret');
    await getStore().clear();
  });
  const post = (body: unknown) => agent(new Request('http://localhost:5173/api/agent', { method: 'POST', body: JSON.stringify(body) }));

  it('refuses a body with no pass token', async () => {
    expect((await post({ prompt: MARIA_PROMPT })).status).toBe(400);
  });

  it('answers a request with no mandate with a real refused bad_signature', async () => {
    const maria = await mariaWithMandate(getStore(), {}, 'fn-pass-secret');
    const res = await post({ prompt: MARIA_PROMPT, passToken: maria.token });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ decision: { outcome: 'refused', reason: 'bad_signature' }, seed: true });
  });

  it('buys with the signed mandate, paying from the Stripe seed recordings when no key works', async () => {
    const maria = await mariaWithMandate(getStore(), {}, 'fn-pass-secret');
    const res = await post({ prompt: MARIA_PROMPT, passToken: maria.token, signed: maria.signed });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ decision: { outcome: 'allowed', used: 1, cap: 2 }, replayed: true, seed: true });
  });
});
