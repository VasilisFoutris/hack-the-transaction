export default async (_req: Request) => Response.json({ ok: true, time: new Date().toISOString() });

export const config = { path: '/api/health' };
