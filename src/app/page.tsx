'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  compactTopicLabel,
  exerciseWord,
  relativeDateTimeLabel,
  subjectLabel,
  todayStandingsSummary
} from '@/lib/history';
import { formatStars } from '@/lib/formatStars';
import ThemeSwitch from '@/app/components/ThemeSwitch';
import NoticeBoard from '@/app/components/NoticeBoard';
import MetricTooltip from '@/app/components/MetricTooltip';
import { useAppClock } from '@/app/components/useAppClock';
import { homeStatus, type AppClock } from '@/lib/schoolTimetable';
import { APP_VERSION } from '@/lib/shared/types';
import { starsTooltip, streakTooltip, trophiesTooltip } from '@/lib/metricTooltips';
import { lastActivityFallback, metricLabel, metricText, METRIC_PLACEHOLDER } from '@/lib/metricDisplay';
import { getDashboardSnapshot } from '@/lib/offline/api';
import { MEDALS, PLAYER_NAMES, type StandingRow } from '@/lib/kaardimang/competition';
import { TeamGoalCard } from '@/app/components/TeamGoalCard';
import type { TeamGoalView } from '@/lib/teamGoal';

type H = {
  id: number;
  createdAt: string;
  category: string;
  questionCount: number;
  score: number;
  learner?: string | null;
  subject?: string | null;
  topic?: string | null;
};

// The newest star-free English or Loodusõpetus work (practice, reading, a test
// that did not count), so "Viimati" is not stuck on an older exercise.
type Activity = { createdAt: string; subject: string; title: string };
type HomeChild = { streak?: number; balance?: number; trophies?: number; recent?: H[]; latestActivity?: Activity | null };
type KaardimangHome = { title: string; status: 'active' | 'ended'; endDate: string; daysLeftEt: string | null; standings: StandingRow[] };
type HomeSummary = { today?: { kaspar?: number; janne?: number }; children?: { kaspar?: HomeChild; janne?: HomeChild }; kaardimang?: KaardimangHome | null; teamGoal?: TeamGoalView | null; parentPending?: number };

// The family's map-game competition: places 1–4 and points, nothing more.
function KaardimangStandings({ competition }: { competition: KaardimangHome }) {
  return (
    <section className='km-home' aria-label={`Kaardimängu võistlus ${competition.title}`}>
      <p className='km-home-title'>🗺️ Kaardimäng · „{competition.title}“ <span>{competition.status === 'active' ? competition.daysLeftEt : 'lõppes'}</span></p>
      <ol className='km-home-table'>
        {competition.standings.map((row) => (
          <li key={row.player}>
            <span aria-hidden>{row.rank <= 3 && row.points > 0 ? MEDALS[row.rank - 1] : `${row.rank}.`}</span>
            <strong>{PLAYER_NAMES[row.player]}</strong>
            <span>{row.points} p</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

// "Choose your character": the whole card opens the child's page. The name is
// the link and its ::after stretches over the card; the metric tooltips sit
// above that layer so a tap on a number still explains it.
// streak/balance/trophies are null while unknown (loading, or failed with no
// stored snapshot): they show a dash, never a real-looking 0 (audit 4.12 #20).
function ChildDashboardCard({ name, href, avatar, accent, attempts, activity, streak, balance, trophies, clock, state }: { name: 'Kaspar' | 'Janne'; href: '/kaspar' | '/janne'; avatar: string; accent: 'blue' | 'pink'; attempts: H[]; activity: Activity | null; streak: number | null; balance: number | null; trophies: number | null; clock: AppClock | null; state: 'loading' | 'ok' | 'failed' }) {
  const learner = name === 'Kaspar' ? 'kaspar' : 'janne';
  const exercise = attempts[0];
  const status = clock ? homeStatus(learner, clock) : null;
  const activityIsNewer = Boolean(activity && (!exercise || Date.parse(activity.createdAt) > Date.parse(exercise.createdAt)));
  const latest = activityIsNewer ? activity : exercise;
  const unknown = state === 'loading' ? 'loading' : 'unavailable';
  const latestWhat = activityIsNewer && activity
    ? subjectLabel(activity.subject)
    : exercise ? (compactTopicLabel(exercise.topic, exercise.category) || subjectLabel(exercise.subject)) : '';

  return (
    <section className='child-dashboard-card' data-accent={accent} aria-labelledby={`${learner}-dashboard-name`}>
      <div className='child-avatar' aria-hidden>{avatar}</div>
      <div className='child-card-body'>
        <div className='child-card-top'>
          <h2 className='child-name' id={`${learner}-dashboard-name`}><Link className='child-card-link' href={href}>{name}</Link></h2>
          {/* A quiet shortcut: the school line opens both children's timetables. */}
          {status && <Link className='child-status' data-kind={status.kind} href='/tunniplaan'><span aria-hidden>{status.icon}</span> {status.text}</Link>}
        </div>
        <div className='child-overview'>
          <MetricTooltip className='streak-badge' label={metricLabel(streak, streakTooltip, unknown)}><span aria-hidden>🔥</span><strong>{metricText(streak)}</strong></MetricTooltip>
          <MetricTooltip className='stars-badge' label={metricLabel(balance, starsTooltip, unknown)}><span aria-hidden>⭐</span><strong>{metricText(balance, formatStars)}</strong></MetricTooltip>
          <MetricTooltip className='trophy-badge' label={metricLabel(trophies, trophiesTooltip, unknown)}><span aria-hidden>🏆</span><strong>{metricText(trophies)}</strong></MetricTooltip>
        </div>
        <p className='child-last'>
          <span className='child-last-label'>Viimati</span>
          <span className='child-last-what'>{latest ? `${latestWhat} · ${relativeDateTimeLabel(latest.createdAt)}` : lastActivityFallback(state)}</span>
        </p>
      </div>
      <span className='child-card-arrow' aria-hidden>→</span>
    </section>
  );
}

// A tug-of-war bar: one shared strip split by today's counts. It replaces two
// side-by-side cards and has to live in the same vertical space, so the numbers
// sit on one line above a 10px strip.
// `known` is false until today's counts have arrived: the numbers show a dash
// rather than a 0 : 0 that looks like nobody has done anything (audit 4.12 #20).
function TodayLeaderboard({ kasparCount, janneCount, known }: { kasparCount: number; janneCount: number; known: boolean }) {
  const nobodyYet = !known || (kasparCount === 0 && janneCount === 0);
  const tie = kasparCount === janneCount;
  const leader: 'kaspar' | 'janne' | null = nobodyYet || tie ? null : kasparCount > janneCount ? 'kaspar' : 'janne';
  // A count of 0 would collapse its side entirely; the epsilon keeps the strip
  // whole while still reading as "almost nothing". Before anyone has started,
  // the two halves are even and grey rather than a 50/50 contest nobody entered.
  const share = (count: number) => (nobodyYet ? 1 : Math.max(count, 0.001));
  // The trophy is dimmed for whoever is behind. A draw leaves both bright; with
  // nothing done yet there is nothing to celebrate, so both dim.
  const dimmed = (side: 'kaspar' | 'janne') => (nobodyYet ? true : leader !== null && leader !== side);

  const count = (value: number) => (known ? (
    // The number is what you see; the noun is still there for screen readers,
    // which is also what keeps the wording guard in the audit spec honest.
    <span className='leaderboard-count'>{value}<span className='sr-only'> {exerciseWord(value)}</span></span>
  ) : <span className='leaderboard-count'>{METRIC_PLACEHOLDER}</span>);

  return (
    <MetricTooltip className='today-leaderboard' label={known ? todayStandingsSummary(kasparCount, janneCount) : 'Tänane seis pole veel teada.'}>
      <span className='leaderboard-head'>
        <span className='leaderboard-side' data-accent='blue'>
          <span className='leaderboard-name'>Kaspar</span>
          {/* Trophy and number are one unit, held away from the name so it is
              obvious which score the cup belongs to. */}
          <span className='leaderboard-score'>
            <span className='leaderboard-trophy' data-dim={dimmed('kaspar')} aria-hidden>🏆</span>
            {count(kasparCount)}
          </span>
        </span>
        <span className='leaderboard-side leaderboard-side-end' data-accent='pink'>
          <span className='leaderboard-score'>
            <span className='leaderboard-trophy' data-dim={dimmed('janne')} aria-hidden>🏆</span>
            {count(janneCount)}
          </span>
          <span className='leaderboard-name'>Janne</span>
        </span>
      </span>
      <span className='leaderboard-bar' data-empty={nobodyYet} aria-hidden>
        <span className='leaderboard-bar-kaspar' style={{ flex: share(kasparCount) }} />
        <span className='leaderboard-bar-gap' />
        <span className='leaderboard-bar-janne' style={{ flex: share(janneCount) }} />
      </span>
    </MetricTooltip>
  );
}

export default function Home() {
  const [history, setHistory] = useState<{ kaspar: H[]; janne: H[] }>({ kaspar: [], janne: [] });
  const [activity, setActivity] = useState<{ kaspar: Activity | null; janne: Activity | null }>({ kaspar: null, janne: null });
  // null = not known (still loading, or failed with no stored snapshot).
  type Known = { kaspar: number | null; janne: number | null };
  const [streaks, setStreaks] = useState<Known>({ kaspar: null, janne: null });
  const [balances, setBalances] = useState<Known>({ kaspar: null, janne: null });
  const [trophies, setTrophies] = useState<Known>({ kaspar: null, janne: null });
  const [fromSnapshot, setFromSnapshot] = useState(false);
  const [today, setToday] = useState({ kaspar: 0, janne: 0 });
  const [kaardimang, setKaardimang] = useState<KaardimangHome | null>(null);
  const [teamGoal, setTeamGoal] = useState<TeamGoalView | null>(null);
  const [summaryState, setSummaryState] = useState<'loading' | 'ok' | 'failed'>('loading');
  const [parentPending, setParentPending] = useState(0);

  const clock = useAppClock();

  // One request for everything on this page (/api/home-summary). Each card
  // shows the newest of its own rows (the server's learner filter covers legacy
  // rows without a learner, using the same category rule as isJanneAttempt).
  // Today's standings are the stored daily_leaderboard row that decides the
  // karikas, not a re-count of history: an attempt held for parent review or a
  // sprint that missed its threshold must not move the number. On failure the
  // numbers come from the phone's last synced dashboard snapshot where there is
  // one, and otherwise show a dash, never a 0 (audit 4.12 #20).
  useEffect(() => {
    let cancelled = false;
    fetch('/api/home-summary', { cache: 'no-store' })
      .then((response) => response.ok ? response.json() as Promise<HomeSummary> : null)
      .catch(() => null)
      .then((summary) => {
        if (cancelled) return;
        if (!summary) {
          setSummaryState('failed');
          void Promise.all([getDashboardSnapshot('kaspar'), getDashboardSnapshot('janne')]).then(([kasparSnapshot, janneSnapshot]) => {
            if (cancelled || (!kasparSnapshot && !janneSnapshot)) return;
            setFromSnapshot(true);
            setStreaks({ kaspar: kasparSnapshot?.streak ?? null, janne: janneSnapshot?.streak ?? null });
            setBalances({ kaspar: kasparSnapshot?.balance ?? null, janne: janneSnapshot?.balance ?? null });
            setTrophies({ kaspar: kasparSnapshot?.trophies ?? null, janne: janneSnapshot?.trophies ?? null });
          }).catch(() => {});
          return;
        }
        setSummaryState('ok');
        setParentPending(typeof summary?.parentPending === 'number' ? summary.parentPending : 0);
        const child = (learner: 'kaspar' | 'janne') => summary?.children?.[learner];
        setHistory({ kaspar: child('kaspar')?.recent ?? [], janne: child('janne')?.recent ?? [] });
        setActivity({ kaspar: child('kaspar')?.latestActivity ?? null, janne: child('janne')?.latestActivity ?? null });
        setToday({ kaspar: summary?.today?.kaspar ?? 0, janne: summary?.today?.janne ?? 0 });
        setKaardimang(summary?.kaardimang ?? null);
        setTeamGoal(summary?.teamGoal ?? null);
        setStreaks({ kaspar: child('kaspar')?.streak ?? 0, janne: child('janne')?.streak ?? 0 });
        setBalances({ kaspar: child('kaspar')?.balance ?? 0, janne: child('janne')?.balance ?? 0 });
        setTrophies({ kaspar: child('kaspar')?.trophies ?? 0, janne: child('janne')?.trophies ?? 0 });
      });
    return () => { cancelled = true; };
  }, []);

  const { kaspar, janne } = history;

  return (
    <main className='container dashboard'>
      <h1 className='sr-only'>Harjutaja</h1>
      <TodayLeaderboard kasparCount={today.kaspar} janneCount={today.janne} known={summaryState === 'ok'} />
      <div className='children-list'>
        <ChildDashboardCard name='Kaspar' href='/kaspar' avatar='👦' accent='blue' attempts={kaspar} activity={activity.kaspar} streak={streaks.kaspar} balance={balances.kaspar} trophies={trophies.kaspar} clock={clock} state={summaryState} />
        <ChildDashboardCard name='Janne' href='/janne' avatar='👧' accent='pink' attempts={janne} activity={activity.janne} streak={streaks.janne} balance={balances.janne} trophies={trophies.janne} clock={clock} state={summaryState} />
      </div>
      {summaryState === 'failed' ? (
        <p className='offline-warning' role='status'>
          {fromSnapshot
            ? 'Värskeid andmeid ei saanud laadida. Tähed on viimase sünkroonimise seisuga. Kontrolli internetiühendust.'
            : 'Tähti ja viimaseid harjutusi ei saanud laadida. Kontrolli internetiühendust.'}
        </p>
      ) : null}
      {teamGoal ? <TeamGoalCard goal={teamGoal} /> : null}
      {kaardimang ? <KaardimangStandings competition={kaardimang} /> : null}
      <NoticeBoard />
      <div className='dashboard-footer-links'>
        <Link href='/history' className='dashboard-history-link'>Ajalugu</Link>
        <Link href='/vanem' className='dashboard-history-link'>Lapsevanema ala{parentPending > 0 ? <span className='dashboard-pending' aria-label={`${parentPending} ootab otsust`}>{parentPending}</span> : null}</Link>
      </div>
      <ThemeSwitch />
      <Link href='/uuendused' className='dashboard-version'>v{APP_VERSION}</Link>
    </main>
  );
}
