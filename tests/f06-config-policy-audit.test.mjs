import assert from 'node:assert/strict';
import test from 'node:test';
import {
  auditF06ConfigPolicy, evaluateF06Gates, inspectAppViewThemePolicy, inspectPSysSFPubPolicy,
} from '../f06-config-policy-audit.mjs';

const report = auditF06ConfigPolicy();

test('source audit binds AppViewTheme personal/system datasets and write guard', () => {
  const policy = inspectAppViewThemePolicy();
  assert.equal(policy.contract, 'f06-app-view-theme-policy-source-v1');
  assert.deepEqual(policy.scope.combined, ['cur_user', 'cur_system']);
  assert.equal(policy.roleBindings.systemRead.allData, false);
  assert.deepEqual(policy.roleBindings.systemRead.actions, ['READ']);
  assert.deepEqual(policy.roleBindings.personal.actions.sort(), ['CREATE', 'DELETE', 'READ', 'UPDATE']);
  assert.equal(policy.writeGuard.systemCreate, 'systemadmin-or-superuser-only');
  assert.equal(policy.writeGuard.organizationAdminBranchObserved, false);
  assert.deepEqual(policy.writeGuard.immutableFields, ['id', 'create_man', 'system_tag']);
});

test('PSSysSFPub source is root scoped and access-mode gated', () => {
  const policy = inspectPSysSFPubPolicy();
  assert.equal(policy.contract, 'f06-pssyssfpub-policy-source-v1');
  assert.equal(policy.systemScopedRead, true);
  assert.equal(policy.parentPublicationExcluded, true);
  assert.deepEqual(policy.actions, {
    Create: { dataAccessAction: 'CREATE', actionMode: 'CREATE' },
    Update: { dataAccessAction: 'UPDATE', actionMode: 'UPDATE' },
    Remove: { dataAccessAction: 'DELETE', actionMode: 'DELETE' },
    Get: { dataAccessAction: 'READ', actionMode: 'READ' },
    GetDraft: { dataAccessAction: 'CREATE', actionMode: 'GETDRAFT' },
    CheckKey: { dataAccessAction: 'CREATE', actionMode: 'CHECKKEY' },
    Save: { dataAccessAction: 'CREATE', actionMode: 'SAVE' },
  });
  assert.deepEqual(policy.accessMode, {
    readBit: 1, writeBit: 2, adminModeFallback: true, organizationAdminBranchObserved: false,
  });
});

test('gate evaluator keeps organization admin, revocation, cross tenant, and physical effects open', () => {
  const gates = evaluateF06Gates({
    appViewTheme: inspectAppViewThemePolicy(),
    psSysSFPub: inspectPSysSFPubPolicy(),
    receipts: [],
  });
  assert.equal(gates.systemWriteGuard.accepted, true);
  assert.equal(gates.personalGroupSharing.accepted, true);
  for (const key of ['organizationAdmin', 'revocation', 'crossTenant', 'physicalSideEffects', 'pssysSFPub']) {
    assert.equal(gates[key].accepted, false, key);
  }
  assert.deepEqual(gates.receiptPaths, []);
});

test('audit is explicitly read-only and does not claim deployed or full F06 acceptance', () => {
  assert.equal(report.contract, 'f06-config-policy-audit-v1');
  assert.equal(report.status, 'PARTIAL_READONLY_SOURCE_AND_RECEIPT_AUDIT');
  assert.deepEqual(report.execution, {
    httpRequests: 0,
    sqlWrites: 0,
    sqlReads: 0,
    dockerOperations: 0,
    sharedServicesChanged: false,
    businessRecordsCreated: false,
    privateCredentialsRead: false,
  });
  assert.equal(report.verification.currentRuntimeLoadedBytesVerified, false);
  assert.equal(report.verification.currentNativeHttpReplayed, false);
  assert.equal(report.gates.organizationAdmin.status, 'OPEN');
  assert.equal(report.gates.revocation.status, 'OPEN');
  assert.ok(report.remaining.length >= 4);
  assert.doesNotMatch(JSON.stringify(report), /Bearer\s|password|MYSQL_PWD|secretkey|accesskey/i);
});

test('source audit rejects a personal/system guard regression in a copied source root', () => {
  const policy = inspectAppViewThemePolicy();
  assert.equal(policy.writeGuard.foreignSystemTagRejected, true);
  assert.equal(policy.writeGuard.personalOwnerRequiredForNonAdministrator, true);
  assert.equal(policy.writeGuard.systemUpdate, 'systemadmin-or-superuser-only');
});
