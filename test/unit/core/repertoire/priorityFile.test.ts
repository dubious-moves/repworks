// A study's review order (PLAN.md §5.251): `priority/<sid>.json`, its merge of a chapter's run, and
// the ranks it gives the index's lines.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Line } from '../../../../src/core/repertoire/index.ts';
import { entryOf, lineRanks, parsePriorityFile, priorityPath, withRanking, writePriorityFile, type PriorityFile } from '../../../../src/core/repertoire/priorityFile.ts';

const ranked = { made: '2026-12-04T10:00:00.000Z', ratings: [1800, 2000], speeds: ['blitz', 'rapid'], natural: true };
const e = (cid: string, moves: string) => ({ cid, moves });
const line = (sid: string, cid: string, moves: string): Line => ({ sid, cid, known: false, path: moves.split(' '), cards: [], plies: [] });

test('the file is written in one stable form and read back as it was', () => {
  const file: PriorityFile = { sides: { black: { ...ranked, lines: [e('Chapter2', 'e4 c5')] }, white: { ...ranked, natural: false, lines: [e('Chapter1', 'e4 e5 Nf3'), e('Chapter1', 'e4 e5 Bc4')] } } };
  const text = writePriorityFile(file);
  assert.equal(
    text,
    [
      '{',
      '  "format": 1,',
      '  "sides": {',
      '    "white": {',
      '      "made": "2026-12-04T10:00:00.000Z",',
      '      "ratings": [1800,2000],',
      '      "speeds": ["blitz","rapid"],',
      '      "natural": false,',
      '      "lines": [',
      '        {"cid":"Chapter1","moves":"e4 e5 Nf3"},',
      '        {"cid":"Chapter1","moves":"e4 e5 Bc4"}',
      '      ]',
      '    },',
      '    "black": {',
      '      "made": "2026-12-04T10:00:00.000Z",',
      '      "ratings": [1800,2000],',
      '      "speeds": ["blitz","rapid"],',
      '      "natural": true,',
      '      "lines": [',
      '        {"cid":"Chapter2","moves":"e4 c5"}',
      '      ]',
      '    }',
      '  }',
      '}',
      '',
    ].join('\n'),
  );
  const read = parsePriorityFile(text);
  assert.ok(read.ok);
  assert.deepEqual(read.value, file);
  assert.equal(writePriorityFile(read.value), text);
  assert.equal(writePriorityFile({ sides: {} }), '{\n  "format": 1,\n  "sides": {}\n}\n');
  assert.ok(parsePriorityFile(writePriorityFile({ sides: { white: { ...ranked, lines: [] } } })).ok);
  assert.equal(priorityPath('Study001'), 'priority/Study001.json');
});

test('a file that is not the format is refused, each problem named', () => {
  const bad = (text: string) => {
    const read = parsePriorityFile(text);
    assert.ok(!read.ok);
    return read.errors;
  };
  assert.match(bad('nope')[0]!, /^not JSON/);
  assert.deepEqual(bad('[]'), ['not a JSON object']);
  assert.deepEqual(bad('{ "format": 2, "sides": {} }'), ['format must be 1, found 2']);
  assert.deepEqual(bad('{ "format": 1 }'), ['sides must be an object']);
  assert.deepEqual(bad('{ "format": 1, "sides": { "white": { "made": "today", "ratings": [1.5], "speeds": [1], "natural": "yes", "lines": [{ "cid": "x", "moves": "e4" }] } } }'), [
    'sides.white.made must be a UTC time',
    'sides.white.ratings must be a list of whole numbers',
    'sides.white.speeds must be a list of names',
    'sides.white.natural must be true or false',
    'sides.white.lines[0] must have a chapter id (cid) and moves',
  ]);
});

test("a study's run replaces its side; a chapter's run takes its chapter's places, the other side kept", () => {
  const old: PriorityFile = {
    sides: {
      white: { ...ranked, lines: [e('Chapter1', 'a'), e('Chapter2', 'b'), e('Chapter1', 'c'), e('Chapter3', 'd')] },
      black: { ...ranked, lines: [e('Chapter9', 'x')] },
    },
  };
  const later = { ...ranked, made: '2026-12-05T10:00:00.000Z' };
  const study = withRanking(old, 'white', later, [e('Chapter2', 'b'), e('Chapter1', 'c')]);
  assert.deepEqual(study.sides.white, { ...later, lines: [e('Chapter2', 'b'), e('Chapter1', 'c')] });
  assert.deepEqual(study.sides.black, old.sides.black);
  // The same number of lines: into the chapter's two places, in its new order.
  assert.deepEqual(withRanking(old, 'white', later, [e('Chapter1', 'c'), e('Chapter1', 'a')], 'Chapter1').sides.white!.lines, [e('Chapter1', 'c'), e('Chapter2', 'b'), e('Chapter1', 'a'), e('Chapter3', 'd')]);
  // More: the rest after its last place. Fewer: its last places go.
  assert.deepEqual(withRanking(old, 'white', later, [e('Chapter1', 'c'), e('Chapter1', 'a'), e('Chapter1', 'z')], 'Chapter1').sides.white!.lines, [
    e('Chapter1', 'c'),
    e('Chapter2', 'b'),
    e('Chapter1', 'a'),
    e('Chapter1', 'z'),
    e('Chapter3', 'd'),
  ]);
  assert.deepEqual(withRanking(old, 'white', later, [e('Chapter1', 'c')], 'Chapter1').sides.white!.lines, [e('Chapter1', 'c'), e('Chapter2', 'b'), e('Chapter3', 'd')]);
  // A chapter new to the file goes at the end; a side new to it, or no file, starts with the chapter.
  assert.deepEqual(withRanking(old, 'white', later, [e('Chapter4', 'q')], 'Chapter4').sides.white!.lines, [...old.sides.white!.lines, e('Chapter4', 'q')]);
  assert.deepEqual(withRanking(undefined, 'black', later, [e('Chapter4', 'q')], 'Chapter4'), { sides: { black: { ...later, lines: [e('Chapter4', 'q')] } } });
});

test("a line's rank: its own entry; else the best entry it extends or that extends it; else none", () => {
  const file = (lines: { cid: string; moves: string }[]): PriorityFile => ({ sides: { white: { ...ranked, lines } } });
  const rankOf = lineRanks(
    new Map([
      ['Study001', file([e('Chapter1', 'e4 e5 Nf3 Nc6'), e('Chapter1', 'e4 e5 Bc4'), e('Chapter1', 'e4 e5'), e('Chapter2', 'd4 d5 c4 e6 Nc3')])],
      ['Study002', { sides: { black: { ...ranked, lines: [e('Chapter1', 'e4 c5')] } } }],
    ]),
  );
  assert.equal(rankOf(line('Study001', 'Chapter1', 'e4 e5 Nf3 Nc6')), 0);
  // Lengthened since it was ranked.
  assert.equal(rankOf(line('Study001', 'Chapter1', 'e4 e5 Bc4 Nf6 d3')), 1);
  // A line its own entry names exactly wins over a better entry it extends.
  assert.equal(rankOf(line('Study001', 'Chapter1', 'e4 e5')), 2);
  // A new branch under the short entry only.
  assert.equal(rankOf(line('Study001', 'Chapter1', 'e4 e5 d4')), 2);
  // Cut short since.
  assert.equal(rankOf(line('Study001', 'Chapter2', 'd4 d5 c4')), 3);
  assert.equal(rankOf(line('Study001', 'Chapter1', 'd4 d5')), undefined);
  assert.equal(rankOf(line('Study001', 'Chapter3', 'e4 e5')), undefined);
  // Each study's lines ranked in their own file, black's too.
  assert.equal(rankOf(line('Study002', 'Chapter1', 'e4 c5 Nf3')), 0);
  assert.equal(rankOf(line('Study003', 'Chapter1', 'e4 c5')), undefined);
  assert.deepEqual(entryOf(line('Study001', 'Chapter1', 'e4 e5 Nf3')), e('Chapter1', 'e4 e5 Nf3'));
});
