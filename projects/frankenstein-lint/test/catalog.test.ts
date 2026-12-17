import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { filterFinding, findingAtLevel, rules } from '../src/rules/catalog.js';

test('规则编号、原文、义务强度和人工边界与权威规范一致', () => {
  execFileSync(process.execPath, [fileURLToPath(new URL('../../scripts/sync-rule-catalog.mjs', import.meta.url)), '--check']);
  for (const [code, rule] of Object.entries(rules)) {
    if (rule.level === null) {
      for (const level of [0, 1, 2, 3] as const) {
        assert.equal(filterFinding({ code, line: 0, start: 0, end: 1, message: '', severity: 'error' }, level), false);
      }
    }
    assert.equal(rule.required, ['必须', '不得'].includes(rule.obligation), code);
  }
});

test('所有规范起报边界与义务强度独立，0 级仅建议，语言错误不降级', () => {
  const finding = (code: string) => ({ code, line: 0, start: 0, end: 1, message: '', severity: 'error' as const });
  for (const [code, rule] of Object.entries(rules)) {
    for (const level of [0, 1, 2, 3] as const) {
      const actual = findingAtLevel(finding(code), level);
      if (rule.level === null || (level !== 0 && level < rule.level)) { assert.equal(actual, undefined, `${code}@${level}`); continue; }
      const severity = level === 0 ? 'information' : rule.severityByLevel?.[level] ?? (!rule.required && level === 1 ? 'information' : rule.required ? 'error' : 'warning');
      assert.equal(actual?.severity, severity, `${code}@${level}`);
      const possible = findingAtLevel({ ...finding(code), certainty: 'possible' }, level);
      assert.equal(possible?.severity, severity === 'error' ? 'warning' : severity, `${code}@${level}:possible`);
    }
  }
  assert.equal(rules.N9!.level, 3); assert.equal(rules.V2!.level, 2); assert.equal(rules.D4!.level, 2);
  assert.equal(rules.C18!.level, 2); assert.equal(rules.C12!.level, 3);
  for (const code of ['MC_SYNTAX', 'CFG', 'FRANK']) { assert.equal(findingAtLevel(finding(code), 0)?.severity, 'error'); }
  assert.equal(findingAtLevel({ ...finding('N4'), severity: 'information' }, 3)?.severity, 'information');
});

test('N38 明确分级覆盖一般建议规则，未知证据不升级为错误', () => {
  const finding = { code: 'N38', line: 0, start: 0, end: 1, message: '', severity: 'warning' as const };
  assert.equal(rules.N38!.level, 1);
  assert.equal(rules.N38!.required, false);
  assert.deepEqual([0, 1, 2, 3].map(level => findingAtLevel(finding, level as 0 | 1 | 2 | 3)?.severity),
    ['information', 'information', 'information', 'warning']);
  assert.equal(findingAtLevel({ ...finding, certainty: 'possible' }, 3)?.severity, 'warning');
  assert.equal(findingAtLevel({ ...finding, severity: 'information' }, 3)?.severity, 'information');
});
