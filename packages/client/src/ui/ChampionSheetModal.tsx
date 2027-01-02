import { useEffect, useMemo, useState } from 'react';
import {
  CARD_MAX_LEVEL,
  DECK_SIZE,
  UNLOCK_ARENA_LABELS,
  canUpgradeCard,
  getCardUpgradeCost,
  getCharacterDef,
  getScaledCharacterStats,
  getSkinsForCharacter,
  resolveCardPortraitArt,
  type CharacterDef,
  type PlayerCardState,
} from '@slop-royale/shared';
import { audioEngine } from '../audio/AudioEngine';
import { BronzeCoinIcon } from './BronzeCoinIcon';
import { CardPortrait } from './CardPortrait';
import { resolveUnitPreviewWebpUrl } from '../utils/imageAssets';
import { RoyalGoldIcon } from './CurrencyIcons';
import { MenuIcon, RoyalSheetModal, SegmentedControl } from './MobileMenuPrimitives';
import { RarityCrest } from './RarityCrest';
import { useRewardFeedback } from './RewardFeedbackProvider';

type SheetSubTab = 'combat' | 'skins';

interface ChampionSheetModalProps {
  cardId: string | null;
  onClose: () => void;
  currentDeck: string[];
  activeDeckSlot: number;
  playerCard?: PlayerCardState;
  hasProgression: boolean;
  royalGold: number;
  ownedSkinIds: string[];
  equippedSkins: Record<string, string>;
  onUpgradeCard?: (cardId: string) => Promise<unknown>;
  onEquipSkin?: (cardId: string, skinId: string | null) => Promise<unknown>;
  onAddToDeck?: (cardId: string) => void;
  onRemoveFromDeck?: (cardId: string) => void;
  onUseInDeck?: (cardId: string) => void;
  onReplaceInDeck?: (slotIdx: number, newCardId: string) => void;
  onChooseReplacementFromCollection?: (slotIdx: number) => void;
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

export function ChampionSheetModal({
  cardId,
  onClose,
  currentDeck,
  activeDeckSlot,
  playerCard,
  hasProgression,
  royalGold,
  ownedSkinIds,
  equippedSkins,
  onUpgradeCard,
  onEquipSkin,
  onAddToDeck,
  onUseInDeck,
  onReplaceInDeck,
  onOpenShop,
}: ChampionSheetModalProps) {
  const { triggerCelebrationBurst } = useRewardFeedback();
  const [subTab, setSubTab] = useState<SheetSubTab>('combat');
  const [upgrading, setUpgrading] = useState(false);
  const [upgradeError, setUpgradeError] = useState<string | null>(null);
  const [equippingSkinKey, setEquippingSkinKey] = useState<string | null>(null);
  const [skinError, setSkinError] = useState<string | null>(null);

  useEffect(() => {
    setSubTab('combat');
    setUpgradeError(null);
    setSkinError(null);
  }, [cardId]);

  const def = cardId ? getCharacterDef(cardId) : null;
  const ownedSkinSet = useMemo(() => new Set(ownedSkinIds), [ownedSkinIds]);
  const visibleSkins = useMemo(() => {
    if (!def) return [];
    return getSkinsForCharacter(def.id).filter(
      (s) => !s.hiddenUntilOwned || ownedSkinSet.has(s.id)
    );
  }, [def, ownedSkinSet]);

  if (!cardId || !def) return null;

  const isOwned = !hasProgression || Boolean(playerCard);
  const level = playerCard?.level ?? 1;
  const scaled = getScaledCharacterStats(def, level);
  const nextScaled =
    level < CARD_MAX_LEVEL ? getScaledCharacterStats(def, level + 1) : null;
  const upgradeCost = playerCard ? getCardUpgradeCost(playerCard.level) : null;
  const canUpgrade =
    Boolean(onUpgradeCard) &&
    isOwned &&
    Boolean(playerCard) &&
    canUpgradeCard(playerCard, royalGold);
  const copyRatio =
    playerCard && upgradeCost
      ? Math.min(1, playerCard.copies / Math.max(1, upgradeCost.copies))
      : 1;

  const equippedInCurrentDeck = currentDeck.includes(def.id);
  const equippedSkinId = equippedSkins[def.id] ?? null;

  const handleUpgrade = async () => {
    if (!onUpgradeCard || upgrading) return;
    setUpgradeError(null);
    setUpgrading(true);
    try {
      await onUpgradeCard(def.id);
      audioEngine.playCardUpgrade();
      triggerCelebrationBurst(undefined, undefined, 'gold');
    } catch (err) {
      audioEngine.playUiError();
      setUpgradeError(err instanceof Error ? err.message : 'Amélioration impossible.');
    } finally {
      setUpgrading(false);
    }
  };

  const handleSelectSkin = async (skinId: string | null) => {
    if (!onEquipSkin || equippingSkinKey !== null) return;
    setSkinError(null);
    setEquippingSkinKey(skinId ?? '__default__');
    try {
      await onEquipSkin(def.id, skinId);
      audioEngine.playSkinEquip();
    } catch (err) {
      audioEngine.playUiError();
      setSkinError(
        err instanceof Error ? err.message : 'Changement d’apparence impossible.'
      );
    } finally {
      setEquippingSkinKey(null);
    }
  };

  return (
    <RoyalSheetModal
      open={Boolean(cardId)}
      onClose={onClose}
      title={def.name}
      zIndexClass="z-50"
      headerRight={
        <span className="px-2.5 py-1 rounded-full royal-bronze-seal inline-flex items-center gap-1 font-royal font-black text-xs">
          <span>{def.cost}</span>
          <BronzeCoinIcon className="w-3.5 h-3.5" />
        </span>
      }
    >
      {/* En-tête du champion */}
      <div className="flex items-center gap-3">
        <div
          className={[
            'relative size-[70px] shrink-0 overflow-hidden rounded-t-[30%] rounded-b-md border border-[#a88652] bg-[#091522] shadow',
            !isOwned ? 'grayscale contrast-75' : '',
          ].join(' ')}
        >
          <CardPortrait
            cardArt={resolveCardPortraitArt(def.id, equippedSkins)}
            alt={def.name}
            badge={def.visuals.placeholder.badge}
            sizes="88px"
            fallbackClassName="text-sm"
          />
          {isOwned && hasProgression && (
            <span className="absolute bottom-0 right-0 px-1.5 py-0.5 rounded-tl bg-[#091522]/95 border-t border-l border-[#d3a459] font-royal font-black text-[9px] text-[#fff5dd] leading-none">
              N.{level}
            </span>
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-royal text-xs font-extrabold text-[#abe0f7]">
              {isOwned
                ? hasProgression
                  ? `Niveau ${level}`
                  : 'Disponible'
                : 'Verrouillé'}
            </span>
            {hasProgression && playerCard && (
              <span className="text-xs font-bold text-[#f7d18a] tabular-nums">
                · {upgradeCost ? `${playerCard.copies}/${upgradeCost.copies} copies` : 'MAX'}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#b8c6d0]">
            <span>{def.roleTag}</span>
            <span aria-hidden="true">·</span>
            <span>{def.targeting.layer === 'air' ? 'Aérien' : 'Sol'}</span>
            <span aria-hidden="true">·</span>
            <span>Cibles {formatTargetsLabel(def)}</span>
            {def.count > 1 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[#f7d18a] font-bold">×{def.count}</span>
              </>
            )}
          </div>
        </div>
      </div>

      {visibleSkins.length > 0 && (
        <SegmentedControl
          label="Onglets fiche champion"
          options={[
            { id: 'combat', label: 'Combat' },
            { id: 'skins', label: 'Apparences', badge: visibleSkins.length },
          ]}
          value={subTab}
          onChange={setSubTab}
          size="sm"
        />
      )}

      {subTab === 'combat' && (
        <div className="space-y-2.5">
          <dl className="grid grid-cols-2 gap-x-3 gap-y-0.5 sm:grid-cols-3">
            <div className="border-b border-[#a38756]/35 py-1.5">
              <dt className="text-[11px] text-[#b8c6d0]">Points de vie</dt>
              <dd className="font-royal text-sm font-black text-[#f7d18a] tabular-nums">
                {scaled.hp}
                {isOwned && nextScaled && (
                  <span className="ml-1 text-[10px] font-sans font-bold text-[#4ADE80]">
                    +{nextScaled.hp - scaled.hp}
                  </span>
                )}
              </dd>
            </div>

            <div className="border-b border-[#a38756]/35 py-1.5">
              <dt className="text-[11px] text-[#b8c6d0]">Dégâts</dt>
              <dd className="font-royal text-sm font-black text-[#f7d18a] tabular-nums">
                {scaled.damage}
                {isOwned && nextScaled && (
                  <span className="ml-1 text-[10px] font-sans font-bold text-[#4ADE80]">
                    +{nextScaled.damage - scaled.damage}
                  </span>
                )}
              </dd>
            </div>

            <div className="border-b border-[#a38756]/35 py-1.5">
              <dt className="text-[11px] text-[#b8c6d0]">Dégâts / s</dt>
              <dd className="font-royal text-sm font-black text-[#76e8c6] tabular-nums">
                {getDps(scaled.damage, def.stats.attackInterval)} /s
              </dd>
            </div>

            <div className="border-b border-[#a38756]/35 py-1.5">
              <dt className="text-[11px] text-[#b8c6d0]">Cadence</dt>
              <dd className="text-xs font-extrabold text-[#fff5dd] tabular-nums">
                {def.stats.attackInterval.toFixed(2)} s
              </dd>
            </div>

            <div className="border-b border-[#a38756]/35 py-1.5">
              <dt className="text-[11px] text-[#b8c6d0]">Portée</dt>
              <dd className="text-xs font-extrabold text-[#fff5dd] tabular-nums">
                {formatRangeLabel(def.stats.range)} · {def.stats.range}
              </dd>
            </div>

            <div className="border-b border-[#a38756]/35 py-1.5">
              <dt className="text-[11px] text-[#b8c6d0]">Vitesse</dt>
              <dd className="text-xs font-extrabold text-[#fff5dd] tabular-nums">
                {formatSpeedLabel(def.stats.moveSpeed)} · {def.stats.moveSpeed}
              </dd>
            </div>
            {scaled.healAmount && (
              <div className="border-b border-[#a38756]/35 py-1.5">
                <dt className="text-[11px] text-[#b8c6d0]">Soin</dt>
                <dd className="font-royal text-sm font-black text-[#76e8c6] tabular-nums">
                  {scaled.healAmount}
                </dd>
              </div>
            )}
            {scaled.passiveSelfHealPerSec && (
              <div className="border-b border-[#a38756]/35 py-1.5">
                <dt className="text-[11px] text-[#b8c6d0]">Régénération</dt>
                <dd className="font-royal text-sm font-black text-[#76e8c6] tabular-nums">
                  {scaled.passiveSelfHealPerSec}/s
                </dd>
              </div>
            )}
          </dl>

          {def.behaviors?.allyAuraAttackSpeed && (
            <div className="rounded-lg border border-[#38BDF8]/45 bg-[#0A1628]/90 px-3 py-2 text-xs text-[#BAE6FD]">
              <span className="font-royal font-black text-[10px] uppercase tracking-wider text-[#38BDF8] mr-1.5">
                Passif ·
              </span>
              Vitesse ×{def.behaviors.allyAuraAttackSpeed.multiplierPerAlly} par allié
              à portée.
            </div>
          )}

          {def.behaviors?.stoneCharge && (
            <div className="rounded-lg border border-[#60A5FA]/45 bg-[#0A1628]/90 px-3 py-2 text-xs text-[#DBEAFE]">
              <span className="font-royal font-black text-[10px] uppercase tracking-wider text-[#60A5FA] mr-1.5">
                Passif ·
              </span>
              Hors combat, forme un rocher grandissant jusqu&apos;à ×
              {def.behaviors.stoneCharge.maxDamageMultiplier} dégâts et une zone d&apos;impact
              élargie ({def.behaviors.stoneCharge.minSplashRadius}→
              {def.behaviors.stoneCharge.maxSplashRadius}) avec projection.
            </div>
          )}

          {def.ultimate && (
            <section className="rounded-tl-xl rounded-br-xl border border-[#486e65] bg-[#102c30] p-3 space-y-1">
              <h3 className="font-royal text-xs font-black uppercase tracking-wider text-[#76e8c6]">
                Ultime · {def.ultimate.name}
              </h3>
              <p className="text-xs leading-snug text-[#ecf5ee]">{def.ultimate.description}</p>
            </section>
          )}
        </div>
      )}

      {subTab === 'skins' && visibleSkins.length > 0 && (
        <div className="space-y-2.5">
          {skinError && (
            <div className="royal-crimson-banner rounded-lg px-2.5 py-1.5 text-xs font-semibold">
              {skinError}
            </div>
          )}

          <div
            className={[
              'mobile-bevel-panel p-2.5 flex items-center justify-between gap-2.5',
              equippedSkinId === null ? 'border-[#f7d18a]' : '',
            ].join(' ')}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="size-11 rounded-lg overflow-hidden border border-[#806444] bg-[#091522] shrink-0">
                <CardPortrait
                  cardArt={def.visuals.cardArt}
                  alt={`${def.name} Classique`}
                  badge={def.visuals.placeholder.badge}
                  sizes="52px"
                />
              </div>
              <div className="min-w-0">
                <div className="font-royal text-xs font-black uppercase text-[#fff5dd]">
                  Classique
                </div>
                <div className="text-[11px] text-[#b8c6d0] truncate">Tenue d&apos;origine</div>
              </div>
            </div>

            <button
              type="button"
              disabled={!onEquipSkin || equippingSkinKey !== null || equippedSkinId === null}
              onClick={() => void handleSelectSkin(null)}
              className={[
                'px-3 py-1.5 rounded-md font-royal font-black text-[10.5px] uppercase shrink-0 cursor-pointer disabled:cursor-default',
                equippedSkinId === null
                  ? 'mobile-crown-btn'
                  : 'mobile-bevel-panel text-[#fff5dd]',
              ].join(' ')}
            >
              {equippedSkinId === null ? 'Équipée ✓' : 'Équiper'}
            </button>
          </div>

          {visibleSkins.map((skin) => {
            const owned = ownedSkinSet.has(skin.id);
            const active = equippedSkinId === skin.id;
            const canGoShop = skin.acquisition === 'shop' && Boolean(onOpenShop);
            return (
              <div
                key={skin.id}
                className={[
                  'mobile-bevel-panel p-2.5 space-y-2',
                  active ? 'border-[#0AC8B9]' : '',
                ].join(' ')}
              >
                <div className="flex items-center gap-2.5">
                  <div className="size-11 rounded-lg overflow-hidden border border-[#a88652] bg-[#091522] shrink-0">
                    <CardPortrait
                      cardArt={skin.portraitAsset}
                      alt={skin.name}
                      badge={def.visuals.placeholder.badge}
                      sizes="52px"
                    />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="font-royal text-xs font-black uppercase text-[#fff5dd] truncate">
                      {skin.shortLabel}
                    </div>
                    <RarityCrest rarity={skin.rarity} size="xs" />
                  </div>
                  <div className="size-11 rounded-lg bg-[#07121e] border border-[#61543f] grid place-items-center shrink-0">
                    <picture className="contents">
                      {resolveUnitPreviewWebpUrl(skin.spriteFrontUrl) && (
                        <source
                          type="image/webp"
                          srcSet={resolveUnitPreviewWebpUrl(skin.spriteFrontUrl)}
                        />
                      )}
                      <img
                        src={skin.spriteFrontUrl}
                        alt={`${skin.name} en jeu`}
                        loading="eager"
                        decoding="sync"
                        className="w-9 h-9 object-contain drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)]"
                        draggable={false}
                      />
                    </picture>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  {!owned && skin.unlockHint ? (
                    <span className="inline-flex items-center gap-1 text-[10.5px] text-[#76e8c6] leading-snug">
                      <MenuIcon name="lock" size={12} />
                      <span>{skin.unlockHint}</span>
                    </span>
                  ) : (
                    <span className="text-[10.5px] text-[#b8c6d0]">
                      {owned ? 'Débloquée' : 'En Boutique'}
                    </span>
                  )}

                  {owned ? (
                    <button
                      type="button"
                      disabled={!onEquipSkin || equippingSkinKey !== null || active}
                      onClick={() => void handleSelectSkin(skin.id)}
                      className={[
                        'px-3 py-1.5 rounded-md font-royal font-black text-[10.5px] uppercase shrink-0 cursor-pointer disabled:cursor-default inline-flex items-center gap-1',
                        active ? 'mobile-crown-btn' : 'mobile-bevel-panel text-[#fff5dd]',
                      ].join(' ')}
                    >
                      {active ? (
                        <>
                          <span>Équipée</span>
                          <MenuIcon name="check" size={12} />
                        </>
                      ) : (
                        'Équiper'
                      )}
                    </button>
                  ) : canGoShop ? (
                    <button
                      type="button"
                      onClick={() => {
                        audioEngine.playUiClick();
                        onClose();
                        onOpenShop?.();
                      }}
                      className="px-3 py-1.5 rounded-md mobile-bevel-panel font-royal font-black text-[10.5px] uppercase text-[#f7d18a] shrink-0 cursor-pointer"
                    >
                      Boutique →
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[10px] font-royal font-bold uppercase text-[#b8c6d0] shrink-0">
                      <MenuIcon name="lock" size={12} />
                      <span>Verrouillé</span>
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pied d'action immédiat (Amélioration + Action Deck) */}
      <div className="pt-2 border-t border-[#61543f]/70 space-y-2">
        {hasProgression && !isOwned && (
          <div className="flex items-center justify-between gap-2 text-xs text-[#b8c6d0]">
            <span>
              Déblocable :{' '}
              <strong className="text-[#fff5dd]">
                {UNLOCK_ARENA_LABELS[def.unlockArenaId] ?? 'Coffres'}
              </strong>
            </span>
            <MenuIcon name="lock" size={13} className="text-[#94A3B8] shrink-0" />
          </div>
        )}

        {isOwned && hasProgression && playerCard && (
          <div className="space-y-1.5">
            <div className="h-1.5 w-full rounded-full bg-[#07121e] border border-[#61543f] overflow-hidden">
              <div
                className={
                  canUpgrade
                    ? 'h-full bg-gradient-to-r from-[#22C55E] to-[#FACC15] transition-all'
                    : 'h-full bg-gradient-to-r from-[#0AC8B9] to-[#76e8c6] transition-all'
                }
                style={{ width: `${Math.round(copyRatio * 100)}%` }}
              />
            </div>

            {upgradeError && (
              <div className="royal-crimson-banner rounded-lg px-2.5 py-1.5 text-xs font-semibold">
                {upgradeError}
              </div>
            )}

            {upgradeCost ? (
              <button
                type="button"
                disabled={!canUpgrade || upgrading}
                onClick={() => void handleUpgrade()}
                className={[
                  'w-full py-2.5 px-3 inline-flex items-center justify-center gap-1.5 font-royal font-black text-xs uppercase cursor-pointer',
                  canUpgrade ? 'mobile-crown-btn' : 'mobile-bevel-panel text-[#b8c6d0] opacity-70',
                ].join(' ')}
              >
                <span>
                  {upgrading
                    ? 'Amélioration…'
                    : playerCard.copies < upgradeCost.copies
                      ? `${playerCard.copies}/${upgradeCost.copies} copies`
                      : `Améliorer N.${level + 1}`}
                </span>
                <RoyalGoldIcon className="w-3.5 h-3.5 shrink-0" />
                <span className="tabular-nums">{upgradeCost.royalGold}</span>
              </button>
            ) : null}
          </div>
        )}

        {isOwned && !equippedInCurrentDeck && (
          <div className="grid grid-cols-1 gap-2">
            {currentDeck.length < DECK_SIZE && onAddToDeck ? (
              <button
                type="button"
                onClick={() => {
                  audioEngine.playUiConfirm();
                  onAddToDeck(def.id);
                  onClose();
                }}
                className="mobile-crown-btn w-full py-2.5 px-3 font-royal font-black text-xs uppercase cursor-pointer"
              >
                Ajouter au Deck {activeDeckSlot + 1}
              </button>
            ) : onUseInDeck ? (
              <button
                type="button"
                onClick={() => {
                  audioEngine.playUiClick();
                  onClose();
                  onUseInDeck(def.id);
                }}
                className="mobile-crown-btn w-full py-2.5 px-3 font-royal font-black text-xs uppercase cursor-pointer"
              >
                Utiliser dans le Deck {activeDeckSlot + 1}
              </button>
            ) : onReplaceInDeck ? (
              <button
                type="button"
                onClick={() => {
                  audioEngine.playUiConfirm();
                  onReplaceInDeck(0, def.id);
                  onClose();
                }}
                className="mobile-crown-btn w-full py-2.5 px-3 font-royal font-black text-xs uppercase cursor-pointer"
              >
                Mettre dans le Deck {activeDeckSlot + 1}
              </button>
            ) : null}
          </div>
        )}
      </div>
    </RoyalSheetModal>
  );
}
