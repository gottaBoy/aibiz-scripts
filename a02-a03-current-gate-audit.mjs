#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const WORKSPACE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const hub = 'ibiz-service-hub';
const runtime = `${hub}/libs/ibiz-runtime/src/main/java/net/ibizsys/runtime`;
const cloud = `${hub}/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core`;
const modeling = `${hub}/libs/ibiz-modeling-core/src/main/java/net/ibizsys/modeling/core`;
const javaTests = `${hub}/libs/ibiz-modeling-core/src/test/java`;
export const SOURCE_PATHS = Object.freeze({
  access: `${modeling}/security/SystemAccessManagerBase.java`,
  holder: `${modeling}/util/PSDevSysUserHolder.java`,
  session: `${runtime}/util/ActionSession.java`,
  manager: `${runtime}/util/ActionSessionManager.java`,
  backend: `${runtime}/backend/SysBackendTaskRuntimeBase.java`,
  callback: `${modeling}/sysutil/ModelServerSysUtilRuntimeBase.java`,
  transaction: `${cloud}/spring/rt/util/TransactionalUtil.java`,
  filter: `${cloud}/spring/filter/AuthorizationFilter.java`,
  registration: `${cloud}/spring/configuration/ServletAppConfig.java`,
});
export const HISTORY = Object.freeze([
  { id: 'closeout-20261123-r5', kind: 'java',
    path: '.artifacts/authorization-closeout-20261123-r5/report.private.json',
    sha256: 'eb6e65a10738e3d32348b12803fb89c337046e259910d73bcab326f58aa10957' },
  { id: 'closeout-20261130-r12', kind: 'java',
    path: '.artifacts/authorization-closeout-20261130-r12/report.private.json',
    sha256: 'd8d232394273921d47e99c496cdd268b58e6adb5cc47acc3084e696b23962503' },
  { id: 'servlet-20261130-r6', kind: 'servlet',
    path: '.artifacts/authorization-servlet-20261130-r6/report.private.json',
    sha256: '3989e87af214a268c3ab4e14717156360ff0d93ca096bca64fd267d8de77cdca' },
]);
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const read = (workspace, file) => fs.readFileSync(path.join(workspace, file));
const binding = (workspace, file) => {
  const bytes = read(workspace, file);
  return { path: file, bytes: bytes.length, sha256: sha(bytes) };
};
const methods = {
  ActionSessionManager: ['openSession', 'closeSession', 'execute', 'executeSession',
    'openNestedSession', 'closeNestedSession', 'executeNestedSession', 'clearThreadState',
    'beginTrans', 'commitTrans', 'rollbackTrans'],
  PSDevSysUserHolder: ['peek', 'push', 'poll', 'clear'],
};

// Preserve offsets so every lexical occurrence has a reviewable source line.
export function maskJava(text) {
  return text.replace(/"""[\s\S]*?"""|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|\/\/[^\r\n]*|\/\*[\s\S]*?\*\//g,
    token => token.replace(/[^\r\n]/g, ' '));
}

export function scanCallers(text, file) {
  const code = maskJava(text);
  const found = [];
  const add = (match, owner, method, kind) => found.push({
    path: file, line: code.slice(0, match.index).split('\n').length, owner, method, kind,
  });
  for (const [owner, names] of Object.entries(methods)) {
    const qualified = new RegExp(`\\b${owner}\\s*(\\.|::)\\s*(${names.join('|')})\\b\\s*(\\()?`, 'g');
    for (const match of code.matchAll(qualified)) {
      if (match[1] === '::' || match[3]) add(match, owner, match[2],
        match[1] === '::' ? 'method-reference' : 'qualified-call');
    }
    const imports = [...code.matchAll(new RegExp(
      `import\\s+static\\s+[\\w.]+\\.${owner}\\.([\\w*]+)\\s*;`, 'g'))];
    for (const name of names) {
      if (!imports.some(match => match[1] === name || match[1] === '*')) continue;
      for (const match of code.matchAll(new RegExp(`(?<![\\w.])${name}\\s*\\(`, 'g'))) {
        add(match, owner, name, 'static-import-candidate');
      }
    }
  }
  return found.sort((a, b) => a.line - b.line || a.method.localeCompare(b.method));
}

function filesBelow(workspace, directory, predicate) {
  const files = [];
  function walk(dir) {
    for (const entry of fs.readdirSync(path.join(workspace, dir), { withFileTypes: true })
      .sort((a, b) => a.name.localeCompare(b.name))) {
      if (['.git', 'target', 'node_modules'].includes(entry.name) || entry.isSymbolicLink()) continue;
      const file = `${dir}/${entry.name}`;
      if (entry.isDirectory()) walk(file);
      else if (entry.isFile() && predicate(file)) files.push(file);
    }
  }
  walk(directory);
  return files;
}

export function inventoryCallers(workspace = WORKSPACE) {
  const files = filesBelow(workspace, `${hub}/libs`, file =>
    file.includes('/src/main/java/') && file.endsWith('.java'));
  const callers = [];
  const inputs = [];
  for (const file of files) {
    const occurrences = scanCallers(read(workspace, file).toString('utf8'), file);
    if (!occurrences.length) continue;
    inputs.push(binding(workspace, file));
    callers.push(...occurrences);
  }
  const managerPath = SOURCE_PATHS.manager;
  const external = callers.filter(row => row.path !== managerPath);
  const filesWith = name => [...new Set(external.filter(row => row.owner === 'ActionSessionManager'
    && row.method === name).map(row => row.path))];
  return {
    scope: `${hub}/libs/**/src/main/java/**/*.java`,
    coverage: 'Lexical source occurrences after masking comments/literals; includes static-import candidates and method references. No reflection, generated binaries, external plugins or runtime reachability proof.',
    scannedJavaFiles: files.length,
    sourceInventorySha256: sha(JSON.stringify(files.map(file => binding(workspace, file)))),
    callerBindings: inputs, occurrences: callers,
    summary: {
      externalCallSites: external.length,
      externalCallerFiles: new Set(external.map(row => row.path)).size,
      legacyOpenFiles: filesWith('openSession'),
      ownedScopeFiles: filesWith('executeSession'),
      requestCleanupFiles: filesWith('clearThreadState'),
      rawHolderReaderFiles: [...new Set(external.filter(row =>
        row.owner === 'PSDevSysUserHolder' && row.method === 'peek').map(row => row.path))],
      byMethod: Object.fromEntries(Object.entries(methods).flatMap(([owner, names]) => names.map(name =>
        [`${owner}.${name}`, external.filter(row => row.owner === owner && row.method === name).length]))),
    },
  };
}

export function compareReceiptInputs(workspace, inputs) {
  assert.ok(Array.isArray(inputs) && inputs.length, 'Receipt must bind source inputs');
  return inputs.map(input => {
    const file = input.path.startsWith('libs/') ? `${hub}/${input.path}` : input.path;
    assert.ok(typeof file === 'string' && !path.isAbsolute(file)
      && !file.split('/').includes('..'), 'Receipt source path must be workspace-relative');
    const exists = fs.existsSync(path.join(workspace, file));
    const current = exists ? binding(workspace, file) : null;
    return { path: file, receiptSha256: input.sha256, currentSha256: current?.sha256 ?? null,
      matches: current?.sha256 === input.sha256 && current?.bytes === input.bytes };
  });
}

export function inspectHistoricalReceipt(workspace, descriptor) {
  if (!fs.existsSync(path.join(workspace, descriptor.path))) {
    return { ...descriptor, status: 'MISSING_PRIVATE_EVIDENCE', currentInputBinding: false };
  }
  const bytes = read(workspace, descriptor.path);
  if (sha(bytes) !== descriptor.sha256) {
    return { ...descriptor, status: 'RECEIPT_HASH_MISMATCH', observedSha256: sha(bytes),
      currentInputBinding: false };
  }
  const data = JSON.parse(bytes);
  const comparisons = compareReceiptInputs(workspace, data.inputs ?? data.sources);
  const base = {
    ...descriptor, status: 'PINNED_HISTORY_READ', currentInputBinding: comparisons.every(row => row.matches),
    comparedInputs: comparisons.length, mismatches: comparisons.filter(row => !row.matches),
    rerunByThisAudit: false, businessHttpAcceptance: false, sharedRuntimeAcceptance: false,
  };
  if (descriptor.kind === 'java') {
    const logPath = `${path.posix.dirname(descriptor.path)}/test.private.log`;
    const log = fs.existsSync(path.join(workspace, logPath)) ? read(workspace, logPath) : null;
    const counts = {};
    for (const match of (log?.toString('utf8') ?? '').matchAll(/\[\s*(\d+)\s+tests (found|skipped|started|aborted|successful|failed)\s*\]/g)) {
      counts[match[2]] = Number(match[1]);
    }
    return { ...base, compileExit: data.compile?.status, testExit: data.test?.status,
      suiteCount: data.suites?.length, suites: data.suites, counts,
      countsBasis: 'Historical JUnit console summary, independently hashed; not structured testcase XML.',
      logBinding: log ? { path: logPath, bytes: log.length, sha256: sha(log) } : null,
      cleanReactorBuild: data.cleanReactorBuild === true,
      supportingClassesAreCurrentSourceBuild: data.supportingClassesAreCurrentSourceBuild === true,
      database: data.database };
  }
  const native = data.inner?.native;
  return { ...base, historicalStatus: data.status, startedAt: data.startedAt, finishedAt: data.finishedAt,
    realIdentityAuthorization: data.realIdentityAuthorization === true,
    nativeDispatches: native?.servletDispatches,
    authorizationAsyncDispatchObserved: native?.authorizationAsyncDispatchObserved === true,
    authorizationErrorDispatchObserved: native?.authorizationErrorDispatchObserved === true,
    afterDispatchStateLeaks: native?.afterDispatchStateLeaks,
    rollbackCallbacks: native?.callbacks?.filter(value => value.endsWith(':rollback')).length,
    cleanupRecorded: { processExited: data.cleanup?.processExited === true,
      runtimeEmpty: data.cleanup?.runtimeEmpty === true, cgroupAbsent: data.cleanup?.cgroupAbsent === true },
    cleanupRecheckedNow: false };
}

export function inspectSource(texts) {
  const access = maskJava(texts.access);
  const holder = maskJava(texts.holder);
  const manager = maskJava(texts.manager);
  const filter = maskJava(texts.filter);
  return {
    freshDeveloperLookup: /loadCurrentPSDevUser\s*\(/.test(access),
    tokenDecodeAsGrantAuthorityObserved: /PSDevUserCacheCodec\s*\.\s*decode\s*\(/.test(access),
    sessionGrantRestoreObserved: /getActionParam\s*\(/.test(access),
    authenticatedHolderReauthorizes: texts.access.includes('this.getPSDevUserBase("SYS", scopedRoot)'),
    wxmpChecksNonemptySameCenter: texts.access.includes('StringUtils.hasText(psDevSlnSysDTO.getPSDevCenterId())')
      && texts.access.includes('psDevSlnSysDTO.getPSDevCenterId().equalsIgnoreCase(this.getDefaultDCId())'),
    holderBindsIdentity: holder.includes('entry.matchesCurrentIdentity()'),
    noAuthenticationCapabilityRetained: texts.access.includes('PSDevSysUserHolder.isAuthenticationRequired() ? null : iPSDevSysUser'),
    legacyOpenStillIdempotent: /if\s*\(currentSession == null\)/.test(manager),
    explicitOwnedScopesPresent: /executeSession\s*\(/.test(manager) && /executeNestedSession\s*\(/.test(manager),
    childDeferralUsesRuntimeTransactionFlag: texts.manager.includes('bCommit && scope.parent.isInTransaction()'),
    requestCleanupCallCount: [...filter.matchAll(/ActionSessionManager\.clearThreadState\s*\(/g)].length,
    redispatchSkipsHubAuthentication: /if\s*\(!redispatch && this\.iServiceHubFilter != null\)/.test(filter),
    manualTransactionBypassesAutomaticPropagation: /if\s*\(stack != null && !stack\.isEmpty\(\)\)\s*\{\s*return iAction\.execute\(args\);/.test(maskJava(texts.transaction)),
  };
}

export const GATES = Object.freeze([
  { id: 'A02-SAME-TOKEN', item: 'A02', status: 'BLOCKED', evidence: 'Fixture regressions reread SYS/SLN grants, owner/admin and authenticated holder on consecutive same-token entries.',
    required: 'Native root/nested/internal grant mutations with the original valid token; READ/UPDATE denial, independent persistent readback, no model/version/audit side effects.' },
  { id: 'A02-ROLE-CAPABILITY', item: 'A02', status: 'BLOCKED', evidence: 'WXMP fallback is limited to a nonempty same center; unauthenticated holders retain scoped capability.',
    required: 'Authoritative role refresh/revocation, capability issuer/expiry/revocation policy and raw-holder consumer ownership.' },
  { id: 'A02-MULTINODE', item: 'A02', status: 'MISSING', evidence: 'No bound multi-node request or authoritative-store visibility run in the selected receipts.',
    required: 'Two actual nodes with the same token; commit/rollback and replica visibility races, dependency outage, concurrent operation policy, query counts and latency budget.' },
  { id: 'A03-CALLERS', item: 'A03', status: 'PARTIAL', evidence: 'Two executeSession production entry files; other source callers retain flat open/close and execute.',
    required: 'Review each inventoried legacy caller for ownership, original/suppressed failure, replacement scope, callbacks, identity/data-source restore; migrate only under a reviewed contract.' },
  { id: 'A03-TRANSACTION', item: 'A03', status: 'BLOCKED', evidence: 'Existing real Spring/JDBC/H2 tests cover REQUIRES_NEW suspension, independent readback and completion failures.',
    required: 'External/manual transactions and future-action outcome contract; committed database with Spring afterCommit exception must not be classified as rollback.' },
  { id: 'A03-LIFECYCLE', item: 'A03', status: 'PARTIAL', evidence: 'Pinned bounded Tomcat/Spring lifecycle history covers REQUEST, ASYNC, ERROR with no measured ActionSession response-state leak.',
    required: 'Native business Servlet/authentication and actual registration/proxy byte binding; pooled identity/holder/manual-transaction cleanup, async worker bodies and nested ERROR lifecycle.' },
  { id: 'DEPLOYED-BYTES', item: 'A02/A03', status: 'MISSING', evidence: 'Current source hashes can match private historical inputs; no current shared loaded-byte verification was performed.',
    required: 'Reviewed build and actual loaded classes, image/mount/config/model/static hashes, role/language/viewport matrix and owned fixture cleanup.' },
]);

export function buildAudit({ workspace = WORKSPACE, now = new Date().toISOString() } = {}) {
  const texts = Object.fromEntries(Object.entries(SOURCE_PATHS).map(([key, file]) =>
    [key, read(workspace, file).toString('utf8')]));
  const tests = filesBelow(workspace, javaTests, file => file.endsWith('.java'));
  const history = HISTORY.map(descriptor => inspectHistoricalReceipt(workspace, descriptor));
  const git = repo => execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: path.join(workspace, repo), encoding: 'utf8', timeout: 5000 }).trim();
  return {
    contract: 'a02-a03-current-gate-readonly-audit-v1',
    generatedAt: now, checkpointLabel: '2026-11-30', operatorDate: '2026-11-29',
    operatorTimezone: 'America/Los_Angeles',
    dateNote: '20261130 is the requested checkpoint filename; generatedAt is the actual UTC observation time.',
    status: 'AUDIT_COMPLETE_RUNTIME_GATES_BLOCKED',
    items: { A02: 'BLOCKED', A03: 'BLOCKED' },
    acceptance: { sourceInventoryOnly: true,
      historicalInputHashesRechecked: history.every(row => row.status === 'PINNED_HISTORY_READ'),
      javaRegressionRerun: false, nativeBusinessHttp: false, sameTokenNativeRevocation: false,
      multiNode: false, sharedLoadedBytes: false, fullA02: false, fullA03: false },
    boundaries: { networkRequests: 0, dockerCommands: 0, sharedDatabaseWrites: 0,
      sharedCacheWrites: 0, sharedBrokerWrites: 0, productionEdits: 0 },
    repositoryHeads: { scripts: git('scripts'), serviceHub: git(hub) },
    auditToolBindings: ['scripts/a02-a03-current-gate-audit.mjs',
      'scripts/tests/a02-a03-current-gate-audit.test.mjs'].map(file => binding(workspace, file)),
    sourceBindings: Object.values(SOURCE_PATHS).map(file => binding(workspace, file)),
    testBindings: tests.map(file => ({ ...binding(workspace, file),
      testMethods: [...maskJava(read(workspace, file).toString('utf8'))
        .matchAll(/@Test\b[\s\S]*?\bvoid\s+(\w+)\s*\(/g)].map(match => match[1]) })),
    observations: inspectSource(texts), callers: inventoryCallers(workspace), history,
    contradictions: [
      { id: 'OLD-CACHE-FACTS', basis: 'scripts/docs/AUTHORIZATION-A02-20261114.md',
        observation: 'November 14 token/session cache early-return descriptions are historical; current maintained manager rereads grants. This does not prove native runtime revocation.' },
      { id: 'OLD-NO-SERVLET', basis: 'scripts/docs/AUTHORIZATION-CLOSEOUT-20261123.md',
        observation: 'No-Servlet statement applied to that run; November 30 bounded Servlet history exists, still with realIdentityAuthorization=false.' },
      { id: 'STALE-R5-INPUT', basis: HISTORY[0].path,
        observation: 'November 23 r5 no longer matches every current source input; mismatches are enumerated, never silently bridged.' },
    ],
    knownDefect: { id: 'A03-AFTERCOMMIT-OUTCOME', status: 'FIXED_SOURCE_REGRESSION_RUNTIME_GATES_OPEN',
      test: 'scripts/tests/a02-a03-current-gate-audit.test.mjs',
      trigger: 'Spring REQUIRES_NEW database commit succeeds, then its afterCommit observer throws before TransactionalUtil returns.',
      consequence: 'ActionSession observes the completion status and runs future commit actions for a committed database operation; rollback remains reserved for an actual rollback outcome.',
      sourceFixCommit: 'ibiz-service-hub@9d6a84cb',
      productionAcceptance: false,
      runtimeDeploymentVerified: false },
    gates: GATES,
    documentsRead: ['scripts/docs/manual/ADMIN-INTEGRATION-METRICS.md',
      'scripts/docs/ALL-TASKS-20261111.md', 'scripts/docs/AUTHORIZATION-A02-20261114.md',
      'scripts/docs/AUTHORIZATION-A03-EXECUTION-20261114.md',
      'scripts/docs/AUTHORIZATION-IMPLEMENTATION-20261122.md',
      'scripts/docs/AUTHORIZATION-CLOSEOUT-20261123.md',
      'scripts/records/aibiz-multiagent-progress-20261130-r11.json']
      .map(file => binding(workspace, file)),
  };
}

export function main(argv = process.argv.slice(2)) {
  assert.deepEqual(argv, [], 'Read-only audit accepts no action or output arguments');
  const report = buildAudit();
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  return report;
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  try { main(); }
  catch (error) {
    console.error(`A02/A03 read-only audit refused: ${error.code ?? error.name}`);
    process.exitCode = 1;
  }
}
