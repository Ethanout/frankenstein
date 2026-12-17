import { dataLocation } from '../frank/evaluate.js';
import type { Expression } from '../frank/syntax.js';
import { decimal } from '../frank/numbers.js';
import { conjunction, type Term, type Sort, type ProofVariable } from './model.js';
import type { SourceLocation } from '../model/source.js';
import integerSemantics from '../data/integer-semantics.json' with { type: 'json' };

export const term = (text: string, sort: Sort, reasons: string[] = []): Term => ({ text, sort, reasons });
export const bool = (value: boolean): Term => ({ ...term(String(value), 'Bool'), constant: true });
export function numeric(text: string, sort: Sort = 'Int'): Term {
  const value = decimal(text); const numerator = value.numerator;
  if (sort === 'BV32') { return { ...term(`(_ bv${BigInt.asUintN(32, numerator)} 32)`, sort), constant: true, literal: true }; }
  const signed = (n: bigint) => n < 0n ? `(- ${-n})` : String(n);
  return { ...term(value.denominator === 1n ? signed(numerator) : `(/ ${signed(numerator)} ${value.denominator})`, value.denominator === 1n ? sort : 'Real'), constant: true, literal: true };
}
export const negate = (value: Term): Term => term(`(not ${value.text})`, 'Bool', value.reasons);
export const sortForType = (type?: string): Sort | undefined => type === 'bool' ? 'Bool' : type === 'minecraft_int' ? 'BV32' : type === 'real' ? 'Real' : type === 'int' || type === 'literal' ? 'Int' : undefined;
export class Terms {
  readonly variables: ProofVariable[] = [];
  readonly requirements: string[] = [];
  constructor(readonly version?: string) {}
  fresh(sort: Sort, name: string, reasons: string[] = [], location?: SourceLocation): Term {
    const id = 'v' + this.variables.length; this.variables.push({ id, sort, name, location }); return term(id, sort, reasons);
  }
  unknown(sort: Sort, reason: string): Term { return this.fresh(sort, 'unknown', [reason]); }
  coerce(value: Term, sort: Sort): Term {
    if (value.sort === sort) { return value; }
    if (value.literal && value.sort === 'Int' && sort === 'BV32') {
      const literal = /^\d+$/.test(value.text) ? BigInt(value.text) : /^\(- \d+\)$/.test(value.text) ? -BigInt(value.text.slice(3, -1)) : undefined;
      if (literal !== undefined && (literal < -2147483648n || literal > 2147483647n)) { return this.unknown(sort, 'literal-outside-minecraft-int-range'); }
      return { ...term(`((_ int_to_bv 32) ${value.text})`, sort), constant: value.constant, literal: true };
    }
    if (value.sort === 'Int' && sort === 'Real') { return { ...value, text: `(to_real ${value.text})`, sort }; }
    return this.unknown(sort, `unsupported-conversion:${value.sort}->${sort}`);
  }
  unary(op: string, value: Term): Term {
    if (op === 'not' || op === '!') { return negate(value); }
    if (op === '+') { return value; }
    return { ...value, text: `(${value.sort === 'BV32' ? 'bvneg' : '-'} ${value.text})`, literal: value.literal };
  }
  binary(op: string, a: Term, b: Term): Term {
    const reasons = [...a.reasons, ...b.reasons];
    if (['and', '&&', 'or', '||'].includes(op)) { return term(`(${['and', '&&'].includes(op) ? 'and' : 'or'} ${a.text} ${b.text})`, 'Bool', reasons); }
    const comparison = ['<', '<=', '>', '>=', '=', '==', '!='].includes(op);
    const sort = a.sort === 'BV32' || b.sort === 'BV32' ? 'BV32' : a.sort === 'Real' || b.sort === 'Real' || op === '/' ? 'Real' : a.sort;
    a = this.coerce(a, sort); b = this.coerce(b, sort);
    const allReasons = [...reasons, ...a.reasons, ...b.reasons];
    if (['/', '//', '%'].includes(op)) { this.requirements.push(`(not (= ${b.text} ${numeric('0', sort).text}))`); }
    let operator: string;
    if (comparison) { operator = ({ '<': 'bvslt', '<=': 'bvsle', '>': 'bvsgt', '>=': 'bvsge' } as Record<string, string>)[op] ?? '=';
      if (sort !== 'BV32') { operator = ['==', '!='].includes(op) ? '=' : op; }
      const expression = `(${operator} ${a.text} ${b.text})`; return term(op === '!=' ? `(not ${expression})` : expression, 'Bool', allReasons); }
    if (sort === 'Bool') { return this.unknown('Int', 'unsupported-boolean-arithmetic'); }
    if (sort === 'BV32') {
      if (['/', '//', '%'].includes(op) && !integerSemantics.versions.includes(this.version ?? '')) { return this.unknown(sort, 'unverified-integer-semantics'); }
      operator = ({ '+': 'bvadd', '-': 'bvsub', '*': 'bvmul', '/': 'bvsdiv', '//': 'bvsdiv', '%': 'bvsmod' } as Record<string, string>)[op] ?? '';
      if (op === '/' || op === '//') {
        // SMT bvsdiv truncates; the official scoreboard operation floors. Overflow is intrinsic to BV32.
        const q = `(bvsdiv ${a.text} ${b.text})`; const remainder = `(bvsrem ${a.text} ${b.text})`;
        return term(`(ite (and (not (= ${remainder} (_ bv0 32))) (xor (bvslt ${a.text} (_ bv0 32)) (bvslt ${b.text} (_ bv0 32)))) (bvsub ${q} (_ bv1 32)) ${q})`, sort, allReasons);
      }
    } else {
      if (op === '*' && !a.constant && !b.constant || ['/', '//', '%'].includes(op) && !b.constant) { return this.unknown(sort, 'outside-linear-proof-subset'); }
      if (op === '//') { return term(`(to_int (/ ${this.coerce(a, 'Real').text} ${this.coerce(b, 'Real').text}))`, 'Int', allReasons); }
      if (op === '%') { const q = this.binary('//', a, b); return this.binary('-', a, this.binary('*', q, b)); }
      operator = op;
    }
    if (!operator) { return this.unknown(sort, 'unsupported-operator:' + op); }
    return { ...term(`(${operator} ${a.text} ${b.text})`, sort, allReasons), constant: !!a.constant && !!b.constant };
  }
  expression(node: Expression, names: Map<string, Term>, read: (node: Expression, desired?: Sort) => Term, desired?: Sort): Term {
    if (node.kind === 'number') { return numeric(node.value, desired === 'Bool' ? undefined : desired); }
    if (node.kind === 'bool') { return bool(node.value === 'true'); }
    if (node.kind === 'name') {
      const value = names.get(node.value) ?? this.unknown(desired ?? 'Int', 'undefined-symbol:' + node.value);
      this.requirements.push(...value.requirements ?? []); return value;
    }
    if (node.kind === 'raw') { return dataLocation(node) ? read(node, desired) : this.unknown(desired ?? 'Int', 'unsupported-call:' + node.value.split('\0')[0]); }
    if (node.kind === 'unary') { return this.unary(node.value, this.expression(node.children[0]!, names, read, desired)); }
    if (node.kind === 'call') {
      if (node.value === 'exists') { return this.unknown('Bool', 'existence-is-not-in-the-proof-subset'); }
      const value = this.expression(node.children[0]!, names, read, desired); const zero = numeric('0', value.sort);
      return term(`(ite ${this.binary('<', value, zero).text} ${this.unary('-', value).text} ${value.text})`, value.sort, value.reasons);
    }
    const values = node.children.map(child => this.expression(child, names, read, desired));
    if (node.kind === 'compare') {
      const comparisons = (node.operators ?? []).map((op, index) => this.binary(op, values[index]!, values[index + 1]!));
      return term(conjunction(comparisons.map(value => value.text)), 'Bool', comparisons.flatMap(value => value.reasons));
    }
    if (node.kind === 'binary') { return this.binary(node.value, values[0]!, values[1]!); }
    return this.unknown(desired ?? 'Int', 'unsupported-expression');
  }
}
