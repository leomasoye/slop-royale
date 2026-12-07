import { getAllCharacters } from '@slop-royale/shared';
import { useProfile } from '../context/ProfileContext';
import { AnimatedCounter } from './AnimatedCounter';
import { AudioToggleButton } from './AudioToggleButton';
import { RoyalGoldIcon, TranscendentCrystalIcon } from './CurrencyIcons';
import { DeckWorkshop } from './DeckWorkshop';

interface CardsTabViewProps {
  onDeckUpdated?: (nextActiveDeck: string[]) => void;
  onOpenShop?: () => void;
}

export function CardsTabView({ onDeckUpdated, onOpenShop }: CardsTabViewProps) {
  const {
    profile,
    deckStore,
    ownedSkinIds,
    equippedSkins,
    syncStatus,
    saveDecks,
    upgradeCard,
    equipSkin,
  } = useProfile();
  const totalCharacters = getAllCharacters().length;
  const ownedCount = profile ? profile.cards.length : totalCharacters;

  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="font-royal font-black text-xl tracking-wider text-[#FAF0D7] uppercase">
            Collection &amp; Decks
          </h2>
          <p className="text-xs text-[#A09B8C]">
            {ownedCount}/{totalCharacters} champions · Deck {deckStore.activeIndex + 1} actif
          </p>
        </div>
        <AudioToggleButton />
      </div>

      {profile && (
        <div className="royal-wood-panel rounded-xl px-3 py-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              data-reward-target="gold"
              className="px-2.5 py-0.5 rounded-full royal-stone-bar inline-flex items-center gap-1 font-royal font-black text-xs text-[#FACC15] tabular-nums"
            >
              <RoyalGoldIcon className="w-3.5 h-3.5 shrink-0" />
              <AnimatedCounter value={profile.royalGold} />
            </span>
            <span
              data-reward-target="crystals"
              className="px-2.5 py-0.5 rounded-full royal-stone-bar inline-flex items-center gap-1 font-royal font-black text-xs text-[#22D3EE] tabular-nums"
            >
              <TranscendentCrystalIcon className="w-3.5 h-3.5 shrink-0" />
              <AnimatedCounter value={profile.transcendentCrystals} />
            </span>
          </div>
          <span className="font-royal font-bold text-[10px] uppercase text-[#C8AA6E]">
            Niv. {profile.level}
          </span>
        </div>
      )}

      <DeckWorkshop
        mode="inline"
        decks={deckStore.decks}
        activeIndex={deckStore.activeIndex}
        syncStatus={syncStatus}
        playerCards={profile?.cards}
        royalGold={profile?.royalGold}
        ownedSkinIds={ownedSkinIds}
        equippedSkins={equippedSkins}
        onUpgradeCard={
          profile
            ? async (cardId) => {
                await upgradeCard(cardId);
              }
            : undefined
        }
        onEquipSkin={
          profile
            ? async (cardId, skinId) => {
                await equipSkin(cardId, skinId);
              }
            : undefined
        }
        onOpenShop={onOpenShop}
        onSave={(nextDecks, nextActiveIndex) => {
          void saveDecks(nextDecks, nextActiveIndex);
          const nextActive = nextDecks[nextActiveIndex];
          if (nextActive && onDeckUpdated) {
            onDeckUpdated(nextActive);
          }
        }}
      />
    </>
  );
}
