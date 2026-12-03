import type { MiddlewareHandler } from 'hono';

export const judgeMode = () => process.env.XORR_JUDGE_MODE === '1';
export const signingUnavailable = 'Setup required: XORR_KEY_DELEGATE';

/** Registered before authentication, idempotency, builders and senders. The RPC relay
 * filters JSON-RPC batches separately. MCP offers only read-only tools. */
export const judgeGuard: MiddlewareHandler = async (c, next) => {
  if (judgeMode()) {
    const read = ['GET', 'HEAD', 'OPTIONS'].includes(c.req.method);
    const readPost = c.req.method === 'POST' && ['/mcp', '/rpc'].includes(c.req.path);
    if ((!read && !readPost) || c.req.path === '/privy/policy')
      return c.json({ error: signingUnavailable }, 503);
  }
  return next();
};
