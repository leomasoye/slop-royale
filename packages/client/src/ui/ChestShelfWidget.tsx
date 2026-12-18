import { useEffect, useState } from 'react';
import {
  CHEST_TIER_LABELS,
  formatChestSourceLabel,
  type ChestOpenReward,
} from '@slop-royale/shared';
import { audioEngine } from '../audio/AudioEngine';
import { useProfile } from '../context/ProfileContext';
import { ChestOpeningModal } from './ChestOpeningModal';
import { ChestIcon } from './CurrencyIcons';

function formatCountdownMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${h}h ${m.toString().padStart(2, '0')}m ${s.toString().padStart(2, '0')}s`;
}

export function ChestShelfWidget({ embedded = false }: { embedded?: boolean } = {}) {
  const {
    status,
    profile,
    retryBootstrap,
    startGuestSession,
    previewDailyChest,
    claimDailyChest,
    previewChest,
    openChest,
  } = useProfile();
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeChest, setActiveChest] = useState<{
    kind: 'daily' | 'chest';
    chestId?: string;
    reward: ChestOpenReward;
  } | null>(null);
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

  const handleClaimDaily = async () => {
    if (busyKey) return;
    setError(null);
    setBusyKey('daily');
    try {
      const res = await previewDailyChest();
      setActiveChest({ kind: 'daily', reward: res.reward });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Impossible d’ouvrir le coffre quotidien.'
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleOpenChest = async (chestId: string) => {
    if (busyKey) return;
    setError(null);
    setBusyKey(chestId);
    try {
      const res = await previewChest(chestId);
      setActiveChest({ kind: 'chest', chestId, reward: res.reward });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible d’ouvrir ce coffre.');
    } finally {
      setBusyKey(null);
    }
  };

  const remainingMs = Math.max(0, nextResetAt - nowMs);
  const unopened = profile.unopenedChests;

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
              disabled={busyKey !== null}
              onClick={() => {
                audioEngine.playUiClick();
                void handleClaimDaily();
              }}
              className="mobile-crown-btn px-3.5 py-1.5 font-royal font-black text-[11px] uppercase shrink-0 cursor-pointer disabled:opacity-60"
            >
              {busyKey === 'daily' ? '…' : 'Ouvrir'}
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
              {unopened.map((chest) => (
                <div
                  key={chest.id}
                  className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <ChestIcon tier={chest.tier} className="w-9 h-9 shrink-0" />
                    <div className="min-w-0">
                      <div className="font-royal font-black text-xs text-[#fff5dd] truncate">
                        {CHEST_TIER_LABELS[chest.tier]}
                      </div>
                      <div className="text-[10.5px] text-[#76e8c6] truncate">
                        {formatChestSourceLabel(chest.source)}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() => {
                      audioEngine.playUiClick();
                      void handleOpenChest(chest.id);
                    }}
                    className="mobile-crown-btn px-3 py-1.5 font-royal font-black text-[10.5px] uppercase shrink-0 cursor-pointer"
                  >
                    {busyKey === chest.id ? '…' : 'Ouvrir'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {error && (
          <div className="royal-crimson-banner rounded-lg px-2.5 py-1.5 text-[11px] font-semibold flex items-center justify-between gap-2">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              aria-label="Fermer l'erreur"
              className="font-bold px-1 cursor-pointer"
            >
              ×
            </button>
          </div>
        )}
      </div>

      {activeChest && (
        <ChestOpeningModal
          reward={activeChest.reward}
          onClaim={async () => {
            if (activeChest.kind === 'daily') {
              await claimDailyChest();
            } else if (activeChest.chestId) {
              await openChest(activeChest.chestId);
            }
          }}
          onClose={() => setActiveChest(null)}
        />
      )}
    </>
  );
}
