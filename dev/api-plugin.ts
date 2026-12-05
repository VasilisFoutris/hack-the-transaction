import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { loadEnv, type Plugin } from 'vite';

// Serves /api/<name> in `npm run dev` by running netlify/functions/<name>.ts, the same file Netlify runs.
async function toRequest(req: IncomingMessage): Promise<Request> {
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) if (value !== undefined) headers.set(key, Array.isArray(value) ? value.join(', ') : value);
  const init: RequestInit = { method: req.method, headers };
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    init.body = Buffer.concat(chunks);
  }
  return new Request(`http://${req.headers.host ?? 'localhost'}${req.url ?? '/'}`, init);
}

async function send(res: ServerResponse, response: Response): Promise<void> {
  res.statusCode = response.status;
  response.headers.forEach((value, key) => res.setHeader(key, value));
  res.end(Buffer.from(await response.arrayBuffer()));
}

const fail = (status: number, message: string) =>
  new Response(JSON.stringify({ error: message }), { status, headers: { 'content-type': 'application/json' } });

export function apiPlugin(): Plugin {
  return {
    name: 'netlify-functions-dev',
    apply: 'serve',
    config(_, { mode }) {
      // The keys live in .env, which git ignores. Real environment variables win over the file.
      for (const [key, value] of Object.entries(loadEnv(mode, process.cwd(), ''))) if (process.env[key] === undefined) process.env[key] = value;
      process.env.DEMO_RECORD = '1';
    },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        // /oidc/* is the OpenID Connect provider (netlify/functions/oidc.ts), the rest lives under /api/<name>.
        const name = /^\/oidc(?:[/?]|$)/.test(req.url ?? '') ? 'oidc' : /^\/api\/([a-z0-9-]+)(?:[/?]|$)/.exec(req.url ?? '')?.[1];
        if (!name) return next();
        const file = resolve(process.cwd(), 'netlify/functions', `${name}.ts`);
        if (!existsSync(file)) return send(res, fail(404, `no function named ${name}`));
        try {
          const mod = await server.ssrLoadModule(file);
          await send(res, await mod.default(await toRequest(req)));
        } catch (error) {
          server.ssrFixStacktrace(error as Error);
          await send(res, fail(500, error instanceof Error ? error.message : String(error)));
        }
      });
    },
  };
}
