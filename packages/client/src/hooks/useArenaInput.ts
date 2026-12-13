import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import { clampToDeployZone } from '@slop-royale/shared';
import { audioEngine } from '../audio/AudioEngine';
import type { ArenaRenderer } from '../game/ArenaRenderer';

interface UseArenaInputOptions {
  screen: 'lobby' | 'arena';
  hand: string[];
  equippedSkinsRef: MutableRefObject<Record<string, string>>;
  rendererRef: MutableRefObject<ArenaRenderer | null>;
  onAttemptPlaceCard: (cardId: string, arenaX: number, arenaY: number) => boolean;
}

export function useArenaInput({
  screen,
  hand,
  equippedSkinsRef,
  rendererRef,
  onAttemptPlaceCard,
}: UseArenaInputOptions) {
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [invalidPulseCardId, setInvalidPulseCardId] = useState<string | null>(null);

  const selectedCardRef = useRef<string | null>(null);
  const draggingCardRef = useRef<string | null>(null);
  const wasSelectedBeforeDragRef = useRef<boolean>(false);
  const pointerPosRef = useRef<{ x: number; y: number } | null>(null);
  const invalidPulseTimerRef = useRef<number | null>(null);

  useEffect(() => {
    selectedCardRef.current = selectedCardId;
  }, [selectedCardId]);

  useEffect(() => {
    if (selectedCardId && !hand.includes(selectedCardId)) {
      setSelectedCardId(null);
    }
  }, [hand, selectedCardId]);

  const clearTransientFeedback = useCallback(() => {
    if (invalidPulseTimerRef.current !== null) {
      window.clearTimeout(invalidPulseTimerRef.current);
      invalidPulseTimerRef.current = null;
    }
    setInvalidPulseCardId(null);
  }, []);

  const clearInputState = useCallback(() => {
    clearTransientFeedback();
    selectedCardRef.current = null;
    draggingCardRef.current = null;
    wasSelectedBeforeDragRef.current = false;
    pointerPosRef.current = null;
    setSelectedCardId(null);
  }, [clearTransientFeedback]);

  const clearSelectionOnFinish = useCallback(() => {
    selectedCardRef.current = null;
    draggingCardRef.current = null;
    setSelectedCardId(null);
  }, []);

  const triggerInvalidCardFeedback = useCallback(
    (cardId: string, arenaX: number, arenaY: number) => {
      audioEngine.playInvalidDrop();
      rendererRef.current?.triggerInvalidPlacementFeedback(arenaX, arenaY);
      if (invalidPulseTimerRef.current !== null) {
        window.clearTimeout(invalidPulseTimerRef.current);
      }
      setInvalidPulseCardId(cardId);
      invalidPulseTimerRef.current = window.setTimeout(() => {
        invalidPulseTimerRef.current = null;
        setInvalidPulseCardId(null);
      }, 280);
    },
    [rendererRef]
  );

  const tryPlaceCardAtClientPoint = useCallback(
    (cardId: string, clientX: number, clientY: number, isDrag = false) => {
      const renderer = rendererRef.current;
      if (!renderer) return false;
      const arenaPos = renderer.screenToArena(clientX, clientY, { clampEdges: isDrag });
      if (!arenaPos) return false;
      const pos = clampToDeployZone(0, arenaPos.x, arenaPos.y, renderer.getArenaId());

      const placed = onAttemptPlaceCard(cardId, pos.x, pos.y);
      if (placed) {
        setSelectedCardId(null);
      } else {
        triggerInvalidCardFeedback(cardId, pos.x, pos.y);
      }
      return placed;
    },
    [rendererRef, onAttemptPlaceCard, triggerInvalidCardFeedback]
  );

  useEffect(() => {
    if (screen !== 'arena') return;

    const handlePointerMove = (e: PointerEvent) => {
      const renderer = rendererRef.current;
      if (!renderer) return;
      const isDragging = draggingCardRef.current !== null;
      const dragClientY = isDragging && e.pointerType === 'touch' ? e.clientY - 34 : e.clientY;
      pointerPosRef.current = renderer.screenToArena(e.clientX, dragClientY, {
        clampEdges: isDragging,
      });
    };

    const handlePointerUp = (e: PointerEvent) => {
      const dragCard = draggingCardRef.current;
      if (!dragCard) return;
      draggingCardRef.current = null;
      const dragClientY = e.pointerType === 'touch' ? e.clientY - 34 : e.clientY;
      const placed = tryPlaceCardAtClientPoint(dragCard, e.clientX, dragClientY, true);
      if (!placed && wasSelectedBeforeDragRef.current) {
        const renderer = rendererRef.current;
        const onArena =
          renderer?.screenToArena(e.clientX, dragClientY, { clampEdges: true }) !== null;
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
  }, [screen, rendererRef, tryPlaceCardAtClientPoint]);

  const handleArenaPointerDown = useCallback(
    (clientX: number, clientY: number) => {
      const cardId = selectedCardRef.current;
      if (!cardId) return;
      tryPlaceCardAtClientPoint(cardId, clientX, clientY);
    },
    [tryPlaceCardAtClientPoint]
  );

  const handleStartDrag = useCallback(
    (cardId: string, clientX: number, clientY: number, pointerType?: string) => {
      wasSelectedBeforeDragRef.current = selectedCardRef.current === cardId;
      draggingCardRef.current = cardId;
      setSelectedCardId(cardId);
      const renderer = rendererRef.current;
      if (renderer) {
        const dragY = pointerType === 'touch' ? clientY - 34 : clientY;
        pointerPosRef.current = renderer.screenToArena(clientX, dragY, { clampEdges: true });
      }
    },
    [rendererRef]
  );

  const syncPreview = useCallback(
    (renderer: ArenaRenderer, isPlaying: boolean) => {
      const activeCard = draggingCardRef.current ?? selectedCardRef.current;
      const skinId = activeCard ? equippedSkinsRef.current[activeCard] ?? null : null;
      renderer.setPlacementPreview(
        isPlaying && activeCard !== null,
        activeCard,
        pointerPosRef.current,
        skinId
      );
    },
    [equippedSkinsRef]
  );

  return {
    selectedCardId,
    setSelectedCardId,
    invalidPulseCardId,
    clearTransientFeedback,
    clearInputState,
    clearSelectionOnFinish,
    handleArenaPointerDown,
    handleStartDrag,
    syncPreview,
  };
}
