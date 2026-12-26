import { useCallback, useState } from 'react';
import {
  toKeyCounts,
  type ChestOpenOptions,
  type ChestOpenReward,
  type ChestTier,
} from '@slop-royale/shared';
import { useProfile } from '../context/ProfileContext';

export type ChestOpenTarget =
  | { kind: 'daily'; tier: 'wooden'; source: 'daily_free' }
  | { kind: 'chest'; chestId: string; tier: ChestTier; source: string };

export interface ActiveChestSession {
  target: ChestOpenTarget;
  options: ChestOpenOptions;
  reward: ChestOpenReward;
}

export function useChestOpener(options?: {
  onChestOpened?: (chestId: string) => void;
}) {
  const {
    profile,
    previewDailyChest,
    claimDailyChest,
    previewChest,
    openChest,
  } = useProfile();
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingPrep, setPendingPrep] = useState<ChestOpenTarget | null>(null);
  const [activeChest, setActiveChest] = useState<ActiveChestSession | null>(null);

  const onChestOpened = options?.onChestOpened;

  const startPreview = useCallback(
    async (target: ChestOpenTarget, chestOptions: ChestOpenOptions) => {
      const key = target.kind === 'daily' ? 'daily' : target.chestId;
      setError(null);
      setBusyKey(key);
      try {
        const res =
          target.kind === 'daily'
            ? await previewDailyChest(chestOptions)
            : await previewChest(target.chestId, chestOptions);
        setPendingPrep(null);
        setActiveChest({
          target,
          options: chestOptions,
          reward: res.reward,
        });
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Impossible d’ouvrir ce coffre.'
        );
      } finally {
        setBusyKey(null);
      }
    },
    [previewDailyChest, previewChest]
  );

  const requestOpenTarget = useCallback(
    async (target: ChestOpenTarget) => {
      if (busyKey) return;
      const counts = toKeyCounts(profile?.inventory);
      const isCrystal = target.tier === 'crystal';
      const hasStandardKeys = counts.upgrade_key > 0 || counts.choice_key > 0;

      if (isCrystal || hasStandardKeys) {
        setError(null);
        setPendingPrep(target);
        return;
      }

      await startPreview(target, {});
    },
    [busyKey, profile?.inventory, startPreview]
  );

  const requestOpenDaily = useCallback(async () => {
    await requestOpenTarget({
      kind: 'daily',
      tier: 'wooden',
      source: 'daily_free',
    });
  }, [requestOpenTarget]);

  const requestOpenChest = useCallback(
    async (chest: { id: string; tier: ChestTier; source: string }) => {
      await requestOpenTarget({
        kind: 'chest',
        chestId: chest.id,
        tier: chest.tier,
        source: chest.source,
      });
    },
    [requestOpenTarget]
  );

  const confirmPrep = useCallback(
    async (chestOptions: ChestOpenOptions) => {
      if (!pendingPrep || busyKey) return;
      await startPreview(pendingPrep, chestOptions);
    },
    [pendingPrep, busyKey, startPreview]
  );

  const claimActiveChest = useCallback(async () => {
    if (!activeChest) return;
    if (activeChest.target.kind === 'daily') {
      await claimDailyChest(activeChest.options);
    } else {
      await openChest(activeChest.target.chestId, activeChest.options);
      onChestOpened?.(activeChest.target.chestId);
    }
  }, [activeChest, claimDailyChest, openChest, onChestOpened]);

  return {
    busyKey,
    error,
    setError,
    pendingPrep,
    closePrep: () => setPendingPrep(null),
    confirmPrep,
    activeChest,
    closeActiveChest: () => setActiveChest(null),
    claimActiveChest,
    requestOpenDaily,
    requestOpenChest,
  };
}
