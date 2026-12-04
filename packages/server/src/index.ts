import os from 'node:os';
import Fastify from 'fastify';
import { WebSocketServer } from 'ws';
import {
  DECK_SIZE,
  MATCH_DURATION_SEC,
  resolveVersusArenaId,
} from '@slop-royale/shared';
import { RoomManager } from './RoomManager.js';

const VIRTUAL_IFACE_RE = /virtual|vbox|vmware|hyper-v|vethernet|wsl|docker|tailscale|loopback/i;

function getLanAddresses(): string[] {
  const interfaces = os.networkInterfaces();
  const preferred: string[] = [];
  const fallback: string[] = [];

  for (const [name, addrs] of Object.entries(interfaces)) {
    if (!addrs) continue;
    for (const addr of addrs) {
      if (addr.family !== 'IPv4' || addr.internal) continue;
      if (addr.address.startsWith('169.254.')) continue;

      const isVirtual = addr.address.startsWith('192.168.56.') || VIRTUAL_IFACE_RE.test(name);
      if (isVirtual) {
        fallback.push(addr.address);
      } else {
        preferred.push(addr.address);
      }
    }
  }

  return preferred.length > 0 ? preferred : fallback;
}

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
      runtime: 'node',
      deckSize: DECK_SIZE,
      matchDurationSec: MATCH_DURATION_SEC,
      activeRooms: roomManager.getRoomCount(),
      queueSize: roomManager.getQueueSize(),
      lanIps: getLanAddresses(),
    };
  });

  server.post('/api/rooms', async (req, reply) => {
    void reply.header('Access-Control-Allow-Origin', '*');
    const body = req.body as { arenaId?: unknown } | undefined;
    const arenaId = resolveVersusArenaId(body?.arenaId);
    const code = roomManager.allocateRoom('private', arenaId);
    return reply.code(201).send({ code, arenaId });
  });

  server.get<{ Params: { code: string } }>('/api/rooms/:code', async (req, reply) => {
    void reply.header('Access-Control-Allow-Origin', '*');
    return roomManager.getRoomInfo(req.params.code);
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });

  server.server.on('upgrade', (request, socket, head) => {
    const pathname = new URL(request.url ?? '/', 'http://localhost').pathname;

    if (pathname === '/ws/matchmaking') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        ws.on('message', (data) => {
          roomManager.handleMatchmakingMessage(ws, data.toString());
        });
        ws.on('close', () => {
          roomManager.handleMatchmakingClose(ws);
        });
        ws.on('error', () => {
          roomManager.handleMatchmakingClose(ws);
        });
      });
      return;
    }

    if (pathname.startsWith('/ws/room/') || pathname === '/ws') {
      const codeHint = pathname.startsWith('/ws/room/')
        ? pathname.slice('/ws/room/'.length).replace(/[^A-Za-z0-9]/g, '').toUpperCase()
        : null;

      wss.handleUpgrade(request, socket, head, (ws) => {
        ws.on('message', (data) => {
          roomManager.handleRoomMessage(ws, codeHint, data.toString());
        });
        ws.on('close', () => {
          roomManager.handleRoomClose(ws);
        });
        ws.on('error', () => {
          roomManager.handleRoomClose(ws);
        });
      });
      return;
    }

    socket.destroy();
  });

  const address = await server.listen({ port, host });
  const boundAddress = server.server.address();
  const actualPort =
    typeof boundAddress === 'object' && boundAddress ? boundAddress.port : port;
  server.log.info(`Slop Royale server ready on ${address} (ws /ws/room/:code, /ws/matchmaking)`);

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
