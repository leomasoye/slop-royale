import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CHEST_TIER_LABELS,
  getCharacterDef,
  resolveCardPortraitArt,
  type PurchasableChestTier,
  type ShopSkinCatalogItem,
  type ShopSnapshotResponse,
  type SkinRarity,
} from '@slop-royale/shared';
import { audioEngine } from '../audio/AudioEngine';
import { useProfile } from '../context/ProfileContext';
import { useChestOpener } from '../hooks/useChestOpener';
import {
  buyDailyOfferApi,
  buyShopChestApi,
  buySkinApi,
  fetchShopApi,
} from '../net/shopApi';
import { CardPortrait } from './CardPortrait';
import { resolveUnitPreviewWebpUrl } from '../utils/imageAssets';
import { ChestKeyPrepModal } from './ChestKeyPrepModal';
import { ChestOpeningModal } from './ChestOpeningModal';
import {
  ChestIcon,
  RoyalGoldIcon,
  TranscendentCrystalIcon,
} from './CurrencyIcons';
import { MenuIcon, ScreenHeading, SegmentedControl } from './MobileMenuPrimitives';
import { RARITY_CREST_THEMES, RarityCrest } from './RarityCrest';
import { useRewardFeedback } from './RewardFeedbackProvider';

type ShopSubTab = 'daily' | 'skins';

const CHEST_SHORT_LABELS: Record<PurchasableChestTier, string> = {
  wooden: 'Bois',
  silver: 'Argent',
  gold: 'Or Royal',
  obsidian: 'Obsidienne',
};

const SKIN_RARITY_ORDER: Record<SkinRarity, number> = {
  rare: 0,
  epic: 1,
  legendary: 2,
  mythic: 3,
};

function formatCountdown(targetMs: number, nowMs: number): string {
  const diffSec = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
  const h = Math.floor(diffSec / 3600);
  const m = Math.floor((diffSec % 3600) / 60);
  const s = diffSec % 60;
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s
    .toString()
    .padStart(2, '0')}`;
}

export function ShopTabView({ isActive = true }: { isActive?: boolean }) {
  const {
    profile,
    equippedSkins,
    applyProfileSnapshot,
  } = useProfile();
  const chestOpener = useChestOpener();
  const { triggerCelebrationBurst } = useRewardFeedback();
  const [subTab, setSubTab] = useState<ShopSubTab>('daily');
  const [shop, setShop] = useState<ShopSnapshotResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [lastFetchedAt, setLastFetchedAt] = useState(0);

  const loadShop = useCallback(async () => {
    setError(null);
    try {
      const data = await fetchShopApi();
      setShop(data);
      setLastFetchedAt(Date.now());
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Impossible de charger la boutique.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isActive) return;
    if (lastFetchedAt === 0 || Date.now() - lastFetchedAt > 30_000) {
      void loadShop();
    }
  }, [isActive, lastFetchedAt, loadShop]);

  useEffect(() => {
    if (!isActive) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [isActive]);

  const handleBuyDaily = async (slotIndex: number) => {
    if (busyKey) return;
    setError(null);
    setNotice(null);
    setBusyKey(`daily:${slotIndex}`);
    try {
      const res = await buyDailyOfferApi(slotIndex);
      applyProfileSnapshot(res.profile);
      setShop(res.shop);
      audioEngine.playShopPurchase();
      triggerCelebrationBurst(undefined, undefined, 'gold');
      const charName = getCharacterDef(res.offer.cardId).name;
      setNotice(`+${res.offer.copies} copies de ${charName} ajoutées !`);
    } catch (err) {
      audioEngine.playUiError();
      setError(err instanceof Error ? err.message : 'Achat impossible.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleBuyChest = async (tier: PurchasableChestTier) => {
    if (busyKey) return;
    setError(null);
    setNotice(null);
    setBusyKey(`chest:${tier}`);
    try {
      const purchaseId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
      const res = await buyShopChestApi(tier, purchaseId);
      applyProfileSnapshot(res.profile);
      setShop(res.shop);
      audioEngine.playShopPurchase();
      triggerCelebrationBurst(undefined, undefined, 'gold');
      await chestOpener.requestOpenChest(res.chest);
    } catch (err) {
      audioEngine.playUiError();
      setError(err instanceof Error ? err.message : 'Achat impossible.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleBuySkin = async (item: ShopSkinCatalogItem) => {
    if (busyKey) return;
    setError(null);
    setNotice(null);
    setBusyKey(`skin:${item.skin.id}`);
    try {
      const res = await buySkinApi(item.skin.id);
      applyProfileSnapshot(res.profile);
      setShop(res.shop);
      audioEngine.playShopPurchase();
      triggerCelebrationBurst(undefined, undefined, 'cyan');
      setNotice(`${res.skin.shortLabel} débloqué !`);
    } catch (err) {
      audioEngine.playUiError();
      setError(err instanceof Error ? err.message : 'Achat impossible.');
    } finally {
      setBusyKey(null);
    }
  };

  const goldBalance = profile?.royalGold ?? 0;
  const crystalBalance = profile?.transcendentCrystals ?? 0;

  const sortedSkins = useMemo(() => {
    if (!shop) return [];
    return [...shop.skins].sort((a, b) => {
      const rDiff =
        (SKIN_RARITY_ORDER[a.skin.rarity] ?? 99) -
        (SKIN_RARITY_ORDER[b.skin.rarity] ?? 99);
      if (rDiff !== 0) return rDiff;
      const pA = a.skin.price?.amount ?? 0;
      const pB = b.skin.price?.amount ?? 0;
      if (pA !== pB) return pA - pB;
      return a.skin.shortLabel.localeCompare(b.skin.shortLabel, 'fr');
    });
  }, [shop]);

  return (
    <>
      <ScreenHeading
        title="Boutique"
        rightSlot={
          shop && (
            <span className="font-royal text-[11px] font-bold text-[#b8c6d0] tabular-nums">
              {formatCountdown(shop.nextResetAt, nowMs)}
            </span>
          )
        }
      />

      <SegmentedControl
        label="Rayon de la boutique"
        options={[
          { id: 'daily', label: 'Classique' },
          { id: 'skins', label: 'Apparences' },
        ]}
        value={subTab}
        onChange={setSubTab}
      />

      {error && (
        <div className="shrink-0 royal-crimson-banner rounded-xl px-3 py-2 text-xs font-bold flex items-center justify-between gap-2">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadShop()}
            className="px-2 py-0.5 rounded bg-[#091522] border border-[#61543f] font-royal text-[10px] uppercase text-[#fff5dd] cursor-pointer shrink-0"
          >
            Réessayer
          </button>
        </div>
      )}

      {notice && (
        <div className="shrink-0 rounded-xl bg-[#102c30] border border-[#486e65] px-3 py-2 text-xs font-bold text-[#76e8c6]">
          {notice}
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-y-auto mobile-scroll pr-0.5 space-y-3.5 pb-1">
        {loading && !shop ? (
          <div className="mobile-bevel-panel p-5 text-center text-xs text-[#b8c6d0]">
            Ouverture de l’échoppe royale…
          </div>
        ) : !profile ? (
          <div className="mobile-bevel-panel p-4 text-center space-y-2">
            <div className="font-royal font-bold text-xs uppercase text-[#f7d18a]">
              Mode Hors-Ligne
            </div>
            <p className="text-xs text-[#b8c6d0]">
              Connecte-toi au serveur pour accéder aux offres du jour et débloquer de
              nouvelles apparences.
            </p>
          </div>
        ) : shop && subTab === 'daily' ? (
          <>
            <section className="space-y-2">
              <div className="flex items-center justify-between px-0.5">
                <h3 className="font-royal text-[11px] font-black uppercase tracking-wider text-[#f7d18a]">
                  Offres du jour
                </h3>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {shop.dailyOffers.map((offer, idx) => {
                  const def = getCharacterDef(offer.cardId);
                  const canAfford = goldBalance >= offer.priceGold;
                  const isBuying = busyKey === `daily:${offer.slotIndex}`;
                  const portrait = resolveCardPortraitArt(def.id, equippedSkins);

                  return (
                    <article
                      key={offer.offerId}
                      style={{
                        ['--stagger-delay' as string]: `${Math.min(idx, 8) * 35}ms`,
                      }}
                      className={[
                        'relative mobile-bevel-panel p-2.5 flex flex-col justify-between gap-2.5 ui-stagger-item',
                        offer.purchased ? 'opacity-75' : '',
                      ].join(' ')}
                    >
                      {offer.discountPercent && !offer.purchased && (
                        <span className="absolute -top-1.5 right-2 z-20 px-1.5 py-0.5 rounded bg-[#881337] border border-[#f7d18a]/75 font-royal font-black text-[9px] uppercase text-[#FEF08A]">
                          -{offer.discountPercent}%
                        </span>
                      )}

                      <div className="flex items-center gap-2 min-w-0">
                        <div className="relative size-11 shrink-0 rounded-t-[24%] rounded-b-md overflow-hidden border border-[#a88652] bg-[#091522]">
                          <CardPortrait
                            cardArt={portrait}
                            alt={def.name}
                            badge={def.visuals.placeholder.badge}
                            sizes="52px"
                          />
                          <span className="absolute bottom-0 right-0 px-1 rounded-tl bg-[#091522]/95 border-t border-l border-[#d3a459] font-royal font-black text-[8px] text-[#fff5dd] leading-tight">
                            N.{offer.currentLevel}
                          </span>
                        </div>

                        <div className="min-w-0 flex-1">
                          <h3 className="font-royal text-xs font-black uppercase text-[#fff5dd] truncate">
                            {def.name}
                          </h3>
                          <p className="text-xs font-extrabold text-[#76e8c6] tabular-nums">
                            +{offer.copies} copies
                          </p>
                        </div>
                      </div>

                      {offer.purchased ? (
                        <div className="w-full py-2 inline-flex items-center justify-center gap-1.5 font-royal font-black text-[11px] uppercase text-[#76e8c6]">
                          <MenuIcon name="check" size={14} />
                          <span>Acheté</span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={!canAfford || busyKey !== null}
                          onClick={() => void handleBuyDaily(offer.slotIndex)}
                          className={[
                            'w-full min-h-[38px] px-2 inline-flex items-center justify-center gap-1.5 font-royal font-black text-xs uppercase cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed',
                            canAfford
                              ? 'mobile-crown-btn'
                              : 'mobile-bevel-panel text-[#b8c6d0]',
                          ].join(' ')}
                        >
                          <RoyalGoldIcon className="w-3.5 h-3.5 shrink-0" />
                          <span className="tabular-nums">
                            {isBuying
                              ? 'Achat…'
                              : new Intl.NumberFormat('fr-FR').format(offer.priceGold)}
                          </span>
                        </button>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>

            {shop.chestOffers && shop.chestOffers.length > 0 && (
              <section className="space-y-2">
                <div className="flex items-center justify-between px-0.5">
                  <h3 className="font-royal text-[11px] font-black uppercase tracking-wider text-[#f7d18a]">
                    Coffres
                  </h3>
                  <span className="text-[10.5px] font-semibold text-[#b8c6d0]">
                    Ouverture instantanée
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  {shop.chestOffers.map((offer, idx) => {
                    const soldOut = offer.remainingToday <= 0;
                    const canAfford = goldBalance >= offer.priceGold;
                    const isBuying = busyKey === `chest:${offer.tier}`;

                    return (
                      <article
                        key={offer.tier}
                        style={{
                          ['--stagger-delay' as string]: `${Math.min(idx + 4, 8) * 35}ms`,
                        }}
                        className={[
                          'relative mobile-bevel-panel p-2.5 flex flex-col items-center gap-2 ui-stagger-item',
                          soldOut ? 'opacity-75' : '',
                        ].join(' ')}
                      >
                        <span
                          className={[
                            'absolute top-1.5 right-2 px-1.5 py-0.5 rounded font-royal text-[9px] font-black tabular-nums border',
                            soldOut
                              ? 'bg-[#091522]/90 border-[#61543f] text-[#b8c6d0]'
                              : 'bg-[#091522]/90 border-[#a88652]/70 text-[#f7d18a]',
                          ].join(' ')}
                        >
                          {offer.remainingToday}/{offer.dailyLimit}
                        </span>

                        <div className="relative flex flex-col items-center justify-center gap-1 pt-0.5">
                          <ChestIcon
                            tier={offer.tier}
                            className="w-12 h-12 drop-shadow-[0_4px_8px_rgba(0,0,0,0.65)]"
                          />
                          <h4 className="font-royal text-xs font-black uppercase text-[#fff5dd] text-center">
                            {CHEST_SHORT_LABELS[offer.tier] ?? CHEST_TIER_LABELS[offer.tier]}
                          </h4>
                        </div>

                        {soldOut ? (
                          <div className="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 font-royal font-black text-[11px] uppercase text-[#b8c6d0]">
                            <MenuIcon name="check" size={14} />
                            <span>Épuisé</span>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={!canAfford || busyKey !== null}
                            onClick={() => void handleBuyChest(offer.tier)}
                            className={[
                              'w-full min-h-[38px] px-2 inline-flex items-center justify-center gap-1.5 font-royal font-black text-xs uppercase cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed',
                              canAfford
                                ? 'mobile-crown-btn'
                                : 'mobile-bevel-panel text-[#b8c6d0]',
                            ].join(' ')}
                          >
                            <RoyalGoldIcon className="w-3.5 h-3.5 shrink-0" />
                            <span className="tabular-nums">
                              {isBuying
                                ? 'Achat…'
                                : new Intl.NumberFormat('fr-FR').format(offer.priceGold)}
                            </span>
                          </button>
                        )}
                      </article>
                    );
                  })}
                </div>
              </section>
            )}
          </>
        ) : shop && subTab === 'skins' ? (
          <section className="space-y-2">
            {sortedSkins.length === 0 ? (
              <div className="mobile-bevel-panel p-4 text-center text-xs text-[#b8c6d0]">
                Aucune apparence disponible pour le moment.
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {sortedSkins.map((item, idx) => {
                  const { skin, owned, canPurchase } = item;
                  const charDef = getCharacterDef(skin.characterId);
                  const rarityTheme = RARITY_CREST_THEMES[skin.rarity];
                  const isGold = skin.price?.currency === 'royal_gold';
                  const priceAmount = skin.price?.amount ?? 0;
                  const canAfford = skin.price
                    ? (isGold ? goldBalance : crystalBalance) >= priceAmount
                    : false;
                  const isBusy = busyKey === `skin:${skin.id}`;

                  return (
                    <article
                      key={skin.id}
                      style={{
                        ['--stagger-delay' as string]: `${Math.min(idx, 8) * 35}ms`,
                      }}
                      className={[
                        'relative mobile-bevel-panel p-2 flex flex-col justify-between gap-2 ui-stagger-item',
                        owned ? 'border-[#0AC8B9]/65' : rarityTheme.frameClass,
                      ].join(' ')}
                    >
                      <div className="space-y-2.5">
                        {/* Outer non-clipped wrapper so the forged rarity crest cleanly straddles the arch seam */}
                        <div className="relative">
                          <div
                            className={[
                              'relative aspect-square w-full rounded-t-[20%] rounded-b-lg overflow-hidden border-[1.5px] bg-[#091522]',
                              rarityTheme.frameClass,
                            ].join(' ')}
                          >
                            <CardPortrait
                              cardArt={skin.portraitAsset}
                              alt={skin.shortLabel}
                              badge={charDef.visuals.placeholder.badge}
                              sizes="150px"
                            />
                            {/* Subtle bottom vignette so the forged crest reads cleanly */}
                            <div
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-x-0 bottom-0 h-1/4 bg-gradient-to-t from-[#050c17]/90 to-transparent"
                            />

                            {/* Medallion in-game sprite preview (safe top-right, zero crest collision) */}
                            <div
                              title="Aperçu en combat"
                              className="absolute top-1.5 right-1.5 size-8 rounded-full bg-[radial-gradient(circle_at_35%_30%,#1e3a52_0%,#091522_72%,#050c17_100%)] border border-[#c8aa6e]/80 shadow-[inset_0_1px_0_rgba(245,234,210,0.35),0_3px_8px_rgba(0,0,0,0.85)] grid place-items-center"
                            >
                              <picture className="contents">
                                {resolveUnitPreviewWebpUrl(skin.spriteFrontUrl) && (
                                  <source
                                    type="image/webp"
                                    srcSet={resolveUnitPreviewWebpUrl(skin.spriteFrontUrl)}
                                  />
                                )}
                                <img
                                  src={skin.spriteFrontUrl}
                                  alt={`${skin.shortLabel} en jeu`}
                                  loading="eager"
                                  decoding="sync"
                                  className="w-6 h-6 object-contain drop-shadow-[0_2px_3px_rgba(0,0,0,0.9)]"
                                  draggable={false}
                                />
                              </picture>
                            </div>
                          </div>

                          {/* Forged metallic rarity crest anchored cleanly on the bottom seam */}
                          <div className="pointer-events-none absolute -bottom-2 inset-x-0 flex justify-center z-10">
                            <RarityCrest rarity={skin.rarity} size="xs" />
                          </div>
                        </div>

                        <div className="min-w-0 text-center space-y-0.5 pt-0.5">
                          <h3 className="font-royal text-[11px] font-black uppercase text-[#fff5dd] truncate">
                            {skin.shortLabel}
                          </h3>
                          <div className="text-[9.5px] font-bold uppercase tracking-wider text-[#b8c6d0] truncate">
                            {charDef.name}
                          </div>
                        </div>
                      </div>

                      {owned ? (
                        <div className="w-full min-h-[32px] rounded-[5px] bg-[#0A323C]/70 border border-[#0AC8B9]/45 inline-flex items-center justify-center gap-1 font-royal font-black text-[10px] uppercase text-[#76e8c6]">
                          <MenuIcon name="check" size={12} />
                          <span>Possédée</span>
                        </div>
                      ) : canPurchase && skin.price ? (
                        <button
                          type="button"
                          disabled={!canAfford || busyKey !== null}
                          onClick={() => void handleBuySkin(item)}
                          className={[
                            'w-full min-h-[32px] px-2 inline-flex items-center justify-center gap-1.5 font-royal font-black text-[11px] uppercase cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed',
                            canAfford
                              ? 'mobile-crown-btn'
                              : 'mobile-bevel-panel text-[#b8c6d0]',
                          ].join(' ')}
                        >
                          {isGold ? (
                            <RoyalGoldIcon className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <TranscendentCrystalIcon className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span className="tabular-nums">
                            {isBusy
                              ? 'Achat…'
                              : new Intl.NumberFormat('fr-FR').format(priceAmount)}
                          </span>
                        </button>
                      ) : (
                        <div className="w-full min-h-[32px] rounded-[5px] bg-[#091522] border border-[#61543f] inline-flex items-center justify-center font-royal font-bold text-[9.5px] uppercase text-[#f7d18a]">
                          Quête Royale
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        ) : null}
      </div>

      {chestOpener.pendingPrep && profile && (
        <ChestKeyPrepModal
          tier={chestOpener.pendingPrep.tier}
          source={chestOpener.pendingPrep.source}
          inventory={profile.inventory}
          ownedCards={profile.cards}
          equippedSkins={equippedSkins}
          busy={chestOpener.busyKey !== null}
          onConfirm={(opts) => void chestOpener.confirmPrep(opts)}
          onClose={chestOpener.closePrep}
        />
      )}

      {chestOpener.activeChest && (
        <ChestOpeningModal
          reward={chestOpener.activeChest.reward}
          onClaim={chestOpener.claimActiveChest}
          onClose={chestOpener.closeActiveChest}
        />
      )}
    </>
  );
}
