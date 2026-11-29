import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  createBootstrapPlan,
  inspectOwnedScopedAdminBootstrap,
  validateBootstrapEvidence,
  validateBootstrapPlan,
} from '../plan-owned-scoped-admin-bootstrap.mjs';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const artifacts = path.join(workspace, '.artifacts');
const digest = 'a'.repeat(64);
const graphKeys = [
  'organizationDepartment', 'groupOrganization', 'groupDepartment', 'personOrganization',
  'memberPerson', 'memberGroup', 'roleSystem', 'bindingRole', 'bindingPerson',
  'bindingOrganization', 'bindingPersonType', 'enabledPerson', 'enabledRole',
];

function syntheticEvidence() {
  return {
    classpathIndexSha256: digest,
    dependencies: [{ name: 'synthetic-uaa.jar', matches: true, sha256: digest }],
    resources: [{ name: 'liquibase/master.xml', matches: true, sha256: digest }],
    nativeParser: { databaseExecuted: false, changeSets: 1 },
    graph: Object.fromEntries(graphKeys.map(key => [key, true])),
    initialSeed: {
      guardedMarkRan: true,
      credentialSource: 'literal-in-sealed-native-changeset',
      authority: 'ROLE_SUPERADMIN',
      ownerOrScopedAdmin: false,
    },
    passwordChecks: {
      noOpMatchesDeclaredLiteral: true,
      sm3MatchesEncodedLiteral: true,
      wrongPasswordDenied: true,
      noHashPreimageInvented: true,
      loginOrDaoExecuted: false,
    },
    schema: {
      schemaOnly: true,
      roleIsTable: true,
      roleIsView: false,
      hasLegacyIbzRole: false,
      missingTables: [],
      seedColumnChecks: [{ table: 'SYS_PERSON', missing: [] }],
      nativePrimaryKeyChecks: [{ table: 'SYS_ROLE', column: 'ID', retainedPrimaryKey: false }],
      nativeForeignKeys: [{
        baseTable: 'SYS_ROLE_MEMBER', referencedTable: 'SYS_ROLE', referencedColumns: 'ID',
      }],
      directMasterReplayReady: false,
      directReplayBlockers: [{
        code: 'NATIVE_PRIMARY_KEY_ABSENT_FROM_RETAINED_DDL', table: 'SYS_ROLE', column: 'ID',
      }],
      nativeEmptySchema: {
        requiredTablesDeclared: true,
        rolePrimaryKeyDeclared: true,
        roleForeignKeyOrderedBeforeSeed: true,
        databaseExecuted: false,
        offlineMysql: { statementsParsed: 1, failures: [], databaseExecuted: false, preconditionsEvaluated: false },
      },
    },
    allNativePersonSeeds: { count: 1 },
  };
}

test('plan preserves a native bootstrap path and the retained schema blocker without executing', () => {
  const evidence = syntheticEvidence();
  assert.equal(validateBootstrapEvidence(evidence), true);
  const plan = createBootstrapPlan(evidence);
  assert.equal(validateBootstrapPlan(plan), true);
  assert.equal(plan.execute, false);
  assert.equal(plan.scope.accountsCreated, false);
  assert.equal(plan.scope.http, false);
  assert.equal(plan.schemaGate.directMasterReplayReady, false);
  assert.equal(plan.schemaGate.blockers[0].table, 'SYS_ROLE');
  assert.equal(plan.schemaGate.selectedStrategy, 'native-master-on-empty-owned-schema');
  assert.equal(plan.schemaGate.restoreRetainedDdl, false);
  assert.equal(plan.restrictedAdministrationAccepted, false);
  assert.equal(plan.nativeInitialization.properties['spring.liquibase.enabled'], 'true');
  assert.equal(plan.nativeInitialization.properties['spring.datasource.isSyncDBSchema'], 'true');
  assert.equal(plan.source.changelog, 'classpath:liquibase/master.xml');
});

test('partial graphs, altered dependencies, unknown password origins and mixed schema lanes fail closed', () => {
  const mutations = [
    evidence => { delete evidence.graph.bindingPerson; },
    evidence => { evidence.graph.bindingPerson = false; },
    evidence => { delete evidence.graph.bindingPerson; evidence.graph.unrelatedPassingCheck = true; },
    evidence => { evidence.dependencies[0].matches = false; },
    evidence => { evidence.resources[0].matches = false; },
    evidence => { evidence.classpathIndexSha256 = ''; },
    evidence => { evidence.initialSeed.credentialSource = 'invented-password'; },
    evidence => { evidence.initialSeed.ownerOrScopedAdmin = true; },
    evidence => { evidence.passwordChecks.wrongPasswordDenied = false; },
    evidence => { evidence.passwordChecks.loginOrDaoExecuted = true; },
    evidence => { evidence.schema.roleIsView = true; },
    evidence => { evidence.schema.hasLegacyIbzRole = true; },
    evidence => { evidence.schema.missingTables.push('SYS_MEMBER'); },
    evidence => { evidence.schema.seedColumnChecks[0].missing.push('USER_PASSWORD'); },
    evidence => { evidence.schema.directMasterReplayReady = true; },
    evidence => { evidence.schema.nativeForeignKeys = []; },
    evidence => { evidence.schema.nativePrimaryKeyChecks = []; },
    evidence => { evidence.schema.nativeEmptySchema.roleForeignKeyOrderedBeforeSeed = false; },
    evidence => { evidence.schema.nativeEmptySchema.offlineMysql.failures.push({ change: 'synthetic' }); },
    evidence => { evidence.schema.nativeEmptySchema.offlineMysql.preconditionsEvaluated = true; },
    evidence => { evidence.nativeParser.databaseExecuted = true; },
  ];
  for (const mutate of mutations) {
    const evidence = syntheticEvidence();
    mutate(evidence);
    assert.throws(() => createBootstrapPlan(evidence));
  }
});

test('schema constraints can pass only when the native comparison has no remaining mismatch', () => {
  const evidence = syntheticEvidence();
  evidence.schema.nativePrimaryKeyChecks[0].retainedPrimaryKey = true;
  evidence.schema.directMasterReplayReady = true;
  evidence.schema.directReplayBlockers = [];
  const plan = createBootstrapPlan(evidence);
  assert.equal(validateBootstrapPlan(plan), true);
  assert.equal(plan.schemaGate.directMasterReplayReady, true);
  assert.equal(plan.execute, false);
  assert.equal(plan.restrictedAdministrationAccepted, false);
});

test('shared targets, direct seed SQL, connection overrides and execution requests are rejected', () => {
  const mutations = [
    plan => { plan.execute = true; },
    plan => { plan.mode = 'execute'; },
    plan => { plan.bootstrapAuthority = 'organization-owner'; },
    plan => { plan.restrictedAdministrationAccepted = true; },
    plan => { plan.scope.target = 'shared-database'; },
    plan => { plan.scope.database = 'oracle'; },
    plan => { plan.scope.includeUnrelatedSchemas = true; },
    plan => { plan.schemaGate.restoreRetainedDdl = true; },
    plan => { plan.scope.maxMemoryBytes += 1; },
    plan => { plan.scope.maxMemoryBytes = String(plan.scope.maxMemoryBytes); },
    plan => { plan.scope.maxCpuPercent += 1; },
    plan => { plan.scope.maxDiskBytes += 1; },
    plan => { plan.source.includeAllUnmodified = false; },
    plan => { plan.source.changelog = 'a-selected-seed-only.xml'; },
    plan => { plan.nativeInitialization.seedSql = 'INSERT INTO synthetic_identity VALUES (?)'; },
    plan => { plan.nativeInitialization.properties['spring.datasource.url'] = 'jdbc:mysql://external.invalid/fixture'; },
    plan => { plan.nativeInitialization.properties['spring.datasource.defaultSchema'] = 'public'; },
    plan => { plan.nativeInitialization.credentials = 'invented-password'; },
    plan => { plan.nativeInitialization.datasource = 'shared-primary'; },
    plan => { plan.nativeInitialization.login.headers = { personid: 'synthetic-person' }; },
    plan => { plan.rollback.preservePriorReceipts = false; },
    plan => { plan.schemaGate.directMasterReplayReady = true; },
    plan => { plan.startupCommand = 'unreviewed-start'; },
  ];
  for (const field of ['sharedWrites', 'outboundNetwork', 'docker', 'http',
    'accountsCreated', 'rolesCreated', 'processesStarted']) {
    mutations.push(plan => { plan.scope[field] = true; });
  }
  for (const mutate of mutations) {
    const plan = createBootstrapPlan(syntheticEvidence());
    mutate(plan);
    assert.throws(() => validateBootstrapPlan(plan));
  }
});

test('existing evidence directories and paths outside private artifacts are rejected before a JVM starts', () => {
  assert.throws(() => inspectOwnedScopedAdminBootstrap({ output: artifacts }));
  assert.throws(() => inspectOwnedScopedAdminBootstrap({ output: path.join(workspace, 'scoped-admin-bootstrap-plan-invalid') }));
  assert.throws(() => inspectOwnedScopedAdminBootstrap({ output: path.join(artifacts, 'wrong-prefix') }));
});

test('read-only native JVM parses the sealed bootstrap and schema; receipts remain private and retained', () => {
  const output = path.join(artifacts, `scoped-admin-bootstrap-plan-test-${randomUUID()}`);
  const report = inspectOwnedScopedAdminBootstrap({ output });
  assert.equal(report.status, 'PASS-READONLY-NATIVE-BOOTSTRAP-PLAN',
    `Inspect the retained private report: ${path.join(output, 'report.private.json')}`);
  assert.equal(report.servicesStarted, false);
  assert.equal(report.sharedWrites, false);
  assert.equal(report.databaseExecuted, false);
  assert.equal(report.httpExecuted, false);
  assert.equal(report.accountsCreated, false);
  assert.equal(report.rolesCreated, false);
  assert.equal(report.priorReceiptsModified, false);
  assert.equal(report.jvmProbeAttempts, 1);
  assert.equal(report.retainedBinaries.mysqlReceiptMatches, true);
  assert.equal(report.retainedBinaries.redisReceiptMatches, true);
  assert.equal(report.retainedBinaries.servicesStarted, false);
  assert.match(report.inspector.sha256, /^[a-f0-9]{64}$/);
  assert.match(report.inspector.nativeProbeSourceSha256, /^[a-f0-9]{64}$/);
  assert.equal(report.jdkManifest.allMatched, true);
  assert.ok(report.jdkManifest.entries > 400);
  const evidence = JSON.parse(fs.readFileSync(path.join(output, 'native-evidence.private.json')));
  assert.equal(evidence.dependencies.length, 266);
  assert.equal(evidence.resources.length, 20);
  assert.equal(evidence.nativeParser.changeSets, 56);
  assert.equal(evidence.initialSeed.changeSets, 9);
  assert.equal(evidence.initialSeed.personDcOmitted, true);
  assert.equal(evidence.initialSeed.bindingDcOmitted, true);
  assert.equal(evidence.initialSeed.bindingEnabledOmitted, true);
  assert.equal(evidence.allNativePersonSeeds.count, 3);
  assert.equal(evidence.schema.roleMemberEnabledInSnapshot, false);
  assert.equal(evidence.schema.roleReferenceKeyPresent, false);
  assert.equal(evidence.schema.directMasterReplayReady, false);
  assert.equal(evidence.schema.nativePrimaryKeyChecks.length, 8);
  assert.equal(evidence.schema.nativeEmptySchema.roleForeignKeyOrderedBeforeSeed, true);
  assert.ok(evidence.schema.nativeEmptySchema.offlineMysql.statementsParsed > 50);
  assert.deepEqual(evidence.schema.nativeEmptySchema.offlineMysql.failures, []);
  assert.equal(evidence.priorConfig.liquibaseEnabled, 'false');
  assert.equal(evidence.priorConfig.syncSchema, 'false');
  assert.equal(evidence.passwordChecks.sm3MatchesEncodedLiteral, true);
  assert.equal(evidence.passwordChecks.wrongPasswordDenied, true);
  const safe = JSON.stringify(evidence);
  assert.doesNotMatch(safe, /"USER_PASSWORD"\s*:|"MEMBER_UID"\s*:|"UID"\s*:|"loginname"\s*:/);
  assert.equal(fs.statSync(output).mode & 0o777, 0o700);
  assert.equal(fs.statSync(path.join(output, 'native-evidence.private.json')).mode & 0o777, 0o600);
  assert.equal(fs.statSync(path.join(output, 'report.private.json')).mode & 0o777, 0o600);
  assert.equal(validateBootstrapPlan(JSON.parse(fs.readFileSync(path.join(output, 'bootstrap-plan.private.json')))), true);
  assert.throws(() => inspectOwnedScopedAdminBootstrap({ output }), /existing receipts/);
});
