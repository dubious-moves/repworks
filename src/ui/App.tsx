import { decidingNow } from '../app/time.ts';
import { useEffect, useState } from 'preact/hooks';
import { signal } from '@preact/signals';
import { mode } from '../app/mode.ts';
import { modeHash } from '../core/app/fsm.ts';
import { findConflicts } from '../app/overview.ts';
import { offlineOn, online, shellVersion, updateReady } from '../app/shell.ts';
import { device, fatal, localStore, ready, starting, studies, type StudyRow } from '../app/state.ts';
import { studyOpened } from '../app/recentStudies.ts';
import { byRecency } from '../core/study/recency.ts';
import { queueOf, studyMovesOf, trainData } from '../app/train.ts';
import type { StudyMoves } from '../core/train/stats.ts';
import { dataVersion } from '../app/sync.ts';
import { archiveStudy } from '../app/studies.ts';
import { ChapterView } from './ChapterView.tsx';
import { ArchiveView } from './Archive.tsx';
import { ConflictsView } from './Conflicts.tsx';
import { CoverageView } from './Coverage.tsx';
import { StormScreen } from './Storm.tsx';
import { GamesScreen } from './Games.tsx';
import { MigrateScreen } from './Migrate.tsx';
import { HistoryScreen, PracticeScreen } from './Practice.tsx';
import { RepertoireCheckScreen } from './RepertoireCheck.tsx';
import { ChecklistDrill, ChecklistScreen } from './Checklist.tsx';
import { EndgamesScreen } from './Endgames.tsx';
import { courseOnlyDue, courseScores, loadCourse } from '../app/courseEndgames.ts';
import { readSearchChapters } from '../app/search.ts';
import { loadRepEndgames } from '../app/repertoireEndgames.ts';
import { gameCountsNow } from '../app/games.ts';
import { endgamesDue, TodayCard, useStormReady } from './Today.tsx';
import { Debug, Settings } from './Debug.tsx';
import { Guard } from './Guard.tsx';
import { IdeasScreen } from './Ideas.tsx';
import { ideaEnrolled, ideaQueueNow, startIdeaCards } from '../app/ideas.ts';
import { enrolledIn } from '../core/ideas/cards.ts';
import { ImportScreen } from './Import.tsx';
import { LessonScreen } from './Lesson.tsx';
import { HomeLessons } from './Lessons.tsx';
import { SetupForm } from './Setup.tsx';
import { askToGoOnline, SyncBanners, SyncChip } from './Sync.tsx';
import { BoardChip, BoardDialog } from './BoardLink.tsx';
import { HomeLink } from './Back.tsx';
import { SIDEWAYS } from './phone.ts';
import { MistakesView } from './Mistakes.tsx';
import { ProgressView } from './Progress.tsx';
import { SearchScreen } from './Search.tsx';
import { ReadView } from './Read.tsx';
import { TrainPick, TrainScreen } from './Train.tsx';
import { FinalTest } from './FinalTest.tsx';
import { TrainCard } from './TrainCard.tsx';
import { TrainSettingsDialog } from './TrainSettings.tsx';
import { PriorityDialog } from './Priority.tsx';
import { TimeBanner } from './TimeTravel.tsx';
import { ExplorerSettingsDialog } from './ExplorerSettings.tsx';
import { EngineSettingsDialog } from './EngineSettings.tsx';
import { MaiaDialog } from './MaiaDialog.tsx';
import { Lc0Dialog } from './Lc0Dialog.tsx';
import { KeysHelp } from './Keys.tsx';
import { confirmDeleteStudy, openNewStudy, openStudySettings, StudyDialogs } from './StudyDialogs.tsx';

export function App() {
  return (
    <div class={`shell${mode.value.name === 'chapter' || mode.value.name === 'analysis' ? ' shell-chapter' : ''}${['train', 'learn', 'checklistTrain', 'checklistTwins', 'checklistTest', 'checklistMissed', 'checklistIdeas', 'lessonIdeas', 'checklistStorm', 'checklistMistakes', 'practice', 'show', 'difficult', 'ideas', 'read', 'play', 'storm', 'gamesReview', 'playOn', 'history', 'checklist', 'lesson'].includes(mode.value.name) || (mode.value.name === 'games' && !!mode.value.id) || (mode.value.name === 'endgames' && !!mode.value.id) ? ' shell-train' : ''}`}>
      <header class="topbar">
        <img class="topbar-icon" src={`${import.meta.env.BASE_URL}icons/icon.svg`} alt="" width={28} height={28} />
        <h1>Repworks</h1>
        {!wide.value && <BoardStatus />}
        {!wide.value && <SyncStatus />}
        {mode.value.name !== 'list' && <HomeLink class="topbar-home" />}
      </header>
      {updateReady.value && (
        <div class="banner" role="status">
          A new version is ready.
          <button type="button" onClick={() => location.reload()}>
            Reload
          </button>
        </div>
      )}
      {fatal.value && (
        <div class="banner banner-warn" role="alert">
          {fatal.value}
        </div>
      )}
      <Guard name="The banners">
        <SyncBanners />
        <TimeBanner />
      </Guard>
      <main class="content">
        <Guard name="This screen" retry={modeHash(mode.value)}>
          {ready.value ? !device.value ? <SetupForm /> : <Screen /> : !fatal.value && <Starting />}
        </Guard>
      </main>
      <Guard name="A dialog">
        <StudyDialogs />
        <TrainSettingsDialog />
        <ExplorerSettingsDialog />
        <EngineSettingsDialog />
        <MaiaDialog />
        <Lc0Dialog />
        <KeysHelp />
        <PriorityDialog />
        <BoardDialog />
      </Guard>
      <footer class="footer">
        <span>
          build {__BUILD_ID__}
          {shellVersion.value && <> · shell {shellVersion.value.slice(0, 8)}</>}
          {/* The test pages: one tap from the home and the set-up, not under every board (§5.326). */}
          {(mode.value.name === 'list' || !device.value) && (
            <>
              {' '}
              · <a href={`${import.meta.env.BASE_URL}spike.html`}>remote spike</a> · <a href={`${import.meta.env.BASE_URL}board.html`}>board spike</a>
            </>
          )}
        </span>
        {wide.value && (
          <span class="footer-status">
            <BoardStatus />
            <SyncStatus />
          </span>
        )}
      </footer>
    </div>
  );
}

/**
 * A desktop's width, where the sync status sits in the footer rather than the head; and a phone
 * held sideways, whose board pages have no top bar (§5.164).
 */
const wideQuery = typeof matchMedia === 'function' ? matchMedia(`(min-width: 900px), ${SIDEWAYS}`) : undefined;
const wide = signal(wideQuery?.matches ?? false);
wideQuery?.addEventListener('change', (e) => (wide.value = e.matches));

/**
 * The sync status (the owner's notes of 2026-10-11): quiet while sync works, as the build line is,
 * in the footer's right on a desktop and in the head on the phone; a warning chip when it doesn't.
 */
function SyncStatus() {
  return device.value ? (
    <Guard name="The sync status">
      <SyncChip />
    </Guard>
  ) : (
    offlineOn.value ? (
      <button type="button" class="chip sync-chip chip-warn" data-phase="paused" onClick={askToGoOnline} title="Offline mode is on: tap to turn it off">
        offline mode
      </button>
    ) : (
      !online.value && <span class="status status-offline">offline</span>
    )
  );
}

/** The Chessnut Move's chip (CHESSNUT.md §5.1), beside the sync status wherever that is. */
function BoardStatus() {
  return (
    <Guard name="The board's chip">
      <BoardChip />
    </Guard>
  );
}

/** Shown when the start takes long, naming the step it waits on, instead of a blank page. */
const SLOW_START_MS = 4000;

function Starting() {
  const [waited, setWaited] = useState(0);
  useEffect(() => {
    const since = Date.now();
    const timer = setInterval(() => setWaited(Date.now() - since), 1000);
    return () => clearInterval(timer);
  }, []);
  if (waited < SLOW_START_MS) return null;
  return (
    <section class="card starting" role="status">
      <p>
        Still starting: waiting for {starting.value} ({Math.round(waited / 1000)} s).
      </p>
      <p class="muted">
        If a reload doesn't help, close the app fully (swipe it away from the recent apps, or close every Repworks tab) and open it again: the browser
        may still hold the database for the page before. Nothing needs reinstalling.
      </p>
      <div class="actions">
        <button type="button" onClick={() => location.reload()}>
          Reload
        </button>
      </div>
    </section>
  );
}

function Screen() {
  switch (mode.value.name) {
    case 'import':
      return <ImportScreen />;
    case 'conflicts':
      return <ConflictsView />;
    case 'chapter':
    case 'analysis':
      return <ChapterView />;
    case 'train': {
      const m = mode.value;
      if (m.pick && m.sid && m.cid) return <TrainPick sid={m.sid} cid={m.cid} at={m.at ?? []} />;
      if (m.sid && m.cid && m.at?.length) return <TrainScreen of={{ kind: 'line', sid: m.sid, cid: m.cid, at: m.at }} />;
      return <TrainScreen of={m.sid ? { kind: 'queue', scope: m.sid } : { kind: 'queue' }} />;
    }
    case 'learn':
      return <TrainScreen of={{ kind: 'learn', sid: mode.value.sid, cid: mode.value.cid }} />;
    case 'show':
      return <TrainScreen of={mode.value.sid ? { kind: 'show', scope: mode.value.sid } : { kind: 'show' }} />;
    case 'difficult':
      return <TrainScreen of={{ kind: 'difficult' }} />;
    case 'ideas':
      return <IdeasScreen {...(mode.value.sid ? { sid: mode.value.sid } : {})} />;
    case 'mistakes':
      return <MistakesView />;
    case 'read':
      return <ReadView sid={mode.value.sid} cid={mode.value.cid} at={mode.value.at} {...(mode.value.from === undefined ? {} : { from: mode.value.from })} />;
    case 'play': {
      const m = mode.value;
      return <TrainScreen of={{ kind: 'play', sid: m.sid, cid: m.cid, at: m.at, ...(m.from === undefined ? {} : { from: m.from }) }} />;
    }
    case 'practice': {
      const run = mode.value.run;
      return <TrainScreen of={run === 'retry' || run === 'drill' ? { kind: run } : { kind: 'pinned', all: run === 'pins' }} />;
    }
    case 'coverage':
      return <CoverageView sid={mode.value.sid} />;
    case 'storm': {
      const m = mode.value;
      return <StormScreen where={{ ...(m.sid ? { sid: m.sid } : {}), ...(m.cid ? { cid: m.cid } : {}), ...(m.at ? { at: m.at } : {}) }} />;
    }
    case 'games':
      return <GamesScreen {...(mode.value.id ? { id: mode.value.id } : {})} {...(mode.value.ply !== undefined ? { ply: mode.value.ply } : {})} />;
    case 'gamesReview':
      return <GamesScreen review />;
    case 'migrate':
      return <MigrateScreen />;
    case 'playOn':
      return <PracticeScreen fen={mode.value.fen} side={mode.value.side} />;
    case 'history':
      return <HistoryScreen id={mode.value.id} />;
    case 'repCheck':
      return <RepertoireCheckScreen />;
    case 'progress':
      return <ProgressView />;
    case 'archive':
      return <ArchiveView />;
    case 'search':
      return <SearchScreen q={mode.value.q ?? ''} />;
    case 'checklist':
      return <ChecklistDrill key={`${mode.value.sid}/${mode.value.side}/${mode.value.line.join(',')}/${mode.value.preset}/${mode.value.retry ?? ''}`} sid={mode.value.sid} side={mode.value.side} line={mode.value.line} preset={mode.value.preset} {...(mode.value.retry ? { retry: mode.value.retry } : {})} />;
    case 'checklistTrain': {
      const m = mode.value;
      return <TrainScreen of={{ kind: 'branch', sid: m.sid, side: m.side, line: m.line, ...(m.all ? { all: true as const } : {}) }} />;
    }
    case 'checklistTwins':
      return <TrainScreen of={{ kind: 'twins', sid: mode.value.sid, side: mode.value.side, line: mode.value.line }} />;
    case 'checklistMissed':
      return <TrainScreen of={{ kind: 'missed', sid: mode.value.sid, side: mode.value.side, ...(mode.value.line ? { line: mode.value.line } : {}) }} />;
    case 'checklistTest':
      return <FinalTest key={`${mode.value.sid}/${mode.value.side}/${mode.value.line?.join(',') ?? ''}`} sid={mode.value.sid} side={mode.value.side} {...(mode.value.line ? { line: mode.value.line } : {})} />;
    case 'checklistIdeas': {
      const m = mode.value;
      return <IdeasScreen key={`${m.sid}/${m.side}/${m.line.join(',')}${m.all ? '/all' : ''}${m.show ? '/show' : ''}`} branch={{ sid: m.sid, side: m.side, line: m.line }} {...(m.all ? { all: true } : {})} {...(m.show ? { show: true } : {})} />;
    }
    case 'checklistMistakes': {
      const m = mode.value;
      return <GamesScreen review checklist={{ sid: m.sid, side: m.side, line: m.line, ...(m.all ? { all: true as const } : {}) }} />;
    }
    case 'checklistStorm': {
      const m = mode.value;
      return <StormScreen key={`${m.sid}/${m.side}/${m.line.join(',')}`} where={{ sid: m.sid, branch: { side: m.side, line: m.line } }} {...(m.go ? { go: m.go } : {})} />;
    }
    case 'checklists':
      return <ChecklistScreen {...(mode.value.sid ? { sid: mode.value.sid } : {})} {...(mode.value.side ? { side: mode.value.side } : {})} {...(mode.value.line ? { line: mode.value.line } : {})} />;
    case 'endgames':
      return <EndgamesScreen {...(mode.value.id ? { id: mode.value.id } : {})} />;
    case 'lesson':
      return <LessonScreen key={`${mode.value.sid}/${mode.value.id}`} sid={mode.value.sid} id={mode.value.id} {...(mode.value.on ? { on: mode.value.on } : {})} />;
    case 'lessonIdeas':
      return <IdeasScreen key={`lesson/${mode.value.sid}/${mode.value.id}${mode.value.all ? '/all' : ''}`} lesson={{ sid: mode.value.sid, id: mode.value.id }} {...(mode.value.all ? { all: true } : {})} />;
    case 'list':
      return <Home />;
  }
}

function Home() {
  const [conflicts, setConflicts] = useState(0);
  const archivedCount = studies.value.filter((s) => s.archived).length;
  useEffect(() => startIdeaCards(), []);
  const version = dataVersion.value;
  useEffect(() => {
    const store = localStore();
    if (store) void findConflicts(store).then((o) => setConflicts(o.conflicts.length + o.copies.length));
  }, [version]);
  return (
    <>
      <Guard name="Today">
        <TodayCard />
      </Guard>
      <Guard name="The training card">
        <TrainCard />
      </Guard>
      <Guard name="The lessons">
        <HomeLessons />
      </Guard>
      <section class="card">
        <div class="card-head">
          <h2>Studies</h2>
          <button type="button" class="primary" onClick={openNewStudy}>
            + New study
          </button>
        </div>
        <nav class="home-tools" aria-label="Pages">
          <StormLink />
          <GamesLink />
          <EndgamesLink />
          <a class="button secondary" href="#/analysis">
            Analysis board
          </a>
          <a class="button secondary" href="#/import">
            Import
          </a>
          <a class="button secondary" href="#/search" title="A study or a chapter by name, a comment by its words, a position by its moves or FEN">
            Search
          </a>
          {archivedCount > 0 && (
            <a class="button secondary" href="#/archive" title="Studies put away: in no training or search">
              Archive<span class="home-tool-count"> · {archivedCount}</span>
            </a>
          )}
        </nav>
        {studies.value.length === 0 ? (
          <p class="muted">No studies yet: make one, or import one.</p>
        ) : studies.value.every((s) => s.archived) ? (
          <p class="muted">Every study is archived: bring one back from the archive, or make a new one.</p>
        ) : (
          <div class="studies">
            <StudyGroup kind="repertoire" title="Repertoire" empty="No repertoire yet: a repertoire study is one you train." />
            <StudyGroup kind="reference" title="Reference" empty="No reference studies yet." />
          </div>
        )}
        {conflicts > 0 && (
          <p>
            <a href="#/conflicts">
              {conflicts} open conflict{conflicts === 1 ? '' : 's'}
            </a>
          </p>
        )}
      </section>
      <Guard name="Settings">
        <Settings />
      </Guard>
      <Guard name="Debug">
        <Debug />
      </Guard>
    </>
  );
}

/** The storm, with the positions Start would deal over the whole repertoire (§5.158). */
function StormLink() {
  const ready = useStormReady();
  return (
    <a class="button secondary" href="#/storm">
      Storm{!!ready && <span class="home-tool-count"> · {ready} ready</span>}
    </a>
  );
}

/** Games, with today's game cards due (§5.158): known once the Games screen has read the games. */
function GamesLink() {
  const c = gameCountsNow();
  return (
    <a class="button secondary" href="#/games">
      Games{!!c?.due && <span class="home-tool-count"> · {c.due} due</span>}
    </a>
  );
}

/** Endgames (§5.145), with how many are due: none tried yet says nothing more. */
function EndgamesLink() {
  // The repertoire's endgames (§5.149) count once read; the courses' (§5.175) once scored, which reads the chapters.
  useEffect(() => void loadRepEndgames(), []);
  const version = dataVersion.value;
  useEffect(() => void loadCourse(), [version]);
  // The scores come from the synced log, so they may arrive after the start, or from another device.
  const scored = !!courseScores.value?.size;
  useEffect(() => void (scored ? readSearchChapters() : undefined), [scored, version]);
  const due = endgamesDue(decidingNow()).due;
  return (
    <a class="button secondary" href="#/endgames" title={courseOnlyDue.value ? "Your course's endgames, each played for its goal (Course only is on)" : "The theoretical endgames and your repertoire's, each played for its goal"}>
      Endgames{due > 0 && <span class="home-tool-count"> · {due} due</span>}
    </a>
  );
}

/** The studies of one kind, as a panel of their own: the repertoire to train, the reference to read. */
function StudyGroup(props: { kind: StudyRow['kind']; title: string; empty: string }) {
  // The study opened last first, on this device (§5.252); those never opened here after, by name.
  const rows = byRecency(
    studies.value.filter((s) => s.kind === props.kind && !s.archived),
    studyOpened.value,
  );
  const id = `study-group-${props.kind}`;
  return (
    <section class={`study-group group-${props.kind}`} aria-labelledby={id}>
      <h3 id={id}>
        {props.title} <span class="muted">{rows.length}</span>
        {props.kind === 'repertoire' && rows.length > 0 && (
          <a class="button secondary study-group-link" href="#/checklist" title="The lines that matter most in each study, drilled against the explorer and Maia">
            Checklist
          </a>
        )}
      </h3>
      {rows.length === 0 ? (
        <p class="muted">{props.empty}</p>
      ) : (
        <ul class="study-list">
          {rows.map((s) => (
            <Guard key={s.id} name={`The card of ${s.name}`}>
              <StudyCard study={s} />
            </Guard>
          ))}
        </ul>
      )}
    </section>
  );
}

const SIDES = { white: 'White', black: 'Black', both: 'Both' } as const;

/**
 * How far a study is learned (§5.169): a thin bar of its mature, young and not started moves,
 * and the same in words under it (a phone has no hover, and the card's link lies over the bar).
 */
function Learned(props: { moves: StudyMoves }) {
  const { total, mature, young } = props.moves;
  const n = (x: number) => x.toLocaleString('en');
  const words = `${n(mature + young)} of ${n(total)} moves started · ${n(mature)} mature`;
  return (
    <div class="study-learned" data-testid="study-learned">
      <div class="study-bar" role="img" aria-label={`${words}: ${n(mature)} mature, ${n(young)} young, ${n(total - mature - young)} not started`}>
        {mature > 0 && <span class="mature" style={{ flexGrow: mature }} />}
        {young > 0 && <span class="young" style={{ flexGrow: young }} />}
        {total - mature - young > 0 && <span class="fresh" style={{ flexGrow: total - mature - young }} />}
      </div>
      <span class="study-learned-words">{words}</span>
    </div>
  );
}

/**
 * A study as a card, after Qchess's /studies (read live, 2026-10-06): the name, the chapters, and
 * the side as Qchess's colour tag; here also today's due and new moves. Its kind is the panel it
 * sits in. The card opens the study; ⚙ and 🗑 in its corner, as Qchess's tag and delete buttons,
 * open its settings and delete it.
 */
function StudyCard(props: { study: StudyRow }) {
  const s = props.study;
  const data = trainData.value;
  const queue = s.kind === 'repertoire' && data ? queueOf(data, decidingNow(), s.id) : undefined;
  // An idea deck's cards (§5.128): their counts and their Train button.
  const ideas = !queue && enrolledIn(ideaEnrolled.value, s.id).length ? ideaQueueNow(s.id) : undefined;
  // How far it is learned (§5.169): a repertoire study with a move to learn.
  const moves = queue && data ? studyMovesOf(data, s.id) : undefined;
  const ref = { sid: s.id, name: s.name, kind: s.kind, chapters: s.chapters };
  return (
    <li class="study-card">
      <div class="study-card-actions">
        <button type="button" class="icon" aria-label={`Settings of ${s.name}`} title="Study settings" onClick={() => openStudySettings(ref)}>
          ⚙
        </button>
        <button type="button" class="icon" aria-label={`Archive ${s.name}`} title="Archive study: put it away, out of every training" onClick={() => void archiveStudy(s.id, true)}>
          🗄
        </button>
        <button type="button" class="icon" aria-label={`Delete ${s.name}`} title="Delete study" onClick={() => void confirmDeleteStudy(ref)}>
          🗑
        </button>
      </div>
      <a class="study-card-title" href={`#/study/${s.id}`}>
        {s.name}
      </a>
      <div class="study-card-meta">
        <span>
          {s.chapters} chapter{s.chapters === 1 ? '' : 's'}
        </span>
        {s.side && <span class={`study-tag tag-${s.side}`}>{SIDES[s.side]}</span>}
        {queue && (queue.due.length > 0 || queue.newCards.length > 0) && (
          <span class="study-card-counts">
            <span class={`due${queue.due.length ? ' some' : ''}`}>{queue.due.length} due</span> · <span class={`new${queue.newCards.length ? ' some' : ''}`}>{queue.newCards.length} new</span>
          </span>
        )}
        {ideas && (
          <span class="study-card-counts" title="Idea cards">
            <span class={`due${ideas.due.length ? ' some' : ''}`}>{ideas.due.length} due</span> · <span class={`new${ideas.fresh.length ? ' some' : ''}`}>{ideas.fresh.length} new</span>
          </span>
        )}
      </div>
      {s.kind === 'repertoire' && (
        <a class="button primary study-card-train" href={`#/train/${s.id}`} aria-label={`Train ${s.name}`}>
          Train
        </a>
      )}
      {moves && moves.total > 0 && <Learned moves={moves} />}
      {ideas && (
        <a class="button primary study-card-train" href={`#/ideas/${s.id}`} aria-label={`Train ${s.name}`}>
          Train
        </a>
      )}
    </li>
  );
}
