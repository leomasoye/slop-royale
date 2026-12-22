import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import {
  BOT_TOWER_MAX_HP,
  TRAINING_TOWER_MAX_HP,
  activateUltimate,
  createBotState,
  createInitialGameState,
  generateBotDeck,
  getPveStageDef,
  playCard,
  stepSimulation,
  stepTrainingBot,
  type ArenaId,
  type BotDifficulty,
  type BotState,
  type GameState,
} from '@slop-royale/shared';
import type { ArenaRenderer } from '../game/ArenaRenderer';

interface UseLocalMatchOptions {
  activeDeckRef: MutableRefObject<string[]>;
  equippedSkinsRef: MutableRefObject<Record<string, string>>;
  gameStateRef: MutableRefObject<GameState>;
  rendererRef: MutableRefObject<ArenaRenderer | null>;
  onMatchReset: (nextState: GameState) => void;
}

export function useLocalMatch({
  activeDeckRef,
  equippedSkinsRef,
  gameStateRef,
  rendererRef,
  onMatchReset,
}: UseLocalMatchOptions) {
  const [difficulty, setDifficulty] = useState<BotDifficulty>('normal');
  const [selectedArenaId, setSelectedArenaId] = useState<ArenaId>('royal_courtyard');
  const difficultyRef = useRef<BotDifficulty>(difficulty);
  const selectedArenaIdRef = useRef<ArenaId>(selectedArenaId);
  const botStateRef = useRef<BotState>(createBotState());

  useEffect(() => {
    difficultyRef.current = difficulty;
  }, [difficulty]);

  useEffect(() => {
    selectedArenaIdRef.current = selectedArenaId;
  }, [selectedArenaId]);

  const resetSoloMatch = useCallback(
    (targetDifficulty?: BotDifficulty, targetArenaId?: ArenaId) => {
      const diff = targetDifficulty ?? difficultyRef.current;
      const arenaId = targetArenaId ?? selectedArenaIdRef.current;
      const nextState = createInitialGameState(
        [activeDeckRef.current, generateBotDeck(diff, activeDeckRef.current)],
        {
          arenaId,
          arenaSeed: (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0,
          towerMaxHp: [undefined, BOT_TOWER_MAX_HP[diff]],
          equippedSkins: [equippedSkinsRef.current, undefined],
        }
      );
      gameStateRef.current = nextState;
      botStateRef.current = createBotState();
      rendererRef.current?.resetVisuals();
      onMatchReset(nextState);
    },
    [activeDeckRef, equippedSkinsRef, gameStateRef, rendererRef, onMatchReset]
  );

  const resetTrainingMatch = useCallback(
    (cardLevels?: Record<string, number>, playerLevel?: number) => {
      const nextState = createInitialGameState([activeDeckRef.current, undefined], {
        arenaId: 'training_camp',
        arenaMode: 'training',
        towerMaxHp: [undefined, TRAINING_TOWER_MAX_HP],
        cardLevels: [cardLevels ?? {}, undefined],
        playerLevels: [playerLevel ?? 1, 1],
        equippedSkins: [equippedSkinsRef.current, undefined],
        normalizeLevels: false,
      });
      gameStateRef.current = nextState;
      rendererRef.current?.resetVisuals();
      onMatchReset(nextState);
    },
    [activeDeckRef, equippedSkinsRef, gameStateRef, rendererRef, onMatchReset]
  );

  const resetLocalPveMatch = useCallback(
    (
      stageId: string,
      cardLevels?: Record<string, number>,
      playerLevel?: number
    ): boolean => {
      const stage = getPveStageDef(stageId);
      if (!stage) return false;
      const nextState = createInitialGameState([activeDeckRef.current, undefined], {
        arenaId: stage.arenaId,
        arenaSeed: (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0,
        cardLevels: [cardLevels ?? {}, {}],
        playerLevels: [playerLevel ?? 1, 1],
        equippedSkins: [equippedSkinsRef.current, undefined],
        normalizeLevels: false,
        pveStageId: stage.id,
      });
      gameStateRef.current = nextState;
      rendererRef.current?.resetVisuals();
      onMatchReset(nextState);
      return true;
    },
    [activeDeckRef, equippedSkinsRef, gameStateRef, rendererRef, onMatchReset]
  );

  const stepLocalFrame = useCallback(
    (mode: 'solo' | 'training' | 'pve_offline', dt: number): GameState => {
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
    selectedArenaId,
    setSelectedArenaId,
    resetSoloMatch,
    resetTrainingMatch,
    resetLocalPveMatch,
    stepLocalFrame,
    playLocalCard,
    activateLocalUltimate,
  };
}
