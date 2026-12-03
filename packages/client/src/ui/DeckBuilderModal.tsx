import { DeckWorkshop } from './DeckWorkshop';

interface DeckBuilderModalProps {
  decks: string[][];
  activeIndex: number;
  onSave: (nextDecks: string[][], nextActiveIndex: number) => void;
  onClose: () => void;
}

export function DeckBuilderModal({
  decks,
  activeIndex,
  onSave,
  onClose,
}: DeckBuilderModalProps) {
  return (
    <DeckWorkshop
      mode="modal"
      decks={decks}
      activeIndex={activeIndex}
      onSave={onSave}
      onClose={onClose}
    />
  );
}
