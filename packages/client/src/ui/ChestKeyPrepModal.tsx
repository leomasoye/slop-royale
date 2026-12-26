import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CHEST_TIER_LABELS,
  INVENTORY_ITEM_REGISTRY,
  formatChestSourceLabel,
  getCharacterDef,
  resolveCardPortraitArt,
  toKeyCounts,
  type ChestOpenOptions,
  type ChestTier,
  type PlayerCardState,
  type PlayerInventoryItem,
} from '@slop-royale/shared';
import { audioEngine } from '../audio/AudioEngine';
import { CardPortrait } from './CardPortrait';
import { ChestIcon, KeyIcon } from './CurrencyIcons';
import { MenuIcon } from './MobileMenuPrimitives';

interface ChestKeyPrepModalProps {
  tier: ChestTier;
  source: string;
  inventory: readonly PlayerInventoryItem[];
  ownedCards: readonly PlayerCardState[];
  equippedSkins?: Record<string, string>;
  busy?: boolean;
  onConfirm: (options: ChestOpenOptions) => void;
  onClose: () => void;
}

export function ChestKeyPrepModal({
  tier,
  source,
  inventory,
  ownedCards,
  equippedSkins,
  busy = false,
  onConfirm,
  onClose,
}: ChestKeyPrepModalProps) {
  const keyCounts = useMemo(() => toKeyCounts(inventory), [inventory]);
  const isCrystal = tier === 'crystal';

  const [useUpgradeKey, setUseUpgradeKey] = useState(false);
  const [useChoiceKey, setUseChoiceKey] = useState(false);
  const [chosenCardId, setChosenCardId] = useState<string | null>(null);

  const sortedOwnedCards = useMemo(() => {
    return [...ownedCards].sort((a, b) => {
      const na = getCharacterDef(a.cardId).name;
      const nb = getCharacterDef(b.cardId).name;
      return na.localeCompare(nb, 'fr');
    });
  }, [ownedCards]);

  const canConfirmCrystal = keyCounts.crystal_key >= 1;
  const canConfirmStandard = !useChoiceKey || Boolean(chosenCardId);
  const activeKeyCount = (useUpgradeKey ? 1 : 0) + (useChoiceKey && chosenCardId ? 1 : 0);

  const handleToggleUpgrade = () => {
    if (keyCounts.upgrade_key < 1) return;
    audioEngine.playKeyUse();
    setUseUpgradeKey((prev) => !prev);
  };

  const handleToggleChoice = () => {
    if (keyCounts.choice_key < 1 || sortedOwnedCards.length === 0) return;
    audioEngine.playKeyUse();
    setUseChoiceKey((prev) => {
      const next = !prev;
      if (!next) setChosenCardId(null);
      return next;
    });
  };

  const handleConfirm = () => {
    if (busy) return;
    if (isCrystal) {
      if (!canConfirmCrystal) return;
      audioEngine.playKeyUse();
      onConfirm({});
      return;
    }
    if (!canConfirmStandard) return;
    const opts: ChestOpenOptions = {};
    if (useUpgradeKey) opts.useUpgradeKey = true;
    if (useChoiceKey && chosenCardId) opts.chosenCardId = chosenCardId;
    if (opts.useUpgradeKey || opts.chosenCardId) {
      audioEngine.playKeyUse();
    } else {
      audioEngine.playUiClick();
    }
    onConfirm(opts);
  };

  const content = (
    <div
      className="fixed inset-0 z-[64] flex items-center justify-center bg-[#040914]/90 backdrop-blur-sm p-4 hex-backdrop-in"
      role="dialog"
      aria-modal="true"
      aria-label={isCrystal ? 'Sceau du Coffre de Cristal' : 'Préparer l’ouverture'}
      onClick={() => {
        if (!busy) {
          audioEngine.playUiClose();
          onClose();
        }
      }}
    >
      <div
        className={[
          'w-full max-w-sm max-h-[calc(var(--app-height,100svh)-24px)] overflow-y-auto royal-wood-panel rounded-2xl p-4 space-y-3.5 hex-modal-in',
          isCrystal
            ? 'border-[#22D3EE]/85 shadow-[0_0_28px_rgba(34,211,238,0.28)]'
            : '',
        ].join(' ')}
        onClick={(e) => e.stopPropagation()}
      >
        {/* En-tête */}
        <div className="flex items-center gap-3">
          <ChestIcon tier={tier} className="w-14 h-14 shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-royal font-bold uppercase tracking-wider text-[#0AC8B9] truncate">
              {formatChestSourceLabel(source)}
            </div>
            <h2
              className={[
                'font-royal font-black text-base uppercase tracking-wide truncate',
                isCrystal ? 'text-[#A5F3FC]' : 'text-[#FAF0D7]',
              ].join(' ')}
            >
              {CHEST_TIER_LABELS[tier]}
            </h2>
            <p className="text-[11px] text-[#cbd5e1] leading-snug">
              {isCrystal
                ? 'Sceau cristallin : une Clé de Cristal est requise.'
                : 'Utilise tes clés pour booster ou cibler ton butin.'}
            </p>
          </div>
        </div>

        {/* Mode Coffre de Cristal */}
        {isCrystal ? (
          <div className="space-y-3">
            <div
              className={[
                'mobile-bevel-panel p-3.5 flex items-center justify-center gap-4 border',
                canConfirmCrystal
                  ? 'border-[#22D3EE]/70 bg-[#0b2638]/90'
                  : 'border-[#FB7185]/60 bg-[#231124]/90',
              ].join(' ')}
            >
              <ChestIcon tier="crystal" className="w-14 h-14 shrink-0" />
              <span className="font-royal font-black text-xl text-[#f7d18a]">+</span>
              <div className="relative">
                <KeyIcon
                  itemId="crystal_key"
                  className={[
                    'w-14 h-14 shrink-0',
                    canConfirmCrystal ? '' : 'opacity-45 grayscale',
                  ].join(' ')}
                />
                <span
                  className={[
                    'absolute -bottom-1 -right-1 px-1.5 py-0.5 rounded font-royal font-black text-[10px] border tabular-nums',
                    canConfirmCrystal
                      ? 'bg-[#083344] border-[#22D3EE] text-[#ECFEFF]'
                      : 'bg-[#4C0519] border-[#FB7185] text-[#FFE4E6]',
                  ].join(' ')}
                >
                  {keyCounts.crystal_key}/1
                </span>
              </div>
            </div>

            <div className="mobile-bevel-panel p-2.5 text-xs text-[#e2e8f0] leading-relaxed">
              {canConfirmCrystal
                ? '1 Clé de Cristal sera consommée pour desceller ce coffre et révéler une apparence garantie.'
                : 'Tu ne possèdes pas encore de Clé de Cristal. Continue d’ouvrir des coffres standards pour avoir une chance d’en trouver une.'}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  audioEngine.playUiClose();
                  onClose();
                }}
                className="flex-1 min-h-[42px] px-3 rounded-xl royal-stone-bar font-royal font-bold text-xs uppercase text-[#F0E6D2] cursor-pointer"
              >
                Fermer
              </button>
              {canConfirmCrystal && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleConfirm}
                  className="flex-[1.5] min-h-[42px] px-4 rounded-xl royal-gold-btn font-royal font-black text-xs uppercase inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <KeyIcon itemId="crystal_key" className="w-4 h-4 shrink-0" />
                  <span>{busy ? 'Ouverture…' : 'Briser le sceau'}</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          /* Mode Coffre standard avec Clé d'Amélioration & Clé de Choix */
          <div className="space-y-2.5">
            {/* Clé d'Amélioration */}
            <button
              type="button"
              disabled={keyCounts.upgrade_key < 1 || busy}
              onClick={handleToggleUpgrade}
              className={[
                'w-full mobile-bevel-panel p-2.5 flex items-center gap-2.5 text-left transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed border',
                useUpgradeKey
                  ? 'border-[#FACC15] bg-[#2D2207]/90 shadow-[0_0_16px_rgba(250,204,21,0.22)]'
                  : 'border-[#61543f]/70',
              ].join(' ')}
            >
              <KeyIcon itemId="upgrade_key" className="w-10 h-10 shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="font-royal font-black text-xs uppercase text-[#FAF0D7] truncate">
                    {INVENTORY_ITEM_REGISTRY.upgrade_key.name}
                  </span>
                  <span className="px-1.5 py-0.2 rounded bg-[#091522] border border-[#FACC15]/60 font-royal font-black text-[9.5px] text-[#FACC15] tabular-nums shrink-0">
                    ×{keyCounts.upgrade_key}
                  </span>
                </div>
                <div className="text-[11px] text-[#f7d18a] leading-snug">
                  {INVENTORY_ITEM_REGISTRY.upgrade_key.shortEffect}
                </div>
              </div>
              <span
                className={[
                  'size-6 rounded-md border flex items-center justify-center shrink-0',
                  useUpgradeKey
                    ? 'bg-[#FACC15] border-[#FFFBEB] text-[#3B1D04]'
                    : 'bg-[#091522] border-[#61543f] text-transparent',
                ].join(' ')}
              >
                <MenuIcon name="check" size={14} />
              </span>
            </button>

            {/* Clé de Choix */}
            <button
              type="button"
              disabled={keyCounts.choice_key < 1 || sortedOwnedCards.length === 0 || busy}
              onClick={handleToggleChoice}
              className={[
                'w-full mobile-bevel-panel p-2.5 flex items-center gap-2.5 text-left transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed border',
                useChoiceKey
                  ? 'border-[#34D399] bg-[#082E3A]/90 shadow-[0_0_16px_rgba(52,211,153,0.22)]'
                  : 'border-[#61543f]/70',
              ].join(' ')}
            >
              <KeyIcon itemId="choice_key" className="w-10 h-10 shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="font-royal font-black text-xs uppercase text-[#FAF0D7] truncate">
                    {INVENTORY_ITEM_REGISTRY.choice_key.name}
                  </span>
                  <span className="px-1.5 py-0.2 rounded bg-[#091522] border border-[#34D399]/60 font-royal font-black text-[9.5px] text-[#6EE7B7] tabular-nums shrink-0">
                    ×{keyCounts.choice_key}
                  </span>
                </div>
                <div className="text-[11px] text-[#76e8c6] leading-snug">
                  {INVENTORY_ITEM_REGISTRY.choice_key.shortEffect}
                </div>
              </div>
              <span
                className={[
                  'size-6 rounded-md border flex items-center justify-center shrink-0',
                  useChoiceKey
                    ? 'bg-[#34D399] border-[#ECFDF5] text-[#052E16]'
                    : 'bg-[#091522] border-[#61543f] text-transparent',
                ].join(' ')}
              >
                <MenuIcon name="check" size={14} />
              </span>
            </button>

            {/* Sélecteur de troupe débloquée quand Clé de Choix active */}
            {useChoiceKey && (
              <div className="mobile-bevel-panel p-2.5 space-y-2 border border-[#34D399]/55">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-royal font-black text-[10px] uppercase tracking-wider text-[#6EE7B7]">
                    Choisis ton champion garanti
                  </span>
                  {chosenCardId && (
                    <span className="font-royal font-bold text-[10px] text-[#fff5dd] truncate">
                      {getCharacterDef(chosenCardId).name}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-4 gap-1.5 max-h-[180px] overflow-y-auto pr-0.5">
                  {sortedOwnedCards.map((card) => {
                    const def = getCharacterDef(card.cardId);
                    const selected = chosenCardId === card.cardId;
                    return (
                      <button
                        key={card.cardId}
                        type="button"
                        onClick={() => {
                          audioEngine.playUiClick();
                          setChosenCardId(card.cardId);
                        }}
                        className={[
                          'relative rounded-lg p-1 flex flex-col items-center gap-0.5 border transition cursor-pointer',
                          selected
                            ? 'bg-[#0A323C] border-[#34D399] shadow-[0_0_10px_rgba(52,211,153,0.35)]'
                            : 'bg-[#07121e] border-[#61543f]/65 hover:border-[#C8AA6E]',
                        ].join(' ')}
                      >
                        <div className="relative w-full aspect-square rounded overflow-hidden bg-[#060D1A]">
                          <CardPortrait
                            cardArt={resolveCardPortraitArt(card.cardId, equippedSkins)}
                            alt={def.name}
                            badge={def.visuals.placeholder.badge}
                            sizes="64px"
                          />
                          <span className="absolute bottom-0 right-0 px-1 rounded-tl bg-[#091522]/95 font-royal font-black text-[8px] text-[#fff5dd] leading-tight">
                            N.{card.level}
                          </span>
                        </div>
                        <span className="font-royal font-bold text-[8.5px] uppercase text-[#FAF0D7] truncate w-full text-center">
                          {def.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  audioEngine.playUiClose();
                  onClose();
                }}
                className="px-3.5 min-h-[42px] rounded-xl royal-stone-bar font-royal font-bold text-xs uppercase text-[#F0E6D2] cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={busy || !canConfirmStandard}
                onClick={handleConfirm}
                className="flex-1 min-h-[42px] px-4 rounded-xl royal-gold-btn font-royal font-black text-xs uppercase cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed"
              >
                {busy
                  ? 'Ouverture…'
                  : activeKeyCount > 0
                    ? `Ouvrir (${activeKeyCount} clé${activeKeyCount > 1 ? 's' : ''})`
                    : 'Ouvrir sans clé'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(content, document.body);
  }
  return content;
}
