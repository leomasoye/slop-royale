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

export function ChestShelfWidget() {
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
      <div className="royal-wood-panel rounded-2xl p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="font-royal font-black text-xs uppercase tracking-wider text-[#C8AA6E]">
            Trésor &amp; Coffres
          </span>
          <span className="px-2 py-0.5 rounded-full royal-stone-bar font-royal font-bold text-[9.5px] uppercase text-[#0AC8B9]">
            Ouverture instantanée
          </span>
        </div>

        <div className="royal-parchment rounded-xl p-2.5 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <ChestIcon tier="wooden" className="w-11 h-11 shrink-0 opacity-80" />
            <div className="min-w-0">
              <div className="font-royal font-black text-xs text-[#FAF0D7] truncate">
                Coffre en Bois Quotidien
              </div>
              <div className="text-[11px] text-[#A09B8C] leading-snug">
                {status === 'loading'
                  ? 'Chargement de ton trésor…'
                  : status === 'offline'
                    ? 'Serveur Worker/D1 requis pour ouvrir les coffres.'
                    : 'Active un profil invité ou connecte-toi pour ouvrir tes coffres.'}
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
              className="px-2.5 py-1.5 rounded-lg royal-stone-bar font-royal font-black text-[10px] uppercase text-[#FAF0D7] shrink-0 cursor-pointer"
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
              className="px-2.5 py-1.5 rounded-lg royal-gold-btn font-royal font-black text-[10px] uppercase shrink-0 cursor-pointer"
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
      <div className="royal-wood-panel rounded-2xl p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-royal font-black text-xs uppercase tracking-wider text-[#C8AA6E]">
            Trésor &amp; Coffres
          </span>
          <span className="px-2 py-0.5 rounded-full royal-stone-bar font-royal font-bold text-[9.5px] uppercase text-[#0AC8B9]">
            Ouverture instantanée
          </span>
        </div>

        {/* Coffre en Bois Quotidien */}
        <div className="royal-parchment rounded-xl p-2.5 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <ChestIcon
              tier="wooden"
              opened={claimedToday}
              className="w-11 h-11 shrink-0"
            />
            <div className="min-w-0">
              <div className="font-royal font-black text-xs text-[#FAF0D7] truncate">
                Coffre en Bois Quotidien
              </div>
              <div className="text-[11px] text-[#A09B8C] truncate tabular-nums">
                {claimedToday
                  ? `Prochain dans ${formatCountdownMs(remainingMs)}`
                  : 'Gratuit · Or, cartes & chance de cristaux'}
              </div>
            </div>
          </div>

          {claimedToday ? (
            <span className="px-2.5 py-1.5 rounded-lg royal-stone-bar font-royal font-bold text-[10px] uppercase text-[#A09B8C] shrink-0">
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
              className="px-3 py-1.5 rounded-lg royal-gold-btn font-royal font-black text-[11px] uppercase shrink-0 cursor-pointer disabled:opacity-60"
            >
              {busyKey === 'daily' ? '…' : 'Ouvrir'}
            </button>
          )}
        </div>

        {/* Coffres en réserve (ouverture instantanée) */}
        {unopened.length > 0 && (
          <div className="space-y-1.5">
            <div className="font-royal font-bold text-[10px] uppercase tracking-wider text-[#A09B8C] px-0.5">
              Coffres en réserve ({unopened.length})
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              {unopened.map((chest) => (
                <div
                  key={chest.id}
                  className="rounded-xl bg-[#0A1628]/90 border border-[#C8AA6E]/45 p-2 flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <ChestIcon tier={chest.tier} className="w-9 h-9 shrink-0" />
                    <div className="min-w-0">
                      <div className="font-royal font-black text-[11px] text-[#FAF0D7] truncate">
                        {CHEST_TIER_LABELS[chest.tier]}
                      </div>
                      <div className="text-[10px] text-[#0AC8B9] truncate">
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
                    className="px-3 py-1.5 rounded-lg royal-blue-btn font-royal font-black text-[10px] uppercase shrink-0 cursor-pointer"
                  >
                    {busyKey === chest.id ? '…' : 'Ouvrir'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-lg bg-[#4C0519]/90 border border-[#FB7185]/60 px-2.5 py-1.5 text-[11px] font-semibold text-[#FFE4E6] flex items-center justify-between gap-2">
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
