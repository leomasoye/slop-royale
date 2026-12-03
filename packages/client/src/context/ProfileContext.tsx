import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type {
  CardUpgradeResponse,
  ChestOpenResponse,
  PlayerProfile,
} from '@slop-royale/shared';
import {
  AuthApiError,
  bindGuestAccountApi,
  createGuestSession,
  fetchAuthMe,
  loginAccountApi,
  logoutAccountApi,
  patchProfileApi,
  registerAccountApi,
  saveProfileDecksApi,
} from '../net/authApi';
import {
  claimDailyChestApi,
  openChestApi,
  upgradeCardApi,
} from '../net/progressionApi';
import {
  createDefaultDeckStore,
  loadDeckStore,
  saveDeckStore,
  type DeckStore,
} from '../storage/deckStorage';

export type ProfileBootstrapStatus =
  | 'loading'
  | 'ready'
  | 'signed_out'
  | 'offline';

export type DeckSyncStatus = 'idle' | 'syncing' | 'synced' | 'local_only';

interface ProfileContextValue {
  status: ProfileBootstrapStatus;
  profile: PlayerProfile | null;
  deckStore: DeckStore;
  syncStatus: DeckSyncStatus;
  retryBootstrap: () => Promise<void>;
  saveDecks: (nextDecks: string[][], nextActiveIndex: number) => Promise<void>;
  updateProfileInfo: (patch: {
    displayName?: string;
    avatarId?: string;
  }) => Promise<PlayerProfile>;
  bindGuest: (input: {
    username: string;
    password: string;
    email?: string;
    displayName?: string;
  }) => Promise<PlayerProfile>;
  login: (input: { identifier: string; password: string }) => Promise<PlayerProfile>;
  logout: () => Promise<void>;
  startGuestSession: () => Promise<PlayerProfile>;
  claimDailyChest: () => Promise<ChestOpenResponse>;
  openChest: (chestId: string) => Promise<ChestOpenResponse>;
  upgradeCard: (cardId: string) => Promise<CardUpgradeResponse>;
  refreshProfile: () => Promise<void>;
}

const ProfileContext = createContext<ProfileContextValue | null>(null);

function extractDeckStore(profile: PlayerProfile): DeckStore {
  return {
    activeIndex: profile.activeDeckIndex,
    decks: profile.decks.map((d) => [...d]),
  };
}

export function ProfileProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<ProfileBootstrapStatus>('loading');
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [deckStore, setDeckStore] = useState<DeckStore>(() => loadDeckStore());
  const [syncStatus, setSyncStatus] = useState<DeckSyncStatus>('idle');
  const bootstrapInFlight = useRef<Promise<void> | null>(null);
  const deckStoreRef = useRef<DeckStore>(deckStore);
  deckStoreRef.current = deckStore;

  const applyServerProfile = useCallback((nextProfile: PlayerProfile) => {
    const nextDecks = extractDeckStore(nextProfile);
    setProfile(nextProfile);
    setDeckStore(nextDecks);
    saveDeckStore(nextDecks);
    setStatus('ready');
    setSyncStatus('synced');
  }, []);

  const bootstrap = useCallback(async () => {
    if (bootstrapInFlight.current) {
      return bootstrapInFlight.current;
    }

    const run = (async () => {
      setStatus((prev) => (prev === 'ready' ? prev : 'loading'));
      try {
        const me = await fetchAuthMe();
        if (me.authenticated && me.profile) {
          applyServerProfile(me.profile);
          return;
        }

        const local = loadDeckStore();
        const guest = await createGuestSession({
          decks: local.decks,
          activeDeckIndex: local.activeIndex,
        });
        applyServerProfile(guest);
      } catch (err) {
        if (err instanceof AuthApiError && !err.isNetworkError && err.status < 500) {
          setStatus('signed_out');
          setSyncStatus('local_only');
          return;
        }
        setStatus('offline');
        setSyncStatus('local_only');
      } finally {
        bootstrapInFlight.current = null;
      }
    })();

    bootstrapInFlight.current = run;
    return run;
  }, [applyServerProfile]);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  const saveDecks = useCallback(
    async (nextDecks: string[][], nextActiveIndex: number) => {
      const nextStore: DeckStore = {
        activeIndex: nextActiveIndex,
        decks: nextDecks.map((d) => [...d]),
      };
      setDeckStore(nextStore);
      saveDeckStore(nextStore);

      if (!profile) {
        setSyncStatus('local_only');
        return;
      }

      setSyncStatus('syncing');
      try {
        const updated = await saveProfileDecksApi(nextStore.decks, nextStore.activeIndex);
        applyServerProfile(updated);
      } catch {
        setSyncStatus('local_only');
      }
    },
    [profile, applyServerProfile]
  );

  const updateProfileInfo = useCallback(
    async (patch: { displayName?: string; avatarId?: string }) => {
      const updated = await patchProfileApi(patch);
      applyServerProfile(updated);
      return updated;
    },
    [applyServerProfile]
  );

  const bindGuest = useCallback(
    async (input: {
      username: string;
      password: string;
      email?: string;
      displayName?: string;
    }) => {
      if (profile?.isGuest) {
        const updated = await bindGuestAccountApi(input);
        applyServerProfile(updated);
        return updated;
      }
      const currentDecks = deckStoreRef.current;
      const created = await registerAccountApi({
        ...input,
        decks: currentDecks.decks,
        activeDeckIndex: currentDecks.activeIndex,
      });
      applyServerProfile(created);
      return created;
    },
    [profile, applyServerProfile]
  );

  const login = useCallback(
    async (input: { identifier: string; password: string }) => {
      const loggedIn = await loginAccountApi(input);
      applyServerProfile(loggedIn);
      return loggedIn;
    },
    [applyServerProfile]
  );

  const logout = useCallback(async () => {
    try {
      await logoutAccountApi();
    } catch {
      // ignore network failures on logout
    }
    const defaults = createDefaultDeckStore();
    setProfile(null);
    setDeckStore(defaults);
    saveDeckStore(defaults);
    setStatus('signed_out');
    setSyncStatus('local_only');
  }, []);

  const startGuestSession = useCallback(async () => {
    const local = loadDeckStore();
    const guest = await createGuestSession({
      decks: local.decks,
      activeDeckIndex: local.activeIndex,
    });
    applyServerProfile(guest);
    return guest;
  }, [applyServerProfile]);

  const claimDailyChest = useCallback(async () => {
    const res = await claimDailyChestApi();
    applyServerProfile(res.profile);
    return res;
  }, [applyServerProfile]);

  const openChest = useCallback(
    async (chestId: string) => {
      const res = await openChestApi(chestId);
      applyServerProfile(res.profile);
      return res;
    },
    [applyServerProfile]
  );

  const upgradeCard = useCallback(
    async (cardId: string) => {
      const res = await upgradeCardApi(cardId);
      applyServerProfile(res.profile);
      return res;
    },
    [applyServerProfile]
  );

  const refreshProfile = useCallback(async () => {
    const me = await fetchAuthMe();
    if (me.authenticated && me.profile) {
      applyServerProfile(me.profile);
    }
  }, [applyServerProfile]);

  return (
    <ProfileContext.Provider
      value={{
        status,
        profile,
        deckStore,
        syncStatus,
        retryBootstrap: bootstrap,
        saveDecks,
        updateProfileInfo,
        bindGuest,
        login,
        logout,
        startGuestSession,
        claimDailyChest,
        openChest,
        upgradeCard,
        refreshProfile,
      }}
    >
      {children}
    </ProfileContext.Provider>
  );
}

export function useProfile(): ProfileContextValue {
  const ctx = useContext(ProfileContext);
  if (!ctx) {
    throw new Error('useProfile doit être utilisé à l’intérieur de ProfileProvider.');
  }
  return ctx;
}
