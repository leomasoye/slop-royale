import type { TeamId } from '@slop-royale/shared';

interface MatchEndModalProps {
  winner: TeamId | 'draw';
  myHp: number;
  myMaxHp: number;
  enemyHp: number;
  enemyMaxHp: number;
  isOnline?: boolean;
  myRematchVoted?: boolean;
  opponentRematchVoted?: boolean;
  opponentConnected?: boolean;
  onRematch: () => void;
  onMenu: () => void;
}

export function MatchEndModal({
  winner,
  myHp,
  myMaxHp,
  enemyHp,
  enemyMaxHp,
  isOnline = false,
  myRematchVoted = false,
  opponentRematchVoted = false,
  opponentConnected = true,
  onRematch,
  onMenu,
}: MatchEndModalProps) {
  const isVictory = winner === 0;
  const isDraw = winner === 'draw';

  const title = isVictory ? 'VICTOIRE ROYALE' : isDraw ? 'ÉGALITÉ' : 'DÉFAITE';
  const subtitle = isVictory
    ? 'Le donjon ennemi est réduit en cendres.'
    : isDraw
      ? 'Les deux royaumes tiennent toujours.'
      : 'Ton donjon est tombé. Relevez la bannière !';

  const rematchLabel = !isOnline
    ? 'Revanche'
    : myRematchVoted
      ? 'En attente (1/2)…'
      : opponentRematchVoted
        ? 'Accepter (1/2)'
        : 'Revanche';

  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#140B05]/75 px-5">
      <div className="w-full max-w-xs royal-wood-panel rounded-2xl p-4 space-y-4">
        <div
          className={[
            'rounded-xl py-3 px-4 text-center -mt-7',
            isVictory
              ? 'royal-gold-btn'
              : isDraw
                ? 'royal-stone-bar text-[#FEF3C7]'
                : 'royal-crimson-banner text-[#FEF3C7]',
          ].join(' ')}
        >
          <h2 className="font-royal font-black text-xl uppercase tracking-wide">{title}</h2>
          <p className="text-xs font-bold opacity-90 mt-0.5">{subtitle}</p>
        </div>

        <div className="royal-parchment rounded-xl p-3 space-y-2.5">
          <div className="space-y-1">
            <div className="flex justify-between text-xs font-royal font-bold uppercase text-[#1E3A8A]">
              <span>Ton Donjon</span>
              <span>
                {Math.ceil(myHp)} / {myMaxHp}
              </span>
            </div>
            <div className="h-3 bg-[#1A0F07] rounded overflow-hidden p-[2px]">
              <div
                className="h-full bg-gradient-to-r from-[#1D4ED8] to-[#60A5FA] rounded-sm"
                style={{ width: `${Math.max(0, (myHp / myMaxHp) * 100)}%` }}
              />
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-xs font-royal font-bold uppercase text-[#991B1B]">
              <span>{isOnline ? 'Donjon Ami' : 'Donjon Ennemi'}</span>
              <span>
                {Math.ceil(enemyHp)} / {enemyMaxHp}
              </span>
            </div>
            <div className="h-3 bg-[#1A0F07] rounded overflow-hidden p-[2px]">
              <div
                className="h-full bg-gradient-to-r from-[#B91C1C] to-[#F87171] rounded-sm"
                style={{ width: `${Math.max(0, (enemyHp / enemyMaxHp) * 100)}%` }}
              />
            </div>
          </div>

          {isOnline && (
            <div className="pt-1 text-center text-xs font-bold text-[#78350F]">
              {!opponentConnected
                ? 'Ton ami a quitté le salon.'
                : opponentRematchVoted && !myRematchVoted
                  ? 'Ton ami demande une revanche !'
                  : myRematchVoted
                    ? 'En attente de la confirmation de ton ami…'
                    : null}
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onMenu}
            className="py-2.5 px-3 rounded-xl royal-stone-bar font-royal font-bold text-xs uppercase text-[#FEF3C7] cursor-pointer"
          >
            Menu
          </button>
          <button
            type="button"
            disabled={isOnline && (myRematchVoted || !opponentConnected)}
            onClick={onRematch}
            className="py-2.5 px-3 rounded-xl royal-gold-btn font-royal font-black text-xs uppercase cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {rematchLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
