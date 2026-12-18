import { useCallback, useEffect, useState } from 'react';
import {
  getCharacterDef,
  resolveCardPortraitArt,
  type ShopSkinCatalogItem,
  type ShopSnapshotResponse,
  type SkinRarity,
} from '@slop-royale/shared';
import { audioEngine } from '../audio/AudioEngine';
import { useProfile } from '../context/ProfileContext';
import { buyDailyOfferApi, buySkinApi, fetchShopApi } from '../net/shopApi';
import { CardPortrait } from './CardPortrait';
import { RoyalGoldIcon, TranscendentCrystalIcon } from './CurrencyIcons';
import { MenuIcon, ScreenHeading, SegmentedControl } from './MobileMenuPrimitives';
import { useRewardFeedback } from './RewardFeedbackProvider';

type ShopSubTab = 'daily' | 'skins';

const RARITY_STYLES: Record<
  SkinRarity,
  { label: string; badgeClass: string; borderClass: string }
> = {
  rare: {
    label: 'Rare',
    badgeClass: 'bg-[#0A323C] border-[#0AC8B9]/75 text-[#CDFAFA]',
    borderClass: 'border-[#0AC8B9]/45',
  },
  epic: {
    label: 'Épique',
    badgeClass: 'bg-[#3a2c51] border-[#C084FC]/75 text-[#abe0f7]',
    borderClass: 'border-[#C084FC]/50',
  },
  legendary: {
    label: 'Légendaire',
    badgeClass: 'bg-[#451A03] border-[#FACC15]/85 text-[#FEF08A]',
    borderClass: 'border-[#FACC15]/55',
  },
  mythic: {
    label: 'Mythique',
    badgeClass: 'bg-[#451A03] border-[#FACC15]/85 text-[#FEF08A]',
    borderClass: 'border-[#FACC15]/55',
  },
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

export function ShopTabView() {
  const { profile, equippedSkins, equipSkin, applyProfileSnapshot } = useProfile();
  const { triggerCelebrationBurst } = useRewardFeedback();
  const [subTab, setSubTab] = useState<ShopSubTab>('daily');
  const [shop, setShop] = useState<ShopSnapshotResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const loadShop = useCallback(async () => {
    setError(null);
    try {
      const data = await fetchShopApi();
      setShop(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Impossible de charger la boutique.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadShop();
  }, [loadShop]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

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
      setNotice(`${res.skin.name} débloqué !`);
    } catch (err) {
      audioEngine.playUiError();
      setError(err instanceof Error ? err.message : 'Achat impossible.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleEquipSkin = async (item: ShopSkinCatalogItem) => {
    if (busyKey) return;
    setError(null);
    setNotice(null);
    setBusyKey(`equip:${item.skin.id}`);
    try {
      const nextSkinId = item.equipped ? null : item.skin.id;
      await equipSkin(item.skin.characterId, nextSkinId);
      audioEngine.playSkinEquip();
      setShop((prev) =>
        prev
          ? {
              ...prev,
              skins: prev.skins.map((s) =>
                s.skin.characterId === item.skin.characterId
                  ? { ...s, equipped: s.skin.id === nextSkinId }
                  : s
              ),
            }
          : prev
      );
      setNotice(
        nextSkinId ? `${item.skin.name} équipé !` : 'Apparence classique rétablie.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Équipement impossible.');
    } finally {
      setBusyKey(null);
    }
  };

  const goldBalance = profile?.royalGold ?? 0;
  const crystalBalance = profile?.transcendentCrystals ?? 0;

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
          { id: 'daily', label: 'Offres du jour' },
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

      <div className="flex-1 min-h-0 overflow-y-auto mobile-scroll pr-0.5 space-y-3 pb-1">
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
          <section className="space-y-2.5">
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
        ) : shop && subTab === 'skins' ? (
          <section className="space-y-2.5">
            {shop.skins.length === 0 ? (
              <div className="mobile-bevel-panel p-4 text-center text-xs text-[#b8c6d0]">
                Aucune apparence disponible pour le moment.
              </div>
            ) : (
              shop.skins.map((item, idx) => {
                const { skin, owned, equipped, canPurchase } = item;
                const charDef = getCharacterDef(skin.characterId);
                const rarity = RARITY_STYLES[skin.rarity];
                const isGold = skin.price?.currency === 'royal_gold';
                const priceAmount = skin.price?.amount ?? 0;
                const canAfford = skin.price
                  ? (isGold ? goldBalance : crystalBalance) >= priceAmount
                  : false;
                const isBusy =
                  busyKey === `skin:${skin.id}` || busyKey === `equip:${skin.id}`;

                return (
                  <article
                    key={skin.id}
                    style={{
                      ['--stagger-delay' as string]: `${Math.min(idx, 8) * 35}ms`,
                    }}
                    className={[
                      'mobile-bevel-panel p-3 space-y-2.5 ui-stagger-item',
                      equipped ? 'border-[#0AC8B9]' : rarity.borderClass,
                    ].join(' ')}
                  >
                    <div className="flex items-start gap-2.5">
                      <div className="relative size-16 shrink-0 rounded-t-[26%] rounded-b-lg overflow-hidden border border-[#a88652] bg-[#091522] shadow">
                        <CardPortrait
                          cardArt={skin.portraitAsset}
                          alt={skin.name}
                          badge={charDef.visuals.placeholder.badge}
                          sizes="72px"
                        />
                      </div>

                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#f7d18a] truncate">
                          {rarity.label} · {charDef.name}
                        </div>
                        <h3 className="font-royal text-sm sm:text-base font-black uppercase text-[#fff5dd] truncate">
                          {skin.name}
                        </h3>
                        <p className="text-[11px] leading-snug text-[#b8c6d0]">
                          {skin.description}
                        </p>
                        {skin.vfx?.vfxSummary && (
                          <p className="text-[10.5px] italic text-[#76e8c6]">
                            {skin.vfx.vfxSummary}
                          </p>
                        )}
                      </div>

                      <div
                        title="Aperçu en combat"
                        className="w-14 h-16 shrink-0 rounded-lg bg-[#07121e] border border-[#61543f] flex flex-col items-center justify-center p-1 relative overflow-hidden"
                      >
                        <div className="w-9 h-2.5 rounded-full bg-[#0AC8B9]/25 border border-[#0AC8B9]/60 absolute bottom-1.5" />
                        <img
                          src={skin.spriteFrontUrl}
                          alt={`${skin.name} en jeu`}
                          className="relative z-10 w-11 h-11 object-contain drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)]"
                          draggable={false}
                        />
                      </div>
                    </div>

                    {owned ? (
                      <button
                        type="button"
                        disabled={busyKey !== null}
                        onClick={() => void handleToggleEquipSkin(item)}
                        className={[
                          'w-full min-h-[40px] px-3 font-royal font-black text-xs uppercase cursor-pointer transition disabled:opacity-50',
                          equipped
                            ? 'royal-blue-btn rounded-md'
                            : 'mobile-crown-btn',
                        ].join(' ')}
                      >
                        {isBusy
                          ? 'Mise à jour…'
                          : equipped
                            ? 'Équipée ✓ (Retirer)'
                            : 'Équiper l’apparence'}
                      </button>
                    ) : canPurchase && skin.price ? (
                      <button
                        type="button"
                        disabled={!canAfford || busyKey !== null}
                        onClick={() => void handleBuySkin(item)}
                        className={[
                          'w-full min-h-[40px] px-3 inline-flex items-center justify-center gap-1.5 font-royal font-black text-xs uppercase cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed',
                          canAfford
                            ? 'mobile-crown-btn'
                            : 'mobile-bevel-panel text-[#b8c6d0]',
                        ].join(' ')}
                      >
                        <span>{isBusy ? 'Achat…' : 'Acheter ·'}</span>
                        {isGold ? (
                          <RoyalGoldIcon className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <TranscendentCrystalIcon className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span className="tabular-nums">
                          {new Intl.NumberFormat('fr-FR').format(priceAmount)}
                        </span>
                      </button>
                    ) : (
                      <div className="w-full py-2 rounded-[5px] bg-[#091522] border border-[#61543f] text-center font-royal font-bold text-[10.5px] uppercase text-[#f7d18a]">
                        Déblocable via Quête Royale
                      </div>
                    )}
                  </article>
                );
              })
            )}
          </section>
        ) : null}
      </div>
    </>
  );
}
