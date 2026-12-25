import { calendarDateEt } from '@/lib/formatDate';
import type { PrintableWord } from '@/lib/server/vocabulary/printable';

// Kaspar's printed words: Estonian with a line to write the English on, then the
// answers under the same numbers. A long unit runs on to more pages.

export function WordSheets({ label, date, words }: { label: string; date: string; words: PrintableWord[] }) {
  const printed = calendarDateEt(date);
  return (
    <>
      <article className='ws-sheet' data-learner='kaspar' aria-label='Ülesanded'>
        <header><h2>{label}</h2><span>Kaspar, {printed}</span></header>
        <p className='ws-instruction'>Kirjuta inglise keeles.</p>
        <ol className='ws-grid' data-layout='word'>
          {words.map((word, index) => (
            <li key={word.id} className='ws-item'>
              <span className='ws-number'>{index + 1}.</span>
              <p className='ws-word'><span>{word.estonian}</span><span className='ws-blank' /></p>
            </li>
          ))}
        </ol>
      </article>
      <article className='ws-sheet' data-answers aria-label='Vastused'>
        <header><h2>{label}, vastused</h2><span>Kaspar, {printed}</span></header>
        <ol className='ws-answers' data-layout='word'>
          {words.map((word, index) => (
            <li key={word.id}>
              <span className='ws-number'>{index + 1}.</span> {word.estonian} – <strong>{[word.english, ...word.acceptedAnswers].join(' / ')}</strong> {word.pronunciation}
            </li>
          ))}
        </ol>
      </article>
    </>
  );
}
