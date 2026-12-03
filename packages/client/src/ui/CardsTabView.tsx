import { getAllCharacters } from '@slop-royale/shared';
import { useProfile } from '../context/ProfileContext';
import { AudioToggleButton } from './AudioToggleButton';
import { DeckWorkshop } from './DeckWorkshop';

interface CardsTabViewProps {
  onDeckUpdated?: (nextActiveDeck: string[]) => void;
}

export function CardsTabView({ onDeckUpdated }: CardsTabViewProps) {
  const { deckStore, syncStatus, saveDecks } = useProfile();
  const totalCharacters = getAllCharacters().length;

  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="font-royal font-black text-xl tracking-wider text-[#FAF0D7] uppercase">
            Cartes &amp; Decks
          </h2>
          <p className="text-xs text-[#A09B8C]">
            {totalCharacters} champions · Deck {deckStore.activeIndex + 1} actif
          </p>
        </div>
        <AudioToggleButton />
      </div>

      <DeckWorkshop
        mode="inline"
        decks={deckStore.decks}
        activeIndex={deckStore.activeIndex}
        syncStatus={syncStatus}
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
