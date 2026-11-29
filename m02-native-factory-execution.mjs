#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const [input, output, javaHome] = process.argv.slice(2).map(value => path.resolve(value));
assert.ok(input.startsWith(path.join(workspace, '.artifacts/m02-center-access-')));
assert.ok(output.startsWith(path.join(workspace, '.artifacts/m02-native-factory-')));
assert.equal(fs.existsSync(output), false);
const priorPath = path.join(input, 'report.private.json');
const prior = JSON.parse(fs.readFileSync(priorPath));
assert.equal(prior.status, 'PASS_CURRENT_SOURCE_WITH_SEALED_NEGATIVE_CONTROL');
const manifestPath = path.join(workspace, prior.candidate.folder, 'candidate.private.json');
const manifest = JSON.parse(fs.readFileSync(manifestPath));
assert.deepEqual(manifest.files.map(row => row.path),
  ['PSSYSTEM.json', 'PSSYSSFPLUGINS/PSDevCenterDEAccessManager.json.txt']);
for (const row of manifest.files) {
  assert.equal(hash(fs.readFileSync(path.join(workspace, prior.candidate.folder, row.path))), row.sha256);
}
const fixture = path.join(workspace, 'scripts/m02-native-factory-probe.java');
const bindings = [prior.sealedModelingJar, ...prior.dependencies, ...prior.candidate.sourceInputs];
for (const row of bindings) assert.equal(hash(fs.readFileSync(path.join(workspace, row.path))), row.sha256);
fs.mkdirSync(path.join(output, 'classes'), { recursive: true, mode: 0o700 });
const modelRoot = path.join(workspace,
  'vendor-upstream/ibizmodeling-standard/modelapi-core/src/main/resources/model/net/ibizsys/modeling');
const modelSnapshot = path.join(output, 'model-input');
const modelInputs = [];
const copyModel = (relative = '') => {
  fs.mkdirSync(path.join(modelSnapshot, relative), { mode: 0o700 });
  for (const entry of fs.readdirSync(path.join(modelRoot, relative)).sort()) {
    const child = path.join(relative, entry);
    const source = path.join(modelRoot, child);
    const stat = fs.lstatSync(source);
    assert.equal(stat.isSymbolicLink(), false, 'Model snapshot rejects symlinks');
    if (stat.isDirectory()) copyModel(child);
    else {
      assert.equal(stat.isFile(), true);
      const bytes = fs.readFileSync(source);
      fs.writeFileSync(path.join(modelSnapshot, child), bytes, { flag: 'wx', mode: 0o600 });
      modelInputs.push({ path: child, sha256: hash(bytes), bytes: bytes.length });
    }
  }
};
copyModel();
const inventoryBytes = Buffer.from(`${JSON.stringify(modelInputs)}\n`);
fs.writeFileSync(path.join(output, 'model-inputs.private.json'), inventoryBytes,
  { flag: 'wx', mode: 0o600 });
for (const relative of ['PSSYSTEM.json', 'PSSYSSFPLUGINS/PSDevCenterDEAccessManager.json.txt']) {
  fs.copyFileSync(path.join(workspace, prior.candidate.folder, relative),
    path.join(modelSnapshot, relative));
}
const classpath = [prior.sealedModelingJar, ...prior.dependencies]
  .map(row => path.join(workspace, row.path)).join(path.delimiter);
const run = (name, executable, args) => {
  const result = spawnSync(executable, args, { cwd: workspace, encoding: 'utf8',
    timeout: 120000, maxBuffer: 16 * 1024 * 1024 });
  fs.writeFileSync(path.join(output, `${name}.private.log`),
    `${result.stdout ?? ''}${result.stderr ?? ''}`, { mode: 0o600 });
  return result;
};
const compile = run('compile', path.join(javaHome, 'bin/javac'), [
  '--release', '11', '-encoding', 'UTF-8', '-proc:none', '-cp', classpath, '-d',
  path.join(output, 'classes'), fixture,
]);
const probe = compile.status === 0 ? run('probe', path.join(javaHome, 'bin/java'), [
  '-Xmx1536m', '-XX:ActiveProcessorCount=2', '-cp',
  [path.join(output, 'classes'), classpath].join(path.delimiter), 'M02NativeFactoryProbe',
  modelSnapshot, modelRoot,
]) : null;
const lines = probe?.stdout.split('\n').filter(line => line.startsWith('M02_NATIVE_FACTORY_JSON=')) ?? [];
const result = lines.length === 1 ? JSON.parse(lines[0].slice('M02_NATIVE_FACTORY_JSON='.length)) : null;
const sourceStable = modelInputs.every(row =>
  hash(fs.readFileSync(path.join(modelRoot, row.path))) === row.sha256);
const report = {
  contract: 'm02-private-native-plugin-factory-execution-v1', generatedAt: new Date().toISOString(),
  status: sourceStable && probe?.status === 0 && result?.status === 'PASS_PRIVATE_NATIVE_PLUGIN_FACTORY'
    ? 'PASS_PRIVATE_NATIVE_PLUGIN_FACTORY' : 'FAILED',
  prior: { path: path.relative(workspace, priorPath), sha256: hash(fs.readFileSync(priorPath)) },
  generator: { path: path.relative(workspace, fileURLToPath(import.meta.url)),
    sha256: hash(fs.readFileSync(fileURLToPath(import.meta.url))) },
  candidate: { manifest: path.relative(workspace, manifestPath), sha256: hash(fs.readFileSync(manifestPath)),
    files: manifest.files },
  fixture: { path: path.relative(workspace, fixture), sha256: hash(fs.readFileSync(fixture)) },
  modelSnapshot: { path: path.relative(workspace, modelSnapshot), files: modelInputs.length,
    inventorySha256: hash(inventoryBytes), completeModelFolder: true, sourceStable },
  compileStatus: compile.status, executionStatus: probe?.status, result,
  boundaries: { sharedChanges: false, modelReload: false, dockerOperations: 0, sqlWriteCount: 0,
    httpAcceptance: false, identities: 'Controlled private developer fixture, not real-account provenance' },
};
fs.writeFileSync(path.join(output, 'report.private.json'), `${JSON.stringify(report, null, 2)}\n`,
  { flag: 'wx', mode: 0o600 });
console.log(JSON.stringify({ status: report.status, passed: result?.passed, output }));
process.exitCode = report.status === 'PASS_PRIVATE_NATIVE_PLUGIN_FACTORY' ? 0 : 1;
