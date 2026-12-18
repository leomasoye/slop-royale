import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CARD_MAX_LEVEL,
  DECK_SIZE,
  DEFAULT_DECK_IDS,
  UNLOCK_ARENA_LABELS,
  canUpgradeCard,
  getAllCharacters,
  getAverageDeckCost,
  getCardUpgradeCost,
  getCharacterDef,
  getScaledCharacterStats,
  getSkinsForCharacter,
  isValidDeck,
  resolveCardPortraitArt,
  sanitizeDeck,
  type CharacterDef,
  type PlayerCardState,
} from '@slop-royale/shared';
import { audioEngine } from '../audio/AudioEngine';
import type { DeckSyncStatus } from '../context/ProfileContext';
import { BronzeCoinIcon } from './BronzeCoinIcon';
import { CardPortrait } from './CardPortrait';
import { RoyalGoldIcon } from './CurrencyIcons';
import { useRewardFeedback } from './RewardFeedbackProvider';

interface DeckWorkshopProps {
  decks: string[][];
  activeIndex: number;
  mode: 'inline' | 'modal';
  onSave: (nextDecks: string[][], nextActiveIndex: number) => void;
  onClose?: () => void;
  syncStatus?: DeckSyncStatus;
  playerCards?: PlayerCardState[];
  royalGold?: number;
  onUpgradeCard?: (cardId: string) => Promise<void>;
  ownedSkinIds?: string[];
  equippedSkins?: Record<string, string>;
  onEquipSkin?: (cardId: string, skinId: string | null) => Promise<void>;
  onOpenShop?: () => void;
}

function formatTargetsLabel(def: CharacterDef): string {
  switch (def.targeting.targets) {
    case 'all':
      return 'Sol & Air';
    case 'air':
      return 'Air';
    case 'buildings':
      return 'Bâtiments';
    default:
      return 'Sol';
  }
}

function formatRangeLabel(range: number): string {
  if (range <= 45) return 'Mêlée';
  if (range <= 130) return 'Mi-dist.';
  return 'Longue';
}

function formatSpeedLabel(speed: number): string {
  if (speed < 38) return 'Lente';
  if (speed < 56) return 'Moyenne';
  if (speed < 80) return 'Rapide';
  return 'Très rapide';
}

function getDps(damage: number, attackInterval: number): number {
  return attackInterval > 0 ? Math.round(damage / attackInterval) : 0;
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
  { key: 'level', label: 'Niveau', defaultDir: 'desc' },
  { key: 'role', label: 'Rôle', defaultDir: 'asc' },
  { key: 'name', label: 'Nom', defaultDir: 'asc' },
  { key: 'upgradable', label: 'Améliorable', defaultDir: 'desc' },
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

function getRoleSortGroup(def: CharacterDef): { order: number; label: string } {
  if (def.targeting.layer === 'air') return { order: 5, label: 'Aérien' };
  const tag = def.roleTag.toLowerCase();
  if (tag.includes('tank') || tag.includes('colosse')) {
    return { order: 0, label: 'Tank' };
  }
  if (tag.includes('combattant') || tag.includes('bondisseur')) {
    return { order: 1, label: 'Combattant' };
  }
  if (tag.includes('assassin') || tag.includes('dueliste')) {
    return { order: 2, label: 'Assassin' };
  }
  if (tag.includes('soigneur') || tag.includes('contrôle') || tag.includes('givre')) {
    return { order: 4, label: 'Soutien' };
  }
  return { order: 3, label: 'Distance' };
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

export function DeckWorkshop({
  decks,
  activeIndex,
  mode,
  onSave,
  onClose,
  syncStatus,
  playerCards,
  royalGold = 0,
  onUpgradeCard,
  ownedSkinIds = [],
  equippedSkins = {},
  onEquipSkin,
  onOpenShop,
}: DeckWorkshopProps) {
  const allChars = getAllCharacters();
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
    decks.map((d) => [...d])
  );
  const [slotIndex, setSlotIndex] = useState<number>(activeIndex);
  const [inspectedId, setInspectedId] = useState<string>(
    () => decks[activeIndex]?.[0] ?? allChars[0]?.id ?? ''
  );
  const [pendingSwapCardId, setPendingSwapCardId] = useState<string | null>(null);
  const [upgradingId, setUpgradingId] = useState<string | null>(null);
  const [upgradeError, setUpgradeError] = useState<string | null>(null);
  const [equippingSkinId, setEquippingSkinId] = useState<string | null>(null);
  const [skinError, setSkinError] = useState<string | null>(null);
  const [sortPref, setSortPref] = useState<{ key: CardSortKey; dir: SortDirection }>(
    () => loadCardSortPref()
  );
  const lastSavedKeyRef = useRef<string>(
    JSON.stringify({ decks, activeIndex })
  );

  useEffect(() => {
    if (mode !== 'inline') return;
    const incomingKey = JSON.stringify({ decks, activeIndex });
    if (incomingKey === lastSavedKeyRef.current) return;
    lastSavedKeyRef.current = incomingKey;
    setDraftDecks((prev) => (decksEqual(prev, decks) ? prev : decks.map((d) => [...d])));
    setSlotIndex(activeIndex);
    setPendingSwapCardId(null);
  }, [decks, activeIndex, mode]);

  const currentDeck = draftDecks[slotIndex] ?? [];
  const { triggerCelebrationBurst } = useRewardFeedback();
  const currentValid = isValidDeck(currentDeck, ownedSet);
  const allValid = draftDecks.every((d) => isValidDeck(d, ownedSet));
  const avgCost = getAverageDeckCost(currentDeck);

  const inspectedDef: CharacterDef | undefined =
    allChars.find((c) => c.id === inspectedId) ?? allChars[0];
  const isInspectedEquipped = inspectedDef
    ? currentDeck.includes(inspectedDef.id)
    : false;
  const inspectedCardState = inspectedDef
    ? cardStateMap.get(inspectedDef.id)
    : undefined;
  const isInspectedOwned = !hasProgression || Boolean(inspectedCardState);
  const inspectedLevel = inspectedCardState?.level ?? 1;
  const inspectedScaled = inspectedDef
    ? getScaledCharacterStats(inspectedDef, inspectedLevel)
    : null;
  const inspectedNextScaled =
    inspectedDef && inspectedLevel < CARD_MAX_LEVEL
      ? getScaledCharacterStats(inspectedDef, inspectedLevel + 1)
      : null;
  const inspectedUpgradeCost =
    inspectedDef && inspectedCardState
      ? getCardUpgradeCost(inspectedCardState.level)
      : null;
  const inspectedCanUpgrade =
    Boolean(onUpgradeCard) &&
    Boolean(inspectedDef) &&
    Boolean(inspectedCardState) &&
    canUpgradeCard(inspectedCardState, royalGold);
  const ownedSkinSet = useMemo(() => new Set(ownedSkinIds), [ownedSkinIds]);
  const inspectedVisibleSkins = useMemo(() => {
    if (!inspectedDef) return [];
    return getSkinsForCharacter(inspectedDef.id).filter(
      (s) => !s.hiddenUntilOwned || ownedSkinSet.has(s.id)
    );
  }, [inspectedDef, ownedSkinSet]);
  const inspectedEquippedSkinId = inspectedDef
    ? equippedSkins[inspectedDef.id] ?? null
    : null;

  const commitIfInline = (nextDecks: string[][], nextSlot: number) => {
    if (mode !== 'inline') return;
    if (!nextDecks.every((d) => isValidDeck(d, ownedSet))) return;
    const nextKey = JSON.stringify({ decks: nextDecks, activeIndex: nextSlot });
    if (nextKey === lastSavedKeyRef.current) return;
    lastSavedKeyRef.current = nextKey;
    onSave(
      nextDecks.map((d) => [...d]),
      nextSlot
    );
  };

  const updateCurrentDeck = (updater: (prev: string[]) => string[]) => {
    const nextDecks = draftDecks.map((deck, idx) =>
      idx === slotIndex ? updater(deck) : deck
    );
    setDraftDecks(nextDecks);
    commitIfInline(nextDecks, slotIndex);
  };

  const handleSelectSlotTab = (nextIdx: number) => {
    if (!currentValid || nextIdx === slotIndex) return;
    setSlotIndex(nextIdx);
    setPendingSwapCardId(null);
    const nextDeck = draftDecks[nextIdx];
    if (nextDeck?.[0]) {
      setInspectedId(nextDeck[0]);
    }
    commitIfInline(draftDecks, nextIdx);
  };

  const handleRemoveCard = (cardId: string) => {
    setPendingSwapCardId(null);
    updateCurrentDeck((prev) => prev.filter((id) => id !== cardId));
  };

  const handleAddOrInitiateSwap = (cardId: string) => {
    if (ownedSet && !ownedSet.has(cardId)) return;
    if (currentDeck.includes(cardId)) return;
    if (currentDeck.length < DECK_SIZE) {
      setPendingSwapCardId(null);
      updateCurrentDeck((prev) => [...prev, cardId]);
    } else {
      setPendingSwapCardId((prev) => (prev === cardId ? null : cardId));
    }
  };

  const handleSwapSlot = (targetIdx: number) => {
    if (!pendingSwapCardId) return;
    const replacementId = pendingSwapCardId;
    if (ownedSet && !ownedSet.has(replacementId)) {
      setPendingSwapCardId(null);
      return;
    }
    setPendingSwapCardId(null);
    updateCurrentDeck((prev) => {
      if (prev.includes(replacementId)) return prev;
      const next = [...prev];
      next[targetIdx] = replacementId;
      return next;
    });
    setInspectedId(replacementId);
  };

  const handleRandomDeck = () => {
    setPendingSwapCardId(null);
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
    if (next[0]) setInspectedId(next[0]);
  };

  const handleDefaultDeck = () => {
    setPendingSwapCardId(null);
    const next = sanitizeDeck(DEFAULT_DECK_IDS, ownedSet);
    updateCurrentDeck(() => next);
    if (next[0]) setInspectedId(next[0]);
  };

  const handleUpgrade = async (cardId: string) => {
    if (!onUpgradeCard || upgradingId) return;
    setUpgradeError(null);
    setUpgradingId(cardId);
    try {
      await onUpgradeCard(cardId);
      audioEngine.playCardUpgrade();
      triggerCelebrationBurst(undefined, undefined, 'gold');
    } catch (err) {
      audioEngine.playUiError();
      setUpgradeError(
        err instanceof Error ? err.message : 'Amélioration impossible.'
      );
    } finally {
      setUpgradingId(null);
    }
  };

  const handleSelectSkin = async (cardId: string, skinId: string | null) => {
    if (!onEquipSkin || equippingSkinId !== null) return;
    setSkinError(null);
    setEquippingSkinId(skinId ?? '__default__');
    try {
      await onEquipSkin(cardId, skinId);
      audioEngine.playSkinEquip();
    } catch (err) {
      setSkinError(
        err instanceof Error ? err.message : 'Changement d’apparence impossible.'
      );
    } finally {
      setEquippingSkinId(null);
    }
  };

  const missingCount = Math.max(0, DECK_SIZE - currentDeck.length);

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
            cmp = getRoleSortGroup(a).order - getRoleSortGroup(b).order;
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

  const ownedChars = useMemo(
    () =>
      sortCharacters(
        hasProgression ? allChars.filter((c) => ownedSet?.has(c.id)) : allChars
      ),
    [sortCharacters, hasProgression, allChars, ownedSet]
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

  const renderCollectionCard = (
    char: CharacterDef,
    isLocked: boolean,
    idx = 0
  ) => {
    const equipped = currentDeck.includes(char.id);
    const isInspected = inspectedDef?.id === char.id;
    const isSwapSource = pendingSwapCardId === char.id;
    const cardState = cardStateMap.get(char.id);
    const lv = cardState?.level ?? 1;
    const scaled = getScaledCharacterStats(char, lv);
    const upgradeCost = cardState
      ? getCardUpgradeCost(cardState.level)
      : null;
    const readyToUpgrade =
      !isLocked &&
      Boolean(onUpgradeCard) &&
      canUpgradeCard(cardState, royalGold);
    const copyRatio =
      cardState && upgradeCost
        ? Math.min(1, cardState.copies / Math.max(1, upgradeCost.copies))
        : 1;

    return (
      <button
        key={char.id}
        type="button"
        style={{ ['--stagger-delay' as string]: `${Math.min(idx, 10) * 35}ms` }}
        onClick={() => {
          audioEngine.playUiClick();
          setUpgradeError(null);
          setSkinError(null);
          setInspectedId(char.id);
          if (isLocked) {
            setPendingSwapCardId(null);
            return;
          }
          if (equipped) {
            setPendingSwapCardId(null);
          } else {
            handleAddOrInitiateSwap(char.id);
          }
        }}
        className={[
          'relative flex flex-col gap-1.5 rounded-xl p-2 text-left cursor-pointer transition-transform min-w-0 royal-card-press ui-stagger-item',
          isSwapSource || isInspected
            ? 'royal-card-frame-selected -translate-y-0.5'
            : 'royal-card-frame hover:border-[#C8AA6E]',
          isLocked ? 'opacity-75' : equipped ? 'opacity-95' : '',
        ].join(' ')}
      >
        {equipped && !isLocked && (
          <span
            title="Dans le deck"
            className="absolute -top-1.5 left-1 z-20 w-5 h-5 rounded-full bg-[#0A323C] border border-[#0AC8B9] text-[#CDFAFA] font-royal font-black text-[10px] flex items-center justify-center shadow"
          >
            ✓
          </span>
        )}
        {isLocked && (
          <span
            title="Carte verrouillée"
            className="absolute -top-1.5 left-1 z-20 px-1.5 h-5 rounded-full bg-[#1E293B] border border-[#94A3B8]/60 text-[#CBD5E1] font-royal font-black text-[8.5px] uppercase flex items-center justify-center shadow"
          >
            Verrouillé
          </span>
        )}

        <span className="absolute -top-1.5 right-1 z-20 px-1.5 h-5 rounded-full flex items-center justify-center gap-0.5 royal-bronze-seal font-royal font-black text-[10px] leading-none">
          <span>{char.cost}</span>
          <BronzeCoinIcon className="w-2.5 h-2.5" />
        </span>

        <div className="flex items-center gap-2 min-w-0">
          <div
            className={[
              'relative w-12 h-12 shrink-0 rounded-md overflow-hidden border border-[#785A28]/70 bg-[#060D1A]',
              isLocked ? 'grayscale contrast-75' : '',
            ].join(' ')}
          >
            <CardPortrait
              cardArt={resolveCardPortraitArt(char.id, equippedSkins)}
              alt={char.name}
              badge={char.visuals.placeholder.badge}
              sizes="56px"
            />
            {!isLocked && hasProgression && (
              <span className="absolute bottom-0 right-0 px-1 rounded-tl bg-[#091428]/90 border-t border-l border-[#C8AA6E]/70 font-royal font-black text-[8px] text-[#FAF0D7] leading-tight">
                N.{lv}
              </span>
            )}
          </div>

          <div className="flex-1 min-w-0 pr-2">
            <div className="flex items-center gap-1 min-w-0">
              <span
                className={[
                  'font-royal font-black text-xs uppercase truncate',
                  isSwapSource || isInspected
                    ? 'text-[#CDFAFA]'
                    : 'text-[#F0E6D2]',
                ].join(' ')}
              >
                {char.name}
              </span>
              {char.targeting.layer === 'air' && (
                <span className="px-1 py-[1px] rounded bg-[#0A323C] border border-[#0AC8B9]/70 font-royal font-bold text-[8px] uppercase text-[#CDFAFA] shrink-0">
                  Vol
                </span>
              )}
            </div>
            <div className="text-[10px] font-semibold text-[#C8AA6E] truncate">
              {char.roleTag}
            </div>
          </div>
        </div>

        {/* Barre de copies / progression */}
        {!isLocked && hasProgression && cardState && (
          <div className="space-y-0.5">
            <div className="flex items-center justify-between text-[9px] font-royal font-bold">
              <span className={readyToUpgrade ? 'text-[#FACC15]' : 'text-[#A09B8C]'}>
                {upgradeCost
                  ? readyToUpgrade
                    ? 'Améliorable !'
                    : 'Copies'
                  : 'Niveau MAX'}
              </span>
              <span className="text-[#FAF0D7] tabular-nums">
                {upgradeCost
                  ? `${cardState.copies}/${upgradeCost.copies}`
                  : 'MAX'}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-[#050B16] border border-[#785A28]/50 overflow-hidden">
              <div
                className={[
                  'h-full transition-all',
                  readyToUpgrade
                    ? 'bg-gradient-to-r from-[#22C55E] to-[#FACC15]'
                    : 'bg-gradient-to-r from-[#0AC8B9] to-[#38BDF8]',
                ].join(' ')}
                style={{ width: `${Math.round(copyRatio * 100)}%` }}
              />
            </div>
          </div>
        )}

        <div className="w-full rounded-md bg-[#060D1A]/85 border border-[#785A28]/50 px-1.5 py-1 grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10px] text-[#F0E6D2]">
          <div className="flex items-center justify-between gap-1 min-w-0">
            <span className="font-royal font-bold text-[8.5px] uppercase text-[#A09B8C]">
              PV
            </span>
            <span className="font-royal font-black tabular-nums">{scaled.hp}</span>
          </div>
          <div className="flex items-center justify-between gap-1 min-w-0">
            <span className="font-royal font-bold text-[8.5px] uppercase text-[#A09B8C]">
              Dég.
            </span>
            <span className="font-royal font-black text-[#C8AA6E] tabular-nums">
              {scaled.damage}
            </span>
          </div>
        </div>
      </button>
    );
  };

  const workshopBody = (
    <div className={mode === 'modal' ? 'space-y-3' : 'space-y-3.5'}>
      {/* Onglets des 3 emplacements de deck */}
      <div className="space-y-2">
        <div className="grid grid-cols-3 gap-2">
          {draftDecks.map((_, idx) => {
            const isActive = idx === slotIndex;
            return (
              <button
                key={idx}
                type="button"
                disabled={!currentValid && !isActive}
                onClick={() => handleSelectSlotTab(idx)}
                className={[
                  'py-1.5 px-2 rounded-lg font-royal font-bold text-xs uppercase transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed',
                  isActive
                    ? 'royal-blue-btn'
                    : 'royal-stone-bar text-[#A09B8C] hover:text-[#F0E6D2]',
                ].join(' ')}
              >
                Deck {idx + 1}
              </button>
            );
          })}
        </div>

        {mode === 'inline' && (
          <div className="flex items-center justify-between gap-2 px-0.5">
            <span
              title="Coût moyen en pièces de bronze"
              className="px-2 py-0.5 rounded-full royal-stone-bar inline-flex items-center gap-1 font-royal font-black text-[10px] text-[#C8AA6E]"
            >
              <BronzeCoinIcon className="w-3 h-3" />
              <span className="tabular-nums">Coût moy. {avgCost.toFixed(1)}</span>
            </span>

            {syncStatus && (
              <span
                className={[
                  'px-2 py-0.5 rounded-full royal-stone-bar font-royal font-bold text-[9.5px] uppercase',
                  syncStatus === 'synced'
                    ? 'text-[#0AC8B9]'
                    : syncStatus === 'syncing'
                      ? 'text-[#FACC15]'
                      : 'text-[#A09B8C]',
                ].join(' ')}
              >
                {syncStatus === 'synced'
                  ? 'Cloud OK'
                  : syncStatus === 'syncing'
                    ? 'Synchro…'
                    : 'Local'}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Plateau des 4 emplacements actifs */}
      <div className="royal-wood-panel rounded-xl p-2.5 space-y-2">
        <div className="grid grid-cols-4 gap-2">
          {Array.from({ length: DECK_SIZE }).map((_, idx) => {
            const cardId = currentDeck[idx];
            if (!cardId) {
              return (
                <div
                  key={`empty-${idx}`}
                  className="h-[108px] rounded-lg royal-slot-empty flex flex-col items-center justify-center text-center px-1"
                >
                  <span className="font-royal font-black text-lg text-[#0AC8B9] leading-none">
                    +
                  </span>
                  <span className="font-royal font-bold text-[9px] uppercase text-[#A09B8C] mt-1">
                    Libre
                  </span>
                </div>
              );
            }

            const def = getCharacterDef(cardId);
            const isInspected = inspectedDef?.id === cardId;
            const isSwapTarget = pendingSwapCardId !== null;
            const lv = cardStateMap.get(cardId)?.level ?? 1;

            return (
              <div
                key={cardId}
                onClick={() => {
                  if (isSwapTarget) {
                    handleSwapSlot(idx);
                  } else {
                    setInspectedId(cardId);
                  }
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (isSwapTarget) handleSwapSlot(idx);
                    else setInspectedId(cardId);
                  }
                }}
                className={[
                  'relative h-[108px] flex flex-col justify-between rounded-lg p-1 cursor-pointer transition-transform',
                  isSwapTarget
                    ? 'royal-card-frame royal-slot-swap-target hover:-translate-y-0.5'
                    : isInspected
                      ? 'royal-card-frame-selected -translate-y-0.5'
                      : 'royal-card-frame hover:border-[#C8AA6E]',
                ].join(' ')}
              >
                {!isSwapTarget && (
                  <button
                    type="button"
                    aria-label={`Retirer ${def.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRemoveCard(cardId);
                    }}
                    className="absolute -top-2 left-0.5 z-20 w-5 h-5 rounded-full bg-[#881337] border border-[#F0E6D2]/60 text-[#FFE4E6] font-royal font-black text-[11px] leading-none flex items-center justify-center shadow cursor-pointer hover:bg-[#BE123C]"
                  >
                    ×
                  </button>
                )}

                <span className="absolute -top-2 right-0.5 z-20 px-1.5 h-5 rounded-full flex items-center justify-center gap-0.5 royal-bronze-seal font-royal font-black text-[10px] leading-none">
                  <span>{def.cost}</span>
                  <BronzeCoinIcon className="w-2.5 h-2.5" />
                </span>

                <div className="relative w-full flex-1 min-h-0 rounded overflow-hidden border border-[#785A28]/70 bg-[#060D1A]">
                  <CardPortrait
                    cardArt={resolveCardPortraitArt(def.id, equippedSkins)}
                    alt={def.name}
                    badge={def.visuals.placeholder.badge}
                    sizes="88px"
                  />
                  {hasProgression && (
                    <span className="absolute bottom-0 right-0 px-1 rounded-tl bg-[#091428]/90 border-t border-l border-[#C8AA6E]/70 font-royal font-black text-[8px] text-[#FAF0D7] leading-tight">
                      N.{lv}
                    </span>
                  )}
                </div>

                <div className="mt-1 w-full rounded-sm bg-[#091428]/95 border border-[#C8AA6E]/45 px-1 py-0.5 text-center leading-none">
                  <div className="font-royal font-black text-[9px] text-[#F0E6D2] truncate uppercase">
                    {def.name}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Barre d'info & raccourcis */}
        <div className="flex items-center justify-between gap-2 pt-0.5">
          {pendingSwapCardId ? (
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs font-bold text-[#0AC8B9] truncate">
                Choisis une carte à remplacer
              </span>
              <button
                type="button"
                onClick={() => {
                  audioEngine.playUiClose();
                  setPendingSwapCardId(null);
                }}
                className="text-[11px] font-royal font-bold uppercase text-[#FB7185] underline cursor-pointer shrink-0"
              >
                Annuler
              </button>
            </div>
          ) : (
            <span className="text-[11px] font-medium text-[#A09B8C]">
              3 en main · 1 suivante
            </span>
          )}

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleRandomDeck}
              className="px-2 py-1 rounded royal-stone-bar font-royal font-bold text-[10px] uppercase text-[#F0E6D2] cursor-pointer"
            >
              Aléatoire
            </button>
            <button
              type="button"
              onClick={handleDefaultDeck}
              className="px-2 py-1 rounded royal-stone-bar font-royal font-bold text-[10px] uppercase text-[#F0E6D2] cursor-pointer"
            >
              Défaut
            </button>
          </div>
        </div>

        {mode === 'inline' && missingCount > 0 && (
          <div className="royal-crimson-banner rounded-lg px-3 py-1.5 text-center text-xs font-bold text-[#FFE4E6]">
            Ajoute encore {missingCount} carte{missingCount > 1 ? 's' : ''} pour enregistrer ce deck ({currentDeck.length}/{DECK_SIZE}).
          </div>
        )}
      </div>

      {/* Fiche arcanique détaillée du combattant inspecté */}
      {inspectedDef && inspectedScaled && (
        <div className="royal-parchment rounded-xl p-3 space-y-2.5">
          <div className="flex items-center gap-3">
            <div
              className={[
                'relative w-[82px] h-[82px] shrink-0 rounded-lg overflow-hidden border border-[#C8AA6E]/70 bg-[#060D1A] shadow',
                !isInspectedOwned ? 'grayscale contrast-75' : '',
              ].join(' ')}
            >
              <CardPortrait
                cardArt={resolveCardPortraitArt(inspectedDef.id, equippedSkins)}
                alt={inspectedDef.name}
                badge={inspectedDef.visuals.placeholder.badge}
                sizes="96px"
                fallbackClassName="text-sm"
              />
              {isInspectedOwned && hasProgression && (
                <span className="absolute bottom-0 right-0 px-1.5 py-0.5 rounded-tl bg-[#091428]/95 border-t border-l border-[#C8AA6E]/80 font-royal font-black text-[9px] text-[#FAF0D7] leading-none">
                  Niv. {inspectedLevel}
                </span>
              )}
            </div>

            <div className="flex-1 min-w-0 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-royal font-black text-base uppercase text-[#F0E6D2] truncate">
                  {inspectedDef.name}
                </h3>
                <span className="px-2 py-0.5 rounded-full royal-bronze-seal flex items-center gap-1 font-royal font-black text-xs shrink-0">
                  <span>{inspectedDef.cost}</span>
                  <BronzeCoinIcon className="w-3 h-3" />
                </span>
              </div>
              <div className="text-xs font-semibold text-[#C8AA6E] truncate">
                {inspectedDef.roleTag}
              </div>
              <div className="flex flex-wrap gap-1">
                <span
                  className={[
                    'px-1.5 py-0.5 rounded border font-royal font-bold text-[9px] uppercase leading-none',
                    inspectedDef.targeting.layer === 'air'
                      ? 'bg-[#0A323C] border-[#0AC8B9] text-[#CDFAFA]'
                      : 'bg-[#112038] border-[#785A28]/70 text-[#F0E6D2]',
                  ].join(' ')}
                >
                  {inspectedDef.targeting.layer === 'air' ? 'Aérien' : 'Sol'}
                </span>
                <span className="px-1.5 py-0.5 rounded border bg-[#112038] border-[#785A28]/70 font-royal font-bold text-[9px] uppercase leading-none text-[#F0E6D2]">
                  Cibles : {formatTargetsLabel(inspectedDef)}
                </span>
                {inspectedScaled.healAmount && (
                  <span className="px-1.5 py-0.5 rounded border bg-[#064E3B]/85 border-[#34D399]/70 font-royal font-bold text-[9px] uppercase leading-none text-[#A7F3D0]">
                    Soin {inspectedScaled.healAmount}
                  </span>
                )}
                {inspectedScaled.passiveSelfHealPerSec && (
                  <span className="px-1.5 py-0.5 rounded border bg-[#0C4A6E]/85 border-[#38BDF8]/70 font-royal font-bold text-[9px] uppercase leading-none text-[#BAE6FD]">
                    Régén. {inspectedScaled.passiveSelfHealPerSec}/s
                  </span>
                )}
                {inspectedDef.behaviors?.allyAuraAttackSpeed && (
                  <span className="px-1.5 py-0.5 rounded border bg-[#0C4A6E]/85 border-[#38BDF8]/70 font-royal font-bold text-[9px] uppercase leading-none text-[#BAE6FD]">
                    ×{inspectedDef.behaviors.allyAuraAttackSpeed.multiplierPerAlly} Vit. / Allié
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1.5 text-center">
            <div className="rounded-lg bg-[#0D1A2E]/90 border border-[#785A28]/50 px-1.5 py-1">
              <div className="font-royal font-bold text-[9px] uppercase text-[#C8AA6E]">
                PV
              </div>
              <div className="font-royal font-black text-xs text-[#F0E6D2] tabular-nums">
                {inspectedScaled.hp}
                {isInspectedOwned && inspectedNextScaled && (
                  <span className="text-[10px] text-[#4ADE80] ml-1">
                    +{inspectedNextScaled.hp - inspectedScaled.hp}
                  </span>
                )}
              </div>
              <div className="text-[10px] font-medium text-[#A09B8C] leading-tight">
                {inspectedDef.targeting.layer === 'air' ? 'Aérien' : 'Terrestre'}
              </div>
            </div>

            <div className="rounded-lg bg-[#0D1A2E]/90 border border-[#785A28]/50 px-1.5 py-1">
              <div className="font-royal font-bold text-[9px] uppercase text-[#C8AA6E]">
                Dégâts
              </div>
              <div className="font-royal font-black text-xs text-[#F0E6D2] tabular-nums">
                {inspectedScaled.damage}
                {isInspectedOwned && inspectedNextScaled && (
                  <span className="text-[10px] text-[#4ADE80] ml-1">
                    +{inspectedNextScaled.damage - inspectedScaled.damage}
                  </span>
                )}
              </div>
              <div className="text-[10px] font-medium text-[#A09B8C] leading-tight">
                {inspectedDef.behaviors?.splashRadius
                  ? `Zone ${inspectedDef.behaviors.splashRadius}`
                  : inspectedDef.behaviors?.multiTargetCount &&
                      inspectedDef.behaviors.multiTargetCount > 1
                    ? `${inspectedDef.behaviors.multiTargetCount} flèches`
                    : 'Monocible'}
              </div>
            </div>

            <div className="rounded-lg bg-[#0D1A2E]/90 border border-[#785A28]/50 px-1.5 py-1">
              <div className="font-royal font-bold text-[9px] uppercase text-[#C8AA6E]">
                DPS
              </div>
              <div className="font-royal font-black text-xs text-[#0AC8B9] tabular-nums">
                {getDps(inspectedScaled.damage, inspectedDef.stats.attackInterval)} /s
              </div>
              <div className="text-[10px] font-medium text-[#A09B8C] leading-tight">
                {inspectedDef.stats.attackInterval.toFixed(2)}s / coup
              </div>
            </div>

            <div className="rounded-lg bg-[#0D1A2E]/90 border border-[#785A28]/50 px-1.5 py-1">
              <div className="font-royal font-bold text-[9px] uppercase text-[#C8AA6E]">
                Distance
              </div>
              <div className="font-royal font-black text-xs text-[#F0E6D2]">
                {formatRangeLabel(inspectedDef.stats.range)}
              </div>
              <div className="text-[10px] font-medium text-[#A09B8C] leading-tight tabular-nums">
                Portée {inspectedDef.stats.range}
              </div>
            </div>

            <div className="rounded-lg bg-[#0D1A2E]/90 border border-[#785A28]/50 px-1.5 py-1">
              <div className="font-royal font-bold text-[9px] uppercase text-[#C8AA6E]">
                Vitesse
              </div>
              <div className="font-royal font-black text-xs text-[#F0E6D2]">
                {formatSpeedLabel(inspectedDef.stats.moveSpeed)}
              </div>
              <div className="text-[10px] font-medium text-[#A09B8C] leading-tight tabular-nums">
                {inspectedDef.stats.moveSpeed} u/s
              </div>
            </div>

            <div className="rounded-lg bg-[#0D1A2E]/90 border border-[#785A28]/50 px-1.5 py-1">
              <div className="font-royal font-bold text-[9px] uppercase text-[#C8AA6E]">
                Cibles
              </div>
              <div className="font-royal font-black text-xs text-[#F0E6D2]">
                {formatTargetsLabel(inspectedDef)}
              </div>
              <div className="text-[10px] font-medium text-[#A09B8C] leading-tight">
                {inspectedDef.count > 1
                  ? `×${inspectedDef.count} unités`
                  : `Coût ${inspectedDef.cost} br.`}
              </div>
            </div>
          </div>

          {inspectedDef.behaviors?.allyAuraAttackSpeed && (
            <div className="rounded-lg bg-[#0A1628]/95 border border-[#38BDF8]/40 px-2.5 py-1.5">
              <p className="text-[11px] leading-snug text-[#BAE6FD]">
                <span className="font-royal font-black text-[10px] uppercase tracking-wider text-[#38BDF8] mr-1.5">
                  Passif ·
                </span>
                Vitesse d&apos;attaque ×
                {inspectedDef.behaviors.allyAuraAttackSpeed.multiplierPerAlly} par allié à portée d&apos;attaque.
              </p>
            </div>
          )}

          {inspectedDef.ultimate && (
            <div className="rounded-lg bg-[#0A1628]/95 border border-[#0AC8B9]/45 px-2.5 py-1.5 space-y-0.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-royal font-black text-[10px] uppercase tracking-wider text-[#0AC8B9]">
                  Ultime · {inspectedDef.ultimate.name}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-[#0A323C] border border-[#0AC8B9]/60 font-royal font-bold text-[8.5px] uppercase text-[#CDFAFA]">
                  {inspectedDef.ultimate.shortLabel}
                </span>
              </div>
              <p className="text-[11px] leading-snug text-[#E2D9C5]">
                {inspectedDef.ultimate.description}
              </p>
            </div>
          )}

          {/* Sélecteur d'apparence compact (affiché uniquement si le champion possède des skins) */}
          {inspectedVisibleSkins.length > 0 && (
            <div className="rounded-lg bg-[#091428]/90 border border-[#C8AA6E]/45 px-2.5 py-2 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-royal font-black text-[10px] uppercase tracking-wider text-[#C8AA6E]">
                  Apparence
                </span>
                {onOpenShop &&
                  inspectedVisibleSkins.some(
                    (s) => !ownedSkinSet.has(s.id) && s.acquisition === 'shop'
                  ) && (
                    <button
                      type="button"
                      onClick={() => {
                        audioEngine.playUiClick();
                        onOpenShop();
                      }}
                      className="font-royal font-bold text-[9.5px] uppercase text-[#0AC8B9] hover:underline cursor-pointer"
                    >
                      Voir en Boutique →
                    </button>
                  )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={!onEquipSkin || equippingSkinId !== null || inspectedEquippedSkinId === null}
                  onClick={() => void handleSelectSkin(inspectedDef.id, null)}
                  className={[
                    'px-2 py-1 rounded-md font-royal font-bold text-[10px] uppercase transition cursor-pointer disabled:cursor-default',
                    inspectedEquippedSkinId === null
                      ? 'royal-gold-btn'
                      : 'royal-stone-bar text-[#F0E6D2] hover:border-[#C8AA6E]',
                  ].join(' ')}
                >
                  Classique
                </button>

                {inspectedVisibleSkins.map((skin) => {
                  const owned = ownedSkinSet.has(skin.id);
                  const isActive = inspectedEquippedSkinId === skin.id;
                  const canGoShop = skin.acquisition === 'shop' && Boolean(onOpenShop);
                  return (
                    <button
                      key={skin.id}
                      type="button"
                      disabled={
                        equippingSkinId !== null ||
                        (owned ? !onEquipSkin || isActive : !canGoShop)
                      }
                      onClick={() => {
                        if (owned) {
                          void handleSelectSkin(inspectedDef.id, skin.id);
                        } else if (canGoShop && onOpenShop) {
                          audioEngine.playUiClick();
                          onOpenShop();
                        }
                      }}
                      title={
                        owned
                          ? skin.description
                          : skin.unlockHint ??
                            (skin.acquisition === 'shop'
                              ? `${skin.name} — Débloquable en boutique`
                              : `${skin.name} — Apparence verrouillée`)
                      }
                      className={[
                        'px-2 py-1 rounded-md font-royal font-bold text-[10px] uppercase transition cursor-pointer inline-flex items-center gap-1 disabled:opacity-65 disabled:cursor-default',
                        isActive
                          ? 'royal-blue-btn border-[#0AC8B9]'
                          : owned
                            ? 'royal-stone-bar text-[#F0E6D2] hover:border-[#C8AA6E]'
                            : 'royal-stone-bar text-[#A09B8C] opacity-80 hover:text-[#FAF0D7]',
                      ].join(' ')}
                    >
                      <span>{skin.shortLabel}</span>
                      {!owned && <span className="text-[9px]">🔒</span>}
                    </button>
                  );
                })}
              </div>
              {inspectedVisibleSkins
                .filter((s) => !ownedSkinSet.has(s.id) && s.acquisition === 'pve_boss' && s.unlockHint)
                .map((s) => (
                  <p key={`${s.id}-hint`} className="text-[10px] text-[#67E8F9] leading-snug">
                    🔒 {s.unlockHint}
                  </p>
                ))}

              {skinError && (
                <div className="text-[10.5px] font-semibold text-[#FB7185]">
                  {skinError}
                </div>
              )}
            </div>
          )}

          {/* Barre d'amélioration & Équipement */}
          {hasProgression && !isInspectedOwned && (
            <div className="rounded-lg bg-[#091428]/95 border border-[#94A3B8]/40 px-3 py-2 text-xs text-[#CBD5E1] flex items-center justify-between gap-2">
              <span>
                Déblocable via :{' '}
                <strong className="text-[#FAF0D7]">
                  {UNLOCK_ARENA_LABELS[inspectedDef.unlockArenaId] ?? 'Coffres'}
                </strong>
              </span>
              <span className="font-royal font-bold text-[10px] uppercase text-[#94A3B8] shrink-0">
                Verrouillé
              </span>
            </div>
          )}

          {upgradeError && (
            <div className="rounded-lg bg-[#4C0519]/90 border border-[#FB7185]/60 px-2.5 py-1.5 text-[11px] font-semibold text-[#FFE4E6]">
              {upgradeError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-2">
            {isInspectedOwned && hasProgression && inspectedCardState && (
              inspectedUpgradeCost ? (
                <button
                  type="button"
                  disabled={!inspectedCanUpgrade || upgradingId !== null}
                  onClick={() => void handleUpgrade(inspectedDef.id)}
                  className={[
                    'w-full px-3 py-2 rounded-lg inline-flex items-center justify-center gap-1.5 font-royal font-black text-xs uppercase cursor-pointer',
                    inspectedCanUpgrade ? 'royal-gold-btn' : 'royal-stone-bar text-[#A09B8C]',
                  ].join(' ')}
                >
                  <span>
                    {upgradingId === inspectedDef.id
                      ? 'Amélioration…'
                      : `Améliorer N.${inspectedLevel + 1}`}
                  </span>
                  <RoyalGoldIcon className="w-3.5 h-3.5 shrink-0" />
                  <span className="tabular-nums">{inspectedUpgradeCost.royalGold}</span>
                  <span className="text-[9.5px] opacity-80 tabular-nums">
                    (+{inspectedUpgradeCost.xpGain} XP)
                  </span>
                </button>
              ) : (
                <div className="w-full px-2.5 py-1.5 rounded-lg royal-stone-bar font-royal font-black text-[10px] uppercase text-[#FACC15] text-center">
                  Niveau Maximum
                </div>
              )
            )}

            {isInspectedOwned && (
              isInspectedEquipped ? (
                <button
                  type="button"
                  onClick={() => handleRemoveCard(inspectedDef.id)}
                  className="w-full px-3 py-2 rounded-lg royal-stone-bar font-royal font-bold text-xs uppercase text-[#F0E6D2] cursor-pointer text-center"
                >
                  Retirer du Deck
                </button>
              ) : currentDeck.length < DECK_SIZE ? (
                <button
                  type="button"
                  onClick={() => handleAddOrInitiateSwap(inspectedDef.id)}
                  className="w-full px-3 py-2 rounded-lg royal-gold-btn font-royal font-black text-xs uppercase cursor-pointer text-center"
                >
                  Ajouter au Deck
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleAddOrInitiateSwap(inspectedDef.id)}
                  className="w-full px-3 py-2 rounded-lg royal-blue-btn font-royal font-bold text-xs uppercase cursor-pointer text-center"
                >
                  {pendingSwapCardId === inspectedDef.id
                    ? 'Annuler le remplacement'
                    : 'Remplacer une carte'}
                </button>
              )
            )}
          </div>
        </div>
      )}

      {/* Collection des champions possédés */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <span className="font-royal font-black text-xs uppercase tracking-wider text-[#C8AA6E]">
            {hasProgression
              ? `Possédés (${ownedChars.length}/${allChars.length})`
              : `Combattants (${allChars.length})`}
          </span>
          <span className="text-[11px] font-medium text-[#A09B8C] truncate">
            {currentDeck.length < DECK_SIZE
              ? 'Touche une carte pour l’ajouter'
              : 'Touche pour inspecter / remplacer'}
          </span>
        </div>

        {/* Barre de tri compacte */}
        <div className="flex items-center justify-between gap-1.5 rounded-xl bg-[#071122]/85 border border-[#785A28]/50 p-1.5">
          <div className="flex flex-wrap items-center gap-1 min-w-0">
            {CARD_SORT_OPTIONS.map((opt) => {
              if (opt.key === 'upgradable' && !hasProgression) return null;
              const active = sortPref.key === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => handleSelectSortKey(opt.key)}
                  className={[
                    'px-2 py-1 rounded-md font-royal font-bold text-[9.5px] uppercase transition cursor-pointer',
                    active
                      ? 'royal-gold-btn'
                      : 'royal-stone-bar text-[#C8AA6E] hover:text-[#FAF0D7]',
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
            className="px-2 py-1 rounded-md royal-stone-bar font-royal font-black text-[10px] text-[#0AC8B9] hover:text-[#FAF0D7] shrink-0 cursor-pointer"
          >
            {sortPref.dir === 'asc' ? '↑' : '↓'}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {ownedChars.map((char, idx) => renderCollectionCard(char, false, idx))}
        </div>
      </div>

      {/* Champions à débloquer */}
      {lockedChars.length > 0 && (
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <span className="font-royal font-black text-xs uppercase tracking-wider text-[#94A3B8]">
              À débloquer ({lockedChars.length})
            </span>
            <span className="text-[11px] font-medium text-[#A09B8C] truncate">
              Trouvables dans les coffres
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {lockedChars.map((char, idx) => renderCollectionCard(char, true, idx))}
          </div>
        </div>
      )}
    </div>
  );

  if (mode === 'inline') {
    return workshopBody;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#040914]/90 backdrop-blur-sm p-0 sm:p-4 hex-backdrop-in">
      <div className="w-full max-w-md h-full sm:h-auto sm:max-h-[92vh] royal-wood-panel sm:rounded-2xl flex flex-col overflow-hidden hex-modal-in">
        <header className="shrink-0 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2.5 border-b border-[#785A28]/60 bg-[#060D1A]/90 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              audioEngine.playUiClose();
              onClose?.();
            }}
            className="px-2.5 py-1.5 rounded-lg royal-stone-bar font-royal font-bold text-[11px] uppercase text-[#F0E6D2] cursor-pointer shrink-0"
          >
            ← Retour
          </button>

          <div className="royal-blue-btn rounded-lg px-3 py-1 text-center min-w-0">
            <h2 className="font-royal font-black text-xs sm:text-sm uppercase tracking-wider text-[#CDFAFA] truncate">
              Atelier de Deck
            </h2>
          </div>

          <div
            title="Coût moyen en pièces de bronze"
            className="px-2.5 py-1 rounded-lg royal-stone-bar flex items-center gap-1 font-royal font-black text-xs text-[#C8AA6E] shrink-0"
          >
            <BronzeCoinIcon className="w-3.5 h-3.5" />
            <span className="tabular-nums">{avgCost.toFixed(1)}</span>
          </div>
        </header>

        <div className="flex-1 min-h-0 overflow-y-auto px-3 py-3">
          {workshopBody}
        </div>

        <footer className="shrink-0 px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-[#785A28]/60 bg-[#060D1A]/95 space-y-2">
          {missingCount > 0 && (
            <div className="royal-crimson-banner rounded-lg px-3 py-1.5 text-center text-xs font-bold text-[#FFE4E6]">
              Ajoute encore {missingCount} carte{missingCount > 1 ? 's' : ''} pour compléter ce deck ({currentDeck.length}/{DECK_SIZE}).
            </div>
          )}

          <button
            type="button"
            disabled={!allValid}
            onClick={() => {
              audioEngine.playUiConfirm();
              onSave(draftDecks, slotIndex);
            }}
            className="w-full py-2.5 px-4 rounded-xl royal-gold-btn font-royal font-black text-sm uppercase tracking-wider cursor-pointer"
          >
            Valider le Deck
          </button>
        </footer>
      </div>
    </div>
  );
}
