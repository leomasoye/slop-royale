import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import {
  BOT_TOWER_MAX_HP,
  TRAINING_TOWER_MAX_HP,
  activateUltimate,
  createBotState,
  createInitialGameState,
  generateBotDeck,
  playCard,
  stepSimulation,
  stepTrainingBot,
  type BotDifficulty,
  type BotState,
  type GameState,
} from '@slop-royale/shared';
import type { ArenaRenderer } from '../game/ArenaRenderer';

interface UseLocalMatchOptions {
  activeDeckRef: MutableRefObject<string[]>;
  gameStateRef: MutableRefObject<GameState>;
  rendererRef: MutableRefObject<ArenaRenderer | null>;
  onMatchReset: (nextState: GameState) => void;
}

export function useLocalMatch({
  activeDeckRef,
  gameStateRef,
  rendererRef,
  onMatchReset,
}: UseLocalMatchOptions) {
  const [difficulty, setDifficulty] = useState<BotDifficulty>('normal');
  const difficultyRef = useRef<BotDifficulty>(difficulty);
  const botStateRef = useRef<BotState>(createBotState());

  useEffect(() => {
    difficultyRef.current = difficulty;
  }, [difficulty]);

  const resetSoloMatch = useCallback(
    (targetDifficulty?: BotDifficulty) => {
      const diff = targetDifficulty ?? difficultyRef.current;
      const nextState = createInitialGameState(
        [activeDeckRef.current, generateBotDeck(diff, activeDeckRef.current)],
        { towerMaxHp: [undefined, BOT_TOWER_MAX_HP[diff]] }
      );
      gameStateRef.current = nextState;
      botStateRef.current = createBotState();
      rendererRef.current?.resetVisuals();
      onMatchReset(nextState);
    },
    [activeDeckRef, gameStateRef, rendererRef, onMatchReset]
  );

  const resetTrainingMatch = useCallback(() => {
    const nextState = createInitialGameState([activeDeckRef.current, undefined], {
      arenaMode: 'training',
      towerMaxHp: [undefined, TRAINING_TOWER_MAX_HP],
    });
    gameStateRef.current = nextState;
    rendererRef.current?.resetVisuals();
    onMatchReset(nextState);
  }, [activeDeckRef, gameStateRef, rendererRef, onMatchReset]);

  const stepLocalFrame = useCallback(
    (mode: 'solo' | 'training', dt: number): GameState => {
      const state = gameStateRef.current;
      if (mode === 'solo') {
        stepTrainingBot(state, botStateRef.current, dt, difficultyRef.current);
      }
      stepSimulation(state, dt);
      return state;
    },
    [gameStateRef]
  );

  const playLocalCard = useCallback(
    (cardId: string, x: number, y: number): boolean => {
      return playCard(gameStateRef.current, 0, cardId, x, y);
    },
    [gameStateRef]
  );

  const activateLocalUltimate = useCallback(
    (defId: string): GameState | null => {
      if (activateUltimate(gameStateRef.current, 0, defId)) {
        return gameStateRef.current;
      }
      return null;
    },
    [gameStateRef]
  );

  return {
    difficulty,
    setDifficulty,
    resetSoloMatch,
    resetTrainingMatch,
    stepLocalFrame,
    playLocalCard,
    activateLocalUltimate,
  };
}
