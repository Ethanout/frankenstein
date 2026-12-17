/** Exact rationals are reduced at every operation. No host floating point participates. */
export interface Rational { numerator: bigint; denominator: bigint }
function gcd(a: bigint, b: bigint): bigint { a = a < 0n ? -a : a; while (b) { [a, b] = [b, a % b]; } return a; }
export function rational(numerator: bigint, denominator = 1n): Rational {
  if (!denominator) { throw new RangeError('division-by-zero'); }
  if (denominator < 0n) { numerator = -numerator; denominator = -denominator; }
  const divisor = gcd(numerator, denominator); return { numerator: numerator / divisor, denominator: denominator / divisor };
}
export function decimal(text: string): Rational { const [whole, fraction = ''] = text.split('.'); return rational(BigInt((whole || '0') + fraction), 10n ** BigInt(fraction.length)); }
export function floorDiv(a: bigint, b: bigint): bigint { if (!b) { throw new RangeError('division-by-zero'); } const q = a / b; return a % b !== 0n && (a < 0n) !== (b < 0n) ? q - 1n : q; }
export function exactOperation(op: string, a: Rational, b: Rational): Rational {
  const x = a.numerator * b.denominator; const y = b.numerator * a.denominator;
  if (op === '+') { return rational(x + y, a.denominator * b.denominator); }
  if (op === '-') { return rational(x - y, a.denominator * b.denominator); }
  if (op === '*') { return rational(a.numerator * b.numerator, a.denominator * b.denominator); }
  if (op === '/') { return rational(x, y); }
  const q = floorDiv(x, y);
  if (op === '//') { return rational(q); }
  return exactOperation('-', a, exactOperation('*', rational(q), b));
}
export function rationalText(value: Rational): string { return value.denominator === 1n ? String(value.numerator) : `${value.numerator}/${value.denominator}`; }
export const int32 = (value: bigint): bigint => BigInt.asIntN(32, value);
export function minecraftOperation(op: string, a: bigint, b: bigint): bigint {
  if (op === '+') { return int32(a + b); }
  if (op === '-') { return int32(a - b); }
  if (op === '*') { return int32(a * b); }
  if (op === '/' || op === '//') { return int32(floorDiv(a, b)); }
  return int32(a - floorDiv(a, b) * b);
}
