// A deck's overview as a list of lessons (PLAN.md §5.315, the owner, 2026-12-23: the rules of thumb as one text
// are "an unreadable wall of text"). The overview's comment numbers its rules at its lines' starts ("7. …", "8b. …"),
// and a card's chapter name starts with the number of the rule it hangs on ("7d. The queen follows the g-pawn"), so
// each lesson that teaches one of the deck's cards is found under its rule. The text itself is read, never changed. Pure.
import type { Chapter } from '../study/model.ts';
import { teachesCard, namesCard, type CardRef } from './ideas.ts';
import type { Lesson } from './lesson.ts';

/** A deck's card with its chapter's name, which starts with its number. */
export interface NumberedCard extends CardRef {
  name: string;
}

/** The lessons of one rule, in the order of the cards they teach. */
export interface RuleLessons {
  rule: string;
  lessons: Lesson[];
}

const numberOf = (text: string) => /^\s*(\d+)([a-z]\d*)?\.\s/.exec(text);
const compare = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true });

/** The rules an overview's text numbers, in its order: "8", "8b" and "8c" are one, rule 8. */
export function rulesOf(chapter: Chapter): string[] {
  const text = [...chapter.root.startingComments, ...chapter.root.comments].join('\n');
  return [...new Set(text.split('\n').flatMap((line) => numberOf(line)?.[1] ?? []))];
}

/**
 * The lessons under each rule of an overview, a rule without any left out. A lesson stands once, under the first
 * card it names, or, naming none of the deck's, under the first card whose position it teaches.
 */
export function overviewLessons(chapter: Chapter, cards: readonly NumberedCard[], lessons: readonly Lesson[]): RuleLessons[] {
  const numbered = cards.flatMap((card) => {
    const m = numberOf(card.name);
    return m ? [{ card, rule: m[1]!, at: `${m[1]}${m[2] ?? ''}` }] : [];
  });
  numbered.sort((a, b) => compare(a.at, b.at));
  const placed = lessons.flatMap((lesson) => {
    const first = numbered.find((n) => namesCard(lesson, n.card)) ?? numbered.find((n) => teachesCard(lesson, n.card));
    return first ? [{ lesson, rule: first.rule, at: first.at }] : [];
  });
  placed.sort((a, b) => compare(a.at, b.at) || compare(a.lesson.id, b.lesson.id));
  return rulesOf(chapter).flatMap((rule) => {
    const of = placed.filter((p) => p.rule === rule).map((p) => p.lesson);
    return of.length ? [{ rule, lessons: of }] : [];
  });
}
