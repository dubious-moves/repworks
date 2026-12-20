// A lesson for the tests (PLAN.md §5.304): the Jobava London's first moves, with every kind of step — a
// jump by moves, a move played, filled squares, pieces dimmed by focus and hidden, a "your move" step with
// a hint and a wrong move's own answer, and a step going on from the answer.

export const LESSON_SID = 'Rep1Jobv';
export const LESSON_CID = 'Ch1Jobav';
export const LESSON_LINE = '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bd6';
/** After 1. Nc3 d5 2. d4 Nf6 3. Bf4 e6: the "your move" position, a position of the chapter. */
export const AFTER_E6 = 'rnbqkb1r/ppp2ppp/4pn2/3p4/3P1B2/2N5/PPP1PPPP/R2QKBNR w KQkq -';

export function lessonJson(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    version: 1,
    id: 'bishop-out-first',
    study: LESSON_SID,
    chapter: LESSON_CID,
    title: 'The bishop goes out first',
    summary: 'Why 3. Bf4 comes before e3, and what to play after 3...e6.',
    side: 'white',
    anchors: [AFTER_E6],
    source: 'your misses at 4. e3 (2 of 5 reviews, 2026-12-12 to 2026-12-19)',
    created: '2026-12-20',
    steps: [
      { moves: '1. Nc3 d5 2. d4 Nf6', text: 'The Jobava London. After 2...Nf6 the dark-squared bishop comes out first.', arrows: ['Gc1f4'] },
      { move: 'Bf4', text: '3. Bf4: out before e3 shuts it in.', highlight: ['f4'], speech: 'Bishop f4. Out before e3 shuts it in.' },
      { move: 'e6', text: '3...e6 opens Black’s own bishop.', focus: ['f4', 'f8', 'e6'], circles: ['Rf8'] },
      { text: 'Your move: how does White go on?', ask: { moves: ['e3'], hint: 'Free the light-squared bishop.', wrong: { g4: '4. g4 drops a pawn: 4...Nxg4.' } } },
      { move: 'Bd6', text: '4...Bd6 offers a trade of bishops.', arrows: ['Rd6f4'], hide: ['a8'] },
    ],
    ...over,
  };
}

export const lessonText = (over: Record<string, unknown> = {}) => JSON.stringify(lessonJson(over), null, 2) + '\n';
