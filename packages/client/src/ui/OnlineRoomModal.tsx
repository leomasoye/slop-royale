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
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#040914]/85 backdrop-blur-sm px-5">
      <div className="w-full max-w-xs royal-wood-panel rounded-2xl p-4 space-y-4 hex-modal-in">
        <div className="royal-blue-btn rounded-xl py-2.5 px-4 text-center -mt-7">
          <div className="flex items-center justify-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[#0AC8B9] animate-ping" />
            <h2 className="font-royal font-black text-lg uppercase tracking-wider text-[#F0E6D2]">
              Salon Prêt
            </h2>
          </div>
          <p className="text-xs font-semibold text-[#CDFAFA]/90">
            En attente de ton adversaire…
          </p>
        </div>

        <div className="royal-parchment rounded-xl p-3.5 text-center space-y-2">
          <div className="font-royal font-bold text-[11px] uppercase tracking-wider text-[#C8AA6E]">
            Code du Salon
          </div>
          <div className="font-royal font-black text-4xl tracking-[0.22em] text-[#0AC8B9] drop-shadow-[0_0_12px_rgba(10,200,185,0.4)] select-all">
            {roomCode}
          </div>
          <div className="text-[11px] font-medium text-[#A09B8C] break-all">
            {shareUrl}
          </div>
        </div>

        {feedback && (
          <div className="text-center text-xs font-bold text-[#0AC8B9]">
            {feedback}
          </div>
        )}

        <div className="space-y-2">
          <button
            type="button"
            onClick={handleShare}
            className="w-full py-3 px-4 rounded-xl royal-gold-btn hex-shimmer font-royal font-black text-sm uppercase tracking-wide cursor-pointer"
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
              className="py-2 px-3 rounded-xl royal-stone-bar font-royal font-bold text-xs uppercase text-[#F0E6D2] cursor-pointer"
            >
              Annuler
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
