import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  DECK_SIZE,
  canUpgradeCard,
  getAllCharacters,
  getAverageDeckCost,
  getCardUpgradeCost,
  getCharacterDef,
  isValidDeck,
  resolveCardPortraitArt,
  sanitizeDeck,
  type CharacterDef,
} from '@slop-royale/shared';
import { audioEngine } from '../audio/AudioEngine';
import { useProfile } from '../context/ProfileContext';
import { BronzeCoinIcon } from './BronzeCoinIcon';
import { CardPortrait } from './CardPortrait';
import { ChampionSheetModal } from './ChampionSheetModal';
import {
  ArchChampCard,
  Flourish,
  MenuIcon,
  ScreenHeading,
} from './MobileMenuPrimitives';

interface ActiveDragState {
  cardId: string;
  source: 'deck' | 'collection';
  deckSlotIdx?: number;
  x: number;
  y: number;
  hoverDeckSlot: number | null;
  hoverCollectionCardId: string | null;
}

interface PendingPointerState {
  cardId: string;
  source: 'deck' | 'collection';
  deckSlotIdx?: number;
  pointerId: number;
  pointerType: string;
  startX: number;
  startY: number;
  holdTimer: number | null;
}

type CardSortKey = 'cost' | 'level' | 'role' | 'name' | 'upgradable';
type SortDirection = 'asc' | 'desc';

const CARD_SORT_STORAGE_KEY = 'slop_royale_card_sort_v1';

const CARD_SORT_OPTIONS: readonly {
  key: CardSortKey;
  label: string;
  defaultDir: SortDirection;
}[] = [
  { key: 'cost', label: 'Coût', defaultDir: 'asc' },
  { key: 'level', label: 'Niv.', defaultDir: 'desc' },
  { key: 'role', label: 'Rôle', defaultDir: 'asc' },
  { key: 'name', label: 'Nom', defaultDir: 'asc' },
  { key: 'upgradable', label: 'Amél.', defaultDir: 'desc' },
];

function loadCardSortPref(): { key: CardSortKey; dir: SortDirection } {
  const fallback = { key: 'cost' as CardSortKey, dir: 'asc' as SortDirection };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(CARD_SORT_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as { key?: unknown; dir?: unknown };
    const validKey = CARD_SORT_OPTIONS.some((o) => o.key === parsed.key)
      ? (parsed.key as CardSortKey)
      : fallback.key;
    const validDir: SortDirection =
      parsed.dir === 'asc' || parsed.dir === 'desc' ? parsed.dir : fallback.dir;
    return { key: validKey, dir: validDir };
  } catch {
    return fallback;
  }
}

function saveCardSortPref(pref: { key: CardSortKey; dir: SortDirection }): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CARD_SORT_STORAGE_KEY, JSON.stringify(pref));
  } catch {
    // ignore storage errors
  }
}

function getRoleSortOrder(def: CharacterDef): number {
  if (def.targeting.layer === 'air') return 5;
  const tag = def.roleTag.toLowerCase();
  if (tag.includes('tank') || tag.includes('colosse')) return 0;
  if (tag.includes('combattant') || tag.includes('bondisseur')) return 1;
  if (tag.includes('assassin') || tag.includes('dueliste')) return 2;
  if (tag.includes('soigneur') || tag.includes('contrôle') || tag.includes('givre')) return 4;
  return 3;
}

function decksEqual(a: string[][], b: string[][]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const rowA = a[i] ?? [];
    const rowB = b[i] ?? [];
    if (rowA.length !== rowB.length) return false;
    for (let j = 0; j < rowA.length; j++) {
      if (rowA[j] !== rowB[j]) return false;
    }
  }
  return true;
}

interface CardsTabViewProps {
  isActive?: boolean;
  onDeckUpdated?: (nextActiveDeck: string[]) => void;
  onOpenShop?: () => void;
  onNotify?: (message: string) => void;
  initialReplacementSlot?: number | null;
}

export function CardsTabView({
  isActive = true,
  onDeckUpdated,
  onOpenShop,
  onNotify,
  initialReplacementSlot = null,
}: CardsTabViewProps) {
  const {
    profile,
    deckStore,
    ownedSkinIds,
    equippedSkins,
    saveDecks,
    upgradeCard,
    equipSkin,
  } = useProfile();

  const allChars = getAllCharacters();
  const playerCards = profile?.cards;
  const royalGold = profile?.royalGold ?? 0;
  const hasProgression = Array.isArray(playerCards) && playerCards.length > 0;

  const cardStateMap = useMemo(
    () => new Map((playerCards ?? []).map((c) => [c.cardId, c] as const)),
    [playerCards]
  );
  const ownedSet = useMemo(
    () => (hasProgression ? new Set(cardStateMap.keys()) : undefined),
    [hasProgression, cardStateMap]
  );

  const [draftDecks, setDraftDecks] = useState<string[][]>(() =>
    deckStore.decks.map((d) => [...d])
  );
  const [slotIndex, setSlotIndex] = useState<number>(deckStore.activeIndex);
  const [replacingSlotIdx, setReplacingSlotIdx] = useState<number | null>(
    initialReplacementSlot
  );
  const [pendingCardToPlace, setPendingCardToPlace] = useState<string | null>(null);
  const [inspectedCardId, setInspectedCardId] = useState<string | null>(null);
  const [sortPref, setSortPref] = useState<{ key: CardSortKey; dir: SortDirection }>(() =>
    loadCardSortPref()
  );
  const [activeDrag, setActiveDrag] = useState<ActiveDragState | null>(null);
  const activeDragRef = useRef<ActiveDragState | null>(null);
  const pendingPointerRef = useRef<PendingPointerState | null>(null);
  const didDragRef = useRef(false);
  const deckSlotRefs = useRef<(HTMLDivElement | null)[]>([]);
  const collectionCardRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const lastSavedKeyRef = useRef<string>(
    JSON.stringify({ decks: deckStore.decks, activeIndex: deckStore.activeIndex })
  );

  useEffect(() => {
    setReplacingSlotIdx(initialReplacementSlot);
    if (initialReplacementSlot !== null) {
      setPendingCardToPlace(null);
    }
  }, [initialReplacementSlot]);

  useEffect(() => {
    const incomingKey = JSON.stringify({
      decks: deckStore.decks,
      activeIndex: deckStore.activeIndex,
    });
    if (incomingKey === lastSavedKeyRef.current) return;
    lastSavedKeyRef.current = incomingKey;
    setDraftDecks((prev) =>
      decksEqual(prev, deckStore.decks) ? prev : deckStore.decks.map((d) => [...d])
    );
    setSlotIndex(deckStore.activeIndex);
  }, [deckStore.decks, deckStore.activeIndex]);

  const currentDeck = draftDecks[slotIndex] ?? [];
  const currentValid = isValidDeck(currentDeck, ownedSet);
  const avgCost = getAverageDeckCost(currentDeck);
  const missingCount = Math.max(0, DECK_SIZE - currentDeck.length);

  const commitIfValid = (nextDecks: string[][], nextSlot: number) => {
    if (!nextDecks.every((d) => isValidDeck(d, ownedSet))) return;
    const nextKey = JSON.stringify({ decks: nextDecks, activeIndex: nextSlot });
    if (nextKey === lastSavedKeyRef.current) return;
    lastSavedKeyRef.current = nextKey;
    void saveDecks(
      nextDecks.map((d) => [...d]),
      nextSlot
    );
    const nextActive = nextDecks[nextSlot];
    if (nextActive && onDeckUpdated) {
      onDeckUpdated(nextActive);
    }
  };

  const updateCurrentDeck = (updater: (prev: string[]) => string[]) => {
    const nextDecks = draftDecks.map((d, idx) =>
      idx === slotIndex ? updater(d) : d
    );
    setDraftDecks(nextDecks);
    commitIfValid(nextDecks, slotIndex);
  };

  const handleSelectSlot = (nextIdx: number) => {
    if (!currentValid || nextIdx === slotIndex) return;
    audioEngine.playUiClick();
    setSlotIndex(nextIdx);
    setReplacingSlotIdx(null);
    setPendingCardToPlace(null);
    commitIfValid(draftDecks, nextIdx);
  };

  const handleRandomDeck = () => {
    audioEngine.playUiClick();
    setReplacingSlotIdx(null);
    setPendingCardToPlace(null);
    const pool = allChars
      .filter((c) => !ownedSet || ownedSet.has(c.id))
      .map((c) => c.id);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = pool[i]!;
      pool[i] = pool[j]!;
      pool[j] = tmp;
    }
    const next = sanitizeDeck(pool.slice(0, DECK_SIZE), ownedSet);
    updateCurrentDeck(() => next);
    onNotify?.(`Deck ${slotIndex + 1} mélangé.`);
  };

  const handleReplaceSlotWithCard = (targetSlotIdx: number, newCardId: string) => {
    if (ownedSet && !ownedSet.has(newCardId)) return;
    if (currentDeck.includes(newCardId)) return;
    updateCurrentDeck((prev) => {
      if (prev.includes(newCardId)) return prev;
      const next = [...prev];
      next[targetSlotIdx] = newCardId;
      return next;
    });
    setReplacingSlotIdx(null);
    setPendingCardToPlace(null);
    onNotify?.(`${getCharacterDef(newCardId).name} ajouté au Deck ${slotIndex + 1}.`);
  };

  const handleAddToDeck = (newCardId: string) => {
    if (ownedSet && !ownedSet.has(newCardId)) return;
    if (currentDeck.includes(newCardId) || currentDeck.length >= DECK_SIZE) return;
    updateCurrentDeck((prev) => [...prev, newCardId]);
    setReplacingSlotIdx(null);
    setPendingCardToPlace(null);
    onNotify?.(`${getCharacterDef(newCardId).name} ajouté au Deck ${slotIndex + 1}.`);
  };

  const handleSwapDeckSlots = (slotA: number, slotB: number) => {
    if (slotA === slotB) return;
    updateCurrentDeck((prev) => {
      if (slotA >= prev.length || slotB >= prev.length) return prev;
      const next = [...prev];
      const tmp = next[slotA]!;
      next[slotA] = next[slotB]!;
      next[slotB] = tmp;
      return next;
    });
  };

  const handleRemoveFromDeck = (cardId: string) => {
    setReplacingSlotIdx(null);
    setPendingCardToPlace(null);
    updateCurrentDeck((prev) => prev.filter((id) => id !== cardId));
  };

  const findDropTargets = (clientX: number, clientY: number) => {
    let hoverDeckSlot: number | null = null;
    for (let i = 0; i < DECK_SIZE; i++) {
      const el = deckSlotRefs.current[i];
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      if (
        clientX >= rect.left - 6 &&
        clientX <= rect.right + 6 &&
        clientY >= rect.top - 6 &&
        clientY <= rect.bottom + 6
      ) {
        hoverDeckSlot = i;
        break;
      }
    }

    let hoverCollectionCardId: string | null = null;
    if (hoverDeckSlot === null) {
      for (const [cId, el] of collectionCardRefs.current.entries()) {
        const rect = el.getBoundingClientRect();
        if (
          clientX >= rect.left - 4 &&
          clientX <= rect.right + 4 &&
          clientY >= rect.top - 4 &&
          clientY <= rect.bottom + 4
        ) {
          hoverCollectionCardId = cId;
          break;
        }
      }
    }

    return { hoverDeckSlot, hoverCollectionCardId };
  };

  const startDrag = (pending: PendingPointerState, x: number, y: number) => {
    if (pending.holdTimer !== null) {
      window.clearTimeout(pending.holdTimer);
      pending.holdTimer = null;
    }
    didDragRef.current = true;
    setPendingCardToPlace(null);
    setReplacingSlotIdx(null);
    audioEngine.playCardPick();
    const targets = findDropTargets(x, y);
    const drag: ActiveDragState = {
      cardId: pending.cardId,
      source: pending.source,
      deckSlotIdx: pending.deckSlotIdx,
      x,
      y,
      hoverDeckSlot: targets.hoverDeckSlot,
      hoverCollectionCardId: targets.hoverCollectionCardId,
    };
    activeDragRef.current = drag;
    setActiveDrag(drag);
  };

  const beginCardPointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    cardId: string,
    source: 'deck' | 'collection',
    deckSlotIdx?: number
  ) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (ownedSet && !ownedSet.has(cardId)) return;
    didDragRef.current = false;

    const pending: PendingPointerState = {
      cardId,
      source,
      deckSlotIdx,
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      startX: e.clientX,
      startY: e.clientY,
      holdTimer: null,
    };

    // On touch inside the scrollable collection, use a short hold to avoid hijacking scroll
    if (source === 'collection' && e.pointerType === 'touch') {
      pending.holdTimer = window.setTimeout(() => {
        if (pendingPointerRef.current === pending && !activeDragRef.current) {
          startDrag(pending, pending.startX, pending.startY);
        }
      }, 140);
    }

    pendingPointerRef.current = pending;
  };

  useEffect(() => {
    if (!isActive) {
      if (pendingPointerRef.current?.holdTimer != null) {
        window.clearTimeout(pendingPointerRef.current.holdTimer);
      }
      pendingPointerRef.current = null;
      if (activeDragRef.current) {
        activeDragRef.current = null;
        setActiveDrag(null);
      }
      return;
    }

    const onPointerMove = (e: PointerEvent) => {
      const pending = pendingPointerRef.current;
      const current = activeDragRef.current;

      if (current) {
        if (pending && e.pointerId !== pending.pointerId) return;
        e.preventDefault();
        const targets = findDropTargets(e.clientX, e.clientY);
        const next: ActiveDragState = {
          ...current,
          x: e.clientX,
          y: e.clientY,
          hoverDeckSlot: targets.hoverDeckSlot,
          hoverCollectionCardId: targets.hoverCollectionCardId,
        };
        activeDragRef.current = next;
        setActiveDrag(next);
        return;
      }

      if (!pending || e.pointerId !== pending.pointerId) return;
      const dx = e.clientX - pending.startX;
      const dy = e.clientY - pending.startY;
      const dist = Math.hypot(dx, dy);

      if (dist > 9) {
        // On touch in collection, moving before holdTimer fires means the user wants to scroll
        if (pending.source === 'collection' && pending.pointerType === 'touch') {
          if (pending.holdTimer !== null) {
            window.clearTimeout(pending.holdTimer);
            pending.holdTimer = null;
          }
          pendingPointerRef.current = null;
          return;
        }
        startDrag(pending, e.clientX, e.clientY);
      }
    };

    const finishPointer = (e: PointerEvent) => {
      const pending = pendingPointerRef.current;
      if (pending && e.pointerId !== pending.pointerId) return;
      if (pending && pending.holdTimer !== null) {
        window.clearTimeout(pending.holdTimer);
        pending.holdTimer = null;
      }
      pendingPointerRef.current = null;

      const current = activeDragRef.current;
      if (!current) return;
      activeDragRef.current = null;
      setActiveDrag(null);

      const { hoverDeckSlot, hoverCollectionCardId } = findDropTargets(
        e.clientX,
        e.clientY
      );

      if (current.source === 'collection') {
        if (hoverDeckSlot !== null) {
          audioEngine.playUiConfirm();
          if (hoverDeckSlot < currentDeck.length) {
            handleReplaceSlotWithCard(hoverDeckSlot, current.cardId);
          } else {
            handleAddToDeck(current.cardId);
          }
        }
      } else if (current.source === 'deck' && current.deckSlotIdx !== undefined) {
        if (hoverDeckSlot !== null && hoverDeckSlot !== current.deckSlotIdx) {
          audioEngine.playUiConfirm();
          handleSwapDeckSlots(current.deckSlotIdx, hoverDeckSlot);
        } else if (hoverCollectionCardId !== null) {
          audioEngine.playUiConfirm();
          handleReplaceSlotWithCard(current.deckSlotIdx, hoverCollectionCardId);
        }
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (activeDragRef.current) {
        e.preventDefault();
      }
    };

    const onContextMenu = (e: MouseEvent) => {
      if (activeDragRef.current || pendingPointerRef.current) {
        e.preventDefault();
      }
    };

    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('pointerup', finishPointer);
    window.addEventListener('pointercancel', finishPointer);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('pointerup', finishPointer);
      window.removeEventListener('pointercancel', finishPointer);
    };
  });

  useEffect(() => {
    return () => {
      if (pendingPointerRef.current?.holdTimer != null) {
        window.clearTimeout(pendingPointerRef.current.holdTimer);
      }
    };
  }, []);

  const sortCharacters = useMemo(() => {
    return (list: CharacterDef[]) => {
      const mul = sortPref.dir === 'asc' ? 1 : -1;
      return [...list].sort((a, b) => {
        const stateA = cardStateMap.get(a.id);
        const stateB = cardStateMap.get(b.id);
        const lvA = stateA?.level ?? 1;
        const lvB = stateB?.level ?? 1;

        let cmp = 0;
        switch (sortPref.key) {
          case 'cost':
            cmp = a.cost - b.cost;
            break;
          case 'level':
            cmp = lvA - lvB;
            break;
          case 'role':
            cmp = getRoleSortOrder(a) - getRoleSortOrder(b);
            break;
          case 'name':
            cmp = a.name.localeCompare(b.name, 'fr');
            break;
          case 'upgradable': {
            const upA = canUpgradeCard(stateA, royalGold) ? 1 : 0;
            const upB = canUpgradeCard(stateB, royalGold) ? 1 : 0;
            if (upA !== upB) {
              cmp = upA - upB;
              break;
            }
            const costA = stateA ? getCardUpgradeCost(stateA.level)?.copies : undefined;
            const costB = stateB ? getCardUpgradeCost(stateB.level)?.copies : undefined;
            const ratioA = costA ? (stateA?.copies ?? 0) / Math.max(1, costA) : -1;
            const ratioB = costB ? (stateB?.copies ?? 0) / Math.max(1, costB) : -1;
            if (ratioA !== ratioB) {
              cmp = ratioA - ratioB;
              break;
            }
            cmp = lvA - lvB;
            break;
          }
        }
        if (cmp !== 0) return cmp * mul;
        if (a.cost !== b.cost) return a.cost - b.cost;
        return a.name.localeCompare(b.name, 'fr');
      });
    };
  }, [sortPref, cardStateMap, royalGold]);

  const benchOwnedChars = useMemo(
    () =>
      sortCharacters(
        allChars.filter(
          (c) => (!ownedSet || ownedSet.has(c.id)) && !currentDeck.includes(c.id)
        )
      ),
    [sortCharacters, allChars, ownedSet, currentDeck]
  );

  const lockedChars = useMemo(
    () =>
      sortCharacters(
        hasProgression ? allChars.filter((c) => !ownedSet?.has(c.id)) : []
      ),
    [sortCharacters, hasProgression, allChars, ownedSet]
  );

  const handleSelectSortKey = (key: CardSortKey) => {
    audioEngine.playUiClick();
    setSortPref((prev) => {
      const opt = CARD_SORT_OPTIONS.find((o) => o.key === key)!;
      const next: { key: CardSortKey; dir: SortDirection } =
        prev.key === key
          ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
          : { key, dir: opt.defaultDir };
      saveCardSortPref(next);
      return next;
    });
  };

  const handleToggleSortDir = () => {
    audioEngine.playUiClick();
    setSortPref((prev) => {
      const next: { key: CardSortKey; dir: SortDirection } = {
        key: prev.key,
        dir: prev.dir === 'asc' ? 'desc' : 'asc',
      };
      saveCardSortPref(next);
      return next;
    });
  };

  return (
    <>
      <ScreenHeading
        title="Collection"
        rightSlot={
          <div
            role="group"
            aria-label="Sélection du deck"
            className="flex items-center gap-1 rounded-[6px] border border-[#61543f] bg-[#07121e] p-0.5"
          >
            {draftDecks.map((_, idx) => {
              const active = idx === slotIndex;
              return (
                <button
                  key={idx}
                  type="button"
                  disabled={!currentValid && !active}
                  onClick={() => handleSelectSlot(idx)}
                  className={[
                    'min-w-[30px] h-7 px-2 rounded-[4px] font-royal text-xs font-black transition cursor-pointer disabled:opacity-45',
                    active
                      ? 'mobile-crown-btn'
                      : 'text-[#b8c6d0] hover:bg-[#102437] hover:text-[#fff5dd]',
                  ].join(' ')}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>
        }
      />

      {/* Plateau du Deck actif épinglé en haut */}
      <section className="relative shrink-0 mobile-deck-tray p-2.5 pt-3 space-y-2">
        <Flourish className="pointer-events-none absolute -top-2 left-1/2 h-4 w-24 -translate-x-1/2 text-[#c5a46a]" />

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[#f7d18a]">
              <MenuIcon name="cards" size={16} />
            </span>
            <h2 className="font-royal text-xs sm:text-sm font-black uppercase text-[#fff5dd]">
              Deck {slotIndex + 1}
            </h2>
            <span className="inline-flex items-center gap-1 font-royal text-[11px] font-black text-[#f7d18a] tabular-nums">
              <BronzeCoinIcon className="w-3 h-3" />
              {avgCost.toFixed(1)}
            </span>
            {(() => {
              const deckUpCount = profile
                ? currentDeck.filter((id) =>
                    canUpgradeCard(cardStateMap.get(id), royalGold)
                  ).length
                : 0;
              if (deckUpCount <= 0) return null;
              return (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-gradient-to-b from-[#4ADE80] to-[#15803D] border border-[#FEF08A] px-1.5 py-[1px] font-royal text-[9.5px] font-black text-[#052E16] leading-tight shrink-0 shadow">
                  ▲ {deckUpCount}
                </span>
              );
            })()}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleRandomDeck}
              className="px-2 py-1 rounded border border-[#61543f] bg-[#091522] hover:border-[#f7d18a] font-royal text-[10px] font-bold uppercase text-[#fff5dd] cursor-pointer"
            >
              Aléatoire
            </button>
          </div>
        </div>

        <p className="text-[10.5px] text-[#b8c6d0]/90 leading-none">
          Glisse une carte sur un emplacement pour échanger · Touche pour voir ou améliorer
        </p>

        {/* Bannière guidée d'échange (dans les 2 sens) */}
        {(pendingCardToPlace !== null || replacingSlotIdx !== null) && (() => {
          const replacingCardId =
            replacingSlotIdx !== null ? currentDeck[replacingSlotIdx] : undefined;
          const replacingLabel = replacingCardId
            ? getCharacterDef(replacingCardId).name
            : 'cette carte';
          return (
            <div className="rounded-lg border border-[#0AC8B9] bg-[#0A323C]/90 px-2.5 py-1.5 flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-[#CDFAFA] truncate">
                {pendingCardToPlace !== null
                  ? `Touche une carte du deck à remplacer par ${getCharacterDef(pendingCardToPlace).name}`
                  : `Touche un champion ci-dessous pour remplacer ${replacingLabel}`}
              </span>
              <button
                type="button"
                onClick={() => {
                  audioEngine.playUiClose();
                  setPendingCardToPlace(null);
                  setReplacingSlotIdx(null);
                }}
                className="px-2 py-0.5 rounded bg-[#091522] border border-[#61543f] font-royal text-[9.5px] font-bold uppercase text-[#fff5dd] shrink-0 cursor-pointer"
              >
                Annuler
              </button>
            </div>
          );
        })()}

        <div className="grid grid-cols-4 gap-2">
          {Array.from({ length: DECK_SIZE }).map((_, idx) => {
            const cardId = currentDeck[idx];
            const isDropHover = activeDrag?.hoverDeckSlot === idx;
            const isDraggingFromHere =
              activeDrag?.source === 'deck' && activeDrag.deckSlotIdx === idx;
            const isDragTargetHint =
              Boolean(activeDrag) &&
              !(activeDrag?.source === 'deck' && activeDrag.deckSlotIdx === idx);

            if (!cardId) {
              return (
                <div
                  key={`empty-${idx}`}
                  ref={(el) => {
                    deckSlotRefs.current[idx] = el;
                  }}
                  className={[
                    'min-h-[92px] rounded-t-[20%] rounded-b-md royal-slot-empty flex flex-col items-center justify-center text-center px-1 transition-all',
                    isDropHover ? 'deck-drop-active' : '',
                  ].join(' ')}
                >
                  <span className="font-royal font-black text-base text-[#0AC8B9] leading-none">
                    +
                  </span>
                  <span className="font-royal font-bold text-[8.5px] uppercase text-[#b8c6d0] mt-1">
                    Libre
                  </span>
                </div>
              );
            }

            const def = getCharacterDef(cardId);
            const cardState = cardStateMap.get(cardId);
            const lv = cardState?.level ?? 1;
            const upgradable =
              Boolean(profile) && canUpgradeCard(cardState, royalGold);
            const isSwapTarget = pendingCardToPlace !== null || isDragTargetHint;
            const isReplacingThis = replacingSlotIdx === idx;

            return (
              <div
                key={cardId}
                ref={(el) => {
                  deckSlotRefs.current[idx] = el;
                }}
              >
                <ArchChampCard
                  def={def}
                  portraitArt={resolveCardPortraitArt(def.id, equippedSkins)}
                  level={lv}
                  upgradable={upgradable}
                  swapTarget={isSwapTarget}
                  dropActive={isDropHover}
                  isDragging={isDraggingFromHere}
                  dragTouchNone
                  selected={isReplacingThis}
                  compact
                  onPointerDown={(e) => beginCardPointerDown(e, cardId, 'deck', idx)}
                  onClick={() => {
                    if (didDragRef.current) {
                      didDragRef.current = false;
                      return;
                    }
                    if (pendingCardToPlace !== null) {
                      audioEngine.playUiConfirm();
                      handleReplaceSlotWithCard(idx, pendingCardToPlace);
                      return;
                    }
                    setInspectedCardId(cardId);
                  }}
                />
              </div>
            );
          })}
        </div>

        {missingCount > 0 && (
          <div className="royal-crimson-banner rounded-lg px-2.5 py-1 text-center text-[11px] font-bold">
            Glisse ou touche {missingCount} champion{missingCount > 1 ? 's' : ''} ci-dessous pour compléter le deck.
          </div>
        )}
      </section>

      {/* Barre de tri compacte (une seule ligne défilable sur petits écrans 360px) */}
      <div className="shrink-0 flex items-center justify-between gap-1 rounded-[6px] border border-[#61543f] bg-[#07121e] p-1">
        <div className="flex flex-nowrap items-center gap-1 min-w-0 overflow-x-auto mobile-scroll">
          {CARD_SORT_OPTIONS.map((opt) => {
            if (opt.key === 'upgradable' && !hasProgression) return null;
            const active = sortPref.key === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => handleSelectSortKey(opt.key)}
                className={[
                  'shrink-0 px-2 py-1 rounded-[4px] font-royal font-bold text-[10px] uppercase whitespace-nowrap transition cursor-pointer',
                  active
                    ? 'mobile-crown-btn'
                    : 'text-[#b8c6d0] hover:bg-[#102437] hover:text-[#fff5dd]',
                ].join(' ')}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={handleToggleSortDir}
          title={sortPref.dir === 'asc' ? 'Ordre croissant' : 'Ordre décroissant'}
          aria-label={sortPref.dir === 'asc' ? 'Ordre croissant' : 'Ordre décroissant'}
          className="px-2.5 py-1 rounded-[4px] mobile-steel-bar border border-[#61543f] font-royal font-black text-xs text-[#76e8c6] hover:border-[#f7d18a] shrink-0 cursor-pointer"
        >
          {sortPref.dir === 'asc' ? '↑' : '↓'}
        </button>
      </div>

      {/* Grille fluide de la collection directement en dessous */}
      <div className="flex-1 min-h-0 overflow-y-auto mobile-scroll pr-0.5 space-y-3 pb-1">
        <div className="grid grid-cols-3 min-[410px]:grid-cols-4 gap-2">
          {benchOwnedChars.map((char, idx) => {
            const cardState = cardStateMap.get(char.id);
            const lv = cardState?.level ?? 1;
            const upgradeCost = cardState ? getCardUpgradeCost(cardState.level) : null;
            const upgradable =
              Boolean(profile) && canUpgradeCard(cardState, royalGold);
            const isTargetForSwap = replacingSlotIdx !== null || currentDeck.length < DECK_SIZE;
            const isDraggingThis =
              activeDrag?.source === 'collection' && activeDrag.cardId === char.id;
            const isDropHover = activeDrag?.hoverCollectionCardId === char.id;

            return (
              <div
                key={char.id}
                ref={(el) => {
                  if (el) collectionCardRefs.current.set(char.id, el);
                  else collectionCardRefs.current.delete(char.id);
                }}
              >
                <ArchChampCard
                  def={char}
                  portraitArt={resolveCardPortraitArt(char.id, equippedSkins)}
                  level={lv}
                  upgradable={upgradable}
                  swapTarget={replacingSlotIdx !== null || activeDrag?.source === 'deck'}
                  dropActive={isDropHover}
                  isDragging={isDraggingThis}
                  selected={pendingCardToPlace === char.id}
                  copies={
                    hasProgression && cardState
                      ? { current: cardState.copies, required: upgradeCost?.copies ?? null }
                      : undefined
                  }
                  staggerIndex={idx}
                  onPointerDown={(e) => beginCardPointerDown(e, char.id, 'collection')}
                  onClick={() => {
                    if (didDragRef.current) {
                      didDragRef.current = false;
                      return;
                    }
                    if (replacingSlotIdx !== null) {
                      audioEngine.playUiConfirm();
                      handleReplaceSlotWithCard(replacingSlotIdx, char.id);
                      return;
                    }
                    if (currentDeck.length < DECK_SIZE && isTargetForSwap) {
                      audioEngine.playUiConfirm();
                      handleAddToDeck(char.id);
                      return;
                    }
                    setInspectedCardId(char.id);
                  }}
                />
              </div>
            );
          })}
        </div>

        {lockedChars.length > 0 && (
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <span className="font-royal font-black text-xs uppercase tracking-wider text-[#b8c6d0]">
                À débloquer ({lockedChars.length})
              </span>
            </div>
            <div className="grid grid-cols-3 min-[410px]:grid-cols-4 gap-2">
              {lockedChars.map((char, idx) => (
                <ArchChampCard
                  key={char.id}
                  def={char}
                  portraitArt={resolveCardPortraitArt(char.id, equippedSkins)}
                  locked
                  staggerIndex={idx}
                  onClick={() => setInspectedCardId(char.id)}
                />
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Floating drag ghost (portaled to body to bypass .ui-view-enter transform containing block) */}
      {activeDrag &&
        typeof document !== 'undefined' &&
        createPortal(
          (() => {
            const def = getCharacterDef(activeDrag.cardId);
            const lv = cardStateMap.get(activeDrag.cardId)?.level ?? 1;
            return (
              <div
                aria-hidden="true"
                style={{
                  left: activeDrag.x,
                  top: activeDrag.y,
                }}
                className="pointer-events-none fixed z-[95] w-[82px] -translate-x-1/2 -translate-y-1/2 scale-105 rotate-[-2deg] opacity-95 drop-shadow-[0_14px_24px_rgba(0,0,0,0.85)]"
              >
                <div className="mobile-arch-card-selected overflow-hidden p-0.5 text-center">
                  <span className="absolute right-1 top-1 z-20 px-1.5 h-5 rounded-full flex items-center justify-center gap-0.5 royal-bronze-seal font-royal font-black text-[10px] leading-none">
                    <span>{def.cost}</span>
                    <BronzeCoinIcon className="w-2.5 h-2.5" />
                  </span>
                  <div className="relative w-full aspect-[1.2] overflow-hidden rounded-t-[20%] rounded-b-[2px] bg-[#091522]">
                    <CardPortrait
                      cardArt={resolveCardPortraitArt(def.id, equippedSkins)}
                      alt={def.name}
                      badge={def.visuals.placeholder.badge}
                      sizes="82px"
                    />
                    <span className="absolute bottom-1 left-1 rounded-[4px] border border-[#c8aa6e]/85 bg-[#091522]/95 px-1.5 py-[2px] font-royal text-[10px] font-black text-[#fff5dd] leading-none tabular-nums">
                      N.{lv}
                    </span>
                  </div>
                  <div className="w-full truncate border-t border-[#806444] mobile-steel-bar px-1 py-1 font-royal text-[10px] font-extrabold text-[#fff5dd] leading-none">
                    {def.name}
                  </div>
                </div>
              </div>
            );
          })(),
          document.body
        )}

      <ChampionSheetModal
        cardId={inspectedCardId}
        onClose={() => setInspectedCardId(null)}
        currentDeck={currentDeck}
        activeDeckSlot={slotIndex}
        playerCard={inspectedCardId ? cardStateMap.get(inspectedCardId) : undefined}
        hasProgression={hasProgression}
        royalGold={royalGold}
        ownedSkinIds={ownedSkinIds}
        equippedSkins={equippedSkins}
        onUpgradeCard={profile ? upgradeCard : undefined}
        onEquipSkin={profile ? equipSkin : undefined}
        onAddToDeck={handleAddToDeck}
        onRemoveFromDeck={handleRemoveFromDeck}
        onUseInDeck={(cardId) => {
          setReplacingSlotIdx(null);
          setPendingCardToPlace(cardId);
        }}
        onReplaceInDeck={handleReplaceSlotWithCard}
        onOpenShop={onOpenShop}
      />
    </>
  );
}
