#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { appViewThemeSourceFacts } from './probe-existing-plm-app-view-themes.mjs';
import { readOwnedModelingConfigPolicy } from './owned-modeling-config-policy.mjs';

const workspaceDefault = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const sourcePaths = Object.freeze({
  appViewThemeAccess:
    'ibiz-service-hub/libs/ibiz-cloud-saas-extension/src/main/java/'
    + 'net/ibizsys/central/cloud/saas/extension/runtime/dataentity/security/'
    + 'DataEntityAccessManager.java',
  appViewThemeEntity:
    'ibiz-service-hub/libs/ibiz-cloud-saas-extension/src/main/resources/sysmodel/saas-extension/'
    + 'PSMODULES/AppPersonalization/PSDATAENTITIES/app_view_theme.json',
  appViewThemeSystemRead:
    'ibiz-service-hub/libs/ibiz-cloud-saas-extension/src/main/resources/sysmodel/saas-extension/'
    + 'PSMODULES/AppPersonalization/PSDATAENTITIES/app_view_theme/PSDEUSERROLES/SystemRead.json',
  appViewThemeCurUser:
    'ibiz-service-hub/libs/ibiz-cloud-saas-extension/src/main/resources/sysmodel/saas-extension/'
    + 'PSMODULES/AppPersonalization/PSDATAENTITIES/app_view_theme/PSDEUSERROLES/CurUser.json',
  appViewThemeAdmin:
    'ibiz-service-hub/libs/ibiz-cloud-saas-extension/src/main/resources/sysmodel/saas-extension/'
    + 'PSMODULES/AppPersonalization/PSDATAENTITIES/app_view_theme/PSDEUSERROLES/ALL.json',
  appViewThemeCloudUser:
    'ibiz-service-hub/libs/ibiz-cloud-saas-extension/src/main/resources/sysmodel/saas-extension/'
    + 'PSSYSUSERROLES/cloud_user.json',
  appViewThemeCloudAdmin:
    'ibiz-service-hub/libs/ibiz-cloud-saas-extension/src/main/resources/sysmodel/saas-extension/'
    + 'PSSYSUSERROLES/cloud_admin.json',
  psSysSFPubEntity:
    'vendor-upstream/ibizmodeling-standard/modelapi-core/src/main/resources/model/'
    + 'net/ibizsys/modeling/PSMODULES/SysDesign/PSDATAENTITIES/PSSysSFPub.json',
  psSysSFPubQuery:
    'vendor-upstream/ibizmodeling-standard/modelapi-core/src/main/resources/model/'
    + 'net/ibizsys/modeling/PSMODULES/SysDesign/PSDATAENTITIES/PSSysSFPub/'
    + 'PSDEDATAQUERIES/CurSys2/PSDEDQCODES/MYSQL5.json',
  psModelAccessManager:
    'ibiz-service-hub/libs/ibiz-modeling-core/src/main/java/net/ibizsys/modeling/core/'
    + 'dataentity/security/PSModelDEAccessManager.java',
});

const receiptBindings = Object.freeze([
  {
    path: 'scripts/records/aibiz-real-acceptance-20261124.json',
    sha256: 'f1622107cd53dd6b590a4aa481abf659dbb00aacd345b0ba61c721beaa3b037a',
    meaning: 'published bounded role and AppViewTheme receipts; source record is retained as historical evidence',
  },
  {
    path: 'scripts/docs/VIEW-THEMES-ACCEPTANCE-20261123.md',
    sha256: '43240ddb4a43b595faa1e95237ea720b421ceaad66bc50651f03beac042efa4c',
    meaning: 'AppViewTheme source and GUI boundary narrative; not a current role acceptance by itself',
  },
  {
    path: 'scripts/docs/MODELDESIGN-REGISTRY-20261111.md',
    sha256: '77ccb5c48ed3d5034fdda22f162d7d557ba162118735efafd33762292e6de43a',
    meaning: 'PSSysSFPub registry receipt narrative; native editor CRUD and complete permissions remain open',
  },
  {
    path: 'scripts/records/m02-m03-native-config-20261129.json',
    sha256: 'caa5059bc13bba3132dc192e66a9ccc8d573b35f8502667f08c569e59c4578b8',
    meaning: 'current source-bound native configuration diagnosis; executable and permission acceptance remain blocked',
  },
]);

function readFile(root, relative) {
  const bytes = fs.readFileSync(path.join(root, relative));
  return { bytes, sha256: sha256(bytes), path: relative };
}

function jsonFile(root, relative) {
  return JSON.parse(readFile(root, relative).bytes);
}

function hasAll(text, fragments) {
  return fragments.every(fragment => text.includes(fragment));
}

function assertNoSecrets(value) {
  assert.doesNotMatch(JSON.stringify(value), /Bearer\s|password|MYSQL_PWD|secretkey|accesskey/i);
}

export function inspectAppViewThemePolicy(root = workspaceDefault, { facts } = {}) {
  const source = readFile(root, sourcePaths.appViewThemeAccess);
  const entity = jsonFile(root, sourcePaths.appViewThemeEntity);
  const systemRead = jsonFile(root, sourcePaths.appViewThemeSystemRead);
  const curUser = jsonFile(root, sourcePaths.appViewThemeCurUser);
  const all = jsonFile(root, sourcePaths.appViewThemeAdmin);
  const cloudUser = jsonFile(root, sourcePaths.appViewThemeCloudUser);
  const cloudAdmin = jsonFile(root, sourcePaths.appViewThemeCloudAdmin);
  const sourceText = source.bytes.toString('utf8');
  const sourceFacts = facts ?? appViewThemeSourceFacts(root);

  assert.equal(entity.name, 'APP_VIEW_THEME');
  assert.equal(systemRead.roleTag, 'SystemRead');
  assert.equal(systemRead.defaultMode, true);
  assert.deepEqual(systemRead.getPSDEDataSet, { modelref: true, id: 'cur_system' });
  assert.deepEqual(systemRead.getPSDEUserRoleOPPrivs.map(item => item.dataAccessAction), ['READ']);
  assert.equal(curUser.roleTag, 'CurUser');
  assert.deepEqual(curUser.getPSDEDataSet, { modelref: true, id: 'cur_user' });
  assert.deepEqual(curUser.getPSDEUserRoleOPPrivs.map(item => item.dataAccessAction).sort(),
    ['CREATE', 'DELETE', 'READ', 'UPDATE']);
  assert.equal(all.allData, true);
  assert.deepEqual(all.getPSDEUserRoleOPPrivs.map(item => item.dataAccessAction).sort(),
    ['CREATE', 'DELETE', 'READ', 'UPDATE']);
  assert.ok(cloudUser.getPSSysUserRoleDatas.some(item =>
    item.getPSDEUserRole?.path?.endsWith('/PSDEUSERROLES/CurUser.json')));
  assert.ok(cloudAdmin.getPSSysUserRoleDatas.some(item =>
    item.getPSDEUserRole?.path?.endsWith('/PSDEUSERROLES/ALL.json')));

  assert.ok(hasAll(sourceText, [
    'if (!(user instanceof IEmployeeContext) || user.isAnonymoususer())',
    'String userId = employee.getUserid();',
    'String systemId = employee.getDcsystemid();',
    'if (DataAccessActions.READ.equals(action)) {',
    'boolean administrator = employee.isSystemadmin() || employee.isSuperuser();',
    'if (input.get("system_tag") != null && !Objects.equals(systemId, input.get("system_tag")))',
    'return owner == null || "PERSONAL".equals(owner) || (administrator && "SYSTEM".equals(owner));',
    'if (!Objects.equals(systemId, stored.get("system_tag")))',
    '|| !"PERSONAL".equals(stored.get("owner_type"))',
    'if (!administrator && !Objects.equals(owner, stored.get("owner_type")))',
  ]));
  assert.doesNotMatch(sourceText, /isOrganizationAdmin|organizationAdmin|organization_id|srforgid/);

  return {
    contract: 'f06-app-view-theme-policy-source-v1',
    entity: 'APP_VIEW_THEME',
    storage: sourceFacts.storage,
    scope: sourceFacts.scope,
    roleBindings: {
      systemRead: { dataset: 'cur_system', actions: ['READ'], allData: false },
      personal: { dataset: 'cur_user', actions: ['READ', 'CREATE', 'UPDATE', 'DELETE'], allData: false },
      administrator: { dataset: null, actions: ['READ', 'CREATE', 'UPDATE', 'DELETE'], allData: true },
    },
    writeGuard: {
      authenticatedEmployeeRequired: true,
      systemAndUserContextRequired: true,
      personalCreateDefault: true,
      systemCreate: 'systemadmin-or-superuser-only',
      systemUpdate: 'systemadmin-or-superuser-only',
      systemDelete: 'systemadmin-or-superuser-only',
      foreignSystemTagRejected: true,
      personalOwnerRequiredForNonAdministrator: true,
      immutableFields: ['id', 'create_man', 'system_tag'],
      organizationAdminBranchObserved: false,
    },
    sourceInputs: [
      source,
      ...[
        sourcePaths.appViewThemeEntity, sourcePaths.appViewThemeSystemRead,
        sourcePaths.appViewThemeCurUser, sourcePaths.appViewThemeAdmin,
        sourcePaths.appViewThemeCloudUser, sourcePaths.appViewThemeCloudAdmin,
      ].map(relative => readFile(root, relative)),
    ],
  };
}

export function inspectPSysSFPubPolicy(root = workspaceDefault) {
  const entityFile = readFile(root, sourcePaths.psSysSFPubEntity);
  const queryFile = readFile(root, sourcePaths.psSysSFPubQuery);
  const accessFile = readFile(root, sourcePaths.psModelAccessManager);
  const entity = JSON.parse(entityFile.bytes);
  const query = JSON.parse(queryFile.bytes);
  const access = accessFile.bytes.toString('utf8');
  const actions = Object.fromEntries(entity.getAllPSDEActions.map(action =>
    [action.name, { dataAccessAction: action.dataAccessAction, actionMode: action.actionMode }]));
  assert.equal(actions.Create.dataAccessAction, 'CREATE');
  assert.equal(actions.Update.dataAccessAction, 'UPDATE');
  assert.equal(actions.Remove.dataAccessAction, 'DELETE');
  assert.equal(actions.Get.dataAccessAction, 'READ');
  assert.equal(query.getPSDEDataQueryCodeConds[0].customCond,
    '( t1.`PSSYSTEMID` = #{ctx.datacontext.pssystemid}  AND  t1.`PPSSYSSFPUBID` IS NULL )');
  assert.ok(access.includes('if ("READ".equals(accessAction) && (systemUser.getAccMode() & 1) == 1)'));
  assert.ok(access.includes('&& (systemUser.getAccMode() & 2) == 2)'));
  assert.ok(access.includes('return systemUser.isAdminMode();'));
  return {
    contract: 'f06-pssyssfpub-policy-source-v1',
    entity: 'PSSysSFPub',
    table: entity.tableName,
    systemScopedRead: true,
    parentPublicationExcluded: true,
    actions,
    accessMode: {
      readBit: 1, writeBit: 2, adminModeFallback: true, organizationAdminBranchObserved: false,
    },
    sourceInputs: [entityFile, queryFile, accessFile],
  };
}

export function evaluateF06Gates({ appViewTheme, psSysSFPub, receipts = receiptBindings } = {}) {
  assert.ok(appViewTheme?.contract?.startsWith('f06-app-view-theme-policy-source-'));
  assert.ok(psSysSFPub?.contract?.startsWith('f06-pssyssfpub-policy-source-'));
  const receiptPaths = receipts.map(item => item.path);
  return {
    systemWriteGuard: {
      status: 'source-and-role-bound',
      accepted: true,
      evidence: ['AppViewTheme access manager', 'SystemRead role', 'native-view-theme-real-role-matrix-v1 receipt'],
    },
    personalGroupSharing: {
      status: 'personal-isolation-observed-system-sharing-observed',
      accepted: true,
      rule: 'PERSONAL rows require current creator and SYSTEM_TAG; SYSTEM rows are read-only to non-administrators',
      evidence: ['cur_user and cur_system datasets', '66-check AppViewTheme role matrix receipt'],
    },
    organizationAdmin: {
      status: 'OPEN',
      accepted: false,
      reason: 'Current source grants SYSTEM writes only to isSystemadmin/isSuperuser; no organization-admin branch is observed.',
    },
    revocation: {
      status: 'OPEN',
      accepted: false,
      reason: 'Existing role receipt covers same-token owner-type promotion denial, not role removal, fresh login, cache invalidation, or old-session revocation.',
    },
    crossTenant: {
      status: 'PARTIAL',
      accepted: false,
      reason: 'AppViewTheme rejects a mismatched system_tag; organization-level cross-tenant isolation and PSSysSFPub root authorization still lack current end-to-end evidence.',
    },
    physicalSideEffects: {
      status: 'OPEN',
      accepted: false,
      reason: 'This audit performs no HTTP or SQL writes. PSSysSFPub create/update/remove hooks can synchronize related rows, so denied-write no-side-effect evidence is required.',
    },
    pssysSFPub: {
      status: 'SOURCE_ONLY',
      accepted: false,
      reason: 'CurSys2 is system-root scoped and CRUD declarations are present, but native non-empty rows, write rejection, revocation, and physical side effects are not re-executed here.',
    },
    receiptPaths,
  };
}

export function auditF06ConfigPolicy({ root = workspaceDefault, facts, receipts = receiptBindings } = {}) {
  root = path.resolve(root);
  const appViewTheme = inspectAppViewThemePolicy(root, { facts });
  const psSysSFPub = inspectPSysSFPubPolicy(root);
  const modelingConfig = readOwnedModelingConfigPolicy({
    read: relative => fs.readFileSync(path.join(root, relative)),
  });
  const gates = evaluateF06Gates({ appViewTheme, psSysSFPub, receipts });
  const sourceInputs = [
    ...appViewTheme.sourceInputs, ...psSysSFPub.sourceInputs,
    ...modelingConfig.inputs.map(item => ({ ...item, bytes: undefined })),
  ];
  const report = {
    contract: 'f06-config-policy-audit-v1',
    checkpointDate: '2026-11-30',
    status: 'PARTIAL_READONLY_SOURCE_AND_RECEIPT_AUDIT',
    task: 'F06',
    execution: {
      httpRequests: 0,
      sqlWrites: 0,
      sqlReads: 0,
      dockerOperations: 0,
      sharedServicesChanged: false,
      businessRecordsCreated: false,
      privateCredentialsRead: false,
    },
    manualRequirements: {
      separatePersonalAndSystemScopes: true,
      organizationOwnerAndDelegatedAdminMustBeDistinct: true,
      roleRemovalAndFreshSessionReadback: true,
      crossTenantAndPhysicalSideEffectChecks: true,
    },
    sourceObservations: { appViewTheme, psSysSFPub, modelingConfig },
    gates,
    receipts: receipts.map(item => ({ ...item })),
    sourceInputCount: sourceInputs.length,
    sourceInputs: sourceInputs.map(item => ({ path: item.path, sha256: item.sha256 })),
    verification: {
      sourceContractChecks: true,
      currentRuntimeLoadedBytesVerified: false,
      currentNativeHttpReplayed: false,
      currentPersistenceReadback: false,
      multiRoleFreshSessionAcceptance: false,
    },
    remaining: [
      'Run current-version organization owner, delegated organization admin, object admin, member, readonly, nonmember, cross-organization and anonymous role matrix.',
      'Remove the relevant grant, retry with the old session and a fresh login, and prove cache/revocation behavior.',
      'Exercise PSSysSFPub native create/update/remove denial and verify no related-row or version side effects.',
      'Bind the receipt to the loaded runtime archive/model bytes before treating source policy as deployed policy.',
    ],
  };
  assertNoSecrets(report);
  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ strict: true, options: { root: { type: 'string' } } });
  try {
    const report = auditF06ConfigPolicy({ root: values.root ?? workspaceDefault });
    console.log(JSON.stringify({
      contract: report.contract,
      status: report.status,
      gates: Object.fromEntries(Object.entries(report.gates).map(([key, value]) =>
        [key, value.status])),
      sourceInputCount: report.sourceInputCount,
      httpRequests: report.execution.httpRequests,
    }));
  } catch (error) {
    console.error(JSON.stringify({ status: 'REFUSED_READONLY_AUDIT', type: error.name,
      message: error.message }));
    process.exitCode = 1;
  }
}
