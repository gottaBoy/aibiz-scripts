#!/usr/bin/env node

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const filename = fileURLToPath(import.meta.url);
const workspaceDefault = path.resolve(path.dirname(filename), '..');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const json = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`);
const moduleEntry = 'BOOT-INF/lib/ibiz-modeling-core-8.1.0.584.1.jar';
const probeName = 'OwnedA01CurrentAccessProbe';
const helperSource = 'scripts/fixtures/PrepareRuntimeArchiveOverlay.java';
const probeSource = 'scripts/fixtures/OwnedA01CurrentAccessProbe.java';
const toolchainRoot = '.artifacts/plm-no-install-data-provider-20261129-r2';
const toolchainManifestSHA = '843b2f703335c5e1a3007389b24fa52b4aa2fc4b29f9a8767b602129bd7f5b3d';
export const A01_CURRENT_ACCESS_BASE = Object.freeze({
  provider: '.artifacts/convergence-images-20261121-r1/provider-context/ibizservicerunner-provider.jar',
  providerSHA: 'd274d8486e9fcd959a5484bfbcc18002146b91c30bd23fada0adda07172185c8',
  packageReport: '.artifacts/convergence-package-20261121-r1/report.json',
  packageSHA: 'a553af61f84e3861fca174e82989c3b9808a9fd9a1d871610945a780e89990b9',
  imageReport: '.artifacts/convergence-images-20261121-r1/report.json',
  imageSHA: '1072e628ff017eba815bd08baf24bda2b5b0f31a43343f26fc69c02fa184b82f',
  moduleEntry, moduleSHA: '8301bae9dd54277aa51b5168fa70c49555ec000e3ef95bb0912aa256601f4abc',
  classpathSHA: 'acd016c9ca0d07a4f7713011adcb79d58bd00c62a3b941acca4de77960e45d84',
});
export const A01_CURRENT_ACCESS_SOURCES = Object.freeze([
  { path: 'ibiz-service-hub/libs/ibiz-modeling-core/src/main/java/net/ibizsys/modeling/core/security/SystemAccessManagerBase.java',
    sha256: '937e6369c768dcaf0dc0516550a6a075eb719aca80e51d29b969f7fe2856394b',
    entry: 'net/ibizsys/modeling/core/security/SystemAccessManagerBase.class' },
  { path: 'ibiz-service-hub/libs/ibiz-modeling-core/src/main/java/net/ibizsys/modeling/core/util/PSDevSysUserHolder.java',
    sha256: '6c68f12d1ed00c2d2b7fee96f42400c6d49d0a9907525974dc758129f2032f8c',
    entry: 'net/ibizsys/modeling/core/util/PSDevSysUserHolder.class' },
]);
export const A01_CURRENT_ACCESS_CLASSES = Object.freeze([
  ...A01_CURRENT_ACCESS_SOURCES.map(row => row.entry),
  'net/ibizsys/modeling/core/util/PSDevSysUserHolder$Entry.class',
]);
const newEntry = A01_CURRENT_ACCESS_CLASSES[2];
const limits = Object.freeze({ memory: 2 * 1024 ** 3, swap: 0, cpu: '200%', tasks: 128,
  runtimeDisk: 1024 ** 3, retainedDisk: 768 * 1024 ** 2, totalDisk: 2 * 1024 ** 3 });

function regular(file) {
  const absolute = path.resolve(file);
  assert.equal(fs.realpathSync(absolute), absolute, 'Symlink input requires separate review');
  const stat = fs.lstatSync(absolute);
  assert.ok(stat.isFile() && !stat.isSymbolicLink());
  return stat;
}

function fileHash(file) {
  const initial = regular(file);
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const hash = createHash('sha256');
    const buffer = Buffer.alloc(1024 ** 2);
    for (let length; (length = fs.readSync(fd, buffer)) > 0;) hash.update(buffer.subarray(0, length));
    const after = fs.fstatSync(fd);
    const current = fs.lstatSync(file);
    for (const key of ['dev', 'ino', 'size', 'mtimeMs', 'ctimeMs']) {
      assert.equal(after[key], initial[key], 'Bound input changed while hashing');
      assert.equal(current[key], initial[key], 'Bound input changed while hashing');
    }
    return hash.digest('hex');
  } finally { fs.closeSync(fd); }
}

function read(file) { regular(file); return fs.readFileSync(file); }
function write(root, name, value) {
  assert.ok(!path.isAbsolute(name) && !name.split('/').includes('..'));
  const bytes = Buffer.isBuffer(value) ? value : typeof value === 'string' ? Buffer.from(value) : json(value);
  const target = path.join(root, name);
  fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
  fs.writeFileSync(target, bytes, { mode: 0o600, flag: 'wx' });
  return { path: name, sha256: digest(bytes), bytes: bytes.length };
}
function run(executable, args, options = {}) {
  return spawnSync(executable, args, { encoding: 'utf8', timeout: 120_000,
    maxBuffer: 12 * 1024 ** 2, ...options });
}
function check(result, label) {
  assert.ok(result.status === 0 && !result.error && !result.signal,
    `${label} failed: ${result.stderr ?? result.error?.message ?? result.signal}`);
  return result.stdout;
}

export function orderA01ProviderDependencies(index, dependencies) {
  const names = index.trim().split(/\r?\n/).map(line => {
    assert.match(line, /^- "[A-Za-z0-9_.+-]+\.jar"$/, 'The actual A01 index contains plain quoted basenames');
    return JSON.parse(line.slice(2));
  });
  assert.equal(names.length, 496, 'Exactly the actual A01 provider dependencies are required');
  assert.equal(new Set(names).size, names.length, 'Duplicate classpath basename');
  assert.equal(dependencies.length, names.length);
  return names.map(name => {
    const matches = dependencies.filter(row => row.entry === `BOOT-INF/lib/${name}`);
    assert.equal(matches.length, 1, 'Missing or ambiguous actual provider dependency');
    return matches[0];
  });
}

export function validateA01AccessEmitted(entries) {
  assert.deepEqual([...entries].sort(), [...A01_CURRENT_ACCESS_CLASSES].sort(),
    'Every additional emitted class requires review before packaging');
}

export function validateA01AccessDelta(before, after, replacements) {
  assert.equal(new Set(before.map(row => row.entry)).size, before.length);
  assert.equal(new Set(after.map(row => row.entry)).size, after.length);
  const targets = new Map(replacements.map(row => [row.entry, row]));
  assert.equal(targets.size, replacements.length);
  const old = new Map(before.map(row => [row.entry, row]));
  const next = new Map(after.map(row => [row.entry, row]));
  for (const row of before) {
    assert.ok(next.has(row.entry), 'Archive entry removed');
    const target = targets.get(row.entry);
    const changed = row.sha256 !== next.get(row.entry).sha256;
    assert.equal(changed, Boolean(target), 'Unexpected or unchanged archive replacement');
    if (target) {
      assert.equal(row.sha256, target.beforeSha256);
      assert.equal(next.get(row.entry).sha256, target.afterSha256);
      assert.equal(target.added, false);
    }
    assert.equal(next.get(row.entry).method, row.method, 'Existing ZIP compression metadata changed');
  }
  for (const row of after.filter(row => !old.has(row.entry))) {
    const target = targets.get(row.entry);
    assert.ok(target?.added && row.entry === newEntry, 'Unreviewed new archive payload');
    assert.equal(row.sha256, target.afterSha256);
  }
  assert.equal(after.length, before.length + replacements.filter(row => row.added).length);
  for (const target of replacements) assert.ok(next.has(target.entry), 'Required archive target missing');
  return { entries: after.length, replaced: replacements.filter(row => !row.added).length,
    added: replacements.filter(row => row.added).length, unrelatedPayloadUnchanged: true };
}

function baseInputs(workspace) {
  const base = A01_CURRENT_ACCESS_BASE;
  assert.equal(fileHash(path.join(workspace, base.provider)), base.providerSHA);
  assert.equal(fileHash(path.join(workspace, base.packageReport)), base.packageSHA);
  assert.equal(fileHash(path.join(workspace, base.imageReport)), base.imageSHA);
  const packageReport = JSON.parse(read(path.join(workspace, base.packageReport)));
  const imageReport = JSON.parse(read(path.join(workspace, base.imageReport)));
  assert.equal(packageReport.status, 'passed-package-and-unit-only');
  assert.equal(packageReport.sourcePackageVerified, true);
  assert.equal(packageReport.originalCache.before.fingerprint, packageReport.originalCache.after.fingerprint);
  assert.deepEqual(packageReport.originalArchives.before, packageReport.originalArchives.after);
  assert.equal(imageReport.contract, 'isolated-backend-source-images-v1');
  assert.equal(imageReport.status, 'passed-image-artifact-binding-only');
  assert.equal(imageReport.packageReceipt.sha256, base.packageSHA);
  assert.equal(path.resolve(workspace, imageReport.packageReceipt.path), path.join(workspace, base.packageReport));
  const component = imageReport.components.find(row => row.name === 'provider');
  assert.equal(component.imageFiles.find(row => row.path.endsWith('/ibizservicerunner-provider.jar')).sha256, base.providerSHA);
  const archive = packageReport.packages.archives.find(row => row.path === 'ibiz-service-runner/ibizservicerunner-provider.jar');
  assert.equal(archive.sha256, base.providerSHA);
  assert.equal(archive.entries.find(row => row.path === moduleEntry).sha256, base.moduleSHA);
  assert.equal(archive.entries.find(row => row.path === 'BOOT-INF/classpath.idx').sha256, base.classpathSHA);
  assert.equal(archive.entries.filter(row => row.path.startsWith('BOOT-INF/lib/') && row.path.endsWith('.jar')).length, 496);
  return { packageReport, imageReport, archive };
}

function classMajor(bytes) {
  assert.equal(bytes.readUInt32BE(0), 0xcafebabe);
  return bytes.readUInt16BE(6);
}

function manifest(java, tools, file) {
  return JSON.parse(check(run(java, ['-Xmx192m', '-XX:ActiveProcessorCount=2', '-XX:-UsePerfData',
    '-cp', tools, probeName, 'manifest', file]), 'Read-only archive manifest')).entries;
}

export function validateA01AccessOrigins(observation, compiled, expected, { runtime = false, archive = false, pid } = {}) {
  assert.equal(observation.contract, 'owned-a01-current-access-class-origins-v1');
  assert.equal(observation.runtimeObservation, runtime);
  if (runtime) assert.equal(observation.pid, pid);
  assert.equal(observation.classes.length, 3);
  for (const row of compiled) {
    const actual = observation.classes.find(item => item.entry === row.entry);
    assert.ok(actual, 'Actual loaded class origin missing');
    assert.equal(actual.sha256, row.afterSha256, 'Actual class resource differs from the compiled candidate');
    if (runtime || archive) {
      assert.ok(actual.origin.startsWith('jar:'));
      const index = actual.origin.indexOf('!/');
      assert.ok(index > 4);
      assert.equal(fileURLToPath(new URL(actual.origin.slice(4, index))), expected);
      assert.ok(actual.origin.slice(index).startsWith(`!/${moduleEntry}`));
      if (runtime && row.entry === A01_CURRENT_ACCESS_CLASSES[0]) assert.equal(actual.alreadyLoaded, true,
        'The manager must already be loaded by the actual provider');
      if (archive) assert.equal(actual.loader, 'org.springframework.boot.loader.LaunchedURLClassLoader');
    } else assert.equal(fileURLToPath(new URL(actual.origin)), expected);
    assert.ok(actual.resource.includes(row.entry));
  }
  return { classes: 3, runtimeObservation: runtime, archiveLoaderObservation: archive, authorizationAcceptance: false };
}

export function validateA01CurrentAccessSelection(selection, workspace = workspaceDefault) {
  assert.equal(selection?.contract, 'owned-a01-current-access-provider-selection-v1');
  assert.deepEqual(Object.keys(selection).sort(), ['candidatePath', 'candidateSha256', 'contract', 'receiptPath', 'receiptSha256']);
  for (const key of ['receiptPath', 'candidatePath']) {
    const absolute = path.resolve(workspace, selection[key]);
    assert.ok(absolute.startsWith(`${path.join(workspace, '.artifacts/owned-a01-current-access-provider-')}`));
    assert.ok(!/[\r\n\0]/.test(absolute));
  }
  for (const key of ['receiptSha256', 'candidateSha256']) assert.match(selection[key], /^[a-f0-9]{64}$/);
  assert.equal(path.dirname(path.resolve(workspace, selection.candidatePath)),
    path.join(path.dirname(path.resolve(workspace, selection.receiptPath)), 'package'));
  return selection;
}

export function verifyOwnedA01CurrentAccessProvider({
  workspace = workspaceDefault, receiptPath, receiptSha256,
} = {}) {
  workspace = path.resolve(workspace);
  const absoluteReceipt = path.resolve(workspace, receiptPath);
  assert.ok(absoluteReceipt.startsWith(`${workspace}/.artifacts/owned-a01-current-access-provider-`));
  assert.equal(path.basename(absoluteReceipt), 'report.private.json');
  assert.match(receiptSha256 ?? '', /^[a-f0-9]{64}$/, 'An explicit reviewed receipt SHA is required');
  assert.equal(fileHash(absoluteReceipt), receiptSha256);
  const receipt = JSON.parse(read(absoluteReceipt));
  const directory = path.dirname(absoluteReceipt);
  const resolveOutput = row => {
    const file = path.resolve(directory, row.path);
    assert.ok(file.startsWith(`${directory}/`));
    assert.equal(fileHash(file), row.sha256, 'Candidate evidence or artifact changed');
    return file;
  };
  assert.equal(receipt.contract, 'owned-a01-current-access-provider-v1');
  assert.equal(receipt.status, 'PREPARED-CURRENT-ACCESS-PROVIDER-NOT-HTTP-ACCEPTED');
  assert.equal(receipt.httpAcceptance, false);
  assert.equal(receipt.fullA01Acceptance, false);
  assert.equal(receipt.eightServiceReplayExecuted, false);
  assert.equal(receipt.original.sha256, A01_CURRENT_ACCESS_BASE.providerSHA);
  assert.equal(receipt.cleanup.processExited, true);
  assert.equal(receipt.cleanup.runtimeEmpty, true);
  baseInputs(workspace);
  assert.deepEqual(receipt.sources.map(({ path, sha256 }) => ({ path, sha256 })),
    A01_CURRENT_ACCESS_SOURCES.map(({ path, sha256 }) => ({ path, sha256 })));
  for (const row of receipt.sources) {
    assert.equal(fileHash(path.join(workspace, row.path)), row.sha256, 'Maintained source drift requires a fresh compile');
    resolveOutput(row.snapshot);
  }
  for (const row of receipt.toolInputs) {
    assert.equal(fileHash(path.join(workspace, row.path)), row.sha256, 'Compiler or tool source changed');
  }
  for (const row of receipt.toolchain) {
    assert.equal(fileHash(path.join(workspace, toolchainRoot, row.path)), row.sha256, 'Exact cached toolchain changed');
  }
  validateA01AccessEmitted(receipt.compiled.map(row => row.entry));
  for (const row of receipt.compiled) {
    assert.equal(classMajor(read(resolveOutput(row.file))), 55);
    assert.equal(row.file.sha256, row.afterSha256);
    assert.equal(row.major, 55);
    assert.equal(row.added, row.entry === newEntry);
  }
  assert.deepEqual(receipt.tools.classes.map(row => path.basename(row.path)).sort(),
    ['OwnedA01CurrentAccessProbe.class', 'PrepareRuntimeArchiveOverlay.class']);
  for (const row of receipt.tools.classes) assert.equal(classMajor(read(resolveOutput(row))), 55);
  const agent = resolveOutput(receipt.tools.agent);
  const candidate = resolveOutput(receipt.candidate);
  const oldModule = resolveOutput(receipt.rollbackModule);
  const nextModule = resolveOutput(receipt.module);
  const java = path.join(workspace, toolchainRoot, 'toolchain/openjdk/bin/java');
  const tools = path.join(directory, 'tools/classes');
  const originalManifest = manifest(java, tools, path.join(workspace, A01_CURRENT_ACCESS_BASE.provider));
  const candidateManifest = manifest(java, tools, candidate);
  const oldModuleManifest = manifest(java, tools, oldModule);
  const nextModuleManifest = manifest(java, tools, nextModule);
  const agentManifest = manifest(java, tools, agent);
  assert.deepEqual(agentManifest.filter(row => !row.entry.endsWith('/')).map(row => row.entry).sort(),
    ['META-INF/MANIFEST.MF', `${probeName}.class`]);
  assert.equal(agentManifest.find(row => row.entry === `${probeName}.class`).sha256,
    receipt.tools.classes.find(row => path.basename(row.path) === `${probeName}.class`).sha256);
  const agentAttributes = check(run('unzip', ['-p', agent, 'META-INF/MANIFEST.MF']), 'Read observer manifest');
  assert.match(agentAttributes, /Agent-Class: OwnedA01CurrentAccessProbe/);
  assert.match(agentAttributes, /Can-Redefine-Classes: false/);
  assert.match(agentAttributes, /Can-Retransform-Classes: false/);
  assert.equal(fileHash(oldModule), A01_CURRENT_ACCESS_BASE.moduleSHA);
  const extracted = check(run('unzip', ['-p', candidate, moduleEntry], { encoding: null, maxBuffer: 16 * 1024 ** 2 }),
    'Read candidate nested module');
  assert.equal(digest(extracted), receipt.module.sha256);
  validateA01AccessDelta(oldModuleManifest, nextModuleManifest, receipt.compiled);
  validateA01AccessDelta(originalManifest, candidateManifest, [{
    entry: moduleEntry, beforeSha256: A01_CURRENT_ACCESS_BASE.moduleSHA,
    afterSha256: receipt.module.sha256, added: false,
  }]);
  const index = check(run('unzip', ['-p', path.join(workspace, A01_CURRENT_ACCESS_BASE.provider), 'BOOT-INF/classpath.idx']), 'Read actual classpath');
  assert.equal(digest(index), A01_CURRENT_ACCESS_BASE.classpathSHA);
  const ordered = orderA01ProviderDependencies(index, receipt.dependencies);
  const base = baseInputs(workspace);
  for (const row of ordered) {
    const expected = base.archive.entries.find(entry => entry.path === row.entry);
    assert.equal(row.sha256, expected.sha256);
    assert.equal(row.bytes, expected.bytes);
  }
  validateA01AccessOrigins(receipt.offlineOrigins, receipt.compiled, nextModule);
  validateA01AccessOrigins(receipt.candidateBootOrigins, receipt.compiled, candidate, { archive: true });
  const selection = {
    contract: 'owned-a01-current-access-provider-selection-v1',
    receiptPath: path.relative(workspace, absoluteReceipt), receiptSha256,
    candidatePath: path.relative(workspace, candidate), candidateSha256: receipt.candidate.sha256,
  };
  validateA01CurrentAccessSelection(selection, workspace);
  const files = [absoluteReceipt, candidate, oldModule, nextModule, agent,
    ...[A01_CURRENT_ACCESS_BASE.provider, A01_CURRENT_ACCESS_BASE.packageReport,
      A01_CURRENT_ACCESS_BASE.imageReport].map(name => path.join(workspace, name)),
    ...receipt.sources.map(row => path.join(directory, row.snapshot.path)),
    ...receipt.compiled.map(row => path.join(directory, row.file.path)),
    ...receipt.tools.classes.map(row => path.join(directory, row.path)),
    ...receipt.toolInputs.map(row => path.join(workspace, row.path)),
    ...receipt.toolchain.map(row => path.join(workspace, toolchainRoot, row.path))];
  return { selection, receipt, directory, candidate, agent, java, tools,
    inputs: [...new Set(files)].map(file => ({ path: path.relative(workspace, file), sha256: fileHash(file) })) };
}

export function observeOwnedA01CurrentAccess({
  verified, directory, witness, executeOwned = false,
} = {}) {
  assert.equal(executeOwned, true, 'Runtime origin attachment requires explicit owned replay execution');
  assert.equal(witness.role, 'provider');
  assert.equal(witness.directory, directory);
  assert.ok(witness.inputs.some(row => row.path === verified.candidate && row.sha256 === verified.selection.candidateSha256));
  const cmdline = read(`/proc/${witness.pid}/cmdline`).toString().split('\0');
  const index = cmdline.indexOf('-jar');
  assert.ok(index > 0 && cmdline[index + 1] === verified.candidate, 'Actual provider must run the candidate archive');
  assert.equal(fileHash(verified.candidate), verified.selection.candidateSha256);
  const output = path.join(directory, 'provider-current-access-origins.private.json');
  assert.equal(fs.existsSync(output), false);
  check(run(verified.java, ['-Xmx64m', '-XX:ActiveProcessorCount=2', '-XX:-UsePerfData',
    '--add-modules', 'jdk.attach', '-cp', verified.tools, probeName,
    'attach', String(witness.pid), verified.agent, output], { timeout: 30_000 }), 'Observe exact owned provider class origins');
  const observation = JSON.parse(read(output));
  validateA01AccessOrigins(observation, verified.receipt.compiled, verified.candidate, { runtime: true, pid: witness.pid });
  return { path: output, sha256: fileHash(output), pid: witness.pid,
    candidatePath: verified.candidate, candidateSha256: verified.selection.candidateSha256,
    classes: observation.classes, runtimeObservation: true, authorizationAcceptance: false };
}

async function inner(directory) {
  const input = JSON.parse(read(path.join(directory, 'input.private.json')));
  assert.equal(process.env.A01_ACCESS_NONCE, input.nonce);
  for (const name of ['net', 'mnt', 'pid']) assert.notEqual(fs.readlinkSync(`/proc/self/ns/${name}`), input.namespaces[name]);
  const group = fs.readFileSync('/proc/self/cgroup', 'utf8').trim().match(/^0::(.+)$/)[1];
  const cgroup = `/sys/fs/cgroup${group}`;
  assert.equal(Number(fs.readFileSync(`${cgroup}/memory.max`)), limits.memory);
  assert.equal(Number(fs.readFileSync(`${cgroup}/memory.swap.max`)), 0);
  const cpu = fs.readFileSync(`${cgroup}/cpu.max`, 'utf8').trim().split(/\s+/).map(Number);
  assert.equal(cpu[0] / cpu[1], 2);
  const runtime = path.join(directory, 'runtime');
  const mounts = fs.readFileSync('/proc/self/mountinfo', 'utf8').split('\n');
  assert.ok(mounts.find(line => line.split(' ')[4] === '/')?.split(' ')[5].split(',').includes('ro'));
  assert.ok(mounts.find(line => line.split(' ')[4] === runtime)?.includes('size=1048576k'));
  const report = { status: 'FAILED', isolation: { group, memoryMax: limits.memory, swap: 0,
    cpu, hostRootReadOnly: true, separateNetworkMountPID: true, runtimeDisk: limits.runtimeDisk }, commands: [] };
  const java = path.join(input.jdk, 'bin/java');
  const call = (label, executable, args, options) => {
    const result = run(executable, args, { cwd: runtime, ...options });
    report.commands.push({ label, executable, args, status: result.status, signal: result.signal,
      stdout: write(directory, `commands/${label}.stdout.private.log`, result.stdout ?? ''),
      stderr: write(directory, `commands/${label}.stderr.private.log`, result.stderr ?? '') });
    return check(result, label);
  };
  try {
    for (const name of ['dependencies', 'classes', 'empty-sourcepath', 'tools']) fs.mkdirSync(path.join(runtime, name), { mode: 0o700 });
    for (const name of ['tools/classes', 'package', 'compiled', 'rollback']) fs.mkdirSync(path.join(directory, name), { recursive: true, mode: 0o700 });
    call('compile-standard-tools', path.join(input.jdk, 'bin/javac'), ['-J-Xmx192m', '-J-XX:ActiveProcessorCount=2',
      '--release', '11', '-encoding', 'UTF-8', '-proc:none', '-d', path.join(directory, 'tools/classes'),
      path.join(workspaceDefault, helperSource), path.join(workspaceDefault, probeSource)]);
    const toolRows = fs.readdirSync(path.join(directory, 'tools/classes')).sort();
    assert.deepEqual(toolRows, ['OwnedA01CurrentAccessProbe.class', 'PrepareRuntimeArchiveOverlay.class']);
    report.tools = { classes: toolRows.map(name => ({
      path: `tools/classes/${name}`, sha256: fileHash(path.join(directory, 'tools/classes', name)),
      bytes: fs.statSync(path.join(directory, 'tools/classes', name)).size,
      major: classMajor(read(path.join(directory, 'tools/classes', name))),
    })) };
    assert.ok(report.tools.classes.every(row => row.major === 55));
    const archive = (label, args) => JSON.parse(call(label, java,
      ['-Xmx256m', '-XX:ActiveProcessorCount=2', '-XX:-UsePerfData',
        '-cp', path.join(directory, 'tools/classes'), 'PrepareRuntimeArchiveOverlay', ...args]));
    const original = path.join(workspaceDefault, A01_CURRENT_ACCESS_BASE.provider);
    const extracted = archive('extract-actual-A01-dependencies', ['extract', original, path.join(runtime, 'dependencies')]);
    const index = call('read-plain-classpath-index', '/usr/bin/unzip', ['-p', original, 'BOOT-INF/classpath.idx']);
    assert.equal(digest(index), A01_CURRENT_ACCESS_BASE.classpathSHA);
    const ordered = orderA01ProviderDependencies(index, extracted.dependencies);
    const expected = input.packageDependencies;
    for (const row of ordered) {
      const pinned = expected.find(item => item.path === row.entry);
      assert.equal(row.sha256, pinned.sha256);
      assert.equal(row.bytes, pinned.bytes);
    }
    report.dependencies = ordered.map(({ file, ...row }) => row);
    const oldModule = ordered.find(row => row.entry === moduleEntry);
    assert.equal(oldModule.sha256, A01_CURRENT_ACCESS_BASE.moduleSHA);
    const beforeManifest = manifest(java, path.join(directory, 'tools/classes'), oldModule.file);
    const oldClass = beforeManifest.find(row => row.entry === A01_CURRENT_ACCESS_CLASSES[0]);
    const classBytes = Buffer.from(call('read-original-manager-class', '/usr/bin/unzip',
      ['-p', oldModule.file, oldClass.entry], { encoding: null }));
    assert.equal(classMajor(classBytes), 55);
    fs.copyFileSync(oldModule.file, path.join(directory, 'rollback/ibiz-modeling-core.original.jar'), fs.constants.COPYFILE_EXCL);
    report.rollbackModule = { path: 'rollback/ibiz-modeling-core.original.jar', sha256: oldModule.sha256, bytes: oldModule.bytes };
    call('compile-complete-maintained-access-sources', path.join(input.jdk, 'bin/javac'),
      ['-J-Xmx512m', '-J-XX:ActiveProcessorCount=2', '--release', '11', '-encoding', 'UTF-8',
        '-proc:none', '-implicit:none', '-sourcepath', path.join(runtime, 'empty-sourcepath'),
        '-cp', ordered.map(row => row.file).join(path.delimiter), '-d', path.join(runtime, 'classes'),
        ...input.sources.map(row => path.join(directory, row.snapshot.path))]);
    const emitted = [];
    const visit = relative => {
      for (const entry of fs.readdirSync(path.join(runtime, 'classes', relative), { withFileTypes: true })) {
        const name = path.posix.join(relative, entry.name);
        if (entry.isDirectory()) visit(name); else emitted.push(name);
      }
    };
    visit('');
    report.emitted = emitted;
    validateA01AccessEmitted(emitted);
    for (const row of ordered) assert.equal(fileHash(row.file), row.sha256, 'Actual compiler classpath changed');
    report.compiled = emitted.sort().map(entry => {
      const bytes = read(path.join(runtime, 'classes', entry));
      assert.equal(classMajor(bytes), 55);
      const old = beforeManifest.find(row => row.entry === entry);
      assert.equal(Boolean(old), entry !== newEntry);
      const file = write(directory, `compiled/${entry}`, bytes);
      return { entry, beforeSha256: old?.sha256 ?? null, afterSha256: file.sha256,
        added: !old, major: 55, file };
    });
    for (const row of report.compiled) {
      call(`review-${path.basename(row.entry).replaceAll('$', '-')}`, path.join(input.jdk, 'bin/javap'),
        ['-classpath', path.join(runtime, 'classes'), '-p', '-c', '-s', row.entry.slice(0, -6).replaceAll('/', '.')]);
    }
    const nextModule = path.join(directory, 'package/ibiz-modeling-core.current-access.jar');
    report.moduleAudit = archive('overlay-only-three-access-classes', ['overlay', oldModule.file, nextModule,
      ...report.compiled.map(row => `${row.entry}=${path.join(directory, row.file.path)}`)]);
    validateA01AccessDelta(beforeManifest, manifest(java, path.join(directory, 'tools/classes'), nextModule), report.compiled);
    report.module = { path: path.relative(directory, nextModule), sha256: fileHash(nextModule), bytes: fs.statSync(nextModule).size };
    const candidate = path.join(runtime, 'provider.candidate.jar');
    report.providerAudit = archive('overlay-only-modeling-core', ['overlay', original, candidate, `${moduleEntry}=${nextModule}`]);
    const repeated = path.join(runtime, 'provider.repeat.jar');
    archive('repeat-exact-provider-overlay', ['overlay', original, repeated, `${moduleEntry}=${nextModule}`]);
    assert.equal(fileHash(candidate), fileHash(repeated));
    fs.rmSync(repeated);
    const output = path.join(directory, 'package/ibizservicerunner-provider.current-access.private.jar');
    fs.copyFileSync(candidate, output, fs.constants.COPYFILE_EXCL);
    report.candidate = { path: path.relative(directory, output), sha256: fileHash(output), bytes: fs.statSync(output).size };
    validateA01AccessDelta(manifest(java, path.join(directory, 'tools/classes'), original),
      manifest(java, path.join(directory, 'tools/classes'), output),
      [{ entry: moduleEntry, beforeSha256: oldModule.sha256, afterSha256: report.module.sha256, added: false }]);
    const candidateClasspath = ordered.map(row => row.entry === moduleEntry ? nextModule : row.file);
    report.offlineOrigins = JSON.parse(call('load-actual-candidate-classes-with-original-classpath', java,
      ['-Xmx192m', '-XX:ActiveProcessorCount=2', '-XX:-UsePerfData', '--add-modules', 'jdk.attach',
        '-cp', [path.join(directory, 'tools/classes'), ...candidateClasspath].join(path.delimiter), probeName, 'origins']));
    validateA01AccessOrigins(report.offlineOrigins, report.compiled, nextModule);
    report.candidateBootOrigins = JSON.parse(call('load-exact-candidate-with-actual-Boot-loader', java,
      ['-Xmx256m', '-XX:ActiveProcessorCount=2', '-XX:-UsePerfData', '--add-modules', 'jdk.attach',
        '-cp', path.join(directory, 'tools/classes'), probeName, 'boot-origins', output]));
    validateA01AccessOrigins(report.candidateBootOrigins, report.compiled, output, { archive: true });
    write(directory, 'tools/agent-manifest.private.mf',
      'Manifest-Version: 1.0\nAgent-Class: OwnedA01CurrentAccessProbe\nCan-Redefine-Classes: false\nCan-Retransform-Classes: false\n\n');
    call('package-read-only-origin-observer', path.join(input.jdk, 'bin/jar'), ['--create',
      '--file', path.join(directory, 'tools/current-access-origin-agent.jar'),
      '--manifest', path.join(directory, 'tools/agent-manifest.private.mf'),
      '-C', path.join(directory, 'tools/classes'), `${probeName}.class`]);
    report.tools.agent = { path: 'tools/current-access-origin-agent.jar',
      sha256: fileHash(path.join(directory, 'tools/current-access-origin-agent.jar')),
      bytes: fs.statSync(path.join(directory, 'tools/current-access-origin-agent.jar')).size };
    report.archiveReplayByteIdentical = true;
    report.status = 'PASS-COMPILE-AND-EXACT-OVERLAY';
  } catch (error) { report.error = String(error); }
  finally {
    for (const name of fs.readdirSync(runtime)) fs.rmSync(path.join(runtime, name), { recursive: true, force: true });
    report.runtimeEmpty = fs.readdirSync(runtime).length === 0;
    report.memoryPeak = Number(fs.readFileSync(`${cgroup}/memory.peak`));
    write(directory, 'inner.private.json', report);
  }
  assert.equal(report.status, 'PASS-COMPILE-AND-EXACT-OVERLAY', 'Compile/package failed; inspect retained diagnostics');
}

export async function prepareOwnedA01CurrentAccessProvider({ output } = {}) {
  const workspace = workspaceDefault;
  const directory = path.resolve(output);
  assert.equal(path.dirname(directory), fs.realpathSync(path.join(workspace, '.artifacts')));
  assert.match(path.basename(directory), /^owned-a01-current-access-provider-[a-z0-9-]+$/);
  assert.equal(fs.existsSync(directory), false, 'Use a new output; preserve previous evidence');
  const base = baseInputs(workspace);
  process.umask(0o077);
  fs.mkdirSync(directory, { mode: 0o700 });
  const report = { contract: 'owned-a01-current-access-provider-v1', status: 'FAILED',
    startedAt: new Date().toISOString(), limits, original: { path: A01_CURRENT_ACCESS_BASE.provider,
      sha256: A01_CURRENT_ACCESS_BASE.providerSHA }, sources: [], toolInputs: [],
    packageReceipt: { path: A01_CURRENT_ACCESS_BASE.packageReport, sha256: A01_CURRENT_ACCESS_BASE.packageSHA },
    imageReceipt: { path: A01_CURRENT_ACCESS_BASE.imageReport, sha256: A01_CURRENT_ACCESS_BASE.imageSHA },
    originalCacheFingerprint: base.packageReport.originalCache.before.fingerprint,
    originalArchives: base.packageReport.originalArchives.before,
    httpAcceptance: false, fullA01Acceptance: false, typedRoot36Acceptance: false,
    eightServiceReplayExecuted: false, sharedWrites: 0, dockerOperations: 0, cleanup: {} };
  const unit = `aibiz-a01-access-build-${randomUUID().replaceAll('-', '')}`;
  try {
    report.sources = A01_CURRENT_ACCESS_SOURCES.map(row => {
      const bytes = read(path.join(workspace, row.path));
      assert.equal(digest(bytes), row.sha256, 'Maintained access source requires review before compilation');
      return { ...row, snapshot: write(directory, `sources/${path.basename(row.path)}`, bytes) };
    });
    const toolchain = JSON.parse(read(path.join(workspace, toolchainRoot, 'candidate-manifest.private.json')));
    assert.equal(fileHash(path.join(workspace, toolchainRoot, 'candidate-manifest.private.json')), toolchainManifestSHA);
    report.toolInputs = [helperSource, probeSource, path.relative(workspace, filename),
      'scripts/tests/prepare-owned-a01-current-access-provider.test.mjs',
      `${toolchainRoot}/candidate-manifest.private.json`].map(name =>
      ({ path: name, sha256: fileHash(path.join(workspace, name)) }));
    assert.equal(report.toolInputs.find(row => row.path === helperSource).sha256,
      'dbda82c828e18a41facd1de8246a4456a2600d6e40c45c6ebd44d8c3c1be63d4');
    report.toolchain = toolchain.privateFiles.filter(row => row.path.startsWith('toolchain/openjdk/'));
    for (const row of report.toolchain) assert.equal(fileHash(path.join(workspace, toolchainRoot, row.path)), row.sha256);
    fs.mkdirSync(path.join(directory, 'runtime'), { mode: 0o700 });
    const input = { directory, nonce: randomUUID(), sources: report.sources,
      jdk: path.join(workspace, toolchainRoot, 'toolchain/openjdk'),
      packageDependencies: base.archive.entries.filter(row => row.path.startsWith('BOOT-INF/lib/') && row.path.endsWith('.jar')),
      namespaces: Object.fromEntries(['net', 'mnt', 'pid'].map(name => [name, fs.readlinkSync(`/proc/self/ns/${name}`)])) };
    write(directory, 'input.private.json', input);
    const result = run('/usr/bin/systemd-run', ['--user', `--unit=${unit}`, '--wait', '--pipe', '--collect',
      `--property=MemoryMax=${limits.memory}`, '--property=MemorySwapMax=0', '--property=CPUQuota=200%',
      '--property=TasksMax=128', '--property=LimitCORE=0', '--property=LimitFSIZE=536870912', '--property=RuntimeMaxSec=180',
      '/usr/bin/bwrap', '--unshare-user', '--unshare-net', '--unshare-pid', '--unshare-ipc', '--unshare-uts',
      '--new-session', '--die-with-parent', '--ro-bind', '/', '/', '--bind', directory, directory,
      '--size', String(limits.runtimeDisk), '--tmpfs', path.join(directory, 'runtime'),
      '--size', '4194304', '--tmpfs', '/tmp', '--size', '1048576', '--tmpfs', '/run', '--proc', '/proc', '--dev', '/dev',
      '--clearenv', '--setenv', 'PATH', '/usr/bin:/bin', '--setenv', 'LANG', 'C.UTF-8',
      '--setenv', 'A01_ACCESS_NONCE', input.nonce, process.execPath, filename, '--inner', directory],
    { timeout: 195_000 });
    write(directory, 'execution.stdout.private.log', result.stdout ?? '');
    write(directory, 'execution.stderr.private.log', result.stderr ?? '');
    const observed = JSON.parse(read(path.join(directory, 'inner.private.json')));
    report.innerStatus = observed.status;
    Object.assign(report, Object.fromEntries(['tools', 'dependencies', 'compiled', 'emitted', 'moduleAudit',
      'providerAudit', 'candidate', 'rollbackModule', 'module', 'offlineOrigins', 'archiveReplayByteIdentical',
      'candidateBootOrigins', 'isolation', 'memoryPeak', 'commands']
      .filter(key => observed[key] !== undefined).map(key => [key, observed[key]])));
    if (observed.error) report.compileOrPackageFailure = observed.error;
    check(result, 'Bounded A01 current access compilation/package');
    for (const row of report.sources) assert.equal(fileHash(path.join(workspace, row.path)), row.sha256);
    for (const row of report.toolInputs) assert.equal(fileHash(path.join(workspace, row.path)), row.sha256);
    for (const row of report.toolchain) assert.equal(fileHash(path.join(workspace, toolchainRoot, row.path)), row.sha256);
    baseInputs(workspace);
    report.status = 'PREPARED-CURRENT-ACCESS-PROVIDER-NOT-HTTP-ACCEPTED';
  } catch (error) { report.error = String(error); }
  finally {
    const state = run('/usr/bin/systemctl', ['--user', 'show', unit,
      '--property=LoadState', '--property=ActiveState', '--property=ControlGroup']);
    const values = Object.fromEntries((state.stdout ?? '').trim().split('\n').map(row => row.split('=')));
    report.cleanup.processExited = ['inactive', 'failed'].includes(values.ActiveState)
      && ['loaded', 'not-found'].includes(values.LoadState);
    report.cleanup.runtimeEmpty = fs.existsSync(path.join(directory, 'runtime'))
      && fs.readdirSync(path.join(directory, 'runtime')).length === 0;
    if (report.isolation?.group) report.cleanup.cgroupAbsent = !fs.existsSync(`/sys/fs/cgroup${report.isolation.group}`);
    if (!report.cleanup.processExited || !report.cleanup.runtimeEmpty) report.status = 'FAILED-CLEANUP';
    report.retainedDiskBytes = Number(check(run('/usr/bin/du', ['-sb', directory]), 'Private output size').split(/\s/)[0]);
    assert.ok(report.retainedDiskBytes < limits.retainedDisk);
    assert.ok(limits.runtimeDisk + limits.retainedDisk + 5 * 1024 ** 2 < limits.totalDisk);
    report.finishedAt = new Date().toISOString();
    write(directory, 'report.private.json', report);
  }
  assert.equal(report.status, 'PREPARED-CURRENT-ACCESS-PROVIDER-NOT-HTTP-ACCEPTED',
    `A01 package preparation failed; retained exact evidence: ${directory}`);
  const receiptPath = path.join(directory, 'report.private.json');
  const receiptSha256 = fileHash(receiptPath);
  const selection = {
    contract: 'owned-a01-current-access-provider-selection-v1',
    receiptPath: path.relative(workspace, receiptPath), receiptSha256,
    candidatePath: path.relative(workspace, path.join(directory, report.candidate.path)),
    candidateSha256: report.candidate.sha256,
  };
  validateA01CurrentAccessSelection(selection, workspace);
  const selectionFile = write(directory, 'candidate-selection.private.json', selection);
  return { report, receiptPath, receiptSha256, selectionFile };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const args = process.argv.slice(2);
    if (args.length === 2 && args[0] === '--inner') await inner(path.resolve(args[1]));
    else if (args.length === 4 && args[0] === '--verify-receipt' && args[2] === '--sha256') {
      const value = verifyOwnedA01CurrentAccessProvider({ receiptPath: args[1], receiptSha256: args[3] });
      console.log(JSON.stringify(value.selection));
    } else {
      assert.ok(args.length === 2 && args[0] === '--output',
        'Use --output new-private-directory or --verify-receipt receipt --sha256 hash');
      const value = await prepareOwnedA01CurrentAccessProvider({ output: args[1] });
      console.log(JSON.stringify({ status: value.report.status, receiptPath: value.receiptPath,
        receiptSha256: value.receiptSha256, candidate: value.report.candidate,
        selectionFile: value.selectionFile,
        emitted: value.report.compiled.map(row => ({ entry: row.entry, added: row.added, sha256: row.afterSha256 })),
        cleanup: value.report.cleanup, httpAcceptance: false }));
    }
  } catch (error) { console.error(String(error)); process.exitCode = 1; }
}
