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

type RankedSubTab = 'leaderboard' | 'road' | 'history';

interface RankedTabViewProps {
  serverStatus: 'checking' | 'online' | 'offline';
  isBusy: boolean;
  onStartRankedMatch: () => void;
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
          <h2 className="font-royal font-black text-xl tracking-wider text-[#FAF0D7] uppercase truncate">
            Arène Classée
          </h2>
          <p className="text-[11px] text-[#0AC8B9] font-semibold truncate">
            {leaderboard?.season.name ?? 'Saison 1 — L’Avènement Royal'}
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
            className="px-2.5 py-1.5 rounded-lg royal-stone-bar font-royal font-bold text-[10px] uppercase text-[#C8AA6E] cursor-pointer disabled:opacity-50"
          >
            {loading ? '…' : 'Actualiser'}
          </button>
          <AudioToggleButton compact />
        </div>
      </div>

      {/* Carte Ligue du joueur + CTA Classé */}
      <div className="royal-wood-panel rounded-2xl p-3.5 space-y-3">
        <div className="flex items-center gap-3">
          <div
            className="w-14 h-14 rounded-xl border-2 flex items-center justify-center shrink-0 shadow-[0_6px_16px_rgba(0,0,0,0.55)]"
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
                <span className="px-2 py-0.5 rounded-full royal-stone-bar font-royal font-black text-[10px] text-[#FAF0D7] tabular-nums shrink-0">
                  #{leaderboard.myRank}
                </span>
              )}
            </div>

            <div className="mt-0.5 flex items-center gap-2 text-xs font-royal font-bold text-[#FAF0D7] tabular-nums">
              <span>🏆 {myTrophies} trophées</span>
              {profile && profile.bestTrophies > myTrophies && (
                <span className="text-[10px] text-[#A09B8C]">
                  (Record {profile.bestTrophies})
                </span>
              )}
            </div>

            <div className="mt-1 text-[10.5px] text-[#A09B8C]">
              Plafond :{' '}
              <span className="text-[#FACC15] font-bold">
                Cartes Niv. {myLeague.cardLevelCap}
              </span>{' '}
              · Donjon Niv. {myLeague.playerLevelCap}
            </div>
          </div>
        </div>

        {/* Barre vers la ligue suivante */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[10px] font-royal font-bold uppercase text-[#C8AA6E]">
            <span>
              {nextLeague
                ? `Prochaine : ${nextLeague.shortName} (${nextLeague.minTrophies} 🏆)`
                : 'Ligue maximale atteinte'}
            </span>
            <span className="tabular-nums text-[#0AC8B9]">
              {nextLeague ? `${Math.max(0, nextLeague.minTrophies - myTrophies)} restants` : 'MAX'}
            </span>
          </div>
          <div className="h-2 rounded-full bg-[#050B16] border border-[#785A28]/70 overflow-hidden">
            <div
              className="h-full transition-all duration-250"
              style={{
                width: `${Math.round(progressRatio * 100)}%`,
                background: `linear-gradient(90deg, ${myLeague.accentHex}, #0AC8B9)`,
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
          className="w-full py-3.5 px-4 rounded-xl royal-gold-btn font-royal font-black text-sm uppercase tracking-wider cursor-pointer"
        >
          {serverStatus !== 'online'
            ? 'Serveur indisponible'
            : 'Lancer un Duel Classé'}
        </button>
      </div>

      {/* Sous-onglets */}
      <div className="grid grid-cols-3 gap-1.5">
        {(
          [
            { id: 'leaderboard', label: 'Classement' },
            { id: 'road', label: 'Route' },
            { id: 'history', label: 'Historique' },
          ] as const
        ).map((tab) => {
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                audioEngine.playUiClick();
                setSubTab(tab.id);
              }}
              className={[
                'py-2 px-2 rounded-xl font-royal font-black text-[10.5px] uppercase tracking-wide cursor-pointer transition',
                active
                  ? 'royal-blue-btn'
                  : 'royal-stone-bar text-[#A09B8C] hover:text-[#F0E6D2]',
              ].join(' ')}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {error && (
        <div className="royal-crimson-banner rounded-xl px-3 py-2 text-xs font-semibold text-[#FFE4E6]">
          {error}
        </div>
      )}

      {/* Sous-onglet 1 : Classement Top 100 */}
      {subTab === 'leaderboard' && (
        <div className="royal-wood-panel rounded-2xl p-3 space-y-2">
          <div className="flex items-center justify-between text-[10px] font-royal font-bold uppercase text-[#C8AA6E]">
            <span>Top 100 Royal</span>
            <span className="tabular-nums text-[#A09B8C]">
              {leaderboard ? `${leaderboard.totalPlayers} classés` : 'Chargement…'}
            </span>
          </div>

          {profile?.isGuest && (
            <div className="rounded-xl bg-[#1C1408]/90 border border-[#FACC15]/45 px-2.5 py-1.5 text-[10.5px] text-[#FEF08A]">
              Sécurise ton compte dans le Profil pour apparaître dans le classement officiel.
            </div>
          )}

          {leaderboard?.myEntry &&
            leaderboard.myRank !== null &&
            leaderboard.myRank > 100 && (
              <div className="royal-parchment rounded-xl px-2.5 py-2 border-[#0AC8B9]/70 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-royal font-black text-xs text-[#0AC8B9] tabular-nums">
                    #{leaderboard.myRank}
                  </span>
                  <span className="font-royal font-bold text-xs text-[#FAF0D7] truncate">
                    {leaderboard.myEntry.displayName} (Toi)
                  </span>
                </div>
                <span className="font-royal font-black text-xs text-[#FACC15] tabular-nums shrink-0">
                  🏆 {leaderboard.myEntry.trophies}
                </span>
              </div>
            )}

          {loading && !leaderboard ? (
            <div className="py-6 text-center text-xs text-[#A09B8C]">
              Chargement du classement…
            </div>
          ) : leaderboard && leaderboard.entries.length > 0 ? (
            <div className="space-y-1.5 max-h-[360px] overflow-y-auto pr-0.5">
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
                        : 'text-[#A09B8C]';
                return (
                  <div
                    key={entry.userId}
                    style={{ ['--stagger-delay' as string]: `${Math.min(idx, 10) * 35}ms` }}
                    className={[
                      'royal-parchment rounded-xl px-2.5 py-2 flex items-center gap-2 ui-stagger-item',
                      isMe ? 'border-[#0AC8B9]/80 bg-[#0A2536]/80' : '',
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

                    <div className="w-8 h-8 rounded-lg overflow-hidden border border-[#785A28] bg-[#060D1A] shrink-0">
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
                        <span className="font-royal font-bold text-xs text-[#FAF0D7] truncate">
                          {entry.displayName}
                        </span>
                        {isMe && (
                          <span className="text-[9px] font-royal font-black uppercase text-[#0AC8B9]">
                            (Toi)
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5">
                        <LeagueBadge leagueId={entry.leagueId} size="xs" />
                        <span className="text-[10px] text-[#A09B8C]">
                          Niv. {entry.level}
                        </span>
                      </div>
                    </div>

                    <span className="font-royal font-black text-xs text-[#FACC15] tabular-nums shrink-0">
                      🏆 {entry.trophies}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="py-6 text-center text-xs text-[#A09B8C]">
              Aucun commandant classé pour le moment.
            </div>
          )}
        </div>
      )}

      {/* Sous-onglet 2 : Route des Ligues & Arènes */}
      {subTab === 'road' && (
        <div className="royal-wood-panel rounded-2xl p-3 space-y-2">
          <div className="text-[10px] font-royal font-bold uppercase text-[#C8AA6E]">
            Route des Trophées, Ligues &amp; Arènes
          </div>

          <div className="space-y-2 max-h-[380px] overflow-y-auto pr-0.5">
            {roadMilestones.map((item, idx) => {
              const reached = myTrophies >= item.trophies;
              if (item.kind === 'league') {
                const l = item.league;
                const isCurrent = l.id === myLeague.id;
                return (
                  <div
                    key={`league-${l.id}-${idx}`}
                    style={{ ['--stagger-delay' as string]: `${Math.min(idx, 10) * 35}ms` }}
                    className={[
                      'royal-parchment rounded-xl p-2.5 flex items-center gap-2.5 ui-stagger-item',
                      isCurrent
                        ? 'border-[#0AC8B9]'
                        : reached
                          ? 'border-[#C8AA6E]/60'
                          : 'opacity-70',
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
                        <span className="font-royal font-black text-[11px] text-[#FAF0D7] tabular-nums shrink-0">
                          {l.minTrophies} 🏆
                        </span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-[#A09B8C]">
                        <span>Cartes max Niv. {l.cardLevelCap}</span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1">
                          <ChestIcon tier={l.victoryChestTier} className="w-3 h-3" />
                          {CHEST_TIER_LABELS[l.victoryChestTier]}
                        </span>
                        {l.promotionCrystals > 0 && (
                          <>
                            <span>·</span>
                            <span className="inline-flex items-center gap-0.5 text-[#22D3EE] font-bold">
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
                  style={{ ['--stagger-delay' as string]: `${Math.min(idx, 10) * 35}ms` }}
                  className={[
                    'royal-parchment rounded-xl px-2.5 py-2 flex items-center justify-between gap-2 ui-stagger-item',
                    reached ? 'border-[#C8AA6E]/55' : 'opacity-65',
                  ].join(' ')}
                >
                  <div className="min-w-0">
                    <div className="font-royal font-black text-[10px] uppercase text-[#0AC8B9]">
                      Arène débloquée
                    </div>
                    <div className="font-royal font-bold text-xs text-[#FAF0D7] truncate">
                      {a.name}{' '}
                      <span
                        className="text-[10px] font-sans"
                        style={{ color: a.visualTheme.accentHex }}
                      >
                        ({a.visualTheme.badgeLabel})
                      </span>
                    </div>
                  </div>
                  <span className="font-royal font-black text-[11px] text-[#FACC15] tabular-nums shrink-0">
                    {a.requiredTrophies} 🏆
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Sous-onglet 3 : Historique des 20 derniers matchs */}
      {subTab === 'history' && (
        <div className="royal-wood-panel rounded-2xl p-3 space-y-2">
          <div className="text-[10px] font-royal font-bold uppercase text-[#C8AA6E]">
            20 derniers duels en ligne
          </div>

          {historyError && (
            <div className="royal-crimson-banner rounded-xl px-3 py-2 text-xs font-semibold text-[#FFE4E6]">
              {historyError}
            </div>
          )}

          {!history || history.matches.length === 0 ? (
            !historyError && (
              <div className="py-6 text-center text-xs text-[#A09B8C]">
                Aucun match enregistré pour le moment. Lance une Partie Classée ou Rapide !
              </div>
            )
          ) : (
            <div className="space-y-1.5 max-h-[380px] overflow-y-auto pr-0.5">
              {history.matches.map((m, idx) => {
                const arena = getArenaDef(m.arenaId);
                const oppAvatar = resolveAvatarVisual(m.opponent.avatarId);
                const isWin = m.outcome === 'victory';
                const isDraw = m.outcome === 'draw';
                return (
                  <div
                    key={m.id}
                    style={{ ['--stagger-delay' as string]: `${Math.min(idx, 10) * 35}ms` }}
                    className="royal-parchment rounded-xl px-2.5 py-2 flex items-center gap-2.5 ui-stagger-item"
                  >
                    <div className="w-9 h-9 rounded-lg overflow-hidden border border-[#785A28] bg-[#060D1A] shrink-0">
                      <CardPortrait
                        cardArt={oppAvatar.cardArt}
                        alt={m.opponent.displayName}
                        badge={oppAvatar.badge}
                        sizes="36px"
                        fallbackClassName="text-[9px]"
                      />
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={[
                            'px-1.5 py-0.5 rounded font-royal font-black text-[8.5px] uppercase shrink-0',
                            isWin
                              ? 'bg-[#0A323C] text-[#0AC8B9] border border-[#0AC8B9]/60'
                              : isDraw
                                ? 'bg-[#1E293B] text-[#CBD5E1] border border-[#64748B]/60'
                                : 'bg-[#4C0519] text-[#FB7185] border border-[#FB7185]/60',
                          ].join(' ')}
                        >
                          {isWin ? 'Victoire' : isDraw ? 'Égalité' : 'Défaite'}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-[#050B16] border border-[#785A28]/50 font-royal font-bold text-[8.5px] uppercase text-[#C8AA6E] shrink-0">
                          {m.mode === 'ranked' ? 'Classé' : 'Rapide'}
                        </span>
                        <span className="font-royal font-bold text-xs text-[#FAF0D7] truncate">
                          vs {m.opponent.displayName}
                        </span>
                      </div>

                      <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-[#A09B8C] truncate">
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
                          'font-royal font-black text-xs tabular-nums shrink-0',
                          m.trophyDelta > 0
                            ? 'text-[#0AC8B9]'
                            : m.trophyDelta < 0
                              ? 'text-[#FB7185]'
                              : 'text-[#A09B8C]',
                        ].join(' ')}
                      >
                        {m.trophyDelta > 0
                          ? `+${m.trophyDelta}`
                          : m.trophyDelta}{' '}
                        🏆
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
