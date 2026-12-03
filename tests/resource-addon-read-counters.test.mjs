import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { join, resolve } from 'node:path';
import vm from 'node:vm';
import test from 'node:test';
import { ORIGINAL_ADDON_COUNTER_SHA256, RESOURCE_ADDON_COUNTERS, patchResourceCounterText,
  planResourceAddonReadCounterRepair, resourceAddonCounterCode } from '../repair-resource-addon-read-counters.mjs';

const workspace = resolve(import.meta.dirname, '../..'), sha = value =>
  createHash('sha256').update(value).digest('hex');
const read = path => fs.readFileSync(join(workspace, path), 'utf8');
const json = path => JSON.parse(read(path));
const code = spec => json(spec.logicPath).getPSDELogicNodes.find(row => row.codeName === 'RAWSFCODE1').code;
const originalPlmCommit = '4265dc574c082cf3761a35e4f1b1f740ed505bf2';
const original = (spec, runGit = execFileSync) => {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));
  const data = runGit('git', ['--no-pager', '-C', join(workspace, 'plm'),
    'show', `${originalPlmCommit}:${spec.logicPath.slice(4)}`], { env, maxBuffer: 1024 ** 2 });
  const script = JSON.parse(data).getPSDELogicNodes.find(row => row.codeName === 'RAWSFCODE1').code;
  assert.equal(sha(script), ORIGINAL_ADDON_COUNTER_SHA256);
  return script;
};
const addon = (spec, type, enabled, owner = null, extra = {}) => ({
  id: `fixture-${type}-${owner ?? 'template'}`, addon_type: type, is_enabled: enabled,
  owner_id: owner, owner_type: spec.entity, owner_subtype: spec.subtype, ...extra,
});
function execute(spec, rows, { script = code(spec), owner = 'owned-resource', total = rows.length,
  allowInputMutation = false } = {}) {
  const snapshot = JSON.stringify(rows), result = Object.create(null), writes = [], order = [];
  const fields = row => {
    const stub = { get: name => row[String(name).toLowerCase()] };
    for (const method of ['set', 'reset', 'create', 'save', 'update', 'remove', 'delete']) {
      stub[method] = (...args) => {
        writes.push(method);
        if (allowInputMutation && method === 'set') { row[args[0]] = args[1]; return; }
        if (allowInputMutation && method === 'reset') { delete row[args[0]]; return; }
        throw new Error(`DENIED_${method}`);
      };
    }
    return Object.freeze(stub);
  };
  const params = { Default: fields({ id: owner }),
    addons: { getLength: () => rows.length, getTotal: () => total, get: index => fields(rows[index]) },
    result: { set: (name, value) => { result[name] = value; order.push(name); } } };
  let error;
  try {
    vm.runInNewContext(`(function () {${script}\n})()`, { logic: {
      getParam: name => { assert.ok(Object.hasOwn(params, name)); return params[name]; },
    } }, { timeout: 1000 });
  } catch (failure) { error = failure; }
  if (!allowInputMutation) assert.equal(JSON.stringify(rows), snapshot, 'Input addon data changed');
  return { result: { ...result }, order, writes, error };
}

test('eight authoritative standalone/embedded models agree, preserve READ chains and contain only result writes', () => {
  for (const spec of RESOURCE_ADDON_COUNTERS) {
    const logic = json(spec.logicPath), entity = json(spec.entityPath);
    assert.deepEqual(entity.getAllPSDELogics.find(row => row.codeName === spec.name), logic);
    assert.equal(code(spec), resourceAddonCounterCode(spec));
    assert.ok(!/\.\s*(?:create|save|update|remove|reset|delete)\s*\(/i.test(code(spec)));
    assert.equal([...code(spec).matchAll(/\.set\s*\(/g)].length, 1);
    const dataset = logic.getPSDELogicNodes.find(row => row.logicNodeType === 'DEDATASET');
    assert.equal(dataset.getDstPSDEDataSet.id, 'cur_owner_sys');
    const filter = Object.fromEntries(logic.getPSDELogicNodes.find(row =>
      row.logicNodeType === 'PREPAREPARAM').getPSDELogicNodeParams.map(row =>
      [row.dstFieldName, row.srcValue ?? row.srcFieldName]));
    assert.equal(filter.owner_id, 'ID');
    assert.equal(filter.n_owner_type_eq, spec.entity);
    assert.equal(filter.size, '1000');
    assert.equal(filter.n_owner_subtype_eq ?? null, spec.subtype);
    const actions = entity.getAllPSDEActions.filter(row => row.getPSDELogic?.path === logic.dynaModelFilePath);
    assert.ok(actions.length > 0);
    assert.ok(actions.every(row => row.dataAccessAction === 'READ'));
    assert.equal(logic.getPSDELogicNodes.find(row => row.logicNodeType === 'END').getReturnParam.id, 'result');
  }
  const entity = json('plm/model/PSMODULES/Base/PSDATAENTITIES/addon.json');
  assert.equal(entity.getAllPSDEFields.find(row => row.codeName === 'is_enabled').defaultValue, '1');
  assert.deepEqual(entity.getAllPSDEDataSets.find(row => row.codeName === 'cur_owner_sys')
    .getPSDEDataQueries.map(row => row.id), ['predefine', 'cur_owner']);
  for (const engine of ['MYSQL5', 'POSTGRESQL']) {
    for (const query of ['predefine', 'cur_owner']) {
      const value = json(`plm/model/PSMODULES/Base/PSDATAENTITIES/addon/PSDEDATAQUERIES/${query}/PSDEDQCODES/${engine}.json`);
      assert.match(value.queryCode, /^SELECT/);
      assert.ok(value.getPSDEDataQueryCodeConds.some(row =>
        row.customCond.includes(query === 'predefine' ? 'IS NULL' : 'ctx.datacontext.owner_id')));
    }
  }
});

test('template defaults include enabled, disabled and missing values without any addon mutation or persistence', () => {
  for (const spec of RESOURCE_ADDON_COUNTERS) {
    for (const value of [1, '1', true, null, undefined]) {
      const sample = execute(spec, [addon(spec, 'enabled', value)]);
      assert.ifError(sample.error);
      assert.deepEqual(sample.result, { enabled: 0 });
      assert.deepEqual(sample.writes, []);
    }
    for (const value of [0, '0', false]) {
      const sample = execute(spec, [addon(spec, 'disabled', value)]);
      assert.ifError(sample.error);
      assert.deepEqual(sample.result, { disabled: -1 });
      assert.deepEqual(sample.writes, []);
    }
    const empty = execute(spec, []);
    assert.ifError(empty.error);
    assert.deepEqual(empty.result, {});
    assert.deepEqual(empty.writes, []);
  }
});

test('settings retain separate fetch/create/update contracts and enabled defaults without initialization in counters', () => {
  const addonEntity = json('plm/model/PSMODULES/Base/PSDATAENTITIES/addon.json');
  for (const [name, access] of [['Create', 'CREATE'], ['Update', 'UPDATE'], ['Save', 'CREATE']]) {
    const action = addonEntity.getAllPSDEActions.find(row => row.codeName === name);
    assert.equal(action.actionType, 'BUILTIN');
    assert.equal(action.dataAccessAction, access);
  }
  for (const entity of ['product', 'project', 'library', 'space']) {
    const view = json(`plm/model/PSSYSAPPS/plmweb/PSAPPDEVIEWS/addon_${entity}_setting_grid_view.json`);
    const grid = view.getPSControls.find(row => row.controlType === 'GRID');
    assert.equal(grid.getFetchPSControlAction.getPSAppDEMethod.id, 'fetch_default');
    const methods = grid.getPSControlHandler.getPSHandlerActions;
    assert.equal(methods.find(row => row.name === 'create').getPSAppDEMethod.id, 'create');
    assert.equal(methods.find(row => row.name === 'update').getPSAppDEMethod.id, 'update');
    assert.ok(view.getPSAppViewLogics.some(row => row.eventNames === 'onSaveSuccess'
      && row.scriptCode.includes(`srfdecodename: '${entity}'`)));
  }
});

test('explicit owner values win, stale configurations survive and new templates fill missing values only in memory', () => {
  for (const spec of RESOURCE_ADDON_COUNTERS) {
    const rows = [addon(spec, 'off', 1), addon(spec, 'off', 0, 'owned-resource'),
      addon(spec, 'on', 0), addon(spec, 'on', 1, 'owned-resource'),
      addon(spec, 'stale', 1, 'owned-resource'), addon(spec, 'new-default', 0)];
    for (const input of [rows, [...rows].reverse()]) {
      const first = execute(spec, input), second = execute(spec, input);
      assert.ifError(first.error);
      assert.deepEqual(first, second);
      assert.deepEqual(first.result, { 'new-default': -1, off: -1, on: 0, stale: 0 });
      assert.deepEqual(first.order, ['new-default', 'off', 'on', 'stale']);
      assert.deepEqual(first.writes, []);
    }
    const changedTemplate = rows.map(row => row.owner_id === null
      ? { ...row, is_enabled: row.is_enabled === 1 ? 0 : 1 } : row);
    const changed = execute(spec, changedTemplate);
    assert.ifError(changed.error);
    assert.equal(changed.result.off, -1);
    assert.equal(changed.result.on, 0);
    assert.equal(changed.result.stale, 0);
    const ownerOnly = execute(spec, [addon(spec, 'explicit-stale-off', 0, 'owned-resource')]);
    assert.deepEqual(ownerOnly.result, { 'explicit-stale-off': -1 });
    assert.deepEqual(ownerOnly.writes, []);
  }
});

test('unknown extensible text types, Unicode and prototype-looking names round-trip without normalization', () => {
  for (const spec of RESOURCE_ADDON_COUNTERS) {
    const types = ['unknown-addon', '组件😀e\u0301"\\', '__proto__', 'constructor', 'ToString'];
    const sample = execute(spec, types.map(type => addon(spec, type, 1)));
    assert.ifError(sample.error);
    assert.deepEqual(Object.keys(sample.result).sort(), types.sort());
    assert.ok(Object.values(sample.result).every(value => value === 0));
    assert.deepEqual(sample.writes, []);
  }
});

test('duplicate, malformed, foreign and incomplete inputs fail before producing counters and never write', () => {
  for (const spec of RESOURCE_ADDON_COUNTERS) {
    const malformed = [
      [addon(spec, 'same', 1), addon(spec, 'same', 1)],
      [addon(spec, 'same', 0, 'owned-resource'), addon(spec, 'same', 1, 'owned-resource')],
      [addon(spec, '', 1)], [addon(spec, ' padded', 1)], [addon(spec, 'x\n', 1)],
      [addon(spec, 'x'.repeat(101), 1)], [addon(spec, 10, 1)],
      [addon(spec, 'bad-enabled', 'false')], [addon(spec, 'bad-enabled', 2)],
      [addon(spec, 'foreign', 1, 'foreign-resource')],
      [addon(spec, 'foreign', 1, null, { owner_type: 'foreign' })],
      [addon(spec, 'foreign', 1, null, { owner_subtype: spec.subtype === null ? 'foreign' : 'other' })],
    ];
    for (const rows of malformed) {
      const result = execute(spec, [addon(spec, 'valid-first', 1), ...rows]);
      assert.match(String(result.error), /ADDON_COUNTER_/);
      assert.deepEqual(result.result, {});
      assert.deepEqual(result.writes, []);
    }
    const truncated = execute(spec, [addon(spec, 'valid-first', 1)], { total: 1001 });
    assert.match(String(truncated.error), /INCOMPLETE_DATASET/);
    assert.deepEqual(truncated.result, {});
    assert.deepEqual(truncated.writes, []);
    assert.match(String(execute(spec, [], { owner: null }).error), /OWNER_REQUIRED/);
  }
});

test('original model JS negative controls attempt entity mutation, creates and stale-owner removes', () => {
  for (const spec of RESOURCE_ADDON_COUNTERS) {
    const script = original(spec);
    const mutation = execute(spec, [addon(spec, 'template', 1)], { script });
    assert.match(String(mutation.error), /DENIED_set/);
    const create = execute(spec, [addon(spec, 'template', 0)], { script, allowInputMutation: true });
    assert.match(String(create.error), /DENIED_create/);
    const remove = execute(spec, [addon(spec, 'stale', 0, 'owned-resource')], { script });
    assert.match(String(remove.error), /DENIED_remove/);
  }
});

test('original negative controls remain pinned when the Git HEAD fixture contains repaired scripts', () => {
  for (const spec of RESOURCE_ADDON_COUNTERS) {
    const pinnedScript = original(spec), repairedBytes = fs.readFileSync(join(workspace, spec.logicPath));
    assert.notEqual(sha(code(spec)), ORIGINAL_ADDON_COUNTER_SHA256);
    const pinnedBytes = Buffer.from(JSON.stringify({ getPSDELogicNodes: [
      { codeName: 'RAWSFCODE1', code: pinnedScript },
    ] }));
    const path = spec.logicPath.slice(4), reads = [];
    const fixtureGit = (command, args) => {
      assert.equal(command, 'git');
      assert.equal(args.at(-2), 'show');
      const object = args.at(-1);
      reads.push(object);
      if (object === `HEAD:${path}`) return repairedBytes;
      assert.equal(object, `${originalPlmCommit}:${path}`);
      return pinnedBytes;
    };
    assert.equal(original(spec, fixtureGit), pinnedScript);
    assert.deepEqual(reads, [`${originalPlmCommit}:${path}`]);
    const sample = execute(spec, [addon(spec, 'template', 1)], {
      script: original(spec, fixtureGit),
    });
    assert.match(String(sample.error), /DENIED_set/);
  }
});

test('canonical repair is idempotent and exact string-token patches preserve unrelated bytes', () => {
  const plan = planResourceAddonReadCounterRepair({ workspace });
  assert.equal(plan.length, 13);
  assert.ok(plan.every(row => row.changes.length === 0 && row.before === row.after));
  const text = '{ "dirty" : [ "中文😀", {"code":"unrelated"} ],\r\n  "node" : {"code" : "old"}, "tail":1 }';
  assert.equal(patchResourceCounterText(text, [{ path: ['node', 'code'], previous: 'old', code: 'new\nscript' }]),
    text.replace('"old"', JSON.stringify('new\nscript')));
  assert.throws(() => patchResourceCounterText('{"code":"first","code":"second"}', []), /Duplicate/);
  assert.throws(() => patchResourceCounterText(text,
    [{ path: ['node', 'code'], previous: 'different', code: 'new' }]));
});

const nativeProbe = String.raw`
import groovy.json.JsonOutput
import groovy.json.JsonSlurper
import java.lang.reflect.InvocationHandler
import java.lang.reflect.Proxy
import net.ibizsys.central.SystemRuntime
import net.ibizsys.central.dataentity.IDataEntityRuntime
import net.ibizsys.central.dataentity.logic.*
import net.ibizsys.central.util.EntityDTO
import net.ibizsys.central.util.script.ISystemRTScriptContext
import net.ibizsys.model.PSModelServiceImpl
import net.ibizsys.model.dataentity.logic.IPSDELogic
import net.ibizsys.model.dataentity.logic.IPSDELogicNode
import cn.ibizlab.plm.prodmgmt.product.logic.ProductAddonAuthority

class DenyAddonFields {
    Map values
    List attempts
    Object get(String name) { values[name.toLowerCase()] }
    void set(String name, Object value) { attempts.add('set'); throw new IllegalStateException('DENIED_set') }
    void reset(String name) { attempts.add('reset'); throw new IllegalStateException('DENIED_reset') }
    void create() { attempts.add('create'); throw new IllegalStateException('DENIED_create') }
    void update() { attempts.add('update'); throw new IllegalStateException('DENIED_update') }
    void save() { attempts.add('save'); throw new IllegalStateException('DENIED_save') }
    void remove() { attempts.add('remove'); throw new IllegalStateException('DENIED_remove') }
}
class DenyAddonPage {
    List rows
    int getLength() { rows.size() }
    long getTotal() { rows.size() }
    Object get(int index) { rows[index] }
}
class AddonCounterProbeSystem extends SystemRuntime {
    void log(int level, String category, String info, Object value) {}
}
class AddonCounterDispatcher extends ProductAddonAuthority {
    Map params
    IDataEntityRuntime entity
    ISystemRTScriptContext scriptContext
    List trace = []
    String getName() { 'owned-addon-counter-source-probe' }
    IDataEntityRuntime getDataEntityRuntime() { entity }
    IDELogicParamRuntime getDELogicParamRuntime(String name, boolean optional) {
        assert params.containsKey(name)
        [getScriptObject: { session -> params[name] },
         getParamObject: { session -> params[name] }] as IDELogicParamRuntime
    }
    protected IDELogicNodeRuntime getDELogicNodeRuntime(IPSDELogicNode node) {
        if (node.codeName == 'END1') {
            return [execute: { context, session, actual ->
                trace.add(actual.codeName)
                new DELogicEndNodeRuntime().execute(context, session, actual)
            }] as IDELogicNodeRuntime
        }
        assert node.codeName == 'RAWSFCODE1'
        return [execute: { context, session, actual ->
            trace.add(actual.codeName)
            def runtime = new DELogicScriptNodeRuntime()
            runtime.init(scriptContext, [getName: { -> 'RAWSFCODE1' }] as IDELogicNodeRuntime,
                'JavaScript', actual.code, IDELogicScriptNodeRuntime.MODE_CODE)
            runtime.execute(context, session, actual)
        }] as IDELogicNodeRuntime
    }
    void dispatch(IDELogicSession session, IPSDELogicNode node) { onExecutePSDELogicNode(session, node) }
}
def loggerFactory = org.slf4j.LoggerFactory.getILoggerFactory()
if (loggerFactory instanceof ch.qos.logback.classic.LoggerContext) {
    loggerFactory.getLogger(org.slf4j.Logger.ROOT_LOGGER_NAME).setLevel(ch.qos.logback.classic.Level.OFF)
}
def input = new JsonSlurper().parse(System.in)
def models = new PSModelServiceImpl()
models.setPSModelFolderPath(args[0])
def system = new AddonCounterProbeSystem()
def entity = Proxy.newProxyInstance(this.class.classLoader, [IDataEntityRuntime] as Class[],
    { proxy, method, arguments ->
        switch (method.name) {
            case 'getName': return 'owned-addon-source'
            case 'getLogicName': return 'owned-addon-source'
            case 'getSystemRuntime': return system
            case 'toString': return 'owned-addon-source'
            default: throw new AssertionError('Unexpected data dependency ' + method.name)
        }
    } as InvocationHandler)
def scriptContext = [getSystemRuntime: { -> system }] as ISystemRTScriptContext
def results = []
input.specs.each { spec ->
    def flow = models.getPSModelObject(null, IPSDELogic.class, spec.modelPath)
    def raw = flow.PSDELogicNodes.find { it.codeName == 'RAWSFCODE1' }
    ['enabled-default', 'disabled-default', 'missing-enabled-default', 'owner-priority', 'empty', 'duplicate', 'old-negative'].each { sample ->
        def values = []
        def make = { type, flag, owner ->
            [addon_type: type, is_enabled: flag, owner_id: owner, owner_type: spec.entity, owner_subtype: spec.subtype]
        }
        if (sample == 'enabled-default' || sample == 'old-negative') values = [make('alpha', 1, null)]
        if (sample == 'disabled-default') values = [make('alpha', 0, null)]
        if (sample == 'missing-enabled-default') values = [make('alpha', null, null)]
        if (sample == 'owner-priority') values = [make('组件😀', 1, null), make('组件😀', 0, 'owned-resource'), make('stale', 1, 'owned-resource')]
        if (sample == 'duplicate') values = [make('alpha', 1, null), make('alpha', 0, null)]
        def attempts = []
        def before = JsonOutput.toJson(values)
        def fields = new DenyAddonFields(values: [id:'owned-resource'], attempts:attempts)
        def result = new EntityDTO()
        def page = new DenyAddonPage(rows: values.collect { new DenyAddonFields(values: it, attempts: attempts) })
        def probe = new AddonCounterDispatcher(params: [Default: fields, addons: page, result: result],
            entity: entity, scriptContext: scriptContext)
        def state = [next:null, lastReturn:null, result:null]
        def session = [getDELogicRuntime:{ -> probe },
            getNext:{ -> state.next }, setNext:{ value -> state.next=value },
            getLastReturn:{ -> state.lastReturn }, setLastReturn:{ value -> state.lastReturn=value },
            getResult:{ -> state.result }, setResult:{ value -> state.result=value },
            debugEnterNode:{ runtime, node -> }, debugExitNode:{ runtime,node -> },
            debugEnterLink:{ runtime,node,link -> }
        ] as IDELogicSession
        def failure = null
        def oldCode = raw.objectNode.get('code').asText()
        if (sample == 'old-negative') raw.objectNode.put('code', input.oldCode)
        DELogicSession.setCurrent(session)
        try { probe.dispatch(session, raw) } catch (Throwable actual) { failure=actual }
        finally {
            DELogicSession.setCurrent(null)
            raw.objectNode.put('code', oldCode)
        }
        assert JsonOutput.toJson(values) == before
        results.add([logic:spec.name, sample:sample, completed:failure==null,
            writes:attempts, result:result.any() ?: [:], trace:probe.trace,
            endReturnedResult:state.result?.is(result) ?: false])
    }
}
def status = new File('/proc/self/status').text
def rss = (status =~ /(?m)^VmHWM:\s+(\d+) kB$/)
println JsonOutput.toJson([results:results, maxHeapBytes:Runtime.runtime.maxMemory(),
    peakRssKiB:rss.find()?rss.group(1).toLong():null,
    dispatcherSource:ProductAddonAuthority.protectionDomain.codeSource.location.toString(),
    scriptRuntimeSource:DELogicScriptNodeRuntime.protectionDomain.codeSource.location.toString(),
    nashornSource:org.openjdk.nashorn.api.scripting.NashornScriptEngineFactory.protectionDomain.codeSource.location.toString(),
    databaseExecuted:false, sharedHttpExecuted:false])
`;

test('real model loader, generated dispatcher, Nashorn script runtime and END run the current model with write-denying entities', () => {
  const modelPaths = [...new Set(RESOURCE_ADDON_COUNTERS.flatMap(spec => [spec.logicPath, spec.entityPath]))];
  const sourceInputs = [...modelPaths, 'scripts/repair-resource-addon-read-counters.mjs',
    'scripts/tests/resource-addon-read-counters.test.mjs',
    'plm/backend/plm-core/src/main/groovy/cn/ibizlab/plm/prodmgmt/product/logic/ProductAddonAuthority.groovy']
    .map(path => ({ path, sha256: sha(fs.readFileSync(join(workspace, path))) }));
  const receiptPath = '.artifacts/plm-publication-provider-candidate-20261123-r4/report.private.json';
  const receipt = fs.readFileSync(join(workspace, receiptPath));
  assert.equal(sha(receipt), '57b4be760a3f0ec4e90d14fa851bee318ad337206b65fe5df74fa2fbabe65b24');
  const provider = JSON.parse(receipt);
  const verify = () => {
    for (const dependency of provider.dependencies) assert.equal(sha(fs.readFileSync(dependency.file)), dependency.sha256);
  };
  verify();
  const samples = RESOURCE_ADDON_COUNTERS.map(spec => ({
    name: spec.name, entity: spec.entity, subtype: spec.subtype, modelPath: spec.logicPath.slice('plm/model/'.length),
  }));
  const result = spawnSync(provider.compilation.command.executable, [
    '-Xmx384m', '-XX:MaxMetaspaceSize=128m', '-XX:ReservedCodeCacheSize=64m', '-XX:ActiveProcessorCount=2',
    '-Dgroovy.grape.enable=false', '-cp', provider.dependencies.map(row => row.file).join(':'),
    'groovy.ui.GroovyMain', '-e', nativeProbe, join(workspace, 'plm/model'),
  ], { input: JSON.stringify({ specs: samples, oldCode: original(RESOURCE_ADDON_COUNTERS[0]) }),
    encoding: 'utf8', timeout: 60000, maxBuffer: 4 * 1024 ** 2 });
  assert.equal(result.error, undefined);
  assert.equal(result.signal, null);
  assert.equal(result.status, 0, result.stderr);
  const evidence = JSON.parse(result.stdout.trim().split('\n').at(-1));
  assert.equal(evidence.results.length, RESOURCE_ADDON_COUNTERS.length * 7);
  for (const row of evidence.results) {
    if (row.sample === 'old-negative') {
      assert.equal(row.completed, false);
      assert.deepEqual(row.writes, ['set']);
    } else if (row.sample === 'duplicate') {
      assert.equal(row.completed, false);
      assert.deepEqual(row.writes, []);
      assert.deepEqual(row.result, {});
    } else {
      assert.equal(row.completed, true, `${row.logic}:${row.sample}`);
      assert.deepEqual(row.writes, []);
      assert.deepEqual(row.trace, ['RAWSFCODE1', 'END1']);
      assert.equal(row.endReturnedResult, true);
      if (row.sample === 'enabled-default' || row.sample === 'missing-enabled-default') assert.deepEqual(row.result, { alpha: 0 });
      if (row.sample === 'disabled-default') assert.deepEqual(row.result, { alpha: -1 });
      if (row.sample === 'owner-priority') assert.deepEqual(row.result, { '组件😀': -1, stale: 0 });
    }
  }
  assert.ok(evidence.maxHeapBytes <= 384 * 1024 ** 2);
  assert.ok(evidence.peakRssKiB < 512 * 1024);
  assert.ok(evidence.dispatcherSource.endsWith('/plm-core-v1.0.2.jar'));
  assert.ok(evidence.nashornSource.endsWith('/nashorn-core-15.6.jar'));
  verify();
  for (const item of sourceInputs) assert.equal(sha(fs.readFileSync(join(workspace, item.path))), item.sha256,
    'Current model/probe source changed during native execution');
  console.log(JSON.stringify({ contract: 'resource-addon-counter-owned-native-evidence-v1',
    samples: evidence.results.length, modelLogics: samples.length,
    zeroWriteCurrentSamples: evidence.results.filter(row => row.sample !== 'old-negative').length,
    oldWriteNegativeControls: evidence.results.filter(row => row.sample === 'old-negative').length,
    nativePeakRssKiB: evidence.peakRssKiB, nodePeakRssKiB: process.resourceUsage().maxRSS,
    receiptSha256: sha(receipt), dependencyFingerprint: sha(JSON.stringify(provider.dependencies.map(({ sha256, entry }) => ({ entry, sha256 })))),
    sourceInputsFingerprint: sha(JSON.stringify(sourceInputs)),
    originalPlmCommit, originalScriptSha256: ORIGINAL_ADDON_COUNTER_SHA256,
    nativeEvidenceSha256: sha(JSON.stringify(evidence)), sharedLoadedModelParity: false }));
});
