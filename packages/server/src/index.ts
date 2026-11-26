import Fastify from 'fastify';
import { DECK_SIZE, MATCH_DURATION_SEC } from '@slop-royale/shared';

const server = Fastify({ logger: true });

server.get('/health', async () => {
  return {
    ok: true,
    game: 'slop-royale',
    deckSize: DECK_SIZE,
    matchDurationSec: MATCH_DURATION_SEC,
  };
});

const port = Number(process.env.PORT ?? 3001);
const host = process.env.HOST ?? '0.0.0.0';

async function start() {
  try {
    await server.listen({ port, host });
  } catch (err) {
    server.log.error(err);
    process.exit(1);
  }
}

void start();
