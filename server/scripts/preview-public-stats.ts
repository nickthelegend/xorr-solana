/** Local read-only capture harness; serves the production stats handler, never a response fixture. */
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { serve } from '@hono/node-server';
import { predictRoutes } from '../src/routes/predict.js';
const app = new Hono();
app.use('*', cors({ origin: ['http://127.0.0.1:8730', 'http://localhost:8730'] }));
app.get('/predict/stats', (c) => predictRoutes.fetch(c.req.raw));
const server = serve({ fetch: app.fetch, hostname: '127.0.0.1', port: 8731 });
process.on('SIGTERM', () => server.close(() => process.exit(0)));
