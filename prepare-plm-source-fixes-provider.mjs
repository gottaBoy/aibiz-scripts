#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { repairGeneratedCustomerScoreDispatch } from './repair-generated-customer-score-dispatch.mjs';
import { repairGeneratedFillSearchCondsDispatch } from './repair-generated-fill-search-conds-dispatch.mjs';

const workspace = path.resolve(import.meta.dirname, '..');
const artifacts = path.join(workspace, '.artifacts');
const baseDirectory = path.join(artifacts, 'plm-no-install-data-provider-20261129-r2');
const baseReportHash = '31b0e495ecd283c4ee745414f944d90f99618cd6d4eec812823a10ba8b140931';
const baseManifestHash = '843b2f703335c5e1a3007389b24fa52b4aa2fc4b29f9a8767b602129bd7f5b3d';
const helperPath = 'scripts/fixtures/PrepareRuntimeArchiveOverlay.java';
const helperHash = 'dbda82c828e18a41facd1de8246a4456a2600d6e40c45c6ebd44d8c3c1be63d4';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const encode = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`);

export const providerSourceFixes = Object.freeze([
  {
    source: 'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/central/dataentity/demap/DEMapRuntimeBase.java',
    sha256: 'cbba7496de5fb2dfe33292246b0efbc49a9dc0d9a93eece72c8a1a4bc4fe10f2',
    archive: 'BOOT-INF/lib/ibiz-runtime-8.1.0.584.1.jar',
    entry: 'net/ibizsys/central/dataentity/demap/DEMapRuntimeBase.class',
  },
  {
    source: 'ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/service/util/ResponseExceptionHandler.java',
    sha256: '671cda849afeb878232dbc38544a786912b7664623eef03a0fbe1028475537e6',
    archive: 'BOOT-INF/lib/ibiz-cloud-core-8.1.0.584.1.jar',
    entry: 'net/ibizsys/central/cloud/core/service/util/ResponseExceptionHandler.class',
  },
  {
    source: 'ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/codelist/OperatorCodeListRuntime.java',
    sha256: 'ff1d14ced84308408986f7aa788af2d3748cea96173c00c4a5d409b439b2651f',
    archive: 'BOOT-INF/lib/ibiz-cloud-core-8.1.0.584.1.jar',
    entry: 'net/ibizsys/central/cloud/core/codelist/OperatorCodeListRuntime.class',
  },
  {
    source: 'plm/backend/plm-core/src/main/groovy/cn/ibizlab/plm/base/viewthemesetting/logic/FillSearchConds.groovy',
    sha256: '13f6c61a28a37ea385fbe5e72d7b1d50549978ec6287e87f4f406c10714e9df1',
    archive: 'BOOT-INF/lib/plm-core-v1.0.2.jar',
    entry: 'cn/ibizlab/plm/base/viewthemesetting/logic/FillSearchConds.class',
  },
  {
    source: 'plm/backend/plm-core/src/main/groovy/cn/ibizlab/plm/prodmgmt/idea/logic/GetCustomerScore.groovy',
    sha256: 'a7868d0a6f3685cfd19e85c6513c841b930b02257466cddfb2d1db3138456905',
    archive: 'BOOT-INF/lib/plm-core-v1.0.2.jar',
    entry: 'cn/ibizlab/plm/prodmgmt/idea/logic/GetCustomerScore.class',
  },
]);

function read(filename, privateMode = false) {
  assert.equal(fs.realpathSync(filename), path.resolve(filename), 'Symlink input requires review');
  const descriptor = fs.openSync(filename, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const before = fs.fstatSync(descriptor);
    assert.ok(before.isFile() && before.nlink === 1);
    if (privateMode) assert.equal(before.mode & 0o077, 0, 'Private input permissions changed');
    const bytes = fs.readFileSync(descriptor);
    const after = fs.fstatSync(descriptor);
    for (const key of ['dev', 'ino', 'size', 'mtimeMs', 'ctimeMs']) {
      assert.equal(after[key], before[key]);
      assert.equal(fs.lstatSync(filename)[key], before[key]);
    }
    return bytes;
  } finally { fs.closeSync(descriptor); }
}

export function validateSourceFixArchive(audit, replacements) {
  assert.ok(audit.entries.length > 0);
  assert.equal(new Set(audit.entries.map(row => row.entry)).size, audit.entries.length);
  assert.equal(new Set(replacements.map(row => row.entry)).size, replacements.length);
  const targets = new Map(replacements.map(row => [row.entry, row]));
  for (const row of audit.entries) {
    assert.equal(row.added, false, 'This release may not add archive entries');
    assert.notEqual(row.removed, true);
    assert.match(row.beforeSha256, /^[a-f0-9]{64}$/);
    assert.match(row.afterSha256, /^[a-f0-9]{64}$/);
    assert.equal(row.changed, row.beforeSha256 !== row.afterSha256);
    const target = targets.get(row.entry);
    if (target) {
      assert.equal(row.changed, true);
      assert.equal(row.beforeSha256, target.beforeSha256);
      assert.equal(row.afterSha256, target.afterSha256);
      targets.delete(row.entry);
    } else {
      assert.equal(row.changed, false, 'An unrelated archive payload changed');
    }
  }
  assert.equal(targets.size, 0, 'A required replacement is absent');
}

export function orderProviderDependencies(index, dependencies) {
  const names = index.trim().split(/\r?\n/).map(line => {
    assert.ok(line.startsWith('- '), 'Unreviewed classpath index syntax');
    return JSON.parse(line.slice(2));
  });
  assert.equal(new Set(names).size, names.length);
  assert.equal(names.length, dependencies.length);
  const ordered = names.map(name => {
    const matches = dependencies.filter(row => row.entry === name || path.posix.basename(row.entry) === name);
    assert.equal(matches.length, 1, 'Ambiguous or missing native dependency');
    return matches[0];
  });
  assert.equal(new Set(ordered.map(row => row.entry)).size, dependencies.length);
  return ordered;
}

export function preparePlmSourceFixesProvider({ output }) {
  const directory = path.resolve(output);
  assert.equal(path.dirname(directory), fs.realpathSync(artifacts));
  assert.match(path.basename(directory), /^plm-source-fixes-provider-[a-z0-9-]+$/);
  assert.equal(fs.existsSync(directory), false);
  const previousUmask = process.umask(0o077);
  fs.mkdirSync(directory, { mode: 0o700 });
  const report = {
    contract: 'plm-five-source-fixes-provider-candidate-v1',
    status: 'FAILED', startedAt: new Date().toISOString(),
    sources: [], commands: [], archiveAudits: [],
    deployed: false, sharedRuntimeObserved: false, businessAcceptance: false,
    startupAccepted: false, databaseWrites: 0, serviceTransitions: 0,
    dockerCreateRequests: 0, dockerRecreateRequests: 0, imagePullRequests: 0,
  };
  const write = (relative, bytes) => {
    assert.ok(!path.isAbsolute(relative) && !relative.split('/').includes('..'));
    const filename = path.join(directory, relative);
    fs.mkdirSync(path.dirname(filename), { recursive: true, mode: 0o700 });
    fs.writeFileSync(filename, bytes, { flag: 'wx', mode: 0o600 });
    return { path: relative, bytes: Buffer.byteLength(bytes), sha256: digest(bytes) };
  };
  const run = (phase, executable, args) => {
    const result = spawnSync(executable, args, {
      cwd: directory, encoding: 'utf8', timeout: 60000, maxBuffer: 8 * 1024 * 1024,
    });
    report.commands.push({
      phase, executable, args, status: result.status, signal: result.signal,
      stdout: write(`commands/${phase}.stdout.private.log`, result.stdout ?? ''),
      stderr: write(`commands/${phase}.stderr.private.log`, result.stderr ?? ''),
    });
    assert.equal(result.error, undefined, `${phase}: inspect private logs`);
    assert.equal(result.status, 0, `${phase}: inspect private logs`);
    assert.equal(result.signal, null);
    return result.stdout;
  };
  const hashFile = filename => digest(read(filename));
  try {
    const baseReport = read(path.join(baseDirectory, 'report.private.json'), true);
    assert.equal(digest(baseReport), baseReportHash);
    const base = JSON.parse(baseReport);
    const manifestBytes = read(path.join(baseDirectory, 'candidate-manifest.private.json'), true);
    assert.equal(digest(manifestBytes), baseManifestHash);
    const manifest = JSON.parse(manifestBytes);
    for (const row of manifest.privateFiles) {
      assert.equal(digest(read(path.join(baseDirectory, row.path), true)), row.sha256);
    }
    write('provenance/base-report.private.json', baseReport);
    write('provenance/base-manifest.private.json', manifestBytes);
    const provider = path.join(baseDirectory, base.candidate.path);
    const oldProvider = path.join(baseDirectory, base.recovery.oldProvider.path);
    assert.equal(hashFile(provider), base.candidate.sha256);
    assert.equal(hashFile(oldProvider), base.recovery.oldProvider.sha256);
    report.base = { provider, sha256: base.candidate.sha256, reportSha256: baseReportHash };
    report.recovery = { provider: oldProvider, sha256: base.recovery.oldProvider.sha256,
      model: base.recovery.currentModel, originalRuntimeStartupSideEffectsRetained: true };
    assert.equal(repairGeneratedCustomerScoreDispatch().writeRequired, false);
    const fillRepair = repairGeneratedFillSearchCondsDispatch();
    assert.equal(fillRepair.beforeSha256, fillRepair.afterSha256);
    for (const specification of providerSourceFixes) {
      const bytes = read(path.join(workspace, specification.source));
      assert.equal(digest(bytes), specification.sha256, 'Reviewed production source changed');
      report.sources.push({ ...specification, snapshot: write(`source/${specification.source}`, bytes) });
    }
    const helper = read(path.join(workspace, helperPath));
    assert.equal(digest(helper), helperHash);
    write('tools/PrepareRuntimeArchiveOverlay.java', helper);
    write('source/executed-builder.private.mjs', read(fileURLToPath(import.meta.url)));
    const jdk = path.join(baseDirectory, base.toolchain.jdk.root);
    const toolchainManifest = JSON.parse(read(path.join(baseDirectory, base.toolchain.jdk.manifest.path), true));
    assert.equal(digest(read(path.join(baseDirectory, base.toolchain.jdk.manifest.path), true)),
      base.toolchain.jdk.manifest.sha256);
    const checkInputs = () => {
      assert.equal(hashFile(provider), base.candidate.sha256);
      assert.equal(hashFile(oldProvider), base.recovery.oldProvider.sha256);
      for (const row of base.dependencies) assert.equal(hashFile(row.file), row.sha256);
      for (const row of toolchainManifest) assert.equal(hashFile(path.join(jdk, row.path)), row.sha256);
      for (const row of report.sources) {
        assert.equal(hashFile(path.join(workspace, row.source)), row.sha256);
        assert.equal(hashFile(path.join(directory, row.snapshot.path)), row.sha256);
      }
      const modelRoot = path.join(baseDirectory, base.recovery.currentModel.root);
      const modelManifest = JSON.parse(read(path.join(baseDirectory, base.recovery.currentModel.manifest), true));
      assert.equal(digest(read(path.join(baseDirectory, base.recovery.currentModel.manifest), true)),
        base.recovery.currentModel.sha256);
      for (const row of modelManifest) {
        assert.equal(hashFile(path.join(modelRoot, row.path)), row.sha256);
        assert.equal(hashFile(path.join(workspace, 'plm/model', row.path)), row.sha256);
      }
    };
    checkInputs();
    const java = path.join(jdk, 'bin/java');
    const javac = path.join(jdk, 'bin/javac');
    const jvm = ['-Xmx512m', '-XX:ActiveProcessorCount=2', '-Dgroovy.grape.enable=false'];
    for (const name of ['tools/classes', 'compiled', 'empty-sourcepath', 'candidate-dependencies', 'second']) {
      fs.mkdirSync(path.join(directory, name), { recursive: true, mode: 0o700 });
    }
    run('compile-helper', javac, ['-J-Xmx256m', '--release', '11', '-proc:none', '-d',
      path.join(directory, 'tools/classes'), path.join(directory, 'tools/PrepareRuntimeArchiveOverlay.java')]);
    const archive = (phase, args) => JSON.parse(run(phase, java,
      [...jvm, '-cp', path.join(directory, 'tools/classes'), 'PrepareRuntimeArchiveOverlay', ...args]));
    const unzipInput = path.join(baseDirectory, base.toolchain.unzip.path);
    assert.equal(hashFile(unzipInput), base.toolchain.unzip.sha256);
    write('tools/unzip', read(unzipInput, true));
    const unzip = path.join(directory, 'tools/unzip');
    fs.chmodSync(unzip, 0o700);
    const index = run('classpath-index', unzip, ['-p', provider, 'BOOT-INF/classpath.idx']);
    const dependencies = orderProviderDependencies(index, base.dependencies);
    assert.equal(dependencies.length, 488);
    report.classpathIndexSha256 = digest(index);
    report.dependencies = dependencies;
    const classpath = dependencies.map(row => row.file).join(path.delimiter);
    const compiled = path.join(directory, 'compiled');
    const originals = new Map();
    for (const row of providerSourceFixes) {
      const module = dependencies.find(item => item.entry === row.archive);
      assert.ok(module);
      const bytes = spawnSync(unzip, ['-p', module.file, row.entry], {
        maxBuffer: 4 * 1024 * 1024, timeout: 30000,
      });
      assert.equal(bytes.status, 0);
      assert.equal(bytes.stdout.readUInt32BE(0), 0xcafebabe);
      originals.set(row.entry, { sha256: digest(bytes.stdout), major: bytes.stdout.readUInt16BE(6) });
      write(`original-classes/${row.entry}`, bytes.stdout);
    }
    const javaSources = providerSourceFixes.filter(row => row.source.endsWith('.java'));
    assert.ok(javaSources.every(row => originals.get(row.entry).major === 55));
    run('compile-java-fixes', javac, ['-J-Xmx384m', '-J-XX:ActiveProcessorCount=2', '--release', '11',
      '-encoding', 'UTF-8', '-proc:none', '-implicit:none', '-sourcepath', path.join(directory, 'empty-sourcepath'),
      '-cp', classpath, '-d', compiled, ...javaSources.map(row => path.join(directory, 'source', row.source))]);
    const groovySources = providerSourceFixes.filter(row => row.source.endsWith('.groovy'));
    const groovyVersions = new Set(groovySources.map(row => originals.get(row.entry).major));
    assert.equal(groovyVersions.size, 1);
    const groovyMajor = [...groovyVersions][0];
    assert.ok([52, 55].includes(groovyMajor));
    run('compile-groovy-fixes', java, [...jvm, `-Dgroovy.target.bytecode=${groovyMajor === 52 ? '1.8' : '11'}`,
      '-cp', classpath, 'org.codehaus.groovy.tools.FileSystemCompiler',
      '--classpath', [compiled, classpath].join(path.delimiter), '-d', compiled,
      ...groovySources.map(row => path.join(directory, 'source', row.source))]);
    const classFiles = [];
    const scan = relative => {
      for (const item of fs.readdirSync(path.join(compiled, relative), { withFileTypes: true })) {
        if (item.isDirectory()) scan(path.posix.join(relative, item.name));
        else {
          assert.ok(item.isFile());
          classFiles.push(path.posix.join(relative, item.name));
        }
      }
    };
    scan('');
    assert.deepEqual(classFiles.sort(), providerSourceFixes.map(row => row.entry).sort(),
      'Unexpected generated companion classes require a separate review');
    report.compiled = providerSourceFixes.map(row => {
      const bytes = read(path.join(compiled, row.entry), true);
      assert.equal(bytes.readUInt16BE(6), originals.get(row.entry).major);
      return { entry: row.entry, archive: row.archive, beforeSha256: originals.get(row.entry).sha256,
        afterSha256: digest(bytes), bytes: bytes.length, major: bytes.readUInt16BE(6) };
    });
    const overlayModules = [];
    for (const moduleName of [...new Set(providerSourceFixes.map(row => row.archive))]) {
      const module = dependencies.find(row => row.entry === moduleName);
      const replacements = report.compiled.filter(row => row.archive === moduleName);
      const candidateModule = path.join(directory, 'candidate-dependencies', path.basename(moduleName));
      const args = ['overlay', module.file, candidateModule,
        ...replacements.map(row => `${row.entry}=${path.join(compiled, row.entry)}`)];
      const audit = archive(`overlay-${path.basename(moduleName)}`, args);
      validateSourceFixArchive(audit, replacements);
      report.archiveAudits.push({ archive: moduleName, ...audit });
      overlayModules.push({ entry: moduleName, file: candidateModule, beforeSha256: module.sha256,
        afterSha256: hashFile(candidateModule) });
    }
    const candidate = path.join(directory, 'plm-provider.candidate.private.jar');
    const build = (phase, target) => {
      const audit = archive(phase, ['overlay', provider, target,
        ...overlayModules.map(row => `${row.entry}=${row.file}`)]);
      validateSourceFixArchive(audit, overlayModules);
      return audit;
    };
    report.providerAudit = build('overlay-provider', candidate);
    const second = path.join(directory, 'second/plm-provider.candidate.private.jar');
    build('repeat-overlay-provider', second);
    assert.equal(hashFile(second), hashFile(candidate), 'Archive replay is not byte-identical');
    const extracted = archive('extract-packaged-candidate',
      ['extract', candidate, path.join(directory, 'second')]).dependencies;
    const candidateDependencies = orderProviderDependencies(index, extracted);
    for (const row of candidateDependencies) {
      assert.equal(row.sha256, (overlayModules.find(item => item.entry === row.entry)?.afterSha256)
        ?? dependencies.find(item => item.entry === row.entry).sha256);
    }
    const nativeInput = write('load-input.private.json', encode(report.compiled.map(row => ({
      name: row.entry.replace(/\.class$/, '').replaceAll('/', '.'),
      sha256: row.afterSha256,
      origin: path.join(directory, 'second', path.basename(row.archive)),
    }))));
    const probe = write('load-packaged.private.groovy', String.raw`
import groovy.json.JsonOutput
import groovy.json.JsonSlurper
import java.security.MessageDigest
def rows = new JsonSlurper().parse(new File(args[0]))
rows.each { row ->
  def type = Class.forName(row.name)
  assert new File(type.protectionDomain.codeSource.location.toURI()).canonicalPath == new File(row.origin).canonicalPath
  def resource = row.name.replace('.', '/') + '.class'
  def bytes = type.classLoader.getResourceAsStream(resource).withCloseable { it.bytes }
  assert MessageDigest.getInstance('SHA-256').digest(bytes).encodeHex().toString() == row.sha256
}
println JsonOutput.toJson([loadedClasses:rows.size(), packagedOriginsAndBytes:true, businessAcceptance:false])
`);
    report.nativeLoad = JSON.parse(run('load-packaged-classes', java, [...jvm, '-cp',
      candidateDependencies.map(row => row.file).join(path.delimiter), 'groovy.ui.GroovyMain',
      path.join(directory, probe.path), path.join(directory, nativeInput.path)]).trim().split('\n').at(-1));
    assert.equal(report.nativeLoad.loadedClasses, 5);
    checkInputs();
    report.candidate = { path: candidate, sha256: hashFile(candidate), bytes: fs.statSync(candidate).size };
    report.archiveReplayByteIdentical = true;
    report.configurationPayloadUnchangedFromBase = true;
    report.modelInputsUnchanged = true;
    report.requiredBeforeSharedTransition = [
      'Fresh exact shared provider, configuration, mount and full-model input checks',
      'Review and rehearse every independent startup hook and conditional data recovery',
      'Review combined provider native behavior and current multi-role HTTP acceptance',
      'Explicit bounded shared process-transition authorization and exclusive business window',
    ];
    report.status = 'PREPARED-AND-PACKAGED-LOAD-VERIFIED-NOT-DEPLOYED';
    return report;
  } catch (error) {
    report.failure = { name: error.name, message: error.message, stack: error.stack };
    throw Object.assign(error, { privateReport: path.join(directory, 'report.private.json') });
  } finally {
    report.finishedAt = new Date().toISOString();
    write('report.private.json', encode(report));
    process.umask(previousUmask);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { values } = parseArgs({ options: { output: { type: 'string' } }, strict: true });
    const report = preparePlmSourceFixesProvider({ output: values.output });
    console.log(JSON.stringify({ status: report.status, candidate: report.candidate,
      changedSourceClasses: report.compiled.length, deployed: false }));
  } catch {
    console.error('Source-fixes provider preparation failed; inspect the new private report.');
    process.exitCode = 1;
  }
}
