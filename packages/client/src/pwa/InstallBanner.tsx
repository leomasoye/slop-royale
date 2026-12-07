import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function InstallBanner() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isIosHint, setIsIosHint] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;

    if (isStandalone) return;

    const ua = window.navigator.userAgent;
    const isIos = /iPad|iPhone|iPod/.test(ua);
    const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
    if (isIos && isSafari) {
      setIsIosHint(true);
    }

    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  if (dismissed || (!deferredPrompt && !isIosHint)) {
    return null;
  }

  return (
    <div className="royal-parchment rounded-xl p-3 flex items-center justify-between gap-3">
      <div className="flex items-center gap-2.5 min-w-0">
        <img
          src="/assets/ui/game-icon.png"
          alt="Icône Slop Royale"
          className="w-10 h-10 rounded-xl border border-[#C8AA6E]/75 shrink-0 shadow-md"
        />
        <div className="space-y-0.5 min-w-0">
          <div className="font-royal font-black text-xs uppercase tracking-wider text-[#C8AA6E]">
            Installer sur mobile
          </div>
          {deferredPrompt ? (
            <p className="text-xs font-medium text-[#A09B8C]">
              Ajoute Slop Royale sur ton écran d&apos;accueil pour jouer en plein écran.
            </p>
          ) : (
            <p className="text-xs font-medium text-[#A09B8C]">
              Sur iPhone/iPad : appuie sur <span className="font-bold text-[#F0E6D2]">Partager</span> puis{' '}
              <span className="font-bold text-[#F0E6D2]">Sur l&apos;écran d&apos;accueil</span>.
            </p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {deferredPrompt && (
          <button
            type="button"
            onClick={async () => {
              await deferredPrompt.prompt();
              await deferredPrompt.userChoice;
              setDeferredPrompt(null);
            }}
            className="px-3 py-1.5 rounded-lg royal-gold-btn font-royal font-black text-xs uppercase cursor-pointer"
          >
            Installer
          </button>
        )}
        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="px-1.5 py-1 text-xs font-bold text-[#A09B8C] hover:text-[#F0E6D2] cursor-pointer"
          aria-label="Fermer"
        >
          ✕
        </button>
      </div>
    </div>
  );
}
