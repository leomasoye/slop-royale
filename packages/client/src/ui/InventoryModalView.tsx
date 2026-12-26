import { useMemo, useState } from 'react';
import {
  getAllKeyItemDefs,
  getTotalKeyCount,
  toKeyCounts,
  type KeyItemId,
} from '@slop-royale/shared';
import { audioEngine } from '../audio/AudioEngine';
import { useProfile } from '../context/ProfileContext';
import { AnimatedCounter } from './AnimatedCounter';
import { ChestShelfWidget } from './ChestShelfWidget';
import {
  KeyIcon,
  RoyalGoldIcon,
  TranscendentCrystalIcon,
} from './CurrencyIcons';
import { CurrencyInfoModal, type CurrencyInfoKind } from './CurrencyInfoModal';
import { MenuIcon, SegmentedControl } from './MobileMenuPrimitives';
import { RarityCrest } from './RarityCrest';

export type InventorySubTab = 'chests' | 'items';

interface InventoryModalViewProps {
  initialTab?: InventorySubTab;
}

export function InventoryModalView({
  initialTab = 'chests',
}: InventoryModalViewProps) {
  const { profile } = useProfile();
  const [subTab, setSubTab] = useState<InventorySubTab>(initialTab);
  const [currencyInfo, setCurrencyInfo] = useState<CurrencyInfoKind | null>(null);

  const keyDefs = useMemo(() => getAllKeyItemDefs(), []);
  const keyCounts = useMemo(() => toKeyCounts(profile?.inventory), [profile?.inventory]);
  const totalKeys = useMemo(() => getTotalKeyCount(profile?.inventory), [profile?.inventory]);

  const pendingChestsCount = profile
    ? (!profile.dailyChest.claimedToday ? 1 : 0) + profile.unopenedChests.length
    : 0;
  const hasStandardChest = Boolean(
    profile &&
      (!profile.dailyChest.claimedToday ||
        profile.unopenedChests.some((c) => c.tier !== 'crystal'))
  );
  const hasCrystalChest = Boolean(
    profile && profile.unopenedChests.some((c) => c.tier === 'crystal')
  );

  return (
    <>
      <SegmentedControl
        label="Sections de l’inventaire"
        options={[
          {
            id: 'chests',
            label: 'Coffres',
            badge: pendingChestsCount > 0 ? pendingChestsCount : undefined,
          },
          {
            id: 'items',
            label: 'Clés & Ressources',
            badge: totalKeys > 0 ? totalKeys : undefined,
          },
        ]}
        value={subTab}
        onChange={setSubTab}
        size="sm"
      />

      {subTab === 'chests' ? (
        <div className="space-y-2.5">
          {/* Trousseau de clés compact */}
          {profile && (
            <button
              type="button"
              onClick={() => {
                audioEngine.playUiClick();
                setSubTab('items');
              }}
              className="w-full mobile-bevel-panel px-2.5 py-2 flex items-center justify-between gap-2 text-left cursor-pointer hover:border-[#C8AA6E]"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                {keyDefs.map((def) => {
                  const qty = keyCounts[def.id as KeyItemId];
                  return (
                    <span
                      key={def.id}
                      title={`${def.name} : ${qty}`}
                      className={[
                        'inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-royal font-black text-[10.5px] tabular-nums',
                        qty > 0
                          ? 'bg-[#091522] text-[#fff5dd]'
                          : 'bg-[#07101b] text-[#64748b] opacity-75',
                      ].join(' ')}
                      style={{
                        borderColor: qty > 0 ? def.accentHex : '#334155',
                      }}
                    >
                      <KeyIcon itemId={def.id} className="w-4 h-4 shrink-0" />
                      <span>×{qty}</span>
                    </span>
                  );
                })}
              </div>
              <span className="inline-flex items-center gap-0.5 font-royal font-bold text-[10px] uppercase text-[#abe0f7] shrink-0">
                <span>Détails</span>
                <MenuIcon name="right" size={13} />
              </span>
            </button>
          )}

          <ChestShelfWidget
            embedded
            onInspectKeys={() => setSubTab('items')}
          />
        </div>
      ) : (
        <div className="space-y-3">
          {/* Ressources Royales */}
          <section className="space-y-1.5">
            <h3 className="font-royal font-bold text-[10.5px] uppercase tracking-wider text-[#f7d18a] px-0.5">
              Ressources Royales
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  audioEngine.playUiClick();
                  setCurrencyInfo('gold');
                }}
                className="mobile-bevel-panel p-2.5 flex items-center gap-2.5 text-left cursor-pointer hover:border-[#f7d18a]"
              >
                <div className="size-10 rounded-lg bg-[#2d2207] border border-[#d3a459] flex items-center justify-center shrink-0">
                  <RoyalGoldIcon className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <div className="font-royal font-black text-sm text-[#f7d18a] tabular-nums">
                    <AnimatedCounter value={profile?.royalGold ?? 0} />
                  </div>
                  <div className="font-royal font-bold text-[9.5px] uppercase text-[#cbd5e1] truncate">
                    Or Royal
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  audioEngine.playUiClick();
                  setCurrencyInfo('crystals');
                }}
                className="mobile-bevel-panel p-2.5 flex items-center gap-2.5 text-left cursor-pointer hover:border-[#76e8c6]"
              >
                <div className="size-10 rounded-lg bg-[#082e3a] border border-[#0ac8b9] flex items-center justify-center shrink-0">
                  <TranscendentCrystalIcon className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <div className="font-royal font-black text-sm text-[#76e8c6] tabular-nums">
                    <AnimatedCounter value={profile?.transcendentCrystals ?? 0} />
                  </div>
                  <div className="font-royal font-bold text-[9.5px] uppercase text-[#cbd5e1] truncate">
                    Cristaux
                  </div>
                </div>
              </button>
            </div>
          </section>

          {/* Clés Royales */}
          <section className="space-y-2">
            <div className="flex items-center justify-between px-0.5">
              <h3 className="font-royal font-bold text-[10.5px] uppercase tracking-wider text-[#f7d18a]">
                Clés Royales
              </h3>
              <span className="font-royal font-bold text-[10px] text-[#b8c6d0] tabular-nums">
                {totalKeys} en poche
              </span>
            </div>

            <div className="space-y-2">
              {keyDefs.map((def) => {
                const qty = keyCounts[def.id as KeyItemId];
                const canUseNow =
                  qty > 0 &&
                  (def.mandatoryForCrystal ? hasCrystalChest : hasStandardChest);

                return (
                  <article
                    key={def.id}
                    className={[
                      'mobile-bevel-panel p-3 space-y-2 border',
                      qty > 0 ? '' : 'opacity-80',
                    ].join(' ')}
                    style={{
                      borderColor: qty > 0 ? def.borderHex : '#47556966',
                    }}
                  >
                    <div className="flex items-start gap-2.5">
                      <div
                        className="relative size-12 rounded-xl border-2 flex items-center justify-center shrink-0"
                        style={{
                          backgroundColor: def.bgHex,
                          borderColor: qty > 0 ? def.accentHex : '#475569',
                        }}
                      >
                        <KeyIcon
                          itemId={def.id}
                          className={`w-8 h-8 ${qty > 0 ? '' : 'opacity-45 grayscale'}`}
                        />
                        <span
                          className="absolute -bottom-1.5 -right-1.5 px-1.5 py-0.5 rounded bg-[#091522] border font-royal font-black text-[9.5px] leading-none tabular-nums"
                          style={{
                            borderColor: qty > 0 ? def.accentHex : '#475569',
                            color: qty > 0 ? def.accentHex : '#94a3b8',
                          }}
                        >
                          ×{qty}
                        </span>
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <h4
                            className="font-royal font-black text-xs uppercase truncate"
                            style={{ color: qty > 0 ? '#fff5dd' : '#cbd5e1' }}
                          >
                            {def.name}
                          </h4>
                          <RarityCrest rarity={def.rarity} size="xs" />
                        </div>
                        <p className="text-[11px] text-[#cbd5e1] leading-snug">
                          {def.description}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#61543f]/35">
                      <span className="text-[10px] font-semibold text-[#94a3b8] truncate">
                        {def.howToObtain}
                      </span>
                      {canUseNow && (
                        <button
                          type="button"
                          onClick={() => {
                            audioEngine.playUiClick();
                            setSubTab('chests');
                          }}
                          className="px-2.5 py-1 rounded-lg mobile-crown-btn font-royal font-black text-[9.5px] uppercase shrink-0 cursor-pointer inline-flex items-center gap-1"
                        >
                          <span>Utiliser</span>
                          <MenuIcon name="right" size={12} />
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        </div>
      )}

      <CurrencyInfoModal
        kind={currencyInfo}
        onClose={() => setCurrencyInfo(null)}
        royalGold={profile?.royalGold ?? 0}
        transcendentCrystals={profile?.transcendentCrystals ?? 0}
      />
    </>
  );
}
