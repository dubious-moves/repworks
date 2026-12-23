// How much of what games ask for is known (PLAN.md §5.321), on the study page: in the chapter open, and in the
// whole study. Nothing without the study's file of reply shares, or before anything of the study is learned.
import { header, type Chapter } from '../core/study/model.ts';
import { knownShare, percent } from '../app/finalTest.ts';
import { trainData } from '../app/train.ts';
import './finalTest.css';

export function Known(props: { sid: string; chapter: Chapter }) {
  const data = trainData.value;
  if (!data) return null;
  const { sid, chapter } = props;
  const side = header(chapter, 'Orientation') === 'black' ? 'black' : 'white';
  const all = knownShare(data, { sid, side });
  if (!all) return null;
  const here = knownShare(data, { sid, side, cid: chapter.id });
  return (
    <p class="known" data-testid="known" title="Of the moves you need, those you know, each counted by how often it comes up in games">
      {here !== undefined && (
        <>
          You know <strong data-testid="known-chapter">{percent(here)}</strong> of what you meet in this chapter{' '}
        </>
      )}
      <span class="muted">
        {here !== undefined ? '· ' : 'You know '}
        <span data-testid="known-study">{percent(all)}</span> of the whole study
      </span>
    </p>
  );
}
