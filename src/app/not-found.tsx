import Link from 'next/link';

// An address that leads nowhere (an old bookmark, a typing mistake).
export default function NotFound() {
  return (
    <main className='container offline-fallback'>
      <div className='offline-fallback-emoji' aria-hidden>🔍</div>
      <h1>Seda lehte ei ole</h1>
      <p>Aadress on vale või on leht ära kolinud.</p>
      <Link href='/' className='dashboard-history-link'>Tagasi avalehele</Link>
    </main>
  );
}
