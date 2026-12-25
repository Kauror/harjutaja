'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import PointsConfetti from '@/app/components/PointsConfetti';
import { readPeekMode } from '@/app/components/usePeekMode';
import { csrfHeaders } from '@/lib/auth/client';
import { formatStars } from '@/lib/formatStars';
import { CHILD_PROFILES } from '@/lib/profiles';
import type { Learner } from '@/lib/shared/types';
import { stickerById } from '@/lib/stickers';
import { MONTH_LETTERS, yearReviewSlides, type YearReview, type YearReviewSlide, type YearReviewTone } from '@/lib/yearReview';
import BeltPattern from './BeltPattern';

// A slide holds for a moment before the next tap counts, so a run of quick taps
// does not skip through the year unread.
const HOLD_MS = 700;
const COUNT_MS = 900;
const SWIPE_PX = 45;
const FINALE_BANDS: Array<{ tone: YearReviewTone; motif: YearReviewSlide['motif'] }> = [
  { tone: 'madder', motif: 'diamond' }, { tone: 'mustard', motif: 'zigzag' }, { tone: 'woad', motif: 'star' }, { tone: 'rose', motif: 'cross' }, { tone: 'indigo', motif: 'star' }
];

// The number counts up from zero; with reduced motion it is simply there.
function CountUp({ value }: { value: number }) {
  const [shown, setShown] = useState(value);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion:reduce)').matches) return;
    const start = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const progress = Math.min(1, (now - start) / COUNT_MS);
      setShown(progress === 1 ? value : Math.round(value * (1 - (1 - progress) ** 3)));
      if (progress < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [value]);
  // Screen readers get the final number once, not every step.
  return <><span aria-hidden>{formatStars(shown)}</span><span className='sr-only'>{formatStars(value)}</span></>;
}

// A number stays on one line with its word ("10 piires").
const tied = (text: string) => text.replace(/(\d) /g, '$1\u00a0');

function MonthBars({ months }: { months: YearReview['months'] }) {
  const most = Math.max(...months.map((item) => item.exercises), 1);
  return (
    <div className='yr-months' aria-hidden>
      {months.map((item) => (
        <span key={item.month} className='yr-month' data-best={item.exercises === most}>
          <i style={{ height: `${Math.round((item.exercises / most) * 100)}%` }} />
          <b>{MONTH_LETTERS[item.month - 1]}</b>
        </span>
      ))}
    </div>
  );
}

function Stickers({ ids }: { ids: string[] }) {
  return (
    <div className='yr-stickers' aria-hidden>
      {ids.map((id) => {
        const sticker = stickerById(id);
        if (!sticker) return null;
        // eslint-disable-next-line @next/next/no-img-element -- a small local SVG, as in the album
        return <span key={id}>{sticker.image ? <img src={sticker.image} alt='' /> : sticker.emoji}</span>;
      })}
    </div>
  );
}

function Slide({ slide }: { slide: YearReviewSlide }) {
  const heading = useRef<HTMLHeadingElement>(null);
  // A new slide is announced and keyboard focus stays inside the story.
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);
  return (
    <div className='yr-slide'>
      <h1 ref={heading} tabIndex={-1} className='yr-head'>
        <span className='yr-kicker'>{slide.kicker}</span>{' '}
        {slide.number !== undefined ? <span className='yr-number' data-long={formatStars(slide.number).length > 4}><CountUp value={slide.number} /></span> : null}{' '}
        {slide.title ? <span className='yr-title'>{tied(slide.title)}</span> : null}
        {slide.unit ? <span className='yr-unit'>{slide.unit}</span> : null}
      </h1>
      {slide.notes.map((note) => <p key={note} className='yr-note'>{tied(note)}</p>)}
      {slide.bars ? (
        <dl className='yr-bars'>
          {slide.bars.map((bar) => (
            <div key={bar.label}><dt>{bar.label}</dt><dd><i aria-hidden><b style={{ width: `${bar.percent}%` }} /></i><strong>{bar.percent}%</strong></dd></div>
          ))}
        </dl>
      ) : null}
      {slide.months ? <MonthBars months={slide.months} /> : null}
      {slide.list && slide.list.length > 0 ? (
        <ul className='yr-list'>{slide.list.map((item) => <li key={item.text}><span aria-hidden>{item.emoji}</span> {tied(item.text)}</li>)}</ul>
      ) : null}
      {slide.stickers ? <Stickers ids={slide.stickers} /> : null}
    </div>
  );
}

export default function YearReviewStory({ learner, preview = false }: { learner: Learner; preview?: boolean }) {
  const router = useRouter();
  const [review, setReview] = useState<YearReview | null>(null);
  const [problem, setProblem] = useState('');
  const [index, setIndex] = useState(0);
  const shownAt = useRef(0);
  const swipeFrom = useRef<number | null>(null);
  const swiped = useRef(false);
  const slides = useMemo(() => (review ? yearReviewSlides(review) : []), [review]);
  const slide = slides[index];
  const last = index === slides.length - 1;
  const home = preview ? '/vanem' : CHILD_PROFILES[learner].home;

  useEffect(() => {
    let cancelled = false;
    const url = preview ? `/api/parent/year-review/story?learner=${learner}` : `/api/year-review/story?learner=${learner}`;
    fetch(url, { cache: 'no-store' })
      .then(async (response) => {
        const body = await response.json().catch(() => null) as (YearReview & { message?: string }) | null;
        if (cancelled) return;
        if (!response.ok || !body) {
          setProblem(body?.message ?? 'Aasta kokkuvõtet ei saanud laadida.');
          return;
        }
        shownAt.current = performance.now();
        setReview(body);
        // The week the card stays starts now. Failing only means it starts the
        // next time.
        if (!preview && !readPeekMode()) {
          void fetch('/api/year-review/opened', { method: 'POST', headers: csrfHeaders({ 'Content-Type': 'application/json' }), body: JSON.stringify({ learner }) }).catch(() => {});
        }
      })
      .catch(() => { if (!cancelled) setProblem('Aasta kokkuvõtte vaatamiseks on vaja internetti.'); });
    return () => { cancelled = true; };
  }, [learner, preview]);

  const go = useCallback((delta: 1 | -1) => {
    if (delta === 1 && performance.now() - shownAt.current < HOLD_MS) return;
    const next = index + delta;
    if (next < 0 || next >= slides.length) return;
    shownAt.current = performance.now();
    setIndex(next);
  }, [index, slides.length]);
  const close = useCallback(() => router.push(home), [router, home]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight') go(1);
      else if (event.key === 'ArrowLeft') go(-1);
      else if (event.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, close]);

  const swipeEnd = (event: PointerEvent) => {
    const from = swipeFrom.current;
    swipeFrom.current = null;
    if (from === null || Math.abs(event.clientX - from) < SWIPE_PX) return;
    swiped.current = true;
    go(event.clientX < from ? 1 : -1);
  };
  // A tap anywhere moves on, a tap on the left quarter goes back; the click
  // that ends a swipe does neither.
  const tap = (event: React.MouseEvent<HTMLElement>) => {
    if (swiped.current) {
      swiped.current = false;
      return;
    }
    go(event.clientX < window.innerWidth / 4 ? -1 : 1);
  };

  if (!slide) {
    return (
      <main className='yr' data-tone='night'>
        <div className='yr-top'><button type='button' className='yr-close' aria-label='Sulge' onClick={close}>✕</button></div>
        <div className='yr-stage'><p className='yr-note' role={problem ? 'alert' : 'status'}>{problem || 'Kerin su aastat tagasi…'}</p></div>
      </main>
    );
  }

  return (
    <main className='yr' data-tone={slide.tone} aria-label={`Minu aasta ${review?.year}`}>
      {last ? <PointsConfetti /> : null}
      <div className='yr-top'>
        <div className='yr-progress' role='img' aria-label={`Leht ${index + 1}/${slides.length}`}>
          {slides.map((item, position) => <i key={item.id} data-done={position <= index} />)}
        </div>
        <button type='button' className='yr-close' aria-label='Sulge' onClick={close}>✕</button>
      </div>
      <div
        className='yr-stage'
        onPointerDown={(event) => { swipeFrom.current = event.clientX; swiped.current = false; }}
        onPointerUp={swipeEnd}
        onPointerCancel={() => { swipeFrom.current = null; }}
        onClick={tap}
      >
        <Slide key={slide.id} slide={slide} />
      </div>
      {last ? (
        <div className='yr-finale' aria-hidden>
          {FINALE_BANDS.map((band) => <span key={band.tone} data-tone={band.tone}><BeltPattern motif={band.motif} /></span>)}
        </div>
      ) : <div className='yr-belt' aria-hidden><BeltPattern key={slide.id} motif={slide.motif} /></div>}
      <div className='yr-nav'>
        {last
          ? <button type='button' className='yr-back' onClick={() => { shownAt.current = performance.now(); setIndex(0); }}>Vaata uuesti</button>
          : <button type='button' className='yr-back' disabled={index === 0} onClick={() => go(-1)}>Tagasi</button>}
        {last
          ? <button type='button' className='yr-next' onClick={close}>Valmis</button>
          : <button type='button' className='yr-next' onClick={() => go(1)}>Edasi</button>}
      </div>
    </main>
  );
}
