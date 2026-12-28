import { describe, expect, it } from 'vitest';
import { maskPhone, normalizeEgyptianPhone, isEgyptianMobile } from '../src/phone/phone';

describe('normalizeEgyptianPhone', () => {
  it.each([
    ['01012345689', '+201012345689'],
    ['+201012345689', '+201012345689'],
    ['00201012345689', '+201012345689'],
    ['201012345678', '+201012345678'], // 012 prefix
    ['1012345689', '+201012345689'],
    ['+20 100 123 4567', '+201001234567'],
    ['(+20) 111-222-3334', '+201112223334'],
    ['01234567890', '+201234567890'.slice(0, 13)], // 012 mobile
    ['01598765432', '+201598765432'],
  ])('normalizes %s → %s', (input, expected) => {
    expect(normalizeEgyptianPhone(input)).toBe(expected);
  });

  it('normalizes the 012 prefix correctly', () => {
    expect(normalizeEgyptianPhone('01234567890')).toBe('+201234567890');
  });

  it.each([
    ['0101234568'], // too short
    ['010123456890'], // too long
    ['0161234567'], // invalid Egyptian prefix
    ['+971501234567'], // foreign country code
    [''], // empty
    ['not a phone'],
    ['00971501234567'],
  ])('rejects invalid input %s', (input) => {
    expect(normalizeEgyptianPhone(input)).toBeNull();
  });

  it('rejects null/undefined', () => {
    expect(normalizeEgyptianPhone(null)).toBeNull();
    expect(normalizeEgyptianPhone(undefined)).toBeNull();
  });
});

describe('maskPhone', () => {
  it('masks to the specified format 010****689', () => {
    expect(maskPhone('+201012345689')).toBe('010****689');
  });

  it('masks all mobile prefixes consistently', () => {
    expect(maskPhone('+201112223334')).toBe('011****334');
    expect(maskPhone('+201234567890')).toBe('012****890');
    expect(maskPhone('+201598765432')).toBe('015****432');
  });

  it('falls back to a generic mask for non-Egyptian values', () => {
    expect(maskPhone('+15551234567')).toBe('+1****67');
    expect(maskPhone('12')).toBe('****');
  });
});

describe('isEgyptianMobile', () => {
  it('accepts valid E.164 Egyptian mobiles', () => {
    expect(isEgyptianMobile('+201012345678')).toBe(true);
  });
  it('rejects other values', () => {
    expect(isEgyptianMobile('01012345678')).toBe(false);
    expect(isEgyptianMobile('+201612345678')).toBe(false);
  });
});
