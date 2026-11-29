#!/usr/bin/env node

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const artifacts = path.join(workspace, '.artifacts');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const json = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`);

export const R4_REPORT = Object.freeze({
  path: '.artifacts/current-operator-source-20261129-r4/report.private.json',
  sha256: 'caf6d7e2dec5dd0e1e94b3e425d204c75a537f34e1aaf2f6f57bd34b089a8a3b',
});
export const ORIGINAL_PERSON_SOURCE_SHA256 =
  'adbbac30ebf8ed7b41a3f6adaf8a872b0709ca1c2222d4e20b25b5d204680c2a';
export const CANDIDATE_PERSON_SOURCE_SHA256 =
  '4305994dc80d73866e96145906379c5bd1b66d738eb57f2539277dbbc2e21bba';
export const PERSON_CLASS_ENTRY =
  'cn/ibizlab/core/ad/service/impl/SysPersonServiceImpl.class';
export const PERSON_MODULE_ENTRY = 'packages/uaa-user-reconstructed.jar';
export const CURRENT_UAA_IMAGE =
  'sha256:8f65be60bd121fbf4c300c66698660621ff1ffdfcb7a506f3b958d80f7934c0c';
export const CURRENT_ALLINONE_IMAGE =
  'sha256:0823e8b5dd2b48f900253ccfc27dbafb4d4ca1b9217881249b58b07c3f203a90';
export const ARCHIVE_HELPER =
  'scripts/fixtures/PrepareRuntimeArchiveOverlay.java';
export const ARCHIVE_HELPER_SHA256 =
  'dbda82c828e18a41facd1de8246a4456a2600d6e40c45c6ebd44d8c3c1be63d4';

function secureRead(filename) {
  const absolute = path.resolve(filename);
  assert.equal(fs.realpathSync(absolute), absolute);
  const stat = fs.lstatSync(absolute);
  assert.ok(stat.isFile() && !stat.isSymbolicLink() && stat.nlink === 1);
  const fd = fs.openSync(absolute, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const before = fs.fstatSync(fd);
    const bytes = fs.readFileSync(fd);
    const after = fs.fstatSync(fd);
    const current = fs.lstatSync(absolute);
    for (const key of ['dev', 'ino', 'size', 'mtimeMs', 'ctimeMs']) {
      assert.equal(before[key], after[key]);
      assert.equal(before[key], current[key]);
    }
    return bytes;
  } finally {
    fs.closeSync(fd);
  }
}

function writePrivate(directory, relative, bytes) {
  assert.ok(!path.isAbsolute(relative) && !relative.split('/').includes('..'));
  const filename = path.join(directory, relative);
  fs.mkdirSync(path.dirname(filename), { recursive: true, mode: 0o700 });
  fs.writeFileSync(filename, bytes, { flag: 'wx', mode: 0o600 });
  return { path: relative, bytes: bytes.length, sha256: digest(bytes) };
}

function runCommand(directory, executable, args, { binary = false } = {}) {
  const result = spawnSync(executable, args, {
    cwd: directory, encoding: binary ? null : 'utf8',
    timeout: 120_000, maxBuffer: 32 * 1024 * 1024,
  });
  assert.equal(result.error, undefined, 'command spawn failed');
  assert.equal(result.signal, null, 'command terminated by signal');
  assert.equal(result.status, 0, `command exit ${result.status}`);
  return result.stdout;
}

function runLogged(directory, report, phase, executable, args, write) {
  const result = spawnSync(executable, args, {
    cwd: directory, encoding: 'utf8', timeout: 120_000, maxBuffer: 32 * 1024 * 1024,
  });
  const stdout = write(`commands/${phase}.stdout.private.log`, Buffer.from(result.stdout ?? ''));
  const stderr = write(`commands/${phase}.stderr.private.log`, Buffer.from(result.stderr ?? ''));
  report.commands.push({ phase, executable, args, status: result.status,
    signal: result.signal, stdout, stderr });
  assert.equal(result.error, undefined, `${phase} spawn failed`);
  assert.equal(result.signal, null, `${phase} signal`);
  assert.equal(result.status, 0, `${phase} exit ${result.status}`);
  return result.stdout;
}

function classMajor(bytes) {
  assert.equal(bytes.readUInt32BE(0), 0xcafebabe);
  return bytes.readUInt16BE(6);
}

export function archiveAudit(audit, targetEntries) {
  assert.ok(Array.isArray(audit.entries));
  const target = new Set(targetEntries);
  const changed = [];
  for (const row of audit.entries) {
    assert.equal(row.added, false);
    assert.equal(row.removed, undefined);
    assert.equal(typeof row.beforeSha256, 'string');
    assert.equal(typeof row.afterSha256, 'string');
    const isChanged = row.beforeSha256 !== row.afterSha256;
    assert.equal(row.changed, isChanged);
    if (isChanged) {
      assert.ok(target.has(row.entry), `Unexpected archive payload change: ${row.entry}`);
      changed.push(row.entry);
    }
  }
  assert.deepEqual(changed.sort(), [...target].sort());
  return { entries: audit.entries.length, changed };
}

export function summarizeMethodBytecode(javapText) {
  const lines = javapText.split(/\r?\n/);
  const starts = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (!/^\s{2}(?:public|private|protected|static|final|native|synchronized|abstract|strictfp)/.test(line)
      || !line.includes('(')) continue;
    starts.push(index);
  }
  const result = {};
  for (let index = 0; index < starts.length; index += 1) {
    const from = starts[index];
    const to = starts[index + 1] ?? lines.length;
    const block = `${lines.slice(from, to).join('\n')}\n`;
    const header = lines[from].trim().replace(/\s+Code:.*$/, '');
    const name = header.match(/(?:^| )([\w$<>]+)\([^;]*\)/)?.[1] ?? header;
    result[name] = { sha256: digest(Buffer.from(block)), header, bytes: Buffer.byteLength(block) };
  }
  return result;
}

export function compareRebuiltAndShippedMethods(shipped, rebuilt, excluded = ['create', 'remove']) {
  const names = [...new Set([...Object.keys(shipped), ...Object.keys(rebuilt)])].sort();
  const differences = names.filter(name =>
    JSON.stringify(shipped[name] ?? null) !== JSON.stringify(rebuilt[name] ?? null));
  return {
    shippedMethods: Object.keys(shipped).sort(),
    rebuiltMethods: Object.keys(rebuilt).sort(),
    differences,
    nonTargetDifferences: differences.filter(name => !excluded.includes(name)),
  };
}

export function replaceClasspathModule(jars, targetSuffix, replacementPath) {
  assert.ok(Array.isArray(jars) && jars.length > 0);
  const matches = jars.filter(row => row.path.endsWith(targetSuffix));
  assert.equal(matches.length, 1, `Expected exactly one classpath module: ${targetSuffix}`);
  const target = matches[0].path;
  const ordered = jars.map(row => ({
    ...row,
    selectedPath: row.path === target ? replacementPath : row.path,
    replaced: row.path === target,
  }));
  assert.equal(ordered.filter(row => row.replaced).length, 1);
  return { target, targetIndex: ordered.findIndex(row => row.replaced), ordered };
}

function parseR4(root) {
  const bytes = secureRead(path.join(root, R4_REPORT.path));
  assert.equal(digest(bytes), R4_REPORT.sha256);
  const report = JSON.parse(bytes);
  assert.equal(report.status, 'PASS-SOURCE-CANDIDATE-AND-NATIVE-CONTROLLED-BOUNDARY');
  assert.equal(report.nativeComparison.status, 'PASS-NATIVE-COMPILE-AND-CONTROLLED-INVOCATION');
  assert.equal(report.correction.originalSha256, ORIGINAL_PERSON_SOURCE_SHA256);
  assert.equal(report.correction.candidateSha256, CANDIDATE_PERSON_SOURCE_SHA256);
  return { bytes, report };
}

function currentRuntimeEvidence(root, directory, report, write) {
  const inspect = spawnSync('docker', ['inspect', 'ibizlab-uaa-api'], {
    cwd: root, encoding: 'utf8', timeout: 30_000, maxBuffer: 16 * 1024 * 1024,
  });
  assert.equal(inspect.status, 0);
  const inspected = JSON.parse(inspect.stdout)[0];
  assert.equal(inspected.Image, CURRENT_UAA_IMAGE);
  const allinone = spawnSync('docker', ['inspect', 'ibiz-ebsx-allinone'], {
    cwd: root, encoding: 'utf8', timeout: 30_000, maxBuffer: 16 * 1024 * 1024,
  });
  assert.equal(allinone.status, 0);
  const inspectedAllinone = JSON.parse(allinone.stdout)[0];
  assert.equal(inspectedAllinone.Image, CURRENT_ALLINONE_IMAGE);
  const env = inspected.Config?.Env ?? [];
  const command = env.find(value => value.startsWith('UAA_COMMAND='))?.slice('UAA_COMMAND='.length)
    ?? '';
  assert.match(command, /-cp .*\/third-party\/\*:.*\/starters\/\*:.*\/packages\/\*/);
  const classpathOrder = ['/opt/uaa/third-party/*', '/opt/uaa/starters/*', '/opt/uaa/packages/*'];
  const sha = spawnSync('docker', ['exec', 'ibizlab-uaa-api', 'sh', '-c',
    'sha256sum /opt/uaa/packages/uaa-user-reconstructed.jar'], {
    cwd: root, encoding: 'utf8', timeout: 30_000, maxBuffer: 1024 * 1024,
  });
  assert.equal(sha.status, 0);
  const packageSha256 = sha.stdout.trim().split(/\s+/)[0];
  assert.match(packageSha256, /^[a-f0-9]{64}$/);
  const evidence = {
    uaaImageSha256: inspected.Image, allinoneImageSha256: inspectedAllinone.Image,
    classloaderOrder: classpathOrder,
    currentPackagePath: '/opt/uaa/packages/uaa-user-reconstructed.jar',
    currentPackageSha256: packageSha256,
    packageHashMatchesExtracted: false,
  };
  write('runtime/live-docker-inspect.private.json', Buffer.from(inspect.stdout));
  write('runtime/live-allinone-inspect.private.json', Buffer.from(allinone.stdout));
  write('runtime/live-uaa-package-sha.private.txt', Buffer.from(sha.stdout));
  report.runtime = evidence;
  return evidence;
}

export function prepareUaaPersonCacheCandidate({ root = workspace, output }) {
  const directory = path.isAbsolute(output) ? path.resolve(output) : path.resolve(root, output);
  assert.equal(path.dirname(directory), artifacts);
  assert.match(path.basename(directory), /^uaa-person-cache-candidate-[A-Za-z0-9-]+$/);
  assert.equal(fs.existsSync(directory), false);
  fs.mkdirSync(directory, { mode: 0o700 });
  const report = {
    contract: 'uaa-person-cache-candidate-v1', status: 'FAILED',
    preparedNotDeployed: true, commands: [], archiveAudits: [],
    writesToSharedRuntime: 0, databaseWrites: 0, accountWrites: 0,
    dockerLifecycleRequests: 0, sharedCacheOperations: 0,
  };
  const write = (relative, bytes) => writePrivate(directory, relative, bytes);
  try {
    const { report: r4 } = parseR4(root);
    report.r4 = { path: R4_REPORT.path, sha256: R4_REPORT.sha256,
      sourceCandidate: r4.correction.candidateSha256,
      nativeComparison: r4.nativeComparison.status };
    const dependency = r4.nativeComparison.dependency;
    for (const row of dependency.jars) {
      assert.equal(digest(secureRead(path.join(root, row.path))), row.sha256);
    }
    const java = path.join(root, dependency.java.path);
    const javac = path.join(root, dependency.javac.path);
    assert.equal(digest(secureRead(java)), dependency.java.sha256);
    assert.equal(digest(secureRead(javac)), dependency.javac.sha256);
    const originalModule = path.join(root,
      dependency.jars.find(row => row.path.endsWith('/packages/uaa-user-reconstructed.jar')).path);
    const coreModule = path.join(root,
      dependency.jars.find(row => row.path.endsWith('/packages/uaa-core-reconstructed.jar')).path);
    const apiModule = path.join(root,
      dependency.jars.find(row => row.path.endsWith('/packages/uaa-api-reconstructed.jar')).path);
    const originalModuleBytes = secureRead(originalModule);
    write('rollback/uaa-user-reconstructed.original.jar', originalModuleBytes);
    write('rollback/uaa-core-reconstructed.original.jar', secureRead(coreModule));
    write('rollback/uaa-api-reconstructed.original.jar', secureRead(apiModule));
    const sourceOrigins = r4.nativeComparison.sourceOrigins;
    const source = secureRead(path.join(root, sourceOrigins.original.source));
    const candidateSource = secureRead(path.join(root, sourceOrigins.candidate.path));
    assert.equal(digest(source), ORIGINAL_PERSON_SOURCE_SHA256);
    assert.equal(digest(candidateSource), CANDIDATE_PERSON_SOURCE_SHA256);
    write('source/SysPersonServiceImpl.original.java', source);
    write('source/SysPersonServiceImpl.candidate.java', candidateSource);
    const release8Original = path.join(directory, 'compiled/release8-original');
    const release8Candidate = path.join(directory, 'compiled/release8-candidate');
    fs.mkdirSync(release8Original, { recursive: true, mode: 0o700 });
    fs.mkdirSync(release8Candidate, { recursive: true, mode: 0o700 });
    const emptySourcepath = path.join(directory, 'compiled/empty-sourcepath');
    fs.mkdirSync(emptySourcepath, { recursive: true, mode: 0o700 });
    const sourceRoot = path.join(root, sourceOrigins.original.source);
    const candidateRoot = path.join(root, sourceOrigins.candidate.path);
    const classpath = dependency.jars.map(row => path.join(root, row.path)).join(path.delimiter);
    runLogged(directory, report, 'compile-release8-original', javac, [
      '--release', '8', '-encoding', 'UTF-8', '-proc:none', '-implicit:none',
      '-sourcepath', emptySourcepath, '-cp', classpath, '-d', release8Original, sourceRoot,
    ], write);
    runLogged(directory, report, 'compile-release8-candidate', javac, [
      '--release', '8', '-encoding', 'UTF-8', '-proc:none', '-implicit:none',
      '-sourcepath', emptySourcepath, '-cp', classpath, '-d', release8Candidate, candidateRoot,
    ], write);
    const originalClass = runCommand(root, '/usr/bin/unzip',
      ['-p', originalModule, PERSON_CLASS_ENTRY], { binary: true });
    const r4RebuiltOriginalClass = secureRead(path.join(root,
      '.artifacts/current-operator-source-20261129-r4/native/old-classes', PERSON_CLASS_ENTRY));
    const r4RebuiltCandidateClass = secureRead(path.join(root,
      '.artifacts/current-operator-source-20261129-r4/native/candidate-classes', PERSON_CLASS_ENTRY));
    const rebuiltOriginalClass = secureRead(path.join(release8Original, PERSON_CLASS_ENTRY));
    const rebuiltCandidateClass = secureRead(path.join(release8Candidate, PERSON_CLASS_ENTRY));
    write('classes/shipped-original.class', originalClass);
    write('classes/r4-rebuilt-original-release17.class', r4RebuiltOriginalClass);
    write('classes/r4-rebuilt-candidate-release17.class', r4RebuiltCandidateClass);
    write('classes/rebuilt-original-release8.class', rebuiltOriginalClass);
    write('classes/rebuilt-candidate-release8.class', rebuiltCandidateClass);
    report.classes = {
      entry: PERSON_CLASS_ENTRY,
      shippedOriginal: { sha256: digest(originalClass), major: classMajor(originalClass) },
      r4RebuiltOriginalRelease17: {
        sha256: digest(r4RebuiltOriginalClass), major: classMajor(r4RebuiltOriginalClass),
      },
      r4RebuiltCandidateRelease17: {
        sha256: digest(r4RebuiltCandidateClass), major: classMajor(r4RebuiltCandidateClass),
      },
      packagedRebuiltOriginalRelease8: {
        sha256: digest(rebuiltOriginalClass), major: classMajor(rebuiltOriginalClass),
      },
      packagedRebuiltCandidateRelease8: {
        sha256: digest(rebuiltCandidateClass), major: classMajor(rebuiltCandidateClass),
      },
    };
    assert.equal(report.classes.packagedRebuiltOriginalRelease8.major,
      report.classes.shippedOriginal.major);
    assert.equal(report.classes.packagedRebuiltCandidateRelease8.major,
      report.classes.shippedOriginal.major);
    const helper = secureRead(path.join(root, ARCHIVE_HELPER));
    assert.equal(digest(helper), ARCHIVE_HELPER_SHA256);
    write('tools/PrepareRuntimeArchiveOverlay.java', helper);
    const helperClasses = path.join(directory, 'tools/classes');
    fs.mkdirSync(helperClasses, { recursive: true, mode: 0o700 });
    runLogged(directory, report, 'compile-archive-helper', javac, [
      '--release', '17', '-proc:none', '-d', helperClasses,
      path.join(directory, 'tools/PrepareRuntimeArchiveOverlay.java'),
    ], write);
    const archive = (phase, args) => JSON.parse(runLogged(directory, report, phase, java, [
      '-cp', helperClasses, 'PrepareRuntimeArchiveOverlay', ...args,
    ], write));
    fs.mkdirSync(path.join(directory, 'payload'), { recursive: true, mode: 0o700 });
    const candidateModule = path.join(directory, 'payload/uaa-user-reconstructed.candidate.jar');
    const moduleAudit = archive('overlay-person-module', [
      'overlay', originalModule, candidateModule, `${PERSON_CLASS_ENTRY}=${path.join(root,
        path.relative(root, release8Candidate), PERSON_CLASS_ENTRY)}`,
    ]);
    report.archiveAudits.push({ archive: 'uaa-user-reconstructed.jar',
      ...archiveAudit(moduleAudit, [PERSON_CLASS_ENTRY]) });
    report.module = {
      original: { path: path.relative(root, originalModule), sha256: digest(originalModuleBytes) },
      candidate: { path: path.relative(root, candidateModule), sha256: digest(secureRead(candidateModule)) },
    };
    const envelopeInput = path.join(directory, 'envelope/original/packages');
    fs.mkdirSync(envelopeInput, { recursive: true, mode: 0o700 });
    fs.copyFileSync(path.join(root, dependency.jars.find(row => row.path.endsWith('/packages/uaa-api-reconstructed.jar')).path),
      path.join(envelopeInput, 'uaa-api-reconstructed.jar'));
    fs.copyFileSync(path.join(root, dependency.jars.find(row => row.path.endsWith('/packages/uaa-core-reconstructed.jar')).path),
      path.join(envelopeInput, 'uaa-core-reconstructed.jar'));
    fs.copyFileSync(originalModule, path.join(envelopeInput, 'uaa-user-reconstructed.jar'));
    const outerOriginal = path.join(directory, 'payload/uaa-packages.original.jar');
    const outerCandidate = path.join(directory, 'payload/uaa-packages.candidate.jar');
    runLogged(directory, report, 'build-original-envelope', path.join(root,
      dependency.java.path.replace(/\/bin\/java$/, '/bin/jar')), [
      '--create', '--file', outerOriginal, '--date=1980-01-01T00:00:02Z',
      '-C', path.join(directory, 'envelope/original'), 'packages',
    ], write);
    const outerAudit = archive('overlay-package-envelope', [
      'overlay', outerOriginal, outerCandidate,
      `${PERSON_MODULE_ENTRY}=${candidateModule}`,
    ]);
    report.archiveAudits.push({ archive: 'uaa-packages-envelope.jar',
      ...archiveAudit(outerAudit, [PERSON_MODULE_ENTRY]) });
    report.outer = {
      original: { sha256: digest(secureRead(outerOriginal)) },
      candidate: { sha256: digest(secureRead(outerCandidate)) },
      targetEntry: PERSON_MODULE_ENTRY,
    };
    const javap = path.join(root, dependency.javac.path.replace(/\/javac$/, '/javap'));
    const originalMethods = summarizeMethodBytecode(runCommand(directory, javap,
      ['-c', '-p', '-classpath', originalModule,
        'cn.ibizlab.core.ad.service.impl.SysPersonServiceImpl']));
    const rebuiltMethods = summarizeMethodBytecode(runCommand(directory, javap,
      ['-c', '-p', '-classpath', release8Original,
        'cn.ibizlab.core.ad.service.impl.SysPersonServiceImpl']));
    report.bytecodeComparison = compareRebuiltAndShippedMethods(originalMethods, rebuiltMethods);
    report.bytecodeComparison.sourceRebuildIsNotOriginalClosure = true;
    write('bytecode/shipped-original.javap.private.txt', Buffer.from(JSON.stringify(originalMethods, null, 2)));
    write('bytecode/rebuilt-original.javap.private.txt', Buffer.from(JSON.stringify(rebuiltMethods, null, 2)));
    const probe = secureRead(path.join(root,
      '.artifacts/current-operator-source-20261129-r4/native/native-lifecycle-probe.groovy'));
    const probeFile = write('native/native-lifecycle-probe.groovy', probe);
    const scenarioArgs = ['create-success', 'create-false', 'create-exception',
      'create-cache-exception', 'update-success', 'disable-update', 'remove-success',
      'remove-false', 'remove-exception', 'remove-cache-exception'];
    const classpathRows = replaceClasspathModule(
      dependency.jars, '/packages/uaa-user-reconstructed.jar', null);
    const runPackaged = (name, module, expectedClass) => {
      const ordered = classpathRows.ordered.map(row => path.resolve(root,
        row.replaced ? module : row.path));
      const cp = ordered.join(path.delimiter);
      const packagedClass = runCommand(root, '/usr/bin/unzip',
        ['-p', module, PERSON_CLASS_ENTRY], { binary: true });
      assert.equal(digest(packagedClass), expectedClass,
        `${name} packaged class bytes changed from expected`);
      const stdout = runLogged(directory, report, `packaged-${name}`, java, [
        '-Xmx512m', '-XX:ActiveProcessorCount=2', '-Dgroovy.grape.enable=false',
        '-cp', cp, 'groovy.ui.GroovyMain', path.join(directory, probeFile.path), ...scenarioArgs,
      ], write);
      const parsed = JSON.parse(stdout.trim().split('\n').at(-1));
      assert.equal(parsed.nativeClass, 'cn.ibizlab.core.ad.service.impl.SysPersonServiceImpl');
      for (const row of parsed.scenarios) {
        assert.equal(row.classOrigin.startsWith('file:'), true);
        assert.equal(path.resolve(fileURLToPath(new URL(row.classOrigin))),
          path.resolve(module));
      }
      const baseline = r4.nativeComparison[name === 'candidate' ? 'candidate' : 'original'];
      const normalize = rows => rows.map(row => ({
        scenario: row.scenario, result: row.result, events: row.events, cacheCalls: row.cacheCalls,
      }));
      assert.deepEqual(normalize(parsed.scenarios), normalize(baseline.scenarios));
      return { module: path.relative(root, module), classSha256: digest(packagedClass),
        targetIndex: classpathRows.targetIndex, orderedClasspath: ordered.map(item => path.relative(root, item)),
      scenarios: parsed.scenarios.map(row => ({
        scenario: row.scenario, outcome: row.result.outcome, cacheCalls: row.cacheCalls,
      })) };
    };
    report.packagedNative = {
      original: runPackaged('original', originalModule, report.classes.shippedOriginal.sha256),
      candidate: runPackaged('candidate', candidateModule,
        report.classes.packagedRebuiltCandidateRelease8.sha256),
      sourceProbeSha256: probeFile.sha256,
      classloaderOrder: dependency.classpathOrder,
      targetModule: classpathRows.target,
      targetIndex: classpathRows.targetIndex,
    };
    report.runtime = currentRuntimeEvidence(root, directory, report, write);
    report.runtime.packageHashMatchesExtracted = report.runtime.currentPackageSha256
      === report.module.original.sha256;
    assert.equal(report.runtime.packageHashMatchesExtracted, true);
    report.rollback = {
      originalModule: 'rollback/uaa-user-reconstructed.original.jar',
      originalEnvelopeSha256: report.outer.original.sha256,
      restoreScope: 'only the exact reviewed UAA package/module asset; no shared transition performed',
    };
    report.status = report.bytecodeComparison.nonTargetDifferences.length > 0
      ? 'PREPARED-PACKAGED-LOAD-VERIFIED-SOURCE-BYTECODE-DIVERGENCES-NOT-DEPLOYED'
      : 'PREPARED-PACKAGED-LOAD-VERIFIED-NOT-DEPLOYED';
    return report;
  } catch (error) {
    report.failure = { name: error.name, message: error.message };
    throw error;
  } finally {
    report.finishedAt = new Date().toISOString();
    write('report.private.json', json(report));
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  assert.equal(process.argv.length, 3);
  try {
    const report = prepareUaaPersonCacheCandidate({ output: process.argv[2] });
    console.log(JSON.stringify({
      status: report.status, module: report.module?.candidate,
      outer: report.outer?.candidate, nonTargetBytecodeDifferences:
        report.bytecodeComparison?.nonTargetDifferences?.length ?? null,
      deployed: false,
    }));
  } catch {
    console.error('UAA person cache candidate preparation failed; inspect the private report.');
    process.exitCode = 1;
  }
}
