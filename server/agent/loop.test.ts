import { afterEach, describe, expect, it, vi } from 'vitest';
import { runAgent, type Tool } from './loop';

const tools: Tool[] = [{ name: 'look_up', description: 'd', input_schema: { type: 'object', properties: {} }, run: async () => ({}) }];

afterEach(() => vi.unstubAllEnvs());

describe('runAgent', () => {
  it('rejects without a key', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', '');
    await expect(runAgent({ system: 's', prompt: 'p', tools })).rejects.toThrow('ANTHROPIC_API_KEY is not set');
  });

  it('runs the tool the model asks for and returns its reply and steps', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'test-placeholder');
    const run = vi.fn(async (input: unknown) => ({ found: (input as { query: string }).query }));
    const tool: Tool = { name: 'look_up', description: 'd', input_schema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] }, run };
    const create = vi.fn()
      .mockResolvedValueOnce({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'tu_1', name: 'look_up', input: { query: 'lamp' } }] })
      .mockResolvedValueOnce({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'Found the lamp.' }] });
    const out = await runAgent({ system: 's', prompt: 'find a lamp', tools: [tool] }, { messages: { create } } as never);
    expect(out).toEqual({ reply: 'Found the lamp.', steps: [{ tool: 'look_up', input: { query: 'lamp' }, output: { found: 'lamp' } }] });
    const second = create.mock.calls[1][0];
    expect(second.messages.at(-1)).toEqual({ role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu_1', content: JSON.stringify({ found: 'lamp' }) }] });
  });

  it('asks for low effort, so a tool loop fits the fallback window', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'test-placeholder');
    const create = vi.fn(async (_params: unknown) => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'Done.' }] }));
    await runAgent({ system: 's', prompt: 'p', tools }, { messages: { create } } as never);
    expect(create.mock.calls[0][0]).toMatchObject({ output_config: { effort: 'low' } });
  });

  it('throws on a cut or empty answer, so it is never recorded', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'test-placeholder');
    const cut = vi.fn(async () => ({ stop_reason: 'max_tokens', content: [{ type: 'text', text: 'The Aero' }] }));
    await expect(runAgent({ system: 's', prompt: 'p', tools }, { messages: { create: cut } } as never)).rejects.toThrow('the agent gave no answer');
    const empty = vi.fn(async () => ({ stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }] }));
    await expect(runAgent({ system: 's', prompt: 'p', tools }, { messages: { create: empty } } as never)).rejects.toThrow('the agent gave no answer');
  });

  it('stops after maxTurns', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'test-placeholder');
    const create = vi.fn(async () => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'tu', name: 'look_up', input: {} }] }));
    await expect(runAgent({ system: 's', prompt: 'p', tools, maxTurns: 2 }, { messages: { create } } as never)).rejects.toThrow(/2 turns/);
    expect(create).toHaveBeenCalledTimes(2);
  });
});
