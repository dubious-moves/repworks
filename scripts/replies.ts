#!/usr/bin/env node
// How often each reply is played, for one study (PLAN.md §5.321): writes `replies/<study id>.json` into a
// data repo checkout, which the app reads to say how often each position is met and to draw the final
// test's games. Run it again after the study gained or changed lines. Commit and push by hand, after
// `node scripts/validate-data.ts <data repo>` and `audit.ts scan`.
//
//   node scripts/replies.ts <data repo> --study <id> --cache <dir> [--list 25] [--dry-run]
//                         from the answers a practical.ts cache folder holds (the audit's `cache-pull` fills
//                         one), nothing asked; says how many positions it has no answer for
//   … --ask [--max 200]   asks Lichess's explorer for those too, the most met first, by the app's own limiter
//                         (16 a minute; LICHESS_TOKEN), into the same folder
//   --list N              the N positions of ours met most, each with its line and how often
//
// The games are the audit's (blitz, rapid and classical, ratings 1600 to 2500), read up to a year old:
// the shares hardly move.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { PositionKey } from '../src/core/chess/positionKey.ts';
import { repliesPath } from '../src/core/data/layout.ts';
import type { CompactExplorer } from '../src/core/explorer/providers.ts';
import { combineIndex, indexChapter } from '../src/core/repertoire/index.ts';
import { writeReplyFile } from '../src/core/repertoire/replyFile.ts';
import { neededMoves } from '../src/core/train/needed.ts';
import { createLookups, FILTER } from './audit/lookups.ts';
import { lineOf } from './audit/study.ts';
import { readStudy, worktree } from './data-repo.ts';
import { countReplies, MIN_GAMES } from './replies-lib.ts';

const YEAR_DAYS = 365;

async function main(argv: string[]): Promise<number> {
  const dir = argv[0];
  if (!dir || dir.startsWith('--')) {
    console.error('usage: node scripts/replies.ts <data repo> --study <id> --cache <dir> [--ask [--max N]] [--list N] [--dry-run]');
    return 2;
  }
  let sid = '';
  let cacheDir = '';
  let ask = false;
  let max = 200;
  let list = 0;
  let dry = false;
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i]!;
    const val = () => {
      const v = argv[++i];
      if (v === undefined || v.startsWith('--')) throw new Error(`${a} wants a value`);
      return v;
    };
    if (a === '--study') sid = val();
    else if (a === '--cache') cacheDir = val();
    else if (a === '--ask') ask = true;
    else if (a === '--max') max = Number(val());
    else if (a === '--list') list = Number(val());
    else if (a === '--dry-run') dry = true;
    else throw new Error(`unknown argument ${a}`);
  }
  if (!sid || !cacheDir) throw new Error('--study <id> and --cache <dir> are needed');
  if (!Number.isInteger(max) || max < 1 || !Number.isInteger(list) || list < 0) throw new Error('--max and --list want whole numbers');
  const token = process.env['LICHESS_TOKEN'] ?? '';
  if (ask && !token) throw new Error('--ask needs a Lichess token in LICHESS_TOKEN');

  const study = readStudy(worktree(dir), dir, sid);
  const index = combineIndex(study.chapters.map((c) => indexChapter(study.meta.id, c)));
  const games = new Map<PositionKey, CompactExplorer>();
  const read = async (keys: Iterable<PositionKey>, offline: boolean) => {
    const lookups = createLookups({ cacheDir, token, offline, explorerDays: YEAR_DAYS });
    try {
      for (const key of keys) {
        const found = await lookups.explorer(`${key} 0 1`);
        if (found) games.set(key, found);
      }
    } finally {
      lookups.close();
    }
  };
  await read([...index.positions].filter(([, m]) => m.opponent.size > 0).map(([key]) => key), true);
  let counted = countReplies(index, study.meta.id, (key) => games.get(key));
  // An answer can bring a position not seen as met before: looked at again until none is left.
  for (let left = max; ask && left > 0 && counted.missing.length > 0; ) {
    const next = counted.missing.slice(0, left).map((p) => p.key);
    console.log(`asking Lichess's explorer for ${next.length} position(s)…`);
    await read(next, false);
    left -= next.length;
    counted = countReplies(index, study.meta.id, (key) => games.get(key));
  }

  const file = { study: study.meta.id, made: new Date().toISOString(), ratings: [...(FILTER.ratings ?? [])], speeds: [...(FILTER.speeds ?? [])], positions: counted.positions };
  const text = writeReplyFile(file);
  const path = repliesPath(study.meta.id);
  console.log(`${study.meta.name}: ${counted.positions.size} position(s) counted (${Math.round(text.length / 1024)} KB), ${counted.thin} with under ${MIN_GAMES} games and ${counted.rare} hardly ever met left out, ${counted.missing.length} with no answer${counted.missing[0] ? `, the most met of them 1 in ${Math.round(1 / counted.missing[0].reach)} games` : ''}.`);
  for (const p of neededMoves(index, new Map(), study.meta.id, counted.positions).slice(0, list)) {
    const at = index.cards.get(p.card)![0]!;
    console.log(`  1 in ${(1 / p.reach).toFixed(1).padStart(6)}  ${lineOf(study.chapters.find((c) => c.id === at.cid)!, at.path)}`);
  }
  if (dry) return 0;
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), text);
  console.log(`written: ${path}`);
  return 0;
}

main(process.argv.slice(2)).then(
  (code) => (process.exitCode = code),
  (error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  },
);
