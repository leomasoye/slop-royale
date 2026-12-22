export const PVE_ENERGY_MAX = 10;
export const PVE_ENERGY_REGEN_MS = 20 * 60 * 1000; // 3 per hour
export const PVE_ENERGY_COST = 1;
export const PVE_ENERGY_GOLD_COST = 100;

export interface PveEnergyState {
  energy: number;
  max: number;
  nextRegenAt: number | null;
  regenIntervalMs: number;
}

export function computePveEnergy(
  stored: number,
  updatedAt: number,
  now: number
): { energy: number; updatedAt: number } {
  const clampedStored = Math.max(0, Math.min(PVE_ENERGY_MAX, Math.floor(stored)));
  if (clampedStored >= PVE_ENERGY_MAX) {
    return { energy: PVE_ENERGY_MAX, updatedAt: now };
  }
  const elapsed = Math.max(0, now - updatedAt);
  const regen = Math.floor(elapsed / PVE_ENERGY_REGEN_MS);
  if (regen <= 0) {
    return { energy: clampedStored, updatedAt };
  }
  const nextEnergy = Math.min(PVE_ENERGY_MAX, clampedStored + regen);
  const nextUpdatedAt =
    nextEnergy >= PVE_ENERGY_MAX
      ? now
      : updatedAt + regen * PVE_ENERGY_REGEN_MS;
  return { energy: nextEnergy, updatedAt: nextUpdatedAt };
}

export function toPveEnergyState(
  energy: number,
  updatedAt: number,
  now: number
): PveEnergyState {
  const computed = computePveEnergy(energy, updatedAt, now);
  return {
    energy: computed.energy,
    max: PVE_ENERGY_MAX,
    nextRegenAt:
      computed.energy >= PVE_ENERGY_MAX
        ? null
        : computed.updatedAt + PVE_ENERGY_REGEN_MS,
    regenIntervalMs: PVE_ENERGY_REGEN_MS,
  };
}
