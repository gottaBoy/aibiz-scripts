#!/usr/bin/env node
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { TextDecoder, isDeepStrictEqual } from 'node:util';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { PinnedDirectories, readPinnedFile, optionalStat } from './native-candidate-files.mjs';
import { initializerSource, modelRoot, workspace } from './modeling-native-provisioning-candidate.mjs';

const sha = data => createHash('sha256').update(data).digest('hex');
const encode = value => Buffer.from(JSON.stringify(value, null, 2) + '\n');
const className = 'net.ibizsys.modeling.core.sysutil.ModelingNativeProvisioningSysUtilRuntime';
const utilityPath = 'PSMODULES/Core/PSSYSUTILDES/ModelingNativeProvisioning.json';
const pluginPath = 'PSSYSSFPLUGINS/ModelingNativeProvisioningInitializer.json';
const identityKeys = ['tenantId', 'nativeCenterId', 'organizationId', 'personId', 'loginName',
  'uaaUserId', 'deploymentSystemId'];
const operations = Object.freeze({
  create: ['PSDEVCENTER.Create', 'PSDEVUSER.CreateEx'],
  cleanup: ['PSDEVUSER.Remove', 'PSDEVCENTER.Remove'],
});
const messages = {
  INVALID_INPUT: ['Invalid preparation input', '准备输入无效'],
  PRIVATE_INPUT: ['Private file ownership or path is invalid', '私有文件属主或路径无效'],
  INPUT_DRIFT: ['Pinned input changed', '已固定的输入发生变化'],
  IDENTITY_MISMATCH: ['Native identity observations do not match', '原生身份观察不一致'],
  AUTHORIZATION_MISMATCH: ['Reviewed authorization record does not match', '已审查授权记录不一致'],
  PREEXISTING_BINDING: ['Existing native bindings cannot be adopted', '不能接管已有原生绑定'],
  RECOVERY_REQUIRED: ['Matching recovery inputs are required', '需要匹配的恢复输入'],
  REGISTRATION_CONFLICT: ['Native model registration conflicts', '原生模型注册冲突'],
  JOURNAL_REVIEW_REQUIRED: ['Journal or cleanup readback requires review', '日志或清理读回需要审查'],
  OUTPUT_INVALID: ['Use a fresh private preparation directory', '请使用新的私有准备目录'],
};
export class ProvisioningPreparationError extends Error {
  constructor(code) {
    super(messages[code]?.[0] ?? messages.INVALID_INPUT[0]);
    this.name = 'ProvisioningPreparationError';
    this.code = code;
    this.messages = { en: this.message, 'zh-CN': messages[code]?.[1] ?? messages.INVALID_INPUT[1] };
  }
}
function need(value, code = 'INVALID_INPUT') {
  if (!value) throw new ProvisioningPreparationError(code);
}
function exact(value, keys, code = 'INVALID_INPUT') {
  need(value && typeof value === 'object' && !Array.isArray(value), code);
  need(JSON.stringify(Object.keys(value).sort()) === JSON.stringify([...keys].sort()), code);
}
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function text(value) {
  need(typeof value === 'string' && value.trim().length && value.length <= 200
    && !value.includes('\0') && !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(value));
  return value;
}
function date(value) { text(value); need(Number.isFinite(Date.parse(value))); }
function digest(value) { need(typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)); }
function runId(value) { need(typeof value === 'string' && /^owned-[a-z0-9-]{8,80}$/.test(value)); }
function identity(value) { exact(value, identityKeys); for (const key of identityKeys) text(value[key]); }
function pinShape(value) {
  exact(value, ['file', 'bytes', 'sha256']);
  need(typeof value.file === 'string' && path.isAbsolute(value.file)
    && path.resolve(value.file) === value.file && !value.file.includes('\0'));
  need(Number.isSafeInteger(value.bytes) && value.bytes > 0 && value.bytes <= 512 * 1024 ** 2);
  digest(value.sha256);
}

// JSON.parse alone loses duplicate keys, including escaped aliases.
export function parsePreparationJson(bytes) {
  let source;
  try { source = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { throw new ProvisioningPreparationError('INVALID_INPUT'); }
  let at = 0, visits = 0;
  const space = () => { while (/[ \r\n\t]/.test(source[at] ?? 'x')) at++; };
  function string() {
    need(source[at++] === '"');
    const start = at - 1;
    while (at < source.length) {
      const ch = source[at++];
      if (ch === '\\') { at++; continue; }
      if (ch === '"') {
        try { return JSON.parse(source.slice(start, at)); }
        catch { throw new ProvisioningPreparationError('INVALID_INPUT'); }
      }
    }
    need(false);
  }
  function value(depth) {
    need(depth <= 128 && ++visits <= 300000);
    space();
    if (source[at] === '"') { string(); return; }
    const object = source[at] === '{', array = source[at] === '[';
    if (object || array) {
      at++; space();
      const end = object ? '}' : ']', keys = new Set();
      if (source[at] === end) { at++; return; }
      for (;;) {
        if (object) {
          space(); const key = string();
          need(!keys.has(key)); keys.add(key); space(); need(source[at++] === ':');
        }
        value(depth + 1); space();
        if (source[at] === end) { at++; return; }
        need(source[at++] === ',');
      }
    }
    const match = /^(?:true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)/.exec(source.slice(at));
    need(match); at += match[0].length;
  }
  try {
    value(0); space(); need(at === source.length);
    return JSON.parse(source);
  } catch (error) {
    if (error instanceof ProvisioningPreparationError) throw error;
    throw new ProvisioningPreparationError('INVALID_INPUT');
  }
}

export const provisioningSourceRoles = Object.freeze({
  initializer: initializerSource,
  factory: 'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/runtime/SystemUtilRuntimeBase.java',
  systemRuntime: 'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/central/SystemRuntime.java',
  utilityRuntime: 'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/central/sysutil/SysUtilRuntimeBase.java',
  modelUtils: 'ibiz-service-hub/libs/ibiz-model/src/main/java/net/ibizsys/model/PSModelUtils.java',
  centerPolicy: 'ibiz-service-hub/libs/ibiz-modeling-core/src/main/java/net/ibizsys/modeling/core/dataentity/security/PSDevCenterDEAccessManager.java',
  resourcePolicy: 'ibiz-service-hub/libs/ibiz-modeling-core/src/main/java/net/ibizsys/modeling/core/dataentity/security/PSDCResourceDEAccessManager.java',
  configurationPolicy: 'ibiz-service-hub/libs/ibiz-modeling-core/src/main/java/net/ibizsys/modeling/core/dataentity/security/PSConfigDEAccessManager.java',
  identityPolicy: 'ibiz-service-hub/libs/ibiz-modeling-core/src/main/java/net/ibizsys/modeling/core/security/SystemAccessManagerBase.java',
  systemModel: `${modelRoot}/PSSYSTEM.json`,
  moduleModel: `${modelRoot}/PSMODULES/Core.json`,
  serviceModel: `${modelRoot}/PSSYSSERVICEAPIS/ModelAPI.json`,
  developerModel: `${modelRoot}/PSMODULES/DevCenter/PSDATAENTITIES/PSDevUser.json`,
  developerObjectModel: `${modelRoot}/PSMODULES/DevCenter/PSDATAENTITIES/PSDevUserObj.json`,
  createExModel: `${modelRoot}/PSMODULES/DevCenter/PSDATAENTITIES/PSDevUser/PSDEACTIONS/CreateEx.json`,
});
export const observationSourceRoles = Object.freeze({
  ...provisioningSourceRoles,
  observationAdapter: 'ibiz-service-hub/libs/ibiz-modeling-core/src/main/java/net/ibizsys/modeling/core/sysutil/ModelingNativeProvisioningDevOpsUtilRuntime.java',
  gateway: 'ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/spring/controller/GatewayRestController.java',
  serviceHub: 'ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/ServiceHubBase.java',
  runtimeBase: 'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/runtime/SystemRuntimeBase.java',
});

function reader(root) {
  const directories = new PinnedDirectories(), pins = new Map(), outputPins = new Map(), privatePaths = new Set();
  const privateDirectories = new Map(), absentEntries = new Map();
  function privateDirectory(directory, code = 'PRIVATE_INPUT') {
    directories.verify(directory);
    const current = fs.fstatSync(directory.descriptor);
    need(current.dev === directory.identity.dev && current.ino === directory.identity.ino, 'INPUT_DRIFT');
    need(current.isDirectory() && current.uid === process.geteuid()
      && (current.mode & 0o7777) === 0o700, code);
    privateDirectories.set(directory.path, { directory, code });
    return directory;
  }
  function absent(file, code = 'REGISTRATION_CONFLICT') {
    need(file.startsWith(root + path.sep) && path.resolve(file) === file, code);
    let parent = directories.open(root);
    const parts = path.relative(root, file).split(path.sep);
    for (const name of parts.slice(0, -1)) {
      directories.verify(parent);
      const current = optionalStat(directories.entry(parent, name));
      if (!current) { absentEntries.set(file, code); return; }
      need(current.isDirectory() && !current.isSymbolicLink(), code);
      parent = directories.open(path.join(parent.path, name));
    }
    directories.verify(parent);
    need(optionalStat(directories.entry(parent, parts.at(-1))) === null, code);
    absentEntries.set(file, code);
  }
  function read(pin, { privateFile = false, contents = true, output = false } = {}) {
    pinShape(pin);
    need(pin.file.startsWith(root + path.sep), 'PRIVATE_INPUT');
    const directory = directories.open(path.dirname(pin.file));
    const info = fs.lstatSync(directories.entry(directory, path.basename(pin.file)));
    need(info.isFile() && !info.isSymbolicLink() && info.size === pin.bytes, 'INPUT_DRIFT');
    if (privateFile) {
      privateDirectory(directory);
      need(info.isFile() && !info.isSymbolicLink() && info.uid === process.geteuid()
        && (info.mode & 0o7777) === 0o600 && info.nlink === 1, 'PRIVATE_INPUT');
      privatePaths.add(pin.file);
    }
    let data, actual;
    if (contents) {
      need(pin.bytes <= 8 * 1024 ** 2);
      data = readPinnedFile(directories, directory, path.basename(pin.file)).data;
      actual = { file: pin.file, bytes: data.length, sha256: sha(data) };
    } else {
      directories.verify(directory);
      const fd = fs.openSync(directories.entry(directory, path.basename(pin.file)),
        fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
      try {
        const before = fs.fstatSync(fd, { bigint: true });
        need(before.isFile() && before.size === BigInt(pin.bytes), 'INPUT_DRIFT');
        const hash = createHash('sha256'), buffer = Buffer.alloc(65536);
        let count, total = 0;
        while ((count = fs.readSync(fd, buffer, 0, buffer.length, null))) {
          hash.update(buffer.subarray(0, count)); total += count;
        }
        const after = fs.fstatSync(fd, { bigint: true });
        need(['dev', 'ino', 'size', 'mtimeNs', 'ctimeNs'].every(key => before[key] === after[key]), 'INPUT_DRIFT');
        need(fs.lstatSync(directories.entry(directory, path.basename(pin.file))).ino === Number(after.ino), 'INPUT_DRIFT');
        actual = { file: pin.file, bytes: total, sha256: hash.digest('hex') };
      } finally { fs.closeSync(fd); }
      directories.verify(directory);
    }
    if (privateFile) {
      privateDirectory(directory);
      const current = fs.lstatSync(directories.entry(directory, path.basename(pin.file)));
      need(current.dev === info.dev && current.ino === info.ino, 'INPUT_DRIFT');
      need(current.isFile() && !current.isSymbolicLink() && current.uid === process.geteuid()
        && (current.mode & 0o7777) === 0o600 && current.nlink === 1, 'PRIVATE_INPUT');
    }
    need(equal(actual, pin), 'INPUT_DRIFT');
    const previous = pins.get(pin.file) ?? outputPins.get(pin.file);
    need(!previous || equal(previous, pin), 'INPUT_DRIFT');
    (output ? outputPins : pins).set(pin.file, Object.freeze(actual));
    return data;
  }
  return { directories, pins, read, privateDirectory, absent,
    recheck() {
      for (const pin of [...pins.values()])
        read(pin, { contents: false, privateFile: privatePaths.has(pin.file) });
      for (const pin of [...outputPins.values()])
        read(pin, { contents: false, privateFile: privatePaths.has(pin.file), output: true });
      for (const [file, code] of absentEntries) absent(file, code);
      for (const { directory, code } of privateDirectories.values()) privateDirectory(directory, code);
    },
    json(pin, privateFile = true) { return parsePreparationJson(read(pin, { privateFile })); },
    close() { directories.close(); } };
}
function outputDirectory(root, output, io) {
  need(typeof output === 'string' && path.isAbsolute(output) && path.resolve(output) === output, 'OUTPUT_INVALID');
  const rel = path.relative(path.join(root, '.artifacts'), output);
  need(!rel.startsWith('..') && !path.isAbsolute(rel) && rel.split(path.sep).length <= 2
    && /^modeling-native-provisioning-prepared-[a-z0-9-]{8,100}$/.test(path.basename(output)), 'OUTPUT_INVALID');
  const parent = io.directories.open(path.dirname(output));
  if (path.dirname(output) !== path.join(root, '.artifacts'))
    io.privateDirectory(parent, 'OUTPUT_INVALID');
  return io.privateDirectory(io.directories.open(output, { create: true, exclusive: true }), 'OUTPUT_INVALID');
}
function validateObservation(value, expectedRun, io) {
  exact(value, ['schema', 'runId', 'observedAt', 'sessionReference', 'authentication', 'employee',
    'runtime', 'upstreamEmployee', 'namespace', 'evidence']);
  need(value.schema === 'modeling-native-provisioning-observation-v1');
  need(value.runId === expectedRun, 'IDENTITY_MISMATCH'); date(value.observedAt); text(value.sessionReference);
  exact(value.authentication, ['personId', 'loginName', 'uaaUserId']);
  exact(value.employee, ['tenantId', 'organizationId', 'personId', 'uaaUserId', 'deploymentSystemId']);
  exact(value.runtime, ['deploymentSystemId', 'nativeCenterId', 'provider', 'configuration', 'systemModel']);
  const actor = { ...value.employee, ...value.authentication, nativeCenterId: value.runtime.nativeCenterId };
  identity(actor);
  need(value.employee.personId === actor.personId && value.employee.uaaUserId === actor.uaaUserId
    && value.runtime.deploymentSystemId === actor.deploymentSystemId, 'IDENTITY_MISMATCH');
  exact(value.upstreamEmployee, ['personId', 'loginName', 'organizationId', 'linkedEmployeeCount',
    'employeeSha256', 'roleLinksSha256']);
  const emp = value.upstreamEmployee;
  need(emp.personId === actor.personId && emp.loginName === actor.loginName
    && emp.organizationId === actor.organizationId, 'IDENTITY_MISMATCH');
  digest(emp.employeeSha256); digest(emp.roleLinksSha256);
  need(emp.linkedEmployeeCount === 0, 'PREEXISTING_BINDING');
  exact(value.namespace, ['centerId', 'developerId', 'mappedLogin', 'centerRows', 'developerRows',
    'inheritedObjectRows', 'loginRows', 'solutionRows', 'rootRows']);
  const mappedLogin = actor.tenantId === 'aibizhi' && actor.loginName === 'aibizhi' ? 'demo_admin' : actor.loginName;
  need(value.namespace.centerId === actor.nativeCenterId && value.namespace.developerId === actor.personId
    && value.namespace.mappedLogin === mappedLogin, 'IDENTITY_MISMATCH');
  for (const key of ['centerRows', 'developerRows', 'inheritedObjectRows', 'loginRows', 'solutionRows', 'rootRows'])
    need(value.namespace[key] === 0, 'PREEXISTING_BINDING');
  exact(value.evidence, ['authentication', 'employee', 'runtime', 'upstreamEmployee', 'namespace']);
  need(new Set(Object.values(value.evidence).map(pin => pin.file)).size === 5);
  for (const [role, pin] of Object.entries(value.evidence))
    need(equal(io.json(pin), value[role]), 'IDENTITY_MISMATCH');
  return actor;
}
function nativeModelId(row) {
  need(row && typeof row === 'object' && !Array.isArray(row)
    && (!Object.hasOwn(row, 'modelref') || row.modelref === false), 'REGISTRATION_CONFLICT');
  if (Object.hasOwn(row, 'id')) {
    need(typeof row.id === 'string' && row.id.length > 0, 'REGISTRATION_CONFLICT');
    return row.id;
  }
  for (const key of ['dynaModelFilePath', 'codeName', 'name']) {
    need(row[key] === undefined || typeof row[key] === 'string', 'REGISTRATION_CONFLICT');
    if (row[key]?.length) return row[key];
  }
  need(false, 'REGISTRATION_CONFLICT');
}
function declarationIds(rows) {
  need(Array.isArray(rows), 'REGISTRATION_CONFLICT');
  const ids = rows.map(nativeModelId);
  need(new Set(ids).size === ids.length, 'REGISTRATION_CONFLICT');
  return ids;
}
function modelReferencePath(ref) {
  need(ref && ref.modelref === true && typeof ref.path === 'string'
    && ref.path.endsWith('.json') && !ref.path.includes('\\')
    && path.posix.normalize(ref.path) === ref.path && !ref.path.startsWith('/')
    && !ref.path.startsWith('../'), 'REGISTRATION_CONFLICT');
  return ref.path;
}
function registration(system, module, api, developer, createEx, groupModel) {
  need(system && module?.codeName === 'Core' && module.dynaModelFilePath === 'PSMODULES/Core.json',
    'REGISTRATION_CONFLICT');
  declarationIds(system.getAllPSSystemModules);
  const coreRows = system.getAllPSSystemModules.filter(row => row.codeName?.toLowerCase() === 'core'
    || row.dynaModelFilePath === module.dynaModelFilePath || nativeModelId(row) === nativeModelId(module));
  need(coreRows.length === 1 && isDeepStrictEqual(coreRows[0], module), 'REGISTRATION_CONFLICT');
  let groupPath = null, groupCode = null;
  if (Object.hasOwn(module, 'getPSSysModelGroup')) {
    groupPath = modelReferencePath(module.getPSSysModelGroup);
    need(groupModel?.dynaModelFilePath === groupPath && typeof groupModel.codeName === 'string'
      && /^[A-Za-z][A-Za-z0-9_]{0,199}$/.test(groupModel.codeName), 'REGISTRATION_CONFLICT');
    declarationIds(system.getAllPSSysModelGroups);
    const groups = system.getAllPSSysModelGroups.filter(row => row.dynaModelFilePath === groupPath
      || row.codeName?.toLowerCase() === groupModel.codeName.toLowerCase()
      || nativeModelId(row) === nativeModelId(groupModel));
    need(groups.length === 1 && isDeepStrictEqual(groups[0], groupModel), 'REGISTRATION_CONFLICT');
    groupCode = groupModel.codeName;
  } else need(groupModel === undefined, 'REGISTRATION_CONFLICT');
  for (const key of ['getAllPSSysUtils', 'getAllPSSysSFPlugins']) {
    declarationIds(system[key]);
    for (const field of ['codeName', 'dynaModelFilePath', 'id', 'pluginCode', 'utilTag']) {
      const values = system[key].map(row => row[field]).filter(value => value !== undefined);
      need(values.every(value => typeof value === 'string' && value.length)
        && new Set(values.map(value => value.toLowerCase())).size === values.length, 'REGISTRATION_CONFLICT');
    }
  }
  const published = api.getPSDEServiceAPIs?.filter(row => row.getPSDataEntity?.path?.endsWith('/PSDevCenter.json'));
  need(published?.length === 1
    && equal(published[0].getPSDEServiceAPIMethods.map(row => row.name), ['Get', 'Update', 'FetchDefault']),
  'REGISTRATION_CONFLICT');
  const users = api.getPSDEServiceAPIs.filter(row => row.getPSDataEntity?.path?.endsWith('/PSDevUser.json'));
  need(users.length === 1 && users[0].getPSDEServiceAPIMethods.filter(row =>
    row.name === 'CreateEx' && row.requestMethod === 'POST' && row.dataAccessAction === 'CREATE').length === 1,
  'REGISTRATION_CONFLICT');
  need(createEx.actionMode === 'CREATE' && createEx.dataAccessAction === 'CREATE'
    && createEx.actionType === 'USERCUSTOM', 'REGISTRATION_CONFLICT');
  const inheritance = developer.getMinorPSDERs?.filter(row => row.dERType === 'DERINHERIT');
  need(inheritance?.length === 1 && inheritance[0].typeValue === 'USER'
    && inheritance[0].getMajorPSDataEntity?.path?.endsWith('/PSDevUserObj.json'), 'REGISTRATION_CONFLICT');
  const plugin = { codeName: 'ModelingNativeProvisioningInitializer', name: 'ModelingNativeProvisioningInitializer',
    dynaModelFilePath: pluginPath, pluginCode: 'ModelingNativeProvisioningInitializer',
    pluginType: 'USER', runtimeObject: true, rTObjectName: className, rTObjectSource: 0 };
  const utility = { codeName: 'ModelingNativeProvisioning', name: 'ModelingNativeProvisioning',
    dynaModelFilePath: utilityPath, utilType: 'USER', utilTag: 'MODELING_NATIVE_PROVISIONING',
    getPSSystemModule: { modelref: true, path: 'PSMODULES/Core.json' },
    getPSSysSFPlugin: { modelref: true, path: pluginPath } };
  for (const [key, declaration] of [['getAllPSSysUtils', utility], ['getAllPSSysSFPlugins', plugin]]) {
    need(!system[key].some(row => row.codeName?.toLowerCase() === declaration.codeName.toLowerCase()
      || row.dynaModelFilePath === declaration.dynaModelFilePath
      || row.rTObjectName === className || row.utilTag?.toUpperCase() === 'MODELING_NATIVE_PROVISIONING'
      || row.pluginCode?.toLowerCase() === plugin.codeName.toLowerCase()), 'REGISTRATION_CONFLICT');
  }
  const overlay = structuredClone(system);
  overlay.getAllPSSysUtils.push(utility); overlay.getAllPSSysSFPlugins.push(plugin);
  declarationIds(overlay.getAllPSSysUtils);
  declarationIds(overlay.getAllPSSysSFPlugins);
  // Model references share a global path cache, independently of runtime IDs.
  const protectedPaths = new Map([module.dynaModelFilePath, utilityPath, pluginPath, groupPath]
    .filter(Boolean).map(value => [value, 0]));
  function cachePaths(value) {
    if (!value || typeof value !== 'object') return;
    if (!Array.isArray(value)) {
      need(!Object.hasOwn(value, 'modelref') || typeof value.modelref === 'boolean', 'REGISTRATION_CONFLICT');
      need(!Object.hasOwn(value, 'dynaModelFilePath') || typeof value.dynaModelFilePath === 'string',
        'REGISTRATION_CONFLICT');
      if (value.modelref !== true && protectedPaths.has(value.dynaModelFilePath))
        protectedPaths.set(value.dynaModelFilePath, protectedPaths.get(value.dynaModelFilePath) + 1);
    }
    for (const child of Object.values(value)) cachePaths(child);
  }
  cachePaths(overlay);
  need([...protectedPaths.values()].every(count => count === 1), 'REGISTRATION_CONFLICT');
  const configTag = [groupCode, module.codeName, utility.codeName].filter(value => value !== null).join('.').toLowerCase();
  return { overlay, utility, plugin, configPrefix: `sysutil.${configTag}.` };
}

export function validateProvisioningJournal(journal, manifestSha256, ownedRun) {
  exact(journal, ['manifestSha256', 'runId', 'status'], 'JOURNAL_REVIEW_REQUIRED');
  need(journal.manifestSha256 === manifestSha256 && journal.runId === ownedRun
    && ['PROVISIONED', 'CLEANED'].includes(journal.status), 'JOURNAL_REVIEW_REQUIRED');
  return journal.status;
}
function provisionManifest(intent, actor) {
  return { contract: 'modeling-native-deployment-provisioning-v1', runId: intent.runId,
    deploymentSystemId: actor.deploymentSystemId, authorizationReference: `sha256:${intent.authorization.sha256}`,
    tenantId: actor.tenantId, nativeCenterId: actor.nativeCenterId, organizationId: actor.organizationId,
    personId: actor.personId, loginName: actor.loginName, uaaUserId: actor.uaaUserId,
    centerName: intent.centerName, developerName: intent.developerName,
    allowCreateCenter: true, grantCenterAdministrator: true };
}
function registrationRecipe(intent, reg) {
  return { status: 'PRIVATE_OVERLAY_NOT_ACTIVATED', maintenanceSource: intent.sources.systemModel,
    maintenanceRoot: modelRoot, generatorSpecificationEstablished: false,
    generation: 'Append declarations to maintained model JSON; no vendor regeneration claimed',
    replacements: [
      { candidate: 'PSSYSTEM.candidate.private.json', destination: 'PSSYSTEM.json' },
      { candidate: 'utility.candidate.private.json', destination: utilityPath },
      { candidate: 'plugin.candidate.private.json', destination: pluginPath },
    ], configPrefix: reg.configPrefix, parentModelFilesCopied: false };
}
function invocationRecipe(intent, observed, manifest, journalPath) {
  return {
    status: 'PREPARED_NOT_AUTHORIZED_OR_EXECUTED', factory: 'SystemRuntime.registerPSSysUtil -> createSysUtilRuntime -> init',
    runtimeClass: className, utilityPath, manifest, journalPath,
    provision: { receiver: 'authentically registered native SystemRuntime', method: 'installData',
      arguments: ['MODELING_NATIVE_PROVISION'], actions: operations.create },
    cleanup: { receiver: 'same authenticated native SystemRuntime', method: 'installData',
      arguments: ['MODELING_NATIVE_PROVISION_CLEANUP'], actions: operations.cleanup,
      requiresSuccessfulOwnedJournalAndFreshExactReadback: true },
    sessionMustBeRevalidatedByUtility: true, authorizationReferenceIsTraceOnly: true,
    noSessionConstructionOrHttpEndpoint: true, upstreamEmployeeAndRoleSnapshots: observed.upstreamEmployee,
    dependenciesMustBeAbsentBeforeCleanup: ['other developers', 'other developer objects', 'all center inbound relations', 'EMP.reserver links'],
    failurePolicy: 'Stop; preserve INTENT/failed journal and actual readback; no automatic replay or SQL rollback',
    recovery: intent.recovery, provider: intent.provider, sourceBuildAndLoadedRuntimeStillRequired: true };
}
function validateIntent(intent, io, root) {
  exact(intent, ['schema', 'runId', 'centerName', 'developerName', 'authorization', 'observation',
    'recovery', 'sources', 'provider', 'configuration']);
  need(intent.schema === 'modeling-native-provisioning-preparation-v1');
  runId(intent.runId); text(intent.centerName); text(intent.developerName);
  exact(intent.sources, [...Object.keys(provisioningSourceRoles),
    ...(Object.hasOwn(intent.sources, 'moduleGroupModel') ? ['moduleGroupModel'] : [])]);
  for (const relative of [utilityPath, pluginPath])
    io.absent(path.join(root, modelRoot, relative));
  const files = Object.values(intent.sources).map(pin => pin.file);
  need(new Set(files).size === files.length);
  const directInputs = ['authorization', 'observation', 'recovery', 'provider', 'configuration'].map(key => {
    pinShape(intent[key]); return intent[key].file;
  });
  need(new Set([...files, ...directInputs]).size === files.length + directInputs.length);
  for (const [role, relative] of Object.entries(provisioningSourceRoles))
    need(intent.sources[role].file === path.join(root, relative));
  const observation = io.json(intent.observation), actor = validateObservation(observation, intent.runId, io);
  const authorization = io.json(intent.authorization);
  exact(authorization, ['schema', 'runId', 'identity', 'observationSha256', 'operation',
    'centerName', 'developerName', 'allowCreateCenter', 'grantCenterAdministrator', 'actions', 'reviewedBy', 'reviewedAt']);
  need(authorization.schema === 'modeling-native-provisioning-authorization-v1'
    && authorization.runId === intent.runId
    && authorization.observationSha256 === intent.observation.sha256, 'AUTHORIZATION_MISMATCH');
  identity(authorization.identity);
  need(identityKeys.every(key => actor[key] === authorization.identity[key]), 'AUTHORIZATION_MISMATCH');
  text(authorization.reviewedBy); date(authorization.reviewedAt);
  need(authorization.operation === 'FIRST_CENTER_AND_DEVELOPER'
    && authorization.centerName === intent.centerName && authorization.developerName === intent.developerName
    && authorization.allowCreateCenter === true && authorization.grantCenterAdministrator === true
    && equal(authorization.actions, operations), 'AUTHORIZATION_MISMATCH');
  need(equal(observation.runtime.provider, intent.provider)
    && equal(observation.runtime.configuration, intent.configuration)
    && equal(observation.runtime.systemModel, intent.sources.systemModel), 'IDENTITY_MISMATCH');
  const recovery = io.json(intent.recovery);
  exact(recovery, ['schema', 'runId', 'provider', 'configuration', 'systemModel',
    'databaseRecoveryReceipt', 'loadedRuntimeRecoveryReceipt', 'procedure'], 'RECOVERY_REQUIRED');
  need(recovery.schema === 'modeling-native-provisioning-recovery-v1' && recovery.runId === intent.runId
    && equal(recovery.provider, intent.provider) && equal(recovery.configuration, intent.configuration)
    && equal(recovery.systemModel, intent.sources.systemModel), 'RECOVERY_REQUIRED');
  for (const key of ['databaseRecoveryReceipt', 'loadedRuntimeRecoveryReceipt', 'procedure'])
    io.read(recovery[key], { privateFile: true });
  io.read(intent.provider, { contents: false }); io.read(intent.configuration, { privateFile: true });
  return { actor, observation, registration: readRegistrationSources(intent.sources, io, root) };
}
function readRegistrationSources(sources, io, root) {
  const source = Object.fromEntries(Object.entries(sources).map(([role, pin]) => [role, io.read(pin)]));
  need(source.initializer.toString().includes(`class ModelingNativeProvisioningSysUtilRuntime extends SysUtilRuntimeBase`)
    && source.utilityRuntime.toString().includes('"sysutil." + PSModelUtils.calcUniqueTag')
    && source.modelUtils.toString().includes('iPSSystemModule.getCodeName(), strTag'), 'REGISTRATION_CONFLICT');
  const module = parsePreparationJson(source.moduleModel);
  let groupModel;
  if (Object.hasOwn(module, 'getPSSysModelGroup')) {
    const groupPath = modelReferencePath(module.getPSSysModelGroup);
    need(sources.moduleGroupModel?.file === path.join(root, modelRoot, groupPath), 'REGISTRATION_CONFLICT');
    groupModel = parsePreparationJson(source.moduleGroupModel);
  } else need(!sources.moduleGroupModel, 'REGISTRATION_CONFLICT');
  return registration(parsePreparationJson(source.systemModel), module,
    ...['serviceModel', 'developerModel', 'createExModel'].map(role => parsePreparationJson(source[role])), groupModel);
}

function observationArtifacts(intent, output, io, root) {
  need(typeof output === 'string' && path.isAbsolute(output) && path.resolve(output) === output, 'OUTPUT_INVALID');
  exact(intent, ['schema', 'runId', 'identity', 'authorization', 'sources', 'provider', 'configuration']);
  need(intent.schema === 'modeling-native-observation-integration-v1');
  runId(intent.runId); identity(intent.identity);
  exact(intent.sources, [...Object.keys(observationSourceRoles),
    ...(Object.hasOwn(intent.sources, 'moduleGroupModel') ? ['moduleGroupModel'] : [])]);
  for (const [role, relative] of Object.entries(observationSourceRoles))
    need(intent.sources[role].file === path.join(root, relative));
  const files = [...Object.values(intent.sources), intent.authorization, intent.provider, intent.configuration];
  files.forEach(pinShape);
  need(new Set(files.map(pin => pin.file)).size === files.length);
  const authorization = io.json(intent.authorization);
  exact(authorization, ['schema', 'runId', 'identity', 'operation', 'reviewedBy', 'reviewedAt']);
  need(authorization.schema === 'modeling-native-observation-authorization-v1'
    && authorization.runId === intent.runId && authorization.operation === 'OBSERVE_OWN_INPUTS'
    && isDeepStrictEqual(authorization.identity, intent.identity), 'AUTHORIZATION_MISMATCH');
  identity(authorization.identity); text(authorization.reviewedBy); date(authorization.reviewedAt);
  io.read(intent.provider, { contents: false }); io.read(intent.configuration, { privateFile: true });
  const reg = readRegistrationSources(intent.sources, io, root);
  const adapter = io.read(intent.sources.observationAdapter).toString();
  need(adapter.includes('implements ISysDevOpsUtilRuntime')
    && adapter.includes('"MODELINGNATIVEPROVISIONINGOBSERVE"')
    && adapter.includes('utility).observeCurrentInputs()')
    && io.read(intent.sources.gateway).toString().includes('invokeDevOpsAction(systemid, method, requestData, key')
    && io.read(intent.sources.serviceHub).toString().includes('getSysUtilRuntime(ISysDevOpsUtilRuntime.class, true)')
    && io.read(intent.sources.runtimeBase).toString().includes('cls.isAssignableFrom(iSysUtilRuntime.getClass())'),
  'REGISTRATION_CONFLICT');
  const observerClass = 'net.ibizsys.modeling.core.sysutil.ModelingNativeProvisioningDevOpsUtilRuntime';
  const observerUtilityPath = 'PSMODULES/Core/PSSYSUTILDES/ModelingNativeProvisioningObserver.json';
  const observerPluginPath = 'PSSYSSFPLUGINS/ModelingNativeProvisioningObserver.json';
  for (const relative of [utilityPath, pluginPath, observerUtilityPath, observerPluginPath])
    io.absent(path.join(root, modelRoot, relative));
  const observerPlugin = { codeName: 'ModelingNativeProvisioningObserver', name: 'ModelingNativeProvisioningObserver',
    dynaModelFilePath: observerPluginPath, pluginCode: 'ModelingNativeProvisioningObserver',
    pluginType: 'USER', runtimeObject: true, rTObjectName: observerClass, rTObjectSource: 0 };
  const observerUtility = { codeName: 'ModelingNativeProvisioningObserver', name: 'ModelingNativeProvisioningObserver',
    dynaModelFilePath: observerUtilityPath, utilType: 'USER', utilTag: 'DEVOPS',
    getPSSystemModule: structuredClone(reg.utility.getPSSystemModule),
    getPSSysSFPlugin: { modelref: true, path: observerPluginPath } };
  for (const rows of [reg.overlay.getAllPSSysUtils, reg.overlay.getAllPSSysSFPlugins]) {
    need(!rows.some(row => [observerUtilityPath, observerPluginPath].some(file =>
      nativeModelId(row).toLowerCase() === file.toLowerCase())
      || row.codeName?.toLowerCase() === observerUtility.codeName.toLowerCase()
      || row.rTObjectName === observerClass || row.utilTag?.toUpperCase() === 'DEVOPS'
      || row.pluginCode?.toLowerCase() === observerPlugin.pluginCode.toLowerCase()), 'REGISTRATION_CONFLICT');
  }
  reg.overlay.getAllPSSysUtils.push(observerUtility); reg.overlay.getAllPSSysSFPlugins.push(observerPlugin);
  declarationIds(reg.overlay.getAllPSSysUtils); declarationIds(reg.overlay.getAllPSSysSFPlugins);
  const protectedPaths = new Map([[observerUtilityPath, 0], [observerPluginPath, 0]]);
  function cachePaths(value) {
    if (!value || typeof value !== 'object') return;
    if (!Array.isArray(value) && value.modelref !== true && protectedPaths.has(value.dynaModelFilePath))
      protectedPaths.set(value.dynaModelFilePath, protectedPaths.get(value.dynaModelFilePath) + 1);
    for (const child of Object.values(value)) cachePaths(child);
  }
  cachePaths(reg.overlay);
  need([...protectedPaths.values()].every(count => count === 1), 'REGISTRATION_CONFLICT');
  const module = parsePreparationJson(io.read(intent.sources.moduleModel));
  const group = module.getPSSysModelGroup ? parsePreparationJson(io.read(intent.sources.moduleGroupModel)).codeName : null;
  const observerPrefix = 'sysutil.' + [group, module.codeName, observerUtility.codeName].filter(Boolean).join('.').toLowerCase() + '.';
  const initializerId = nativeModelId(reg.utility), observerId = nativeModelId(observerUtility);
  const settings = {
    [reg.configPrefix + 'observation-enabled']: 'true',
    [reg.configPrefix + 'observation-system-id']: intent.identity.deploymentSystemId,
    [reg.configPrefix + 'observation-utility-id']: initializerId,
    [reg.configPrefix + 'observation-identity']: JSON.stringify(intent.identity),
    [observerPrefix + 'target-system-id']: intent.identity.deploymentSystemId,
    [observerPrefix + 'initializer-id']: initializerId,
    [observerPrefix + 'observation-enabled']: 'true',
  };
  const overlayBytes = encode(reg.overlay), registeredModel = { file: path.join(output, 'PSSYSTEM.observation.candidate.private.json'),
    bytes: overlayBytes.length, sha256: sha(overlayBytes) };
  return [
    ['PSSYSTEM.observation.candidate.private.json', reg.overlay],
    ['initializer.utility.candidate.private.json', reg.utility],
    ['initializer.plugin.candidate.private.json', reg.plugin],
    ['observer.utility.candidate.private.json', observerUtility],
    ['observer.plugin.candidate.private.json', observerPlugin],
    ['settings.observation.candidate.private.json', { status: 'TRUSTED_DEPLOYMENT_REVIEW_REQUIRED',
      baseline: intent.configuration, settings, identityIsAnExpectedTupleNotAnObservedSession: true,
      provisioningManifestConfigured: false, sharedMutation: false }],
    ['invocation.observation.private.json', {
      status: 'PREPARED_NOT_AUTHORIZED_OR_EXECUTED', action: 'MODELINGNATIVEPROVISIONINGOBSERVE',
      method: 'POST', path: `/${encodeURIComponent(intent.identity.deploymentSystemId)}/devops/modelingnativeprovisioningobserve`,
      body: {}, key: null, tag: null, initializerId, observerId, initializerClass: className, observerClass,
      authorization: intent.authorization, authorizationReferenceIsTraceOnly: true,
      initializerDefaultInstallMode: 'DEFAULT', provisionOrCleanupInvoked: false,
      registration: [
        ['PSSYSTEM.observation.candidate.private.json', 'PSSYSTEM.json'],
        ['initializer.utility.candidate.private.json', utilityPath], ['initializer.plugin.candidate.private.json', pluginPath],
        ['observer.utility.candidate.private.json', observerUtilityPath], ['observer.plugin.candidate.private.json', observerPluginPath],
      ].map(([candidate, destination]) => ({ candidate, destination })),
      runtimeSelection: 'native target.getSysUtilRuntime(ISysDevOpsUtilRuntime.class,true) must select this exact registered observer',
      actualNativeSessionMustMatchTrustedExpectedIdentity: true,
      nativeReads: ['actual default-center getter', 'persistent SYS_EMP', 'persistent SYS_USER_ROLE',
        'exact center/developer/inherited-object/login/solution/root namespace'],
      capture: { schema: 'modeling-native-own-input-snapshot-v1',
        preserveRawResponseAndErrors: true, noMissingFieldOrCounterDefaults: true,
        sections: ['authentication', 'employee', 'runtime', 'upstreamEmployee', 'namespace'],
        runtimeModelCandidate: registeredModel, baselineSourceModel: intent.sources.systemModel,
        actualProviderConfigurationLoadedModelAndTransportBindingsRequired: true,
        baselineIsNotAReplacementForTheActiveModelPin: true,
        completePreparationObservation: false },
      provider: intent.provider, sources: intent.sources, loadedClassAndConfigurationProofRequired: true,
      automaticStartupReloadOrActivation: false, authenticatedInvocation: false, nativeAcceptance: false }],
  ];
}

export function prepareModelingObservationIntegration({ input, sha256, output, workspaceRoot = workspace }) {
  const root = path.resolve(workspaceRoot), io = reader(root);
  let destination;
  try {
    digest(sha256);
    const inputPin = { file: input, bytes: fs.lstatSync(input).size, sha256 }, intent = io.json(inputPin);
    const artifacts = observationArtifacts(intent, output, io, root);
    destination = outputDirectory(root, output, io);
    io.absent(path.join(output, 'preparation-failure.private.json'), 'JOURNAL_REVIEW_REQUIRED');
    const outputs = [];
    for (const [name, value] of artifacts) {
      const raw = encode(value); need(raw.length <= 8 * 1024 ** 2);
      io.directories.write(destination, name, raw);
      const pin = { file: path.join(output, name), bytes: raw.length, sha256: sha(raw) };
      io.read(pin, { privateFile: true, output: true }); outputs.push(pin);
    }
    io.recheck();
    const receipt = { schema: 'modeling-native-observation-integration-prepared-v1',
      status: 'OBSERVATION_INTEGRATION_PREPARED_REVIEW_REQUIRED', input: inputPin, runId: intent.runId,
      inputs: [...io.pins.values()], outputs, output, preparedAt: new Date().toISOString(),
      authenticatedInvocation: false, sharedMutation: false, nativeAcceptance: false };
    const raw = encode(receipt), file = path.join(output, 'preparation.private.json');
    io.directories.write(destination, 'preparation.private.json', raw);
    const pin = { file, bytes: raw.length, sha256: sha(raw) };
    io.read(pin, { privateFile: true, output: true }); io.recheck();
    return { status: receipt.status, receipt: pin, sharedMutation: false, nativeAcceptance: false };
  } catch (error) {
    if (destination) try { io.directories.write(destination, 'preparation-failure.private.json',
      encode({ status: 'FAILED_NOT_EXECUTABLE', code: error.code ?? 'INVALID_INPUT', sharedMutation: false })); } catch {}
    throw error;
  } finally { io.close(); }
}

export function verifyPreparedModelingObservation({ preparation, sha256, workspaceRoot = workspace }) {
  const root = path.resolve(workspaceRoot), io = reader(root);
  try {
    digest(sha256);
    const pin = { file: preparation, bytes: fs.lstatSync(preparation).size, sha256 }, receipt = io.json(pin);
    exact(receipt, ['schema', 'status', 'input', 'runId', 'inputs', 'outputs', 'output', 'preparedAt',
      'authenticatedInvocation', 'sharedMutation', 'nativeAcceptance']);
    need(receipt.schema === 'modeling-native-observation-integration-prepared-v1'
      && receipt.status === 'OBSERVATION_INTEGRATION_PREPARED_REVIEW_REQUIRED'
      && receipt.authenticatedInvocation === false && receipt.sharedMutation === false && receipt.nativeAcceptance === false);
    need(preparation === path.join(receipt.output, 'preparation.private.json'));
    io.privateDirectory(io.directories.open(receipt.output));
    io.absent(path.join(receipt.output, 'preparation-failure.private.json'), 'JOURNAL_REVIEW_REQUIRED');
    need(new Set(receipt.inputs.map(value => value.file)).size === receipt.inputs.length);
    for (const input of receipt.inputs) io.read(input, { contents: false });
    const intent = io.json(receipt.input), expected = observationArtifacts(intent, receipt.output, io, root);
    need(intent.runId === receipt.runId && equal(receipt.outputs.map(value => path.basename(value.file)), expected.map(([name]) => name)));
    for (const [[name, value], output] of expected.map((artifact, index) => [artifact, receipt.outputs[index]])) {
      need(output.file === path.join(receipt.output, name)); need(isDeepStrictEqual(io.json(output), value), 'INPUT_DRIFT');
    }
    io.recheck(); need(equal(io.pins.get(preparation), pin), 'INPUT_DRIFT');
    return receipt;
  } finally { io.close(); }
}

export function prepareModelingProvisioning({ input, sha256, output, workspaceRoot = workspace }) {
  const root = path.resolve(workspaceRoot), io = reader(root);
  let destination;
  try {
    digest(sha256);
    const info = fs.lstatSync(input);
    const inputPin = { file: input, bytes: info.size, sha256 };
    const intent = io.json(inputPin);
    const validated = validateIntent(intent, io, root);
    destination = outputDirectory(root, output, io);
    io.absent(path.join(output, 'preparation-failure.private.json'), 'JOURNAL_REVIEW_REQUIRED');
    const outputs = [];
    const emit = (name, value) => {
      const data = encode(value); need(data.length <= 8 * 1024 ** 2);
      io.directories.write(destination, name, data);
      const pin = { file: path.join(output, name), bytes: data.length, sha256: sha(data) };
      io.read(pin, { privateFile: true, output: true });
      outputs.push(pin); return pin;
    };
    const manifest = provisionManifest(intent, validated.actor);
    need(encode(manifest).length <= 16384);
    const manifestPin = emit('manifest.private.json', manifest);
    io.privateDirectory(io.directories.open(path.join(output, 'journal'), { create: true, exclusive: true }));
    const journalPath = path.join(output, 'journal', 'provisioning.private.json');
    const reg = validated.registration;
    emit('PSSYSTEM.candidate.private.json', reg.overlay);
    emit('utility.candidate.private.json', reg.utility);
    emit('plugin.candidate.private.json', reg.plugin);
    emit('registration.private.json', registrationRecipe(intent, reg));
    emit('settings.candidate.private.json', {
      status: 'TRUSTED_DEPLOYMENT_REVIEW_REQUIRED', baseline: intent.configuration,
      settings: { [reg.configPrefix + 'manifest-path']: manifestPin.file,
        [reg.configPrefix + 'manifest-sha256']: manifestPin.sha256,
        [reg.configPrefix + 'journal-path']: journalPath },
    });
    emit('invocation.private.json', invocationRecipe(intent, validated.observation, manifestPin, journalPath));
    for (const pin of outputs) io.read(pin, { privateFile: true, output: true });
    io.recheck();
    const receipt = { schema: 'modeling-native-provisioning-prepared-v1', status: 'PREPARED_REVIEW_REQUIRED',
      input: inputPin, runId: intent.runId, manifest: manifestPin, journalPath,
      inputs: [...io.pins.values()], outputs: [...outputs], output,
      preparedAt: new Date().toISOString(), authorizationReferenceIsTraceOnly: true,
      authenticatedInvocation: false, sharedMutation: false, nativeAcceptance: false };
    emit('preparation.private.json', receipt);
    io.recheck();
    return { status: receipt.status, receipt: outputs.at(-1), sharedMutation: false, nativeAcceptance: false };
  } catch (error) {
    if (destination) {
      try { io.directories.write(destination, 'preparation-failure.private.json', encode({
        status: 'FAILED_NOT_EXECUTABLE', code: error.code ?? 'INVALID_INPUT', sharedMutation: false })); } catch {}
    }
    throw error;
  } finally { io.close(); }
}

export function verifyPreparedProvisioning({ preparation, sha256, workspaceRoot = workspace }) {
  const root = path.resolve(workspaceRoot), io = reader(root);
  try { return verifyPreparedWithReader({ preparation, sha256 }, io, root); }
  finally { io.close(); }
}
function verifyPreparedWithReader({ preparation, sha256 }, io, root) {
  digest(sha256);
  const initial = { file: preparation, bytes: fs.lstatSync(preparation).size, sha256 };
  const receipt = io.json(initial);
  const pin = io.pins.get(preparation);
  exact(receipt, ['schema', 'status', 'input', 'runId', 'manifest', 'journalPath', 'inputs', 'outputs',
    'output', 'preparedAt', 'authorizationReferenceIsTraceOnly', 'authenticatedInvocation', 'sharedMutation', 'nativeAcceptance']);
  need(receipt.schema === 'modeling-native-provisioning-prepared-v1' && receipt.status === 'PREPARED_REVIEW_REQUIRED'
    && receipt.authenticatedInvocation === false && receipt.sharedMutation === false && receipt.nativeAcceptance === false);
  need(preparation === path.join(receipt.output, 'preparation.private.json'));
  io.absent(path.join(receipt.output, 'preparation-failure.private.json'), 'JOURNAL_REVIEW_REQUIRED');
  need(new Set(receipt.inputs.map(row => row.file)).size === receipt.inputs.length);
  for (const input of receipt.inputs) io.read(input, { contents: false });
  for (const output of receipt.outputs) {
    need(path.dirname(output.file) === receipt.output); io.read(output, { privateFile: true });
  }
  need(receipt.outputs.some(row => equal(row, receipt.manifest)));
  const intent = io.json(receipt.input), validated = validateIntent(intent, io, root);
  need(intent.runId === receipt.runId);
  const manifest = io.json(receipt.manifest);
  need(equal(manifest, provisionManifest(intent, validated.actor)), 'INPUT_DRIFT');
  const expectedNames = ['manifest.private.json', 'PSSYSTEM.candidate.private.json', 'utility.candidate.private.json',
    'plugin.candidate.private.json', 'registration.private.json', 'settings.candidate.private.json', 'invocation.private.json'];
  need(equal(receipt.outputs.map(row => path.basename(row.file)), expectedNames));
  const artifact = name => io.json(receipt.outputs.find(row => path.basename(row.file) === name));
  need(equal(artifact('PSSYSTEM.candidate.private.json'), validated.registration.overlay)
    && equal(artifact('utility.candidate.private.json'), validated.registration.utility)
    && equal(artifact('plugin.candidate.private.json'), validated.registration.plugin), 'REGISTRATION_CONFLICT');
  const settings = artifact('settings.candidate.private.json'), prefix = validated.registration.configPrefix;
  need(equal(settings, { status: 'TRUSTED_DEPLOYMENT_REVIEW_REQUIRED', baseline: intent.configuration,
    settings: { [prefix + 'manifest-path']: receipt.manifest.file,
      [prefix + 'manifest-sha256']: receipt.manifest.sha256, [prefix + 'journal-path']: receipt.journalPath } }), 'INPUT_DRIFT');
  need(equal(artifact('registration.private.json'), registrationRecipe(intent, validated.registration))
    && equal(artifact('invocation.private.json'), invocationRecipe(intent, validated.observation,
      receipt.manifest, receipt.journalPath)), 'INPUT_DRIFT');
  need(receipt.journalPath === path.join(receipt.output, 'journal', 'provisioning.private.json'));
  io.privateDirectory(io.directories.open(path.dirname(receipt.journalPath)));
  io.recheck();
  need(equal(io.pins.get(preparation), pin), 'INPUT_DRIFT');
  return receipt;
}

export function prepareModelingCleanup({ preparation, preparationSha256, input, sha256, output, workspaceRoot = workspace }) {
  const root = path.resolve(workspaceRoot), io = reader(root);
  let directory;
  try {
    const receipt = verifyPreparedWithReader({ preparation, sha256: preparationSha256 }, io, root);
    const preparationPin = io.pins.get(preparation);
    digest(sha256);
    const evidencePin = { file: input, bytes: fs.lstatSync(input).size, sha256 };
    const evidence = io.json(evidencePin);
    exact(evidence, ['schema', 'runId', 'journal', 'readback', 'readbackEvidence']);
    need(evidence.schema === 'modeling-native-provisioning-cleanup-v1' && evidence.runId === receipt.runId);
    need(evidence.journal.file === receipt.journalPath, 'JOURNAL_REVIEW_REQUIRED');
    const state = validateProvisioningJournal(io.json(evidence.journal), receipt.manifest.sha256, receipt.runId);
    const manifest = io.json(receipt.manifest), before = io.json(receipt.input);
    const upstream = io.json(before.observation).upstreamEmployee;
    const readback = evidence.readback;
    exact(readback, ['observedAt', 'identity', 'center', 'developer', 'inheritedObject', 'otherDevelopers',
      'otherDeveloperObjects', 'centerDependencies', 'employeeLinks', 'employeeSha256', 'roleLinksSha256']);
    date(readback.observedAt); identity(readback.identity);
    need(identityKeys.every(key => readback.identity[key] === manifest[key]), 'IDENTITY_MISMATCH');
    for (const key of ['otherDevelopers', 'otherDeveloperObjects', 'centerDependencies', 'employeeLinks'])
      need(readback[key] === 0, 'JOURNAL_REVIEW_REQUIRED');
    need(readback.employeeSha256 === upstream.employeeSha256
      && readback.roleLinksSha256 === upstream.roleLinksSha256, 'JOURNAL_REVIEW_REQUIRED');
    if (state === 'CLEANED') {
      need(readback.center === null && readback.developer === null && readback.inheritedObject === null, 'JOURNAL_REVIEW_REQUIRED');
    } else {
      const marker = `modeling-native-provisioning:${receipt.manifest.sha256}`;
      need(equal(readback.center, { id: manifest.nativeCenterId, name: manifest.centerName, validflag: 1, memo: marker })
        && equal(readback.developer, { id: manifest.personId, centerId: manifest.nativeCenterId,
          loginName: manifest.tenantId === 'aibizhi' && manifest.loginName === 'aibizhi' ? 'demo_admin' : manifest.loginName,
          name: manifest.developerName, adminmode: 1, enable: 1, memo: marker })
        && equal(readback.inheritedObject, { id: manifest.personId, centerId: manifest.nativeCenterId, type: 'USER' }),
      'JOURNAL_REVIEW_REQUIRED');
    }
    need(equal(io.json(evidence.readbackEvidence), readback), 'JOURNAL_REVIEW_REQUIRED');
    directory = outputDirectory(root, output, io);
    io.absent(path.join(output, 'cleanup-failure.private.json'), 'JOURNAL_REVIEW_REQUIRED');
    const value = { schema: 'modeling-native-provisioning-cleanup-prepared-v1',
      status: state === 'CLEANED' ? 'ALREADY_CLEANED_EXACT_READBACK' : 'CLEANUP_PREPARED_REVIEW_REQUIRED',
      preparation: preparationPin,
      evidence: evidencePin, journal: evidence.journal, manifest: receipt.manifest,
      invocation: state === 'CLEANED' ? null : { method: 'installData', arguments: ['MODELING_NATIVE_PROVISION_CLEANUP'],
        actions: operations.cleanup }, runtimeMustRecheckAllDependencies: true,
      sharedMutation: false, nativeAcceptance: false };
    const data = encode(value);
    io.recheck();
    io.directories.write(directory, 'cleanup.private.json', data);
    const cleanupPin = { file: path.join(output, 'cleanup.private.json'), bytes: data.length, sha256: sha(data) };
    io.read(cleanupPin, { privateFile: true, output: true });
    io.recheck();
    return { status: value.status, receipt: { file: path.join(output, 'cleanup.private.json'),
      bytes: data.length, sha256: sha(data) }, sharedMutation: false, nativeAcceptance: false };
  } catch (error) {
    if (directory) {
      try { io.directories.write(directory, 'cleanup-failure.private.json', encode({
        status: 'FAILED_NOT_EXECUTABLE', code: error.code ?? 'INVALID_INPUT', sharedMutation: false })); } catch {}
    }
    throw error;
  } finally { io.close(); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const flags = process.argv.slice(2).filter(value => value.startsWith('--')).map(value => value.split('=')[0]);
    need(new Set(flags).size === flags.length);
    const { values } = parseArgs({ strict: true, options: {
      input: { type: 'string' }, sha256: { type: 'string' }, output: { type: 'string' },
      verify: { type: 'string' }, 'prepare-cleanup': { type: 'string' }, 'preparation-sha256': { type: 'string' },
      'prepare-observation': { type: 'boolean' }, 'verify-observation': { type: 'string' },
    } });
    let result;
    if (values['verify-observation']) {
      need(!values.input && !values.output && !values.verify && !values['prepare-observation']
        && !values['prepare-cleanup'] && !values['preparation-sha256']);
      const receipt = verifyPreparedModelingObservation({ preparation: path.resolve(values['verify-observation']), sha256: values.sha256 });
      result = { status: 'OBSERVATION_INPUTS_UNCHANGED', sharedMutation: false, nativeAcceptance: false, output: receipt.output };
    } else if (values['prepare-observation']) {
      need(values.input && values.output && !values.verify && !values['prepare-cleanup'] && !values['preparation-sha256']);
      result = prepareModelingObservationIntegration({ input: path.resolve(values.input), sha256: values.sha256,
        output: path.resolve(values.output) });
    } else if (values.verify) {
      need(!values.input && !values.output && !values['prepare-cleanup'] && !values['preparation-sha256']);
      const receipt = verifyPreparedProvisioning({ preparation: path.resolve(values.verify), sha256: values.sha256 });
      result = { status: 'PREPARED_INPUTS_UNCHANGED', sharedMutation: false, nativeAcceptance: false, output: receipt.output };
    } else if (values['prepare-cleanup']) {
      need(values.input && values.output && values['preparation-sha256']);
      result = prepareModelingCleanup({ preparation: path.resolve(values['prepare-cleanup']),
        preparationSha256: values['preparation-sha256'], input: path.resolve(values.input),
        sha256: values.sha256, output: path.resolve(values.output) });
    } else {
      need(values.input && values.output && !values['preparation-sha256']);
      result = prepareModelingProvisioning({ input: path.resolve(values.input), sha256: values.sha256,
        output: path.resolve(values.output) });
    }
    console.log(JSON.stringify(result));
  } catch (error) {
    const failure = error instanceof ProvisioningPreparationError ? error : new ProvisioningPreparationError('INVALID_INPUT');
    console.error(JSON.stringify({ status: 'FAILED_NOT_EXECUTABLE', code: failure.code,
      messages: failure.messages, sharedMutation: false, nativeAcceptance: false }));
    process.exitCode = 1;
  }
}
