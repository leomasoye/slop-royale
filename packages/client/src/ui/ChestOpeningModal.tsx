import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CHEST_TIER_LABELS,
  INVENTORY_ITEM_REGISTRY,
  formatChestSourceLabel,
  getCharacterDef,
  getSkinDef,
  type ChestOpenReward,
  type KeyItemId,
} from '@slop-royale/shared';
import { audioEngine } from '../audio/AudioEngine';
import { CardPortrait } from './CardPortrait';
import {
  ChestIcon,
  KeyIcon,
  RoyalGoldIcon,
  TranscendentCrystalIcon,
} from './CurrencyIcons';
import { useRewardFeedback } from './RewardFeedbackProvider';

interface ChestOpeningModalProps {
  reward: ChestOpenReward;
  onClaim?: () => Promise<void>;
  onClose: () => void;
}

type RevealItem =
  | { kind: 'gold'; amount: number }
  | { kind: 'crystals'; amount: number }
  | {
      kind: 'card';
      cardId: string;
      copies: number;
      isNewUnlock: boolean;
      isChosen: boolean;
      totalCopies: number;
      level: number;
    }
  | { kind: 'xp'; amount: number }
  | {
      kind: 'skin';
      skinId: string;
      characterId: string;
      isDuplicate: boolean;
    }
  | {
      kind: 'key';
      itemId: KeyItemId;
      quantity: number;
    };

export function ChestOpeningModal({ reward, onClaim, onClose }: ChestOpeningModalProps) {
  const { triggerRewardFly, triggerCelebrationBurst } = useRewardFeedback();
  const items = useMemo<RevealItem[]>(() => {
    const list: RevealItem[] = [{ kind: 'gold', amount: reward.royalGold }];
    if (reward.transcendentCrystals > 0) {
      list.push({ kind: 'crystals', amount: reward.transcendentCrystals });
    }
    for (const card of reward.cards) {
      list.push({
        kind: 'card',
        cardId: card.cardId,
        copies: card.copies,
        isNewUnlock: card.isNewUnlock,
        isChosen: Boolean(card.isChosen),
        totalCopies: card.totalCopies,
        level: card.level,
      });
    }
    if (reward.xp > 0) {
      list.push({ kind: 'xp', amount: reward.xp });
    }
    if (reward.skin) {
      list.push({
        kind: 'skin',
        skinId: reward.skin.skinId,
        characterId: reward.skin.characterId,
        isDuplicate: reward.skin.isDuplicate,
      });
    }
    if (reward.bonusKey) {
      list.push({
        kind: 'key',
        itemId: reward.bonusKey.itemId,
        quantity: reward.bonusKey.quantity,
      });
    }
    return list;
  }, [reward]);

  // -1 = closed chest ready to burst, 0..items.length-1 = revealing item by item, items.length = summary
  const [step, setStep] = useState<number>(-1);
  const [shaking, setShaking] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);

  const isIntro = step < 0;
  const isSummary = step >= items.length;
  const currentItem = !isIntro && !isSummary ? items[step] : null;
  const remainingCount = Math.max(0, items.length - Math.max(0, step + 1));

  useEffect(() => {
    audioEngine.playChestShake();
    setShaking(true);
    const t = window.setTimeout(() => setShaking(false), 450);
    return () => window.clearTimeout(t);
  }, [reward.chestId]);

  const playSoundForItem = (item: RevealItem | undefined) => {
    if (!item) return;
    if (item.kind === 'key') {
      audioEngine.playKeyDropReveal();
      triggerCelebrationBurst(undefined, undefined, 'cyan');
    } else if (item.kind === 'card') {
      audioEngine.playChestCardReveal(item.isNewUnlock || item.isChosen);
    } else if (item.kind === 'skin') {
      audioEngine.playChestCardReveal(!item.isDuplicate);
    } else if (item.kind === 'crystals') {
      audioEngine.playChestCardReveal(true);
    } else {
      audioEngine.playUiClick();
    }
  };

  const finishAndCelebrate = async () => {
    if (claiming) return;
    setClaimError(null);
    if (onClaim) {
      setClaiming(true);
      try {
        await onClaim();
      } catch (err) {
        setClaimError(
          err instanceof Error
            ? err.message
            : 'Connexion interrompue. Réessaie de récupérer le coffre.'
        );
        setClaiming(false);
        return;
      }
      setClaiming(false);
    }
    audioEngine.playUiConfirm();
    triggerCelebrationBurst(undefined, undefined, 'gold');
    if (reward.royalGold > 0) {
      triggerRewardFly({ currency: 'gold', count: 6 });
    }
    if (reward.transcendentCrystals > 0) {
      triggerRewardFly({ currency: 'crystals', count: 4 });
    }
    onClose();
  };

  const handleAdvance = () => {
    if (claiming) return;
    if (isSummary) {
      void finishAndCelebrate();
      return;
    }

    if (isIntro) {
      audioEngine.playChestOpen(reward.tier);
      triggerCelebrationBurst(undefined, undefined, 'gold');
      setStep(0);
      playSoundForItem(items[0]);
      return;
    }

    const next = step + 1;
    setStep(next);
    if (next < items.length) {
      playSoundForItem(items[next]);
    } else {
      audioEngine.playUiConfirm();
    }
  };

  const handleRevealAll = () => {
    if (isIntro) {
      audioEngine.playChestOpen(reward.tier);
      triggerCelebrationBurst(undefined, undefined, 'gold');
    } else {
      audioEngine.playUiClick();
    }
    setStep(items.length);
  };

  const modalContent = (
    <div
      className="fixed inset-0 z-[65] flex items-center justify-center bg-[#040914]/92 backdrop-blur-sm p-4 hex-backdrop-in"
      onClick={handleAdvance}
      role="dialog"
      aria-modal="true"
      aria-label={CHEST_TIER_LABELS[reward.tier]}
    >
      <div
        className={`w-full max-w-sm max-h-[calc(var(--app-height,100svh)-24px)] overflow-y-auto royal-wood-panel rounded-2xl p-4 space-y-4 hex-modal-in relative ${
          reward.tier === 'legendary'
            ? 'border-[#FACC15] shadow-[0_0_32px_rgba(250,204,21,0.38)]'
            : ''
        }`}
        onClick={(e) => {
          e.stopPropagation();
          handleAdvance();
        }}
      >
        <div className="text-center space-y-1">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full royal-stone-bar font-royal font-bold text-[10px] uppercase text-[#0AC8B9]">
            {formatChestSourceLabel(reward.source)}
          </div>
          <h2
            className={`font-royal font-black text-lg uppercase tracking-wider ${
              reward.tier === 'legendary'
                ? 'text-[#FACC15]'
                : reward.tier === 'crystal'
                  ? 'text-[#A5F3FC]'
                  : 'text-[#FAF0D7]'
            }`}
          >
            {CHEST_TIER_LABELS[reward.tier]}
          </h2>
          {(reward.appliedKeys?.upgradeKey ||
            reward.appliedKeys?.choiceKeyCardId ||
            reward.appliedKeys?.crystalKey) && (
            <div className="flex flex-wrap items-center justify-center gap-1 pt-0.5">
              {reward.appliedKeys?.upgradeKey && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#2D2207] border border-[#FACC15]/75 font-royal font-black text-[9px] uppercase text-[#FACC15]">
                  <KeyIcon itemId="upgrade_key" className="w-3 h-3" />
                  Boosté +50 %
                </span>
              )}
              {reward.appliedKeys?.choiceKeyCardId && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#082E3A] border border-[#34D399]/75 font-royal font-black text-[9px] uppercase text-[#6EE7B7]">
                  <KeyIcon itemId="choice_key" className="w-3 h-3" />
                  Choix : {getCharacterDef(reward.appliedKeys.choiceKeyCardId).name}
                </span>
              )}
              {reward.appliedKeys?.crystalKey && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#1A1033] border border-[#22D3EE]/75 font-royal font-black text-[9px] uppercase text-[#A5F3FC]">
                  <KeyIcon itemId="crystal_key" className="w-3 h-3" />
                  Clé de Cristal
                </span>
              )}
            </div>
          )}
        </div>

        {/* Scène centrale */}
        <div className="min-h-[210px] flex flex-col items-center justify-center relative">
          {isIntro && (
            <div className="flex flex-col items-center gap-3">
              <div className={shaking ? 'chest-shake' : ''}>
                <ChestIcon tier={reward.tier} opened={false} className="w-28 h-28" />
              </div>
              <p className="font-royal font-bold text-xs uppercase tracking-wider text-[#FACC15] animate-pulse">
                Touche pour ouvrir !
              </p>
            </div>
          )}

          {currentItem && (
            <div
              key={step}
              className="w-full flex flex-col items-center gap-3 chest-card-pop"
            >
              {!isIntro && step === 0 && (
                <div
                  aria-hidden="true"
                  className="absolute inset-0 pointer-events-none rounded-full bg-[radial-gradient(circle,rgba(250,204,21,0.35)_0%,transparent_70%)] chest-burst"
                />
              )}

              {currentItem.kind === 'gold' && (
                <div className="royal-parchment rounded-2xl px-6 py-5 flex flex-col items-center gap-2 border-[#FACC15]/65">
                  <RoyalGoldIcon className="w-16 h-16" />
                  <div className="font-royal font-black text-2xl text-[#FACC15] tabular-nums">
                    +{currentItem.amount}
                  </div>
                  <div className="font-royal font-bold text-xs uppercase text-[#F0E6D2]">
                    Or Royal
                  </div>
                </div>
              )}

              {currentItem.kind === 'crystals' && (
                <div className="royal-parchment rounded-2xl px-6 py-5 flex flex-col items-center gap-2 border-[#22D3EE]/75">
                  <TranscendentCrystalIcon className="w-16 h-16" />
                  <div className="font-royal font-black text-2xl text-[#22D3EE] tabular-nums">
                    +{currentItem.amount}
                  </div>
                  <div className="font-royal font-bold text-xs uppercase text-[#CDFAFA]">
                    Cristaux Transcendants
                  </div>
                </div>
              )}

              {currentItem.kind === 'xp' && (
                <div className="royal-parchment rounded-2xl px-6 py-5 flex flex-col items-center gap-2 border-[#0AC8B9]/65">
                  <div className="w-14 h-14 rounded-full bg-[#0A323C] border-2 border-[#0AC8B9] flex items-center justify-center font-royal font-black text-lg text-[#CDFAFA]">
                    XP
                  </div>
                  <div className="font-royal font-black text-2xl text-[#0AC8B9] tabular-nums">
                    +{currentItem.amount}
                  </div>
                  <div className="font-royal font-bold text-xs uppercase text-[#F0E6D2]">
                    Expérience Commandant
                  </div>
                </div>
              )}

              {currentItem.kind === 'card' && (() => {
                const def = getCharacterDef(currentItem.cardId);
                return (
                  <div className="flex flex-col items-center gap-2">
                    <div
                      className={`relative w-32 h-40 rounded-xl p-1.5 flex flex-col justify-between royal-card-frame ${
                        currentItem.isChosen
                          ? 'border-[#34D399] shadow-[0_0_20px_rgba(52,211,153,0.32)]'
                          : ''
                      }`}
                    >
                      {currentItem.isChosen ? (
                        <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 z-20 px-2 py-0.5 rounded-full bg-[#064E3B] border border-[#34D399] font-royal font-black text-[9px] uppercase text-[#D1FAE5] whitespace-nowrap shadow">
                          Choix garanti
                        </span>
                      ) : currentItem.isNewUnlock ? (
                        <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 z-20 px-2 py-0.5 rounded-full bg-[#0A323C] border border-[#0AC8B9] font-royal font-black text-[9px] uppercase text-[#CDFAFA] whitespace-nowrap shadow">
                          Nouveau !
                        </span>
                      ) : null}
                      <div className="relative flex-1 min-h-0 rounded overflow-hidden border border-[#785A28]/70 bg-[#060D1A]">
                        <CardPortrait
                          cardArt={def.visuals.cardArt}
                          alt={def.name}
                          badge={def.visuals.placeholder.badge}
                          sizes="128px"
                        />
                      </div>
                      <div className="mt-1 rounded bg-[#091428]/95 border border-[#C8AA6E]/45 px-1.5 py-1 text-center leading-none">
                        <div className="font-royal font-black text-xs text-[#FAF0D7] uppercase truncate">
                          {def.name}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-full royal-stone-bar font-royal font-black text-xs text-[#FACC15] tabular-nums">
                        +{currentItem.copies} {currentItem.copies > 1 ? 'copies' : 'copie'}
                      </span>
                    </div>
                  </div>
                );
              })()}

              {currentItem.kind === 'skin' && (() => {
                const skin = getSkinDef(currentItem.skinId);
                const charDef = getCharacterDef(currentItem.characterId);
                const skinName = skin?.shortLabel ?? skin?.name ?? currentItem.skinId;
                return (
                  <div className="flex flex-col items-center gap-2">
                    <div className="relative w-32 h-40 rounded-xl p-1.5 flex flex-col justify-between royal-card-frame border-[#22D3EE]/80">
                      <span
                        className={`absolute -top-2.5 left-1/2 -translate-x-1/2 z-20 px-2 py-0.5 rounded-full border font-royal font-black text-[9px] uppercase whitespace-nowrap shadow ${
                          currentItem.isDuplicate
                            ? 'bg-[#1E293B] border-[#94A3B8] text-[#E2E8F0]'
                            : 'bg-[#0A323C] border-[#22D3EE] text-[#CDFAFA]'
                        }`}
                      >
                        {currentItem.isDuplicate ? 'Doublon' : 'Nouveau skin !'}
                      </span>
                      <div className="relative flex-1 min-h-0 rounded overflow-hidden border border-[#22D3EE]/60 bg-[#060D1A]">
                        <CardPortrait
                          cardArt={skin?.portraitAsset ?? charDef.visuals.cardArt}
                          alt={skin?.name ?? charDef.name}
                          badge={charDef.visuals.placeholder.badge}
                          sizes="128px"
                        />
                      </div>
                      <div className="mt-1 rounded bg-[#091428]/95 border border-[#22D3EE]/50 px-1.5 py-1 text-center leading-tight">
                        <div className="font-royal font-black text-[11px] text-[#CDFAFA] uppercase truncate">
                          {skinName}
                        </div>
                        <div className="font-royal font-bold text-[9px] text-[#C8AA6E] uppercase truncate">
                          {charDef.name}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {currentItem.kind === 'key' && (() => {
                const keyDef = INVENTORY_ITEM_REGISTRY[currentItem.itemId];
                return (
                  <div
                    className="royal-parchment rounded-2xl px-6 py-5 flex flex-col items-center gap-2"
                    style={{
                      borderColor: keyDef.borderHex,
                      boxShadow: `0 0 28px ${keyDef.accentHex}38`,
                    }}
                  >
                    <span
                      className="px-2.5 py-0.5 rounded-full font-royal font-black text-[9px] uppercase tracking-wider border"
                      style={{
                        backgroundColor: keyDef.bgHex,
                        borderColor: keyDef.accentHex,
                        color: keyDef.accentHex,
                      }}
                    >
                      Clé trouvée !
                    </span>
                    <KeyIcon itemId={currentItem.itemId} className="w-16 h-16" />
                    <div
                      className="font-royal font-black text-base uppercase text-center"
                      style={{ color: keyDef.accentHex }}
                    >
                      +{currentItem.quantity} {keyDef.name}
                    </div>
                    <div className="text-[11px] text-[#E2E8F0] text-center max-w-[220px] leading-snug">
                      {keyDef.shortEffect}
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {isSummary && (
            <div className="w-full space-y-2.5 chest-card-pop">
              <div className="flex items-center justify-center gap-3">
                <ChestIcon tier={reward.tier} opened className="w-12 h-12 shrink-0" />
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="px-2 py-1 rounded-lg royal-stone-bar inline-flex items-center gap-1 font-royal font-black text-xs text-[#FACC15] tabular-nums">
                    <RoyalGoldIcon className="w-3.5 h-3.5" />
                    +{reward.royalGold}
                  </span>
                  {reward.transcendentCrystals > 0 && (
                    <span className="px-2 py-1 rounded-lg royal-stone-bar inline-flex items-center gap-1 font-royal font-black text-xs text-[#22D3EE] tabular-nums">
                      <TranscendentCrystalIcon className="w-3.5 h-3.5" />
                      +{reward.transcendentCrystals}
                    </span>
                  )}
                  <span className="px-2 py-1 rounded-lg royal-stone-bar font-royal font-black text-xs text-[#0AC8B9] tabular-nums">
                    +{reward.xp} XP
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {reward.cards.map((c, idx) => {
                  const def = getCharacterDef(c.cardId);
                  return (
                    <div
                      key={c.cardId}
                      style={{ ['--stagger-delay' as string]: `${Math.min(idx, 8) * 40}ms` }}
                      className="rounded-xl p-1.5 flex items-center gap-2 royal-card-frame ui-stagger-item"
                    >
                      <div className="w-10 h-10 shrink-0 rounded overflow-hidden border border-[#785A28]/70 bg-[#060D1A]">
                        <CardPortrait
                          cardArt={def.visuals.cardArt}
                          alt={def.name}
                          badge={def.visuals.placeholder.badge}
                          sizes="40px"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="font-royal font-black text-[10px] text-[#FAF0D7] uppercase truncate">
                          {def.name}
                        </div>
                        <div className="font-royal font-bold text-[10px] text-[#FACC15] tabular-nums">
                          +{c.copies}{' '}
                          {c.isChosen ? (
                            <span className="text-[#34D399] uppercase">· Choix</span>
                          ) : c.isNewUnlock ? (
                            <span className="text-[#0AC8B9] uppercase">· Nouveau</span>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {reward.skin && (() => {
                const skin = getSkinDef(reward.skin.skinId);
                const charDef = getCharacterDef(reward.skin.characterId);
                return (
                  <div className="rounded-xl p-2 flex items-center gap-2.5 royal-card-frame border-[#22D3EE]/70">
                    <div className="w-10 h-10 shrink-0 rounded overflow-hidden border border-[#22D3EE]/60 bg-[#060D1A]">
                      <CardPortrait
                        cardArt={skin?.portraitAsset ?? charDef.visuals.cardArt}
                        alt={skin?.name ?? charDef.name}
                        badge={charDef.visuals.placeholder.badge}
                        sizes="40px"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-royal font-black text-[11px] text-[#CDFAFA] uppercase truncate">
                        {skin?.name ?? reward.skin.skinId}
                      </div>
                      <div className="font-royal font-bold text-[10px] text-[#22D3EE] uppercase">
                        {reward.skin.isDuplicate ? 'Skin déjà possédé' : 'Nouveau skin débloqué !'}
                      </div>
                    </div>
                  </div>
                );
              })()}

              {reward.bonusKey && (() => {
                const keyDef = INVENTORY_ITEM_REGISTRY[reward.bonusKey.itemId];
                return (
                  <div
                    className="rounded-xl p-2 flex items-center gap-2.5 royal-card-frame"
                    style={{ borderColor: keyDef.accentHex }}
                  >
                    <KeyIcon itemId={reward.bonusKey.itemId} className="w-10 h-10 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div
                        className="font-royal font-black text-[11px] uppercase truncate"
                        style={{ color: keyDef.accentHex }}
                      >
                        +{reward.bonusKey.quantity} {keyDef.name}
                      </div>
                      <div className="text-[10px] text-[#E2E8F0] truncate">
                        {keyDef.shortEffect}
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          )}
        </div>

        {/* Actions */}
        <div
          className="flex items-center justify-between gap-2 pt-1"
          onClick={(e) => e.stopPropagation()}
        >
          {!isSummary ? (
            <>
              <button
                type="button"
                onClick={handleRevealAll}
                className="px-3 py-2 rounded-xl royal-stone-bar font-royal font-bold text-[11px] uppercase text-[#C8AA6E] cursor-pointer"
              >
                Tout révéler
              </button>
              <button
                type="button"
                onClick={handleAdvance}
                className="flex-1 py-2.5 px-4 rounded-xl royal-gold-btn font-royal font-black text-xs uppercase cursor-pointer"
              >
                {isIntro
                  ? 'Ouvrir'
                  : remainingCount > 0
                    ? `Suivant (${remainingCount})`
                    : 'Voir le bilan'}
              </button>
            </>
          ) : (
            <div className="w-full space-y-2">
              {claimError && (
                <div className="rounded-lg bg-[#4C0519]/90 border border-[#FB7185]/60 px-2.5 py-1.5 text-[11px] font-semibold text-[#FFE4E6] text-center">
                  {claimError}
                </div>
              )}
              <button
                type="button"
                disabled={claiming}
                onClick={() => void finishAndCelebrate()}
                className="w-full py-2.5 px-4 rounded-xl royal-gold-btn font-royal font-black text-xs uppercase tracking-wider cursor-pointer disabled:opacity-60"
              >
                {claiming ? 'Validation…' : 'Récupérer'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
}
