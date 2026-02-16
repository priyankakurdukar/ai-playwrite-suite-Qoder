import express from 'express';
import cors from 'cors';
import path from 'path';
import http from 'http';
import { WebSocket, WebSocketServer } from 'ws';
import { config } from '../config/config';
import { logger } from '../config/logger';
import apiRouter from './api';

const app = express();

// ---------------------------------------------------------------------------
// Middleware
// ---------------------------------------------------------------------------
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Request logging
app.use((req, _res, next) => {
  logger.info(`${req.method} ${req.url}`, { ip: req.ip });
  next();
});

// Static file serving from public/
app.use(express.static(path.join(__dirname, 'public')));

// API routes
app.use('/api', apiRouter);

// Serve index.html for any non-API route (SPA fallback)
app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ---------------------------------------------------------------------------
// Error handling middleware
// ---------------------------------------------------------------------------
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  logger.error('Unhandled server error', { error: err.message, stack: err.stack });
  res.status(500).json({
    error: 'Internal server error',
    message: process.env.NODE_ENV === 'development' ? err.message : 'An unexpected error occurred',
  });
});

// ---------------------------------------------------------------------------
// HTTP + WebSocket Server
// ---------------------------------------------------------------------------
const server = http.createServer(app);

const wss = new WebSocketServer({ server, path: '/ws' });

const clients = new Set<WebSocket>();

wss.on('connection', (ws: WebSocket, req) => {
  logger.info('WebSocket client connected', { origin: req.headers.origin });
  clients.add(ws);

  ws.on('message', (raw) => {
    try {
      const message = JSON.parse(raw.toString());
      logger.info('WebSocket message received', { type: message.type });
      handleClientMessage(ws, message);
    } catch {
      logger.warn('Invalid WebSocket message received');
      ws.send(JSON.stringify({ type: 'error', data: { message: 'Invalid message format' } }));
    }
  });

  ws.on('close', () => {
    clients.delete(ws);
    logger.info('WebSocket client disconnected');
  });

  ws.on('error', (err) => {
    logger.error('WebSocket error', { error: err.message });
    clients.delete(ws);
  });

  // Send welcome message
  ws.send(JSON.stringify({
    type: 'connected',
    data: { message: 'Connected to AI Playwright Suite', timestamp: new Date().toISOString() },
  }));
});

/**
 * Handle incoming WebSocket messages from clients.
 */
function handleClientMessage(ws: WebSocket, message: { type: string; data?: unknown }): void {
  switch (message.type) {
    case 'ping':
      ws.send(JSON.stringify({ type: 'pong', data: { timestamp: new Date().toISOString() } }));
      break;
    case 'subscribe':
      // Clients can subscribe to specific scenario updates - for now, all clients get all updates
      ws.send(JSON.stringify({ type: 'subscribed', data: message.data }));
      break;
    default:
      ws.send(JSON.stringify({ type: 'ack', data: { received: message.type } }));
      break;
  }
}

/**
 * Broadcast a message to all connected WebSocket clients.
 *
 * Message types:
 * - scenario:generated  -- When AI generates a scenario
 * - dryrun:started      -- When dry run begins
 * - dryrun:stage        -- When entering a new stage
 * - dryrun:step         -- When executing a step (with expected/actual)
 * - dryrun:completed    -- When dry run finishes
 * - dryrun:error        -- On errors
 */
export function broadcast(type: string, data: unknown): void {
  const payload = JSON.stringify({ type, data, timestamp: new Date().toISOString() });
  let sent = 0;

  for (const client of clients) {
    if (client.readyState === WebSocket.OPEN) {
      try {
        client.send(payload);
        sent++;
      } catch (err) {
        logger.error('Failed to send WebSocket message', { error: (err as Error).message });
        clients.delete(client);
      }
    } else {
      clients.delete(client);
    }
  }

  logger.debug(`Broadcast [${type}] sent to ${sent} client(s)`);
}

// ---------------------------------------------------------------------------
// Start Server
// ---------------------------------------------------------------------------
const PORT = config.server.port;
const HOST = config.server.host;

server.listen(PORT, () => {
  logger.info(`AI Playwright Suite server running at http://${HOST}:${PORT}`);
  logger.info(`WebSocket server available at ws://${HOST}:${PORT}/ws`);
  logger.info(`Static files served from ${path.join(__dirname, 'public')}`);
});

// ---------------------------------------------------------------------------
// Graceful Shutdown
// ---------------------------------------------------------------------------
function gracefulShutdown(signal: string): void {
  logger.info(`Received ${signal}. Starting graceful shutdown...`);

  // Close all WebSocket connections
  for (const client of clients) {
    try {
      client.send(JSON.stringify({ type: 'server:shutdown', data: { message: 'Server is shutting down' } }));
      client.close(1001, 'Server shutting down');
    } catch {
      // Client may already be closed
    }
  }
  clients.clear();

  // Close the WebSocket server
  wss.close(() => {
    logger.info('WebSocket server closed');
  });

  // Close the HTTP server
  server.close(() => {
    logger.info('HTTP server closed');
    process.exit(0);
  });

  // Force exit after 10 seconds if graceful shutdown stalls
  setTimeout(() => {
    logger.error('Graceful shutdown timed out, forcing exit');
    process.exit(1);
  }, 10000);
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

process.on('uncaughtException', (err) => {
  logger.error('Uncaught exception', { error: err.message, stack: err.stack });
  gracefulShutdown('uncaughtException');
});

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled rejection', { reason: String(reason) });
});

export { app, server, wss };
