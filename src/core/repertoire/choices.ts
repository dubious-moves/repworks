// Alternative lines (PLAN.md §5.283, the owner's request of 2026-12-12): where a chapter's tree
// branches on a move of the chapter's side (two or more moves of ours at one node), the branches are
// a choice: equally good ways on, each with the lines below it, and knowing any one is enough. In
// training the choice is one review item, and the user picks the branch to enter.
// - No mark in the PGN: any such node is a choice (the owner's word: an untagged second move of ours
//   has no use of its own). The first variation is the main move and the others are its
//   alternatives (`isAlternative`, for the study's notation and the explorer); in training the
//   branches are equal.
// - By the chapter's tree, not by position: two chapters that play different moves in one position
//   (1. d4 in one, 1. e4 in another) are separate chapters, not a choice, and stay as before (D3:
//   both accepted, the other then asked).
// - One branch of a choice is active (`activeBranches`): a branch walked today (the first such in tree
//   order: the choice was reviewed today, and stays reviewed through that branch for the rest of the
//   day, §5.291), else the main move's branch once learned (its home, the owner's word of 2026-12-17,
//   §5.293: the alternatives are never proposed), else, the main move never learned, a branch learned
//   with nothing due (the first such), else the branch with the earliest due move. The other branches'
//   moves are held: never due while their choice is reviewed through another branch, and asked again
//   only when the user chooses that branch. A branch with nothing learned holds nothing.
// - A move is held when every line the session could walk it on reaches it through a held branch, so a
//   move shared with a line outside the choice (another chapter, a transposition) stays due. A paused
//   line, and one outside the session (another study's, or not one of a checklist line's), is never
//   walked and keeps nothing due (§5.335). Nested choices are decided deepest first, so an inner
//   choice's held moves don't keep its outer branch due.
// Pure: the due moves come in as a map.
import type { CardId } from '../progress/cards.ts';
import type { Line, RepertoireIndex } from './index.ts';

/** A line's pass through a choice: the move it plays there and where on the line. */
export interface Crossing {
  line: Line;
  /** The move's index in `line.cards` (and `line.plies`). */
  at: number;
  san: string;
}

export interface ChoiceGroup {
  /** `<sid>|<cid>|<the moves before the choice>`: see `choiceId`. */
  id: string;
  sid: string;
  cid: string;
  /** The moves before the choice, from the chapter's start. */
  path: readonly string[];
  /** The moves of ours there, in tree order (the first is the main move). */
  sans: string[];
  crossings: Crossing[];
}

/** A choice's id: its chapter and the moves before it. */
export const choiceId = (sid: string, cid: string, path: readonly string[]) => `${sid}|${cid}|${path.join(' ')}`;

interface Trie {
  next: Map<string, Trie>;
}

const groupsMemo = new WeakMap<RepertoireIndex['lines'], Map<string, ChoiceGroup>>();

/** Every choice of the index's chapters, by id, with the lines through each. */
export function choiceGroups(index: Pick<RepertoireIndex, 'lines'>): Map<string, ChoiceGroup> {
  const memo = groupsMemo.get(index.lines);
  if (memo) return memo;
  const out = new Map<string, ChoiceGroup>();
  // Each chapter's lines as a tree: a node with two moves or more after an own ply is a choice.
  const tries = new Map<string, Trie>();
  for (const line of index.lines) {
    const chapter = `${line.sid}|${line.cid}`;
    let node: Trie | undefined = tries.get(chapter);
    if (!node) tries.set(chapter, (node = { next: new Map() }));
    for (const san of line.path) {
      let child: Trie | undefined = node.next.get(san);
      if (!child) node.next.set(san, (child = { next: new Map() }));
      node = child;
    }
  }
  for (const line of index.lines) {
    let node = tries.get(`${line.sid}|${line.cid}`)!;
    let own = 0;
    for (let ply = 0; ply < line.path.length; ply++) {
      const isOwn = line.plies[own] === ply;
      if (isOwn && node.next.size > 1) {
        const path = line.path.slice(0, ply);
        const id = choiceId(line.sid, line.cid, path);
        let group = out.get(id);
        if (!group) out.set(id, (group = { id, sid: line.sid, cid: line.cid, path, sans: [...node.next.keys()], crossings: [] }));
        group.crossings.push({ line, at: own, san: line.path[ply]! });
      }
      if (isOwn) own++;
      node = node.next.get(line.path[ply]!)!;
    }
  }
  groupsMemo.set(index.lines, out);
  return out;
}

/** Whether the chapter's moves `path` end before a choice: two moves of ours or more after them. */
export function isChoiceAt(index: Pick<RepertoireIndex, 'lines'>, sid: string, cid: string, path: readonly string[]): boolean {
  return choiceGroups(index).has(choiceId(sid, cid, path));
}

/**
 * Whether a node's child is an alternative (§5.283): not the first of two moves or more of the
 * chapter's side. `sideToMove` is whose turn it is at the node, `side` the chapter's.
 */
export function isAlternative(childIndex: number, siblings: number, sideToMove: string, side: string | undefined): boolean {
  return childIndex > 0 && siblings > 1 && sideToMove === side;
}

/** A choice's main move: its first branch whose move there is not suspended (a suspended move is played for the user, never chosen). */
export function mainOf(group: ChoiceGroup, suspended: (card: CardId) => boolean = () => false): string | undefined {
  const out = new Set<string>();
  for (const c of group.crossings) if (suspended(c.line.cards[c.at]!)) out.add(c.san);
  return group.sans.find((san) => !out.has(san));
}

export interface ChoiceHold {
  /** Moves held: due by their own schedule, but their choice is reviewed through another branch. */
  held: Set<CardId>;
  /** The branch active at each choice (its move's SAN), by the choice's id, where one is. */
  active: Map<string, string>;
}

/**
 * Which branch of each choice is active today, and the moves the others hold back. `due`: the moves
 * due by their own schedules, with when (a move in its learning step counts once the step has
 * passed); `learned`: whether a move has been taught or reviewed; `today`: whether it was answered
 * (reviewed or taught) today; `suspended`: a move played for the user, whose branch is never the main
 * one. A branch walked today is the choice's for the rest of the day (the owner, 2026-12-17, §5.291: a
 * move of it missed and due again later today no longer hands the choice to the other branch, which
 * would walk the same line twice when he chooses the main move again). Else the main move's branch,
 * once learned, whatever is due on either (the owner, 2026-12-17, §5.293: "the main move should be the
 * home branch and the alternatives shouldn't be proposed"). `walks`: whether the session may walk a line
 * (§5.335); only those keep a move due.
 */
export function activeBranches(
  index: Pick<RepertoireIndex, 'lines'>,
  due: ReadonlyMap<CardId, number>,
  learned: (card: CardId) => boolean,
  today: (card: CardId) => boolean = () => false,
  suspended: (card: CardId) => boolean = () => false,
  walks: (line: Line) => boolean = () => true,
): ChoiceHold {
  const held = new Set<CardId>();
  const active = new Map<string, string>();
  const groups = choiceGroups(index);
  if (!groups.size) return { held, active };
  // From which move on each line is held (its index in `cards`): the earliest choice that holds it.
  const heldFrom = new Map<Line, number>();
  // The lines each due move can be walked on, with its index there.
  const linesOf = new Map<CardId, { line: Line; at: number }[]>();
  for (const line of index.lines) {
    if (line.paused || !walks(line)) continue;
    line.cards.forEach((card, at) => {
      if (!due.has(card)) return;
      const list = linesOf.get(card) ?? [];
      list.push({ line, at });
      linesOf.set(card, list);
    });
  }
  const sorted = [...groups.values()].sort((a, b) => b.path.length - a.path.length);
  for (const group of sorted) {
    // Each branch's moves at and below the choice: whether one was learned, and the earliest due.
    const branches = new Map<string, { due: number; learned: boolean; today: boolean }>();
    for (const san of group.sans) branches.set(san, { due: Infinity, learned: false, today: false });
    for (const c of group.crossings) {
      const b = branches.get(c.san)!;
      for (let i = c.at; i < c.line.cards.length; i++) {
        const card = c.line.cards[i]!;
        if (learned(card)) b.learned = true;
        if (today(card)) b.today = true;
        if (due.has(card) && !held.has(card)) b.due = Math.min(b.due, due.get(card)!);
      }
    }
    let pick = group.sans.find((san) => branches.get(san)!.today);
    const main = mainOf(group, suspended);
    if (pick === undefined && main !== undefined && branches.get(main)!.learned) pick = main;
    if (pick === undefined)
      for (const san of group.sans) {
        const b = branches.get(san)!;
        if (b.learned && b.due === Infinity) {
          pick = san;
          break;
        }
      }
    if (pick === undefined) {
      // The earliest due; a tie goes to the first in tree order.
      let best = Infinity;
      for (const san of group.sans) {
        const b = branches.get(san)!;
        if (b.due < best) [best, pick] = [b.due, san];
      }
    }
    if (pick === undefined) continue;
    active.set(group.id, pick);
    const touched = new Set<CardId>();
    for (const c of group.crossings) {
      if (c.san === pick) continue;
      const from = heldFrom.get(c.line);
      if (from === undefined || c.at < from) heldFrom.set(c.line, c.at);
      for (let i = c.at; i < c.line.cards.length; i++) touched.add(c.line.cards[i]!);
    }
    // A due move is held once every line it lies on is held at or before it.
    for (const card of touched) {
      if (held.has(card)) continue;
      const on = linesOf.get(card);
      if (on?.length && on.every(({ line, at }) => (heldFrom.get(line) ?? Infinity) <= at)) held.add(card);
    }
  }
  return { held, active };
}

/**
 * Each line that goes through a branch not active at its choice (§5.283's `active`), with the ply of
 * the first such move: the planner walks a due move on a line through the active branches, so that a
 * choice is one review item in a session (the owner, 2026-12-17, §5.291).
 */
export function offBranches(index: Pick<RepertoireIndex, 'lines'>, active: ReadonlyMap<string, string>): Map<Line, number> {
  const out = new Map<Line, number>();
  if (!active.size) return out;
  for (const group of choiceGroups(index).values()) {
    const pick = active.get(group.id);
    if (pick === undefined) continue;
    for (const c of group.crossings) {
      if (c.san === pick) continue;
      const ply = c.line.plies[c.at]!;
      if (ply < (out.get(c.line) ?? Infinity)) out.set(c.line, ply);
    }
  }
  return out;
}

/**
 * The lines that are optional as new material (§5.283, the owner, 2026-12-13: "Alternative lines
 * shouldn't be expected to be learnt the same way as the main lines"; §5.292, 2026-12-17: "alternative
 * lines should not be part of a study's "Learn 42/44" button"): every line through a branch of a choice
 * that is not its main move, learned or not (a branch chosen once in training, or added below a branch
 * learned, stays an alternative). Such a line is not taught as a new line, nor counted as one to learn:
 * the user learns it by choosing its branch at the choice, or by training the line itself. The main
 * move's lines are never optional, even where an alternative was learned first (§5.293: the main move is
 * the choice's home branch, so it is learned as new material). `learned` is no longer read; kept for
 * the callers. A branch whose move at the choice is suspended is out of the choice (that move is played
 * for the user, never chosen): its lines are never optional, it satisfies nothing, and the first branch
 * not suspended is the main one.
 */
export function optionalLines(index: Pick<RepertoireIndex, 'lines'>, _learned: (card: CardId) => boolean, suspended: (card: CardId) => boolean = () => false): Set<Line> {
  const out = new Set<Line>();
  for (const group of choiceGroups(index).values()) {
    const main = mainOf(group, suspended);
    for (const c of group.crossings) if (c.san !== main && !suspended(c.line.cards[c.at]!)) out.add(c.line);
  }
  return out;
}

/**
 * The lines below an alternative taken at a choice (§5.293, the owner, 2026-12-17: "If I choose an
 * alternative line and I don't retry the main line, maybe I should be forced to complete the sub branches
 * of the alternative line"): the chapter's lines through the branch `san` of the choice `id`, not paused,
 * that play the main move at every choice below it (an alternative inside it is taken only by choosing it,
 * as any alternative). In the chapter's order.
 */
export function branchLines(index: Pick<RepertoireIndex, 'lines'>, id: string, san: string, suspended: (card: CardId) => boolean = () => false): Line[] {
  const groups = choiceGroups(index);
  const group = groups.get(id);
  if (!group) return [];
  const below = new Set<Line>();
  for (const c of group.crossings) if (c.san === san && !c.line.paused) below.add(c.line);
  const depth = group.path.length;
  for (const inner of groups.values()) {
    if (inner.sid !== group.sid || inner.cid !== group.cid || inner.path.length <= depth || inner.path[depth] !== san) continue;
    if (group.path.some((m, i) => inner.path[i] !== m)) continue;
    const main = mainOf(inner, suspended);
    for (const c of inner.crossings) if (c.san !== main) below.delete(c.line);
  }
  return index.lines.filter((l) => below.has(l));
}
