export const DEFAULT_SUPPORTED_YEARS = ['1900', '1988', '2026'];

/**
 * Validates dialed 4-digit year input against supported time-travel eras.
 */
export function resolveDialedYear(rawInput, supportedYears = DEFAULT_SUPPORTED_YEARS) {
  const digits = String(rawInput ?? '').replace(/\D/g, '').slice(0, 4);
  if (digits.length !== 4) {
    return { ok: false, reason: 'invalid', message: '4자리 연도를 입력하세요 (예: 1988, 2026).' };
  }
  if (!supportedYears.includes(digits)) {
    return { ok: false, reason: 'unsupported', year: digits, message: `${digits}년은 아직 연결할 수 없는 시대입니다.` };
  }
  return { ok: true, year: digits };
}
