import { getPveStageDef } from '../pve/stages.js';
import { getQuestDef } from '../quests/registry.js';
import { CHEST_SOURCE_LABELS } from './scaling.js';

export function formatChestSourceLabel(source: string): string {
  const direct = CHEST_SOURCE_LABELS[source];
  if (direct) return direct;

  if (source.startsWith('quest:')) {
    const questId = source.slice('quest:'.length);
    const quest = getQuestDef(questId);
    return quest ? `Quête · ${quest.title}` : 'Quête Royale';
  }

  if (
    source.startsWith('pve_first_clear:') ||
    source.startsWith('pve_stage:') ||
    source.startsWith('pve:')
  ) {
    const idx = source.indexOf(':');
    const stageId = idx >= 0 ? source.slice(idx + 1) : '';
    const stage = stageId ? getPveStageDef(stageId) : undefined;
    return stage ? `Solo PvE · ${stage.title}` : 'Victoire Solo PvE';
  }

  if (source.startsWith('pve_')) {
    return 'Victoire Solo PvE';
  }

  return 'Récompense Royale';
}
