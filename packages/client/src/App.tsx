import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createBotState,
  createInitialGameState,
  playCard,
  stepSimulation,
  stepTrainingBot,
  type BotDifficulty,
  type BotState,
  type GameState,
  type MatchStatus,
  type TeamId,
} from '@slop-royale/shared';
import { ArenaRenderer } from './game/ArenaRenderer';
import { CashBar } from './ui/CashBar';
import { DeckBar } from './ui/DeckBar';
import { LobbyOverlay } from './ui/LobbyOverlay';
import { MatchEndModal } from './ui/MatchEndModal';

function formatClock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, '0')}`;
}

interface HudSnapshot {
  cash: number;
  deck: string[];
  timeRemaining: number;
  isOvertime: boolean;
  overtimeRemaining: number;
  isDoubleCash: boolean;
  status: MatchStatus;
  winner: TeamId | 'draw' | null;
  myHp: number;
  myMaxHp: number;
  enemyHp: number;
  enemyMaxHp: number;
}

function extractHud(state: GameState): HudSnapshot {
  return {
    cash: state.players[0].cash,
    deck: state.players[0].deck,
    timeRemaining: state.timeRemaining,
    isOvertime: state.isOvertime,
    overtimeRemaining: state.overtimeRemaining,
    isDoubleCash: state.isDoubleCash,
    status: state.status,
    winner: state.winner,
    myHp: state.towers[0].hp,
    myMaxHp: state.towers[0].maxHp,
    enemyHp: state.towers[1].hp,
    enemyMaxHp: state.towers[1].maxHp,
  };
}

export default function App() {
  const [screen, setScreen] = useState<'lobby' | 'arena'>('lobby');
  const [difficulty, setDifficulty] = useState<BotDifficulty>('normal');
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);

  const arenaContainerRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<ArenaRenderer | null>(null);
  const gameStateRef = useRef<GameState>(createInitialGameState());
  const botStateRef = useRef<BotState>(createBotState());
  const difficultyRef = useRef<BotDifficulty>(difficulty);
  const selectedCardRef = useRef<string | null>(null);
  const draggingCardRef = useRef<string | null>(null);
  const wasSelectedBeforeDragRef = useRef<boolean>(false);
  const pointerPosRef = useRef<{ x: number; y: number } | null>(null);

  const [hudState, setHudState] = useState<HudSnapshot>(() =>
    extractHud(gameStateRef.current)
  );

  useEffect(() => {
    selectedCardRef.current = selectedCardId;
  }, [selectedCardId]);

  useEffect(() => {
    difficultyRef.current = difficulty;
  }, [difficulty]);

  const resetMatch = useCallback(() => {
    gameStateRef.current = createInitialGameState();
    botStateRef.current = createBotState();
    rendererRef.current?.resetVisuals();
    setSelectedCardId(null);
    draggingCardRef.current = null;
    pointerPosRef.current = null;
    setHudState(extractHud(gameStateRef.current));
  }, []);

  const tryPlaceCardAtClientPoint = useCallback((cardId: string, clientX: number, clientY: number) => {
    const renderer = rendererRef.current;
    if (!renderer) return false;
    const arenaPos = renderer.screenToArena(clientX, clientY);
    if (!arenaPos) return false;

    const placed = playCard(gameStateRef.current, 0, cardId, arenaPos.x, arenaPos.y);
    if (placed) {
      setSelectedCardId(null);
    }
    return placed;
  }, []);

  useEffect(() => {
    if (screen !== 'arena' || !arenaContainerRef.current) return;

    const renderer = new ArenaRenderer();
    rendererRef.current = renderer;
    let mounted = true;

    void renderer.mount(arenaContainerRef.current);

    let rafId = 0;
    let lastTime = performance.now();
    let lastHudSync = 0;

    const loop = (now: number) => {
      if (!mounted) return;
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const state = gameStateRef.current;
      stepTrainingBot(state, botStateRef.current, dt, difficultyRef.current);
      stepSimulation(state, dt);

      const activeCard = draggingCardRef.current ?? selectedCardRef.current;
      renderer.setPlacementPreview(
        state.status === 'playing' && activeCard !== null,
        activeCard,
        pointerPosRef.current
      );
      renderer.sync(state, dt);

      if (now - lastHudSync > 70 || state.status === 'finished') {
        lastHudSync = now;
        setHudState(extractHud(state));
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);

    return () => {
      mounted = false;
      cancelAnimationFrame(rafId);
      renderer.destroy();
      rendererRef.current = null;
    };
  }, [screen]);

  useEffect(() => {
    if (screen !== 'arena') return;

    const handlePointerMove = (e: PointerEvent) => {
      const renderer = rendererRef.current;
      if (!renderer) return;
      pointerPosRef.current = renderer.screenToArena(e.clientX, e.clientY);
    };

    const handlePointerUp = (e: PointerEvent) => {
      const dragCard = draggingCardRef.current;
      if (!dragCard) return;
      draggingCardRef.current = null;
      const placed = tryPlaceCardAtClientPoint(dragCard, e.clientX, e.clientY);
      if (!placed && wasSelectedBeforeDragRef.current) {
        const renderer = rendererRef.current;
        const onArena = renderer?.screenToArena(e.clientX, e.clientY) !== null;
        if (!onArena) {
          setSelectedCardId(null);
        }
      }
      wasSelectedBeforeDragRef.current = false;
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [screen, tryPlaceCardAtClientPoint]);

  if (screen === 'lobby') {
    return (
      <LobbyOverlay
        difficulty={difficulty}
        onChangeDifficulty={setDifficulty}
        onStartSolo={() => {
          resetMatch();
          setScreen('arena');
        }}
      />
    );
  }

  const displayedClock = hudState.isOvertime
    ? formatClock(hudState.overtimeRemaining)
    : formatClock(hudState.timeRemaining);

  return (
    <div className="relative h-full w-full flex flex-col bg-[#1A120B] royal-grain overflow-hidden">
      {/* HUD Supérieur Pierre & Or */}
      <header className="w-full max-w-[440px] mx-auto px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-1 flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={() => setScreen('lobby')}
          className="px-2.5 py-1 rounded-lg royal-stone-bar font-royal font-bold text-[11px] uppercase text-[#FEF3C7] cursor-pointer"
        >
          ← Menu
        </button>

        <div className="flex items-center gap-2 royal-wood-panel rounded-xl px-3 py-1">
          {hudState.isOvertime ? (
            <span className="px-1.5 py-0.5 rounded royal-crimson-banner font-royal font-black text-[10px] text-[#FEF08A] uppercase animate-pulse">
              Mort Subite
            </span>
          ) : (
            <span className="font-royal font-bold text-[10px] text-[#E3CFA6] uppercase">
              Temps
            </span>
          )}
          <span
            className={[
              'font-royal font-black text-sm tabular-nums',
              hudState.isOvertime
                ? 'text-[#FCA5A5]'
                : hudState.isDoubleCash
                  ? 'text-[#FEF08A]'
                  : 'text-[#F5ECD4]',
            ].join(' ')}
          >
            {displayedClock}
          </span>
        </div>

        <button
          type="button"
          onClick={resetMatch}
          className="px-2.5 py-1 rounded-lg royal-gold-btn font-royal font-black text-[11px] uppercase cursor-pointer"
        >
          Reset
        </button>
      </header>

      {/* Canvas PixiJS de l'arène */}
      <main
        ref={arenaContainerRef}
        onPointerDown={(e) => {
          const cardId = selectedCardRef.current;
          if (!cardId) return;
          tryPlaceCardAtClientPoint(cardId, e.clientX, e.clientY);
        }}
        className="flex-1 min-h-0 w-full relative cursor-crosshair"
      />

      {/* HUD Inférieur : Trésor (€) + Deck 4 cartes */}
      <footer className="shrink-0 pt-1">
        <CashBar cash={hudState.cash} isDoubleCash={hudState.isDoubleCash} />
        <DeckBar
          deck={hudState.deck}
          cash={hudState.cash}
          selectedCardId={selectedCardId}
          onSelectCard={setSelectedCardId}
          onStartDrag={(cardId, clientX, clientY) => {
            wasSelectedBeforeDragRef.current = selectedCardRef.current === cardId;
            draggingCardRef.current = cardId;
            setSelectedCardId(cardId);
            const renderer = rendererRef.current;
            if (renderer) {
              pointerPosRef.current = renderer.screenToArena(clientX, clientY);
            }
          }}
        />
      </footer>

      {hudState.status === 'finished' && hudState.winner !== null && (
        <MatchEndModal
          winner={hudState.winner}
          myHp={hudState.myHp}
          myMaxHp={hudState.myMaxHp}
          enemyHp={hudState.enemyHp}
          enemyMaxHp={hudState.enemyMaxHp}
          onRematch={resetMatch}
          onMenu={() => setScreen('lobby')}
        />
      )}
    </div>
  );
}
