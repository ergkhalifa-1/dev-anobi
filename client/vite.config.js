import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import net from 'node:net';

const API_PORT = 5000;

/**
 * When the API isn't running, answer /api requests with 503 instead of letting
 * the proxy fail (which logs a stack trace per request). The client treats 503
 * as "offline" and falls back to the sample data in src/data/seed.js.
 */
function apiOfflineGuard() {
  let up = false;
  let checkedAt = 0;
  let warned = false;

  const probe = () =>
    new Promise((resolve) => {
      const socket = net.connect({ port: API_PORT, host: '127.0.0.1' });
      const done = (ok) => {
        socket.destroy();
        resolve(ok);
      };
      socket.setTimeout(500, () => done(false));
      socket.once('connect', () => done(true));
      socket.once('error', () => done(false));
    });

  return {
    name: 'api-offline-guard',
    configureServer(server) {
      // Registered before Vite's internal middlewares, so it runs before the proxy.
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith('/api')) return next();
        if (Date.now() - checkedAt > 3000) {
          up = await probe();
          checkedAt = Date.now();
          if (up) warned = false;
        }
        if (up) return next();
        if (!warned) {
          warned = true;
          server.config.logger.warn(
            `[devx] API not running on :${API_PORT}; serving sample data. Start it with "cd server && npm run dev".`,
            { timestamp: true }
          );
        }
        res.statusCode = 503;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ error: 'API offline' }));
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), apiOfflineGuard()],
  server: {
    port: 5173,
    proxy: {
      '/api': `http://localhost:${API_PORT}`,
      '/uploads': `http://localhost:${API_PORT}`,
    },
  },
});
