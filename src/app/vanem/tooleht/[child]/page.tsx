import Link from 'next/link';
import { notFound } from 'next/navigation';
import { WorksheetPrintButton } from '@/app/components/parent/WorksheetPrintButton';
import { WorksheetSheets } from '@/app/components/parent/WorksheetSheets';
import PreviewGate from '@/app/components/textbook/PreviewGate';
import { hasParentSession } from '@/lib/parentAuth';
import { CHILD_PROFILES } from '@/lib/profiles';
import { buildWorksheet, WORKSHEET_WINDOW_DAYS } from '@/lib/server/worksheet';
import { isLearner } from '@/lib/shared/types';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const MAX_SHEET = 999;

function sheetNumber(value: string | string[] | undefined) {
  const number = Number(value);
  return Number.isInteger(number) && number >= 1 && number <= MAX_SHEET ? number : 1;
}

// A printable worksheet from the child's weakest topics. The same address on
// the same day gives the same sheet until the child practises again.
export default async function WorksheetPage({ params, searchParams }: { params: Promise<{ child: string }>; searchParams: Promise<{ leht?: string | string[] }> }) {
  const { child } = await params;
  if (!isLearner(child)) notFound();
  if (!await hasParentSession()) return <PreviewGate>{null}</PreviewGate>;

  const worksheet = buildWorksheet(child, sheetNumber((await searchParams).leht));
  const path = `/vanem/tooleht/${child}`;
  const { name, sibling } = CHILD_PROFILES[child];
  const next = worksheet.sheet >= MAX_SHEET ? 1 : worksheet.sheet + 1;
  return (
    <main className='ws-page'>
      <div className='ws-tools'>
        <Link className='pv-home' href='/vanem'>← Vanema ala</Link>
        <h1>{name}, prinditav tööleht</h1>
        <p className='pv-hint'>Teemad on valitud viimase {WORKSHEET_WINDOW_DAYS} päeva vastuste järgi:</p>
        <ul className='ws-topics'>
          {worksheet.sections.map((section) => (
            <li key={section.id}>{section.title}: {section.correctPercent === null ? 'pole viimasel ajal harjutatud' : section.weak ? `${section.correctPercent}% õigesti` : 'vigu ei olnud, kordamiseks'}</li>
          ))}
        </ul>
        <div className='pv-btns'>
          <WorksheetPrintButton />
          <Link className='pv-btn' data-k='no' href={`${path}?leht=${next}`} prefetch={false}>Uued ülesanded</Link>
        </div>
        <Link className='pv-home' href={`/vanem/tooleht/${sibling}`} prefetch={false}>{CHILD_PROFILES[sibling].name}, tööleht →</Link>
      </div>
      <WorksheetSheets worksheet={worksheet} />
    </main>
  );
}
