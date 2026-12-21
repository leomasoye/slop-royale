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

function formatShortDate(ts: number): string {
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

function formatDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, '0')}`;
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
                  : 'Impossible de charger l’historique des matchs.'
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
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          {!embedded && (
            <h2 className="font-royal font-black text-xl tracking-wider text-[#fff5dd] uppercase truncate">
              Classé
            </h2>
          )}
          <p className="text-[11px] text-[#76e8c6] font-bold truncate">
            {leaderboard?.season.name ?? 'Saison 1'}
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={loading}
            onClick={() => {
              audioEngine.playUiClick();
              void loadData();
            }}
            className="mobile-bevel-panel px-2.5 py-1.5 inline-flex items-center gap-1 font-royal font-bold text-[10px] uppercase text-[#f7d18a] cursor-pointer disabled:opacity-50"
          >
            <MenuIcon name="refresh" size={13} />
            <span>{loading ? '…' : 'Actualiser'}</span>
          </button>
          {!embedded && <AudioToggleButton compact />}
        </div>
      </div>

      {/* Carte Ligue du joueur + CTA Classé */}
      <div className="mobile-bevel-panel relative overflow-hidden">
        <img
          src="/assets/ui/ranked-banner.webp"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-75"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,#060D1Ae6_0%,#060D1A99_58%,#060D1A40_100%)]"
        />
        <div className="relative p-3.5 space-y-3">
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

            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span
                  className="font-royal font-black text-sm uppercase truncate"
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

              <div className="mt-0.5 flex items-center gap-1.5 text-xs font-royal font-bold text-[#fff5dd] tabular-nums">
                <MenuIcon name="trophy" size={13} className="text-[#f7d18a]" />
                <span>{myTrophies}</span>
                {profile && profile.bestTrophies > myTrophies && (
                  <span className="text-[10.5px] font-sans text-[#b8c6d0]">
                    (Record {profile.bestTrophies})
                  </span>
                )}
              </div>

              <div className="mt-1 text-[10.5px] text-[#b8c6d0]">
                Plafond :{' '}
                <span className="text-[#f7d18a] font-bold">
                  Cartes N.{myLeague.cardLevelCap}
                </span>{' '}
                · Donjon N.{myLeague.playerLevelCap}
              </div>
            </div>
          </div>

          {/* Barre vers la ligue suivante */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10px] font-royal font-bold uppercase text-[#f7d18a]">
              <span>
                {nextLeague
                  ? `Prochaine : ${nextLeague.shortName} (${nextLeague.minTrophies})`
                  : 'Ligue maximale'}
              </span>
              <span className="tabular-nums text-[#76e8c6]">
                {nextLeague ? `${Math.max(0, nextLeague.minTrophies - myTrophies)} restants` : 'MAX'}
              </span>
            </div>
            <div className="h-2 rounded-full bg-[#091522] border border-[#61543f] overflow-hidden">
              <div
                className="h-full transition-all duration-250"
                style={{
                  width: `${Math.round(progressRatio * 100)}%`,
                  background: `linear-gradient(90deg, ${myLeague.accentHex}, #76e8c6)`,
                }}
              />
            </div>
          </div>

          <button
            type="button"
            disabled={isBusy || serverStatus !== 'online' || !profile}
            onClick={() => {
              audioEngine.playUiConfirm();
              onStartRankedMatch();
            }}
            className="mobile-crown-btn w-full min-h-[42px] px-4 inline-flex items-center justify-center gap-2 font-royal font-black text-xs sm:text-sm uppercase tracking-wider cursor-pointer"
          >
            <span>
              {serverStatus !== 'online' ? 'Serveur indisponible' : 'Jouer en classé'}
            </span>
            {serverStatus === 'online' && <MenuIcon name="arrow" size={16} />}
          </button>
        </div>
      </div>

      {/* Sous-onglets */}
      <SegmentedControl
        label="Vues classement"
        options={[
          { id: 'leaderboard', label: 'Classement' },
          { id: 'road', label: 'Route' },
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

      {/* Sous-onglet 1 : Classement Top 100 */}
      {subTab === 'leaderboard' && (
        <div className="mobile-bevel-panel p-3 space-y-2">
          <div className="flex items-center justify-between text-[10px] font-royal font-bold uppercase text-[#f7d18a]">
            <span>Top 100</span>
            <span className="tabular-nums text-[#b8c6d0]">
              {leaderboard ? `${leaderboard.totalPlayers} classés` : 'Chargement…'}
            </span>
          </div>

          {profile?.isGuest && (
            <div className="rounded-lg bg-[#1C1408] border border-[#FACC15]/45 px-2.5 py-1.5 text-[10.5px] text-[#FEF08A]">
              Sécurise ton compte dans le Profil pour apparaître au classement.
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
            <div className="divide-y divide-[#61543f]/35 max-h-[340px] overflow-y-auto mobile-scroll pr-0.5">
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
                        : 'text-[#b8c6d0]';
                return (
                  <div
                    key={entry.userId}
                    style={{ ['--stagger-delay' as string]: `${Math.min(idx, 10) * 30}ms` }}
                    className={[
                      'px-1.5 py-2 flex items-center gap-2 ui-stagger-item',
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

                    <div className="w-8 h-8 rounded-lg overflow-hidden border border-[#806444] bg-[#07121e] shrink-0">
                      <CardPortrait
                        cardArt={avatar.cardArt}
                        alt={entry.displayName}
                        badge={avatar.badge}
                        sizes="32px"
                        fallbackClassName="text-[9px]"
                      />
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-royal font-bold text-xs text-[#fff5dd] truncate">
                          {entry.displayName}
                        </span>
                        {isMe && (
                          <span className="text-[9px] font-royal font-black uppercase text-[#76e8c6]">
                            (Toi)
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5">
                        <LeagueBadge leagueId={entry.leagueId} size="xs" />
                        <span className="text-[10px] text-[#b8c6d0]">
                          N.{entry.level}
                        </span>
                      </div>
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

      {/* Sous-onglet 2 : Route des Ligues & Arènes */}
      {subTab === 'road' && (
        <div className="mobile-bevel-panel p-3 space-y-2">
          <div className="text-[10px] font-royal font-bold uppercase text-[#f7d18a]">
            Route des Ligues &amp; Arènes
          </div>

          <div className="divide-y divide-[#61543f]/35 max-h-[340px] overflow-y-auto mobile-scroll pr-0.5">
            {roadMilestones.map((item, idx) => {
              const reached = myTrophies >= item.trophies;
              if (item.kind === 'league') {
                const l = item.league;
                const isCurrent = l.id === myLeague.id;
                return (
                  <div
                    key={`league-${l.id}-${idx}`}
                    style={{ ['--stagger-delay' as string]: `${Math.min(idx, 10) * 30}ms` }}
                    className={[
                      'px-1.5 py-2.5 flex items-center gap-2.5 ui-stagger-item',
                      isCurrent
                        ? 'bg-[#0A2536]/60 rounded-lg'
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
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-[#b8c6d0]">
                        <span>Max N.{l.cardLevelCap}</span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1">
                          <ChestIcon tier={l.victoryChestTier} className="w-3 h-3" />
                          {CHEST_TIER_LABELS[l.victoryChestTier]}
                        </span>
                        {l.promotionCrystals > 0 && (
                          <>
                            <span>·</span>
                            <span className="inline-flex items-center gap-0.5 text-[#76e8c6] font-bold">
                              +{l.promotionCrystals}
                              <TranscendentCrystalIcon className="w-3 h-3" />
                            </span>
                          </>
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
                  style={{ ['--stagger-delay' as string]: `${Math.min(idx, 10) * 30}ms` }}
                  className={[
                    'px-1.5 py-2 flex items-center justify-between gap-2 ui-stagger-item',
                    reached ? '' : 'opacity-55',
                  ].join(' ')}
                >
                  <div className="min-w-0">
                    <div className="font-royal font-black text-[10px] uppercase text-[#76e8c6]">
                      Arène débloquée
                    </div>
                    <div className="font-royal font-bold text-xs text-[#fff5dd] truncate">
                      {a.name}{' '}
                      <span
                        className="text-[10px] font-sans"
                        style={{ color: a.visualTheme.accentHex }}
                      >
                        ({a.visualTheme.badgeLabel})
                      </span>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 font-royal font-black text-[11px] text-[#f7d18a] tabular-nums shrink-0">
                    {a.requiredTrophies}
                    <MenuIcon name="trophy" size={11} />
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Sous-onglet 3 : Historique des 20 derniers matchs */}
      {subTab === 'history' && (
        <div className="mobile-bevel-panel p-3 space-y-2">
          <div className="text-[10px] font-royal font-bold uppercase text-[#f7d18a]">
            20 derniers duels
          </div>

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
            <div className="divide-y divide-[#61543f]/35 max-h-[340px] overflow-y-auto mobile-scroll pr-0.5">
              {history.matches.map((m, idx) => {
                const arena = getArenaDef(m.arenaId);
                const oppAvatar = resolveAvatarVisual(m.opponent.avatarId);
                const isWin = m.outcome === 'victory';
                const isDraw = m.outcome === 'draw';
                return (
                  <div
                    key={m.id}
                    style={{ ['--stagger-delay' as string]: `${Math.min(idx, 10) * 30}ms` }}
                    className="px-1 py-2 flex items-center gap-2.5 ui-stagger-item"
                  >
                    <div className="w-9 h-9 rounded-lg overflow-hidden border border-[#806444] bg-[#07121e] shrink-0">
                      <CardPortrait
                        cardArt={oppAvatar.cardArt}
                        alt={m.opponent.displayName}
                        badge={oppAvatar.badge}
                        sizes="36px"
                        fallbackClassName="text-[9px]"
                      />
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0 text-xs">
                        <span
                          className={[
                            'font-royal font-black text-[10px] uppercase shrink-0',
                            isWin
                              ? 'text-[#76e8c6]'
                              : isDraw
                                ? 'text-[#CBD5E1]'
                                : 'text-[#FB7185]',
                          ].join(' ')}
                        >
                          {isWin ? 'Victoire' : isDraw ? 'Égalité' : 'Défaite'}
                        </span>
                        <span aria-hidden="true" className="text-[#61543f]">·</span>
                        <span className="font-royal font-bold text-xs text-[#fff5dd] truncate">
                          vs {m.opponent.displayName}
                        </span>
                      </div>

                      <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-[#b8c6d0] truncate">
                        <span className="text-[#f7d18a]">
                          {m.mode === 'ranked' ? 'Classé' : 'Rapide'}
                        </span>
                        <span>·</span>
                        <span>{arena.name}</span>
                        <span>·</span>
                        <span>{formatDuration(m.durationSec)}</span>
                        <span>·</span>
                        <span>{formatShortDate(m.finishedAt)}</span>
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
