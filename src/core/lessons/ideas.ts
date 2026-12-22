// Idea lessons and the idea cards they teach (PLAN.md §5.311). A lesson teaches a card when it names it
// (`cards`, an idea lesson made from the deck), or when one of its anchors is the card's position (a lesson
// made from his misses at that position teaches the card's move too). The app offers the lesson before a
// new card is asked and on the card's back, and a lesson's end hands over to its cards. Pure.
import { positionKey } from '../chess/positionKey.ts';
import type { Idea } from '../ideas/cards.ts';
import { parseIdeaCard } from '../progress/cards.ts';
import { isIdeaLesson, type Lesson } from './lesson.ts';

/** A card as a lesson finds it: its deck's study, its chapter, and the keys of its positions (a rule's pool has several). */
export interface CardRef {
  sid: string;
  cid: string;
  keys: readonly string[];
}

/** An idea as a lesson finds it: the card scheduled (a rule's, whichever of its positions is in front). */
export function cardRef(idea: Idea): CardRef {
  const cid = parseIdeaCard(idea.card)?.cid ?? idea.cid;
  return { sid: idea.sid, cid, keys: (idea.pool ?? [idea]).map((i) => positionKey(i.fen)) };
}

/** The lesson names the card. */
export const namesCard = (lesson: Lesson, card: { sid: string; cid: string }): boolean => lesson.cards.some((c) => c.sid === card.sid && c.cid === card.cid);

/** The lesson teaches the card: it names it, or one of its anchors is a position of the card's. */
export const teachesCard = (lesson: Lesson, card: CardRef): boolean => namesCard(lesson, card) || lesson.anchors.some((a) => card.keys.includes(a));

const byId = (a: Lesson, b: Lesson) => a.id.localeCompare(b.id, 'en', { numeric: true }) || (a.study < b.study ? -1 : a.study > b.study ? 1 : 0);

/**
 * Idea lessons in their course's order: by id, numbers read as numbers ("idea-02-…" before "idea-14b-…"),
 * so a session names them in the order they are learned.
 */
export function ideaLessonOrder(lessons: readonly Lesson[]): Lesson[] {
  return [...lessons].sort(byId);
}

/** The lessons that teach a card: those that name it first (in their order), then those anchored at its position (as given). */
export function lessonsForCard(lessons: readonly Lesson[], card: CardRef): Lesson[] {
  const named = ideaLessonOrder(lessons.filter((l) => namesCard(l, card)));
  return [...named, ...lessons.filter((l) => !namesCard(l, card) && teachesCard(l, card))];
}

/** The deck's cards a lesson teaches, in the deck's order (each rule's card once). */
export function cardsOfLesson(lesson: Lesson, deck: readonly Idea[]): Idea[] {
  const seen = new Set<string>();
  return deck.filter((idea) => {
    if (seen.has(idea.card) || !teachesCard(lesson, cardRef(idea))) return false;
    seen.add(idea.card);
    return true;
  });
}

/** The cards a lesson names that are not among `deck` (not enrolled, or their chapter gone). */
export function cardsNotIn(lesson: Lesson, deck: readonly Idea[]): { sid: string; cid: string }[] {
  const have = new Set(deck.map((i) => i.card as string));
  return lesson.cards.filter((c) => !have.has(`i|${c.sid}|${c.cid}`));
}

/** A list of lessons as the lists show them: the idea lessons first, as a course, then the rest as given. */
export function ideaLessonsFirst(lessons: readonly Lesson[]): Lesson[] {
  return [...ideaLessonOrder(lessons.filter(isIdeaLesson)), ...lessons.filter((l) => !isIdeaLesson(l))];
}
