import { useCallback, useEffect, useState } from 'react';
import {
  CHEST_TIER_LABELS,
  LEAGUES,
  getArenaDef,
  getLeagueForTrophies,
  getNextLeague,
  getSelectableVersusArenas,
  resolveAvatarVisual,
  type LeaderboardResponse,
  type MatchHistoryResponse,
} from '@slop-royale/shared';
import { audioEngine } from '../audio/AudioEngine';
import { useProfile } from '../context/ProfileContext';
import { fetchLeaderboardApi, fetchMatchHistoryApi } from '../net/rankedApi';
import { AudioToggleButton } from './AudioToggleButton';
import { CardPortrait } from './CardPortrait';
import { ChestIcon, TranscendentCrystalIcon } from './CurrencyIcons';
import { LeagueBadge, LeagueCrestIcon } from './LeagueBadge';
import { MenuIcon, SegmentedControl } from './MobileMenuPrimitives';

type RankedSubTab = 'leaderboard' | 'road' | 'history';

interface RankedTabViewProps {
  serverStatus: 'checking' | 'online' | 'offline';
  isBusy: boolean;
  onStartRankedMatch: () => void;
  embedded?: boolean;
}

export function RankedTabView({
  serverStatus,
  isBusy,
  onStartRankedMatch,
  embedded = false,
}: RankedTabViewProps) {
  const { profile } = useProfile();
  const [subTab, setSubTab] = useState<RankedSubTab>('leaderboard');
  const [leaderboard, setLeaderboard] = useState<LeaderboardResponse | null>(null);
  const [history, setHistory] = useState<MatchHistoryResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    setHistoryError(null);
    try {
      const lbPromise = fetchLeaderboardApi();
      const histPromise = profile
        ? fetchMatchHistoryApi()
            .then((res) => {
              setHistory(res);
              setHistoryError(null);
            })
            .catch((err: unknown) => {
              setHistoryError(
                err instanceof Error
                  ? err.message
                  : 'Impossible de charger l’historique.'
              );
            })
        : Promise.resolve();

      const [lbRes] = await Promise.all([lbPromise, histPromise]);
      setLeaderboard(lbRes);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Impossible de charger le classement.'
      );
    } finally {
      setLoading(false);
    }
  }, [profile]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const myTrophies = profile?.trophies ?? 0;
  const myLeague = getLeagueForTrophies(myTrophies);
  const nextLeague = getNextLeague(myLeague.id);
  const progressRatio = nextLeague
    ? Math.max(
        0,
        Math.min(
          1,
          (myTrophies - myLeague.minTrophies) /
            Math.max(1, nextLeague.minTrophies - myLeague.minTrophies)
        )
      )
    : 1;

  const roadMilestones = [
    ...LEAGUES.map((l) => ({ kind: 'league' as const, trophies: l.minTrophies, league: l })),
    ...getSelectableVersusArenas()
      .filter((a) => a.requiredTrophies > 0)
      .map((a) => ({ kind: 'arena' as const, trophies: a.requiredTrophies, arena: a })),
  ].sort((a, b) => a.trophies - b.trophies);

  return (
    <>
      {!embedded && (
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-royal font-black text-xl tracking-wider text-[#fff5dd] uppercase truncate">
            Classé
          </h2>
          <AudioToggleButton compact />
        </div>
      )}

      {/* Bannière Ligue Héroïque */}
      <section
        className="mobile-bevel-panel relative overflow-hidden"
        style={{ borderColor: `${myLeague.accentHex}99` }}
      >
        <img
          src="/assets/ui/ranked-banner.webp"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-70"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,#060D1Aeb_0%,#060D1Ab8_58%,#060D1A66_100%)]"
        />
        <div className="relative p-3.5 space-y-3">
          {/* Rangée haute : Saison + Rafraîchir icône */}
          <div className="flex items-center justify-between gap-2">
            <span className="font-royal font-black text-[10px] uppercase tracking-[0.14em] text-[#76e8c6]">
              {leaderboard?.season.name ?? 'Saison 1'}
            </span>
            <button
              type="button"
              disabled={loading}
              aria-label="Actualiser le classement"
              title="Actualiser"
              onClick={() => {
                audioEngine.playUiClick();
                void loadData();
              }}
              className="size-8 rounded-md border border-[#61543f]/80 bg-[#091522]/85 hover:border-[#f7d18a] inline-flex items-center justify-center text-[#f7d18a] cursor-pointer disabled:opacity-50 transition"
            >
              <MenuIcon
                name="refresh"
                size={14}
                className={loading ? 'animate-spin' : ''}
              />
            </button>
          </div>

          {/* Corps : Blason + Ligue + Trophées + Rang */}
          <div className="flex items-center gap-3">
            <div
              className="size-14 rounded-xl border-2 flex items-center justify-center shrink-0 shadow-[0_6px_16px_rgba(0,0,0,0.55)]"
              style={{
                backgroundColor: myLeague.bgHex,
                borderColor: myLeague.accentHex,
              }}
            >
              <LeagueCrestIcon leagueId={myLeague.id} size="lg" />
            </div>

            <div className="flex-1 min-w-0 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span
                  className="font-royal font-black text-base uppercase leading-none truncate"
                  style={{ color: myLeague.accentHex }}
                >
                  {myLeague.name}
                </span>
                {leaderboard?.myRank && (
                  <span className="font-royal font-black text-xs text-[#fff5dd] tabular-nums shrink-0">
                    #{leaderboard.myRank}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2.5">
                <span className="inline-flex items-center gap-1 font-royal font-black text-lg leading-none text-[#fff5dd] tabular-nums">
                  <MenuIcon name="trophy" size={15} className="text-[#f7d18a]" />
                  <span>{myTrophies}</span>
                </span>
                <span className="px-1.5 py-0.5 rounded bg-[#091522]/85 border border-[#61543f]/70 font-royal font-bold text-[9.5px] uppercase text-[#f7d18a]">
                  Plafond N.{myLeague.cardLevelCap}
                </span>
              </div>
            </div>
          </div>

          {/* Barre de progression fine */}
          <div className="space-y-1">
            <div className="h-2 rounded-full bg-[#091522] border border-[#61543f] overflow-hidden">
              <div
                className="h-full transition-all duration-300"
                style={{
                  width: `${Math.round(progressRatio * 100)}%`,
                  background: `linear-gradient(90deg, ${myLeague.accentHex}, #76e8c6)`,
                }}
              />
            </div>
            <div className="flex items-center justify-between text-[10px] font-royal font-bold uppercase text-[#b8c6d0] tabular-nums">
              <span>{nextLeague ? nextLeague.shortName : 'Ligue maximale'}</span>
              <span className="text-[#f7d18a]">
                {nextLeague ? `${myTrophies} / ${nextLeague.minTrophies}` : 'MAX'}
              </span>
            </div>
          </div>

          <button
            type="button"
            disabled={isBusy || serverStatus !== 'online' || !profile}
            onClick={() => {
              audioEngine.playUiConfirm();
              onStartRankedMatch();
            }}
            className="mobile-crown-btn w-full min-h-[42px] px-4 inline-flex items-center justify-center gap-2 font-royal font-black text-xs sm:text-sm uppercase tracking-wider cursor-pointer disabled:opacity-50"
          >
            <span>
              {serverStatus !== 'online' ? 'Serveur indisponible' : 'Jouer en classé'}
            </span>
            {serverStatus === 'online' && <MenuIcon name="arrow" size={16} />}
          </button>
        </div>
      </section>

      {/* Sous-onglets courts */}
      <SegmentedControl
        label="Vues classement"
        options={[
          { id: 'leaderboard', label: 'Top' },
          { id: 'road', label: 'Ligues' },
          { id: 'history', label: 'Historique' },
        ]}
        value={subTab}
        onChange={setSubTab}
        size="sm"
      />

      {error && (
        <div className="royal-crimson-banner rounded-xl px-3 py-2 text-xs font-semibold">
          {error}
        </div>
      )}

      {/* Sous-onglet 1 : Top */}
      {subTab === 'leaderboard' && (
        <div className="mobile-bevel-panel p-3 space-y-2">
          {profile?.isGuest && (
            <div className="rounded-lg bg-[#1C1408] border border-[#FACC15]/45 px-2.5 py-1.5 text-[10.5px] text-[#FEF08A]">
              Sécurise ton compte pour apparaître au classement.
            </div>
          )}

          {leaderboard?.myEntry &&
            leaderboard.myRank !== null &&
            leaderboard.myRank > 100 && (
              <div className="rounded-lg bg-[#0A2536] border border-[#0AC8B9]/60 px-2.5 py-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-royal font-black text-xs text-[#76e8c6] tabular-nums">
                    #{leaderboard.myRank}
                  </span>
                  <span className="font-royal font-bold text-xs text-[#fff5dd] truncate">
                    {leaderboard.myEntry.displayName} (Toi)
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 font-royal font-black text-xs text-[#f7d18a] tabular-nums shrink-0">
                  <MenuIcon name="trophy" size={12} />
                  {leaderboard.myEntry.trophies}
                </span>
              </div>
            )}

          {loading && !leaderboard ? (
            <div className="py-6 text-center text-xs text-[#b8c6d0]">
              Chargement…
            </div>
          ) : leaderboard && leaderboard.entries.length > 0 ? (
            <div className="divide-y divide-[#61543f]/30 max-h-[340px] overflow-y-auto mobile-scroll pr-0.5">
              {leaderboard.entries.map((entry, idx) => {
                const avatar = resolveAvatarVisual(entry.avatarId);
                const isMe = profile?.id === entry.userId;
                const rankBadgeClass =
                  entry.rank === 1
                    ? 'text-[#FACC15]'
                    : entry.rank === 2
                      ? 'text-[#E2E8F0]'
                      : entry.rank === 3
                        ? 'text-[#EA8C38]'
                        : 'text-[#94a3b8]';
                return (
                  <div
                    key={entry.userId}
                    style={{ ['--stagger-delay' as string]: `${Math.min(idx, 10) * 28}ms` }}
                    className={[
                      'px-1.5 py-2 flex items-center gap-2.5 ui-stagger-item',
                      isMe ? 'bg-[#0A2536]/65 rounded-lg' : '',
                    ].join(' ')}
                  >
                    <span
                      className={[
                        'w-7 text-center font-royal font-black text-xs tabular-nums shrink-0',
                        rankBadgeClass,
                      ].join(' ')}
                    >
                      #{entry.rank}
                    </span>

                    <div className="size-8 rounded-t-[26%] rounded-b-md overflow-hidden border border-[#a88652] bg-[#07121e] shrink-0">
                      <CardPortrait
                        cardArt={avatar.cardArt}
                        alt={entry.displayName}
                        badge={avatar.badge}
                        sizes="32px"
                        fallbackClassName="text-[9px]"
                      />
                    </div>

                    <div className="flex-1 min-w-0 flex items-center gap-1.5">
                      <span className="font-royal font-bold text-xs text-[#fff5dd] truncate">
                        {entry.displayName}
                      </span>
                      <LeagueBadge leagueId={entry.leagueId} size="xs" showLabel={false} />
                    </div>

                    <span className="inline-flex items-center gap-1 font-royal font-black text-xs text-[#f7d18a] tabular-nums shrink-0">
                      <MenuIcon name="trophy" size={12} />
                      {entry.trophies}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="py-6 text-center text-xs text-[#b8c6d0]">
              Aucun commandant classé pour le moment.
            </div>
          )}
        </div>
      )}

      {/* Sous-onglet 2 : Ligues */}
      {subTab === 'road' && (
        <div className="space-y-1.5 max-h-[360px] overflow-y-auto mobile-scroll pr-0.5">
          {roadMilestones.map((item, idx) => {
            const reached = myTrophies >= item.trophies;
            if (item.kind === 'league') {
              const l = item.league;
              const isCurrent = l.id === myLeague.id;
              return (
                <div
                  key={`league-${l.id}-${idx}`}
                  style={{ ['--stagger-delay' as string]: `${Math.min(idx, 10) * 28}ms` }}
                  className={[
                    'mobile-bevel-panel px-3 py-2 flex items-center gap-2.5 ui-stagger-item',
                    isCurrent
                      ? 'border border-[#d3a459]'
                      : reached
                        ? ''
                        : 'opacity-60',
                  ].join(' ')}
                >
                  <LeagueCrestIcon leagueId={l.id} size="md" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="font-royal font-black text-xs uppercase truncate"
                        style={{ color: l.accentHex }}
                      >
                        {l.name}
                      </span>
                      <span className="inline-flex items-center gap-1 font-royal font-black text-[11px] text-[#fff5dd] tabular-nums shrink-0">
                        {l.minTrophies}
                        <MenuIcon name="trophy" size={11} className="text-[#f7d18a]" />
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10px] text-[#b8c6d0]">
                      <span>N.{l.cardLevelCap}</span>
                      <span className="inline-flex items-center gap-1">
                        <ChestIcon tier={l.victoryChestTier} className="w-3 h-3" />
                        {CHEST_TIER_LABELS[l.victoryChestTier]}
                      </span>
                      {l.promotionCrystals > 0 && (
                        <span className="inline-flex items-center gap-0.5 text-[#76e8c6] font-bold">
                          +{l.promotionCrystals}
                          <TranscendentCrystalIcon className="w-3 h-3" />
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            }

            const a = item.arena;
            return (
              <div
                key={`arena-${a.id}-${idx}`}
                className={[
                  'px-2 py-1 flex items-center gap-2 text-[10px]',
                  reached ? 'text-[#76e8c6]' : 'text-[#94a3b8]/75',
                ].join(' ')}
              >
                <span className="h-px flex-1 bg-[#61543f]/40" />
                <span className="font-royal font-bold uppercase tracking-wider shrink-0">
                  {a.name} · {a.requiredTrophies} 🏆
                </span>
                <span className="h-px flex-1 bg-[#61543f]/40" />
              </div>
            );
          })}
        </div>
      )}

      {/* Sous-onglet 3 : Historique */}
      {subTab === 'history' && (
        <div className="mobile-bevel-panel p-3 space-y-2">
          {historyError && (
            <div className="royal-crimson-banner rounded-xl px-3 py-2 text-xs font-semibold">
              {historyError}
            </div>
          )}

          {!history || history.matches.length === 0 ? (
            !historyError && (
              <div className="py-6 text-center text-xs text-[#b8c6d0]">
                Aucun duel enregistré.
              </div>
            )
          ) : (
            <div className="divide-y divide-[#61543f]/30 max-h-[340px] overflow-y-auto mobile-scroll pr-0.5">
              {history.matches.map((m, idx) => {
                const arena = getArenaDef(m.arenaId);
                const oppAvatar = resolveAvatarVisual(m.opponent.avatarId);
                const isWin = m.outcome === 'victory';
                const isDraw = m.outcome === 'draw';
                const outcomeBadge = isWin
                  ? { label: 'V', cls: 'bg-[#0A323C] border-[#0AC8B9] text-[#76e8c6]' }
                  : isDraw
                    ? { label: '=', cls: 'bg-[#1e293b] border-[#64748b] text-[#e2e8f0]' }
                    : { label: 'D', cls: 'bg-[#4C0519] border-[#FB7185] text-[#FFE4E6]' };
                return (
                  <div
                    key={m.id}
                    style={{ ['--stagger-delay' as string]: `${Math.min(idx, 10) * 28}ms` }}
                    className="px-1 py-2 flex items-center gap-2.5 ui-stagger-item"
                  >
                    <span
                      className={[
                        'size-6 rounded-md border font-royal font-black text-[11px] flex items-center justify-center shrink-0',
                        outcomeBadge.cls,
                      ].join(' ')}
                    >
                      {outcomeBadge.label}
                    </span>

                    <div className="size-8 rounded-t-[26%] rounded-b-md overflow-hidden border border-[#a88652] bg-[#07121e] shrink-0">
                      <CardPortrait
                        cardArt={oppAvatar.cardArt}
                        alt={m.opponent.displayName}
                        badge={oppAvatar.badge}
                        sizes="32px"
                        fallbackClassName="text-[9px]"
                      />
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="font-royal font-bold text-xs text-[#fff5dd] truncate">
                        {m.opponent.displayName}
                      </div>
                      <div className="text-[10px] text-[#b8c6d0] truncate">
                        {arena.name}
                      </div>
                    </div>

                    {m.mode === 'ranked' && (
                      <span
                        className={[
                          'inline-flex items-center gap-1 font-royal font-black text-xs tabular-nums shrink-0',
                          m.trophyDelta > 0
                            ? 'text-[#76e8c6]'
                            : m.trophyDelta < 0
                              ? 'text-[#FB7185]'
                              : 'text-[#b8c6d0]',
                        ].join(' ')}
                      >
                        {m.trophyDelta > 0 ? `+${m.trophyDelta}` : m.trophyDelta}
                        <MenuIcon name="trophy" size={11} />
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </>
  );
}
