import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { filterFinding, rules } from '../src/rules/catalog.js';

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
