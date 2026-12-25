'use client';

import { useEffect, useRef, useState } from 'react';
import { DEFAULT_TAP_MODE, loadTapMode, punktidClient, saveTapMode, type Result, type TapMode } from '@/app/components/punktid/punktidClient';
import PunktidLineIcon from '@/app/components/punktid/PunktidLineIcon';
import PunktidMarkIcon from '@/app/components/punktid/PunktidMarkIcon';
import { missingPhoneHint, OF_NAME } from '@/app/components/punktid/punktidText';
import {
  PUNKTID_COLOR_NAMES,
  PUNKTID_COLORS,
  PUNKTID_MARK_NAMES,
  PUNKTID_MARKS,
  PUNKTID_NAMES,
  takenColors,
  type DashboardResponse,
  type PunktidColor
} from '@/lib/punktid/api';

const TAP_MODES: Array<{ mode: TapMode; taps: string; label: string }> = [
  { mode: 'direct', taps: '1', label: 'Üks puudutus: täpp läheb kohe lauale' },
  { mode: 'confirm', taps: '2', label: 'Kaks puudutust: esimene näitab kohta, teine paneb täpi' }
];

// A player's own settings, one short row each (KO 25.12): the colour as a dot
// that opens the others, the shape, how many taps place a dot, notifications.
export default function PunktidMyDot({ data, locked, save }: {
  data: DashboardResponse;
  locked: boolean;
  save: (request: Promise<Result<DashboardResponse>>) => Promise<void>;
}) {
  const { seat } = data;
  const [tapMode, setTapMode] = useState<TapMode>(DEFAULT_TAP_MODE);

  // Kept on this device, for each player apart (KO 24.12).
  useEffect(() => setTapMode(loadTapMode(seat)), [seat]);

  const pickTapMode = (next: TapMode) => {
    saveTapMode(seat, next);
    setTapMode(next);
  };

  const phoneHint = data.notices[seat] && !data.noticePhone ? missingPhoneHint(seat) : '';

  return (
    <section className='pk-mine' aria-labelledby='pk-mine-title'>
      <h2 id='pk-mine-title' className='pk-label'>Minu täpp</h2>
      <ColorRow key={seat} data={data} locked={locked} onPick={(color) => void save(punktidClient.color(seat, color))} />
      <div className='pk-line'>
        <span id='pk-mark-title'>Kuju</span>
        <div className='pk-seg pk-seg-icons' role='group' aria-labelledby='pk-mark-title'>
          {PUNKTID_MARKS.map((mark) => (
            <button key={mark} type='button' aria-label={PUNKTID_MARK_NAMES[mark]} aria-pressed={data.marks[seat] === mark} disabled={locked} onClick={() => { if (data.marks[seat] !== mark) void save(punktidClient.mark(seat, mark)); }}>
              <span><PunktidMarkIcon mark={mark} color={data.colors[seat]} /></span>
            </button>
          ))}
        </div>
      </div>
      <div className='pk-line'>
        <span id='pk-tap-title'>Puudutusi</span>
        <div className='pk-seg pk-seg-icons' role='group' aria-labelledby='pk-tap-title'>
          {TAP_MODES.map(({ mode, taps, label }) => (
            <button key={mode} type='button' aria-label={label} title={label} aria-pressed={tapMode === mode} onClick={() => pickTapMode(mode)}><span>{taps}</span></button>
          ))}
        </div>
      </div>
      <label className='pk-line'>
        <span>Teavitused</span>
        <input type='checkbox' role='switch' className='pk-switch' aria-label='Punktide teavitused' aria-describedby={phoneHint ? 'pk-phone-hint' : undefined} checked={data.notices[seat]} disabled={locked} onChange={(event) => void save(punktidClient.notices(seat, event.target.checked))} />
      </label>
      {phoneHint && <p id='pk-phone-hint' className='pk-muted pk-hint'>{phoneHint}</p>}
    </section>
  );
}

// Your colour as one dot; a tap shows the rest, a pick closes them again.
function ColorRow({ data, locked, onPick }: { data: DashboardResponse; locked: boolean; onPick: (color: PunktidColor) => void }) {
  const mine = data.colors[data.seat];
  const taken = takenColors(data.colors, data.running.map((game) => game.opponent));
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const row = useRef<HTMLDivElement | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);

  const close = () => {
    setOpen(false);
    setNote('');
  };

  // A tap elsewhere or Escape closes it too.
  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      if (!row.current?.contains(event.target as Node)) close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      close();
      opener.current?.focus();
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const pick = (color: PunktidColor) => {
    // Worn by someone you have a game with: the two never share a colour.
    const owner = taken.get(color);
    if (owner) {
      setNote(`See värv on ${OF_NAME[owner]} oma, teil on mäng pooleli.`);
      return;
    }
    if (color !== mine) onPick(color);
    close();
    opener.current?.focus();
  };

  return (
    <div ref={row} className='pk-line pk-color-line'>
      <span>Värv</span>
      <button ref={opener} type='button' className='pk-color-now' aria-label={`Värv: ${PUNKTID_COLOR_NAMES[mine]}`} aria-expanded={open} disabled={locked} onClick={() => (open ? close() : setOpen(true))}>
        <i className={`pk-fill-${mine}`} /><PunktidLineIcon name='down' />
      </button>
      {open && (
        <div className='pk-colors'>
          <div className='pk-swatches' role='radiogroup' aria-label='Täppide värv'>
            {PUNKTID_COLORS.map((color) => {
              const owner = taken.get(color);
              return (
                <button
                  key={color}
                  type='button'
                  role='radio'
                  className='pk-swatch'
                  aria-checked={mine === color}
                  aria-disabled={owner ? true : undefined}
                  aria-label={owner ? `${PUNKTID_COLOR_NAMES[color]}, kasutab ${PUNKTID_NAMES[owner]}` : PUNKTID_COLOR_NAMES[color]}
                  disabled={locked}
                  onClick={() => pick(color)}
                >
                  <i className={`pk-fill-${color}`} />
                </button>
              );
            })}
          </div>
          {note && <p className='pk-muted pk-hint' role='status'>{note}</p>}
        </div>
      )}
    </div>
  );
}
