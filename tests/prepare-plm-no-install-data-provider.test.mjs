import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  binderProbe, configurationEntry, createNoInstallDataConfiguration, deriveConfigurationOnlyArchiveHelper,
  inspectMcpStartupHook, validateConfigurationOnlyArchive, validateExactInventory, validateNoInstallDataDelta,
} from '../prepare-plm-no-install-data-provider.mjs';

const before = `ibiz:
  deploysystems:
    master:
      deploysystemid: "\${system.name}"
      updatedbschema: true
      extension: true
  servicehub:
    initmode: auto
    localmode: true
other: "quoted: value"
`;
const digest = value => createHash('sha256').update(value).digest('hex');
const workspace = path.resolve(import.meta.dirname, '../..');

test('structured YAML adds only the exact deployment string and preserves unrelated settings', () => {
  const after = createNoInstallDataConfiguration(before).toString();
  assert.match(after, /ibizservicerunner:\n\s+installdata: "FALSE"/);
  assert.equal(validateNoInstallDataDelta(before, after).value, 'FALSE');
  assert.throws(() => createNoInstallDataConfiguration(after), /existing|false/);
  const withBlankLines = before + '\n\n\n';
  const preserved = createNoInstallDataConfiguration(withBlankLines).toString();
  assert.equal(preserved.replace('    ibizservicerunner:\n      installdata: "FALSE"\n', ''), withBlankLines);
});

test('malformed, duplicate, alias, existing deployment and wrong master inputs fail closed', () => {
  for (const value of ['ibiz: [', 'ibiz: {}\nibiz: {}\n',
    before.replace('localmode: true', 'localmode: &mode true\n    duplicate: *mode'),
    before.replace('master:', 'ibizservicerunner:'),
    before.replace('${system.name}', 'otherdeployment'),
    before.replace('initmode: auto', 'initmode: remote')]) {
    assert.throws(() => createNoInstallDataConfiguration(value));
  }
});

test('boolean, unscoped, wrong-deployment and unrelated configuration deltas are rejected', () => {
  const after = createNoInstallDataConfiguration(before).toString();
  for (const value of [
    after.replace('"FALSE"', 'false'),
    after.replace('ibizservicerunner:', 'wrongdeployment:'),
    after.replace('updatedbschema: true', 'updatedbschema: false'),
    after.replace('other: "quoted: value"', 'other: changed'),
    `${before}installdata: "FALSE"\n`,
  ]) assert.throws(() => validateNoInstallDataDelta(before, value));
});

test('archive audit requires exactly the configuration payload change with all other entries intact', () => {
  const old = 'a'.repeat(64);
  const next = 'b'.repeat(64);
  const audit = { entries: [{ entry: configurationEntry, beforeSha256: old, afterSha256: next, changed: true },
    { entry: 'BOOT-INF/lib/core.jar', beforeSha256: old, afterSha256: old, changed: false }] };
  validateConfigurationOnlyArchive(audit, old, next);
  for (const mutate of [
    value => { value.entries[1].afterSha256 = next; },
    value => { value.entries[1].changed = true; },
    value => { value.entries[1].added = true; },
    value => { value.entries[1].removed = true; },
    value => { value.entries[0].afterSha256 = old; },
    value => { value.entries[0].entry = 'BOOT-INF/classes/other.yml'; },
    value => { value.entries.push(value.entries[0]); },
  ]) {
    const value = structuredClone(audit);
    mutate(value);
    assert.throws(() => validateConfigurationOnlyArchive(value, old, next));
  }
});

test('complete model inventory rejects additions, removals, duplicate paths and byte/hash drift', () => {
  const rows = [{ path: 'PSSYSTEM.json', bytes: 2, sha256: 'a'.repeat(64) },
    { path: 'nested/a.json', bytes: 3, sha256: 'b'.repeat(64) }];
  validateExactInventory(rows, structuredClone(rows));
  for (const mutate of [
    value => value.pop(), value => value.push({ path: 'new', bytes: 0, sha256: 'c'.repeat(64) }),
    value => { value[1].sha256 = 'c'.repeat(64); }, value => { value[1].bytes++; },
    value => { value[1].path = value[0].path; }, value => { value[1].path = '../outside'; },
  ]) {
    const value = structuredClone(rows);
    mutate(value);
    assert.throws(() => validateExactInventory(rows, value));
  }
});

test('the independent model startup hook retains the concrete AI_TOOL write gate', () => {
  const template = `protected void onInstall() throws Exception { prepareAITools(); }
getDataEntityRuntime("AI_TOOL");
aiToolDERuntime.create(iEntityDTO);
aiToolDERuntime.sysUpdate(iEntityDTO);
protected void onUninstall() {}`;
  const model = { getAllPSSysUtils: [{ codeName: 'SysMcpServerUtil', getPSSysSFPlugin: { path: 'MCP.json' } }],
    getAllPSSysSFPlugins: [{ codeName: 'MCP', dynaModelFilePath: 'MCP.json', runtimeObject: true,
      rTObjectName: 'cn.ibizlab.plm.user.plugin.groovy.sysutil.PlmSysMcpServerUtilRuntime', templCode: template }] };
  const observed = inspectMcpStartupHook(model);
  assert.equal(observed.sideEffectFree, false);
  assert.equal(observed.installCallsPrepareAITools, true);
  assert.equal(observed.actualPhysicalDatasourceAndTenantResolved, false);
  const drift = structuredClone(model);
  drift.getAllPSSysSFPlugins[0].templCode = template.replace('prepareAITools();', '');
  assert.throws(() => inspectMcpStartupHook(drift));
});

test('real Spring Binder verifies FALSE, namespace, precedence and cached-settings controls without startup', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'plm-no-install-binder-'));
  try {
    const dependencyBytes = fs.readFileSync(path.join(workspace,
      '.artifacts/plm-publication-provider-candidate-20261123-r4/report.private.json'));
    assert.equal(digest(dependencyBytes), '57b4be760a3f0ec4e90d14fa851bee318ad337206b65fe5df74fa2fbabe65b24');
    const dependencies = JSON.parse(dependencyBytes);
    for (const row of dependencies.dependencies) assert.equal(digest(fs.readFileSync(row.file)), row.sha256);
    const fixture = 'system:\n  name: ibizservicerunner\n' + before;
    const oldFile = path.join(directory, 'old.yml');
    const candidateFile = path.join(directory, 'candidate.yml');
    fs.writeFileSync(oldFile, fixture);
    fs.writeFileSync(candidateFile, createNoInstallDataConfiguration(fixture));
    fs.writeFileSync(path.join(directory, 'probe.groovy'), binderProbe);
    fs.writeFileSync(path.join(directory, 'input.json'), JSON.stringify({
      oldFiles: [oldFile], candidateFiles: [candidateFile], environment: {
        IBIZ_DEPLOYSYSTEMS_IBIZSERVICERUNNER_UPDATEDBSCHEMA: 'false',
        IBIZ_DEPLOYSYSTEMS_IBIZSERVICERUNNER_EXTENSION: 'false',
        IBIZ_DEPLOYSYSTEMS_IBIZSERVICERUNNER_MODELPATH: '/app/model',
      },
    }));
    const output = execFileSync(dependencies.compilation.command.executable,
      ['-Xmx512m', '-XX:ActiveProcessorCount=2', '-Dgroovy.grape.enable=false',
        '-cp', dependencies.dependencies.map(row => row.file).join(path.delimiter), 'groovy.ui.GroovyMain',
        path.join(directory, 'probe.groovy'), path.join(directory, 'input.json')],
      { encoding: 'utf8', timeout: 60000, maxBuffer: 4 * 1024 * 1024 });
    const result = JSON.parse(output.trim().split('\n').at(-1));
    assert.equal(result.status, 'PASS-REAL-BINDER-SIX-CONTROLS');
    assert.deepEqual(result.rows.map(row => row.effectiveInstallData),
      ['DEFAULT', 'FALSE', 'DEFAULT', 'DEFAULT', 'DEFAULT', 'FALSE']);
    assert.equal(result.springApplicationStarted, false);
    assert.equal(result.databaseConnectionOpened, false);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('real deterministic archive machinery changes configuration only and refuses classes/modules', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'plm-no-install-archive-'));
  const jdk = path.join(workspace, '.artifacts/local-java-toolchain-20261122-r1/openjdk/bin');
  try {
    const helper = fs.readFileSync(path.join(workspace, 'scripts/fixtures/PrepareRuntimeArchiveOverlay.java'), 'utf8');
    assert.throws(() => deriveConfigurationOnlyArchiveHelper(helper.replace('class|jar', 'class|zip')));
    fs.writeFileSync(path.join(directory, 'PrepareRuntimeArchiveOverlay.java'),
      deriveConfigurationOnlyArchiveHelper(helper));
    const input = path.join(directory, 'input');
    fs.mkdirSync(path.join(input, 'BOOT-INF/classes'), { recursive: true });
    fs.mkdirSync(path.join(input, 'BOOT-INF/lib'), { recursive: true });
    fs.writeFileSync(path.join(input, configurationEntry), before);
    fs.writeFileSync(path.join(input, 'BOOT-INF/classes/Keep.class'), 'unchanged class payload');
    fs.writeFileSync(path.join(input, 'BOOT-INF/lib/keep.jar'), 'unchanged nested payload');
    execFileSync(path.join(jdk, 'javac'), ['-d', directory, path.join(directory, 'PrepareRuntimeArchiveOverlay.java')]);
    execFileSync(path.join(jdk, 'jar'), ['cf', path.join(directory, 'old.jar'), '-C', input, '.']);
    const after = createNoInstallDataConfiguration(before);
    fs.writeFileSync(path.join(directory, 'after.yml'), after);
    const overlay = (entry, target) => ['-cp', directory, 'PrepareRuntimeArchiveOverlay', 'overlay',
      path.join(directory, 'old.jar'), path.join(directory, target), `${entry}=${path.join(directory, 'after.yml')}`];
    const first = JSON.parse(execFileSync(path.join(jdk, 'java'), overlay(configurationEntry, 'one.jar')));
    validateConfigurationOnlyArchive(first, digest(before), digest(after));
    execFileSync(path.join(jdk, 'java'), overlay(configurationEntry, 'two.jar'));
    assert.equal(digest(fs.readFileSync(path.join(directory, 'one.jar'))),
      digest(fs.readFileSync(path.join(directory, 'two.jar'))));
    for (const [index, entry] of ['BOOT-INF/classes/other.yml', 'BOOT-INF/classes/Keep.class',
      'BOOT-INF/lib/keep.jar', '../application-auto.yml'].entries()) {
      const result = spawnSync(path.join(jdk, 'java'), overlay(entry, `refused-${index}.jar`), { encoding: 'utf8' });
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /Unsafe overlay entry/);
      assert.equal(fs.existsSync(path.join(directory, `refused-${index}.jar`)), false);
    }
    fs.writeFileSync(path.join(directory, 'malformed.jar'), 'not a ZIP archive');
    const malformed = overlay(configurationEntry, 'malformed-output.jar');
    malformed[4] = path.join(directory, 'malformed.jar');
    const rejected = spawnSync(path.join(jdk, 'java'), malformed, { encoding: 'utf8' });
    assert.notEqual(rejected.status, 0);
    assert.equal(fs.existsSync(path.join(directory, 'malformed-output.jar')), false);
    fs.mkdirSync(path.join(input, 'META-INF'));
    fs.writeFileSync(path.join(input, 'META-INF/PROBE.SF'), 'signature fixture');
    execFileSync(path.join(jdk, 'jar'), ['uf', path.join(directory, 'old.jar'), '-C', input, 'META-INF/PROBE.SF']);
    const signed = spawnSync(path.join(jdk, 'java'), overlay(configurationEntry, 'signed-output.jar'),
      { encoding: 'utf8' });
    assert.notEqual(signed.status, 0);
    assert.match(signed.stderr, /Signed archive requires/);
    assert.equal(fs.existsSync(path.join(directory, 'signed-output.jar')), false);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});
