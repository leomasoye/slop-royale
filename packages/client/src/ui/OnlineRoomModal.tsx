import { useState } from 'react';

interface OnlineRoomModalProps {
  roomCode: string;
  onCancel: () => void;
}

export function OnlineRoomModal({ roomCode, onCancel }: OnlineRoomModalProps) {
  const [feedback, setFeedback] = useState<string | null>(null);

  const shareUrl = `${window.location.origin}/?room=${roomCode}`;

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setFeedback(label);
      window.setTimeout(() => setFeedback(null), 2200);
    } catch {
      setFeedback(`Lien : ${text}`);
    }
  };

  const handleShare = async () => {
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Slop Royale — Duel 1v1',
          text: `Rejoins mon salon Slop Royale avec le code ${roomCode} !`,
          url: shareUrl,
        });
        return;
      } catch {
        // Fallback to clipboard if user cancelled or share unavailable
      }
    }
    await copyText(shareUrl, 'Lien d’invitation copié !');
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#140B05]/80 px-5">
      <div className="w-full max-w-xs royal-wood-panel rounded-2xl p-4 space-y-4">
        <div className="royal-crimson-banner rounded-xl py-2.5 px-4 text-center -mt-7">
          <h2 className="font-royal font-black text-lg uppercase tracking-wide text-[#FEF08A]">
            Salon Prêt
          </h2>
          <p className="text-xs font-semibold text-[#FEE2E2]">
            En attente de ton ami…
          </p>
        </div>

        <div className="royal-parchment rounded-xl p-3.5 text-center space-y-2">
          <div className="font-royal font-bold text-[11px] uppercase text-[#5C3A21]">
            Code du Salon
          </div>
          <div className="font-royal font-black text-4xl tracking-[0.22em] text-[#2C160B] select-all">
            {roomCode}
          </div>
          <div className="text-[11px] font-semibold text-[#78350F] break-all">
            {shareUrl}
          </div>
        </div>

        {feedback && (
          <div className="text-center text-xs font-bold text-[#FEF08A]">
            {feedback}
          </div>
        )}

        <div className="space-y-2">
          <button
            type="button"
            onClick={handleShare}
            className="w-full py-3 px-4 rounded-xl royal-gold-btn font-royal font-black text-sm uppercase tracking-wide cursor-pointer"
          >
            Partager le Lien
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void copyText(roomCode, 'Code copié !')}
              className="py-2 px-3 rounded-xl royal-blue-btn font-royal font-bold text-xs uppercase cursor-pointer"
            >
              Copier Code
            </button>
            <button
              type="button"
              onClick={onCancel}
              className="py-2 px-3 rounded-xl royal-stone-bar font-royal font-bold text-xs uppercase text-[#FEF3C7] cursor-pointer"
            >
              Annuler
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
