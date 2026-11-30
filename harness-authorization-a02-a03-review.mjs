#!/usr/bin/env node

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const workspaceDefault = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const json = value => `${JSON.stringify(value, null, 2)}\n`;

export const A02_A03_SOURCES = Object.freeze({
  accessManager: 'ibiz-service-hub/libs/ibiz-modeling-core/src/main/java/net/ibizsys/modeling/core/security/SystemAccessManagerBase.java',
  cacheCodec: 'ibiz-service-hub/libs/ibiz-modeling-core/src/main/java/net/ibizsys/modeling/core/security/PSDevUserCacheCodec.java',
  actionSession: 'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/runtime/util/ActionSessionManager.java',
  actionSessionModel: 'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/runtime/util/ActionSession.java',
  holder: 'ibiz-service-hub/libs/ibiz-modeling-core/src/main/java/net/ibizsys/modeling/core/util/PSDevSysUserHolder.java',
});

export const A02_A03_TESTS = Object.freeze({
  cleanup: 'ibiz-service-hub/libs/ibiz-modeling-core/src/test/java/net/ibizsys/runtime/util/ActionSessionManagerCleanupTest.java',
  cache: 'ibiz-service-hub/libs/ibiz-modeling-core/src/test/java/net/ibizsys/modeling/core/security/SystemAccessManagerJsonCacheTest.java',
  request: 'ibiz-service-hub/libs/ibiz-modeling-core/src/test/java/net/ibizsys/modeling/core/security/SystemAccessManagerRequestCacheTest.java',
  holder: 'ibiz-service-hub/libs/ibiz-modeling-core/src/test/java/net/ibizsys/modeling/core/util/PSDevSysUserHolderTest.java',
  addin: 'ibiz-service-hub/libs/ibiz-modeling-core/src/test/java/net/ibizsys/modeling/core/sysutil/addin/ModelSysUtilRTAddinAuthorizationTest.java',
  nested: 'ibiz-service-hub/libs/ibiz-modeling-core/src/test/java/net/ibizsys/runtime/util/ActionSessionManagerNestedTest.java',
  requiresNew: 'ibiz-service-hub/libs/ibiz-modeling-core/src/test/java/net/ibizsys/runtime/util/ActionSessionRequiresNewTest.java',
});

const read = (workspace, path) => {
  const absolute = resolve(workspace, path);
  const bytes = fs.readFileSync(absolute);
  return { path, absolute, text: bytes.toString('utf8'), bytes, sha256: hash(bytes) };
};

const requireAll = (text, fragments, label) => {
  for (const fragment of fragments) assert.ok(text.includes(fragment), `${label}: missing ${fragment}`);
};

const bindingTable = (workspace, table) => Object.fromEntries(Object.entries(table).map(([key, path]) => {
  const file = read(workspace, path);
  return [key, { path, sha256: file.sha256, bytes: file.bytes.length }];
}));

export function inspectA02A03({ sources, tests, workspace = workspaceDefault }) {
  const manager = sources.accessManager;
  const codec = sources.cacheCodec;
  const actionSession = sources.actionSession;
  const actionModel = sources.actionSessionModel;
  const holder = sources.holder;
  const cacheTests = tests.cache;
  const holderTests = tests.holder;

  requireAll(manager, [
    'protected IPSDevUser loadCurrentPSDevUser() throws Throwable',
    'IPSDevUser user = this.loadCurrentPSDevUser();',
    'Token JSON is a serialization snapshot, never a grant-freshness witness.',
    'this.getPSDevSlnUserDTO',
    'PSDevSysUserHolder.isAuthenticationRequired()',
    'this.getPSDevUserBase("SYS", scopedRoot)',
  ], 'A02 manager');
  requireAll(codec, [
    'SCHEMA_VERSION',
    'accMode',
    'expiredTimeMillis',
    'expiredTimeNanos',
  ], 'A02 codec');
  requireAll(cacheTests, [
    'fixture.grants.clear();',
  ], 'A02 tests');
  const cacheBypassesGrantLookup = manager.includes('PSDevUserCacheCodec.decode(')
    || manager.includes('getActionParam(strCacheTag)');
  assert.equal(cacheBypassesGrantLookup, false,
    'Token or action-session snapshots cannot be restored as grant authority');
  assert.ok(tests.request.includes('@Test') && tests.cache.includes('@Test'),
    'Fresh-authorization tests must remain bound');

  requireAll(holder, [
    'ThreadLocal<Deque<Entry>>',
    'HOLDER.get().push(new Entry(user))',
    'this.authenticationRequired = authentication != null',
    'entry.matchesCurrentIdentity()',
    'Objects.equals(accountId, authentication.getUserid())',
    'Objects.equals(tenant, employee.getTenant())',
    'users.poll()',
    'HOLDER.remove()',
  ], 'A03 holder');
  requireAll(holderTests, [
    'holderBehavesAsAThreadLocalStack',
    'holderDoesNotCrossThreadBoundaries',
  ], 'A03 holder tests');
  requireAll(tests.request, [
    'PSDevSysUserHolder.clear();',
    'ActionSessionManager.closeSession(false);',
  ], 'A03 request cleanup');
  requireAll(actionSession, [
    'private static ThreadLocal<ActionSession> actionSession',
    'static public ActionSession openSession(String strName)',
    'if (currentSession == null)',
    '} finally {',
    'if (actionSession.get() == currentSession)',
    'actionSession.remove()',
  ], 'A03 session manager');
  requireAll(tests.cleanup, [
    'commitCallbackFailurePropagatesTheSameExceptionAndRemovesTheSession',
    'rollbackCallbackFailurePropagatesTheSameExceptionAndRemovesTheSession',
    'callbackFailureCannotClearItsReplacementSession',
    'aReusedWorkerDoesNotInheritIdentityOrCachedPermissionAfterFailedClose',
  ], 'A03 cleanup tests');
  requireAll(actionModel, [
    'ActionSession(ActionSession parent)',
    'this.asFutureActionList = lastASFutureActionList;',
    'completionFailure != ex',
    'ex.addSuppressed(completionFailure)',
  ], 'A03 session model');
  requireAll(actionSession, ['openNestedSession(String strName)',
    'closeNestedSession(ActionSession child, boolean bCommit)',
    'executeNestedSession(String strName, IAction iAction, Object[] args)',
    'actionSession.set(scope.parent)', 'nestedSessions.remove()',
    'closeFailure != ex', 'closeFailure.addSuppressed(ex)',
    'actionSession.remove();',
  ], 'A03 nested session manager');
  assert.match(actionSession,
    /clearThreadState\(\)[\s\S]*?finally\s*\{\s*actionSession\.remove\(\);\s*nestedSessions\.remove\(\);/,
    'A03 leaked-thread cleanup');
  const flatSession = /openSession\(String strName\)[\s\S]*?if \(currentSession == null\)[\s\S]*?return currentSession;/.test(actionSession);
  const nestedApiAbsent = !/\bopenNestedSession\b|\bcloseNestedSession\b|\bexecuteNestedSession\b/.test(
    `${actionSession}\n${actionModel}`);
  const nestedTestsAbsent = !tests.nested.includes('@Test');
  assert.equal(flatSession, true);
  assert.equal(nestedApiAbsent, false);
  assert.equal(nestedTestsAbsent, false);

  return {
    contract: 'authorization-a02-a03-threat-review-v3',
    generatedAt: new Date().toISOString(),
    nativeAcceptance: false,
    httpAcceptance: false,
    productionChanges: true,
    productionChangeScope: 'Source candidate adds authoritative authorization reads, authentication-bound holders, explicit nested sessions and REQUIRES_NEW callback cleanup. No shared deployment.',
    javaExecutionAcceptance: false,
    items: {
      A02: {
        status: 'BLOCKED',
        threat: 'Cached role fallback, background capabilities, multi-node visibility and current runtime identity still require independent acceptance.',
        observed: { cacheBypassesGrantLookup, expiryStillChecked: true, tokenScopedCategory: true,
          authoritativeLookupCandidate: true, authenticationBoundHolder: true },
        minimalSafeDesign: [
          'Bind and execute the current authoritative-read candidate without treating token/session snapshots as grant authority.',
          'Verify same-token membership, owner and administrator changes through actual requests and authoritative data sources.',
          'Establish fresh WXMP role authority, background capability revocation and database/multi-node visibility semantics.',
          'Measure request cost and failure behavior without restoring stale authorization shortcuts.',
        ],
        compatibilityRisk: 'Fresh lookups change request cost; role fallback and background-holder policy remain separate from ordinary grant reauthorization.',
        blocker: 'Current candidate HTTP, role authority and multi-node revocation are not accepted.',
      },
      A03: {
        status: 'BLOCKED',
        threat: 'The additive nested API is a source candidate; existing caller migration and real database transaction completion remain unverified.',
        observed: { flatSession, nestedApiAbsent, nestedTestsAbsent, holderStackVerified: true,
          identityCheckedFinallyRemoval: true, cleanupTestsPresent: true },
        minimalSafeDesign: [
          'Retain legacy openSession idempotence while reviewing explicit nested API call sites.',
          'Verify strict child ownership, parent restoration, exception unwinding and callback ownership under real requests.',
          'Verify REQUIRES_NEW transaction completion separately from session callback completion.',
          'Audit existing bOpenActionSession/closeSession pairs before migrating callers.',
        ],
        compatibilityRisk: 'High: changing openSession semantics would alter dozens of existing transaction guards and close behavior.',
        blocker: 'Actual request call sites, Spring/database transactions and deployed runtime remain unaccepted.',
      },
    },
    sourceBindings: bindingTable(workspace, A02_A03_SOURCES),
    testBindings: bindingTable(workspace, A02_A03_TESTS),
  };
}

export function readA02A03Sources({ workspace = workspaceDefault } = {}) {
  workspace = resolve(workspace);
  const sources = Object.fromEntries(Object.entries(A02_A03_SOURCES)
    .map(([key, path]) => [key, read(workspace, path).text]));
  const tests = Object.fromEntries(Object.entries(A02_A03_TESTS)
    .map(([key, path]) => [key, read(workspace, path).text]));
  return { sources, tests, workspace };
}

export function buildA02A03Receipt({ workspace = workspaceDefault } = {}) {
  return inspectA02A03(readA02A03Sources({ workspace }));
}

function outputPath(workspace, output) {
  const absolute = resolve(workspace, output);
  const child = relative(resolve(workspace, '.artifacts'), absolute);
  assert.ok(child && child !== '..' && !child.startsWith('../') && !child.startsWith('/'),
    'Receipt output must remain under .artifacts');
  assert.match(absolute, /authorization-a02-a03-[a-z0-9][a-z0-9-]*\/report\.json$/);
  return absolute;
}

export function writeA02A03Receipt(report, {
  workspace = workspaceDefault, output = '.artifacts/authorization-a02-a03-20261111/report.json',
} = {}) {
  workspace = resolve(workspace);
  const absolute = outputPath(workspace, output);
  fs.mkdirSync(dirname(absolute), { recursive: true, mode: 0o700 });
  assert.ok(!fs.existsSync(absolute), 'Receipt output must be exclusive');
  const bytes = Buffer.from(json(report));
  const descriptor = fs.openSync(absolute, fs.constants.O_WRONLY | fs.constants.O_CREAT
    | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 0o600);
  try {
    fs.writeFileSync(descriptor, bytes);
    fs.fsyncSync(descriptor);
  } finally { fs.closeSync(descriptor); }
  return { path: absolute, sha256: hash(bytes), bytes: bytes.length };
}

export function main(argv = process.argv.slice(2)) {
  const options = {};
  for (const argument of argv) {
    const match = /^--output=(.+)$/.exec(argument);
    assert.ok(match && !Object.hasOwn(options, 'output'), 'Only --output=... is accepted');
    options.output = match[1];
  }
  const report = buildA02A03Receipt();
  const binding = writeA02A03Receipt(report, { output: options.output });
  console.log(json({ path: binding.path, sha256: binding.sha256,
    A02: report.items.A02.status, A03: report.items.A03.status }));
  return { report, binding };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try { main(); }
  catch {
    console.error('A02/A03 threat receipt refused; source details suppressed.');
    process.exitCode = 1;
  }
}
