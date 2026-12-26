import type { LobbyTabId } from './LobbyShell';

export interface TagiDialogueLine {
  text: string;
}

export interface TagiAnnouncement {
  /** Unique immutable ID persisted in localStorage once seen by the player. */
  id: string;
  /** Ordered dialogue lines spoken by Tagi. */
  lines: readonly TagiDialogueLine[];
  /** Label on the final confirmation button (defaults to "Compris"). */
  finalCtaLabel?: string;
  /** Optional secondary dismiss button shown alongside the final CTA (skips action). */
  secondaryCtaLabel?: string;
  /** Optional lobby tab to navigate to when the player finishes this announcement. */
  actionTab?: LobbyTabId;
  /** Optional lobby modal/sheet to open when the player clicks the final CTA. */
  actionSheet?: 'settings';
  /** Set to false to retire an old announcement without deleting its history. */
  enabled?: boolean;
  /** When true, do not persist this announcement ID in localStorage. */
  transient?: boolean;
}

export const TAGI_TEST_ANNOUNCEMENT: TagiAnnouncement = {
  id: 'tagi_test_noel',
  lines: [{ text: 'Joyeux Noël !' }],
  finalCtaLabel: 'Compris',
  transient: true,
};

const SEEN_STORAGE_KEY = 'slop_royale_tagi_seen_v1';

/**
 * Central registry of Tagi announcements.
 * To announce a new feature in a future update, append a new entry with a fresh `id`.
 */
export const TAGI_ANNOUNCEMENTS: readonly TagiAnnouncement[] = [
  {
    id: 'tagi_intro_v1',
    lines: [
      {
        text: "Salut ! Moi c'est Tagi.",
      },
      {
        text: 'Je passerai te prévenir ici dès que des nouveautés arrivent en jeu.',
      },
    ],
    finalCtaLabel: 'Compris',
    enabled: true,
  },
  {
    id: 'mode_3d_beta_v1',
    lines: [
      {
        text: 'Nouveauté en test : un Mode 3D expérimental est disponible pour les champions et la Cour Royale !',
      },
      {
        text: 'Le jeu reste en 2D classique par défaut, mais tu peux l’activer quand tu veux dans les Paramètres.',
      },
    ],
    finalCtaLabel: 'Ouvrir les paramètres',
    secondaryCtaLabel: 'Plus tard',
    actionSheet: 'settings',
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
