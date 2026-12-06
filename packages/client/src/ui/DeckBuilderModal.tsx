import type { PlayerCardState } from '@slop-royale/shared';
import { DeckWorkshop } from './DeckWorkshop';

interface DeckBuilderModalProps {
  decks: string[][];
  activeIndex: number;
  playerCards?: PlayerCardState[];
  royalGold?: number;
  ownedSkinIds?: string[];
  equippedSkins?: Record<string, string>;
  onUpgradeCard?: (cardId: string) => Promise<void>;
  onEquipSkin?: (cardId: string, skinId: string | null) => Promise<void>;
  onSave: (nextDecks: string[][], nextActiveIndex: number) => void;
  onClose: () => void;
}

export function DeckBuilderModal({
  decks,
  activeIndex,
  playerCards,
  royalGold,
  ownedSkinIds,
  equippedSkins,
  onUpgradeCard,
  onEquipSkin,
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
      ownedSkinIds={ownedSkinIds}
      equippedSkins={equippedSkins}
      onUpgradeCard={onUpgradeCard}
      onEquipSkin={onEquipSkin}
      onSave={onSave}
      onClose={onClose}
    />
  );
}
