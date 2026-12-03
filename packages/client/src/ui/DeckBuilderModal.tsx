import type { PlayerCardState } from '@slop-royale/shared';
import { DeckWorkshop } from './DeckWorkshop';

interface DeckBuilderModalProps {
  decks: string[][];
  activeIndex: number;
  playerCards?: PlayerCardState[];
  royalGold?: number;
  onUpgradeCard?: (cardId: string) => Promise<void>;
  onSave: (nextDecks: string[][], nextActiveIndex: number) => void;
  onClose: () => void;
}

export function DeckBuilderModal({
  decks,
  activeIndex,
  playerCards,
  royalGold,
  onUpgradeCard,
  onSave,
  onClose,
}: DeckBuilderModalProps) {
  return (
    <DeckWorkshop
      mode="modal"
      decks={decks}
      activeIndex={activeIndex}
      playerCards={playerCards}
      royalGold={royalGold}
      onUpgradeCard={onUpgradeCard}
      onSave={onSave}
      onClose={onClose}
    />
  );
}
