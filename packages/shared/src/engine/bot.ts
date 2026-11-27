import { BRIDGES } from '../constants.js';
import { getCharacterDef } from '../characters/registry.js';
import { clampToDeployZone, playCard } from './simulation.js';
import type { BotDifficulty, GameState } from './types.js';

export interface BotState {
  decisionTimer: number;
  preferredLane: 'left' | 'right';
}

export function createBotState(): BotState {
  return {
    decisionTimer: 1.1,
    preferredLane: 'left',
  };
}

const DIFFICULTY_CADENCE: Record<BotDifficulty, number> = {
  chill: 1.65,
  normal: 0.9,
  hard: 0.45,
};

const DIFFICULTY_PUSH_THRESHOLD: Record<BotDifficulty, number> = {
  chill: 8.5,
  normal: 7.2,
  hard: 7.0,
};

function pickAffordable(
  hand: string[],
  cash: number,
  priorityOrder: string[],
  fallbackAny = false
): string | null {
  for (const id of priorityOrder) {
    if (!hand.includes(id)) continue;
    const def = getCharacterDef(id);
    if (cash >= def.cost) return id;
  }
  if (fallbackAny) {
    for (const id of hand) {
      const def = getCharacterDef(id);
      if (cash >= def.cost) return id;
    }
  }
  return null;
}

export function stepTrainingBot(
  state: GameState,
  bot: BotState,
  dt: number,
  difficulty: BotDifficulty = 'normal'
): void {
  if (state.status !== 'playing') return;

  bot.decisionTimer -= Math.max(0, dt);
  if (bot.decisionTimer > 0) return;

  bot.decisionTimer = DIFFICULTY_CADENCE[difficulty];

  const botPlayer = state.players[1];
  const cash = botPlayer.cash;
  const hand = botPlayer.hand;

  // 1. Défense contre les unités adverses qui s'approchent
  const threats = state.units
    .filter((u) => u.team === 0 && u.hp > 0 && u.y < 520)
    .sort((a, b) => a.y - b.y);

  if (threats.length > 0) {
    const topThreat = threats[0]!;
    let counterOrder: string[];

    if (topThreat.defId === 'aleix') {
      counterOrder = ['viktor', 'tagi', 'leoy'];
    } else if (topThreat.defId === 'tagi') {
      counterOrder = ['viktor', 'leoy', 'tagi'];
    } else if (topThreat.defId === 'viktor') {
      counterOrder = ['leoy', 'tagi', 'viktor'];
    } else {
      counterOrder = ['leoy', 'tagi', 'viktor'];
    }

    const cardId = pickAffordable(hand, cash, counterOrder, true);
    if (cardId) {
      const bridgeX = topThreat.x < 270 ? BRIDGES[0]!.x : BRIDGES[1]!.x;
      const isRanged = cardId === 'tagi';
      const targetX = (topThreat.x + bridgeX) * 0.5;
      const targetY = isRanged
        ? 185
        : topThreat.y < 230
          ? 185
          : Math.min(350, topThreat.y - 55);
      const pos = clampToDeployZone(1, targetX, targetY);
      if (playCard(state, 1, cardId, pos.x, pos.y)) {
        return;
      }
    }
  }

  // 2. En normal/hard, accompagne Aleix en marche avec Tagi derrière lui
  if (difficulty !== 'chill' && cash >= 3) {
    const advancingAleix = state.units.find(
      (u) => u.team === 1 && u.defId === 'aleix' && u.y > 220 && u.y < 460
    );
    if (advancingAleix) {
      const supportId = pickAffordable(hand, cash, ['tagi', 'viktor']);
      if (supportId) {
        const pos = clampToDeployZone(1, advancingAleix.x, 300);
        if (playCard(state, 1, supportId, pos.x, pos.y)) {
          return;
        }
      }
    }
  }

  // 3. Push offensif quand la réserve de pièces atteint le seuil
  const threshold = state.isDoubleCash
    ? Math.min(5.5, DIFFICULTY_PUSH_THRESHOLD[difficulty])
    : DIFFICULTY_PUSH_THRESHOLD[difficulty];

  if (cash >= threshold) {
    const pushCard = pickAffordable(hand, cash, ['aleix', 'leoy', 'viktor', 'tagi'], true);
    if (pushCard) {
      const bridge = bot.preferredLane === 'left' ? BRIDGES[0]! : BRIDGES[1]!;
      const pos = clampToDeployZone(1, bridge.x, pushCard === 'tagi' ? 280 : 335);
      if (playCard(state, 1, pushCard, pos.x, pos.y)) {
        bot.preferredLane = bot.preferredLane === 'left' ? 'right' : 'left';
      }
    }
  }
}
