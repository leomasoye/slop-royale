import {
  PVE_ENERGY_GOLD_COST,
  type PveEnergyState,
} from '@slop-royale/shared';
import { audioEngine } from '../audio/AudioEngine';
import { RoyalGoldIcon, TranscendentCrystalIcon } from './CurrencyIcons';

export type CurrencyInfoKind = 'gold' | 'crystals' | 'energy';

interface CurrencyInfoModalProps {
  kind: CurrencyInfoKind | null;
  onClose: () => void;
  royalGold?: number;
  transcendentCrystals?: number;
  energyState?: PveEnergyState | null;
  nowMs?: number;
  onBuyEnergy?: (amount: number) => void | Promise<void>;
  buyingEnergy?: boolean;
  buyEnergyError?: string | null;
  buyEnergySuccess?: string | null;
}

function formatRegenCountdown(nextRegenAt: number | null, nowMs: number): string {
  if (nextRegenAt === null) return '';
  const remSec = Math.max(0, Math.ceil((nextRegenAt - nowMs) / 1000));
  const m = Math.floor(remSec / 60);
  const s = remSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function CurrencyInfoModal({
  kind,
  onClose,
  royalGold = 0,
  transcendentCrystals = 0,
  energyState = null,
  nowMs = Date.now(),
  onBuyEnergy,
  buyingEnergy = false,
  buyEnergyError = null,
  buyEnergySuccess = null,
}: CurrencyInfoModalProps) {
  if (!kind) return null;

  const isGold = kind === 'gold';
  const isCrystals = kind === 'crystals';
  const isEnergy = kind === 'energy';

  const title = isGold
    ? 'Or Royal'
    : isCrystals
      ? 'Cristaux Transcendants'
      : 'Énergie Solo';

  const balanceLabel = isGold
    ? royalGold.toLocaleString('fr-FR')
    : isCrystals
      ? transcendentCrystals.toLocaleString('fr-FR')
      : energyState
        ? `${energyState.energy} / ${energyState.max}`
        : '—';

  const accentHex = isGold ? '#f7d18a' : isCrystals ? '#76e8c6' : '#facc15';
  const medalBg = isGold
    ? 'bg-[#2d2207] border-[#d3a459]'
    : isCrystals
      ? 'bg-[#082e3a] border-[#0ac8b9]'
      : 'bg-[#1f2937] border-[#facc15]';

  const usageText = isGold
    ? 'Améliorer tes cartes et acheter les offres en or dans la boutique.'
    : isCrystals
      ? 'Débloquer des skins exclusifs et des offres spéciales en boutique.'
      : 'Lancer un combat dans la campagne Solo (1 énergie par tentative).';

  const sourceText = isGold
    ? 'Coffres, victoires en Classé ou Partie rapide, quêtes et campagne Solo.'
    : isCrystals
      ? 'Montées de ligue, quêtes, coffres et premières victoires en campagne Solo.'
      : 'Se recharge automatiquement (+3 par heure, soit 1 toutes les 20 min) jusqu’à 10 maximum.';

  const energyCountdown =
    isEnergy && energyState && energyState.energy < energyState.max
      ? formatRegenCountdown(energyState.nextRegenAt, nowMs)
      : '';

  const missingEnergy =
    isEnergy && energyState ? Math.max(0, energyState.max - energyState.energy) : 0;
  const fillAllCost = missingEnergy * PVE_ENERGY_GOLD_COST;
  const canBuyOne = missingEnergy >= 1 && royalGold >= PVE_ENERGY_GOLD_COST && !buyingEnergy;
  const canBuyAll = missingEnergy >= 2 && royalGold >= fillAllCost && !buyingEnergy;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="currency-info-title"
      onClick={() => {
        audioEngine.playUiClose();
        onClose();
      }}
    >
      <div
        className="w-full max-w-[360px] royal-wood-panel rounded-2xl p-4 space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        {/* En-tête visuel avec médaillon et solde */}
        <div className="flex items-center gap-3">
          <div
            className={[
              'size-14 rounded-xl border-2 flex items-center justify-center shrink-0 shadow-[0_6px_16px_rgba(0,0,0,0.5)]',
              medalBg,
            ].join(' ')}
          >
            {isGold && <RoyalGoldIcon className="w-8 h-8" />}
            {isCrystals && <TranscendentCrystalIcon className="w-8 h-8" />}
            {isEnergy && (
              <svg
                viewBox="0 0 24 24"
                className="w-8 h-8 text-[#FACC15] drop-shadow-[0_0_8px_rgba(250,204,21,0.45)]"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M13 2L4.5 13H11l-1 9 9.5-12H13l0-8z" />
              </svg>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <h3
              id="currency-info-title"
              className="font-royal font-black text-base uppercase tracking-wide text-[#fff5dd] truncate"
            >
              {title}
            </h3>
            <div
              className="font-royal font-black text-2xl leading-tight tabular-nums"
              style={{ color: accentHex }}
            >
              {balanceLabel}
            </div>
            {energyCountdown && (
              <div className="text-[11px] font-semibold text-[#cbd5e1] tabular-nums">
                Prochain point dans {energyCountdown}
              </div>
            )}
          </div>
        </div>

        {/* Jauge segmentée pour l'énergie */}
        {isEnergy && energyState && (
          <div className="grid grid-cols-10 gap-1" aria-hidden="true">
            {Array.from({ length: energyState.max }).map((_, idx) => {
              const filled = idx < energyState.energy;
              return (
                <span
                  key={idx}
                  className={[
                    'h-2.5 rounded-sm border transition-colors',
                    filled
                      ? 'bg-[#facc15] border-[#fef08a] shadow-[0_0_6px_rgba(250,204,21,0.45)]'
                      : 'bg-[#091522] border-[#475569]/70',
                  ].join(' ')}
                />
              );
            })}
          </div>
        )}

        {/* Recharge d'énergie avec de l'Or Royal */}
        {isEnergy && energyState && onBuyEnergy && (
          <div className="mobile-bevel-panel p-2.5 space-y-2 border border-[#d3a459]/45">
            <div className="flex items-center justify-between gap-2">
              <div className="font-royal font-black text-[10.5px] uppercase tracking-wider text-[#f7d18a]">
                Recharger avec de l&apos;Or
              </div>
              <div className="inline-flex items-center gap-1 font-royal text-[11px] font-black text-[#fff5dd] tabular-nums">
                <RoyalGoldIcon className="w-3.5 h-3.5" />
                <span>{royalGold.toLocaleString('fr-FR')}</span>
              </div>
            </div>

            {missingEnergy === 0 ? (
              <div className="text-[11px] font-semibold text-[#76e8c6]">
                Énergie déjà au maximum ({energyState.max}/{energyState.max}).
              </div>
            ) : (
              <div className="space-y-1.5">
                <button
                  type="button"
                  disabled={!canBuyOne}
                  onClick={() => {
                    audioEngine.playUiConfirm();
                    void onBuyEnergy(1);
                  }}
                  className={[
                    'w-full min-h-[38px] px-3 rounded-lg flex items-center justify-between gap-2 font-royal text-xs font-black uppercase tracking-wide transition',
                    canBuyOne
                      ? 'royal-gold-btn cursor-pointer'
                      : 'bg-[#0f172a] border border-[#334155] text-[#64748b] cursor-not-allowed',
                  ].join(' ')}
                >
                  <span>{buyingEnergy ? 'Achat en cours…' : '+1 Énergie'}</span>
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <RoyalGoldIcon className="w-3.5 h-3.5" />
                    {PVE_ENERGY_GOLD_COST}
                  </span>
                </button>

                {missingEnergy >= 2 && (
                  <button
                    type="button"
                    disabled={!canBuyAll}
                    onClick={() => {
                      audioEngine.playUiConfirm();
                      void onBuyEnergy(missingEnergy);
                    }}
                    className={[
                      'w-full min-h-[34px] px-3 rounded-lg flex items-center justify-between gap-2 font-royal text-[11px] font-black uppercase tracking-wide border transition',
                      canBuyAll
                        ? 'bg-[#17334c] border-[#f7d18a]/75 text-[#fff5dd] hover:border-[#facc15] cursor-pointer'
                        : 'bg-[#0f172a] border-[#334155] text-[#64748b] cursor-not-allowed',
                    ].join(' ')}
                  >
                    <span>Tout recharger (+{missingEnergy})</span>
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <RoyalGoldIcon className="w-3.5 h-3.5" />
                      {fillAllCost.toLocaleString('fr-FR')}
                    </span>
                  </button>
                )}

                {royalGold < PVE_ENERGY_GOLD_COST && (
                  <div className="text-[10.5px] font-semibold text-[#fb7185]">
                    Or insuffisant ({PVE_ENERGY_GOLD_COST} Or requis par énergie).
                  </div>
                )}
              </div>
            )}

            {buyEnergyError && (
              <div className="text-[11px] font-semibold text-[#fb7185]">
                {buyEnergyError}
              </div>
            )}
            {buyEnergySuccess && (
              <div className="text-[11px] font-semibold text-[#76e8c6]">
                {buyEnergySuccess}
              </div>
            )}
          </div>
        )}

        {/* Deux cartes explicatives */}
        <div className="space-y-2">
          <div className="mobile-bevel-panel p-2.5 space-y-0.5">
            <div className="font-royal font-black text-[10px] uppercase tracking-wider text-[#f7d18a]">
              À quoi ça sert
            </div>
            <p className="text-xs text-[#e2e8f0] leading-relaxed">{usageText}</p>
          </div>
          <div className="mobile-bevel-panel p-2.5 space-y-0.5">
            <div className="font-royal font-black text-[10px] uppercase tracking-wider text-[#76e8c6]">
              Comment en obtenir
            </div>
            <p className="text-xs text-[#e2e8f0] leading-relaxed">{sourceText}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            audioEngine.playUiClose();
            onClose();
          }}
          className="mobile-crown-btn w-full min-h-[40px] px-4 font-royal font-black text-xs uppercase tracking-wider cursor-pointer"
        >
          Compris
        </button>
      </div>
    </div>
  );
}
