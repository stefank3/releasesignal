import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { importActionsEvidence, referenceCsv } from './synthetic-checkout-proof/import-actions.mjs';

function bundle(t, change = () => {}) {
  const directory = mkdtempSync(join(tmpdir(), 'rs-actions-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const provenance = { repository: 'example/release', sha: 'a'.repeat(40), runId: '42', attempt: '1', reports: {} };
  for (const [mode, fault] of [['reference', false], ['drop-discount', true]]) {
    const error = {
      location: { file: '/demo/synthetic-checkout-proof/discount.spec.ts', line: 27 },
      message: 'Error: RS-DEMO-001: Checkout must retain the applied cart discount\n\nExpected: 11500\nReceived: 13000',
    };
    const result = {
      status: fault ? 'failed' : 'passed',
      retry: 0,
      startTime: '2026-12-15T10:00:0' + (fault ? '2' : '1') + '.000Z',
      errors: fault ? [error] : [],
      ...(fault ? { error } : {}),
    };
    const spec = {
      file: 'discount.spec.ts', title: 'RS-DEMO-001 preserves the applied cart discount at checkout',
      id: 'same-test', ok: !fault, tests: [{ expectedStatus: 'passed',
        status: fault ? 'unexpected' : 'expected', results: [result] }],
    };
    const report = { suites: [{ file: 'discount.spec.ts', specs: [spec] }], errors: [],
      stats: { expected: fault ? 0 : 1, unexpected: fault ? 1 : 0, skipped: 0, flaky: 0 } };
    const options = { exit: fault ? '1' : '0', omit: false, mismatch: false };
    change({ fault, error, result, spec, report, provenance, options });
    if (fault) result.error = { ...result.error, message: result.error.message + '\n\n    source excerpt' };
    if (options.omit) continue;
    const raw = options.jsonNull ? 'null' : JSON.stringify(report);
    provenance.reports[mode] = createHash('sha256').update(raw).digest('hex');
    writeFileSync(join(directory, mode + '.json'), raw + (options.mismatch ? ' ' : ''));
    writeFileSync(join(directory, mode + '.exit'), options.exit);
  }
  writeFileSync(join(directory, 'provenance.json'), JSON.stringify(provenance));
  return importActionsEvidence(directory);
}

test('imports matched pass and exact discount loss; CSV holds only the reference', (t) => {
  const e = bundle(t);
  assert.equal(e.decision, 'fault_detected');
  assert.equal(e.reference.status, 'passed');
  assert.equal(e.injectedFault.observedCents, 13000);
  assert.match(referenceCsv(e, '3', 'TC-01'), /3,TC-01,passed,.*DEMO ONLY/);
  assert.doesNotMatch(referenceCsv(e, '3', 'TC-01'), /13000|failed/);
  assert.throws(() => referenceCsv(e, '0', 'TC-01'));
  assert.throws(() => referenceCsv(e, '3', '=1'));
});

for (const [name, mutate] of [
  ['timeout', (x) => { x.result.status = 'timedOut'; }],
  ['setup error', (x) => { x.report.errors.push({ message: 'setup failed' }); }],
  ['wrong assertion', (x) => { x.error.location.line = 22; }],
  ['wrong observed amount', (x) => { x.error.message = x.error.message.replace('13000', '12500'); }],
  ['fault did not fail', (x) => { x.result.status = 'passed'; x.options.exit = '0'; }],
  ['missing report', (x) => { x.options.omit = true; }],
  ['null JSON report', (x) => { x.options.jsonNull = true; }],
  ['changed report bytes', (x) => { x.options.mismatch = true; }],
  ['invalid run identity', (x) => { x.provenance.attempt = 'x'; }],
  ['failed baseline', (x) => { if (x.fault) return; x.result.status = 'failed'; }],
  ['retried result', (x) => { x.result.retry = 1; }],
  ['different test identity', (x) => { x.spec.id = 'different'; }],
  ['noisy duplicate errors', (x) => { x.result.errors.push(x.error); }],
  ['out-of-order results', (x) => { x.result.startTime = '2026-12-15T09:59:00.000Z'; }],
]) {
  test('rejects ' + name, (t) => {
    const evidence = bundle(t, (x) => {
      if (name === 'failed baseline' ? !x.fault : x.fault) mutate(x);
    });
    assert.equal(evidence.decision, 'insufficient_evidence');
    assert.throws(() => referenceCsv(evidence, '3', 'TC-01'), /Insufficient/);
  });
}
