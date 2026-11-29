#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { assertNotificationRefreshDelta, modelChecksumList } from './prepare-plm-notification-refresh.mjs';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const artifacts = path.join(workspace, '.artifacts');
const require = createRequire(import.meta.url);
const yamlRoot = path.join(workspace, 'ibiz-app-hub/node_modules/.pnpm/yaml@2.8.0/node_modules/yaml');
const YAML = require(yamlRoot);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const encode = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`);
const fileHash = filename => hash(fs.readFileSync(filename));
export const deployment = 'ibizservicerunner';
export const configurationEntry = 'BOOT-INF/classes/application-auto.yml';
export const providerSha256 = 'aa14fc31c081ddc2960842fadebe4bd21f0d6649ec03f93b10164188381f3965';
const refreshPath = '.artifacts/plm-notification-refresh-20261129-r7';
const refreshSha256 = '074ee0f490313a49440ea22dad7d764ddbd11ae2fdef4169d18b4011b61726ce';
const modelManifestSha256 = '18d9627148d51d6b39a92653b9815487f958bb42febe7adaef1c4d562534110f';
const original = path.join(artifacts, 'plm-wiki-settings-candidate-20261126-r5/plm-provider.candidate.private.jar');
const helperPath = 'scripts/fixtures/PrepareRuntimeArchiveOverlay.java';
const helperSha256 = 'dbda82c828e18a41facd1de8246a4456a2600d6e40c45c6ebd44d8c3c1be63d4';
const jdkRoot = path.join(artifacts, 'local-java-toolchain-20261122-r1/openjdk');
const modelRoot = path.join(workspace, 'plm/model');
const container = 'e2b9db6202c28d519ff0080e67a1cdb4a635bb48793a4c33e5a9267cf0b64546';
const image = 'sha256:3988b0d18f23538b7961bea5e8cb1055c2c9f13d258875c99b34ae8a42758329';

function parseConfiguration(text) {
  const document = YAML.parseDocument(text, { uniqueKeys: true, strict: true });
  assert.equal(document.errors.length, 0, 'Configuration must be valid, unambiguous YAML');
  assert.equal(document.warnings.length, 0, 'YAML warnings require review');
  const value = document.toJS({ maxAliasCount: 0 });
  assert.ok(value && typeof value === 'object' && !Array.isArray(value));
  return { document, value };
}

export function validateNoInstallDataDelta(before, after) {
  const old = parseConfiguration(before).value;
  const next = parseConfiguration(after).value;
  assert.equal(old.ibiz?.servicehub?.initmode, 'auto');
  assert.equal(old.ibiz?.deploysystems?.master?.deploysystemid, '${system.name}');
  assert.equal(old.ibiz?.deploysystems?.[deployment], undefined,
    'An existing explicit local deployment requires another review');
  const expected = structuredClone(old);
  expected.ibiz.deploysystems[deployment] = { installdata: 'FALSE' };
  assert.deepEqual(next, expected, 'Only the exact deployment installdata string may change');
  return { property: `ibiz.deploysystems.${deployment}.installdata`, value: 'FALSE', type: 'string' };
}

export function createNoInstallDataConfiguration(before) {
  const { document } = parseConfiguration(before);
  assert.equal(document.hasIn(['ibiz', 'deploysystems', deployment]), false);
  const scalar = new YAML.Scalar('FALSE');
  scalar.type = YAML.Scalar.QUOTE_DOUBLE;
  document.setIn(['ibiz', 'deploysystems', deployment], document.createNode({}));
  document.setIn(['ibiz', 'deploysystems', deployment, 'installdata'], scalar);
  const trailingNewlines = before.match(/(?:\r?\n)*$/)[0];
  const after = document.toString({ lineWidth: 0 }).replace(/(?:\r?\n)*$/, trailingNewlines);
  validateNoInstallDataDelta(before, after);
  const insertion = '    ibizservicerunner:\n      installdata: "FALSE"\n';
  assert.equal(after.split(insertion).length, 2);
  assert.equal(after.replace(insertion, ''), before, 'Every pre-existing configuration byte must be retained');
  return Buffer.from(after);
}

export function deriveConfigurationOnlyArchiveHelper(source) {
  const guard = String.raw`if (!entry.matches("[A-Za-z0-9_.$+/-]+\\.(class|jar)") || entry.contains("..")) {`;
  assert.equal(source.split(guard).length, 2, 'The reviewed archive helper guard changed');
  return source.replace(guard, `if (!entry.equals("${configurationEntry}")) {`);
}

export function validateConfigurationOnlyArchive(audit, beforeSha256, afterSha256) {
  assert.ok(Array.isArray(audit.entries) && audit.entries.length > 1);
  assert.equal(new Set(audit.entries.map(row => row.entry)).size, audit.entries.length);
  assert.ok(audit.entries.every(row => !row.added && !row.removed &&
    /^[a-f0-9]{64}$/.test(row.beforeSha256) && /^[a-f0-9]{64}$/.test(row.afterSha256)));
  assert.deepEqual(audit.entries.filter(row => row.changed).map(row => row.entry), [configurationEntry]);
  for (const row of audit.entries) {
    assert.equal(row.changed, row.beforeSha256 !== row.afterSha256);
    if (row.entry === configurationEntry) {
      assert.equal(row.beforeSha256, beforeSha256);
      assert.equal(row.afterSha256, afterSha256);
    } else assert.equal(row.beforeSha256, row.afterSha256, 'Unrelated archive payload changed');
  }
}

function treeInventory(root, internalFileLinks = false) {
  const rows = [];
  const visit = relative => {
    for (const entry of fs.readdirSync(path.join(root, relative), { withFileTypes: true })) {
      const name = path.posix.join(relative, entry.name);
      if (entry.isSymbolicLink()) {
        assert.equal(internalFileLinks, true, 'Symlink inputs require independent review');
        const resolved = fs.realpathSync(path.join(root, name));
        assert.ok(resolved.startsWith(fs.realpathSync(root) + path.sep));
        assert.ok(fs.statSync(resolved).isFile(), 'Only internal toolchain file links may be flattened');
      }
      if (entry.isDirectory()) visit(name);
      else {
        assert.ok(entry.isFile() || entry.isSymbolicLink());
        const bytes = fs.readFileSync(path.join(root, name));
        rows.push({ path: name, bytes: bytes.length, sha256: hash(bytes) });
      }
    }
  };
  visit('');
  return rows.sort((a, b) => a.path.localeCompare(b.path));
}

export function validateExactInventory(expected, actual) {
  for (const rows of [expected, actual]) {
    assert.equal(new Set(rows.map(row => row.path)).size, rows.length);
    for (const row of rows) {
      assert.ok(row.path && !path.isAbsolute(row.path) && !row.path.split('/').includes('..'));
      assert.ok(Number.isSafeInteger(row.bytes) && row.bytes >= 0);
      assert.match(row.sha256, /^[a-f0-9]{64}$/);
    }
  }
  assert.deepEqual(actual, expected, 'The complete input inventory drifted');
}

export function inspectMcpStartupHook(system) {
  const utility = system.getAllPSSysUtils.filter(row => row.codeName === 'SysMcpServerUtil');
  assert.equal(utility.length, 1);
  const plugins = system.getAllPSSysSFPlugins.filter(row =>
    row.dynaModelFilePath === utility[0].getPSSysSFPlugin.path);
  assert.equal(plugins.length, 1);
  const plugin = plugins[0];
  assert.equal(plugin.rTObjectName, 'cn.ibizlab.plm.user.plugin.groovy.sysutil.PlmSysMcpServerUtilRuntime');
  assert.equal(plugin.runtimeObject, true);
  assert.match(plugin.templCode, /void onInstall\(\) throws Exception\s*\{\s*prepareAITools\(\);/);
  assert.match(plugin.templCode, /getDataEntityRuntime\("AI_TOOL"\)/);
  assert.match(plugin.templCode, /aiToolDERuntime\.create\(iEntityDTO\)/);
  assert.match(plugin.templCode, /aiToolDERuntime\.sysUpdate\(iEntityDTO\)/);
  assert.match(plugin.templCode, /void onUninstall\(\)/);
  return { utility: utility[0].codeName, plugin: plugin.codeName, runtimeClass: plugin.rTObjectName,
    template: plugin.templCode, templateSha256: hash(plugin.templCode), entityCode: 'AI_TOOL',
    installCallsPrepareAITools: true, createAndUpdatePaths: true, uninstallHasUpdatePath: true,
    actualPhysicalDatasourceAndTenantResolved: false, sideEffectFree: false };
}

function runtimeWitness() {
  const value = JSON.parse(execFileSync('docker', ['inspect', container], { timeout: 10000 }))[0];
  assert.equal(value.Id, container);
  assert.equal(value.Image, image);
  assert.equal(value.Name, '/plmservice');
  assert.equal(value.State.Status, 'running');
  assert.equal(value.State.Health.Status, 'healthy');
  const mount = value.Mounts.find(row => row.Destination === '/app/model');
  assert.equal(mount?.Source, modelRoot);
  assert.equal(mount?.RW, false);
  const served = execFileSync('docker', ['exec', container, 'sha256sum', '/app/plm-provider.jar'],
    { timeout: 10000 }).toString().trim().split(/\s+/)[0];
  assert.equal(served, providerSha256, 'The served provider changed; stop before preparing another baseline');
  return { id: value.Id, image: value.Image, startedAt: value.State.StartedAt,
    restartCount: value.RestartCount, mounts: value.Mounts, path: value.Path, args: value.Args,
    configSha256: hash(encode({ config: value.Config, host: value.HostConfig })),
    providerSha256: served, environment: value.Config.Env };
}

// This runs configuration binding only. It never constructs a Spring application or a system runtime.
export const binderProbe = String.raw`
import groovy.json.JsonSlurper
import groovy.json.JsonOutput
import org.springframework.beans.factory.config.YamlPropertiesFactoryBean
import org.springframework.core.io.FileSystemResource
import org.springframework.core.env.StandardEnvironment
import org.springframework.core.env.PropertiesPropertySource
import org.springframework.core.env.MapPropertySource
import org.springframework.core.env.SystemEnvironmentPropertySource
import org.springframework.boot.context.properties.bind.Binder
import org.springframework.boot.context.properties.bind.Bindable
import net.ibizsys.central.cloud.core.spring.configuration.ServiceHubProperties
import com.baomidou.dynamic.datasource.spring.boot.autoconfigure.DynamicDataSourceProperties
def data = new JsonSlurper().parse(new File(args[0]))
def sources = { files, environment ->
  def env = new StandardEnvironment()
  env.propertySources.remove('systemProperties')
  env.propertySources.remove('systemEnvironment')
  files.each { filename ->
    def yaml = new YamlPropertiesFactoryBean()
    yaml.setResources(new FileSystemResource(filename))
    env.propertySources.addFirst(new PropertiesPropertySource(filename, yaml.getObject()))
  }
  env.propertySources.addFirst(new SystemEnvironmentPropertySource('systemEnvironment', environment))
  return env
}
def bind = { env ->
  def properties = Binder.get(env).bind('ibiz', Bindable.of(ServiceHubProperties)).get()
  def field = ServiceHubProperties.getDeclaredField('dataSourceProperties')
  field.setAccessible(true)
  field.set(properties, new DynamicDataSourceProperties())
  return properties
}
def inspect = { env ->
  def properties = bind(env)
  def id = env.getProperty('system.name')
  assert id == 'ibizservicerunner'
  def parsed = properties.getParsedDeploySystems().get(id)
  assert parsed != null
  assert parsed.getDeploySystemId() == id
  assert parsed.getModelPath() == '/app/model'
  assert parsed.getUpdateDBSchema() == 'false'
  assert parsed.getExtension() == 'false'
  assert properties.getParsedServiceHub().get('localmode').toString() == 'true'
  assert properties.getParsedServiceHub().get('initmode').toString() == 'auto'
  return [systemId:id, modelPath:parsed.getModelPath(), updateDBSchema:parsed.getUpdateDBSchema(),
    extension:parsed.getExtension(), localMode:true, initMode:'auto',
    declaredInstallData:parsed.getInstallData(),
    effectiveInstallData:parsed.getInstallData() ?: net.ibizsys.central.sysutil.ISysUtilRuntimeBase.INSTALLDATAMODE_DEFAULT]
}
def rows = []
def check = { name, env, expected ->
  def row = inspect(env)
  assert row.effectiveInstallData == expected
  rows.add([name:name, expected:expected] + row)
}
check('served-baseline', sources(data.oldFiles, data.environment), 'DEFAULT')
check('exact-candidate', sources(data.candidateFiles, data.environment), 'FALSE')
def unscoped = sources(data.oldFiles, data.environment)
unscoped.propertySources.addAfter('systemEnvironment', new MapPropertySource('unscoped',
  ['ibiz.installdata':'FALSE', 'ibiz.servicehub.installdata':'FALSE']))
check('unscoped-refused', unscoped, 'DEFAULT')
def wrong = sources(data.oldFiles, data.environment)
wrong.propertySources.addAfter('systemEnvironment', new MapPropertySource('wrong-deployment',
  ['ibiz.deploysystems.wrongdeployment.installdata':'FALSE']))
check('wrong-deployment-refused', wrong, 'DEFAULT')
def overridden = new LinkedHashMap(data.environment)
overridden.put('IBIZ_DEPLOYSYSTEMS_IBIZSERVICERUNNER_INSTALLDATA','DEFAULT')
check('lower-precedence-candidate-cannot-beat-environment', sources(data.candidateFiles, overridden), 'DEFAULT')
def cachedEnvironment = sources(data.oldFiles, data.environment)
def cached = bind(cachedEnvironment)
assert cached.getParsedDeploySystems().get('ibizservicerunner').getInstallData() == null
cachedEnvironment.propertySources.addAfter('systemEnvironment', new MapPropertySource('later-local-setting',
  ['ibiz.deploysystems.ibizservicerunner.installdata':'FALSE']))
assert cached.getParsedDeploySystems().get('ibizservicerunner').getInstallData() == null
check('fresh-binding-required-after-cached-parse', cachedEnvironment, 'FALSE')
println JsonOutput.toJson([status:'PASS-REAL-BINDER-SIX-CONTROLS', rows:rows,
  cachedParsedSettingsRemainUnchanged:true, liveSystemObjectInvoked:false,
  springApplicationStarted:false, databaseConnectionOpened:false])
`;

export function prepareNoInstallDataProvider(output) {
  assert.equal(typeof output, 'string');
  const directory = path.resolve(output);
  assert.equal(path.dirname(directory), fs.realpathSync(artifacts));
  assert.match(path.basename(directory), /^plm-no-install-data-provider-[a-z0-9-]+$/);
  assert.equal(fs.existsSync(directory), false, 'Use a fresh private output directory');
  const previousUmask = process.umask(0o077);
  fs.mkdirSync(directory, { mode: 0o700 });
  const write = (relative, bytes) => {
    assert.ok(relative && !path.isAbsolute(relative) && !relative.split('/').includes('..'));
    const target = path.join(directory, relative);
    fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
    fs.writeFileSync(target, bytes, { flag: 'wx', mode: 0o600 });
    return { path: relative, bytes: Buffer.byteLength(bytes), sha256: hash(bytes) };
  };
  const commands = [];
  const run = (executable, args, options = {}) => {
    const result = spawnSync(executable, args, { timeout: 120000, maxBuffer: 32 * 1024 * 1024,
      encoding: 'utf8', ...options });
    const prefix = `commands/${commands.length + 1}`;
    const stdout = write(`${prefix}.stdout.private.log`, result.stdout ?? '');
    const stderr = write(`${prefix}.stderr.private.log`, result.stderr ?? '');
    commands.push({ executable, args, status: result.status, signal: result.signal, stdout, stderr });
    assert.equal(result.error, undefined, 'Private command execution failed; inspect private logs');
    assert.equal(result.status, 0, `Private command failed: ${path.basename(executable)}; inspect ${prefix}`);
    return result.stdout;
  };
  const readBound = (relative, expected) => {
    const bytes = fs.readFileSync(path.join(workspace, relative));
    assert.equal(hash(bytes), expected, `Bound input drifted: ${relative}`);
    write(`provenance/${relative.slice('.artifacts/'.length)}`, bytes);
    return JSON.parse(bytes);
  };
  const report = { contract: 'plm-configuration-only-no-install-data-provider-v1', status: 'FAILED',
    serviceMutations: 0, configurationSourceWrites: 0, modelSourceWrites: 0, databaseWrites: 0,
    applicationClassesCompiled: false, applicationClassesReplaced: false,
    nativeReloadInvoked: false, serviceRestarted: false, containerCreated: false, imagePulled: false,
    featureAcceptance: false, commands, startedAt: new Date().toISOString() };
  try {
    const refresh = readBound(`${refreshPath}/report.private.json`, refreshSha256);
    assert.equal(refresh.status, 'PREPARED-BLOCKED-DEFAULT-INSTALLDATA-SIDE-EFFECTS');
    assert.equal(refresh.configuration.providerSha256, providerSha256);
    const currentManifest = readBound(`${refreshPath}/candidate-manifest.private.json`, modelManifestSha256);
    const startupManifest = readBound('.artifacts/plm-wiki-reload-prepare-20261126-r3/model-manifest.private.json',
      'eb93786974dc0eb0559d527ecb04a065cc11e3e14f8ba09d6ebe869d5cb9a7d0');
    const startup = readBound(refresh.baseline.startupPlan,
      'c93cff3e868399a66e130041c58bd66c7ee3d9887c3d456249961f206228d877');
    const applied = readBound(refresh.baseline.startupApply,
      '2d7a5d435d8c3e8a8c35ee440d412f72d2b1cb77f91ecb336ede6da1cdbd1771');
    assert.equal(fileHash(original), providerSha256);
    assert.equal(fileHash(path.join(workspace, helperPath)), helperSha256);
    report.before = runtimeWitness();
    assert.equal(report.before.startedAt, refresh.baseline.runtimeStartedAt);
    assert.equal(applied.after.binding.container, report.before.id);
    assert.equal(applied.after.binding.image, report.before.image);
    assert.equal(applied.after.lifecycle.startedAt, report.before.startedAt);
    assert.equal(applied.planSha256, fileHash(path.join(workspace, refresh.baseline.startupPlan)));
    const environment = Object.fromEntries(report.before.environment.map(item => {
      const index = item.indexOf('=');
      assert.ok(index > 0);
      return [item.slice(0, index), item.slice(index + 1)];
    }));
    assert.equal(environment.IBIZ_DEPLOYSYSTEMS_IBIZSERVICERUNNER_INSTALLDATA, undefined);
    write('configuration/environment.private.json', encode(environment));
    validateExactInventory(currentManifest, treeInventory(modelRoot));
    assert.equal(currentManifest.length, 13725);
    assertNotificationRefreshDelta(startupManifest, currentManifest);
    const sorted = run('docker', ['exec', '-i', container, 'sort', '-z'], {
      input: startupManifest.map(row => `/app/model/${row.path}`).join('\0') + '\0',
    }).split('\0').filter(Boolean);
    const checksums = modelChecksumList(startupManifest, sorted);
    assert.equal(hash(checksums), startup.wikiInputs.modelInventorySha256);
    write('recovery/startup-checksums.private.txt', checksums);
    for (const row of currentManifest) {
      const bytes = fs.readFileSync(path.join(modelRoot, row.path));
      assert.equal(hash(bytes), row.sha256);
      assert.equal(bytes.length, row.bytes);
      write(`recovery/current-model/${row.path}`, bytes);
    }
    write('recovery/current-model-manifest.private.json', encode(currentManifest));
    for (const row of startupManifest) {
      const bytes = fs.readFileSync(path.join(workspace, refreshPath, 'baseline', row.path));
      assert.equal(hash(bytes), row.sha256);
      assert.equal(bytes.length, row.bytes);
    }
    const baselineSystem = fs.readFileSync(path.join(workspace, refreshPath, 'baseline/PSSYSTEM.json'));
    write('recovery/optional-template-rollback/PSSYSTEM.json', baselineSystem);
    const templateRollbackManifest = currentManifest.map(row => row.path === 'PSSYSTEM.json'
      ? { ...row, bytes: baselineSystem.length, sha256: hash(baselineSystem) } : row);
    write('recovery/optional-template-rollback-manifest.private.json', encode(templateRollbackManifest));
    report.recovery = { oldProvider: write('recovery/plm-provider.old.private.jar', fs.readFileSync(original)),
      currentModel: { root: 'recovery/current-model', files: currentManifest.length,
        manifest: 'recovery/current-model-manifest.private.json', sha256: modelManifestSha256 },
      optionalTemplateRollback: { overlay: 'recovery/optional-template-rollback/PSSYSTEM.json',
        manifest: 'recovery/optional-template-rollback-manifest.private.json',
        sha256: hash(encode(templateRollbackManifest)), approvedIdeaFormRemovalPreserved: true },
      oldProviderReintroducesDefault: true, automaticRecoveryAuthorized: false };
    const extraSources = [
      'scripts/prepare-plm-no-install-data-provider.mjs',
      'scripts/tests/prepare-plm-no-install-data-provider.test.mjs', helperPath,
      'plm/backend/plm-provider/src/main/java/cn/ibizlab/plm/RuntimeApplication.java',
      'ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/spring/rt/ServiceHub.java',
      'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/central/sysutil/SysUtilRuntimeBase.java',
      'ibiz-service-hub/libs/ibiz-plugin-ai/src/main/java/net/ibizsys/central/plugin/ai/sysutil/SysMcpServerUtilRuntimeBase.java',
      'ibiz-service-hub/libs/ibiz-plugin-liquibase/src/main/java/net/ibizsys/central/plugin/liquibase/spring/LiquibaseTool.java',
    ];
    report.sources = [...new Set([...refresh.sources.map(row => row.path), ...extraSources])].map(relative => {
      const bytes = fs.readFileSync(path.join(workspace, relative));
      const bound = refresh.sources.find(row => row.path === relative);
      if (bound) assert.equal(hash(bytes), bound.sha256, `Reviewed authority drifted: ${relative}`);
      return { source: relative, ...write(`executed-source/${relative}`, bytes) };
    });
    const snapshotTools = (root, relative) => {
      const inventory = treeInventory(root, true);
      const flattenedLinks = [];
      for (const row of inventory) {
        const source = path.join(root, row.path);
        if (fs.lstatSync(source).isSymbolicLink()) {
          flattenedLinks.push({ path: row.path, target: fs.readlinkSync(source) });
        }
        const bytes = fs.readFileSync(source);
        assert.equal(hash(bytes), row.sha256);
        write(`${relative}/${row.path}`, bytes);
        if (fs.statSync(source).mode & 0o100) fs.chmodSync(path.join(directory, relative, row.path), 0o700);
      }
      validateExactInventory(inventory, treeInventory(path.join(directory, relative)));
      validateExactInventory(inventory, treeInventory(root, true));
      return { source: root, root: relative, files: inventory.length, flattenedInternalFileLinks: flattenedLinks,
        manifest: write(`${relative}-manifest.private.json`, encode(inventory)) };
    };
    report.toolchain = { nodeVersion: process.version,
      node: write('toolchain/node', fs.readFileSync(process.execPath)),
      yaml: snapshotTools(yamlRoot, 'toolchain/yaml'),
      jdk: snapshotTools(jdkRoot, 'toolchain/openjdk') };
    fs.chmodSync(path.join(directory, 'toolchain/node'), 0o700);
    const java = path.join(jdkRoot, 'bin/java');
    const javac = path.join(jdkRoot, 'bin/javac');
    report.toolchain.version = run(java, ['-version']);
    for (const program of ['docker', 'unzip']) {
      const resolved = fs.realpathSync(execFileSync('which', [program], { encoding: 'utf8' }).trim());
      report.toolchain[program] = write(`toolchain/${program}`, fs.readFileSync(resolved));
    }
    report.mountInputs = report.before.mounts.map(mount => {
      if (mount.Destination === '/app/model') return { ...mount, fullModelManifestSha256: modelManifestSha256 };
      assert.equal(mount.Type, 'bind');
      assert.ok(fs.lstatSync(mount.Source).isFile());
      return { ...mount, snapshot: write(`mount-inputs/${path.basename(mount.Source)}`, fs.readFileSync(mount.Source)) };
    });
    const archiveSource = deriveConfigurationOnlyArchiveHelper(fs.readFileSync(path.join(workspace, helperPath), 'utf8'));
    write('tools/PrepareRuntimeArchiveOverlay.java', archiveSource);
    run(javac, ['-d', path.join(directory, 'tools'), path.join(directory, 'tools/PrepareRuntimeArchiveOverlay.java')]);
    const archive = args => JSON.parse(run(java, ['-Xmx768m', '-XX:ActiveProcessorCount=2',
      '-cp', path.join(directory, 'tools'), 'PrepareRuntimeArchiveOverlay', ...args]));
    fs.mkdirSync(path.join(directory, 'dependencies'), { mode: 0o700 });
    report.dependencies = archive(['extract', original, path.join(directory, 'dependencies')]).dependencies;
    assert.equal(report.dependencies.length, 488);
    const classpath = JSON.parse('[' + run('unzip', ['-p', original, 'BOOT-INF/classpath.idx'])
      .trim().split(/\r?\n/).map(line => {
        assert.ok(line.startsWith('- "'));
        return line.slice(2);
      }).join(',') + ']');
    const ordered = classpath.map(entry => {
      const matches = report.dependencies.filter(row => row.entry === entry || path.basename(row.entry) === entry);
      assert.equal(matches.length, 1);
      return matches[0];
    });
    assert.equal(new Set(ordered.map(row => row.entry)).size, report.dependencies.length);
    const oldFiles = ['application.yml', 'application-sys.yml', 'application-auto.yml'].map(name => {
      const bytes = Buffer.from(run('unzip', ['-p', original, `BOOT-INF/classes/${name}`]));
      assert.equal(hash(bytes), refresh.configuration.properties.find(row => row.path.endsWith(`/${name}`)).sha256);
      write(`configuration/old/${name}`, bytes);
      return path.join(directory, 'configuration/old', name);
    });
    const beforeConfig = fs.readFileSync(oldFiles[2]);
    const candidateConfig = createNoInstallDataConfiguration(beforeConfig.toString());
    report.setting = validateNoInstallDataDelta(beforeConfig.toString(), candidateConfig.toString());
    report.setting.preexistingConfigurationBytesRetained = true;
    write('configuration/overlay-application-auto.private.yml', candidateConfig);
    const candidatePath = path.join(directory, 'plm-provider.candidate.private.jar');
    const overlayArgs = target => ['overlay', original, target,
      `${configurationEntry}=${path.join(directory, 'configuration/overlay-application-auto.private.yml')}`];
    report.archiveAudit = archive(overlayArgs(candidatePath));
    validateConfigurationOnlyArchive(report.archiveAudit, hash(beforeConfig), hash(candidateConfig));
    write('archive-audit.private.json', encode(report.archiveAudit));
    const secondPath = path.join(directory, 'reproducibility/plm-provider.candidate.private.jar');
    fs.mkdirSync(path.dirname(secondPath), { mode: 0o700 });
    const secondAudit = archive(overlayArgs(secondPath));
    assert.deepEqual(secondAudit, report.archiveAudit);
    assert.equal(fileHash(secondPath), fileHash(candidatePath), 'Repeated archive builds must be byte-identical');
    for (const forbidden of ['BOOT-INF/classes/other.yml', 'BOOT-INF/classes/cn/ibizlab/plm/RuntimeApplication.class',
      'BOOT-INF/lib/plm-core-v1.0.2.jar']) {
      const forbiddenPath = path.join(directory, `forbidden-${path.basename(forbidden)}.private.jar`);
      const result = spawnSync(java, ['-cp', path.join(directory, 'tools'), 'PrepareRuntimeArchiveOverlay',
        'overlay', original, forbiddenPath, `${forbidden}=${oldFiles[2]}`],
      { encoding: 'utf8', timeout: 30000, maxBuffer: 1024 * 1024 });
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /Unsafe overlay entry/);
      assert.equal(fs.existsSync(forbiddenPath), false);
    }
    report.archiveControls = { byteIdenticalRebuild: true, otherYamlRefused: true,
      applicationClassRefused: true, nestedModuleRefused: true };
    const candidateFiles = oldFiles.map((filename, index) => {
      const name = path.basename(filename);
      const bytes = Buffer.from(run('unzip', ['-p', candidatePath, `BOOT-INF/classes/${name}`]));
      assert.equal(hash(bytes), index === 2 ? hash(candidateConfig) : fileHash(filename));
      write(`configuration/candidate/${name}`, bytes);
      return path.join(directory, 'configuration/candidate', name);
    });
    write('configuration/binder-probe.private.groovy', binderProbe);
    write('configuration/binder-input.private.json', encode({ oldFiles, candidateFiles, environment }));
    report.binding = JSON.parse(run(java, ['-Xmx512m', '-XX:ActiveProcessorCount=2',
      '-Dgroovy.grape.enable=false', '-cp', ordered.map(row => row.file).join(path.delimiter),
      'groovy.ui.GroovyMain', path.join(directory, 'configuration/binder-probe.private.groovy'),
      path.join(directory, 'configuration/binder-input.private.json')]).trim().split('\n').at(-1));
    assert.equal(report.binding.status, 'PASS-REAL-BINDER-SIX-CONTROLS');
    const applicationClass = Buffer.from(execFileSync('unzip', ['-p', original,
      'BOOT-INF/classes/cn/ibizlab/plm/RuntimeApplication.class']));
    write('startup/cn/ibizlab/plm/RuntimeApplication.class', applicationClass);
    const javap = path.join(jdkRoot, 'bin/javap');
    const runtimeDump = run(javap, ['-p', '-c', '-v', '-classpath', path.join(directory, 'startup'),
      'cn.ibizlab.plm.RuntimeApplication']);
    write('startup/RuntimeApplication.javap.private.txt', runtimeDump);
    assert.match(runtimeDump, /SpringApplication.run/);
    assert.doesNotMatch(runtimeDump, /CommandLineRunner|ApplicationRunner|PostConstruct/);
    const dumps = {};
    for (const name of ['net.ibizsys.central.cloud.core.ServiceHubBase',
      'net.ibizsys.central.cloud.core.spring.rt.ServiceHub', 'net.ibizsys.central.SystemRuntime',
      'net.ibizsys.central.sysutil.SysUtilRuntimeBase']) {
      dumps[name] = run(javap, ['-p', '-c', '-classpath', ordered.map(row => row.file).join(path.delimiter), name]);
      write(`startup/${name}.javap.private.txt`, dumps[name]);
    }
    const hubDump = dumps['net.ibizsys.central.cloud.core.ServiceHubBase'];
    const guard = hubDump.slice(hubDump.indexOf('protected void registerSystemRuntime('),
      hubDump.indexOf('public void registerSystemRuntime(java.lang.String'));
    assert.match(guard, /DeploySystem.getInstallData:[\s\S]*String DEFAULT[\s\S]*String FALSE[\s\S]*equalsIgnoreCase:[\s\S]*ifne[\s\S]*ISystemRuntime.installData:/);
    assert.match(hubDump, /ISystemRuntime.init:[\s\S]*Method registerSystemRuntime:\(Lnet\/ibizsys/);
    assert.match(dumps['net.ibizsys.central.cloud.core.spring.rt.ServiceHub'],
      /implements[\s\S]*ApplicationRunner/);
    assert.match(dumps['net.ibizsys.central.cloud.core.spring.rt.ServiceHub'],
      /public void run\(org.springframework.boot.ApplicationArguments\)[\s\S]*Method install:\(\)V/);
    const systemDump = dumps['net.ibizsys.central.SystemRuntime'];
    assert.match(systemDump, /Method onInit:\(\)V[\s\S]*Method onBeforeStart:\(\)V[\s\S]*Method onStart:\(\)V[\s\S]*Method onAfterStart:\(\)V/);
    const startDump = systemDump.slice(systemDump.indexOf('protected void onStart()'),
      systemDump.indexOf('public void installData('));
    assert.match(startDump, /getAllPSSysUtils[\s\S]*ISysUtilRuntime.install:\(\)V/);
    assert.match(dumps['net.ibizsys.central.sysutil.SysUtilRuntimeBase'],
      /public synchronized void install\(\)[\s\S]*Method onInstall:\(\)V/);
    const mcp = inspectMcpStartupHook(JSON.parse(fs.readFileSync(path.join(modelRoot, 'PSSYSTEM.json'))));
    write('startup/PlmSysMcpServerUtilRuntime.model.private.groovy', mcp.template);
    delete mcp.template;
    report.startupReview = { actualProviderApplicationClassSha256: hash(applicationClass),
      applicationMainCallsSpringApplication: true, applicationClassCustomRunnerObserved: false,
      serviceHubApplicationRunnerCallsInstall: true, systemInitCallsOnStartBeforeInstallDataGuard: true,
      remainingHooks: ['ServiceHub postConstruct and onInstall, plugin preparation and datasource registration',
        'SystemRuntime onInit/onBeforeStart/onStart/onAfterStart, database and subsystem install hooks',
        'Module, template, search, BI and utility install hooks; timers and asynchronous work',
        'Spring component and Liquibase adapter initialization'],
      independentModelHook: mcp,
      allInitializationSideEffectFreeProved: false, independentTransitionReviewRequired: true };
    report.candidate = { path: 'plm-provider.candidate.private.jar',
      bytes: fs.statSync(candidatePath).size, sha256: fileHash(candidatePath),
      onlyChangedEntry: configurationEntry, beforeConfigurationSha256: hash(beforeConfig),
      afterConfigurationSha256: hash(candidateConfig), modelManifestSha256 };
    report.executionGate = { authorized: false, transitionPerformed: false,
      requires: ['Explicit bounded permission to replace only the existing provider and restart the existing PLM process',
        'Separate permission for any recovery transition; the consumed UAA restart grants no PLM authorization',
        'Exclusive PLM business window and fresh exact container/provider/configuration/all-model checks',
        'Resolve the independent MCP onInstall/onUninstall AI_TOOL create/update path and its real datasource/tenant scope',
        'Review actual startup hooks independently and establish consistent read-only physical before/after snapshots',
        'Resolve or rehearse remaining writes on an owned restored clone under separate resource authorization',
        'Preserve mount inputs, original provider and full model snapshots; define stop and recovery decision points'],
      recovery: ['Stop if any preflight bytes or container lifecycle differs from this seal',
        'After failure retain logs and physical state; do not retry reload/restart automatically',
        'Compare current provider to exact candidate before any authorized old-provider restoration',
        'Use recovery/current-model for the complete pretransition model; never restore the historical whole tree',
        'Any optional template rollback uses its manifest and preserves the approved idea form removal',
        'Old-provider restoration reintroduces DEFAULT; a recovery restart requires its own installation/hook gate',
        'Provider/model rollback cannot undo database, notification, external-service or filesystem side effects'],
      acceptance: ['Read back actual served bytes and resolved process settings after a permitted process transition',
        'Run genuine notification delivery and cleanup for zh-CN/English desktop/mobile, roles and refusal cases',
        'Resolve missing actor text; candidate preparation closes no capability item'] };
    validateExactInventory(currentManifest, treeInventory(modelRoot));
    validateExactInventory(currentManifest, treeInventory(path.join(directory, 'recovery/current-model')));
    report.sources.forEach(row => assert.equal(fileHash(path.join(workspace, row.source)), row.sha256));
    report.dependencies.forEach(row => assert.equal(fileHash(row.file), row.sha256));
    for (const tool of [report.toolchain.yaml, report.toolchain.jdk]) {
      validateExactInventory(JSON.parse(fs.readFileSync(path.join(directory, tool.manifest.path))),
        treeInventory(tool.source, true));
    }
    for (const mount of report.mountInputs) {
      if (mount.snapshot) assert.equal(fileHash(mount.Source), mount.snapshot.sha256);
    }
    assert.equal(fileHash(original), providerSha256);
    report.after = runtimeWitness();
    assert.deepEqual(report.after, report.before, 'Shared runtime changed during preparation');
    const manifest = { contract: report.contract, candidate: report.candidate, recovery: report.recovery,
      setting: report.setting, before: report.before, modelFiles: currentManifest.length,
      sourceBindings: report.sources, toolchain: report.toolchain, binding: report.binding,
      mountInputs: report.mountInputs, startupReview: report.startupReview,
      privateFiles: treeInventory(directory), executionGate: report.executionGate };
    report.manifest = write('candidate-manifest.private.json', encode(manifest));
    report.status = 'PREPARED-CONFIGURATION-ONLY-NOT-DEPLOYED-TRANSITION-GATED';
  } catch (error) {
    report.failure = error.message;
    throw error;
  } finally {
    report.finishedAt = new Date().toISOString();
    write('report.private.json', encode(report));
    process.umask(previousUmask);
  }
  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { values } = parseArgs({ strict: true, options: { output: { type: 'string' } } });
    const report = prepareNoInstallDataProvider(values.output);
    console.log(JSON.stringify({ status: report.status, candidate: report.candidate, manifest: report.manifest,
      report: { path: path.join(path.resolve(values.output), 'report.private.json'),
        sha256: fileHash(path.join(path.resolve(values.output), 'report.private.json')) },
      serviceMutations: report.serviceMutations, featureAcceptance: false }));
  } catch (error) {
    console.error(`No-install-data provider preparation failed: ${error.message}`);
    process.exitCode = 1;
  }
}
