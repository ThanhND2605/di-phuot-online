import { questPeople } from '@phuot/content';
import { questsVi } from '../i18n/quests.vi';
import { questsEn } from '../i18n/quests.en';
import type { Locale } from '../i18n';

export function splitGiver(giver: string) {
  const comma = giver.indexOf(',');
  return comma < 0
    ? { name: giver.trim(), job: '' }
    : { name: giver.slice(0, comma).trim(), job: giver.slice(comma + 1).trim() };
}

/** Keep one or two complete sentences; never truncate somebody mid-sentence. */
export function openingThanks(text: string): string {
  const sentences =
    text.match(/[^.!?…]+(?:\.{3}|[.!?…]+)[”"’']*|[^.!?…]+$/gu)?.map((s) => s.trim()) ?? [];
  const two = sentences.slice(0, 2).join(' ');
  return two.length <= 90 ? two : (sentences[0] ?? text);
}

/** Completion IDs are oldest first. Unknown content from another version stays harmless. */
export function metPeople(helpedQuestIds: readonly string[], locale: Locale) {
  const messages: Readonly<Record<string, string>> = locale === 'vi' ? questsVi : questsEn;
  const seen = new Set<string>();
  const known = [...helpedQuestIds].reverse().flatMap((questId) => {
    if (seen.has(questId)) return [];
    seen.add(questId);
    const appearance = questPeople.find((person) => person.questId === questId);
    const giver = messages[`quest.${questId}.giver`];
    const thanks = messages[`quest.${questId}.thanks`];
    return appearance && giver && thanks
      ? [{ questId, appearance, ...splitGiver(giver), thanks: openingThanks(thanks) }]
      : [];
  });
  return { people: known.slice(0, 3), remaining: Math.max(0, known.length - 3) };
}
