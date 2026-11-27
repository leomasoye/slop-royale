import Fastify from 'fastify';
import { WebSocketServer } from 'ws';
import { DECK_SIZE, MATCH_DURATION_SEC } from '@slop-royale/shared';
import { RoomManager } from './RoomManager.js';

export interface RunningServer {
  port: number;
  close: () => Promise<void>;
}

export async function startServer(
  port = Number(process.env.PORT ?? 3001),
  host = process.env.HOST ?? '0.0.0.0'
): Promise<RunningServer> {
  const server = Fastify({ logger: process.env.SLOP_QUIET_LOG !== '1' });
  const roomManager = new RoomManager();

  server.get('/health', async (_req, reply) => {
    void reply.header('Access-Control-Allow-Origin', '*');
    return {
      ok: true,
      game: 'slop-royale',
      deckSize: DECK_SIZE,
      matchDurationSec: MATCH_DURATION_SEC,
      activeRooms: roomManager.getRoomCount(),
    };
  });

  const wss = new WebSocketServer({ server: server.server, path: '/ws' });

  wss.on('connection', (ws) => {
    ws.on('message', (data) => {
      roomManager.handleMessage(ws, data.toString());
    });
    ws.on('close', () => {
      roomManager.handleClose(ws);
    });
    ws.on('error', () => {
      roomManager.handleClose(ws);
    });
  });

  const address = await server.listen({ port, host });
  const boundAddress = server.server.address();
  const actualPort =
    typeof boundAddress === 'object' && boundAddress ? boundAddress.port : port;
  server.log.info(`Slop Royale server ready on ${address} (ws path /ws)`);

  return {
    port: actualPort,
    close: async () => {
      roomManager.disposeAll();
      await new Promise<void>((resolve) => wss.close(() => resolve()));
      await server.close();
    },
  };
}

if (process.env.SLOP_NO_AUTOSTART !== '1') {
  startServer()
    .then((running) => {
      const shutdown = () => {
        void running.close().then(() => process.exit(0));
      };
      process.on('SIGINT', shutdown);
      process.on('SIGTERM', shutdown);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
