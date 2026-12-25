import { describe, expect, it } from 'vitest';
import { exerciseKeyForAttempt } from '@/lib/learningPoints';

// exerciseKey buckets the daily reward decay and keys mistake_pool rows, so an
// attempt must always land in the bucket its catalogue entry names. Anything
// that falls through to the generic tail gets a bucket that still works but
// lies about which subject it belongs to.
describe('exerciseKeyForAttempt', () => {
  it('matches the catalogue id for every fixed exercise', () => {
    expect(exerciseKeyForAttempt('kaspar', 'Loodusõpetus', 'segaharjutus')).toBe('kaspar.science.loodusopetus');
    expect(exerciseKeyForAttempt('kaspar', 'Inglise keel - sprint', 'sprint')).toBe('kaspar.english.sprint');
    expect(exerciseKeyForAttempt('kaspar', 'Inglise keel - sõnavara', 'sonavara')).toBe('kaspar.english.vocabulary');
    expect(exerciseKeyForAttempt('kaspar', 'Lugemine - loe ja vasta', 'loe-ja-vasta')).toBe('kaspar.reading.loe-ja-vasta');
    expect(exerciseKeyForAttempt('janne', 'Lugemine - pilt ja sõna', 'pilt-ja-sona')).toBe('janne.reading.pilt-ja-sona');
    expect(exerciseKeyForAttempt('janne', 'Lugemine - esimene häälik', 'esimene-haalik')).toBe('janne.reading.esimene-haalik');
    expect(exerciseKeyForAttempt('janne', 'Loendamine', 'loendamine')).toBe('janne.math.counting-20');
  });

  it('keeps remediation in its own bucket regardless of what it revised', () => {
    expect(exerciseKeyForAttempt('kaspar', 'Kordamine', 'kordamine')).toBe('kaspar.remediation.mixed');
    expect(exerciseKeyForAttempt('janne', 'Kordamine', 'kordamine')).toBe('janne.remediation.mixed');
  });

  it('keeps Kaspar maths topics split per topic and category', () => {
    expect(exerciseKeyForAttempt('kaspar', 'Segaharjutus', 'ring-ja-ringjoon')).toBe('kaspar.math.ring.segaharjutus');
    expect(exerciseKeyForAttempt('kaspar', 'Segaharjutus', 'mootuhikud-pikkused')).toBe('kaspar.math.mootuhikud.segaharjutus');
    expect(exerciseKeyForAttempt('kaspar', 'Tekstülesanded', 'tekstulesanded')).toBe('kaspar.math.tekstulesanded');
  });
});
