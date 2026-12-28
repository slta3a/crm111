import { describe, expect, it } from 'vitest';
import { canTransition, LEAD_STATUSES, LEAD_STATUS_META } from '../src/leads/lead-status';
import { parseCsv, serializeCsv } from '../src/csv/csv';

describe('lead status model', () => {
  it('exposes exactly the 9 required statuses with meta', () => {
    expect(LEAD_STATUSES).toHaveLength(9);
    for (const s of LEAD_STATUSES) {
      expect(LEAD_STATUS_META[s].labelAr).toBeTruthy();
      expect(LEAD_STATUS_META[s].labelEn).toBeTruthy();
      expect(LEAD_STATUS_META[s].bg).toMatch(/^#/);
    }
  });

  it('allows legitimate transitions', () => {
    expect(canTransition('NEW', 'CONTACTED')).toBe(true);
    expect(canTransition('CONTACTED', 'QUALIFIED')).toBe(true);
    expect(canTransition('QUALIFIED', 'SITE_VISIT')).toBe(true);
    expect(canTransition('SITE_VISIT', 'BOOKING')).toBe(true);
    expect(canTransition('BOOKING', 'CONTRACT')).toBe(true);
    expect(canTransition('REJECTED', 'CONTACTED')).toBe(true); // recovery
  });

  it('blocks skipping the funnel (NEW → CONTRACT)', () => {
    expect(canTransition('NEW', 'CONTRACT')).toBe(false);
    expect(canTransition('NEW', 'BOOKING')).toBe(false);
    expect(canTransition('CONTRACT', 'NEW')).toBe(false);
  });

  it('treats same-status as a no-op', () => {
    for (const s of LEAD_STATUSES) expect(canTransition(s, s)).toBe(true);
  });
});

describe('CSV helpers', () => {
  it('round-trips records with quotes and commas', () => {
    const rows = [
      { name: 'Ali, Jr.', note: 'said "hello"', phone: '01012345689' },
      { name: 'سارة', note: 'ملاحظة، إضافية', phone: '01122233344' },
    ];
    const csv = serializeCsv(rows);
    const parsed = parseCsv(csv);
    expect(parsed).toEqual(rows);
  });

  it('parses CRLF line endings and strips BOM', () => {
    const text = '\uFEFFname,phone\r\nAli,010\r\n';
    expect(parseCsv(text)).toEqual([{ name: 'Ali', phone: '010' }]);
  });

  it('handles escaped double quotes', () => {
    expect(parseCsv('a,b\n"x""y",2')).toEqual([{ a: 'x"y', b: '2' }]);
  });

  it('returns header-only for empty input with columns', () => {
    expect(parseCsv('')).toEqual([]);
    expect(serializeCsv([])).toBe('');
    expect(serializeCsv([], ['a', 'b'])).toBe('a,b');
  });
});
