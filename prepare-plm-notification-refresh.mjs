#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import Module, { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkEscapedIdeaAssigneeTemplates } from './prepare-idea-assignee-template-escaping.mjs';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const artifacts = path.join(workspace, '.artifacts');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const json = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`);
const baselineManifestPath = '.artifacts/plm-wiki-reload-prepare-20261126-r3/model-manifest.private.json';
const startupPlanPath = '.artifacts/existing-runtime-prepare-wikisettings-20261126-r5/prepared.private.json';
const startupApplyPath = '.artifacts/existing-runtime-apply-wikisettings-20261126-r5/report.private.json';
const modelRoot = path.join(workspace, 'plm/model');
const ideaPath = 'PSSYSAPPS/plmweb/PSAPPDATAENTITIES/idea.json';
const containerId = 'e2b9db6202c28d519ff0080e67a1cdb4a635bb48793a4c33e5a9267cf0b64546';
const imageId = 'sha256:3988b0d18f23538b7961bea5e8cb1055c2c9f13d258875c99b34ae8a42758329';

export function modelChecksumList(manifest, sortedPaths) {
  assert.equal(manifest.length, sortedPaths.length);
  assert.equal(new Set(sortedPaths).size, manifest.length);
  const byPath = new Map(manifest.map(row => [`/app/model/${row.path}`, row]));
  assert.equal(byPath.size, manifest.length);
  return Buffer.from(sortedPaths.map(filename => {
    const row = byPath.get(filename);
    assert.ok(row, 'The sorted checksum list must contain only manifest files');
    assert.match(row.sha256, /^[a-f0-9]{64}$/);
    assert.ok(Number.isSafeInteger(row.bytes) && row.bytes > 0);
    return `${row.sha256}  ${filename}\n`;
  }).join(''));
}

export function assertNotificationRefreshDelta(baseline, candidate) {
  assert.equal(baseline.length, candidate.length);
  const before = new Map(baseline.map(row => [row.path, row]));
  assert.equal(before.size, baseline.length);
  assert.equal(new Set(candidate.map(row => row.path)).size, candidate.length);
  const changes = candidate.filter(row => {
    assert.ok(before.has(row.path), 'A refresh cannot introduce another model file');
    return before.get(row.path).sha256 !== row.sha256;
  });
  assert.deepEqual(changes.map(row => row.path).sort(), [ideaPath, 'PSSYSTEM.json'].sort());
  return changes.map(row => ({ path: row.path, baseline: before.get(row.path), candidate: row }));
}

export function assertNotificationIdeaAuthorityDelta(previous, candidate) {
  const expected = structuredClone(previous);
  const logics = expected.getAllPSAppDEUILogics.filter(row => row.codeName === 'create_and_relation_customer');
  assert.equal(logics.length, 1);
  const logic = logics[0];
  assert.deepEqual(logic.getPSDEUILogicParams.map(row => row.codeName), ['idea', 'view', 'dto', 'form', 'Default']);
  assert.ok(!JSON.stringify(logic.getPSDEUILogicNodes).includes('uiLogic.form'));
  logic.getPSDEUILogicParams = logic.getPSDEUILogicParams.filter(row => row.codeName !== 'form');
  assert.deepEqual(candidate, expected, 'Only the previously approved unused form declaration may change');
}

function inspectRuntime() {
  const current = JSON.parse(execFileSync('docker', ['inspect', containerId], { timeout: 10000 }))[0];
  assert.equal(current.Id, containerId);
  assert.equal(current.Image, imageId);
  assert.equal(current.Name, '/plmservice');
  assert.equal(current.State.Status, 'running');
  assert.equal(current.State.Health.Status, 'healthy');
  assert.equal(current.Mounts.find(row => row.Destination === '/app/model')?.Source, modelRoot);
  return current;
}

function snapshotTree() {
  const rows = [];
  const visit = directory => {
    for (const entry of fs.readdirSync(path.join(modelRoot, directory), { withFileTypes: true })) {
      const relative = path.posix.join(directory, entry.name);
      assert.equal(entry.isSymbolicLink(), false);
      if (entry.isDirectory()) visit(relative);
      else {
        assert.ok(entry.isFile());
        const bytes = fs.readFileSync(path.join(modelRoot, relative));
        rows.push({ path: relative, bytes: bytes.length, sha256: sha(bytes) });
      }
    }
  };
  visit('');
  return rows.sort((left, right) => left.path.localeCompare(right.path));
}

function nativeConfigurationProbe(directory, runtime, write) {
  const dependencyPath = '.artifacts/plm-publication-provider-candidate-20261123-r4/report.private.json';
  const dependencyBytes = fs.readFileSync(path.join(workspace, dependencyPath));
  assert.equal(sha(dependencyBytes), '57b4be760a3f0ec4e90d14fa851bee318ad337206b65fe5df74fa2fbabe65b24');
  const dependencies = JSON.parse(dependencyBytes);
  dependencies.dependencies.forEach(row => assert.equal(sha(fs.readFileSync(row.file)), row.sha256));
  const providerPath = path.join(artifacts, 'plm-wiki-settings-candidate-20261126-r5/plm-provider.candidate.private.jar');
  assert.equal(sha(fs.readFileSync(providerPath)), 'aa14fc31c081ddc2960842fadebe4bd21f0d6649ec03f93b10164188381f3965');
  const servedProvider = execFileSync('docker', ['exec', containerId, 'sha256sum', '/app/plm-provider.jar'],
    { timeout: 10000 }).toString().trim().split(/\s+/)[0];
  assert.equal(servedProvider, sha(fs.readFileSync(providerPath)));
  const properties = ['application.yml', 'application-sys.yml', 'application-auto.yml'].map(name => {
    const bytes = execFileSync('unzip', ['-p', providerPath, `BOOT-INF/classes/${name}`], { maxBuffer: 1024 * 1024 });
    write(`configuration/${name}`, bytes);
    return { path: path.join(directory, 'configuration', name), sha256: sha(bytes) };
  });
  const environment = Object.fromEntries(runtime.Config.Env.map(item => {
    const at = item.indexOf('=');
    return [item.slice(0, at), item.slice(at + 1)];
  }));
  assert.equal(environment.IBIZ_SERVICEHUB_LOCALMODE, 'true');
  assert.equal(environment.IBIZ_SERVICEHUB_INITMODE, 'auto');
  assert.equal(environment.IBIZ_DEPLOYSYSTEMS_IBIZSERVICERUNNER_UPDATEDBSCHEMA, 'false');
  assert.equal(environment.IBIZ_DEPLOYSYSTEMS_IBIZSERVICERUNNER_EXTENSION, 'false');
  assert.equal(environment.IBIZ_DEPLOYSYSTEMS_IBIZSERVICERUNNER_MODELPATH, '/app/model');
  write('configuration/environment.private.json', json(environment));
  write('configuration/probe.groovy', String.raw`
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
def env = new StandardEnvironment()
env.propertySources.remove('systemProperties')
env.propertySources.remove('systemEnvironment')
args.drop(1).each { filename ->
  def yaml = new YamlPropertiesFactoryBean()
  yaml.setResources(new FileSystemResource(filename))
  env.propertySources.addFirst(new PropertiesPropertySource(filename, yaml.getObject()))
}
env.propertySources.addFirst(new SystemEnvironmentPropertySource('systemEnvironment',
  new JsonSlurper().parse(new File(args[0]))))
def properties = Binder.get(env).bind('ibiz', Bindable.of(ServiceHubProperties)).get()
def datasource = ServiceHubProperties.getDeclaredField('dataSourceProperties')
datasource.setAccessible(true)
datasource.set(properties, new DynamicDataSourceProperties())
def systemId = env.getProperty('system.name')
def parsed = properties.getParsedDeploySystems().get(systemId)
assert parsed != null
env.propertySources.addAfter('systemEnvironment', new MapPropertySource('proposed-local-property-only',
  [('ibiz.deploysystems.' + systemId + '.installdata'):'FALSE']))
def proposed = Binder.get(env).bind('ibiz', Bindable.of(ServiceHubProperties)).get()
datasource.set(proposed, new DynamicDataSourceProperties())
assert proposed.getParsedDeploySystems().get(systemId).getInstallData() == 'FALSE'
println JsonOutput.toJson([binding:'real-Spring-Boot-Binder-and-ServiceHubProperties',
  liveSystemObjectInvoked:false, systemId:systemId, modelPath:parsed.getModelPath(),
  updateDBSchema:parsed.getUpdateDBSchema(), extension:parsed.getExtension(),
  declaredInstallData:parsed.getInstallData(),
  effectiveInstallData:parsed.getInstallData() ?: net.ibizsys.central.sysutil.ISysUtilRuntimeBase.INSTALLDATAMODE_DEFAULT,
  proposedLocalInstallData:proposed.getParsedDeploySystems().get(systemId).getInstallData(),
  proposedLocalPropertyOnly:true,
  localMode:properties.getParsedServiceHub().get('localmode')])
`);
  const result = spawnSync(dependencies.compilation.command.executable,
    ['-Xmx512m', '-XX:ActiveProcessorCount=2', '-Dgroovy.grape.enable=false',
      '-cp', dependencies.dependencies.map(row => row.file).join(path.delimiter), 'groovy.ui.GroovyMain',
      path.join(directory, 'configuration/probe.groovy'), path.join(directory, 'configuration/environment.private.json'),
      ...properties.map(row => row.path)], { encoding: 'utf8', timeout: 60000, maxBuffer: 4 * 1024 * 1024 });
  write('configuration/probe.stdout.private.log', result.stdout ?? '');
  write('configuration/probe.stderr.private.log', result.stderr ?? '');
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, 'The genuine configuration binding probe must succeed');
  const configuration = JSON.parse(result.stdout.trim().split('\n').at(-1));
  assert.equal(configuration.updateDBSchema, 'false');
  assert.equal(configuration.extension, 'false');
  assert.equal(configuration.modelPath, '/app/model');
  assert.equal(configuration.proposedLocalInstallData, 'FALSE');
  return { ...configuration, providerSha256: servedProvider, properties };
}

async function readNormalUiSystemInfo(directory, systemId, write) {
  const helperPath = path.join(workspace, 'plm-e2e/tests/current-owned-product-helper.ts');
  const projectRequire = createRequire(path.join(workspace, 'plm-e2e/package.json'));
  const ts = projectRequire('typescript');
  const helperModule = new Module(helperPath);
  helperModule.filename = helperPath;
  helperModule.paths = Module._nodeModulePaths(path.dirname(helperPath));
  helperModule._compile(ts.transpileModule(fs.readFileSync(helperPath, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText, helperPath);
  const helper = helperModule.exports;
  const credentials = JSON.parse(fs.readFileSync(path.join(artifacts,
    'current-business-actors-20261122-r1/credentials.private.json')));
  const testInfo = { project: { name: 'notification-refresh-readonly-preflight',
    use: { locale: 'zh-CN', viewport: { width: 1440, height: 900 } } },
  outputPath: (...parts) => path.join(directory, 'browser', ...parts) };
  fs.mkdirSync(testInfo.outputPath(), { mode: 0o700 });
  const evidence = helper.createProductEvidence(testInfo, 'notification-refresh-readonly-preflight', credentials);
  evidence.contract = 'plm-notification-refresh-readonly-system-info-v1';
  const browser = await projectRequire('@playwright/test').chromium.launch({
    executablePath: '/usr/bin/google-chrome', headless: true });
  let session;
  try {
    session = await helper.loginProductSession(browser, credentials, evidence, 'zh-CN', testInfo,
      { businessEventMode: 'observe' });
    const identity = await session.identity();
    const url = `http://127.0.0.1:30251/${systemId}/devops/GETSYSTEMINFO`;
    const response = await session.context.request.post(url, { headers: await session.headers(), data: {} });
    const bytes = await response.body();
    const value = bytes.length ? JSON.parse(bytes) : null;
    write('browser/system-info-response.private.json', bytes);
    const info = { url, method: 'POST', status: response.status(), responseSha256: sha(bytes),
      normalUiLogin: true, tokenInjected: false, manufacturedIdentityHeaders: false, identity,
      superuserGateAccepted: response.status() === 200, response: value };
    evidence.stages.getSystemInfo = info;
    await session.page.waitForLoadState('networkidle');
    await session.quiet();
    await session.close();
    session = undefined;
    evidence.unexpectedConsoleErrors = helper.classifyProductConsole(evidence).unexpected;
    assert.equal(evidence.unexpectedConsoleErrors.length, 0);
    assert.equal(evidence.pageErrors.length, 0);
    assert.equal(evidence.failedRequests.length, 0);
    assert.equal(evidence.captureErrors.length, 0);
    evidence.status = 'PASS-READONLY-SYSTEM-INFO-NOT-BUSINESS-ACCEPTANCE';
    return info;
  } finally {
    if (session) await session.close();
    await browser.close();
    evidence.finishedAt = new Date().toISOString();
    write('browser/evidence.private.json', json(evidence));
  }
}

export async function prepareNotificationRefresh(output) {
  const directory = path.resolve(output);
  assert.equal(path.dirname(directory), artifacts);
  assert.match(path.basename(directory), /^plm-notification-refresh-[a-z0-9-]+$/);
  assert.equal(fs.existsSync(directory), false);
  fs.mkdirSync(directory, { mode: 0o700 });
  const write = (relative, bytes) => {
    assert.ok(relative && !path.isAbsolute(relative) && !relative.split('/').includes('..'));
    const target = path.join(directory, relative);
    fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
    fs.writeFileSync(target, bytes, { flag: 'wx', mode: 0o600 });
  };
  const report = { contract: 'plm-exact-baseline-notification-refresh-plan-v1', status: 'FAILED',
    serviceMutations: 0, databaseWrites: 0, modelSourceWrites: 0, containerCreate: false, imagePull: false,
    nativeReloadInvoked: false, featureAcceptance: false };
  try {
    const sourcePaths = [
      'scripts/prepare-plm-notification-refresh.mjs', 'scripts/tests/prepare-plm-notification-refresh.test.mjs',
      'scripts/prepare-idea-assignee-template-escaping.mjs', 'plm-e2e/tests/current-owned-product-helper.ts',
      'ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/ServiceHubBase.java',
      'ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/spring/controller/GatewayRestController.java',
      'ibiz-service-hub/libs/ibiz-plugin-autoconfigure/src/main/java/net/ibizsys/central/cloud/core/spring/configuration/ServiceHubProperties.java',
      'ibiz-service-hub/libs/ibiz-plugin-autoconfigure/src/main/java/net/ibizsys/central/cloud/core/spring/configuration/ServiceHubSettingLoader.java',
      'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/central/SystemRuntime.java',
      'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/central/sysutil/ISysUtilRuntimeBase.java',
      'ibiz-service-hub/libs/ibiz-plugin-extension/src/main/java/net/ibizsys/central/plugin/extension/sysutil/SysPSDEModelUtilRuntimeBase.java',
      'ibiz-service-hub/libs/ibiz-plugin-extension/src/main/java/net/ibizsys/central/plugin/extension/sysutil/addin/PSDEDataRelationSyncTool.java',
      'plm/backend/plm-core/src/main/groovy/cn/ibizlab/plm/user/plugin/groovy/sysutil/addin/PSDESearchBarSyncTool.groovy',
    ];
    report.sources = sourcePaths.map(relative => {
      const bytes = fs.readFileSync(path.join(workspace, relative));
      write(`executed-source/${relative}`, bytes);
      return { path: relative, sha256: sha(bytes), bytes: bytes.length };
    });
    const runtime = inspectRuntime();
    const readBound = (relative, expected) => {
      const bytes = fs.readFileSync(path.join(workspace, relative));
      assert.equal(sha(bytes), expected);
      write(`provenance/${path.basename(path.dirname(relative))}/${path.basename(relative)}`, bytes);
      return JSON.parse(bytes);
    };
    const baseline = readBound(baselineManifestPath, 'eb93786974dc0eb0559d527ecb04a065cc11e3e14f8ba09d6ebe869d5cb9a7d0');
    const plan = readBound(startupPlanPath, 'c93cff3e868399a66e130041c58bd66c7ee3d9887c3d456249961f206228d877');
    const applied = readBound(startupApplyPath, '2d7a5d435d8c3e8a8c35ee440d412f72d2b1cb77f91ecb336ede6da1cdbd1771');
    assert.equal(applied.planSha256, sha(fs.readFileSync(path.join(workspace, startupPlanPath))));
    assert.equal(applied.after.binding.container, runtime.Id);
    assert.equal(applied.after.binding.image, runtime.Image);
    assert.equal(applied.after.lifecycle.startedAt, runtime.State.StartedAt);
    assert.equal(plan.wikiInputs.modelFiles, baseline.length);
    const sorted = execFileSync('docker', ['exec', '-i', containerId, 'sort', '-z'],
      { input: Buffer.from(baseline.map(row => `/app/model/${row.path}`).join('\0') + '\0'),
        timeout: 10000, maxBuffer: 4 * 1024 * 1024 }).toString().split('\0').filter(Boolean);
    const checksums = modelChecksumList(baseline, sorted);
    assert.equal(sha(checksums), plan.wikiInputs.modelInventorySha256,
      'The startup fingerprint must reproduce from the complete old manifest with the actual container collation');
    write('baseline-checksums.private.txt', checksums);
    const current = snapshotTree();
    const changes = assertNotificationRefreshDelta(baseline, current);
    const currentSystem = fs.readFileSync(path.join(modelRoot, 'PSSYSTEM.json'));
    const oldSystem = checkEscapedIdeaAssigneeTemplates(currentSystem).original;
    const oldIdea = execFileSync('git', ['show', 'cbde1141e^:model/' + ideaPath],
      { cwd: path.join(workspace, 'plm'), maxBuffer: 2 * 1024 * 1024 });
    assertNotificationIdeaAuthorityDelta(JSON.parse(oldIdea), JSON.parse(fs.readFileSync(path.join(modelRoot, ideaPath))));
    const oldBytes = new Map([['PSSYSTEM.json', oldSystem], [ideaPath, oldIdea]]);
    for (const row of baseline) {
      const bytes = oldBytes.get(row.path) ?? fs.readFileSync(path.join(modelRoot, row.path));
      assert.equal(sha(bytes), row.sha256);
      assert.equal(bytes.length, row.bytes);
      write(`baseline/${row.path}`, bytes);
    }
    for (const row of changes) write(`candidate-overlay/${row.path}`, fs.readFileSync(path.join(modelRoot, row.path)));
    const candidateManifestBytes = json(current);
    write('candidate-manifest.private.json', candidateManifestBytes);
    report.baseline = { files: baseline.length, sha256sumInventorySha256: sha(checksums),
      startupPlan: startupPlanPath, startupApply: startupApplyPath,
      runtimeStartedAt: runtime.State.StartedAt, completeImmutableSnapshot: 'baseline',
      uncommittedSourceDifferencesAlreadyInHistoricalStartupInput: true };
    report.candidate = { files: current.length, changedFiles: changes,
      manifest: { path: 'candidate-manifest.private.json', sha256: sha(candidateManifestBytes) },
      exactlyThreeHtmlTemplateContentsAndPreviouslyReviewedUnusedFormRemoval: true,
      retainedIdeaFormFix: true, templateOnlyOverlayWouldRestoreOlderFrontendModel: true };
    report.configuration = nativeConfigurationProbe(directory, runtime, write);
    report.systemInfo = await readNormalUiSystemInfo(directory, report.configuration.systemId, write);
    if (report.systemInfo.superuserGateAccepted) {
      const loadedAt = Date.parse(`${report.systemInfo.response.loadeddate.replace(' ', 'T')}+08:00`);
      const startupDelta = loadedAt - Date.parse(runtime.State.StartedAt);
      assert.ok(startupDelta >= 0 && startupDelta < 120000,
        'A later system reload requires a fresh baseline rather than the old process startup manifest');
      report.loadedSystemProvenance = { genuineNativeSystemInfo: true, loadedAtAfterProcessStartMs: startupDelta,
        sourceBaselineBoundToLastStartup: true, completeInMemoryModelByteEqualityClaimed: false,
        modelDigestAvailable: Boolean(report.systemInfo.response.modeldigest) };
    }
    assert.deepEqual(snapshotTree(), current, 'The complete mounted source must remain unchanged during planning');
    report.sources.forEach(row => assert.equal(sha(fs.readFileSync(path.join(workspace, row.path))), row.sha256));
    const after = inspectRuntime();
    assert.equal(after.State.StartedAt, runtime.State.StartedAt);
    assert.equal(after.RestartCount, runtime.RestartCount);
    report.executionRequirements = {
      exactAllFileCandidateCheckBeforeAndAfter: true, exclusiveAllPlmBusinessWindow: true,
      nativeAction: `POST /${report.configuration.systemId}/devops/RELOADSYSTEM`,
      body: {}, genuineSuperuserOrDevuserRequired: true,
      rollback: ['Verify exact candidate manifest and same container/provider/configuration.',
        'Restore only baseline PSSYSTEM.json after matching current candidate bytes; preserve the approved idea form fix.',
        'Verify the complete baseline-plus-approved-form manifest before invoking the same native reload once.',
        'Verify new loadeddate, normal UI login, exact notification output and service-byte identity.',
        'If reload fails after unregistering the system, preserve the failed state and use a separately reviewed recovery.'],
      noContainerRestartOrPull: true, noAutomaticSecondMutation: true,
      installationSideEffects: report.configuration.effectiveInstallData,
      installationSideEffectsMustBeResolvedBeforeReload: report.configuration.effectiveInstallData !== 'FALSE',
    };
    report.status = !report.systemInfo.superuserGateAccepted ? 'PREPARED-BLOCKED-NORMAL-UI-DEVOPS-AUTHORIZATION'
      : report.configuration.effectiveInstallData !== 'FALSE' ? 'PREPARED-BLOCKED-DEFAULT-INSTALLDATA-SIDE-EFFECTS'
        : 'PREPARED-EXACT-TWO-FILE-DELTA-NOT-RELOADED';
  } catch (error) {
    report.failure = error.message;
    throw error;
  } finally { write('report.private.json', json(report)); }
  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const report = await prepareNotificationRefresh(process.argv[2]);
  console.log(json({ status: report.status, baselineFiles: report.baseline.files,
    changedFiles: report.candidate.changedFiles.length, updateDBSchema: report.configuration.updateDBSchema,
    installData: report.configuration.effectiveInstallData, nativeReloadInvoked: false }).toString());
}
