import { useEffect, useRef, useState } from 'react';
import {
  DECK_SIZE,
  DEFAULT_DECK_IDS,
  getAllCharacters,
  getAverageDeckCost,
  getCharacterDef,
  isValidDeck,
  sanitizeDeck,
  type CharacterDef,
} from '@slop-royale/shared';
import type { DeckSyncStatus } from '../context/ProfileContext';
import { BronzeCoinIcon } from './BronzeCoinIcon';
import { CardPortrait } from './CardPortrait';

interface DeckWorkshopProps {
  decks: string[][];
  activeIndex: number;
  mode: 'inline' | 'modal';
  onSave: (nextDecks: string[][], nextActiveIndex: number) => void;
  onClose?: () => void;
  syncStatus?: DeckSyncStatus;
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

function getDps(def: CharacterDef): number {
  return def.stats.attackInterval > 0
    ? Math.round(def.stats.damage / def.stats.attackInterval)
    : 0;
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
}: DeckWorkshopProps) {
  const allChars = getAllCharacters();
  const [draftDecks, setDraftDecks] = useState<string[][]>(() =>
    decks.map((d) => [...d])
  );
  const [slotIndex, setSlotIndex] = useState<number>(activeIndex);
  const [inspectedId, setInspectedId] = useState<string>(
    () => decks[activeIndex]?.[0] ?? allChars[0]?.id ?? ''
  );
  const [pendingSwapCardId, setPendingSwapCardId] = useState<string | null>(null);
  const lastSavedKeyRef = useRef<string>(
    JSON.stringify({ decks, activeIndex })
  );

  // Sync external deck changes (e.g. account login/logout) in inline mode without looping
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
  const currentValid = isValidDeck(currentDeck);
  const allValid = draftDecks.every((d) => isValidDeck(d));
  const avgCost = getAverageDeckCost(currentDeck);

  const inspectedDef: CharacterDef | undefined =
    allChars.find((c) => c.id === inspectedId) ?? allChars[0];
  const isInspectedEquipped = inspectedDef
    ? currentDeck.includes(inspectedDef.id)
    : false;

  const commitIfInline = (nextDecks: string[][], nextSlot: number) => {
    if (mode !== 'inline') return;
    if (!nextDecks.every((d) => isValidDeck(d))) return;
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
    const pool = allChars.map((c) => c.id);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = pool[i]!;
      pool[i] = pool[j]!;
      pool[j] = tmp;
    }
    const next = sanitizeDeck(pool.slice(0, DECK_SIZE));
    updateCurrentDeck(() => next);
    if (next[0]) setInspectedId(next[0]);
  };

  const handleDefaultDeck = () => {
    setPendingSwapCardId(null);
    const next = sanitizeDeck(DEFAULT_DECK_IDS);
    updateCurrentDeck(() => next);
    if (next[0]) setInspectedId(next[0]);
  };

  const missingCount = Math.max(0, DECK_SIZE - currentDeck.length);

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
                    cardArt={def.visuals.cardArt}
                    alt={def.name}
                    badge={def.visuals.placeholder.badge}
                    sizes="88px"
                  />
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
                onClick={() => setPendingSwapCardId(null)}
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
      {inspectedDef && (
        <div className="royal-parchment rounded-xl p-3 space-y-2.5">
          <div className="flex items-center gap-3">
            <div className="w-[82px] h-[82px] shrink-0 rounded-lg overflow-hidden border border-[#C8AA6E]/70 bg-[#060D1A] shadow">
              <CardPortrait
                cardArt={inspectedDef.visuals.cardArt}
                alt={inspectedDef.name}
                badge={inspectedDef.visuals.placeholder.badge}
                sizes="96px"
                fallbackClassName="text-sm"
              />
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
                  {inspectedDef.targeting.layer === 'air'
                    ? 'Aérien (Vol)'
                    : 'Terrestre (Sol)'}
                </span>
                <span className="px-1.5 py-0.5 rounded border bg-[#112038] border-[#785A28]/70 font-royal font-bold text-[9px] uppercase leading-none text-[#F0E6D2]">
                  Cibles : {formatTargetsLabel(inspectedDef)}
                </span>
                {inspectedDef.behaviors?.multiTargetCount &&
                  inspectedDef.behaviors.multiTargetCount > 1 && (
                    <span className="px-1.5 py-0.5 rounded border bg-[#064E3B]/85 border-[#34D399]/70 font-royal font-bold text-[9px] uppercase leading-none text-[#A7F3D0]">
                      ×{inspectedDef.behaviors.multiTargetCount} Cibles
                    </span>
                  )}
                {inspectedDef.behaviors?.splashRadius && (
                  <span className="px-1.5 py-0.5 rounded border bg-[#4C0519]/80 border-[#C8AA6E]/70 font-royal font-bold text-[9px] uppercase leading-none text-[#FDE68A]">
                    Zone {inspectedDef.behaviors.splashRadius}px
                  </span>
                )}
                {inspectedDef.behaviors?.healAmount && (
                  <span className="px-1.5 py-0.5 rounded border bg-[#064E3B]/85 border-[#34D399]/70 font-royal font-bold text-[9px] uppercase leading-none text-[#A7F3D0]">
                    Soin {inspectedDef.behaviors.healAmount}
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
                {inspectedDef.stats.hp}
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
                {inspectedDef.stats.damage}
              </div>
              <div className="text-[10px] font-medium text-[#A09B8C] leading-tight">
                {inspectedDef.behaviors?.healAmount
                  ? `Soin ${inspectedDef.behaviors.healAmount}`
                  : inspectedDef.behaviors?.splashRadius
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
                {getDps(inspectedDef)} /s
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

          <div className="flex justify-end">
            {isInspectedEquipped ? (
              <button
                type="button"
                onClick={() => handleRemoveCard(inspectedDef.id)}
                className="px-3 py-1.5 rounded-lg royal-stone-bar font-royal font-bold text-xs uppercase text-[#F0E6D2] cursor-pointer"
              >
                Retirer du Deck
              </button>
            ) : currentDeck.length < DECK_SIZE ? (
              <button
                type="button"
                onClick={() => handleAddOrInitiateSwap(inspectedDef.id)}
                className="px-3 py-1.5 rounded-lg royal-gold-btn font-royal font-black text-xs uppercase cursor-pointer"
              >
                Ajouter au Deck
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleAddOrInitiateSwap(inspectedDef.id)}
                className="px-3 py-1.5 rounded-lg royal-blue-btn font-royal font-bold text-xs uppercase cursor-pointer"
              >
                {pendingSwapCardId === inspectedDef.id
                  ? 'Annuler le remplacement'
                  : 'Remplacer une carte'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Collection complète des combattants avec stats visibles */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <span className="font-royal font-black text-xs uppercase tracking-wider text-[#C8AA6E]">
            Combattants ({allChars.length})
          </span>
          <span className="text-[11px] font-medium text-[#A09B8C] truncate">
            {currentDeck.length < DECK_SIZE
              ? 'Touche une carte pour l’ajouter'
              : 'Touche une carte pour inspecter / remplacer'}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {allChars.map((char) => {
            const equipped = currentDeck.includes(char.id);
            const isInspected = inspectedDef?.id === char.id;
            const isSwapSource = pendingSwapCardId === char.id;

            return (
              <button
                key={char.id}
                type="button"
                onClick={() => {
                  setInspectedId(char.id);
                  if (equipped) {
                    setPendingSwapCardId(null);
                  } else {
                    handleAddOrInitiateSwap(char.id);
                  }
                }}
                className={[
                  'relative flex flex-col gap-1.5 rounded-xl p-2 text-left cursor-pointer transition-transform min-w-0',
                  isSwapSource || isInspected
                    ? 'royal-card-frame-selected -translate-y-0.5'
                    : 'royal-card-frame hover:border-[#C8AA6E]',
                  equipped ? 'opacity-95' : '',
                ].join(' ')}
              >
                {equipped && (
                  <span
                    title="Dans le deck"
                    className="absolute -top-1.5 left-1 z-20 w-5 h-5 rounded-full bg-[#0A323C] border border-[#0AC8B9] text-[#CDFAFA] font-royal font-black text-[10px] flex items-center justify-center shadow"
                  >
                    ✓
                  </span>
                )}

                <span className="absolute -top-1.5 right-1 z-20 px-1.5 h-5 rounded-full flex items-center justify-center gap-0.5 royal-bronze-seal font-royal font-black text-[10px] leading-none">
                  <span>{char.cost}</span>
                  <BronzeCoinIcon className="w-2.5 h-2.5" />
                </span>

                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-12 h-12 shrink-0 rounded-md overflow-hidden border border-[#785A28]/70 bg-[#060D1A]">
                    <CardPortrait
                      cardArt={char.visuals.cardArt}
                      alt={char.name}
                      badge={char.visuals.placeholder.badge}
                      sizes="56px"
                    />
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
                      {char.ultimate && (
                        <span className="px-1 py-[1px] rounded bg-[#422006] border border-[#EAB308]/70 font-royal font-bold text-[8px] uppercase text-[#FEF08A] shrink-0">
                          Ult
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] font-semibold text-[#C8AA6E] truncate">
                      {char.roleTag}
                    </div>
                  </div>
                </div>

                <div className="w-full rounded-md bg-[#060D1A]/85 border border-[#785A28]/50 px-1.5 py-1 grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10px] text-[#F0E6D2]">
                  <div className="flex items-center justify-between gap-1 min-w-0">
                    <span className="font-royal font-bold text-[8.5px] uppercase text-[#A09B8C]">
                      PV
                    </span>
                    <span className="font-royal font-black tabular-nums">
                      {char.stats.hp}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-1 min-w-0">
                    <span className="font-royal font-bold text-[8.5px] uppercase text-[#A09B8C]">
                      Dég.
                    </span>
                    <span className="font-royal font-black text-[#C8AA6E] tabular-nums">
                      {char.stats.damage}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-1 min-w-0">
                    <span className="font-royal font-bold text-[8.5px] uppercase text-[#A09B8C]">
                      Dist.
                    </span>
                    <span className="font-royal font-black text-[#0AC8B9] truncate">
                      {formatRangeLabel(char.stats.range)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-1 min-w-0">
                    <span className="font-royal font-bold text-[8.5px] uppercase text-[#A09B8C]">
                      Vit.
                    </span>
                    <span className="font-royal font-black truncate">
                      {formatSpeedLabel(char.stats.moveSpeed)}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );

  if (mode === 'inline') {
    return workshopBody;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#040914]/90 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full max-w-md h-full sm:h-auto sm:max-h-[92vh] royal-wood-panel sm:rounded-2xl flex flex-col overflow-hidden hex-modal-in">
        <header className="shrink-0 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2.5 border-b border-[#785A28]/60 bg-[#060D1A]/90 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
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
            onClick={() => onSave(draftDecks, slotIndex)}
            className="w-full py-2.5 px-4 rounded-xl royal-gold-btn hex-shimmer font-royal font-black text-sm uppercase tracking-wider cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Valider le Deck
          </button>
        </footer>
      </div>
    </div>
  );
}
