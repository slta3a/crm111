/**
 * Egyptian mobile phone normalization & masking.
 *
 * Egyptian mobile numbers are 10 digits after the trunk `0`
 * (010 / 011 / 012 / 015 + 7 digits). This module normalizes any common
 * local spelling to E.164 (`+201XXXXXXXXX`) and produces the
 * role-based display mask used for Sales users (`010****689`).
 */

export const EGYPT_MOBILE_E164_RE = /^\+201[0125]\d{8}$/;

/**
 * Normalize an Egyptian mobile number to E.164.
 * Accepts: 01012345689 · +201012345689 · 00201012345689 · 201012345678 · 1012345689
 * Returns `null` for anything that is not a valid Egyptian mobile number.
 */
export function normalizeEgyptianPhone(input: string | null | undefined): string | null {
  if (!input || typeof input !== 'string') return null;

  let digits = input.replace(/[^0-9+]/g, '');
  if (digits.startsWith('+20')) {
    digits = '20' + digits.slice(3);
  } else if (digits.startsWith('+')) {
    return null; // non-Egyptian country code — unsupported
  }

  // 0020… → 20…
  if (digits.startsWith('0020')) digits = digits.slice(2);

  if (digits.startsWith('20')) {
    // International without '+': 201012345678
    if (digits.length === 12) {
      const rest = digits.slice(2); // 1012345678
      return /^1[0125]\d{8}$/.test(rest) ? `+20${rest}` : null;
    }
    return null;
  }

  // National with trunk: 01012345689
  if (digits.length === 11 && digits.startsWith('0')) {
    const rest = digits.slice(1);
    return /^1[0125]\d{8}$/.test(rest) ? `+20${rest}` : null;
  }

  // National without trunk: 1012345689
  if (digits.length === 10 && /^1[0125]/.test(digits)) {
    return /^1[0125]\d{8}$/.test(digits) ? `+20${digits}` : null;
  }

  return null;
}

export function isEgyptianMobile(e164: string): boolean {
  return EGYPT_MOBILE_E164_RE.test(e164);
}

/**
 * Mask a normalized Egyptian mobile for roles without
 * `leads.view.full_phone`:  `+201012345689` → `010****689`
 */
export function maskPhone(e164: string): string {
  if (!isEgyptianMobile(e164)) {
    // Fall back to a generic mask for anything unexpected.
    return e164.length <= 4 ? '****' : `${e164.slice(0, 2)}****${e164.slice(-2)}`;
  }
  // e164 is `+20` + 10 digits; the local display form adds the trunk `0`.
  const national = `0${e164.slice(3)}`; // 01012345689
  return `${national.slice(0, 3)}****${national.slice(-3)}`;
}
