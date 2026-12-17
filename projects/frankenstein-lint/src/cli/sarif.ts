import type { CheckResult } from './check.js';
import type { SourceLocation, SourceRange } from '../model/source.js';
import { LineIndex } from '../model/source.js';
import type { Severity } from '../model/project.js';

const level = (severity: Severity) => severity === 'information' ? 'note' : severity;

/** Serialize the shared check result; report formatting never reruns analysis. */
export function sarifResult(result: CheckResult, root: string) {
  const base = root.endsWith('/') ? root : root + '/';
  const sources = new Map(result.reports.map(report => [report.uri, report.sourceText]));
  const artifactLocation = (uri: string) => uri.startsWith(base) ? { uri: uri.slice(base.length), uriBaseId: 'PROJECTROOT' } : { uri };
  const region = (uri: string, range: SourceRange) => {
    const text = sources.get(uri);
    if (text === undefined) { return undefined; }
    const index = new LineIndex(text); const start = index.position(range.start); const end = index.position(range.end);
    return { startLine: start.line + 1, startColumn: start.character + 1, endLine: end.line + 1, endColumn: end.character + 1,
      charOffset: range.start, charLength: range.end - range.start };
  };
  const location = (value: SourceLocation) => ({ physicalLocation: { artifactLocation: artifactLocation(value.uri), region: region(value.uri, value.range) } });
  const codes = [...new Set(result.reports.flatMap(report => report.findings.map(finding => finding.code)))];
  if (result.proofs?.some(proof => ['counterexample', 'invalid'].includes(proof.status))) { codes.push('FRANK_CONTRACT'); }
  codes.sort();
  const results = result.reports.flatMap(report => report.findings.map(finding => ({ ruleId: finding.code, ruleIndex: codes.indexOf(finding.code),
    level: level(finding.severity), message: { text: finding.message }, locations: [location({ uri: report.uri, range: finding.range })],
    relatedLocations: finding.related?.map((related, index) => ({ id: index + 1, ...location(related), message: { text: related.message } })),
    properties: { certainty: finding.certainty ?? 'certain', target: report.context.target, dataIdentity: report.context.dataIdentity, contextRevision: report.context.revision, documentVersion: report.version },
    fixes: finding.fix ? [{ description: { text: finding.fix.title }, artifactChanges: [{ artifactLocation: artifactLocation(report.uri),
      replacements: [{ deletedRegion: region(report.uri, finding.fix.range), insertedContent: { text: finding.fix.text } }] }] }] : undefined,
  })));
  for (const proof of result.proofs ?? []) {
    const failures = proof.obligations.filter(goal => ['counterexample', 'invalid'].includes(goal.status));
    const goals = failures.length ? failures : proof.status === 'invalid' ? [{ tag: 'contract', status: 'invalid', range: { start: 0, end: 0 }, reason: proof.reasons.join('; '), counterexample: undefined }] : [];
    for (const obligation of goals) {
      results.push({ ruleId: 'FRANK_CONTRACT', ruleIndex: codes.indexOf('FRANK_CONTRACT'), level: 'error',
        message: { text: `@${obligation.tag}: ${obligation.status}${obligation.reason ? ': ' + obligation.reason : ''}${obligation.counterexample ? '\n' + JSON.stringify(obligation.counterexample) : ''}` }, locations: [location({ uri: proof.uri, range: obligation.range })],
        relatedLocations: undefined, fixes: undefined,
        properties: { certainty: 'certain', target: undefined, dataIdentity: proof.dataIdentity, contextRevision: proof.contextRevision, documentVersion: proof.version },
      });
    }
  }
  const notifications = [
    ...result.reports.flatMap(report => report.coverage.map(gap => ({ descriptor: { id: gap.code }, level: 'note', message: { text: gap.reason },
      locations: [location({ uri: report.uri, range: gap.range })], properties: { stage: gap.stage, unchecked: true } }))),
    ...result.coverage.map(gap => ({ descriptor: { id: gap.code }, level: 'note', message: { text: gap.reason }, properties: { stage: gap.stage, unchecked: true } })),
    ...(result.proofs ?? []).filter(proof => !['proved', 'counterexample', 'invalid'].includes(proof.status)).map(proof => ({ descriptor: { id: 'FRANK_PROOF_UNCHECKED' }, level: 'note',
      message: { text: `${proof.uri}: ${proof.status}: ${proof.reasons.join('; ')}` }, properties: { stage: 'contracts', unchecked: true } })),
    ...(result.proofs ?? []).flatMap(proof => proof.obligations.filter(goal => !['proved', 'counterexample', 'invalid'].includes(goal.status)).map(goal => ({ descriptor: { id: 'FRANK_PROOF_UNCHECKED' }, level: 'note',
      message: { text: `@${goal.tag}: ${goal.status}${goal.reason ? ': ' + goal.reason : ''}` }, locations: [location({ uri: proof.uri, range: goal.range })], properties: { stage: 'contracts', unchecked: true } }))),
  ];
  return { $schema: 'https://json.schemastore.org/sarif-2.1.0.json', version: '2.1.0', runs: [{
    tool: { driver: { name: 'frankenstein-lint', rules: codes.map(id => ({ id, name: id })) } },
    columnKind: 'utf16CodeUnits', originalUriBaseIds: { PROJECTROOT: { uri: base } },
    artifacts: result.reports.map(report => ({ location: artifactLocation(report.uri), sourceLanguage: report.uri.split('.').at(-1) })),
    invocations: [{ executionSuccessful: true, exitCode: result.exitCode, toolExecutionNotifications: notifications }], results,
    properties: { analysisComplete: result.exitCode !== 2 && !notifications.length, exitCode: result.exitCode, locale: result.locale },
  }] };
}
