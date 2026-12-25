'use client';

export function WorksheetPrintButton() {
  return <button type='button' className='pv-btn' data-k='ok' onClick={() => window.print()}>Prindi</button>;
}
