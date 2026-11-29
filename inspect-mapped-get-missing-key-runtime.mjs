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
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const json = value => `${JSON.stringify(value, null, 2)}\n`;
const production = 'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/central/dataentity/demap/DEMapRuntimeBase.java';
const entityRuntime = 'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/central/dataentity/DataEntityRuntime.java';
const handler = 'ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/service/util/ResponseExceptionHandler.java';
const entityPath = 'PSMODULES/Base/PSDATAENTITIES/view_theme_setting.json';
const destinationPath = 'PSSYSMODELGROUPS/ebsx/PSMODULES/ebsx/PSDATAENTITIES/app_view_theme.json';
const bootstrapReceipt = '.artifacts/plm-publication-provider-candidate-20261123-r4/report.private.json';
const bootstrapSha256 = '57b4be760a3f0ec4e90d14fa851bee318ad337206b65fe5df74fa2fbabe65b24';
const providerPath = '.artifacts/plm-wiki-settings-candidate-20261126-r5/plm-provider.candidate.private.jar';
const providerSha256 = 'aa14fc31c081ddc2960842fadebe4bd21f0d6649ec03f93b10164188381f3965';
const failureReceipt = '.artifacts/current-open-dto-api-20261129-r1/summary.private.json';
const failureSha256 = 'f840039d2cb7cf06fe69656f1ead002a84258781199444cef0ac38bbc8860f8a';
const javaSha256 = '0cd543f9949605b5eccb1d2b98c2b8637bb0953f0b5087208393b4b7ded73c1a';
const javacSha256 = 'ce9c03b06d4ab7ad92fd426087b0309c8b33d1e99a810c8dcb31d8ecde3754a3';

function read(filename) {
  assert.equal(fs.realpathSync(filename), path.resolve(filename), 'Symlink input refused');
  const before = fs.lstatSync(filename);
  assert.ok(before.isFile() && before.nlink === 1 && before.size < 512 * 1024 * 1024);
  const fd = fs.openSync(filename, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const bytes = fs.readFileSync(fd);
    for (const after of [fs.fstatSync(fd), fs.lstatSync(filename)]) {
      for (const key of ['dev', 'ino', 'size', 'mtimeMs', 'ctimeMs']) assert.equal(after[key], before[key]);
    }
    return bytes;
  } finally { fs.closeSync(fd); }
}

function write(directory, relative, bytes) {
  assert.ok(!path.isAbsolute(relative) && !relative.split('/').includes('..'));
  const filename = path.join(directory, relative);
  fs.mkdirSync(path.dirname(filename), { recursive: true, mode: 0o700 });
  fs.writeFileSync(filename, bytes, { flag: 'wx', mode: 0o600 });
  return { path: relative, bytes: Buffer.byteLength(bytes), sha256: digest(bytes) };
}

export function mappedGetAuthority({ entity, destination, sourceGet, destinationGet }) {
  const maps = entity.getAllPSDEMaps.filter(row => row.codeName === 'DEMap');
  assert.equal(maps.length, 1);
  const mapping = maps[0];
  assert.equal(mapping.getDstPSDE.path, destinationPath);
  assert.notEqual(mapping.enableBackend, false);
  const actions = mapping.getPSDEMapActions.filter(row => row.getSrcPSDEAction.path.endsWith('/Get.json'));
  assert.equal(actions.length, 1);
  assert.equal(actions[0].getSrcPSDEAction.path, entityPath.replace('.json', '/PSDEACTIONS/Get.json'));
  assert.equal(actions[0].getDstPSDEAction.path, destinationPath.replace('.json', '/PSDEACTIONS/Get.json'));
  for (const [owner, get] of [[entity, sourceGet], [destination, destinationGet]]) {
    assert.deepEqual(owner.getAllPSDEActions.find(row => row.name === 'Get'), get);
    assert.equal(get.getPSDEActionInput.type, 'KEYFIELD');
    assert.equal(get.getPSDEActionReturn.type, 'DTO');
    assert.equal(get.actionMode, 'READ');
  }
  return { mapping: mapping.codeName, sourceAction: actions[0].getSrcPSDEAction.path,
    destinationAction: actions[0].getDstPSDEAction.path, sourceInput: sourceGet.getPSDEActionInput.type,
    destinationInput: destinationGet.getPSDEActionInput.type, mapFieldsSha256: digest(json(mapping.getPSDEMapFields)),
    actionModelsDeclaredByProbe: false };
}

const extractProbe = String.raw`
import groovy.json.JsonOutput
import groovy.json.JsonSlurper
import java.nio.file.Files
import java.nio.file.StandardOpenOption
import java.security.MessageDigest
import java.util.zip.ZipFile

def sha = { bytes -> MessageDigest.getInstance('SHA-256').digest(bytes).encodeHex().toString() }
def zip = new ZipFile(args[0])
try {
    def indexBytes = zip.getInputStream(zip.getEntry('BOOT-INF/classpath.idx')).bytes
    def entries = new String(indexBytes, 'UTF-8').readLines().findAll { !it.isEmpty() }.collect {
        assert it.startsWith('- ')
        def name = new JsonSlurper().parseText(it.substring(2))
        assert name instanceof String && name ==~ /(BOOT-INF\/lib\/)?[A-Za-z0-9_.+-]+\.jar/
        name.startsWith('BOOT-INF/lib/') ? name : 'BOOT-INF/lib/' + name
    }
    assert entries.size() == 488 && entries.toSet().size() == entries.size()
    assert zip.entries().findAll { !it.directory && it.name.startsWith('BOOT-INF/lib/') && it.name.endsWith('.jar') }
        .collect { it.name }.toSet() == entries.toSet()
    def rows = entries.collect { name ->
        def bytes = zip.getInputStream(zip.getEntry(name)).bytes
        def file = new File(args[1], name.substring('BOOT-INF/lib/'.length()))
        Files.write(file.toPath(), bytes, StandardOpenOption.CREATE_NEW, StandardOpenOption.WRITE)
        [entry:name, file:file.absolutePath, bytes:bytes.length, sha256:sha(bytes)]
    }
    println JsonOutput.toJson([classpathIndexSha256:sha(indexBytes), dependencies:rows])
} finally { zip.close() }
`;

const nativeProbe = String.raw`
import groovy.json.JsonOutput
import net.ibizsys.central.SystemGatewayException
import net.ibizsys.central.dataentity.DataEntityRuntime
import net.ibizsys.central.dataentity.IDataEntityRuntime
import net.ibizsys.central.dataentity.demap.DEMapRuntime
import net.ibizsys.central.dataentity.demap.DEMapRuntimeBase
import net.ibizsys.central.dataentity.service.IDEMethodDTO
import net.ibizsys.central.util.EntityDTO
import net.ibizsys.central.util.IEntityDTO
import net.ibizsys.central.util.ISearchContextDTO
import net.ibizsys.central.util.SearchContextDTO
import net.ibizsys.central.cloud.core.service.util.ResponseExceptionHandler
import net.ibizsys.model.PSModelServiceImpl
import net.ibizsys.model.dataentity.IPSDataEntity
import net.ibizsys.model.dataentity.action.IPSDEAction
import net.ibizsys.model.dataentity.defield.IPSDEField
import net.ibizsys.model.dataentity.service.IPSDEMethodDTO
import net.ibizsys.runtime.dataentity.DataEntityRuntimeException
import net.ibizsys.runtime.util.ErrorException
import net.ibizsys.runtime.util.Errors
import java.lang.reflect.InvocationTargetException
import java.lang.reflect.UndeclaredThrowableException
import java.security.MessageDigest

class SyntheticEntity extends DataEntityRuntime {
    IPSDataEntity model
    String getName() { model.name }
    String getId() { model.id }
    IPSDEField getKeyPSDEField() { model.getAllPSDEFields().find { it.isKeyDEField() } }
    ISearchContextDTO createSearchContext() { new SearchContextDTO() }
    IEntityDTO createEntity() { new EntityDTO() }
    IDEMethodDTO getDEMethodDTO(IPSDEMethodDTO dto, Object value) { new EntityDTO() }
}
class SyntheticDestination extends SyntheticEntity {
    String mode
    Throwable thrownFailure
    IDataEntityRuntime foreign
    List calls = []
    Object input
    Object[] received
    String unicode = "\u4e2d\u6587\uD83D\uDE42 e\u0301 ' \" \\\nSecond line"
    List<IEntityDTO> rawSelect(ISearchContextDTO context) {
        assert context.getSearchConds().size() == 1
        if (mode == 'found') {
            def row = new EntityDTO()
            row.set('id', 'synthetic-key')
            row.set('name', unicode)
            row.set('theme_model', '{"searchconds":[]}')
            row.set('caption', null)
            return [row]
        }
        []
    }
    Object executeAction(String name, IPSDEAction action, Object[] values) {
        calls.add(name)
        input = values[0]
        received = values
        assert name == action.name
        if (mode == 'output') {
            assert input instanceof IEntityDTO
            input.set('name', unicode)
            return null
        }
        if (mode == 'scalar') return 'synthetic-scalar'
        if (mode == 'list') return values[0]
        try {
            if (mode in ['denied', 'reflected-denied', 'double-reflected-denied'])
                throw new DataEntityRuntimeException(this, 'synthetic denial', Errors.ACCESSDENY)
            if (mode in ['script-denied', 'reflected-script-denied'])
                throw new ErrorException('synthetic script denial', Errors.ACCESSDENY)
            if (mode == 'internal') throw new IllegalStateException('synthetic ordinary failure')
            if (mode == 'message-only') throw new RuntimeException('INVALIDDATA 404 ACCESSDENY \u65e0\u6cd5\u83b7\u53d6\u6307\u5b9a\u6570\u636e')
            if (mode == 'typed-internal') throw new DataEntityRuntimeException(this, 'synthetic internal')
            if (mode == 'other-code') throw new DataEntityRuntimeException(this, 'synthetic other code', Errors.INPUTERROR)
            if (mode == 'foreign-missing') throw new DataEntityRuntimeException(foreign, 'synthetic foreign missing', Errors.INVALIDDATA)
            if (mode == 'foreign-denied') throw new DataEntityRuntimeException(foreign, 'synthetic foreign denial', Errors.ACCESSDENY)
            if (mode == 'unowned-missing') throw new DataEntityRuntimeException(null, 'synthetic unowned missing', Errors.INVALIDDATA)
            if (mode == 'script-missing') throw new ErrorException('synthetic script invalid data', Errors.INVALIDDATA)
            if (mode == 'denied-missing-cause') throw new DataEntityRuntimeException(this, 'authoritative denial',
                Errors.ACCESSDENY, new DataEntityRuntimeException(this, 'nested missing', Errors.INVALIDDATA))
            if (mode == 'internal-missing-cause') throw new DataEntityRuntimeException(this, 'authoritative internal',
                new DataEntityRuntimeException(this, 'nested missing', Errors.INVALIDDATA))
            if (mode == 'internal-denied-cause') throw new IllegalStateException('authoritative ordinary',
                new ErrorException('nested denial', Errors.ACCESSDENY))
            return rawGet(values[0])
        } catch (Throwable failure) {
            if (mode in ['reflected-missing', 'reflected-denied', 'reflected-script-denied'])
                failure = new InvocationTargetException(failure)
            if (mode in ['double-reflected-missing', 'double-reflected-denied'])
                failure = new UndeclaredThrowableException(new InvocationTargetException(failure))
            if (mode == 'opaque-missing') failure = new RuntimeException('opaque ordinary wrapper', failure)
            thrownFailure = failure
            throw failure
        }
    }
}
class NativeMapping extends DEMapRuntime {
    IDataEntityRuntime destination
    IDataEntityRuntime getDstDataEntityRuntime() { destination }
}
def models = new PSModelServiceImpl()
models.setPSModelFolderPath(args[0])
def sourceModel = models.getPSModelObject(null, IPSDataEntity,
    'PSMODULES/Base/PSDATAENTITIES/view_theme_setting.json')
def targetModel = models.getPSModelObject(null, IPSDataEntity,
    'PSSYSMODELGROUPS/ebsx/PSMODULES/ebsx/PSDATAENTITIES/app_view_theme.json')
def source = new SyntheticEntity(model:sourceModel)
def target = new SyntheticDestination(model:targetModel, foreign:source)
def mapping = new NativeMapping(destination:target)
mapping.init(source.getDataEntityRuntimeContext(), sourceModel.getAllPSDEMaps().find { it.codeName == 'DEMap' })
assert mapping.getPSDEMap().isEnableBackend()
def handler = new ResponseExceptionHandler()
def rows = []
def modes = ['missing', 'found', 'denied', 'script-denied', 'internal', 'message-only', 'typed-internal',
    'other-code', 'foreign-missing', 'foreign-denied', 'unowned-missing', 'script-missing',
    'denied-missing-cause', 'internal-missing-cause', 'internal-denied-cause',
    'reflected-missing', 'double-reflected-missing', 'opaque-missing',
    'reflected-denied', 'double-reflected-denied', 'reflected-script-denied']
modes.each { mode ->
    target.mode = mode
    target.thrownFailure = null
    def argsForGet = ['synthetic-key'] as Object[]
    def callsBefore = target.calls.size()
    try {
        def result = mapping.executeAction('Get', null, argsForGet, null)
        assert mode == 'found'
        assert result instanceof IEntityDTO
        assert result.get('name') == target.unicode
        assert result.contains('caption') && result.get('caption') == null
        rows.add([id:mode, result:result.any(), inputUnchanged:argsForGet.toList() == ['synthetic-key'],
            destinationCalls:target.calls.size() - callsBefore, argumentArrayCopied:!target.received.is(argsForGet)])
    } catch (Throwable failure) {
        assert failure instanceof DataEntityRuntimeException
        def response = handler.getResponseEntity((Throwable)failure)
        rows.add([id:mode, status:response.statusCodeValue, code:response.body.get('code').asInt(),
            type:response.body.get('type').asText(), message:response.body.get('message').asText(),
            nativeCauseType:target.thrownFailure?.getClass()?.name,
            nativeCauseCode:target.thrownFailure instanceof DataEntityRuntimeException ? target.thrownFailure.errorCode : null,
            sourceOwner:failure.getDataEntityRuntime().is(source), mappingOwner:failure.getModelRuntime().is(mapping),
            originalCausePreserved:failure.cause.is(target.thrownFailure),
            inputUnchanged:argsForGet.toList() == ['synthetic-key'],
            destinationCalls:target.calls.size() - callsBefore, argumentArrayCopied:!target.received.is(argsForGet)])
    }
}
def controls = [:]
['Create', 'Update'].each { action ->
    target.mode = 'output'
    def input = new EntityDTO()
    input.set('id', 'synthetic-key')
    input.set('name', 'before')
    input.set('caption', null)
    def values = [input, 'synthetic-extra'] as Object[]
    def result = mapping.executeAction(action, null, values, null)
    assert result == null
    assert input.get('name') == target.unicode
    assert input.contains('caption') && input.get('caption') == null
    assert !target.input.is(input) && !target.received.is(values)
    assert values[0].is(input) && target.received[1] == 'synthetic-extra'
    controls[action] = [resultNull:result == null, input:input.any(), destinationInputCopied:!target.input.is(input)]
}
target.mode = 'scalar'
assert mapping.executeAction('Get', null, ['synthetic-key'] as Object[], null) == 'synthetic-scalar'
controls.scalar = true
target.mode = 'list'
def listInput = ['one', 'two']
def listResult = mapping.executeAction('Remove', null, [listInput] as Object[], null)
assert listResult == listInput && !listResult.is(listInput)
controls.list = true
def beforeInvalid = target.calls.size()
try { mapping.executeAction('Get', null, [] as Object[], null); assert false }
catch (DataEntityRuntimeException failure) {
    assert failure.errorCode == Errors.INTERNALERROR
    assert target.calls.size() == beforeInvalid
    controls.invalidArgumentsInternal = true
}
try { mapping.executeAction('UnmappedSyntheticAction', null, ['synthetic-key'] as Object[], null); assert false }
catch (DataEntityRuntimeException failure) {
    assert failure.errorCode == Errors.INTERNALERROR
    assert target.calls.size() == beforeInvalid
    controls.unmappedActionInternal = true
}
try { mapping.fromEntityDTO(new EntityDTO(), null); controls.emptyDtoConversion = true }
catch (Throwable failure) { assert false: failure }
def direct = [
    missing:new DataEntityRuntimeException(target, 'direct native missing', Errors.INVALIDDATA),
    denied:new DataEntityRuntimeException(target, 'direct native denial', Errors.ACCESSDENY),
    internal:new DataEntityRuntimeException(target, 'direct native internal'),
    gateway:new SystemGatewayException(null, 'independent gateway denial', Errors.ACCESSDENY)
].collectEntries { name, failure ->
    def response = handler.getResponseEntity((Throwable)failure)
    [(name):[status:response.statusCodeValue, code:response.body.get('code').asInt()]]
}
def classes = [:]
[mapping:DEMapRuntimeBase, mappingLeaf:DEMapRuntime, entity:DataEntityRuntime,
    handler:ResponseExceptionHandler, exception:DataEntityRuntimeException,
    error:ErrorException, unwrap:net.ibizsys.runtime.util.ExceptionUtils,
    model:PSModelServiceImpl, mapModel:net.ibizsys.model.dataentity.datamap.PSDEMapImpl].each { role, type ->
    def resource = '/' + type.name.replace('.', '/') + '.class'
    def bytes = type.getResourceAsStream(resource).bytes
    classes[role] = [name:type.name, resource:resource.substring(1),
        origin:type.protectionDomain.codeSource.location.toString(),
        sha256:MessageDigest.getInstance('SHA-256').digest(bytes).encodeHex().toString()]
}
println JsonOutput.toJson([rows:rows, controls:controls, directHandler:direct, classes:classes,
    invalidDataCode:Errors.INVALIDDATA, accessDenyCode:Errors.ACCESSDENY, internalCode:Errors.INTERNALERROR,
    nativeMappingExecuted:true, nativeRawGetExecuted:true, syntheticPersistenceBoundary:true,
    HTTPExecuted:false, databaseExecuted:false, sharedRuntimeModified:false, businessAcceptance:false])
`;

export function inspectMappedGetMissingKey({ output, observeCurrentProvider = false }) {
  assert.ok(typeof output === 'string' && output.length > 0, 'A fresh private output directory is required');
  const directory = path.resolve(output);
  assert.equal(fs.realpathSync(path.dirname(directory)), artifacts);
  assert.match(path.basename(directory), /^mapped-get-missing-key-[a-z0-9-]+$/);
  fs.mkdirSync(directory, { mode: 0o700 });
  const report = { contract: 'native-mapped-get-missing-key-v1', status: 'FAILED',
    startedAt: new Date().toISOString(), sourceBindings: [], executions: [], observed: {},
    HTTPExecuted: false, databaseExecuted: false, sharedRuntimeModified: false,
    deployed: false, businessAcceptance: false };
  let failure;
  try {
    const snapshot = relative => {
      if (report.sourceBindings.some(row => row.source === relative)) return;
      const binding = write(directory, `source/${relative}`, read(path.join(workspace, relative)));
      report.sourceBindings.push({ source: relative, ...binding });
    };
    for (const relative of [production, entityRuntime, handler,
      'scripts/inspect-mapped-get-missing-key-runtime.mjs', 'scripts/tests/mapped-get-missing-key-runtime.test.mjs',
      `plm/model/${entityPath}`, `plm/model/${destinationPath}`]) snapshot(relative);
    const modelRead = relative => JSON.parse(read(path.join(workspace, 'plm/model', relative)));
    const entity = modelRead(entityPath);
    const destination = modelRead(destinationPath);
    for (const action of entity.getAllPSDEMaps.find(row => row.codeName === 'DEMap').getPSDEMapActions) {
      snapshot(`plm/model/${action.getSrcPSDEAction.path}`);
      snapshot(`plm/model/${action.getDstPSDEAction.path}`);
    }
    report.authority = mappedGetAuthority({ entity, destination,
      sourceGet: modelRead(entityPath.replace('.json', '/PSDEACTIONS/Get.json')),
      destinationGet: modelRead(destinationPath.replace('.json', '/PSDEACTIONS/Get.json')) });
    const receiptBytes = read(path.join(workspace, bootstrapReceipt));
    assert.equal(digest(receiptBytes), bootstrapSha256);
    const bootstrap = JSON.parse(receiptBytes);
    assert.equal(bootstrap.dependencies.length, 488);
    const summaryBytes = read(path.join(workspace, failureReceipt));
    assert.equal(digest(summaryBytes), failureSha256);
    const summary = JSON.parse(summaryBytes);
    const priorHttp = summary.httpEvidence;
    const priorHttpBytes = read(path.join(workspace, priorHttp.path));
    assert.equal(digest(priorHttpBytes), priorHttp.sha256);
    const http = JSON.parse(priorHttpBytes);
    assert.equal(summary.realHttpFindings.find(row => row.capability === 'PLM-mapped-personal-theme-missing-key')
      .getAfterDeleteStatus, 500);
    report.priorFailure = { path: failureReceipt, sha256: failureSha256,
      originalReceiptRewritten: false, missingKeyHTTPStatus: 500, real404Accepted: false };
    const provider = path.join(workspace, providerPath);
    assert.equal(digest(read(provider)), providerSha256);
    report.provider = { path: providerPath, sha256: providerSha256, dependencySource: 'exact-provider-classpath-index' };
    report.bootstrap = { path: bootstrapReceipt, sha256: bootstrapSha256, usedForExtractionOnly: true };
    const java = bootstrap.toolchain.java;
    const javac = bootstrap.toolchain.javac;
    const jdk = path.dirname(path.dirname(java));
    assert.equal(digest(read(java)), javaSha256);
    assert.equal(digest(read(javac)), javacSha256);
    report.toolchain = ['bin/java', 'bin/javac', 'release', 'lib/modules', 'lib/libjli.so', 'lib/server/libjvm.so']
      .map(relative => ({ file: path.join(jdk, relative), sha256: digest(read(path.join(jdk, relative))) }));
    const generatedInputs = [];
    const generated = (name, bytes) => { const row = write(directory, name, bytes); generatedInputs.push(row); return row; };
    const extract = generated('extract-provider.private.groovy', extractProbe);
    const probe = generated('native-probe.private.groovy', nativeProbe);
    const verify = () => {
      for (const [relative, expected] of [[bootstrapReceipt, bootstrapSha256], [failureReceipt, failureSha256],
        [providerPath, providerSha256], [priorHttp.path, priorHttp.sha256]]) {
        assert.equal(digest(read(path.join(workspace, relative))), expected);
      }
      for (const row of [...bootstrap.dependencies, ...report.toolchain, ...(report.dependencies ?? [])]) {
        assert.equal(digest(read(row.file)), row.sha256);
      }
      for (const row of report.sourceBindings) {
        assert.equal(digest(read(path.join(workspace, row.source))), row.sha256);
        assert.equal(digest(read(path.join(directory, row.path))), row.sha256);
      }
      for (const row of generatedInputs) assert.equal(digest(read(path.join(directory, row.path))), row.sha256);
    };
    const run = (name, executable, args, maxBuffer = 4 * 1024 * 1024) => {
      const result = spawnSync(executable, args, { cwd: directory, encoding: 'utf8', timeout: 60000, maxBuffer });
      const stdout = write(directory, `${name}.stdout.private.log`, result.stdout ?? '');
      const stderr = write(directory, `${name}.stderr.private.log`, result.stderr ?? '');
      report.executions.push({ name, executable, args, status: result.status, signal: result.signal, stdout, stderr });
      assert.equal(result.error, undefined, `${name} failed; inspect private logs`);
      assert.equal(result.signal, null);
      assert.equal(result.status, 0, `${name} failed; inspect private logs`);
      return result.stdout;
    };
    const observe = name => {
      const expected = http.runtimeBefore.find(row => row.name === 'plmservice');
      assert.ok(expected);
      const format = '{"id":{{json .Id}},"image":{{json .Image}},"startedAt":{{json .State.StartedAt}},' +
        '"restartCount":{{json .RestartCount}},"mounts":{{json .Mounts}}}';
      const identity = JSON.parse(run(`${name}-identity`, 'docker', ['inspect', '--format', format, expected.containerId]));
      assert.equal(identity.id, expected.containerId);
      assert.equal(identity.image, expected.imageId);
      assert.equal(identity.startedAt, expected.startedAt);
      assert.equal(identity.restartCount, expected.restartCount);
      const sortMounts = mounts => [...mounts].sort((left, right) => left.Destination.localeCompare(right.Destination));
      assert.deepEqual(sortMounts(identity.mounts), sortMounts(expected.mounts));
      const diskHash = run(`${name}-provider`, 'docker',
        ['exec', identity.id, 'sha256sum', '/app/plm-provider.jar']).trim().split(/\s+/)[0];
      assert.equal(diskHash, providerSha256);
      return { ...identity, mounts: sortMounts(identity.mounts), providerSha256: diskHash, loadedJvmBytesProven: false };
    };
    report.repositoryHeads = {};
    for (const repository of ['ibiz-service-hub', 'scripts', 'plm']) {
      const commit = run(`source-revision-${repository}`, 'git',
        ['-C', path.join(workspace, repository), 'rev-parse', 'HEAD']).trim();
      assert.match(commit, /^[a-f0-9]{40}$/);
      report.repositoryHeads[repository] = commit;
    }
    report.sourceSnapshotsIncludeUncommittedChanges = true;
    report.node = { executable: process.execPath, version: process.version, sha256: digest(read(process.execPath)) };
    verify();
    if (observeCurrentProvider) report.runtimeBefore = observe('before');
    const depsDirectory = path.join(directory, 'dependencies');
    fs.mkdirSync(depsDirectory, { mode: 0o700 });
    const jvm = ['-Xmx384m', '-XX:ActiveProcessorCount=2', '-Dgroovy.grape.enable=false'];
    const extracted = JSON.parse(run('extract-current-provider', java, [...jvm, '-cp',
      bootstrap.dependencies.map(row => row.file).join(path.delimiter), 'groovy.ui.GroovyMain',
      path.join(directory, extract.path), provider, depsDirectory]).trim().split('\n').at(-1));
    report.dependencies = extracted.dependencies;
    report.classpathIndexSha256 = extracted.classpathIndexSha256;
    for (const row of report.dependencies) fs.chmodSync(row.file, 0o600);
    assert.equal(report.dependencies.length, 488);
    report.changedDependenciesSinceBootstrap = report.dependencies.filter(row =>
      row.sha256 !== bootstrap.dependencies.find(old => old.entry === row.entry)?.sha256)
      .map(row => ({ entry: row.entry, sha256: row.sha256 }));
    verify();
    const classpath = report.dependencies.map(row => row.file).join(path.delimiter);
    const classes = path.join(directory, 'mapping-classes');
    const handlerClasses = path.join(directory, 'handler-classes');
    const emptySources = path.join(directory, 'empty-sourcepath');
    for (const folder of [classes, handlerClasses, emptySources]) fs.mkdirSync(folder, { mode: 0o700 });
    const compile = (name, source, destination) => run(name, javac, ['-J-Xmx384m', '-J-XX:ActiveProcessorCount=2',
      '--release', '11', '-encoding', 'UTF-8', '-proc:none', '-implicit:none', '-sourcepath', emptySources,
      '-cp', classpath, '-d', destination, path.join(directory, 'source', source)]);
    compile('compile-mapping', production, classes);
    compile('compile-unchanged-handler', handler, handlerClasses);
    const classRoots = { mapping: classes, handler: handlerClasses };
    for (const [mode, prefix] of [
      ['sealed-old', []], ['current-mapping', [classes]], ['current-handler', [handlerClasses]],
      ['current-mapping-and-handler', [classes, handlerClasses]],
    ]) {
      const observed = JSON.parse(run(`execute-${mode}`, java, [...jvm, '-cp',
        [...prefix, classpath].join(path.delimiter), 'groovy.ui.GroovyMain', path.join(directory, probe.path),
        path.join(directory, 'source/plm/model')]).trim().split('\n').at(-1));
      for (const [role, binding] of Object.entries(observed.classes)) {
        const origin = path.resolve(fileURLToPath(binding.origin));
        const expectedRoot = role === 'mapping' && prefix.includes(classes) ? classRoots.mapping
          : role === 'handler' && prefix.includes(handlerClasses) ? classRoots.handler : null;
        if (expectedRoot) {
          assert.equal(origin, expectedRoot);
          assert.equal(digest(read(path.join(expectedRoot, binding.resource))), binding.sha256);
        } else {
          assert.ok(report.dependencies.some(row => row.file === origin), `${role} loaded outside exact dependencies`);
          const bytes = spawnSync('unzip', ['-p', origin, binding.resource], { maxBuffer: 4 * 1024 * 1024 });
          assert.equal(bytes.status, 0);
          assert.equal(digest(bytes.stdout), binding.sha256);
        }
      }
      report.observed[mode] = observed;
    }
    report.compiledClasses = [];
    for (const root of [classes, handlerClasses]) {
      const visit = folder => {
        for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
          const filename = path.join(folder, entry.name);
          if (entry.isDirectory()) visit(filename);
          else {
            assert.ok(entry.isFile() && filename.endsWith('.class'));
            fs.chmodSync(filename, 0o600);
            report.compiledClasses.push({ path: path.relative(directory, filename), sha256: digest(read(filename)) });
          }
        }
      };
      visit(root);
    }
    for (const [mode, observed] of Object.entries(report.observed)) {
      const fixed = mode.startsWith('current-mapping');
      const row = id => observed.rows.find(item => item.id === id);
      for (const id of ['missing', 'reflected-missing', 'double-reflected-missing']) {
        assert.equal(row(id).status, fixed ? 404 : 500);
        assert.equal(row(id).code, fixed ? observed.invalidDataCode : observed.internalCode);
      }
      for (const id of ['denied', 'script-denied', 'denied-missing-cause', 'reflected-denied',
        'double-reflected-denied', 'reflected-script-denied']) {
        assert.equal(row(id).status, fixed ? 403 : 500);
      }
      for (const id of ['internal', 'message-only', 'typed-internal', 'other-code', 'foreign-missing',
        'foreign-denied', 'unowned-missing', 'script-missing', 'internal-missing-cause', 'internal-denied-cause',
        'opaque-missing']) {
        assert.equal(row(id).status, 500);
        assert.equal(row(id).code, observed.internalCode);
      }
      assert.deepEqual(observed.controls, report.observed['sealed-old'].controls);
      assert.deepEqual(row('found'), report.observed['sealed-old'].rows.find(item => item.id === 'found'));
      for (const item of observed.rows) {
        assert.equal(item.inputUnchanged, true);
        assert.equal(item.argumentArrayCopied, true);
        assert.equal(item.destinationCalls, 1);
        if (item.id !== 'found') {
          assert.equal(item.sourceOwner, true);
          assert.equal(item.mappingOwner, true);
          assert.equal(item.originalCausePreserved, true);
        }
      }
    }
    if (observeCurrentProvider) {
      report.runtimeAfter = observe('after');
      assert.deepEqual(report.runtimeAfter, report.runtimeBefore);
    }
    verify();
    report.sourceInputsStable = true;
    report.status = 'PASS-NATIVE-MAPPED-MISSING-KEY-AND-BOUNDED-DENIAL';
  } catch (error) { failure = error; report.failure = { name: error.name, message: error.message }; }
  finally {
    report.finishedAt = new Date().toISOString();
    write(directory, 'report.private.json', json(report));
  }
  if (failure) throw failure;
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const { values } = parseArgs({ options: { output: { type: 'string' },
    'observe-current-provider': { type: 'boolean', default: false } }, strict: true });
  try {
    const report = inspectMappedGetMissingKey({ output: values.output,
      observeCurrentProvider: values['observe-current-provider'] });
    console.log(JSON.stringify({ status: report.status, dependencies: report.dependencies.length,
      runtimeDiskObserved: Boolean(report.runtimeBefore), HTTPExecuted: false, databaseExecuted: false,
      deployed: false, businessAcceptance: false }));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
