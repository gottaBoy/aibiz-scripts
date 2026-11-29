#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { originalGeneratedFillSearchCondsSource } from './repair-generated-fill-search-conds-dispatch.mjs';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const artifacts = path.join(workspace, '.artifacts');
const hash = value => createHash('sha256').update(value).digest('hex');
const json = value => `${JSON.stringify(value, null, 2)}\n`;
const source = 'plm/backend/plm-core/src/main/groovy/cn/ibizlab/plm/base/viewthemesetting/logic/FillSearchConds.groovy';
const model = 'PSMODULES/Base/PSDATAENTITIES/view_theme_setting/PSDELOGICS/fill_search_conds.json';
const receiptPath = '.artifacts/plm-publication-provider-candidate-20261123-r4/report.private.json';
const receiptSha256 = '57b4be760a3f0ec4e90d14fa851bee318ad337206b65fe5df74fa2fbabe65b24';
const sources = [
  'scripts/inspect-owned-fill-search-conds-runtime.mjs',
  'scripts/tests/inspect-owned-fill-search-conds-runtime.test.mjs',
  'scripts/repair-generated-fill-search-conds-dispatch.mjs',
  'scripts/tests/repair-generated-fill-search-conds-dispatch.test.mjs',
  source, `plm/model/${model}`,
  'plm/model/PSMODULES/Base/PSDATAENTITIES/view_theme_setting.json',
  'plm/model/PSMODULES/Base/PSDATAENTITIES/view_theme_setting/PSDEACTIONS/Get.json',
  'plm/backend/plm-core/src/main/groovy/cn/ibizlab/plm/base/viewthemesetting/dto/ViewThemeSettingDTO.groovy',
  'plm/backend/plm-core/src/main/groovy/cn/ibizlab/plm/base/viewthemesetting/dto/ViewThemeSettingUsr1014979662DTO.groovy',
  'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/central/dataentity/DataEntityRuntime.java',
];
function read(filename) {
  assert.equal(fs.realpathSync(filename), path.resolve(filename));
  const before = fs.lstatSync(filename);
  assert.ok(before.isFile() && before.nlink === 1 && before.size < 64 * 1024 * 1024);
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
  fs.writeFileSync(filename, bytes, { mode: 0o600, flag: 'wx' });
  return { path: relative, bytes: Buffer.byteLength(bytes), sha256: hash(bytes) };
}
export function fillSearchCondsAuthority({ entity, flow, get }) {
  assert.equal(flow.codeName, 'fill_search_conds');
  const embedded = entity.getAllPSDELogics.filter(row => row.codeName === flow.codeName);
  assert.equal(embedded.length, 1);
  assert.deepEqual(embedded[0], flow);
  assert.equal(get.getAfterPSDEActionLogics.length, 1);
  assert.equal(get.getAfterPSDEActionLogics[0].getPSDELogic.path, model);
  const raw = flow.getPSDELogicNodes.find(row => row.codeName === 'RAWSFCODE1');
  const end = flow.getPSDELogicNodes.find(row => row.codeName === 'END1');
  assert.equal(raw.logicNodeType, 'RAWSFCODE');
  assert.equal(raw.getPSDELogicLinks[0].getDstPSDELogicNode.id, 'END1');
  assert.equal(end.returnType, 'LOGICPARAM');
  assert.equal(end.getReturnParam.id, 'Default');
  assert.ok(raw.code.includes('_default.set("search_conds",themeModel.get("searchconds"))'));
  const nested = entity.getAllPSDEMethodDTOs.find(row => row.name === 'view_theme_setting_dto')
    .getPSDEMethodDTOFields.find(row => row.name === 'search_conds');
  assert.equal(nested.type, 'DTOS');
  assert.equal(nested.getRefPSDEMethodDTO.id, 'view_theme_setting_usr1014979662dto');
  return { rawScriptSha256: hash(raw.code), terminal: end.codeName, returnParam: end.getReturnParam.id,
    nested: { name: nested.name, type: nested.type, target: nested.getRefPSDEMethodDTO.id },
    fieldsDeclaredByThisProbe: false };
}

const probe = String.raw`
import groovy.json.JsonOutput
import groovy.json.JsonSlurper
import net.ibizsys.central.SystemRuntime
import net.ibizsys.central.ISystemRuntime
import net.ibizsys.central.dataentity.DataEntityRuntime
import net.ibizsys.central.util.EntityDTO
import net.ibizsys.central.util.IEntityDTO
import net.ibizsys.central.dataentity.logic.DELogicEndNodeRuntime
import net.ibizsys.central.dataentity.logic.IDELogicNodeRuntime
import net.ibizsys.central.dataentity.logic.IDELogicParamRuntime
import net.ibizsys.central.dataentity.logic.IDELogicSession
import net.ibizsys.model.PSModelServiceImpl
import net.ibizsys.model.dataentity.logic.IPSDELogic
import net.ibizsys.model.dataentity.logic.IPSDELogicNode
import net.ibizsys.central.cloud.core.service.util.MethodHandlerBase
import cn.ibizlab.plm.base.viewthemesetting.logic.FillSearchConds
import cn.ibizlab.plm.base.viewthemesetting.dto.ViewThemeSettingDTO
import cn.ibizlab.plm.base.viewthemesetting.dto.ViewThemeSettingUsr1014979662DTO

class NativeThemeDeserializer extends DataEntityRuntime {
    IEntityDTO createEntity() { new EntityDTO() }
}
class FillProbe extends FillSearchConds {
    SystemRuntime system = new SystemRuntime()
    ViewThemeSettingDTO dto
    NativeThemeDeserializer entity = new NativeThemeDeserializer()
    List trace = []
    ISystemRuntime getSystemRuntime() { system }
    Object param(String name) {
        assert name == 'Default'
        [getReal: { -> dto }, getDataEntityRuntime: { -> entity }]
    }
    IDELogicParamRuntime getDELogicParamRuntime(String name, boolean optional) {
        assert name == 'Default'
        [getParamObject: { session -> dto }] as IDELogicParamRuntime
    }
    protected IDELogicNodeRuntime getDELogicNodeRuntime(IPSDELogicNode node) {
        [execute: { context, session, actual ->
            trace.add(actual.codeName)
            if (actual.codeName == 'END1') new DELogicEndNodeRuntime().execute(context, session, actual)
            else new GroovyShell(new Binding([sys: system, logic: this])).evaluate(actual.code)
        }] as IDELogicNodeRuntime
    }
    void dispatch(IDELogicSession session, IPSDELogicNode node) { onExecutePSDELogicNode(session, node) }
}
def mapper = MethodHandlerBase.MAPPER
def unicode = "中文🙂 e\u0301 ' \" \\\nSecond line"
def conditions = [[condtype:'DEFIELD', condop:'LIKE', fieldname:'title', value:unicode, diagnostic_null:null]]
def models = new PSModelServiceImpl()
models.setPSModelFolderPath(args[0])
def flow = models.getPSModelObject(null, IPSDELogic.class,
    'PSMODULES/Base/PSDATAENTITIES/view_theme_setting/PSDELOGICS/fill_search_conds.json')
def raw = flow.getPSDELogicNodes().find { it.codeName == 'RAWSFCODE1' }
def dto = new ViewThemeSettingDTO()
dto.set('theme_model', JsonOutput.toJson([searchconds:conditions]))
def runtime = new FillProbe(dto:dto)
def state = [next:null, lastReturn:null, result:null]
def session = [
    getDELogicRuntime:{->runtime}, getNext:{->state.next}, setNext:{value->state.next=value},
    getLastReturn:{->state.lastReturn}, setLastReturn:{value->state.lastReturn=value},
    getResult:{->state.result}, setResult:{value->state.result=value},
    debugEnterNode:{owner,node->}, debugExitNode:{owner,node->}, debugEnterLink:{owner,node,link->}
] as IDELogicSession
runtime.dispatch(session, raw)
def serialized = mapper.writeValueAsString(dto)
def tree = new JsonSlurper().parseText(serialized)
assert tree.search_conds == conditions
assert tree.search_conds[0].value == unicode
assert tree.search_conds[0].containsKey('diagnostic_null')
assert tree.search_conds[0].diagnostic_null == null
def decoded = mapper.readValue(serialized, ViewThemeSettingDTO)
assert decoded.searchConds[0] instanceof ViewThemeSettingUsr1014979662DTO
assert decoded.searchConds[0].get('value') == unicode
assert decoded.searchConds[0].contains('diagnostic_null')
println JsonOutput.toJson([trace:runtime.trace, returnsOriginalDTO:state.result?.is(dto) ?: false,
    resultNull:state.result == null, serializedNestedUnicodeVerified:true, explicitNullPreserved:true,
    nestedTypedDtoVerified:true, actualNativeDeserializeEntity:true, directMutationAloneReturnsDTO:false,
    classes:[logic:FillSearchConds.protectionDomain.codeSource.location.toString(),
      dispatcher:net.ibizsys.central.dataentity.logic.DELogicRuntime.protectionDomain.codeSource.location.toString(),
      mapper:MethodHandlerBase.protectionDomain.codeSource.location.toString(),
      dto:ViewThemeSettingDTO.protectionDomain.codeSource.location.toString(),
      nativeDeserializer:DataEntityRuntime.protectionDomain.codeSource.location.toString(),
      endNode:DELogicEndNodeRuntime.protectionDomain.codeSource.location.toString()],
    HTTPExecuted:false, databaseExecuted:false])
`;

export function inspectOwnedFillSearchConds({ output }) {
  const directory = path.resolve(output);
  assert.equal(fs.realpathSync(path.dirname(directory)), artifacts);
  assert.match(path.basename(directory), /^owned-fill-search-conds-[a-z0-9-]+$/);
  fs.mkdirSync(directory, { mode: 0o700 });
  const report = { contract: 'owned-fill-search-conds-native-delegation-v1', status: 'FAILED',
    startedAt: new Date().toISOString(), sourceBindings: [], executions: [], HTTPExecuted: false,
    databaseExecuted: false, sharedRuntimeModified: false, businessAcceptance: false };
  let failure;
  try {
    for (const relative of sources) {
      const bytes = read(path.join(workspace, relative));
      report.sourceBindings.push({ path: relative, ...write(directory, `source/${relative}`, bytes) });
    }
    const authority = relative => JSON.parse(read(path.join(directory, 'source/plm/model', relative)));
    report.authority = fillSearchCondsAuthority({
      flow: authority(model), entity: authority('PSMODULES/Base/PSDATAENTITIES/view_theme_setting.json'),
      get: authority('PSMODULES/Base/PSDATAENTITIES/view_theme_setting/PSDEACTIONS/Get.json'),
    });
    const receiptBytes = read(path.join(workspace, receiptPath));
    assert.equal(hash(receiptBytes), receiptSha256);
    const receipt = JSON.parse(receiptBytes);
    assert.equal(receipt.dependencies.length, 488);
    const dependencies = receipt.dependencies;
    const java = receipt.compilation.command.executable;
    const expectedJava = '0cd543f9949605b5eccb1d2b98c2b8637bb0953f0b5087208393b4b7ded73c1a';
    assert.equal(hash(read(java)), expectedJava);
    const verify = () => {
      assert.equal(hash(read(java)), expectedJava);
      assert.equal(hash(read(path.join(workspace, receiptPath))), receiptSha256);
      for (const dependency of dependencies) assert.equal(hash(read(dependency.file)), dependency.sha256);
      for (const binding of report.sourceBindings) {
        assert.equal(hash(read(path.join(workspace, binding.path.replace(/^source\//, '')))), binding.sha256);
        assert.equal(hash(read(path.join(directory, binding.path))), binding.sha256);
      }
      for (const artifact of [report.original, report.probe].filter(Boolean)) {
        assert.equal(hash(read(path.join(directory, artifact.path))), artifact.sha256);
      }
    };
    verify();
    const original = originalGeneratedFillSearchCondsSource({
      source: read(path.join(directory, 'source', source)).toString('utf8'),
      modelBytes: read(path.join(directory, 'source/plm/model', model)),
      entity: authority('PSMODULES/Base/PSDATAENTITIES/view_theme_setting.json'),
    });
    report.original = write(directory, 'negative-source/FillSearchConds.groovy', original);
    report.probe = write(directory, 'probe.private.groovy', probe);
    const classpath = dependencies.map(row => row.file).join(path.delimiter);
    const run = (name, args) => {
      const result = spawnSync(java, ['-Xmx768m', '-XX:ActiveProcessorCount=2',
        '-Dgroovy.grape.enable=false', ...args], {
        cwd: directory, timeout: 60000, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024,
      });
      const stdout = write(directory, `${name}.stdout.private.log`, result.stdout ?? '');
      const stderr = write(directory, `${name}.stderr.private.log`, result.stderr ?? '');
      report.executions.push({ name, executable: java, args, status: result.status, stdout, stderr });
      assert.equal(result.error, undefined);
      assert.equal(result.signal, null);
      assert.equal(result.status, 0, `${name} failed; inspect its private stderr`);
      verify();
      return result.stdout;
    };
    report.observed = {};
    for (const mode of ['negative-source', 'current-source']) {
      const classes = path.join(directory, `${mode}-classes`);
      fs.mkdirSync(classes, { mode: 0o700 });
      const input = mode === 'negative-source' ? path.join(directory, report.original.path)
        : path.join(directory, 'source', source);
      run(`${mode}-compile`, ['-Dgroovy.target.bytecode=11', '-cp', classpath,
        'org.codehaus.groovy.tools.FileSystemCompiler', '--classpath', classpath, '-d', classes, input]);
      const observed = JSON.parse(run(`${mode}-execute`, ['-cp', `${classes}${path.delimiter}${classpath}`,
        'groovy.ui.GroovyMain', path.join(directory, 'probe.private.groovy'),
        path.join(directory, 'source/plm/model')]).trim().split('\n').at(-1));
      assert.equal(path.resolve(fileURLToPath(observed.classes.logic)), classes);
      const sealed = new Set(dependencies.map(row => path.resolve(row.file)));
      for (const [name, location] of Object.entries(observed.classes)) {
        if (name !== 'logic') assert.ok(sealed.has(path.resolve(fileURLToPath(location))));
      }
      report.observed[mode] = observed;
    }
    assert.equal(report.observed['negative-source'].returnsOriginalDTO, false);
    assert.equal(report.observed['negative-source'].resultNull, true);
    assert.deepEqual(report.observed['negative-source'].trace, []);
    const current = report.observed['current-source'];
    assert.equal(current.returnsOriginalDTO, true);
    assert.deepEqual(current.trace, ['RAWSFCODE1', 'END1']);
    report.compiledClasses = [];
    const inventory = folder => {
      for (const entry of fs.readdirSync(folder, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
        const filename = path.join(folder, entry.name);
        if (entry.isDirectory()) inventory(filename);
        else {
          assert.ok(entry.isFile() && filename.endsWith('.class'));
          fs.chmodSync(filename, 0o600);
          const bytes = read(filename);
          report.compiledClasses.push({ path: path.relative(directory, filename), bytes: bytes.length, sha256: hash(bytes) });
        }
      }
    };
    for (const mode of ['negative-source', 'current-source']) inventory(path.join(directory, `${mode}-classes`));
    report.dependencies = dependencies.map(row => ({ file: row.file, sha256: row.sha256 }));
    report.sourceInputsStable = true;
    report.status = 'PASS-NATIVE-DELEGATION-END-AND-TYPED-NESTED-MAPPER';
    verify();
  } catch (error) { failure = error; report.failure = { name: error.name, message: error.message }; }
  finally {
    report.finishedAt = new Date().toISOString();
    write(directory, 'report.private.json', json(report));
  }
  if (failure) throw failure;
  return report;
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const { values } = parseArgs({ options: { output: { type: 'string' } }, strict: true });
  try {
    const report = inspectOwnedFillSearchConds({ output: values.output });
    console.log(JSON.stringify({ status: report.status, HTTPExecuted: false, databaseExecuted: false }));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
