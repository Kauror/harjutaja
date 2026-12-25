'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { initialSeat, punktidClient, type Result } from '@/app/components/punktid/punktidClient';
import { childSeatOfPath, type DashboardResponse, type PunktidPlayer } from '@/lib/punktid/api';

// What the Punktid front page and its settings page share: whose seat it is,
// that seat's data, read again whenever the app comes back to the front.
export function usePunktidDashboard() {
  const params = useSearchParams();
  const childSeat = childSeatOfPath(usePathname());
  const [seat, setSeat] = useState<PunktidPlayer | null>(null);
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => setSeat(initialSeat(params.get('seat'))), [params]);

  // An answer for the seat before a switch must not replace the new seat's list.
  const seatNow = useRef(seat);
  seatNow.current = seat;
  const show = useCallback((next: DashboardResponse) => {
    if (next.seat === seatNow.current) setData(next);
  }, []);

  const load = useCallback(async (forSeat: PunktidPlayer) => {
    const result = await punktidClient.dashboard(forSeat);
    if (forSeat !== seatNow.current) return;
    if (result.ok) {
      show(result.data);
      setError('');
    } else setError(result.error.message);
  }, [show]);

  useEffect(() => {
    if (seat) void load(seat);
  }, [seat, load]);

  // Back to the front: someone may have moved meanwhile.
  useEffect(() => {
    if (!seat) return;
    const refresh = () => {
      if (document.visibilityState === 'visible') void load(seat);
    };
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [seat, load]);

  // A write that answers with the new dashboard.
  const save = async (request: Promise<Result<DashboardResponse>>) => {
    setBusy(true);
    const result = await request;
    setBusy(false);
    if (result.ok) {
      show(result.data);
      setError('');
    } else setError(result.error.message);
  };

  return { childSeat, seat, setSeat, data, error, setError, busy, setBusy, load, save };
}
