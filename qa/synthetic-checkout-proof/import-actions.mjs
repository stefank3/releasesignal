import { openSync, readSync, closeSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const specTitle = 'RS-DEMO-001 preserves the applied cart discount at checkout';
const faultMessage = 'RS-DEMO-001: Checkout must retain the applied cart discount';

function readBounded(file, limit) {
  const fd = openSync(file, 'r');
  try {
    const data = Buffer.alloc(limit + 1);
    let count = 0;
    while (count <= limit) {
      const n = readSync(fd, data, count, data.length - count, null);
      if (!n) break;
      count += n;
    }
    if (count > limit) throw new Error('Input too large');
    return data.subarray(0, count).toString('utf8');
  } finally {
    closeSync(fd);
  }
}

function normalizeRun(report, exit, fault) {
  const suites = report?.suites;
  const suite = suites?.[0];
  const spec = suite?.specs?.[0];
  const test = spec?.tests?.[0];
  const result = test?.results?.[0];
  const clean = (value) => typeof value === 'string'
    ? value.replace(/\x1b\[[\d;]*m/g, '') : '';
  const errors = result?.errors;
  const stamp = result?.startTime;
  const stats = report?.stats;
  if (!Array.isArray(suites) || suites.length !== 1 ||
      suite?.file !== 'discount.spec.ts' || (suite.suites?.length ?? 0) !== 0 ||
      !Array.isArray(suite.specs) || suite.specs.length !== 1 ||
      spec?.file !== 'discount.spec.ts' || spec.title !== specTitle ||
      typeof spec.id !== 'string' || !spec.id ||
      !Array.isArray(spec.tests) || spec.tests.length !== 1 ||
      test.expectedStatus !== 'passed' ||
      !Array.isArray(test.results) || test.results.length !== 1 ||
      !Array.isArray(report.errors) || report.errors.length !== 0 ||
      !Array.isArray(errors) || result.retry !== 0 ||
      typeof stamp !== 'string' || !Number.isFinite(Date.parse(stamp)) ||
      stats?.skipped !== 0 || stats?.flaky !== 0) return null;

  const expectation = { exit: fault ? '1' : '0', status: fault ? 'failed' : 'passed' };
  if (exit !== expectation.exit || result.status !== expectation.status ||
      stats.expected !== (fault ? 0 : 1) || stats.unexpected !== (fault ? 1 : 0) ||
      test.status !== (fault ? 'unexpected' : 'expected') || spec.ok !== !fault) return null;
  if (!fault && (errors.length !== 0 || result.error)) return null;
  if (fault) {
    const isDiscountAssertion = (error) => {
      const message = clean(error?.message);
      const location = error?.location;
      return message.startsWith('Error: ' + faultMessage + '\n') &&
        /^Expected:\s*11500\s*$/m.test(message) &&
        /^Received:\s*13000\s*$/m.test(message) &&
        location?.file?.split(/[\\/]/).slice(-2).join('/') ===
          'synthetic-checkout-proof/discount.spec.ts' && location.line === 27;
    };
    if (errors.length !== 1 || !isDiscountAssertion(errors[0]) ||
        !isDiscountAssertion(result.error)) return null;
  }
  return {
    testId: spec.id,
    status: expectation.status,
    observedAt: new Date(stamp).toISOString(),
    ...(fault ? { expectedCents: 11500, observedCents: 13000 } : {}),
  };
}

function validProvenance(value) {
  return typeof value?.repository === 'string' &&
    /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(value.repository) &&
    typeof value.sha === 'string' && /^[a-f0-9]{40}$/.test(value.sha) &&
    typeof value.runId === 'string' && /^[1-9]\d{0,19}$/.test(value.runId) &&
    typeof value.attempt === 'string' && /^[1-9]\d{0,6}$/.test(value.attempt);
}

export function importActionsEvidence(directory) {
  const issues = [];
  function read(name, limit, parse = (value) => value.trim()) {
    try { return parse(readBounded(resolve(directory, name), limit)); }
    catch { issues.push('Missing or invalid ' + name); return null; }
  }
  const provenance = read('provenance.json', 8192, JSON.parse);
  function readRun(mode) {
    const report = read(mode + '.json', 1024 * 1024, (raw) => {
      if (createHash('sha256').update(raw).digest('hex') !== provenance?.reports?.[mode]) {
        throw new Error('Report checksum mismatch');
      }
      return JSON.parse(raw);
    });
    const exit = read(mode + '.exit', 32);
    if (report === null || exit === null) return null;
    const result = normalizeRun(report, exit, mode === 'drop-discount');
    if (!result) issues.push(mode + ': unexpected outcome or missing test evidence');
    return result;
  }
  let reference, fault;
  try {
    reference = readRun('reference');
    fault = readRun('drop-discount');
  } catch {
    issues.push('Malformed test result structure');
  }
  if ((!reference || !fault) && !issues.length) issues.push('Both reports are required');
  if (!validProvenance(provenance)) issues.push('Invalid run provenance');
  if (reference && fault &&
      (reference.testId !== fault.testId || fault.observedAt <= reference.observedAt)) {
    issues.push('Reports do not identify the same test in the expected run order');
  }
  return {
    schemaVersion: 1, scope: 'synthetic-checkout-only',
    decision: issues.length ? 'insufficient_evidence' : 'fault_detected',
    issues,
    provenance: validProvenance(provenance) ? {
      repository: provenance.repository, sha: provenance.sha,
      runId: provenance.runId, attempt: provenance.attempt,
    } : null,
    reference: reference ?? null,
    injectedFault: fault ?? null,
  };
}

export function referenceCsv(evidence, suiteVersion, caseId) {
  if (evidence.decision !== 'fault_detected') throw new Error('Insufficient evidence');
  if (!/^[1-9]\d{0,8}$/.test(suiteVersion) || !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(caseId)) {
    throw new Error('Use the exact demo suite version and case ID from Release Signal.');
  }
  const { repository, sha, runId, attempt } = evidence.provenance;
  return [
    'suiteVersion,caseId,status,actualResult,executedAt,executedBy,notes',
    [suiteVersion, caseId, 'passed', 'Synthetic reference preserved 11500 cents',
      evidence.reference.observedAt, 'GitHub Actions',
      'DEMO ONLY RS-DEMO-001 ' + repository + ' run ' + runId + ' attempt ' + attempt + ' commit ' + sha,
    ].join(','),
    '',
  ].join('\n');
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const [input, output, suiteVersion, caseId, ...extra] = process.argv.slice(2);
  if (!input || !output || extra.length || Boolean(suiteVersion) !== Boolean(caseId)) {
    console.error('Usage: node import-actions.mjs INPUT_DIR OUTPUT_DIR [DEMO_SUITE_VERSION DEMO_CASE_ID]');
    process.exitCode = 2;
  } else {
    const evidence = importActionsEvidence(input);
    mkdirSync(output, { recursive: true });
    writeFileSync(resolve(output, 'checkout-proof.json'), JSON.stringify(evidence, null, 2) + '\n', { flag: 'wx' });
    console.log(evidence.decision);
    if (evidence.decision !== 'fault_detected') process.exitCode = 1;
    else if (caseId) writeFileSync(resolve(output, 'demo-reference.csv'),
      referenceCsv(evidence, suiteVersion, caseId), { flag: 'wx' });
  }
}
