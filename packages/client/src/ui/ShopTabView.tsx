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
import { AnimatedCounter } from './AnimatedCounter';
import { AudioToggleButton } from './AudioToggleButton';
import { CardPortrait } from './CardPortrait';
import { RoyalGoldIcon, TranscendentCrystalIcon } from './CurrencyIcons';
import { useRewardFeedback } from './RewardFeedbackProvider';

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
    badgeClass: 'bg-[#3B0764] border-[#C084FC]/75 text-[#F3E8FF]',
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
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

export function ShopTabView() {
  const { profile, equippedSkins, equipSkin, applyProfileSnapshot } = useProfile();
  const { triggerCelebrationBurst } = useRewardFeedback();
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
        err instanceof Error
          ? err.message
          : 'Impossible de charger la boutique.'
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
        nextSkinId
          ? `${item.skin.name} équipé !`
          : `Apparence classique rétablie.`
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
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="font-royal font-black text-xl tracking-wider text-[#FAF0D7] uppercase">
            Boutique Royale
          </h2>
          <p className="text-xs text-[#A09B8C]">
            Offres journalières &amp; apparences de champions
          </p>
        </div>
        <AudioToggleButton />
      </div>

      {profile && (
        <div className="royal-wood-panel rounded-xl px-3 py-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              data-reward-target="gold"
              className="px-2.5 py-0.5 rounded-full royal-stone-bar inline-flex items-center gap-1 font-royal font-black text-xs text-[#FACC15] tabular-nums"
            >
              <RoyalGoldIcon className="w-3.5 h-3.5 shrink-0" />
              <AnimatedCounter value={goldBalance} />
            </span>
            <span
              data-reward-target="crystals"
              className="px-2.5 py-0.5 rounded-full royal-stone-bar inline-flex items-center gap-1 font-royal font-black text-xs text-[#22D3EE] tabular-nums"
            >
              <TranscendentCrystalIcon className="w-3.5 h-3.5 shrink-0" />
              <AnimatedCounter value={crystalBalance} />
            </span>
          </div>
          {shop && (
            <span className="font-royal font-bold text-[10px] uppercase text-[#C8AA6E] tabular-nums">
              Reset {formatCountdown(shop.nextResetAt, nowMs)}
            </span>
          )}
        </div>
      )}

      {error && (
        <div className="royal-crimson-banner rounded-xl px-3 py-2 text-xs font-bold text-[#FFE4E6] flex items-center justify-between gap-2">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadShop()}
            className="px-2 py-0.5 rounded royal-stone-bar font-royal text-[10px] uppercase text-[#F0E6D2] cursor-pointer shrink-0"
          >
            Réessayer
          </button>
        </div>
      )}

      {notice && (
        <div className="rounded-xl bg-[#0A323C]/90 border border-[#0AC8B9]/75 px-3 py-2 text-xs font-bold text-[#CDFAFA]">
          {notice}
        </div>
      )}

      {loading && !shop ? (
        <div className="royal-wood-panel rounded-2xl p-5 text-center text-xs text-[#A09B8C]">
          Ouverture de l’échoppe royale…
        </div>
      ) : !profile ? (
        <div className="royal-wood-panel rounded-2xl p-4 text-center space-y-2">
          <div className="font-royal font-bold text-xs uppercase text-[#C8AA6E]">
            Mode Hors-Ligne
          </div>
          <p className="text-xs text-[#A09B8C]">
            Connecte-toi au serveur pour accéder aux offres du jour et débloquer de nouvelles apparences.
          </p>
        </div>
      ) : shop ? (
        <>
          {/* Section 1 : Boutique Journalière */}
          <section className="royal-wood-panel rounded-2xl p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-royal font-black text-xs uppercase tracking-wider text-[#C8AA6E]">
                Offres du Jour (Or Royal)
              </span>
              <span className="px-2 py-0.5 rounded-full royal-stone-bar font-royal font-bold text-[9.5px] uppercase text-[#0AC8B9] tabular-nums">
                ↺ {formatCountdown(shop.nextResetAt, nowMs)}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {shop.dailyOffers.map((offer, idx) => {
                const def = getCharacterDef(offer.cardId);
                const canAfford = goldBalance >= offer.priceGold;
                const isBuying = busyKey === `daily:${offer.slotIndex}`;
                const portrait = resolveCardPortraitArt(def.id, equippedSkins);

                return (
                  <div
                    key={offer.offerId}
                    style={{ ['--stagger-delay' as string]: `${Math.min(idx, 8) * 40}ms` }}
                    className={[
                      'relative rounded-xl p-3 flex flex-col justify-between gap-2.5 transition ui-stagger-item',
                      offer.purchased
                        ? 'royal-parchment opacity-75'
                        : 'royal-card-frame',
                    ].join(' ')}
                  >
                    {offer.discountPercent && !offer.purchased && (
                      <span className="absolute -top-1.5 right-1.5 z-20 px-1.5 py-0.5 rounded-full bg-[#881337] border border-[#FACC15]/80 font-royal font-black text-[8.5px] uppercase text-[#FEF08A] shadow">
                        -{offer.discountPercent}%
                      </span>
                    )}

                    <div className="flex items-center gap-2 min-w-0">
                      <div className="relative w-11 h-11 shrink-0 rounded-md overflow-hidden border border-[#785A28]/70 bg-[#060D1A]">
                        <CardPortrait
                          cardArt={portrait}
                          alt={def.name}
                          badge={def.visuals.placeholder.badge}
                          sizes="52px"
                        />
                        <span className="absolute bottom-0 right-0 px-1 rounded-tl bg-[#091428]/90 border-t border-l border-[#C8AA6E]/70 font-royal font-black text-[8px] text-[#FAF0D7] leading-tight">
                          N.{offer.currentLevel}
                        </span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="font-royal font-black text-xs uppercase text-[#FAF0D7] truncate">
                          {def.name}
                        </div>
                        <div className="font-royal font-bold text-[10.5px] text-[#0AC8B9] tabular-nums">
                          ×{offer.copies} copies
                        </div>
                      </div>
                    </div>

                    {offer.purchased ? (
                      <div className="w-full py-1.5 rounded-lg royal-stone-bar text-center font-royal font-black text-[10px] uppercase text-[#4ADE80]">
                        Acheté ✓
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={!canAfford || busyKey !== null}
                        onClick={() => void handleBuyDaily(offer.slotIndex)}
                        className={[
                          'w-full py-1.5 px-2 rounded-lg inline-flex items-center justify-center gap-1.5 font-royal font-black text-xs uppercase cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed',
                          canAfford ? 'royal-gold-btn' : 'royal-stone-bar text-[#A09B8C]',
                        ].join(' ')}
                      >
                        <RoyalGoldIcon className="w-3.5 h-3.5 shrink-0" />
                        <span className="tabular-nums">
                          {isBuying ? 'Achat…' : offer.priceGold}
                        </span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Section 2 : Apparences (Skins) */}
          <section className="royal-wood-panel rounded-2xl p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-royal font-black text-xs uppercase tracking-wider text-[#C8AA6E]">
                Apparences de Champions
              </span>
              <span className="text-[10.5px] font-semibold text-[#A09B8C]">
                100 % cosmétique
              </span>
            </div>

            <div className="space-y-3">
              {shop.skins.map((item, idx) => {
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
                  <div
                    key={skin.id}
                    style={{ ['--stagger-delay' as string]: `${Math.min(idx, 8) * 40}ms` }}
                    className={[
                      'royal-parchment rounded-xl p-3 space-y-2.5 border ui-stagger-item',
                      equipped ? 'border-[#0AC8B9]' : rarity.borderClass,
                    ].join(' ')}
                  >
                    <div className="flex items-start gap-2.5">
                      {/* Portrait de carte */}
                      <div className="relative w-16 h-16 shrink-0 rounded-lg overflow-hidden border border-[#C8AA6E]/75 bg-[#060D1A] shadow">
                        <CardPortrait
                          cardArt={skin.portraitAsset}
                          alt={skin.name}
                          badge={charDef.visuals.placeholder.badge}
                          sizes="72px"
                        />
                      </div>

                      {/* Infos du skin */}
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="font-royal font-black text-xs uppercase text-[#FAF0D7] truncate">
                            {skin.name}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded border font-royal font-bold text-[8.5px] uppercase shrink-0 ${rarity.badgeClass}`}
                          >
                            {rarity.label}
                          </span>
                        </div>
                        <p className="text-[11px] leading-snug text-[#E2D9C5]">
                          {skin.description}
                        </p>
                        {skin.vfx?.vfxSummary && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#1E293B]/90 border border-[#E2E8F0]/60 font-royal font-bold text-[9px] uppercase text-[#F8FAFC]">
                            ✦ {skin.vfx.vfxSummary}
                          </span>
                        )}
                      </div>

                      {/* Aperçu du sprite en jeu */}
                      <div
                        title="Aperçu en combat"
                        className="w-14 h-16 shrink-0 rounded-lg bg-[#060D1A]/90 border border-[#785A28]/60 flex flex-col items-center justify-center p-1 relative overflow-hidden"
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

                    {/* Action : Équipé / Équiper / Acheter / Quête */}
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <span className="text-[10px] font-royal font-bold uppercase text-[#A09B8C]">
                        Champion : <strong className="text-[#FAF0D7]">{charDef.name}</strong>
                      </span>

                      {owned ? (
                        <button
                          type="button"
                          disabled={busyKey !== null}
                          onClick={() => void handleToggleEquipSkin(item)}
                          className={[
                            'px-3 py-1.5 rounded-lg font-royal font-black text-[11px] uppercase cursor-pointer transition disabled:opacity-50',
                            equipped
                              ? 'royal-blue-btn border-[#0AC8B9]'
                              : 'royal-gold-btn',
                          ].join(' ')}
                        >
                          {isBusy
                            ? 'Mise à jour…'
                            : equipped
                              ? 'Équipé ✓ (Retirer)'
                              : 'Équiper'}
                        </button>
                      ) : canPurchase && skin.price ? (
                        <button
                          type="button"
                          disabled={!canAfford || busyKey !== null}
                          onClick={() => void handleBuySkin(item)}
                          className={[
                            'px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 font-royal font-black text-[11px] uppercase cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed',
                            canAfford ? 'royal-gold-btn' : 'royal-stone-bar text-[#A09B8C]',
                          ].join(' ')}
                        >
                          <span>{isBusy ? 'Achat…' : 'Acheter'}</span>
                          {isGold ? (
                            <RoyalGoldIcon className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <TranscendentCrystalIcon className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span className="tabular-nums">{priceAmount}</span>
                        </button>
                      ) : (
                        <span className="px-2.5 py-1 rounded-lg royal-stone-bar font-royal font-bold text-[10px] uppercase text-[#C8AA6E]">
                          Quête Royale
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      ) : null}
    </>
  );
}
