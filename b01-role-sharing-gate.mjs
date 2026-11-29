#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

export const WORKSPACE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const knowledgePath = run => `.artifacts/b01-knowledge-closeout-20261126-${run}/test-results/`
  + 'current-owned-knowledge-li-d1f9d-nd-public-sharing-lifecycle-knowledge-zh-desktop/'
  + 'knowledge-lifecycle-evidence.private.json';
const productPath = (kind, cell) => kind === 'product'
  ? '.artifacts/current-owned-product-realtime-20261124-r4/test-results/'
    + `current-owned-product-life-89eb6-ns-with-exact-owned-cleanup-current-product-${cell}/product-lifecycle-evidence.private.json`
  : '.artifacts/current-owned-product-notification-language-20261124-r5/test-results/'
    + `current-owned-product-noti-39342-state-before-native-cleanup-current-product-${cell}/product-notification-evidence.private.json`;

export const HISTORY = Object.freeze([
  { id: 'actors', kind: 'actors', path: '.artifacts/native-actors-run-20261124-r7/report.private.json',
    sha256: '3c58f7f490c1981aeeac43a5a30561afe62b8f67fe350ae1a982bf417f493138' },
  { id: 'objectadmin', kind: 'objectadmin', path: '.artifacts/native-product-admin-20261124-r1/report.private.json',
    sha256: 'fe4a1f8f6b2b56d2a7403f98d8a6b67db446962ca729d5ca915021c7a86b2810' },
  { id: 'crossorg', kind: 'crossorg', path: '.artifacts/native-crossorg-20261124-r1/report.private.json',
    sha256: '87ec30008b35f12ec2270ad446f611e3f9d08587e798ab5d0206bd81a53d8444' },
  { id: 'product-roles', kind: 'roles', path: '.artifacts/native-product-role-matrix-20261124-r9/report.private.json',
    sha256: 'eaf11d341fbba6b005cab9d67c517f4e7b9ae52d29be8716641abbcf0af83c25' },
  ...[
    ['r1', 'e4f7182ddc3a3055781fee755b3bcc45bd365103ea72307afbb64564487b29ef'],
    ['r2', '2662895f3dec0e870951b1811dce939006a369e94db344e83f6a999909dd62d6'],
    ['r3', 'c5822ab29a049fe233d2b4219a196401ed83b35661f85782c6dba4ae5a3ae601'],
  ].map(([run, sha256]) => ({ id: `knowledge-${run}`, kind: 'knowledge', path: knowledgePath(run), sha256 })),
  ...[
    ['zh-desktop', '4fec2f018a2d533feed0e0cf486880ee66ec9ea0306dbd3d374de0a1d79e1b62'],
    ['en-desktop', '0e618248dcc07a05aa0ed0b204393c472e2a5b64edcb5ba66003bb8b983ddbc5'],
    ['zh-mobile', '091c80adcc97e4cd7f1d71ad7fe8d2ce578e7a9ba3a93497402c99463dc895c7'],
    ['en-mobile', 'd9d1d3c33a8399d068ba13c2a97bce65c8cd1324e82cd3239e5aaa2a8772450a'],
  ].map(([cell, sha256]) => ({ id: `product-${cell}`, kind: 'product', cell, path: productPath('product', cell), sha256 })),
  ...[
    ['zh-desktop', 'e80455f482c9cf1543950f3d764a055e3eaf7ab105d3bb0320aba7cc28f57c83'],
    ['en-desktop', '9f92a69cd7574d163bdf3bfdab951e908eb31f5cbe4216451657bb928f470a83'],
    ['zh-mobile', '2bf6b52e6735b3be8878d4685bb9e1fd2792352516e32432e1b8834c3d86fc4d'],
    ['en-mobile', '28a4444be9a6d1c95b381d0acb18c127f38919ca5bbd2519d0e156b574acb7bd'],
  ].map(([cell, sha256]) => ({ id: `notifications-${cell}`, kind: 'notifications', cell,
    path: productPath('notifications', cell), sha256 })),
  { id: 'knowledge-message-cleanup', kind: 'message-cleanup',
    path: '.artifacts/knowledge-notification-apply-20261127-r2/test-results/'
      + 'current-owned-knowledge-no-6173c-thout-changing-old-receipts-knowledge-notification-zh-desktop/'
      + 'knowledge-notification-cleanup-evidence.private.json',
    sha256: 'c6dcd02b1e2163930bec1b3e84b1e0eeb279f43b6be2d0376ffbf1687e8a0dd7' },
  { id: 'share-dispatch', kind: 'dispatch',
    path: '.artifacts/owned-wiki-dispatch-tests-7314b7706fdd/report.private.json',
    sha256: '9ef11502968b3d79e76b6916db2d7078239de8586e95dcfb7f8a7655c3a056e0' },
].map(Object.freeze));

export const INPUTS = Object.freeze([
  'scripts/docs/ALL-TASKS-20261111.md',
  'scripts/docs/manual/PRODUCT-PROJECT.md',
  'scripts/docs/manual/TEST-KNOWLEDGE.md',
  'scripts/docs/manual/ADMIN-INTEGRATION-METRICS.md',
  'scripts/docs/manual/VALIDATION-BACKLOG.md',
  'scripts/docs/B01-KNOWLEDGE-CLOSEOUT-20261126.md',
  'scripts/docs/PLM-WIKI-ENTRY-20261126.md',
  'scripts/docs/REAL-ROLE-AND-MQTT-REPAIR-20261124.md',
  'scripts/docs/SCOPED-ORG-ADMIN-OWNED-HTTP-20261129.md',
  'scripts/records/aibiz-real-acceptance-20261124.json',
  'plm-e2e/tests/current-owned-knowledge-lifecycle.spec.ts',
  'plm-e2e/tests/current-owned-product-lifecycle.spec.ts',
  'plm-e2e/tests/current-owned-product-notification.spec.ts',
  'scripts/probe-native-product-role-matrix.mjs',
]);

export const GATES = Object.freeze([
  ['role-lifecycle', 'MV01', 'Native organization owner uniqueness and transfer, restricted administrator grants, object scope, same-token role revocation, fresh-session readback and independent denial side effects.'],
  ['product-workflow', 'MV02/MV05', 'Products, customers, tickets, requirements, assignment, relations, state, immutable versions/baselines, archive/delete/restore across actual roles.'],
  ['project-workflow', 'MV03-MV06', 'Separate Scrum/Kanban/waterfall flows, child copy/move, legal targets, sprint unfinished-item choice, baseline direction, workday capacity, reports and permissions.'],
  ['test-workflow', 'MV07-MV09/MV11', 'Case restore creates a new version; only active-stage assigned reviewers submit; completed reviews cannot reopen normally; execution/defects/attachments and repeat-execution report denominator read back.'],
  ['knowledge-roles', 'MV10', 'Member, readonly, nonmember, cross-organization and administrator flows; readonly resource association allowed while body writes and locked administrator writes are denied until valid unlock.'],
  ['anonymous-entry', 'MV10', 'Follow the unmodified native shared_page_url in a fresh anonymous browser; prove minimal server-side public read routes without owner credentials or whole-ServiceAPI anonymous access.'],
  ['anonymous-password', 'MV10', 'Missing/wrong password refuses body and attachment access; correct password reads the published nonempty content with independent HTTP evidence.'],
  ['anonymous-revoke', 'MV10', 'Revoke sharing and retry the existing visitor session and a fresh visitor; both deny page, descendants and attachments without side effects.'],
  ['anonymous-expiry', 'MV10', 'Actual time-bound share before/at/after expiry, old/fresh visitor and direct nested page/attachment routes; no body leak or persistent side effect.'],
  ['anonymous-subset', 'MV10', 'Included page/descendant positive controls and excluded/sibling/cross-space tampered IDs denied by the server; refresh and direct deep links.'],
  ['anonymous-attachment', 'MV10', 'Exact published attachment bytes/ownership, included positive download and outside-subset/password/expired/revoked negative downloads.'],
  ['draft-version-isolation', 'MV05/MV07/MV10', 'Draft and password absent from every anonymous response; published body/version and complete associated version collection persist correctly after rejected writes.'],
  ['notifications-reports', 'MV06/MV09/MV11', 'Business-origin notifications to actual permitted recipients, fresh HTTP inbox readback, no duplicates/unprivileged delivery, report source/denominator/version reconciliation. Historical MQTT is supporting history only.'],
  ['owned-cleanup', 'MV01-MV11', 'Exact owned resource/association/version/recent/message cleanup with keyed absence reads; preserve unrelated rows and sending audit. Retained five actors/product/groups/organization are not cleaned fixtures.'],
  ['current-runtime-matrix', 'B01', 'Current commits, dirty input digests, models/config/static resources, image/archive/mount/startup inputs and actual served bytes; zh-CN/en-US desktop/mobile per role, console/page/network/business errors and retry.'],
].map(([id, manualMatrix, required]) => Object.freeze({ id, manualMatrix, status: 'OPEN', required })));

function readBounded(root, relative) {
  assert.ok(typeof relative === 'string' && relative.length && !path.isAbsolute(relative)
    && !relative.split('/').includes('..'), 'Workspace-relative input required');
  const filename = path.resolve(root, relative);
  assert.ok(filename.startsWith(`${path.resolve(root)}${path.sep}`), 'Input escaped workspace');
  assert.equal(fs.realpathSync(filename), filename, 'Symlink input refused');
  const before = fs.lstatSync(filename);
  assert.ok(before.isFile() && before.nlink === 1 && before.size <= 16 * 1024 * 1024,
    'Bounded regular single-link input required');
  const fd = fs.openSync(filename, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const bytes = fs.readFileSync(fd);
    for (const after of [fs.fstatSync(fd), fs.lstatSync(filename)]) {
      for (const key of ['dev', 'ino', 'size', 'mtimeMs', 'ctimeMs']) assert.equal(after[key], before[key]);
    }
    return bytes;
  } finally { fs.closeSync(fd); }
}

function passStage(receipt, name) {
  assert.equal(receipt.stages?.[name]?.status, 'PASS', `Missing successful stage: ${name}`);
}

// Validate historical scope without exporting identities, response bodies or errors.
export function inspectHistoricalMetadata(descriptor, receipt) {
  const base = { id: descriptor.id, historicalStatus: receipt.status,
    currentHttpAcceptance: false, provesCurrentDeployment: false, rerun: false };
  if (['actors', 'objectadmin', 'crossorg'].includes(descriptor.kind)) {
    assert.equal(receipt.retainedForMatrix, true);
    assert.equal(receipt.identityHeadersInjected, false);
    assert.equal(receipt.directDatabaseWrites, 0);
    if (descriptor.kind === 'actors') {
      assert.equal(receipt.status, 'CREATED_READ_BACK_AND_MEMBER_ASSIGNED');
      assert.deepEqual(Object.keys(receipt.actors).sort(), ['nonmember', 'ordinary', 'readonly']);
      for (const actor of Object.values(receipt.actors)) {
        assert.deepEqual(actor.effectiveSelfAuthorities, ['ROLE_USERS']);
        assert.equal(actor.issuedPersonId, actor.plmUserId);
      }
    } else {
      assert.deepEqual(receipt.authorities, ['ROLE_USERS']);
      if (descriptor.kind === 'objectadmin') {
        assert.equal(receipt.status, 'CREATED_NORMAL_USER_AND_NATIVE_PRODUCT_ADMIN');
        assert.equal(receipt.productRole, 'admin');
      } else {
        assert.equal(receipt.status, 'CREATED_CROSS_ORGANIZATION_AND_PRIVATE_READ_DENIED');
        assert.equal(receipt.privateProductReadStatus, 403);
      }
    }
    return { ...base, fixtureRetained: true, finalFixtureCleanupAccepted: false };
  }
  if (descriptor.kind === 'roles') {
    assert.equal(receipt.contract, 'native-product-role-new-session-matrix-v1');
    assert.equal(receipt.status, 'PASS');
    assert.equal(receipt.checks.length, 58);
    assert.ok(receipt.checks.every(row => row.pass === true));
    assert.equal(new Set(receipt.checks.map(row => row.label)).size, 58);
    assert.equal(receipt.identityHeadersInjected, false);
    assert.equal(receipt.directDatabaseWrites, 0);
    assert.equal(receipt.cleanupVerified, true);
    assert.equal(receipt.runtimeUnchanged, true);
    for (const role of ['readonly', 'nonmember', 'crossorg']) {
      for (const op of ['create', 'update', 'delete', 'save-new', 'save-existing']) {
        const check = receipt.checks.find(row => row.label === `denied-${op}-${role}`);
        assert.equal(check?.status, 403);
      }
      for (const suffix of ['sequence', 'sideeffects']) {
        assert.equal(receipt.checks.find(row => row.label === `denied-create-${suffix}-${role}`)?.pass, true);
      }
    }
    return { ...base, checksPassed: 58, roles: ['ordinary', 'readonly', 'objectadmin', 'nonmember', 'crossorg'],
      scope: 'Native product/idea Create/Update/Save/refusals and bounded side-effect/cleanup checks only.' };
  }
  if (descriptor.kind === 'dispatch') {
    assert.equal(receipt.status, 'PASS_16_NATIVE_DISPATCH_CELLS');
    for (const key of ['HTTPExecuted', 'databaseExecuted', 'sharedRuntimeModified', 'businessAcceptance']) {
      assert.equal(receipt[key], false);
    }
    return { ...base, nativeOnly: true, anonymousHttpAcceptance: false };
  }
  assert.equal(receipt.fullB01Acceptance, false);
  assert.equal(receipt.cleanup?.status, 'PASS');
  if (descriptor.kind === 'knowledge') {
    assert.equal(receipt.contract, 'current-owned-knowledge-lifecycle-v1');
    assert.equal(receipt.status, 'FAILED', 'Original knowledge failures must remain failed');
    assert.equal(receipt.roleMatrixAcceptance, false);
    for (const stage of ['spaceCreate', 'draftSaved', 'freshDraftReadback', 'publish',
      'draftPublicationIsolation', 'lockUnlock']) passStage(receipt, stage);
    assert.equal(receipt.stages.anonymousShare, undefined);
    assert.equal(receipt.stages.lockUnlock.completeAssociatedVersionCollectionAcceptance, false);
    assert.ok(receipt.sessions.every(row => row.normalUiLogin && !row.tokenInjected
      && row.declaredRole === 'administrator'));
    return { ...base, role: 'administrator', language: receipt.language,
      errorCounts: Object.fromEntries(['consoleErrors', 'pageErrors', 'failedRequests', 'httpErrors', 'captureErrors']
        .map(key => [key, receipt[key].length])),
      anonymousPasswordRevokeExecuted: false, expirySubsetAttachmentCovered: false,
      associatedVersionCollectionAccepted: false, resourceCleanupOnly: true };
  }
  assert.equal(receipt.runtimeComparison?.status ?? receipt.stages?.knowledgeRuntimeComparison?.status, 'PASS');
  if (descriptor.kind === 'product') {
    assert.equal(receipt.status, 'PASS');
    for (const stage of ['create', 'editReload', 'freshSessionReadback', 'archiveActivate', 'deleteRecover']) {
      passStage(receipt, stage);
    }
    assert.equal(receipt.stages.realtimeBusinessDelivery.allSixDeclaredEventsDelivered, true);
    assert.equal(receipt.cleanup.activeArchivedDeletedRemain, 0);
    assert.equal(receipt.cleanup.membershipReadbackEmpty, true);
    return { ...base, cell: descriptor.cell, sixHistoricalBusinessEvents: true,
      historicalMqttDoesNotCloseCurrentHttp: true };
  }
  if (descriptor.kind === 'notifications') {
    assert.equal(receipt.status, 'PASS');
    for (const stage of ['nativeDelivery', 'uiMarkRead', 'freshSessionReadState',
      'unrelatedNotificationReadback']) passStage(receipt, stage);
    assert.equal(receipt.stages.nativeDelivery.count, 6);
    assert.equal(receipt.stages.freshSessionReadState.secondNormalLogin, true);
    assert.equal(receipt.stages.sourceProductReceipt.originalReceiptUnmodified, true);
    assert.equal(receipt.cleanup.remaining, 0);
    assert.equal(receipt.cleanup.sendAuditDeleted, false);
    return { ...base, cell: descriptor.cell, sixHistoricalNotifications: true };
  }
  assert.equal(descriptor.kind, 'message-cleanup');
  assert.equal(receipt.status, 'PASS-EXACT-OWNED-NOTIFICATIONS-CLEANED');
  assert.equal(receipt.cleanup.exactIds.length, 3);
  for (const key of ['allPreflightBeforeDelete', 'receiverAndOwnerBoundToRealAppdata',
    'unrelatedOriginalMessagesUnchanged']) assert.equal(receipt.cleanup[key], true);
  assert.equal(receipt.cleanup.remainingOwned, 0);
  assert.equal(receipt.cleanup.sourceReceiptsModified, false);
  assert.equal(receipt.cleanup.sendAuditDeleted, false);
  return { ...base, exactMessagesCleaned: 3, originalFailuresRemain: true,
    fullDatabaseCleanupAccepted: false };
}

export function inspectHistory(root, descriptor) {
  const bytes = readBounded(root, descriptor.path);
  assert.equal(hash(bytes), descriptor.sha256, 'Pinned historical receipt drift');
  const receipt = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  return { ...descriptor, bytes: bytes.length, hashVerified: true,
    ...inspectHistoricalMetadata(descriptor, receipt) };
}

export function buildAudit({ root = WORKSPACE, verifyPrivateEvidence = false,
  now = new Date().toISOString() } = {}) {
  const inputs = INPUTS.map(relative => {
    const bytes = readBounded(root, relative);
    return { path: relative, bytes: bytes.length, sha256: hash(bytes) };
  });
  const history = HISTORY.map(row => verifyPrivateEvidence ? inspectHistory(root, row)
    : { ...row, hashVerified: false, status: 'PRIVATE_EVIDENCE_NOT_REPLAYED', currentHttpAcceptance: false });
  if (verifyPrivateEvidence) {
    const byId = Object.fromEntries(HISTORY.map(row => [row.id, row]));
    const receipts = Object.fromEntries(['actors', 'objectadmin', 'crossorg', 'product-roles'].map(id =>
      [id, JSON.parse(readBounded(root, byId[id].path))]));
    for (const [key, id] of [['fixtureReportSha256', 'actors'], ['objectAdminReportSha256', 'objectadmin'],
      ['crossOrgReportSha256', 'crossorg']]) {
      assert.equal(receipts['product-roles'][key], byId[id].sha256, 'Role fixture chain drift');
    }
    for (const row of HISTORY) assert.equal(hash(readBounded(root, row.path)), row.sha256);
  }
  for (const input of inputs) assert.equal(hash(readBounded(root, input.path)), input.sha256);
  return {
    contract: 'b01-role-sharing-readonly-gate-v1', observedAt: now,
    checkpointLabel: '2026-11-30', operatorDate: '2026-11-29', operatorTimezone: 'America/Los_Angeles',
    dateNote: '20261130 is the assigned checkpoint label; observedAt records actual execution time.',
    status: 'AUDIT_COMPLETE_B01_CURRENT_HTTP_GATES_OPEN',
    inputBindings: inputs, inputBytesStable: true, history,
    historicalPrivateEvidenceVerified: verifyPrivateEvidence, gates: GATES,
    observations: {
      latestBoundKnowledgeFailure: 'r3: native URL returned; anonymous /plmwiki/ HTTP 404. Password/revoke did not execute; expiry/subset/attachment absent from this spec.',
      shareEntryCandidate: 'Static candidate only; guest disabled, no legal minimal anonymous read contract accepted.',
      scopedAdmin: '2026-11-29 owned rehearsal stops before role/account provisioning; no live scoped-admin or owner-transfer acceptance.',
      fixtureRetention: 'Five native users, product, zero-permission groups and separate root organization retained historically; current existence and final cleanup not rechecked.',
      versionLimit: 'Knowledge 11 protected fields are bounded evidence, not a complete associated-version collection check.',
    },
    currentHttpAcceptance: false, currentRuntimeBytesVerified: false,
    roleMatrixAcceptance: false, anonymousSharingAcceptance: false, fullB01Acceptance: false,
    topLevelRowsClosed: [], boundaries: { networkRequests: 0, dockerCommands: 0,
      sharedServiceWrites: 0, databaseWrites: 0, accountOrRoleWrites: 0 },
  };
}

export function main(argv = process.argv.slice(2)) {
  const { values } = parseArgs({ args: argv, options: {
    'private-evidence': { type: 'boolean', default: false },
    'require-current': { type: 'boolean', default: false },
  }, strict: true, allowPositionals: false });
  const report = buildAudit({ verifyPrivateEvidence: values['private-evidence'] });
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  return { report, exitCode: values['require-current'] && !report.fullB01Acceptance ? 2 : 0 };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exitCode = main().exitCode; }
  catch (error) {
    console.error(JSON.stringify({ status: 'REFUSED_B01_ROLE_SHARING_GATE', type: error.name,
      rawErrorWithheld: true }));
    process.exitCode = 1;
  }
}
