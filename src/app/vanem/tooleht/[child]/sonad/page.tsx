import Link from 'next/link';
import { notFound } from 'next/navigation';
import { WordSheets } from '@/app/components/parent/WordSheets';
import { WorksheetPrintButton } from '@/app/components/parent/WorksheetPrintButton';
import PreviewGate from '@/app/components/textbook/PreviewGate';
import { hasParentSession } from '@/lib/parentAuth';
import { getPrintableUnits, type PrintableUnit } from '@/lib/server/vocabulary/printable';
import { todayDateString } from '@/lib/appDate';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const PATH = '/vanem/tooleht/kaspar/sonad';

function progress(unit: PrintableUnit) {
  const known = !unit.started
    ? 'Kaspar pole veel alustanud'
    : unit.unknown.length === 0 ? 'Kaspar oskab kõiki' : `Kaspar ei oska veel ${unit.unknown.length}`;
  return `${unit.words.length} sõna. ${known}.${unit.published ? '' : ' Lapse eest peidus.'}`;
}

function Choices({ unit, chosen }: { unit: PrintableUnit; chosen?: 'all' | 'unknown' }) {
  // Nothing to choose while he knows none of the words, or all of them.
  const partial = unit.unknown.length > 0 && unit.unknown.length < unit.words.length;
  const href = `${PATH}?unit=${unit.unitNumber}`;
  return (
    <div className='pv-btns'>
      {chosen === 'all' ? null : <Link className='pv-btn' data-k='no' href={href} prefetch={false} aria-label={`${unit.label}: kõik sõnad`}>Kõik sõnad ({unit.words.length})</Link>}
      {partial && chosen !== 'unknown' ? <Link className='pv-btn' data-k='no' href={`${href}&sonad=oskamata`} prefetch={false} aria-label={`${unit.label}: ainult oskamata sõnad`}>Ainult oskamata ({unit.unknown.length})</Link> : null}
    </div>
  );
}

// Kaspar's English words on paper, one unit at a time: the parent picks the unit
// and whether to print all of it or only the words he does not know yet.
export default async function WordSheetPage({ params, searchParams }: { params: Promise<{ child: string }>; searchParams: Promise<{ unit?: string | string[]; sonad?: string | string[] }> }) {
  // Only Kaspar has the word units.
  if ((await params).child !== 'kaspar') notFound();
  if (!await hasParentSession()) return <PreviewGate>{null}</PreviewGate>;

  const units = getPrintableUnits('kaspar');
  const query = await searchParams;
  const unit = units.find((item) => String(item.unitNumber) === query.unit);
  if (!unit) {
    return (
      <main className='ws-page'>
        <div className='ws-tools'>
          <Link className='pv-home' href='/vanem'>← Vanema ala</Link>
          <h1>Kaspar, inglise keele sõnad paberil</h1>
          <p className='pv-hint'>Vali õppetükk. Oskamata on sõnad, mida Kaspar pole veel selgeks saanud või mis ootavad kordamist.</p>
          {units.length === 0 ? <p>Õppetükke veel ei ole. Lisa sõnad: Vanem → Halda → Õppesisu.</p> : (
            <ul className='ws-units'>
              {units.map((item) => (
                <li key={item.unitNumber}>
                  <div><strong>{item.label}</strong><span>{progress(item)}</span></div>
                  <Choices unit={item} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </main>
    );
  }

  const onlyUnknown = query.sonad === 'oskamata' && unit.unknown.length > 0;
  return (
    <main className='ws-page'>
      <div className='ws-tools'>
        <Link className='pv-home' href={PATH} prefetch={false}>← Kõik õppetükid</Link>
        <h1>{unit.label}</h1>
        <p className='pv-hint'>{progress(unit)} Lehel on {onlyUnknown ? 'ainult oskamata sõnad' : 'kõik sõnad'}, vastused eraldi lehel.</p>
        <div className='pv-btns'><WorksheetPrintButton /></div>
        <Choices unit={unit} chosen={onlyUnknown ? 'unknown' : 'all'} />
      </div>
      <WordSheets label={unit.label} date={todayDateString()} words={onlyUnknown ? unit.unknown : unit.words} />
    </main>
  );
}
