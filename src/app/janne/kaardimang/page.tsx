import Link from 'next/link';
import KaardimangApp from '@/app/components/kaardimang/KaardimangApp';
import { KAARDIMANG_CHILD_ENABLED } from '@/lib/kaardimang/api';

// Janne's map game: the same game as Kaspar's, at her own level (the parent sets it).
export default function JanneKaardimangPage() {
  if (!KAARDIMANG_CHILD_ENABLED) {
    return (
      <main className='tb-page km-page'>
        <section className='tb-shell'>
          <Link className='practice-back-button' href='/janne'>← Janne</Link>
          <p className='km-preview-note'>Kaardimäng on veel testimisel. Varsti saad seda mängida!</p>
        </section>
      </main>
    );
  }
  return <KaardimangApp scope='child' player='janne' backHref='/janne' backLabel='Janne' />;
}
