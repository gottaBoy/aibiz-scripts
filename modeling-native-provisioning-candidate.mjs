#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

export const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const modelRoot = 'vendor-upstream/ibizmodeling-standard/modelapi-core/src/main/resources/model/net/ibizsys/modeling';
export const initializerSource = 'ibiz-service-hub/libs/ibiz-modeling-core/src/main/java/net/ibizsys/modeling/core/sysutil/ModelingNativeProvisioningSysUtilRuntime.java';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const read = relative => fs.readFileSync(path.join(workspace, relative));
const serialize = value => `${JSON.stringify(value, null, 2)}\n`;
export function normalizeRuntimeMounts(mounts) {
  assert.ok(Array.isArray(mounts));
  const destinations = mounts.map(mount => {
    assert.equal(typeof mount.Destination, 'string');
    assert.ok(path.posix.isAbsolute(mount.Destination));
    return mount.Destination;
  });
  assert.equal(new Set(destinations).size, destinations.length, 'Duplicate runtime mount destination');
  return structuredClone(mounts).sort((a, b) =>
    a.Destination < b.Destination ? -1 : a.Destination > b.Destination ? 1 : 0);
}
function inventory(directory, base = '') {
  const rows = [];
  for (const entry of fs.readdirSync(path.join(directory, base), { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))) {
    const relative = path.join(base, entry.name);
    assert.equal(entry.isSymbolicLink(), false, 'Source inventory rejects symlinks');
    if (entry.isDirectory()) rows.push(...inventory(directory, relative));
    else {
      assert.ok(entry.isFile());
      const bytes = fs.readFileSync(path.join(directory, relative));
      rows.push({ path: relative, bytes: bytes.length, sha256: hash(bytes) });
    }
  }
  return rows;
}
const sourceFiles = [
  'scripts/modeling-native-provisioning-candidate.mjs',
  'scripts/fixtures/ModelingNativeProvisioningProbe.java',
  'scripts/fixtures/ModelingNativeProvisioningModel.json',
  initializerSource,
  'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/runtime/SystemUtilRuntimeBase.java',
  'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/runtime/SystemRuntimeBase.java',
  'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/central/SystemRuntime.java',
  'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/central/dataentity/DataEntityRuntime.java',
  'ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/ServiceHubBase.java',
  'ibiz-service-hub/libs/ibiz-modeling-core/src/main/java/net/ibizsys/modeling/core/security/SystemAccessManagerBase.java',
  'ibiz-service-hub/libs/ibiz-modeling-core/src/main/java/net/ibizsys/modeling/core/dataentity/security/PSDevCenterDEAccessManager.java',
  'ibiz-service-hub/libs/ibiz-modeling-core/src/main/java/net/ibizsys/modeling/core/dataentity/security/PSDevSlnDEAccessManager.java',
  'ibiz-service-hub/libs/ibiz-cloud-saas-ebsx/src/main/java/net/ibizsys/central/cloud/saas/ebsx/spring/core/extensions/service/CenterServiceImplEx.java',
  'task7/SAPAAS/src/sasrfdapsbase/SA/SRFDA/PS/Ctrl/DEDataCtrl/PSDevCenterDataCtrl.java',
  'task7/SAPAAS/src/saibz5studiolib/net/ibizsys/pscore/srv/devcenter/service/PSDevCenterService.java',
  `${modelRoot}/PSSYSTEM.json`,
  `${modelRoot}/PSSYSSERVICEAPIS/ModelAPI.json`,
  `${modelRoot}/PSSYSSFPLUGINS/CloudRTSysUtilRuntime.json.txt`,
  `${modelRoot}/PSMODULES/DevCenter/PSDATAENTITIES/PSDevCenter.json`,
  `${modelRoot}/PSMODULES/DevCenter/PSDATAENTITIES/PSDevUser.json`,
  `${modelRoot}/PSMODULES/DevCenter/PSDATAENTITIES/PSDevUserObj.json`,
  `${modelRoot}/PSMODULES/DevCenter/PSDATAENTITIES/PSDevUser/PSDEACTIONS/CreateEx.json`,
  `${modelRoot}/PSMODULES/SysDesign/PSDATAENTITIES/PSDevSln.json`,
  `${modelRoot}/PSMODULES/SysDesign/PSDATAENTITIES/PSDevSlnSys.json`,
  `${modelRoot}/PSMODULES/SysDesign/PSDATAENTITIES/PSDevSlnUser.json`,
  'plm/deploy/compose/docker-compose.yml',
];

export function validateProvisioningOutput(output) {
  const absolute = path.resolve(output);
  assert.equal(path.dirname(absolute), path.join(workspace, '.artifacts'));
  assert.match(path.basename(absolute), /^modeling-native-provisioning-[a-z0-9-]+$/);
  assert.equal(fs.existsSync(absolute), false, 'Use a fresh private output');
  assert.equal(fs.realpathSync(path.dirname(absolute)), path.dirname(absolute),
    'Private output parent must not be a symlink');
  return absolute;
}

export function nativeProvisioningContract() {
  const api = JSON.parse(read(`${modelRoot}/PSSYSSERVICEAPIS/ModelAPI.json`));
  const entities = {};
  for (const name of ['PSDevCenter', 'PSDevUser', 'PSDevUserObj', 'PSDevSln', 'PSDevSlnSys', 'PSDevSlnUser']) {
    const service = api.getPSDEServiceAPIs.filter(row =>
      row.getPSDataEntity?.path?.endsWith(`/${name}.json`));
    assert.equal(service.length, 1);
    entities[name] = {
      route: service[0].codeName2.toLowerCase(),
      methods: service[0].getPSDEServiceAPIMethods.map(row => ({
        name: row.name, method: row.requestMethod, access: row.dataAccessAction,
        actionPath: row.getPSDEAction?.path ?? null, methodType: row.methodType,
      })),
    };
  }
  assert.deepEqual(entities.PSDevCenter.methods.map(row => row.name),
    ['Get', 'Update', 'FetchDefault']);
  const createEx = JSON.parse(read(`${modelRoot}/PSMODULES/DevCenter/PSDATAENTITIES/PSDevUser/PSDEACTIONS/CreateEx.json`));
  assert.equal(createEx.actionMode, 'CREATE');
  assert.equal(createEx.actionType, 'USERCUSTOM');
  assert.equal(createEx.dataAccessAction, 'CREATE');
  assert.equal(createEx.memo, '提供不同步建立emp用户的接口');
  const published = entities.PSDevUser.methods.filter(row => row.name === 'CreateEx');
  assert.equal(published.length, 1);
  assert.equal(published[0].method, 'POST');
  assert.equal(published[0].access, 'CREATE');
  const user = JSON.parse(read(`${modelRoot}/PSMODULES/DevCenter/PSDATAENTITIES/PSDevUser.json`));
  const inheritance = user.getMinorPSDERs.filter(row => row.dERType === 'DERINHERIT');
  assert.equal(inheritance.length, 1);
  assert.equal(inheritance[0].typeValue, 'USER');
  assert.ok(inheritance[0].getMajorPSDataEntity.path.endsWith('/PSDevUserObj.json'));
  return { entities, centerCreatePublished: false, developerCreateExDeclared: true,
    developerCreateExCreatesEmployee: false, inheritedDeveloperObjectType: 'USER',
    newInitializerDeployed: false, nativeCRUDViewerAcceptance: false };
}

export async function runProvisioningCandidate({ output, observeCurrent = true }) {
  output = validateProvisioningOutput(output);
  fs.mkdirSync(output, { mode: 0o700 });
  const write = (name, value) => fs.writeFileSync(path.join(output, name), value,
    { flag: 'wx', mode: 0o600 });
  const report = { contract: 'modeling-native-provisioning-candidate-v1', status: 'FAILED',
    startedAt: new Date().toISOString(), nativeContract: null, commands: [],
    sourceBindings: [], sharedChanges: false, sharedProvisioning: false,
    authenticatedHTTP: false, nativeCRUDViewerAcceptance: false, networkDownloads: 0,
    businessSQLWrites: 0, dockerLifecycleOperations: 0 };
  let modelInventory;
  const run = (phase, command, args) => {
    const result = spawnSync(command, args, { cwd: workspace, encoding: 'utf8',
      timeout: 60000, maxBuffer: 8 * 1024 * 1024 });
    write(`${phase}.stdout.private.log`, result.stdout ?? '');
    write(`${phase}.stderr.private.log`, result.stderr ?? '');
    report.commands.push({ phase, command, args, status: result.status, signal: result.signal });
    return result;
  };
  const snapshot = async () => {
    const inspected = spawnSync('docker', ['inspect', 'modelingservice'], {
      encoding: 'utf8', timeout: 15000, maxBuffer: 4 * 1024 * 1024 });
    assert.equal(inspected.status, 0, 'Current Modeling read-only observation failed');
    const rows = JSON.parse(inspected.stdout);
    assert.equal(rows.length, 1);
    const row = rows[0];
    assert.equal(row.State.Status, 'running');
    assert.equal(row.Config.Labels?.['com.docker.compose.project.working_dir'],
      path.join(workspace, 'plm/deploy/compose'));
    const mount = row.Mounts.find(value => value.Destination === '/app/model');
    assert.equal(mount?.Source, path.join(workspace, modelRoot));
    const environment = Object.fromEntries(row.Config.Env.map(value => {
      const at = value.indexOf('=');
      return [value.slice(0, at), value.slice(at + 1)];
    }));
    const dataId = `servicehub-${environment.IBIZ_SERVICEHUB_ID}`;
    const group = environment.SPRING_CLOUD_NACOS_CONFIG_GROUP;
    assert.match(dataId, /^servicehub-[a-zA-Z0-9_-]{1,100}$/);
    assert.match(group, /^[a-zA-Z0-9_-]{1,100}$/);
    const url = new URL('http://127.0.0.1:8848/nacos/v1/cs/configs');
    url.search = new URLSearchParams({ dataId, group }).toString();
    const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(10000) });
    assert.equal(response.status, 200, 'Current native configuration read failed');
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.ok(bytes.length < 2 * 1024 * 1024);
    const provider = row.Mounts.find(value => value.Destination === '/ibizservicerunner-provider.jar');
    assert.ok(provider && provider.Source.startsWith(`${workspace}/`));
    return { containerId: row.Id, imageId: row.Image, startedAt: row.State.StartedAt,
      restartCount: row.RestartCount, configSha256: hash(serialize(row.Config)),
      mountsSha256: hash(serialize(normalizeRuntimeMounts(row.Mounts))),
      mountsNormalization: 'destination-order-v1', provider: {
        path: path.relative(workspace, provider.Source), sha256: hash(fs.readFileSync(provider.Source)) },
      nacos: { dataId, group, sha256: hash(bytes),
        candidateManifestSettingPresent: /modelingnativeprovisioning|MODELING_NATIVE_PROVISION/.test(bytes.toString()) },
      privateConfigurationValuesExported: false };
  };
  try {
    report.nativeContract = nativeProvisioningContract();
    report.sourceBindings = sourceFiles.map(filename => ({ path: filename, sha256: hash(read(filename)) }));
    modelInventory = inventory(path.join(workspace, modelRoot));
    const inventoryBytes = serialize(modelInventory);
    write('model-source.inventory.private.json', inventoryBytes);
    report.modelInput = { path: modelRoot, inventorySha256: hash(inventoryBytes),
      files: modelInventory.length, snapshotCopied: false, sourceFolderReadOnly: true };
    const basisPath = '.artifacts/m02-center-access-20261128-r5/report.private.json';
    const basisBytes = read(basisPath);
    assert.equal(hash(basisBytes), 'a6bab198e5253d77c9dda626e8c5c34300563fd0e843b8115c3347a489e8233a');
    const basis = JSON.parse(basisBytes);
    const libraries = [basis.sealedModelingJar, ...basis.dependencies];
    for (const binding of [...libraries, ...basis.toolchain]) {
      assert.equal(hash(read(binding.path)), binding.sha256, 'Pinned native dependency drift');
    }
    report.classpath = { basisPath, basisSha256: hash(basisBytes),
      libraries, sha256: hash(serialize(libraries)), toolchain: basis.toolchain,
      maintainedDirtyJavaClassesCompiled: false };
    const head = run('committed-mapping-source', 'git', ['-C', 'ibiz-service-hub', 'show',
      'HEAD:libs/ibiz-modeling-core/src/main/java/net/ibizsys/modeling/core/security/SystemAccessManagerBase.java']);
    assert.equal(head.status, 0);
    assert.ok(head.stdout.includes('"aibizhi".equals(iEmployeeContext.getTenant())'));
    assert.ok(head.stdout.includes('return "demo";'));
    report.committedMappingSourceSha256 = hash(head.stdout);
    if (observeCurrent) report.runtimeBefore = await snapshot();
    const privateModel = path.join(output, 'candidate-model');
    const classes = path.join(output, 'classes');
    const cases = path.join(output, 'cases');
    for (const directory of [privateModel, classes, cases]) fs.mkdirSync(directory, { mode: 0o700 });
    const modelBytes = read('scripts/fixtures/ModelingNativeProvisioningModel.json');
    fs.writeFileSync(path.join(privateModel, 'PSSYSTEM.json'), modelBytes, { flag: 'wx', mode: 0o600 });
    const fixture = JSON.parse(modelBytes);
    for (const declaration of [...fixture.getAllPSSysSFPlugins, ...fixture.getAllPSSysUtils]) {
      const target = path.join(privateModel, declaration.dynaModelFilePath);
      fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
      fs.writeFileSync(target, serialize(declaration), { flag: 'wx', mode: 0o600 });
    }
    const toolchain = Object.fromEntries(basis.toolchain.map(binding =>
      [path.basename(binding.path), path.join(workspace, binding.path)]));
    const classpath = libraries.map(binding => path.join(workspace, binding.path)).join(path.delimiter);
    const javaSources = [path.join(workspace, initializerSource),
      path.join(workspace, 'scripts/fixtures/ModelingNativeProvisioningProbe.java')];
    const compilation = run('compile', toolchain.javac, ['-J-Xmx256m', '-J-XX:ActiveProcessorCount=2',
      '--release', '11', '-encoding', 'UTF-8', '-proc:none', '-cp', classpath,
      '-d', classes, ...javaSources]);
    assert.equal(compilation.status, 0, 'Native compilation failed; preserved private logs');
    report.compiledClasses = inventory(classes);
    const execution = run('native-probe', toolchain.java, ['-Xmx384m', '-XX:ActiveProcessorCount=2',
      '-cp', [classes, classpath].join(path.delimiter), 'ModelingNativeProvisioningProbe',
      privateModel, path.join(workspace, modelRoot), cases]);
    assert.equal(execution.status, 0, 'Native candidate execution failed; preserved private logs');
    const results = execution.stdout.split('\n')
      .filter(line => line.startsWith('MODELING_NATIVE_PROVISIONING_JSON='));
    assert.equal(results.length, 1);
    report.nativeResult = JSON.parse(results[0].slice('MODELING_NATIVE_PROVISIONING_JSON='.length));
    assert.equal(report.nativeResult.status, 'PASS_CONTROLLED_NATIVE_FACTORY_INSTALLDATA_CANDIDATE');
    report.status = report.nativeResult.status;
  } catch (error) {
    report.failure = { name: error.name, message: error.message.split('\n')[0] };
  } finally {
    if (observeCurrent && report.runtimeBefore) {
      try {
        report.runtimeAfter = await snapshot();
        report.runtimeUnchanged = JSON.stringify(report.runtimeAfter) === JSON.stringify(report.runtimeBefore);
        if (!report.runtimeUnchanged) report.status = 'FAILED_CURRENT_RUNTIME_DRIFT';
      } catch (error) {
        report.status = 'FAILED_CURRENT_RUNTIME_READBACK';
        report.runtimeReadbackError = error.name;
      }
    }
    report.sourceStable = report.sourceBindings.every(binding => hash(read(binding.path)) === binding.sha256);
    if (modelInventory) {
      const finalInventory = inventory(path.join(workspace, modelRoot));
      report.modelInput.stable = serialize(finalInventory) === serialize(modelInventory);
      report.sourceStable &&= report.modelInput.stable;
    }
    if (!report.sourceStable) report.status = 'FAILED_SOURCE_DRIFT';
    report.finishedAt = new Date().toISOString();
    write('report.private.json', serialize(report));
  }
  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { output: { type: 'string' },
    'skip-current-observation': { type: 'boolean', default: false } }, strict: true });
  assert.ok(values.output, 'Pass --output with a fresh private directory');
  const report = await runProvisioningCandidate({ output: values.output,
    observeCurrent: !values['skip-current-observation'] });
  console.log(JSON.stringify({ status: report.status, passed: report.nativeResult?.passed,
    sourceStable: report.sourceStable, runtimeUnchanged: report.runtimeUnchanged,
    failure: report.failure, sharedProvisioning: false, nativeCRUDViewerAcceptance: false }));
  process.exitCode = report.status.startsWith('PASS_') ? 0 : 1;
}
