import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { getSkinDef } from '@slop-royale/shared';
import { audioEngine } from '../audio/AudioEngine';
import { useProfile } from '../context/ProfileContext';
import { RoyalGoldIcon, TranscendentCrystalIcon } from './CurrencyIcons';
import { SkinUnlockModal } from './SkinUnlockModal';

export interface RewardFlyOptions {
  currency: 'gold' | 'crystals';
  count?: number;
  fromX?: number;
  fromY?: number;
}

interface FlyParticle {
  id: number;
  currency: 'gold' | 'crystals';
  startX: number;
  startY: number;
  midX: number;
  midY: number;
  flyX: number;
  flyY: number;
  delayMs: number;
  durationMs: number;
}

interface BurstParticle {
  id: number;
  x: number;
  y: number;
  bx: number;
  by: number;
  color: string;
}

interface RewardFeedbackContextValue {
  triggerRewardFly: (options: RewardFlyOptions) => void;
  triggerCelebrationBurst: (
    x?: number,
    y?: number,
    tone?: 'gold' | 'cyan'
  ) => void;
  triggerSkinUnlock: (skinId: string) => void;
}

const RewardFeedbackContext = createContext<RewardFeedbackContextValue | null>(
  null
);

function findVisibleTargetRect(
  currency: 'gold' | 'crystals'
): DOMRect | null {
  if (typeof document === 'undefined') return null;
  const nodes = document.querySelectorAll<HTMLElement>(
    `[data-reward-target="${currency}"]`
  );
  for (const el of nodes) {
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      return rect;
    }
  }
  return null;
}

function pulseVisibleTargets(currency: 'gold' | 'crystals'): void {
  if (typeof document === 'undefined') return;
  const nodes = document.querySelectorAll<HTMLElement>(
    `[data-reward-target="${currency}"]`
  );
  for (const el of nodes) {
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) continue;
    el.classList.remove('ui-counter-punch');
    void el.offsetWidth;
    el.classList.add('ui-counter-punch');
  }
}

export function RewardFeedbackProvider({ children }: { children: ReactNode }) {
  const { profile, equippedSkins, equipSkin } = useProfile();
  const [flyParticles, setFlyParticles] = useState<FlyParticle[]>([]);
  const [burstParticles, setBurstParticles] = useState<BurstParticle[]>([]);
  const [skinUnlockQueue, setSkinUnlockQueue] = useState<string[]>([]);
  const prevProfileIdRef = useRef<string | null>(null);
  const prevOwnedSkinsRef = useRef<Set<string> | null>(null);
  const nextIdRef = useRef(1);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    if (!profile) {
      prevProfileIdRef.current = null;
      prevOwnedSkinsRef.current = null;
      setSkinUnlockQueue([]);
      return;
    }
    const currentOwned = new Set(profile.ownedSkinIds ?? []);
    if (prevProfileIdRef.current !== profile.id || !prevOwnedSkinsRef.current) {
      // Initial load, login, or account switch: snapshot without triggering unlock modals
      prevProfileIdRef.current = profile.id;
      prevOwnedSkinsRef.current = currentOwned;
      return;
    }
    const newlyUnlocked: string[] = [];
    for (const id of currentOwned) {
      if (!prevOwnedSkinsRef.current.has(id) && getSkinDef(id)) {
        newlyUnlocked.push(id);
      }
    }
    prevOwnedSkinsRef.current = currentOwned;
    if (newlyUnlocked.length > 0) {
      setSkinUnlockQueue((prev) => {
        const seen = new Set(prev);
        const additions = newlyUnlocked.filter((id) => !seen.has(id));
        return additions.length > 0 ? [...prev, ...additions] : prev;
      });
    }
  }, [profile]);

  const triggerSkinUnlock = useCallback((skinId: string) => {
    if (!getSkinDef(skinId)) return;
    setSkinUnlockQueue((prev) => (prev.includes(skinId) ? prev : [...prev, skinId]));
  }, []);

  useEffect(() => {
    return () => {
      for (const id of timersRef.current) {
        window.clearTimeout(id);
      }
      timersRef.current = [];
    };
  }, []);

  const scheduleCleanup = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
  }, []);

  const triggerRewardFly = useCallback(
    ({ currency, count = 6, fromX, fromY }: RewardFlyOptions) => {
      if (typeof window === 'undefined') return;
      const startX = fromX ?? window.innerWidth * 0.5;
      const startY = fromY ?? window.innerHeight * 0.52;
      const targetRect = findVisibleTargetRect(currency);
      const targetX = targetRect
        ? targetRect.left + targetRect.width * 0.5
        : window.innerWidth * 0.35;
      const targetY = targetRect
        ? targetRect.top + targetRect.height * 0.5
        : 48;

      const clampedCount = Math.max(3, Math.min(8, count));
      const created: FlyParticle[] = [];

      for (let i = 0; i < clampedCount; i++) {
        const id = nextIdRef.current++;
        const spreadX = (Math.random() - 0.5) * 44;
        const spreadY = (Math.random() - 0.5) * 28;
        const delayMs = i * 45;
        const durationMs = 480 + i * 20;
        const flyX = targetX - startX;
        const flyY = targetY - startY;
        const midX = flyX * 0.32 + spreadX;
        const midY = flyY * 0.25 - 22 + spreadY;

        created.push({
          id,
          currency,
          startX,
          startY,
          midX,
          midY,
          flyX,
          flyY,
          delayMs,
          durationMs,
        });

        scheduleCleanup(() => {
          pulseVisibleTargets(currency);
          audioEngine.playUiCollect(i);
        }, delayMs + durationMs - 40);
      }

      setFlyParticles((prev) => [...prev, ...created]);
      const createdIds = new Set(created.map((p) => p.id));
      const maxTime = (clampedCount - 1) * 45 + 480 + clampedCount * 20 + 80;
      scheduleCleanup(() => {
        setFlyParticles((prev) => prev.filter((p) => !createdIds.has(p.id)));
      }, maxTime);
    },
    [scheduleCleanup]
  );

  const triggerCelebrationBurst = useCallback(
    (x?: number, y?: number, tone: 'gold' | 'cyan' = 'gold') => {
      if (typeof window === 'undefined') return;
      const cx = x ?? window.innerWidth * 0.5;
      const cy = y ?? window.innerHeight * 0.5;
      const palette =
        tone === 'cyan'
          ? ['#0AC8B9', '#CDFAFA', '#FACC15']
          : ['#FACC15', '#FAF0D7', '#0AC8B9'];

      const created: BurstParticle[] = Array.from({ length: 10 }).map(
        (_, idx) => {
          const angle = (Math.PI * 2 * idx) / 10 + (Math.random() - 0.5) * 0.3;
          const dist = 28 + Math.random() * 28;
          return {
            id: nextIdRef.current++,
            x: cx,
            y: cy,
            bx: Math.cos(angle) * dist,
            by: Math.sin(angle) * dist - 8,
            color: palette[idx % palette.length]!,
          };
        }
      );

      setBurstParticles((prev) => [...prev, ...created]);
      const createdIds = new Set(created.map((p) => p.id));
      scheduleCleanup(() => {
        setBurstParticles((prev) => prev.filter((p) => !createdIds.has(p.id)));
      }, 420);
    },
    [scheduleCleanup]
  );

  const activeUnlockSkinId = skinUnlockQueue[0] ?? null;
  const activeUnlockSkin = activeUnlockSkinId ? getSkinDef(activeUnlockSkinId) : null;
  const activeUnlockEquipped = Boolean(
    activeUnlockSkin && equippedSkins[activeUnlockSkin.characterId] === activeUnlockSkin.id
  );

  return (
    <RewardFeedbackContext.Provider
      value={{ triggerRewardFly, triggerCelebrationBurst, triggerSkinUnlock }}
    >
      {children}

      {activeUnlockSkinId && (
        <SkinUnlockModal
          skinId={activeUnlockSkinId}
          queueRemaining={Math.max(0, skinUnlockQueue.length - 1)}
          alreadyEquipped={activeUnlockEquipped}
          onEquip={equipSkin}
          onClose={() => setSkinUnlockQueue((prev) => prev.slice(1))}
        />
      )}

      {(flyParticles.length > 0 || burstParticles.length > 0) && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-[80] pointer-events-none overflow-hidden"
        >
          {flyParticles.map((p) => (
            <div
              key={p.id}
              className="fixed -translate-x-1/2 -translate-y-1/2 ui-fly-icon"
              style={{
                left: `${p.startX}px`,
                top: `${p.startY}px`,
                ['--mid-x' as string]: `${p.midX}px`,
                ['--mid-y' as string]: `${p.midY}px`,
                ['--fly-x' as string]: `${p.flyX}px`,
                ['--fly-y' as string]: `${p.flyY}px`,
                ['--fly-delay' as string]: `${p.delayMs}ms`,
                ['--fly-dur' as string]: `${p.durationMs}ms`,
              }}
            >
              {p.currency === 'gold' ? (
                <RoyalGoldIcon className="w-5 h-5 drop-shadow-[0_2px_6px_rgba(250,204,21,0.7)]" />
              ) : (
                <TranscendentCrystalIcon className="w-5 h-5 drop-shadow-[0_2px_6px_rgba(34,211,238,0.7)]" />
              )}
            </div>
          ))}

          {burstParticles.map((b) => (
            <span
              key={b.id}
              className="fixed w-2 h-2 -translate-x-1/2 -translate-y-1/2 ui-burst-particle"
              style={{
                left: `${b.x}px`,
                top: `${b.y}px`,
                backgroundColor: b.color,
                boxShadow: `0 0 8px ${b.color}`,
                ['--bx' as string]: `${b.bx}px`,
                ['--by' as string]: `${b.by}px`,
              }}
            />
          ))}
        </div>
      )}
    </RewardFeedbackContext.Provider>
  );
}

export function useRewardFeedback(): RewardFeedbackContextValue {
  const ctx = useContext(RewardFeedbackContext);
  if (!ctx) {
    throw new Error(
      'useRewardFeedback doit être utilisé à l’intérieur de RewardFeedbackProvider.'
    );
  }
  return ctx;
}
