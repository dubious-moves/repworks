// The archive page: the studies put away, the only list that has them. A study archived stays as
// it is, on every device (`"archived": true` in its study.json); it is in no training, index,
// storm, idea deck, checklist or search until it is brought back. It opens here to read or edit.
import { archiveStudy } from '../app/studies.ts';
import { studies } from '../app/state.ts';
import { Back } from './Back.tsx';
import { confirmDeleteStudy } from './StudyDialogs.tsx';

const SIDES = { white: 'White', black: 'Black', both: 'Both' } as const;

export function ArchiveView() {
  const rows = studies.value.filter((s) => s.archived);
  return (
    <>
      <div class="chapter-head">
        <Back parent={{ name: 'list' }} />
        <div class="titles">
          <span class="study-title">Archive</span>
        </div>
      </div>
      <section class="card" data-testid="archive">
        <p class="muted">Studies put away: in no training, storm, checklist or search. Open one to read it, or bring it back.</p>
        {rows.length === 0 ? (
          <p class="muted">Nothing is archived.</p>
        ) : (
          <ul class="study-list">
            {rows.map((s) => (
              <li class="study-card" key={s.id}>
                <div class="study-card-actions">
                  <button type="button" class="icon" aria-label={`Delete ${s.name}`} title="Delete study" onClick={() => void confirmDeleteStudy({ sid: s.id, name: s.name, kind: s.kind, chapters: s.chapters })}>
                    🗑
                  </button>
                </div>
                <a class="study-card-title" href={`#/study/${s.id}`}>
                  {s.name}
                </a>
                <div class="study-card-meta">
                  <span>{s.kind === 'repertoire' ? 'Repertoire' : 'Reference'}</span>
                  <span>
                    {s.chapters} chapter{s.chapters === 1 ? '' : 's'}
                  </span>
                  {s.side && <span class={`study-tag tag-${s.side}`}>{SIDES[s.side]}</span>}
                </div>
                <button type="button" class="button secondary study-card-train" aria-label={`Bring back ${s.name}`} onClick={() => void archiveStudy(s.id, false)}>
                  Bring back
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
