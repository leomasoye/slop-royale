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
  ChestOpenOptions,
  ChestOpenResponse,
  ChestOpenReward,
  EquipSkinResponse,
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
  previewChestApi,
  previewDailyChestApi,
  upgradeCardApi,
} from '../net/progressionApi';
import { equipSkinApi } from '../net/shopApi';
import {
  createDefaultDeckStore,
  loadDeckStore,
  saveDeckStore,
  type DeckStore,
} from '../storage/deckStorage';
import {
  createDefaultSkinStore,
  loadSkinStore,
  saveSkinStore,
  type SkinStore,
} from '../storage/skinStorage';

export type ProfileBootstrapStatus =
  | 'loading'
  | 'ready'
  | 'signed_out'
  | 'offline';

export type DeckSyncStatus = 'idle' | 'syncing' | 'synced' | 'local_only';

interface ProfileContextValue {
  status: ProfileBootstrapStatus;
  lastError: string | null;
  profile: PlayerProfile | null;
  deckStore: DeckStore;
  ownedSkinIds: string[];
  equippedSkins: Record<string, string>;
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
  previewDailyChest: (options?: ChestOpenOptions) => Promise<{ reward: ChestOpenReward }>;
  claimDailyChest: (options?: ChestOpenOptions) => Promise<ChestOpenResponse>;
  previewChest: (chestId: string, options?: ChestOpenOptions) => Promise<{ reward: ChestOpenReward }>;
  openChest: (chestId: string, options?: ChestOpenOptions) => Promise<ChestOpenResponse>;
  upgradeCard: (cardId: string) => Promise<CardUpgradeResponse>;
  equipSkin: (cardId: string, skinId: string | null) => Promise<EquipSkinResponse>;
  applyProfileSnapshot: (nextProfile: PlayerProfile) => void;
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
  const [lastError, setLastError] = useState<string | null>(null);
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [deckStore, setDeckStore] = useState<DeckStore>(() => loadDeckStore());
  const [skinStore, setSkinStore] = useState<SkinStore>(() => loadSkinStore());
  const [syncStatus, setSyncStatus] = useState<DeckSyncStatus>('idle');
  const bootstrapInFlight = useRef<Promise<void> | null>(null);
  const deckStoreRef = useRef<DeckStore>(deckStore);
  deckStoreRef.current = deckStore;
  const statusRef = useRef<ProfileBootstrapStatus>(status);
  statusRef.current = status;

  const applyServerProfile = useCallback((nextProfile: PlayerProfile) => {
    const nextDecks = extractDeckStore(nextProfile);
    const nextSkins: SkinStore = {
      ownedSkinIds: [...(nextProfile.ownedSkinIds ?? [])],
      equippedSkins: { ...(nextProfile.equippedSkins ?? {}) },
    };
    setProfile(nextProfile);
    setDeckStore(nextDecks);
    saveDeckStore(nextDecks);
    setSkinStore(nextSkins);
    saveSkinStore(nextSkins);
    setLastError(null);
    setStatus('ready');
    setSyncStatus('synced');
  }, []);

  const bootstrap = useCallback(async () => {
    if (bootstrapInFlight.current) {
      return bootstrapInFlight.current;
    }

    const run = (async () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setLastError('Aucune connexion internet détectée.');
        setStatus('offline');
        setSyncStatus('local_only');
        bootstrapInFlight.current = null;
        return;
      }

      setStatus((prev) => (prev === 'ready' ? prev : 'loading'));
      const retryDelays = [800, 1600];

      try {
        for (let attempt = 0; attempt <= retryDelays.length; attempt++) {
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
            return;
          } catch (err) {
            if (err instanceof AuthApiError && !err.isNetworkError && err.status < 500) {
              setLastError(null);
              setStatus('signed_out');
              setSyncStatus('local_only');
              return;
            }
            if (typeof navigator !== 'undefined' && navigator.onLine === false) {
              setLastError('Aucune connexion internet détectée.');
              setStatus('offline');
              setSyncStatus('local_only');
              return;
            }
            if (attempt < retryDelays.length) {
              await new Promise((r) => window.setTimeout(r, retryDelays[attempt]));
              continue;
            }
            setLastError(
              'Serveur temporairement injoignable. Réessaie dans quelques instants.'
            );
            setStatus('offline');
            setSyncStatus('local_only');
          }
        }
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

  useEffect(() => {
    const handleOnline = () => {
      if (statusRef.current === 'offline') {
        void bootstrap();
      }
    };
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('online', handleOnline);
    };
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
    const defaultSkins = createDefaultSkinStore();
    setProfile(null);
    setDeckStore(defaults);
    saveDeckStore(defaults);
    setSkinStore(defaultSkins);
    saveSkinStore(defaultSkins);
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

  const previewDailyChest = useCallback(async (options?: ChestOpenOptions) => {
    return previewDailyChestApi(options);
  }, []);

  const claimDailyChest = useCallback(
    async (options?: ChestOpenOptions) => {
      const res = await claimDailyChestApi(options);
      applyServerProfile(res.profile);
      return res;
    },
    [applyServerProfile]
  );

  const previewChest = useCallback(
    async (chestId: string, options?: ChestOpenOptions) => {
      return previewChestApi(chestId, options);
    },
    []
  );

  const openChest = useCallback(
    async (chestId: string, options?: ChestOpenOptions) => {
      const res = await openChestApi(chestId, options);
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

  const equipSkin = useCallback(
    async (cardId: string, skinId: string | null) => {
      const res = await equipSkinApi(cardId, skinId);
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
        lastError,
        profile,
        deckStore,
        ownedSkinIds: profile?.ownedSkinIds ?? skinStore.ownedSkinIds,
        equippedSkins: profile?.equippedSkins ?? skinStore.equippedSkins,
        syncStatus,
        retryBootstrap: bootstrap,
        saveDecks,
        updateProfileInfo,
        bindGuest,
        login,
        logout,
        startGuestSession,
        previewDailyChest,
        claimDailyChest,
        previewChest,
        openChest,
        upgradeCard,
        equipSkin,
        applyProfileSnapshot: applyServerProfile,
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
