import { LineIndex, type SourceRange } from '../model/source.js';
import type { ProofOptions } from '../model/contracts.js';
import type { FrankEntry } from '../frank/parser.js';
import { phaseForTag } from '../frank/evaluate.js';
import { SymbolicPaths, type ProofSource, type SymbolicPath } from './paths.js';
import { Terms, sortForType } from './terms.js';
import { conjunction, type ProofProblem, type SolverGoal, type Term } from './model.js';

export function proofProblem(source: ProofSource, options: ProofOptions = {}, checkpoint?: () => void): ProofProblem {
  const entries = source.target.doc.frank?.entries ?? []; const terms = new Terms(source.target.grammarVersion);
  const paths = new SymbolicPaths(terms, source, options, checkpoint); const index = new LineIndex(source.target.file.text);
  const range = (entry: FrankEntry): SourceRange => ({ start: index.offset({ line: entry.report.line, character: entry.report.start }), end: index.offset({ line: entry.report.endLine ?? entry.report.line, character: entry.report.end }) });
  const compile = (path: SymbolicPath, includeAfter: boolean) => {
    const names = new Map<string, Term>(); const preconditions: Term[] = []; const outputs = new Map<FrankEntry, Term>();
    for (const entry of entries) {
      checkpoint?.(); const { statement, issues } = entry.evaluated; const phase = phaseForTag(entry.report.tag);
      const after = phase === 'after';
      if (after && !includeAfter) { if (statement.name) { names.set(statement.name, terms.unknown(sortForType(statement.declaredType) ?? 'Int', 'post-state-name-in-precondition')); } continue; }
      const read = (node: import('../frank/syntax.js').Expression, desired?: import('./model.js').Sort) => paths.readExpression(node, after ? path : paths.before, desired);
      const expected = sortForType(statement.declaredType?.replace(/^np\./, ''));
      const requirementStart = terms.requirements.length;
      let value = terms.expression(statement.expression, names, read, expected);
      if (expected) { value = terms.coerce(value, expected); }
      value = { ...value, requirements: terms.requirements.slice(requirementStart) };
      if (entry.report.condition === 'true' || entry.report.condition === 'false') { value = { text: entry.report.condition, sort: 'Bool', reasons: [], requirements: [] }; }
      if (statement.kind === 'definition' && statement.name) { if (!names.has(statement.name)) { names.set(statement.name, issues.length ? terms.unknown(value.sort, 'invalid-definition') : value); } }
      else if (statement.kind === 'expression' && entry.evaluated.value.type === 'bool' && !issues.length) {
        if (phase === 'before') { preconditions.push({ ...value, text: conjunction([...value.requirements ?? [], value.text]) }); } else if (after) { outputs.set(entry, value); }
      }
    }
    return { preconditions, outputs };
  };
  const pre = compile(paths.before, false).preconditions;
  const reports = source.target.doc.frank?.expressions ?? [];
  const invalidReports = reports.filter(report => report.condition === 'error' || report.syntax === 'limited' || report.syntax === 'unrecognized' && /[<>=()]|\b(?:true|false)\b/.test(report.text));
  const invalid = invalidReports.some(report => phaseForTag(report.tag) === 'before');
  const assumptionReasons = [...new Set(pre.flatMap(value => value.reasons))];
  const assumptions = pre.filter(value => !value.reasons.length).map(value => value.text);
  const exits = paths.run();
  const goals: SolverGoal[] = entries.filter(entry => phaseForTag(entry.report.tag) === 'after' && (entry.evaluated.value.type === 'bool' && entry.evaluated.statement.kind === 'expression' || entry.evaluated.issues.length
    || entry.evaluated.statement.declaredType && entry.evaluated.statement.expression.kind === 'raw' && !entry.evaluated.statement.expression.value.startsWith('score\0')))
    .map(entry => ({ range: range(entry), tag: entry.report.tag!, text: entry.report.text, cases: [], invalid: !!entry.evaluated.issues.length || invalid,
      reason: entry.evaluated.statement.kind === 'definition' ? 'output-type-outside-proof-subset' : undefined }));
  for (const report of invalidReports) {
    if (phaseForTag(report.tag) !== 'after' || entries.some(entry => entry.report === report)) { continue; }
    goals.push({ range: { start: index.offset({ line: report.line, character: report.start }), end: index.offset({ line: report.endLine ?? report.line, character: report.end }) }, tag: report.tag!, text: report.text, cases: [], invalid: true });
  }
  for (const path of exits) {
    if (path.exit === 'failure') { continue; }
    const outputs = compile(path, true).outputs;
    for (const goal of goals) {
      if (goal.invalid || goal.reason) { continue; }
      const entry = entries.find(item => item.report.text === goal.text && range(item).start === goal.range.start)!;
      const value = outputs.get(entry);
      if (!value || value.sort !== 'Bool') { goal.reason = 'unsupported-output-expression'; continue; }
      goal.cases.push({ condition: conjunction(path.conditions), assertion: value.text, domain: conjunction(value.requirements ?? []), path: path.trace,
        reasons: [...new Set([...path.reasons, ...value.reasons, ...assumptionReasons])] });
    }
  }
  return { variables: terms.variables, assumptions, assumptionReasons, goals, paths: exits.length,
    reasons: [...(invalid ? ['invalid-precondition'] : []), ...(!goals.length ? ['no-boolean-output-contract'] : [])] };
}
