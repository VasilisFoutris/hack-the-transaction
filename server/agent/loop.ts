import Anthropic from '@anthropic-ai/sdk';

export type Tool = {
  name: string;
  description: string;
  input_schema: Anthropic.Tool.InputSchema;
  run(input: unknown): Promise<unknown>;
};

export type AgentStep = { tool: string; input: unknown; output: unknown };

type Client = Pick<Anthropic, 'messages'>;

// The model id comes from the claude-api skill at build time. Set AGENT_MODEL to use another one.
const DEFAULT_MODEL = 'claude-opus-5-5';

/**
 * A tool use loop: send the conversation, run every tool the model asks for, send the results back,
 * and stop when the model answers without asking for a tool. The key stays on the server.
 */
export async function runAgent(
  { system, prompt, tools, maxTurns = 6 }: { system: string; prompt: string; tools: Tool[]; maxTurns?: number },
  client?: Client,
): Promise<{ reply: string; steps: AgentStep[] }> {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set');
  const api = client ?? new Anthropic();
  const messages: Anthropic.MessageParam[] = [{ role: 'user', content: prompt }];
  const steps: AgentStep[] = [];
  const definitions = tools.map(({ name, description, input_schema }) => ({ name, description, input_schema }));

  for (let turn = 0; turn < maxTurns; turn++) {
    const response = await api.messages.create({
      model: process.env.AGENT_MODEL || DEFAULT_MODEL,
      max_tokens: 16000,
      // Low effort keeps a two turn tool loop inside the 20 second fallback window.
      output_config: { effort: 'low' },
      system,
      tools: definitions,
      messages,
    });
    if (response.stop_reason === 'refusal') throw new Error('the model declined this request');
    if (response.stop_reason !== 'tool_use') {
      const reply = response.content.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('\n').trim();
      // A cut or empty answer must replay, never be recorded over a good one.
      if (response.stop_reason === 'max_tokens' || !reply) throw new Error('the agent gave no answer');
      return { reply, steps };
    }
    // Keep the whole assistant turn, thinking blocks included, then answer every tool call in one user message.
    messages.push({ role: 'assistant', content: response.content });
    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const block of response.content) {
      if (block.type !== 'tool_use') continue;
      const tool = tools.find((t) => t.name === block.name);
      try {
        if (!tool) throw new Error(`unknown tool ${block.name}`);
        const output = await tool.run(block.input);
        steps.push({ tool: block.name, input: block.input, output });
        results.push({ type: 'tool_result', tool_use_id: block.id, content: JSON.stringify(output) });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        steps.push({ tool: block.name, input: block.input, output: { error: message } });
        results.push({ type: 'tool_result', tool_use_id: block.id, content: message, is_error: true });
      }
    }
    messages.push({ role: 'user', content: results });
  }
  throw new Error(`the agent did not finish in ${maxTurns} turns`);
}
