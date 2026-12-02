#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const artifacts = path.join(workspace, '.artifacts');
const runtimeEntry = 'BOOT-INF/lib/ibiz-runtime-8.1.0.584.1.jar';
const helper = 'scripts/fixtures/PrepareRuntimeArchiveOverlay.java';
const javaRoot = '.artifacts/plm-no-install-data-provider-20261129-r2/toolchain/openjdk';
const sourceRoot = 'ibiz-service-hub/libs/ibiz-runtime/src/main/java/';
const sources = [
  'net/ibizsys/runtime/dataentity/CascadeRemoveContext.java',
  'net/ibizsys/runtime/dataentity/DataEntityRuntimeBase.java',
  'net/ibizsys/central/dataentity/security/DataEntityAccessManager.java',
];
const models = [
  'board.json', 'project.json', 'board/PSDELOGICS/before_remove.json',
  'board/PSDERS/DER1N_BOARD_PROJECT_PROJECT_ID.json',
].map(file => `plm/model/PSMODULES/ProjMgmt/PSDATAENTITIES/${file}`);
const classPattern = /^net\/ibizsys\/(?:runtime\/dataentity\/(?:DataEntityRuntimeBase|CascadeRemoveContext)|central\/dataentity\/security\/DataEntityAccessManager)(?:\$[A-Za-z0-9_$]+)?\.class$/;
const sha = value => createHash('sha256').update(value).digest('hex');
const encode = value => `${JSON.stringify(value, null, 2)}\n`;
const binding = file => {
  const absolute = path.resolve(file);
  assert.equal(fs.realpathSync(absolute), absolute, 'Linked input rejected');
  const stat = fs.lstatSync(absolute);
  assert.ok(stat.isFile() && stat.nlink === 1);
  return { path: path.relative(workspace, absolute), bytes: stat.size,
    sha256: sha(fs.readFileSync(absolute)) };
};

export function validateRemovalClassClosure(classes) {
  assert.ok(Array.isArray(classes) && classes.length >= 4 && classes.length < 80);
  assert.equal(new Set(classes).size, classes.length);
  for (const file of classes) assert.match(file, classPattern);
  for (const file of [
    'net/ibizsys/runtime/dataentity/CascadeRemoveContext.class',
    'net/ibizsys/runtime/dataentity/CascadeRemoveContext$Scope.class',
    'net/ibizsys/runtime/dataentity/DataEntityRuntimeBase.class',
    'net/ibizsys/central/dataentity/security/DataEntityAccessManager.class',
  ]) assert.ok(classes.includes(file), `Missing class closure: ${file}`);
}

export function validateRemovalArchiveAudit(runtime, provider, changedClasses) {
  validateRemovalClassClosure(changedClasses);
  const actual = runtime.entries.filter(row => row.changed).map(row => row.entry).sort();
  assert.deepEqual(actual, [...changedClasses].sort());
  assert.ok(runtime.entries.filter(row => row.added)
    .every(row => row.entry.startsWith('net/ibizsys/runtime/dataentity/CascadeRemoveContext')));
  assert.deepEqual(provider.entries.filter(row => row.changed).map(row => row.entry), [runtimeEntry]);
  assert.ok(provider.entries.every(row => row.added === false));
}

function runtimeIdentity(row) {
  assert.equal(row.Name, '/plmservice');
  assert.equal(row.State.Status, 'running');
  assert.equal(row.State.Health?.Status, 'healthy');
  assert.equal(row.Image, 'sha256:3988b0d18f23538b7961bea5e8cb1055c2c9f13d258875c99b34ae8a42758329');
  assert.equal(row.Config.Labels?.['com.docker.compose.service'], 'plmservice');
  assert.equal(row.Config.Labels?.['com.docker.compose.project.working_dir'],
    path.join(workspace, 'plm/deploy/compose'));
  const modelMount = row.Mounts.find(mount => mount.Destination === '/app/model');
  assert.equal(modelMount?.Source, path.join(workspace, 'plm/model'));
  assert.equal(modelMount.RW, false);
  return { id: row.Id, image: row.Image, startedAt: row.State.StartedAt,
    restartCount: row.RestartCount, configurationSha256: sha(encode(row.Config)),
    maintainedModelDirectoryMounted: true,
    mountsSha256: sha(encode([...row.Mounts].sort((a, b) => a.Destination.localeCompare(b.Destination)))) };
}

function compiledClasses(directory, relative = '') {
  return fs.readdirSync(path.join(directory, relative), { withFileTypes: true }).flatMap(entry => {
    const name = path.posix.join(relative, entry.name);
    assert.ok(!entry.isSymbolicLink());
    return entry.isDirectory() ? compiledClasses(directory, name)
      : entry.isFile() && name.endsWith('.class') ? [name] : [];
  });
}

export async function prepareProjectRemovalCandidate({ output }) {
  const destination = path.resolve(output);
  assert.equal(path.dirname(destination), artifacts);
  assert.match(path.basename(destination), /^plm-project-removal-candidate-[a-z0-9-]+$/);
  assert.equal(fs.realpathSync(artifacts), artifacts);
  assert.ok(!fs.existsSync(destination), 'An exclusive private output is required');
  fs.mkdirSync(destination, { mode: 0o700 });
  const write = (name, value) => {
    assert.ok(!path.isAbsolute(name) && !name.split('/').includes('..'));
    const file = path.join(destination, name);
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(file, typeof value === 'string' || Buffer.isBuffer(value) ? value : encode(value),
      { mode: 0o600, flag: 'wx' });
  };
  const report = { contract: 'plm-project-removal-private-candidate-v1', status: 'FAILED',
    startedAt: new Date().toISOString(), sharedRuntimeModified: false, deployed: false,
    httpExecuted: false, databaseWrites: 0, dockerLifecycleOperations: 0, imagePulls: 0,
    commands: [], loadedJvmRecoveryProven: false, modelRollbackProven: false,
    loadedModelBytesProven: false, explicitModelReloadPerformed: false,
    maintainedModelEditsAreMountedInputs: true };
  const run = (phase, executable, args, binary = false) => {
    const result = spawnSync(executable, args, { cwd: workspace, encoding: binary ? null : 'utf8',
      timeout: 60000, maxBuffer: 20 * 1024 * 1024 });
    write(`logs/${phase}.stdout`, result.stdout ?? '');
    write(`logs/${phase}.stderr`, result.stderr ?? '');
    report.commands.push({ phase, executable, args, status: result.status, signal: result.signal,
      stdoutSha256: sha(result.stdout ?? ''), stderrSha256: sha(result.stderr ?? '') });
    assert.equal(result.error, undefined, `${phase}: inspect private logs`);
    assert.equal(result.status, 0, `${phase}: inspect private logs`);
    return result.stdout;
  };
  const inspect = phase => {
    const identity = runtimeIdentity(JSON.parse(run(phase, 'docker', ['inspect', 'plmservice']))[0]);
    const hashOutput = run(`${phase}-provider-hash`, 'docker', ['exec', identity.id,
      'sha256sum', '/app/plm-provider.jar']).trim();
    assert.match(hashOutput, /^[a-f0-9]{64}\s+\/app\/plm-provider\.jar$/);
    return { ...identity, providerSha256: hashOutput.slice(0, 64) };
  };
  try {
    report.runtimeBefore = inspect('inspect-before');
    report.sourceBindings = [helper, ...sources.map(file => sourceRoot + file), ...models,
      'scripts/prepare-plm-project-removal-candidate.mjs'].map(file => binding(path.join(workspace, file)));
    for (const row of report.sourceBindings) {
      const bytes = fs.readFileSync(path.join(workspace, row.path));
      assert.equal(sha(bytes), row.sha256);
      write(`inputs/${row.path}`, bytes);
    }
    report.toolchain = ['java', 'javac'].map(file => binding(path.join(workspace, javaRoot, 'bin', file)));
    const java = path.join(workspace, javaRoot, 'bin/java');
    const javac = path.join(workspace, javaRoot, 'bin/javac');
    const original = path.join(destination, 'plm-provider.rollback.private.jar');
    run('copy-current-provider', 'docker', ['cp',
      `${report.runtimeBefore.id}:/app/plm-provider.jar`, original]);
    fs.chmodSync(original, 0o600);
    report.rollback = binding(original);
    assert.equal(report.rollback.sha256, report.runtimeBefore.providerSha256,
      'Copied provider must match independently read current service bytes');
    const tools = path.join(destination, 'tools');
    const dependencies = path.join(destination, 'dependencies');
    const classes = path.join(destination, 'classes');
    for (const directory of [tools, dependencies, classes]) fs.mkdirSync(directory, { mode: 0o700 });
    run('compile-archive-helper', javac, ['-J-Xmx256m', '--release', '11', '-proc:none',
      '-d', tools, path.join(destination, 'inputs', helper)]);
    const invoke = (phase, args) => JSON.parse(run(phase, java,
      ['-Xmx384m', '-XX:ActiveProcessorCount=2', '-cp', tools, 'PrepareRuntimeArchiveOverlay', ...args]));
    const extracted = invoke('extract-current-dependencies', ['extract', original, dependencies]).dependencies;
    assert.ok(extracted.length > 100 && extracted.length < 1000);
    const preliminaryClasspath = extracted.map(row => row.file).join(path.delimiter);
    const index = JSON.parse(run('parse-native-classpath', java, ['-Xmx256m',
      '-XX:ActiveProcessorCount=2', '-Dgroovy.grape.enable=false', '-cp', preliminaryClasspath,
      'groovy.ui.GroovyMain', '-e',
      `import java.util.zip.ZipFile
import org.yaml.snakeyaml.Yaml
import org.yaml.snakeyaml.constructor.SafeConstructor
import groovy.json.JsonOutput
new ZipFile(args[0]).withCloseable { zip ->
  def entry = zip.getEntry('BOOT-INF/classpath.idx')
  assert entry != null
  def names = zip.getInputStream(entry).withCloseable { new Yaml(new SafeConstructor()).load(it) }
  assert names instanceof List && names.every { it instanceof String }
  println JsonOutput.toJson(names)
}`, original]));
    assert.equal(new Set(index).size, extracted.length);
    const ordered = index.map(name => {
      const matches = extracted.filter(row => row.entry === name || path.posix.basename(row.entry) === name);
      assert.equal(matches.length, 1);
      return matches[0];
    });
    assert.equal(ordered.length, extracted.length);
    const runtime = ordered.find(row => row.entry === runtimeEntry);
    assert.ok(runtime);
    const classpath = ordered.map(row => row.file).join(path.delimiter);
    run('compile-current-runtime', javac, ['-J-Xmx512m', '-J-XX:ActiveProcessorCount=2',
      '--release', '11', '-encoding', 'UTF-8', '-proc:none', '-cp', classpath, '-d', classes,
      ...sources.map(file => path.join(destination, 'inputs', sourceRoot, file))]);
    const allClasses = compiledClasses(classes);
    validateRemovalClassClosure(allClasses);
    const oldEntries = new Set(run('list-runtime-classes', 'unzip', ['-Z1', runtime.file])
      .trim().split(/\r?\n/));
    const changed = allClasses.filter(name => !oldEntries.has(name)
      || sha(run(`read-baseline-${allClasses.indexOf(name)}`, 'unzip', ['-p', runtime.file, name], true))
        !== binding(path.join(classes, name)).sha256);
    validateRemovalClassClosure(changed);
    for (const name of oldEntries) {
      if (classPattern.test(name)) assert.ok(allClasses.includes(name), `Obsolete class closure: ${name}`);
    }
    const runtimeCandidate = path.join(destination, 'ibiz-runtime.candidate.private.jar');
    const runtimeAudit = invoke('overlay-runtime', ['overlay', runtime.file, runtimeCandidate,
      ...changed.map(name => `${name}=${path.join(classes, name)}`)]);
    const candidate = path.join(destination, 'plm-provider.candidate.private.jar');
    const providerAudit = invoke('overlay-provider', ['overlay', original, candidate,
      `${runtimeEntry}=${runtimeCandidate}`]);
    validateRemovalArchiveAudit(runtimeAudit, providerAudit, changed);
    const loaded = JSON.parse(run('load-packaged-classes', java, ['-Xmx256m',
      '-XX:ActiveProcessorCount=2', '-Dgroovy.grape.enable=false', '-cp',
      [runtimeCandidate, ...ordered.filter(row => row.entry !== runtimeEntry).map(row => row.file)]
        .join(path.delimiter), 'groovy.ui.GroovyMain', '-e',
      `import groovy.json.JsonOutput
def names = ['net.ibizsys.runtime.dataentity.CascadeRemoveContext',
  'net.ibizsys.runtime.dataentity.DataEntityRuntimeBase',
  'net.ibizsys.central.dataentity.security.DataEntityAccessManager']
println JsonOutput.toJson(names.collect { name ->
  def type = Class.forName(name)
  [name:name, origin:type.protectionDomain.codeSource.location.toString(),
    declaredMethods:type.declaredMethods.length]
})`]));
    for (const row of loaded) assert.equal(fileURLToPath(row.origin), runtimeCandidate);
    for (const file of models) write(`maintained-model/${file.slice('plm/model/'.length)}`,
      fs.readFileSync(path.join(workspace, file)));
    report.candidate = binding(candidate);
    report.runtimeCandidate = binding(runtimeCandidate);
    report.changedClasses = changed;
    report.classBindings = changed.map(name => binding(path.join(classes, name)));
    report.archiveAudits = { runtime: runtimeAudit, provider: providerAudit };
    report.loadedClasses = loaded;
    report.dependencies = ordered;
    report.runtimeAfter = inspect('inspect-after');
    assert.deepEqual(report.runtimeAfter, report.runtimeBefore);
    for (const row of [...report.sourceBindings, ...report.toolchain, ...ordered.map(row => ({
      ...row, path: path.relative(workspace, row.file),
    }))]) assert.equal(binding(path.join(workspace, row.path)).sha256, row.sha256);
    assert.equal(binding(original).sha256, report.rollback.sha256);
    report.status = 'PASS_PRIVATE_PACKAGED_CANDIDATE_NOT_DEPLOYED';
    report.runtimeUnchanged = true;
  } catch (error) {
    report.failure = { name: error.name, message: String(error.message).slice(0, 300) };
  } finally {
    report.finishedAt = new Date().toISOString();
    write('report.private.json', report);
  }
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const { values } = parseArgs({ options: { output: { type: 'string' } }, strict: true });
    const report = await prepareProjectRemovalCandidate({ output: values.output });
    console.log(JSON.stringify({ status: report.status, changedClasses: report.changedClasses?.length,
      runtimeUnchanged: report.runtimeUnchanged, deployed: false, failure: report.failure }));
    if (report.status !== 'PASS_PRIVATE_PACKAGED_CANDIDATE_NOT_DEPLOYED') process.exitCode = 1;
  } catch (error) {
    console.error(JSON.stringify({ status: 'REFUSED', type: error.name, rawErrorWithheld: true }));
    process.exitCode = 1;
  }
}
