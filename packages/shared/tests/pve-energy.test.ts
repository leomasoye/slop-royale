import { describe, expect, it } from 'vitest';
import {
  PVE_ENERGY_MAX,
  PVE_ENERGY_REGEN_MS,
  computePveEnergy,
  toPveEnergyState,
} from '../src/pve/energy.js';

describe('PvE energy regeneration', () => {
  const t0 = 1_700_000_000_000;

  it('keeps full energy full with null nextRegenAt', () => {
    const res = computePveEnergy(PVE_ENERGY_MAX, t0, t0 + PVE_ENERGY_REGEN_MS * 3);
    expect(res.energy).toBe(PVE_ENERGY_MAX);
    const state = toPveEnergyState(PVE_ENERGY_MAX, t0, t0 + 1000);
    expect(state.energy).toBe(PVE_ENERGY_MAX);
    expect(state.max).toBe(PVE_ENERGY_MAX);
    expect(state.nextRegenAt).toBeNull();
  });

  it('regenerates 2 energy after 40 minutes (3 per hour)', () => {
    const res = computePveEnergy(0, t0, t0 + PVE_ENERGY_REGEN_MS * 2);
    expect(res.energy).toBe(2);
    expect(res.updatedAt).toBe(t0 + PVE_ENERGY_REGEN_MS * 2);
  });

  it('preserves partial regen remainder across calls', () => {
    const half = PVE_ENERGY_REGEN_MS / 2;
    const res = computePveEnergy(3, t0, t0 + PVE_ENERGY_REGEN_MS + half);
    expect(res.energy).toBe(4);
    expect(res.updatedAt).toBe(t0 + PVE_ENERGY_REGEN_MS);

    const state = toPveEnergyState(3, t0, t0 + PVE_ENERGY_REGEN_MS + half);
    expect(state.energy).toBe(4);
    expect(state.nextRegenAt).toBe(t0 + PVE_ENERGY_REGEN_MS * 2);
  });

  it('caps regenerated energy at PVE_ENERGY_MAX (10)', () => {
    const res = computePveEnergy(8, t0, t0 + PVE_ENERGY_REGEN_MS * 10);
    expect(res.energy).toBe(PVE_ENERGY_MAX);
    expect(res.updatedAt).toBe(t0 + PVE_ENERGY_REGEN_MS * 10);
  });
});
