// Position tabs on the study page (PLAN.md §5.282): a row of tabs over the notation, each a place in
// the study, its number (the key that shows it), its move, and its chapter's name when that isn't
// the chapter open. The active tab follows the moves; "+" keeps it where it is and goes on in a new
// one; × closes one. With no tabs, the row isn't there: the move buttons' ⧉ (or t) opens the first.
import { study } from '../app/editor.ts';
import { closeTab, newTab, showTab, tabsHere } from '../app/positionTabs.ts';
import { MAX_TABS } from '../core/study/positionTabs.ts';

export const NEW_TAB_TITLE = 'Keep this position in a tab and go on in a new one (t; 1 to 9 switch)';

export function PositionTabs() {
  const t = tabsHere.value;
  const s = study.value;
  if (!t || !s) return null;
  const nameOf = (cid: string) => s.chapters.find((c) => c.id === cid)?.name ?? '';
  return (
    <div class="position-tabs" role="tablist" aria-label="Position tabs">
      {t.tabs.map((tab, i) => {
        const on = i === t.active;
        const other = tab.cid !== s.cid ? nameOf(tab.cid) : '';
        const where = `${nameOf(tab.cid)}${tab.line ? `: ${tab.line}` : ': the start'}`;
        return (
          <div key={i} class={`position-tab${on ? ' on' : ''}`}>
            <button type="button" role="tab" aria-selected={on} title={`${where} (${i + 1})`} onClick={() => showTab(i)}>
              <span class="position-tab-n">{i + 1}</span>
              {other && <span class="position-tab-chapter">{other}</span>}
              <span class="position-tab-move">{tab.label || 'Start'}</span>
            </button>
            <button type="button" class="position-tab-close" aria-label={`Close tab ${i + 1}`} title="Close this tab" onClick={() => closeTab(i)}>
              ×
            </button>
          </div>
        );
      })}
      {t.tabs.length < MAX_TABS && (
        <button type="button" class="position-tab-new" aria-label="New tab" title={NEW_TAB_TITLE} onClick={() => void newTab()}>
          +
        </button>
      )}
    </div>
  );
}
