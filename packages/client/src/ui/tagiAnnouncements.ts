import type { LobbyTabId } from './LobbyShell';

export interface TagiDialogueLine {
  text: string;
  /** Optional emphasis highlight shown as a small pill above the line. */
  highlight?: string;
}

export interface TagiAnnouncement {
  /** Unique immutable ID persisted in localStorage once seen by the player. */
  id: string;
  /** Short badge shown in the top-left of the speech bubble (e.g. "Bienvenue", "Nouveauté"). */
  badge: string;
  /** Ordered dialogue lines spoken by Tagi. */
  lines: readonly TagiDialogueLine[];
  /** Label on the final confirmation button (defaults to "C'est compris !"). */
  finalCtaLabel?: string;
  /** Optional lobby tab to navigate to when the player finishes this announcement. */
  actionTab?: LobbyTabId;
  /** Set to false to retire an old announcement without deleting its history. */
  enabled?: boolean;
}

const SEEN_STORAGE_KEY = 'slop_royale_tagi_seen_v1';

/**
 * Central registry of Tagi announcements.
 * To announce a new feature in a future update, append a new entry with a fresh `id`.
 */
export const TAGI_ANNOUNCEMENTS: readonly TagiAnnouncement[] = [
  {
    id: 'tagi_intro_v1',
    badge: 'Bienvenue',
    lines: [
      {
        text: 'Salut champion ! Moi c’est Tagi, ta guide dans la Cour Royale.',
      },
      {
        text: 'À chaque nouvelle mise à jour — nouveaux champions, arènes, événements ou bonus — je viendrai te prévenir ici en avant-première !',
      },
    ],
    finalCtaLabel: 'À très vite !',
    enabled: true,
  },
];

function readSeenSet(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(SEEN_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((v): v is string => typeof v === 'string'));
  } catch {
    return new Set();
  }
}

function writeSeenSet(seen: Set<string>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SEEN_STORAGE_KEY, JSON.stringify([...seen]));
  } catch {
    // ignore storage errors
  }
}

export function getPendingTagiAnnouncements(): TagiAnnouncement[] {
  const seen = readSeenSet();
  return TAGI_ANNOUNCEMENTS.filter(
    (item) => item.enabled !== false && !seen.has(item.id)
  );
}

export function markTagiAnnouncementSeen(id: string): void {
  const seen = readSeenSet();
  if (seen.has(id)) return;
  seen.add(id);
  writeSeenSet(seen);
}

export function resetTagiAnnouncements(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(SEEN_STORAGE_KEY);
  } catch {
    // ignore
  }
}
