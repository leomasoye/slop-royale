import { useEffect, useState } from 'react';
import {
  CHEST_TIER_LABELS,
  formatChestSourceLabel,
  toKeyCounts,
} from '@slop-royale/shared';
import { audioEngine } from '../audio/AudioEngine';
import { useProfile } from '../context/ProfileContext';
import { useChestOpener } from '../hooks/useChestOpener';
import { ChestKeyPrepModal } from './ChestKeyPrepModal';
import { ChestOpeningModal } from './ChestOpeningModal';
import { ChestIcon, KeyIcon } from './CurrencyIcons';
import { MenuIcon } from './MobileMenuPrimitives';

function formatCountdownMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${h}h ${m.toString().padStart(2, '0')}m ${s.toString().padStart(2, '0')}s`;
}

export function ChestShelfWidget({
  embedded = false,
  onInspectKeys,
}: {
  embedded?: boolean;
  onInspectKeys?: () => void;
} = {}) {
  const {
    status,
    profile,
    equippedSkins,
    retryBootstrap,
    startGuestSession,
  } = useProfile();
  const opener = useChestOpener();
  const [nowMs, setNowMs] = useState(() => Date.now());

  const claimedToday = profile?.dailyChest.claimedToday ?? false;
  const nextResetAt = profile?.dailyChest.nextResetAt ?? 0;

  useEffect(() => {
    if (!claimedToday) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [claimedToday]);

  if (!profile) {
    return (
      <div className={embedded ? 'space-y-2.5' : 'mobile-bevel-panel p-3 space-y-2'}>
        <div className="mobile-bevel-panel p-3 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <ChestIcon tier="wooden" className="w-11 h-11 shrink-0 opacity-80" />
            <div className="min-w-0">
              <div className="font-royal font-black text-xs text-[#fff5dd] truncate">
                Coffre Quotidien
              </div>
              <div className="text-[11px] text-[#b8c6d0] leading-snug">
                {status === 'loading'
                  ? 'Chargement…'
                  : status === 'offline'
                    ? 'Serveur requis pour ouvrir les coffres.'
                    : 'Active un profil pour ouvrir tes coffres.'}
              </div>
            </div>
          </div>

          {status === 'offline' && (
            <button
              type="button"
              onClick={() => {
                audioEngine.playUiClick();
                void retryBootstrap();
              }}
              className="mobile-bevel-panel px-2.5 py-1.5 font-royal font-black text-[10px] uppercase text-[#fff5dd] shrink-0 cursor-pointer"
            >
              Réessayer
            </button>
          )}

          {status === 'signed_out' && (
            <button
              type="button"
              onClick={() => {
                audioEngine.playUiClick();
                void startGuestSession();
              }}
              className="mobile-crown-btn px-3 py-1.5 font-royal font-black text-[10px] uppercase shrink-0 cursor-pointer"
            >
              Activer
            </button>
          )}
        </div>
      </div>
    );
  }

  const remainingMs = Math.max(0, nextResetAt - nowMs);
  const unopened = profile.unopenedChests;
  const keyCounts = toKeyCounts(profile.inventory);

  return (
    <>
      <div className={embedded ? 'space-y-3' : 'mobile-bevel-panel p-3 space-y-2.5'}>
        {/* Coffre en Bois Quotidien */}
        <div className="mobile-bevel-panel p-3 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <ChestIcon
              tier="wooden"
              opened={claimedToday}
              className="w-11 h-11 shrink-0"
            />
            <div className="min-w-0">
              <div className="font-royal font-black text-xs text-[#fff5dd] truncate">
                Coffre en Bois Quotidien
              </div>
              <div className="text-[11px] text-[#b8c6d0] truncate tabular-nums">
                {claimedToday
                  ? `Prochain dans ${formatCountdownMs(remainingMs)}`
                  : 'Gratuit · Or, cartes & cristaux'}
              </div>
            </div>
          </div>

          {claimedToday ? (
            <span className="font-royal font-bold text-[10.5px] uppercase text-[#b8c6d0] shrink-0">
              Réclamé
            </span>
          ) : (
            <button
              type="button"
              disabled={opener.busyKey !== null}
              onClick={() => {
                audioEngine.playUiClick();
                void opener.requestOpenDaily();
              }}
              className="mobile-crown-btn px-3.5 py-1.5 font-royal font-black text-[11px] uppercase shrink-0 cursor-pointer disabled:opacity-60"
            >
              {opener.busyKey === 'daily' ? '…' : 'Ouvrir'}
            </button>
          )}
        </div>

        {/* Coffres en réserve */}
        {unopened.length > 0 && (
          <div className="mobile-bevel-panel p-3 space-y-2">
            <div className="font-royal font-bold text-[10.5px] uppercase tracking-wider text-[#f7d18a]">
              Réserve ({unopened.length})
            </div>
            <div className="divide-y divide-[#61543f]/40">
              {unopened.map((chest) => {
                const isCrystal = chest.tier === 'crystal';
                const hasCrystalKey = keyCounts.crystal_key >= 1;

                return (
                  <div
                    key={chest.id}
                    className={[
                      'py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2',
                      isCrystal ? 'rounded-lg bg-[#0c2234]/75 px-2 -mx-1 my-1 border border-[#22D3EE]/50' : '',
                    ].join(' ')}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <ChestIcon tier={chest.tier} className="w-9 h-9 shrink-0" />
                      <div className="min-w-0">
                        <div
                          className={[
                            'font-royal font-black text-xs truncate',
                            isCrystal ? 'text-[#A5F3FC]' : 'text-[#fff5dd]',
                          ].join(' ')}
                        >
                          {CHEST_TIER_LABELS[chest.tier]}
                        </div>
                        {isCrystal ? (
                          <div
                            className={[
                              'inline-flex items-center gap-1 text-[10.5px] font-bold tabular-nums',
                              hasCrystalKey ? 'text-[#67E8F9]' : 'text-[#FB7185]',
                            ].join(' ')}
                          >
                            <KeyIcon itemId="crystal_key" className="w-3.5 h-3.5 shrink-0" />
                            <span>Clé de Cristal : {keyCounts.crystal_key}/1</span>
                          </div>
                        ) : (
                          <div className="text-[10.5px] text-[#76e8c6] truncate">
                            {formatChestSourceLabel(chest.source)}
                          </div>
                        )}
                      </div>
                    </div>

                    {isCrystal && !hasCrystalKey ? (
                      <button
                        type="button"
                        onClick={() => {
                          audioEngine.playUiClick();
                          if (onInspectKeys) {
                            onInspectKeys();
                          } else {
                            void opener.requestOpenChest(chest);
                          }
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-[#231124] border border-[#FB7185]/65 font-royal font-bold text-[10px] uppercase text-[#FFE4E6] inline-flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        <MenuIcon name="lock" size={11} />
                        <span>Clé requise</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={opener.busyKey !== null}
                        onClick={() => {
                          audioEngine.playUiClick();
                          void opener.requestOpenChest(chest);
                        }}
                        className="mobile-crown-btn px-3 py-1.5 font-royal font-black text-[10.5px] uppercase shrink-0 cursor-pointer inline-flex items-center gap-1"
                      >
                        {isCrystal && (
                          <KeyIcon itemId="crystal_key" className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>
                          {opener.busyKey === chest.id
                            ? '…'
                            : isCrystal
                              ? 'Ouvrir (1)'
                              : 'Ouvrir'}
                        </span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {opener.error && (
          <div className="royal-crimson-banner rounded-lg px-2.5 py-1.5 text-[11px] font-semibold flex items-center justify-between gap-2">
            <span>{opener.error}</span>
            <button
              type="button"
              onClick={() => opener.setError(null)}
              aria-label="Fermer l'erreur"
              className="font-bold px-1 cursor-pointer"
            >
              ×
            </button>
          </div>
        )}
      </div>

      {opener.pendingPrep && (
        <ChestKeyPrepModal
          tier={opener.pendingPrep.tier}
          source={opener.pendingPrep.source}
          inventory={profile.inventory}
          ownedCards={profile.cards}
          equippedSkins={equippedSkins}
          busy={opener.busyKey !== null}
          onConfirm={(opts) => void opener.confirmPrep(opts)}
          onClose={opener.closePrep}
        />
      )}

      {opener.activeChest && (
        <ChestOpeningModal
          reward={opener.activeChest.reward}
          onClaim={opener.claimActiveChest}
          onClose={opener.closeActiveChest}
        />
      )}
    </>
  );
}
