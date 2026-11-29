#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const artifacts = path.join(workspace, '.artifacts');
const source = 'ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/' +
  'net/ibizsys/central/cloud/core/codelist/OperatorCodeListRuntime.java';
const receiptPath = '.artifacts/mapped-get-missing-key-20261129-r3/report.private.json';
const receiptSha256 = '15c630c85f13bdbb161dd5cdecbad97d8f0dfe4ce7f0523f4ca19ea9e46cbff4';
const hash = value => createHash('sha256').update(value).digest('hex');
const sourcePaths = [
  source, 'scripts/inspect-operator-scope-runtime.mjs', 'scripts/tests/operator-scope-runtime.test.mjs',
  'plm/model/PSCODELISTS/SysOperator.json',
  'ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/codelist/CloudCodeListRuntime.java',
  'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/runtime/codelist/CodeListRuntimeBase.java',
];

const probe = String.raw`
import groovy.json.JsonOutput
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import net.ibizsys.runtime.ISystemRuntime
import net.ibizsys.model.PSModelServiceImpl
import net.ibizsys.model.codelist.IPSCodeList
import net.ibizsys.central.cloud.core.codelist.OperatorCodeListRuntime
import net.ibizsys.central.cloud.core.security.EmployeeContext
import net.ibizsys.central.cloud.core.sysutil.ISysConfUtilRuntime
import net.ibizsys.central.cloud.core.util.domain.CodeItem
import net.ibizsys.central.cloud.core.util.domain.CodeList
import net.ibizsys.central.cloud.core.util.domain.Employee

class ScopedOperatorProbe extends OperatorCodeListRuntime {
  ISystemRuntime ownedSystem
  IPSCodeList ownedModel
  ISystemRuntime getSystemRuntime() { ownedSystem }
  IPSCodeList getPSCodeList() { ownedModel }
}
def models = new PSModelServiceImpl()
models.setPSModelFolderPath(args[0])
def model = models.getPSModelObject(null, IPSCodeList.class, 'PSCODELISTS/SysOperator.json')
assert model.predefinedType == 'OPERATOR'
assert model.enableCache
def key = { -> def context = EmployeeContext.getCurrentMust(); [context.tenant, context.orgid] }
def data = [
  (['tenant-a', 'org-a']): [[value:'same-person-key', text:'Alice 中文🙂 e\u0301'], [value:'only-a', text:'Only A']],
  (['tenant-a', 'org-b']): [[value:'same-person-key', text:'Bob'], [value:'only-b', text:'Only B']],
  (['tenant-b', 'org-a']): [[value:'same-person-key', text:'Carol'], [value:'only-c', text:'Only C']]
]
def reads = []
boolean unavailable = false
def conf = [getCodeList: { String code, boolean optional ->
  assert code == 'SysOperator'
  def scope = key()
  synchronized (reads) { reads.add(scope) }
  if (unavailable) throw new IllegalStateException('owned upstream unavailable')
  assert data.containsKey(scope): 'Unexpected directory scope'
  def list = new CodeList()
  list.setCode(code)
  list.setItems(data[scope].collect { item ->
    def result = new CodeItem()
    result.setValue(item.value)
    result.setText(item.text)
    result
  })
  list
}] as ISysConfUtilRuntime
def system = [getSysUtilRuntime:{ Class type, boolean optional ->
    assert type == ISysConfUtilRuntime
    conf
  }, getPSSystemService:{ -> models }, getName:{ -> 'owned-operator-scope' }] as ISystemRuntime
def fresh = { -> new ScopedOperatorProbe(ownedSystem:system, ownedModel:model) }
def context = { String tenant, String org ->
  def employee = new Employee()
  employee.setSrfdcid(tenant)
  employee.setOrgId(org)
  employee.setUserId('synthetic-session-person')
  employee.setPersonName('Synthetic session')
  new EmployeeContext(employee, null, 'synthetic-system')
}
def setScope = { String tenant, String org ->
  EmployeeContext.setCurrentDisabled(false)
  EmployeeContext.setCurrent(context(tenant, org))
}
def capture = { Closure action ->
  try { [completed:true, value:action()] }
  catch (Throwable failure) { [completed:false, exception:failure.class.name, message:failure.message] }
}
def rows = []
try {
  def runtime = fresh()
  setScope('tenant-a', 'org-a')
  assert runtime.getText('same-person-key') == data[['tenant-a','org-a']][0].text
  setScope('tenant-a', 'org-b')
  rows.add([id:'same-tenant-org-switch', actual:runtime.getText('same-person-key'), expected:'Bob'])
  rows.add([id:'foreign-item-try', actual:runtime.getPSCodeItem('only-a', true)?.value, expected:null])
  rows.add([id:'org-list', actual:runtime.getPSCodeItems()*.value.sort(), expected:['only-b','same-person-key']])
  setScope('tenant-b', 'org-a')
  rows.add([id:'tenant-switch', actual:runtime.getText('same-person-key'), expected:'Carol'])
  setScope('tenant-a', 'org-a')
  rows.add([id:'return-original-scope', actual:runtime.getText('same-person-key'),
    expected:data[['tenant-a','org-a']][0].text])
  def beforeRefresh = reads.size()
  data[['tenant-a','org-a']].add([value:'new-person', text:'New 中文🙂 e\u0301'])
  rows.add([id:'new-person-refresh', actual:runtime.getText('new-person'), expected:'New 中文🙂 e\u0301'])
  rows.add([id:'single-refresh', actual:reads.size() - beforeRefresh, expected:1])
  data[['tenant-a','org-a']][0].text = 'Renamed 中文🙂'
  runtime.reset()
  rows.add([id:'explicit-reset', actual:runtime.getText('same-person-key'), expected:'Renamed 中文🙂'])
  for (sample in [[id:'empty-tenant', tenant:'', org:'org-a'],
                  [id:'null-tenant', tenant:null, org:'org-a'],
                  [id:'empty-org', tenant:'tenant-a', org:''],
                  [id:'null-org', tenant:'tenant-a', org:null]]) {
    def guarded = fresh()
    setScope('tenant-a', 'org-a')
    guarded.getText('same-person-key')
    setScope(sample.tenant, sample.org)
    def result = capture { -> guarded.getPSCodeItem('same-person-key', true)?.text }
    rows.add([id:sample.id, actual:result.completed, expected:false])
  }
  def anonymous = fresh()
  setScope('tenant-a','org-a')
  anonymous.getText('same-person-key')
  EmployeeContext.setCurrent(null)
  EmployeeContext.setCurrentDisabled(true)
  rows.add([id:'absent-context', actual:capture { -> anonymous.getPSCodeItems() }.completed, expected:false])
  EmployeeContext.setCurrentDisabled(false)
  setScope('tenant-a','org-a')
  def sourceFailure = fresh()
  unavailable = true
  def failed = capture { -> sourceFailure.getText('same-person-key') }
  unavailable = false
  rows.add([id:'upstream-error-preserved', actual:!failed.completed &&
    failed.message.contains('owned upstream unavailable'), expected:true])
  def concurrent = fresh()
  def primed = new CountDownLatch(1)
  def switched = new CountDownLatch(1)
  def results = Collections.synchronizedMap([:])
  def threadA = Thread.start {
    try {
      setScope('tenant-a','org-a')
      concurrent.getText('same-person-key')
      primed.countDown()
      assert switched.await(5, TimeUnit.SECONDS)
      results.a = concurrent.getText('same-person-key')
    } catch (Throwable e) { results.aError = e.class.name }
    finally { primed.countDown(); EmployeeContext.setCurrent(null) }
  }
  def threadB = Thread.start {
    try {
      assert primed.await(5, TimeUnit.SECONDS)
      setScope('tenant-a','org-b')
      results.b = concurrent.getText('same-person-key')
    } catch (Throwable e) { results.bError = e.class.name }
    finally { switched.countDown(); EmployeeContext.setCurrent(null) }
  }
  threadA.join(10000)
  threadB.join(10000)
  assert !threadA.alive && !threadB.alive
  rows.add([id:'interleaved-thread-b', actual:results.b, expected:'Bob'])
  rows.add([id:'interleaved-thread-a', actual:results.a, expected:'Renamed 中文🙂'])
  assert !results.aError && !results.bError
} finally {
  EmployeeContext.setCurrentDisabled(false)
  EmployeeContext.setCurrent(null)
}
println JsonOutput.toJson([rows:rows,
  operatorOrigin:OperatorCodeListRuntime.protectionDomain.codeSource.location.toString(),
  baseOrigin:net.ibizsys.central.cloud.core.codelist.CloudCodeListRuntime.protectionDomain.codeSource.location.toString(),
  employeeOrigin:EmployeeContext.protectionDomain.codeSource.location.toString(),
  actualFrameworkCache:true, currentContextSource:'native EmployeeContext with synthetic identities',
  directorySource:'controlled SysConf boundary, not a real employee directory',
  databaseExecuted:false, HTTPExecuted:false, sharedRuntimeModified:false])
`;

export function inspectOperatorScope({ output }) {
  const directory = path.resolve(output);
  assert.equal(fs.realpathSync(path.dirname(directory)), artifacts);
  assert.match(path.basename(directory), /^operator-scope-runtime-[a-zA-Z0-9-]+$/);
  assert.equal(fs.existsSync(directory), false, 'Retain old probe receipts');
  fs.mkdirSync(directory, { mode: 0o700 });
  const report = { contract: 'native-operator-cache-scope-v1', status: 'FAILED', output: directory,
    sourceBindings: [], commands: [], sharedRuntimeModified: false, businessAcceptance: false };
  const write = (relative, bytes) => {
    const filename = path.join(directory, relative);
    fs.mkdirSync(path.dirname(filename), { recursive: true, mode: 0o700 });
    fs.writeFileSync(filename, bytes, { mode: 0o600, flag: 'wx' });
    return { path: filename, sha256: hash(bytes), bytes: Buffer.byteLength(bytes) };
  };
  let failure;
  try {
    for (const relative of sourcePaths) {
      const filename = path.join(workspace, relative);
      assert.equal(fs.realpathSync(filename), filename);
      const bytes = fs.readFileSync(filename);
      report.sourceBindings.push({ path: relative, sha256: hash(bytes),
        snapshot: write(`source/${relative}`, bytes).path });
    }
    const receiptBytes = fs.readFileSync(path.join(workspace, receiptPath));
    assert.equal(hash(receiptBytes), receiptSha256);
    const receipt = JSON.parse(receiptBytes);
    assert.equal(receipt.status, 'PASS-NATIVE-MAPPED-MISSING-KEY-AND-BOUNDED-DENIAL');
    assert.equal(receipt.provider.dependencySource, 'exact-provider-classpath-index');
    assert.equal(receipt.dependencies.length, 488);
    const dependencies = receipt.dependencies;
    report.dependencyBasis = { path: receiptPath, sha256: receiptSha256, provider: receipt.provider };
    const verify = () => {
      assert.equal(hash(fs.readFileSync(path.join(workspace, receiptPath))), receiptSha256);
      assert.equal(hash(fs.readFileSync(path.join(workspace, receipt.provider.path))), receipt.provider.sha256);
      for (const row of dependencies) assert.equal(hash(fs.readFileSync(row.file)), row.sha256);
      for (const row of receipt.toolchain) assert.equal(hash(fs.readFileSync(row.file)), row.sha256);
      for (const binding of report.sourceBindings) {
        assert.equal(hash(fs.readFileSync(path.join(workspace, binding.path))), binding.sha256);
        assert.equal(hash(fs.readFileSync(binding.snapshot)), binding.sha256);
      }
    };
    verify();
    const java = receipt.toolchain.find(row => path.basename(row.file) === 'java').file;
    const javac = path.join(path.dirname(java), 'javac');
    report.toolchain = receipt.toolchain;
    const classpath = dependencies.map(row => row.file).join(path.delimiter);
    const script = write('probe.groovy', probe);
    const run = (phase, executable, args) => {
      const result = spawnSync(executable, args, { cwd: workspace, encoding: 'utf8',
        timeout: 30000, maxBuffer: 4 * 1024 * 1024 });
      report.commands.push({ phase, executable, args, status: result.status,
        signal: result.signal, stdout: write(`${phase}.stdout.private.log`, result.stdout ?? ''),
        stderr: write(`${phase}.stderr.private.log`, result.stderr ?? '') });
      assert.equal(result.error, undefined, result.error?.message);
      assert.equal(result.status, 0, `${phase}: native compilation/execution failed`);
      assert.equal(result.signal, null);
      return result.stdout;
    };
    const execute = (phase, cp) => JSON.parse(run(phase, java, [
      '-Xmx256m', '-XX:ActiveProcessorCount=2', '-Dgroovy.grape.enable=false',
      '-cp', cp, 'groovy.ui.GroovyMain', script.path, path.join(workspace, 'plm/model'),
    ]).trim().split('\n').at(-1));
    report.old = execute('sealed-old', classpath);
    assert.ok(dependencies.some(row =>
      path.resolve(row.file) === path.resolve(fileURLToPath(report.old.operatorOrigin))));
    const classes = path.join(directory, 'classes');
    fs.mkdirSync(classes, { mode: 0o700 });
    const emptySourcepath = path.join(directory, 'empty-sourcepath');
    fs.mkdirSync(emptySourcepath, { mode: 0o700 });
    run('compile-current', javac, ['--release', '11', '-encoding', 'UTF-8', '-proc:none',
      '-implicit:none', '-sourcepath', emptySourcepath,
      '-cp', classpath, '-d', classes, path.join(workspace, source)]);
    report.current = execute('compiled-current', [classes, classpath].join(path.delimiter));
    assert.equal(path.resolve(fileURLToPath(report.current.operatorOrigin)), classes);
    assert.equal(report.current.baseOrigin, report.old.baseOrigin);
    assert.equal(report.current.employeeOrigin, report.old.employeeOrigin);
    const classFile = path.join(classes,
      'net/ibizsys/central/cloud/core/codelist/OperatorCodeListRuntime.class');
    report.compiledClass = { path: classFile, sha256: hash(fs.readFileSync(classFile)) };
    verify();
    assert.equal(hash(fs.readFileSync(script.path)), script.sha256);
    report.status = report.current.rows.every(row => JSON.stringify(row.actual) === JSON.stringify(row.expected))
      ? 'PASS-SOURCE-CACHE-SCOPE-NOT-REAL-DIRECTORY-ACCEPTANCE'
      : 'FAILED-CURRENT-CACHE-SCOPE';
  } catch (error) {
    failure = error;
    report.failure = { name: error.name, message: String(error.message) };
  } finally {
    write('report.private.json', `${JSON.stringify(report, null, 2)}\n`);
  }
  if (failure) throw Object.assign(failure, { privateReport: path.join(directory, 'report.private.json') });
  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  assert.equal(process.argv.length, 3);
  const report = inspectOperatorScope({ output: process.argv[2] });
  console.log(JSON.stringify({ status: report.status, cases: report.current.rows.length,
    failedCases: report.current.rows.filter(row => JSON.stringify(row.actual) !== JSON.stringify(row.expected))
      .map(row => row.id), sharedRuntimeModified: false }));
  if (report.status !== 'PASS-SOURCE-CACHE-SCOPE-NOT-REAL-DIRECTORY-ACCEPTANCE') process.exitCode = 1;
}
