#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { openDtoRuntimeInputs } from '../plm/doc/tools/api-reference-dto.mjs';
import { openDtoApiFacts } from '../plm-e2e/tests/current-open-dto-api-contract.mjs';
import { inspectDtoAuthorities, inspectOwnedDtoRuntimeContract } from './inspect-owned-dto-runtime-contract.mjs';
import { fillSearchCondsAuthority, inspectOwnedFillSearchConds } from './inspect-owned-fill-search-conds-runtime.mjs';
import { mappedGetAuthority, inspectMappedGetMissingKey } from './inspect-mapped-get-missing-key-runtime.mjs';
import { customerScoreDispatchTarget, repairGeneratedCustomerScoreSource } from './repair-generated-customer-score-dispatch.mjs';
import { fillSearchCondsDispatchTarget, repairGeneratedFillSearchCondsSource } from './repair-generated-fill-search-conds-dispatch.mjs';
import { providerSourceFixes } from './prepare-plm-source-fixes-provider.mjs';

const workspace = path.resolve(import.meta.dirname, '..');
const sha = value => createHash('sha256').update(value).digest('hex');
const encode = value => `${JSON.stringify(value, null, 2)}\n`;
const idea = 'PSMODULES/ProdMgmt/PSDATAENTITIES/idea.json';
const theme = 'PSMODULES/Base/PSDATAENTITIES/view_theme_setting.json';
const destination = 'PSSYSMODELGROUPS/ebsx/PSMODULES/ebsx/PSDATAENTITIES/app_view_theme.json';
const methodHandler = 'ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/service/util/MethodHandlerBase.java';
const parentDTO = 'plm/backend/plm-core/src/main/groovy/cn/ibizlab/plm/base/viewthemesetting/dto/ViewThemeSettingDTO.groovy';
const scoreAction = idea.replace('.json', '/PSDEACTIONS/get_customer_score.json');
const themeGet = theme.replace('.json', '/PSDEACTIONS/Get.json');
const themeCreate = theme.replace('.json', '/PSDEACTIONS/Create.json');
const modelPaths = [
  idea, theme, destination, 'PSSYSTEM.json', 'PSSYSDYNAMODELS/Usr1014979662.json',
  'PSSYSSERVICEAPIS/ServiceAPI.json', scoreAction, themeGet, themeCreate,
  destination.replace('.json', '/PSDEACTIONS/Get.json'),
  customerScoreDispatchTarget.modelPath.replace('plm/model/', ''),
  fillSearchCondsDispatchTarget.modelPath.replace('plm/model/', ''),
];
const fixes = providerSourceFixes.filter(row => !row.source.endsWith('/OperatorCodeListRuntime.java'));
const sourceLocks = [
  ...openDtoRuntimeInputs().map(row => ({ source: row.workspacePath, sha256: row.sha256 })),
  ...fixes,
  { source: methodHandler, sha256: 'fd50851ceaaee15fd329127cc92fc90e168bf0c6f4612e039b715028744c79ae' },
  { source: parentDTO, sha256: '0ffb47d9036e05e5014ecccd230bf60d5617dd328d9a0cfe58498dade691526a' },
];
export const l03RuntimeInputPaths = Object.freeze([
  ...new Set([...modelPaths.map(relative => `plm/model/${relative}`), ...sourceLocks.map(row => row.source)]),
]);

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

export function inspectL03RuntimeInputs(inputs) {
  const bytes = relative => {
    assert.ok(inputs.has(relative), `Required L03 source missing: ${relative}`);
    return inputs.get(relative);
  };
  const model = relative => JSON.parse(bytes(`plm/model/${relative}`));
  for (const lock of sourceLocks) {
    assert.equal(sha(bytes(lock.source)), lock.sha256, `Reviewed source drift: ${lock.source}`);
  }
  const authorities = inspectDtoAuthorities({
    idea: model(idea), setting: model(theme), system: model('PSSYSTEM.json'),
    dynamicModel: model('PSSYSDYNAMODELS/Usr1014979662.json'),
    logic: model(customerScoreDispatchTarget.modelPath.replace('plm/model/', '')),
    action: model(scoreAction),
  });
  assert.deepEqual(model(idea).getAllPSDEMethodDTOs.find(row => row.name === authorities.idea.dto),
    { name: 'idea_def_group_common_dto', sourceType: 'DE', type: 'DEFAULT' });
  assert.deepEqual(model(theme).getAllPSDEMethodDTOs.find(row => row.name === authorities.setting.dto), {
    name: 'view_theme_setting_usr1014979662dto', sourceType: 'DYNAMODEL', type: 'DEFAULT',
    getSrcPSSysMethodDTO: { modelref: true, id: 'Usr1014979662DTO' },
  });
  assert.deepEqual(model('PSSYSTEM.json').getAllPSSysMethodDTOs.find(row => row.name === 'Usr1014979662DTO'),
    { name: 'Usr1014979662DTO', sourceType: 'DYNAMODEL', type: 'DEFAULT' });
  assert.deepEqual(model('PSSYSDYNAMODELS/Usr1014979662.json'), {
    codeName: 'Usr1014979662', dynaModelFilePath: 'PSSYSDYNAMODELS/Usr1014979662.json', name: 'searchcond',
  });
  const nested = model(theme).getAllPSDEMethodDTOs.find(row => row.name === 'view_theme_setting_dto')
    .getPSDEMethodDTOFields.find(row => row.name === 'search_conds');
  assert.equal(nested.listMap ?? false, false, 'The reviewed DTOS field is an array, not a list map');
  assert.equal(nested.sourceType, 'DEFIELD');
  assert.equal(nested.getRefPSDataEntity.path, theme);
  const fill = fillSearchCondsAuthority({
    entity: model(theme), flow: model(fillSearchCondsDispatchTarget.modelPath.replace('plm/model/', '')),
    get: model(themeGet),
  });
  const api = openDtoApiFacts({
    service: model('PSSYSSERVICEAPIS/ServiceAPI.json'), idea: model(idea), setting: model(theme),
    scoreAction: model(scoreAction), settingGet: model(themeGet), settingCreate: model(themeCreate),
    fillLogic: model(fillSearchCondsDispatchTarget.modelPath.replace('plm/model/', '')),
  });
  const mapping = mappedGetAuthority({
    entity: model(theme), destination: model(destination), sourceGet: model(themeGet),
    destinationGet: model(destination.replace('.json', '/PSDEACTIONS/Get.json')),
  });
  const candidates = [
    [customerScoreDispatchTarget, repairGeneratedCustomerScoreSource],
    [fillSearchCondsDispatchTarget, repairGeneratedFillSearchCondsSource],
  ].map(([target, repair]) => {
    const result = repair({ source: bytes(target.sourcePath).toString('utf8'),
      modelBytes: bytes(target.modelPath), entity: JSON.parse(bytes(target.entityPath)) });
    assert.equal(sha(result.source), target.repairedSha256);
    return { source: target.sourcePath, sha256: target.repairedSha256, modelSha256: target.modelSha256,
      currentSourceAlreadyRepaired: !result.changed };
  });
  return { authorities, fill, api, mapping, candidates,
    fieldDeclarationsClosed: false, businessAcceptance: false };
}

function responseObject(response, status) {
  assert.equal(response.status, status, 'Unexpected native HTTP status');
  assert.ok(Buffer.isBuffer(response.bytes) && response.bytes.length > 0, 'A nonempty JSON body is required');
  const value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(response.bytes));
  assert.ok(value !== null && typeof value === 'object' && !Array.isArray(value), 'Expected an object response');
  return value;
}

// These checks consume actual response bytes; they do not execute or simulate an API.
export function validateL03ScoreResponse(response, expected) {
  const value = responseObject(response, 200);
  assert.deepEqual(value.customer_score, expected.customer_score);
  assert.deepEqual(value.customer_score_precent, expected.customer_score_precent);
  assert.ok(Object.hasOwn(value, 'customer_score') && Object.hasOwn(value, 'customer_score_precent'));
  return value;
}
export function validateL03NestedResponse(response, expectedConditions) {
  assert.ok(Array.isArray(expectedConditions) && expectedConditions.length > 0,
    'The acceptance fixture must exercise nonempty nested conditions');
  const objectItems = values => values.every(value =>
    value !== null && typeof value === 'object' && !Array.isArray(value));
  assert.ok(objectItems(expectedConditions), 'DTOS items must be objects');
  const value = responseObject(response, 200);
  assert.ok(Array.isArray(value.search_conds) && objectItems(value.search_conds));
  assert.deepEqual(value.search_conds, expectedConditions);
  return value;
}
export function validateL03ErrorResponse(response, { status, code }) {
  assert.equal(new Map([[403, 2], [404, 3], [500, 1]]).get(status), code,
    'Expected status/code must match the reviewed native contract');
  assert.ok([403, 404, 500].includes(status));
  const value = responseObject(response, status);
  assert.equal(value.code, code);
  assert.equal(typeof value.message, 'string');
  assert.ok(value.message.length > 0);
  return value;
}

const responseProbe = String.raw`
import groovy.json.JsonOutput
import groovy.json.JsonSlurper
import javax.servlet.http.HttpServletRequest
import javax.servlet.http.HttpServletResponse
import net.ibizsys.central.cloud.core.service.util.MethodHandlerBase
import net.ibizsys.central.cloud.core.service.util.ResponseExceptionHandler
import net.ibizsys.central.dataentity.DataEntityRuntime
import net.ibizsys.runtime.dataentity.DataEntityRuntimeException
import net.ibizsys.runtime.util.Errors
import cn.ibizlab.plm.prodmgmt.idea.dto.IdeaDefGroupCommonDTO
import cn.ibizlab.plm.base.viewthemesetting.dto.ViewThemeSettingDTO
import cn.ibizlab.plm.base.viewthemesetting.dto.ViewThemeSettingUsr1014979662DTO

class ResponseSink extends MethodHandlerBase {
    void emit(HttpServletRequest request, HttpServletResponse response, Object value) { sendBack(request, response, value) }
}
def sink = new ResponseSink()
def unicode = "\u4e2d\u6587\uD83D\uDE42 e\u0301 ' \" \\\nSecond line"
def emit = { value ->
    def text = new StringWriter()
    def writer = new PrintWriter(text)
    def metadata = [status:null, contentType:null]
    def request = [getHeader:{name -> null}] as HttpServletRequest
    def response = [getWriter:{->writer}, setHeader:{name,v ->}, addHeader:{name,v ->},
        setStatus:{v -> metadata.status=v}, setContentType:{v -> metadata.contentType=v}] as HttpServletResponse
    sink.emit(request, response, value)
    writer.flush()
    metadata + [bytes:text.toString().getBytes('UTF-8').length, text:text.toString()]
}
def empty = emit(null)
assert empty.bytes == 0
def open = emit(new IdeaDefGroupCommonDTO())
assert new JsonSlurper().parseText(open.text) == [:]
def scoreDTO = new IdeaDefGroupCommonDTO()
scoreDTO.set('customer_score', unicode)
scoreDTO.set('customer_score_precent', null)
def score = emit(scoreDTO)
def scoreTree = new JsonSlurper().parseText(score.text)
assert scoreTree.customer_score == unicode
assert scoreTree.containsKey('customer_score_precent') && scoreTree.customer_score_precent == null
assert score.contentType == 'application/json;charset=UTF-8'
def conditions = [[value:unicode, diagnostic_null:null], [nested:[values:[unicode, null]]]]
def mapper = MethodHandlerBase.MAPPER
def theme = mapper.readValue(JsonOutput.toJson([search_conds:conditions]), ViewThemeSettingDTO)
assert theme.searchConds.every { it instanceof ViewThemeSettingUsr1014979662DTO }
def emitted = emit(theme)
assert new JsonSlurper().parseText(emitted.text).search_conds == conditions
def again = mapper.readValue(emitted.text, ViewThemeSettingDTO)
assert again.searchConds.every { it instanceof ViewThemeSettingUsr1014979662DTO }
assert again.searchConds[0].contains('diagnostic_null') && again.searchConds[0].get('diagnostic_null') == null
def errors = []
def owner = new DataEntityRuntime()
def handler = new ResponseExceptionHandler()
[[Errors.INVALIDDATA,404], [Errors.ACCESSDENY,403], [Errors.INTERNALERROR,500]].each { pair ->
    def response = handler.getResponseEntity(new DataEntityRuntimeException(owner, unicode, pair[0]))
    def serialized = mapper.writeValueAsString(response.body)
    def tree = new JsonSlurper().parseText(serialized)
    assert response.statusCodeValue == pair[1]
    assert tree.code == pair[0] && tree.message == unicode
    errors.add([status:response.statusCodeValue, code:tree.code, unicodePreserved:true])
}
println JsonOutput.toJson([nullReturnBytes:empty.bytes, emptyOpenDtoJSON:open.text,
    score:[bytes:score.bytes, unicodePreserved:true, explicitNullPreserved:true],
    nested:[bytes:emitted.bytes, typedItems:again.searchConds.size(), unicodeAndNullPreserved:true],
    errors:errors, classes:[sender:MethodHandlerBase.protectionDomain.codeSource.location.toString(),
      handler:ResponseExceptionHandler.protectionDomain.codeSource.location.toString(),
      ideaDTO:IdeaDefGroupCommonDTO.protectionDomain.codeSource.location.toString(),
      themeDTO:ViewThemeSettingDTO.protectionDomain.codeSource.location.toString()],
    servletSinkOnly:true, HTTPExecuted:false, databaseExecuted:false])
`;

export function prepareL03DtoRuntimeCandidate({ output, native = false, root = workspace }) {
  const artifactRoot = path.join(root, '.artifacts');
  const directory = path.resolve(output);
  assert.equal(path.dirname(directory), fs.realpathSync(artifactRoot));
  assert.match(path.basename(directory), /^l03-dto-runtime-[a-z0-9-]+$/);
  fs.mkdirSync(directory, { mode: 0o700 });
  const report = { contract: 'l03-dto-runtime-source-bound-candidate-v1', status: 'FAILED',
    startedAt: new Date().toISOString(), inputs: [], nativeReports: [],
    HTTPExecuted: false, databaseExecuted: false, sharedRuntimeModified: false,
    deployed: false, businessAcceptance: false, fieldDeclarationsClosed: false };
  const write = (relative, bytes) => {
    assert.ok(!path.isAbsolute(relative) && !relative.split('/').includes('..'));
    const filename = path.join(directory, relative);
    fs.mkdirSync(path.dirname(filename), { recursive: true, mode: 0o700 });
    fs.writeFileSync(filename, bytes, { mode: 0o600, flag: 'wx' });
    return { path: relative, sha256: sha(bytes), bytes: Buffer.byteLength(bytes) };
  };
  try {
    const inputs = new Map(l03RuntimeInputPaths.map(relative => [relative, read(path.join(root, relative))]));
    report.contractInspection = inspectL03RuntimeInputs(inputs);
    for (const [relative, bytes] of inputs) {
      report.inputs.push({ source: relative, ...write(`source/${relative}`, bytes) });
    }
    const preparer = write('source/preparer.private.mjs', read(fileURLToPath(import.meta.url)));
    report.candidates = fixes.map(row => ({
      ...row, snapshot: `source/${row.source}`, sharedInputModified: false,
    }));
    if (native) {
      assert.equal(root, workspace, 'Native replay uses the explicit local sealed inputs only');
      const nonce = randomBytes(6).toString('hex');
      const execute = (name, prefix, inspector) => {
        const output = path.join(artifactRoot, `${prefix}-l03-${nonce}`);
        const result = inspector({ output });
        const filename = path.join(output, 'report.private.json');
        report.nativeReports.push({ name, path: path.relative(root, filename), sha256: sha(read(filename)) });
        return result;
      };
      const score = execute('score', 'owned-dto-runtime', inspectOwnedDtoRuntimeContract);
      const fill = execute('nested', 'owned-fill-search-conds', inspectOwnedFillSearchConds);
      const mapping = execute('missing-key', 'mapped-get-missing-key', inspectMappedGetMissingKey);
      assert.equal(score.status, 'PASS_NATIVE_MAPPER_AND_CURRENT_SOURCE_RETURN_CONTRACT');
      assert.equal(fill.status, 'PASS-NATIVE-DELEGATION-END-AND-TYPED-NESTED-MAPPER');
      assert.equal(mapping.status, 'PASS-NATIVE-MAPPED-MISSING-KEY-AND-BOUNDED-DENIAL');
      const jdk = mapping.toolchain.find(row => row.file?.endsWith('/bin/java'));
      assert.ok(jdk);
      const handlerOrigin = mapping.observed['current-mapping-and-handler'].classes.handler.origin;
      const handlerClasses = fileURLToPath(handlerOrigin);
      const probe = write('response-sink.private.groovy', responseProbe);
      const nativeCP = mapping.dependencies.map(row => row.file);
      const senderClasses = path.join(directory, 'sender-classes');
      const emptySource = path.join(directory, 'empty-sourcepath');
      fs.mkdirSync(senderClasses, { mode: 0o700 });
      fs.mkdirSync(emptySource, { mode: 0o700 });
      report.responseCommands = [];
      const run = (name, executable, args) => {
        const result = spawnSync(executable, args, {
          cwd: directory, timeout: 60000, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024,
        });
        report.responseCommands.push({ name, executable, args, status: result.status, signal: result.signal,
          stdout: write(`${name}.stdout.private.log`, result.stdout ?? ''),
          stderr: write(`${name}.stderr.private.log`, result.stderr ?? '') });
        assert.equal(result.error, undefined);
        assert.equal(result.signal, null);
        assert.equal(result.status, 0, `${name} failed; inspect private stderr`);
        return result.stdout;
      };
      const javac = mapping.toolchain.find(row => row.file.endsWith('/bin/javac'));
      run('compile-response-sender', javac.file, ['-J-Xmx256m', '--release', '11',
        '-proc:none', '-implicit:none', '-sourcepath', emptySource, '-cp', nativeCP.join(path.delimiter),
        '-d', senderClasses, path.join(directory, 'source', methodHandler)]);
      const senderClass = path.join(senderClasses,
        'net/ibizsys/central/cloud/core/service/util/MethodHandlerBase.class');
      report.compiledSender = { path: path.relative(directory, senderClass), sha256: sha(read(senderClass)) };
      const observed = {};
      for (const mode of ['sealed-sender', 'current-source-sender']) {
        const overrides = mode === 'sealed-sender' ? [handlerClasses] : [senderClasses, handlerClasses];
        const args = ['-Xmx512m', '-XX:ActiveProcessorCount=2', '-Dgroovy.grape.enable=false',
          '-cp', [...overrides, ...nativeCP].join(path.delimiter),
          'groovy.ui.GroovyMain', path.join(directory, probe.path)];
        observed[mode] = JSON.parse(run(mode, jdk.file, args).trim().split('\n').at(-1));
        assert.equal(fileURLToPath(observed[mode].classes.handler), handlerClasses);
        const sealed = new Set(nativeCP);
        for (const [name, origin] of Object.entries(observed[mode].classes)) {
          if (name === 'handler') continue;
          if (mode === 'current-source-sender' && name === 'sender') {
            assert.equal(path.resolve(fileURLToPath(origin)), senderClasses);
          } else assert.ok(sealed.has(fileURLToPath(origin)));
        }
      }
      const behavior = value => { const { classes, ...rest } = value; return rest; };
      assert.deepEqual(behavior(observed['sealed-sender']), behavior(observed['current-source-sender']));
      report.responseSink = observed['current-source-sender'];
      report.sealedSender = observed['sealed-sender'];
      report.priorFailure = mapping.priorFailure;
      for (const row of mapping.dependencies) assert.equal(sha(read(row.file)), row.sha256);
      for (const row of mapping.toolchain) assert.equal(sha(read(row.file)), row.sha256);
      for (const row of report.nativeReports) assert.equal(sha(read(path.join(root, row.path))), row.sha256);
      report.nativeSourceCandidateVerified = true;
    }
    assert.equal(sha(read(fileURLToPath(import.meta.url))), preparer.sha256, 'Preparer changed during execution');
    assert.equal(sha(read(path.join(directory, preparer.path))), preparer.sha256);
    for (const item of report.inputs) {
      assert.equal(sha(read(path.join(root, item.source))), item.sha256, 'Source changed during preparation');
      assert.equal(sha(read(path.join(directory, item.path))), item.sha256);
    }
    report.inputBytesStable = true;
    report.status = native ? 'PREPARED-NATIVE-DTO-AND-RESPONSE-VERIFIED-NOT-HTTP'
      : 'PREPARED-EXACT-SOURCE-CANDIDATE-NATIVE-NOT-RUN';
    return report;
  } catch (error) {
    report.failure = { name: error.name, message: error.message };
    throw Object.assign(error, { privateReport: path.join(directory, 'report.private.json') });
  } finally {
    report.finishedAt = new Date().toISOString();
    write('report.private.json', encode(report));
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { values } = parseArgs({ options: { output: { type: 'string' }, native: { type: 'boolean' } } });
    assert.ok(values.output, '--output requires a fresh private .artifacts/l03-dto-runtime-* directory');
    const report = prepareL03DtoRuntimeCandidate({ output: values.output, native: values.native });
    console.log(encode({ status: report.status, HTTPExecuted: false, deployed: false }));
  } catch (error) {
    console.error(encode({ status: 'FAILED-L03-CANDIDATE', message: error.message, privateReport: error.privateReport }));
    process.exitCode = 1;
  }
}
