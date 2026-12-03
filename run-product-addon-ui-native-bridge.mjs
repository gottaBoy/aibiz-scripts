#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import vm from 'node:vm';
import * as ui from './prepare-product-addon-settings-ui.mjs';
import { PRODUCT_ADDON_INITIALIZATION_CODE, PRODUCT_ADDON_INIT_PATHS } from './prepare-resource-addon-settings-initialization.mjs';

const workspace = resolve(import.meta.dirname, '..');
const requireLocal = createRequire(join(workspace, 'plm-web/package.json'));
const ts = requireLocal('typescript');
const sha = value => createHash('sha256').update(value).digest('hex');
const read = path => fs.readFileSync(join(workspace, path), 'utf8');
const json = path => JSON.parse(read(path));
const uiFixturePath = 'scripts/tests/product-addon-settings-ui.test.mjs';
const nativeFixturePath = 'scripts/tests/resource-addon-settings-initialization.test.mjs';
const uiFixtureSha = 'c4ff6dcf4037855d53ec362f9b038892ab7c3a5420899ed58cfde6f70e4d56ba';
const nativeFixtureSha = 'e4c7c663410903bee5f04b83cec7e7f3e28d38b71800aee32aa3e3bf872b5a44';
const providerPath = '.artifacts/plm-publication-provider-candidate-20261123-r4/report.private.json';
const providerSha = '57b4be760a3f0ec4e90d14fa851bee318ad337206b65fe5df74fa2fbabe65b24';

function sourceFile(path, expected) {
  const text = read(path);
  assert.equal(sha(text), expected, `Frozen fixture changed: ${path}`);
  const parsed = ts.createSourceFile(path, text, ts.ScriptTarget.ES2022, true, ts.ScriptKind.JS);
  assert.equal(parsed.parseDiagnostics.length, 0);
  return { text, parsed };
}
export function extractFrozenBridgeOrigins() {
  const front = sourceFile(uiFixturePath, uiFixtureSha);
  const functions = ['loadTs', 'fragment', 'actionHarness', 'authorityHarness'];
  const selected = functions.map(name => {
    const declarations = front.parsed.statements.filter(node => ts.isFunctionDeclaration(node) && node.name?.text === name);
    assert.equal(declarations.length, 1, `Ambiguous fixture function ${name}`);
    return { name, text: declarations[0].getText(front.parsed) };
  });
  const variables = front.parsed.statements.flatMap(statement => ts.isVariableStatement(statement)
    ? statement.declarationList.declarations.map(declaration => ({ statement, declaration })) : []);
  const published = variables.filter(row => row.declaration.name.getText(front.parsed) === 'publishedAction');
  assert.equal(published.length, 1);
  selected.push({ name: 'publishedAction', text: published[0].statement.getText(front.parsed) });
  const native = sourceFile(nativeFixturePath, nativeFixtureSha);
  const declarations = native.parsed.statements.flatMap(statement => ts.isVariableStatement(statement)
    ? [...statement.declarationList.declarations] : []);
  const probes = declarations.filter(declaration => declaration.name.getText(native.parsed) === 'nativeProbe');
  assert.equal(probes.length, 1);
  const expression = probes[0].initializer;
  assert.ok(ts.isTaggedTemplateExpression(expression));
  assert.equal(expression.tag.getText(native.parsed), 'String.raw');
  assert.ok(ts.isNoSubstitutionTemplateLiteral(expression.template));
  const raw = expression.template.getText(native.parsed);
  assert.ok(raw.startsWith('`') && raw.endsWith('`'));
  const nativeProbe = raw.slice(1, -1);
  return {
    selected, nativeProbe,
    manifest: {
      uiFixture: { path: uiFixturePath, sha256: uiFixtureSha },
      selectedDeclarations: selected.map(({ name, text }) => ({ name, sha256: sha(text) })),
      nativeFixture: { path: nativeFixturePath, sha256: nativeFixtureSha, binding: 'nativeProbe',
        extraction: 'TypeScript AST String.raw no-substitution template; complete body retained',
        probeSha256: sha(nativeProbe), bytes: Buffer.byteLength(nativeProbe) },
    },
  };
}

export function loadFrozenUiHarness(origins = extractFrozenBridgeOrigins(), observed = new Map()) {
  const trackedRead = path => {
    const text = read(path); observed.set(path, sha(text)); return text;
  };
  const context = vm.createContext({
    assert, requireLocal, ts, read: trackedRead, json: path => JSON.parse(trackedRead(path)),
    sha, plain: value => JSON.parse(JSON.stringify(value)), transpiled: new Map(), vm,
    runtime: 'ibiz-app-hub/packages/runtime/src', actionId: 'initialize_addon_settings@product',
    PRODUCT_ADDON_UI_PATHS: ui.PRODUCT_ADDON_UI_PATHS, PRODUCT_ADDON_UI_SCRIPT: ui.PRODUCT_ADDON_UI_SCRIPT,
    PRODUCT_ADDON_UI_LABELS: ui.PRODUCT_ADDON_UI_LABELS,
    publishedProductAddonUiEntries: ui.publishedProductAddonUiEntries,
    console, Error, Object, Array, Map, Set, structuredClone,
  });
  // Selected declarations are copied whole from the pinned test AST; no body is rewritten.
  new vm.Script(`${origins.selected.map(row => row.text).join('\n')}\n` +
    'globalThis.bridgeHarness = { actionHarness, authorityHarness };',
  { filename: uiFixturePath }).runInContext(context, { timeout: 1000 });
  return context.bridgeHarness;
}

// This readable postlude follows the COMPLETE unchanged reviewed native probe.
// It uses a private FIFO only for controlled process transport, never a servlet.
export const UI_NATIVE_BRIDGE_POSTLUDE = String.raw`
assert args.length == 2
store.templates=[alpha:template('alpha',1),beta:template('beta',0),unicode:template('组件😀e\u0301',null)]
jdbc.update('delete from addon')
store.failAt=0
store.duplicateTemplates=false
def bridgeReplies=0
def bridgeRespond={ Map value -> println JsonOutput.toJson([bridge:true]+value); System.out.flush() }
def bridgeSnapshot={ ->
    def physical=rows()
    def query=new NativeAddonInput()
    query.eq('owner_type','product').eq('owner_id','owned-product').limit(1001).count(true)
    def page=store.fetchDataSet('Default',null,[query] as Object[])
    def dataset=page.content.collect { row ->
        [id:row.get('id'),type:row.get('addon_type'),owner:row.get('owner_id'),enabled:row.get('is_enabled')]
    }.sort { it.type }
    assert dataset==physical.collect { [id:it.id,type:it.type,owner:it.owner,enabled:it.enabled] }
    [rows:physical,independentReadback:true,datasetReadback:true,createAttempts:store.writes.count { it.method=='Create' }]
}
bridgeRespond([ready:true])
new File(args[1]).withReader('UTF-8') { input ->
    String line
    while((line=input.readLine())!=null) {
        assert line.length()<=16384
        def command=new JsonSlurper().parseText(line)
        assert command instanceof Map && command.requestId instanceof Number
        assert bridgeReplies++<64
        def payload=[:]
        if(command.operation=='state' || command.operation=='fetch') {
            payload=bridgeSnapshot()
        } else if(command.operation=='reset') {
            jdbc.update('delete from addon')
            store.failAt=0
            store.duplicateTemplates=false
            payload=bridgeSnapshot()
        } else if(command.operation=='failure') {
            assert command.mode in ['none','mid-create','duplicate-template']
            store.failAt=command.mode=='mid-create'?2:0
            store.duplicateTemplates=command.mode=='duplicate-template'
            payload=[configured:true]
        } else if(command.operation=='disable-existing') {
            def row=rows().find { it.type=='alpha' }
            assert row!=null
            tx.execute {
                assert access.testDataAccessActionIf(makeActor('owner'),'owned-product','UPDATE')
                store.updateEnabled(row.id,0)
            }
            payload=bridgeSnapshot()
        } else if(command.operation=='initialize') {
            assert command.actor in ['owner','member','reader','nonmember','foreign','anonymous']
            assert command.entity=='plmweb.product' && command.method=='initialize_addon_settings'
            assert command.context instanceof Map && command.context.product=='owned-product'
            assert command.body instanceof Map && command.body.keySet()==(['id'] as Set)
            assert command.body.id==command.context.product
            assert command.params instanceof Map && command.params.isEmpty()
            def before=bridgeSnapshot(), templateBytes=JsonOutput.toJson(store.templates)
            def bodyBytes=JsonOutput.toJson(command.body), bridgeFailure=null
            try { serviceInvoke(command.actor,command.body,command.context.product) }
            catch(Throwable actual) { bridgeFailure=actual }
            if(bridgeFailure==null) {
                payload=[ok:true,snapshot:bridgeSnapshot()]
            } else {
                def typed=causes(bridgeFailure).find {
                    (it instanceof net.ibizsys.runtime.util.ErrorException ||
                        it instanceof net.ibizsys.central.dataentity.service.DEServiceAPIRuntimeException) &&
                        it.errorCode in [denied,invalid]
                }
                def middle=causes(bridgeFailure).find {
                    it instanceof IllegalStateException && it.message=='owned-mid-initialization-failure'
                }
                if(typed==null && middle==null) throw bridgeFailure
                def after=bridgeSnapshot()
                assert after.rows==before.rows
                if(typed!=null) assert after.createAttempts==before.createAttempts
                payload=[ok:false,error:[code:typed?.errorCode,type:(typed?:middle).class.getName(),
                    message:(typed?:middle).message],snapshot:after,persistentUnchanged:true]
            }
            assert JsonOutput.toJson(store.templates)==templateBytes
            assert JsonOutput.toJson(command.body)==bodyBytes
        } else if(command.operation=='close') {
            def peak=(new File('/proc/self/status').text =~ /(?m)^VmHWM:\s+(\d+) kB$/)
            bridgeRespond([requestId:command.requestId,closed:true,peakRssKiB:peak.find()?peak.group(1).toLong():null,
                snapshot:bridgeSnapshot(),sharedHttp:false,sharedDatabase:false])
            break
        } else {
            throw new IllegalArgumentException('Unsupported owned bridge command')
        }
        bridgeRespond([requestId:command.requestId]+payload)
    }
}
`;

export function prepareProductAddonUiBridge() {
  const origins = extractFrozenBridgeOrigins();
  const sourceReadyPath = 'scripts/records/b01-addon-settings-ui-20261203.json';
  const compatibilityPath = 'scripts/records/b01-addon-create-compatibility-20261203.json';
  assert.equal(sha(read(sourceReadyPath)), 'c58cdb2fdfedec6446ba56945ca66929e0eacfcc966488f59d9f70cc598bcd61');
  assert.equal(sha(read(compatibilityPath)), 'b014d3c436d53b37801b33c963168684753cbfebbd67671f4d6fa8ac5c4923ff');
  const sourceReady = json(sourceReadyPath);
  const compatibility = json(compatibilityPath);
  const inputPaths = [...new Set([
    ...sourceReady.sourceFiles.map(row => row.path),
    ...sourceReady.executedRuntimeSourceInputs.map(row => row.path),
    ...compatibility.sourceFiles.map(row => row.path),
    uiFixturePath, nativeFixturePath,
    sourceReadyPath, compatibilityPath,
    'scripts/run-product-addon-ui-native-bridge.mjs', 'scripts/tests/product-addon-ui-native-bridge.test.mjs',
    'plm/model/PSMODULES/Base/PSDATAENTITIES/addon.json',
    'plm/model/PSMODULES/ProdMgmt/PSDATAENTITIES/product/PSDEDATAQUERIES/admin/PSDEDQCODES/MYSQL5.json',
  ])];
  for (const row of [...sourceReady.sourceFiles, ...sourceReady.executedRuntimeSourceInputs, ...compatibility.sourceFiles]) {
    assert.equal(sha(read(row.path)), row.sha256, row.path);
  }
  const inputs = inputPaths.map(path => ({ path, sha256: sha(read(path)) }));
  const providerBytes = fs.readFileSync(join(workspace, providerPath));
  assert.equal(sha(providerBytes), providerSha);
  const provider = JSON.parse(providerBytes);
  const javaExecutableSha256 = sha(fs.readFileSync(provider.compilation.command.executable));
  assert.equal(javaExecutableSha256, compatibility.nativeValidation.javaExecutableSha256);
  const dependenciesFingerprint = sha(JSON.stringify(provider.dependencies.map(row => row.sha256)));
  assert.equal(dependenciesFingerprint, compatibility.nativeValidation.dependenciesFingerprint);
  const program = `${origins.nativeProbe}\n${UI_NATIVE_BRIDGE_POSTLUDE}`;
  assert.ok(program.startsWith(origins.nativeProbe));
  return {
    origins, provider, inputs, program,
    manifest: {
      contract: 'product-addon-ui-native-bridge-plan-v1', fixtureOrigins: origins.manifest,
      completeOriginalProbeRetained: true, internalFixtureRewrites: 0,
      postludeSha256: sha(UI_NATIVE_BRIDGE_POSTLUDE), programSha256: sha(program),
      inputFingerprint: sha(JSON.stringify(inputs)), inputs,
      providerReceiptSha256: providerSha, sealedDependencyCount: provider.dependencies.length,
      javaExecutableSha256, dependenciesFingerprint,
      memory: { nodeOldSpaceMiB: 192, jvmHeapMiB: 160, jvmRssLimitMiB: 384, aggregateLimitMiB: 768 },
      transport: 'fresh private FIFO between owned Node and JVM; no HTTP',
      executionAuthorizedByPlan: false,
    },
  };
}

function peakRssKiB() {
  return Number(fs.readFileSync('/proc/self/status', 'utf8').match(/^VmHWM:\s+(\d+) kB$/m)?.[1]);
}

function processIdentity(pid) {
  try {
    const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
    const fields = stat.slice(stat.lastIndexOf(')') + 2).trim().split(/\s+/);
    return { pid, startTime: fields[19], state: fields[0] };
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ESRCH') return null;
    throw error;
  }
}

function ownedDescendants(pid) {
  const found = new Map(), queue = [pid];
  while (queue.length) {
    const parent = queue.shift();
    let tasks;
    try { tasks = fs.readdirSync(`/proc/${parent}/task`); }
    catch (error) { if (error.code === 'ENOENT' || error.code === 'ESRCH') continue; throw error; }
    assert.ok(tasks.length <= 512, 'Owned process task bound exceeded');
    for (const task of tasks) {
      let children;
      try { children = fs.readFileSync(`/proc/${parent}/task/${task}/children`, 'utf8'); }
      catch (error) { if (error.code === 'ENOENT' || error.code === 'ESRCH') continue; throw error; }
      for (const value of children.trim().split(/\s+/).filter(Boolean)) {
        const childPid = Number(value);
        if (found.has(childPid)) continue;
        assert.ok(found.size < 32, 'Owned descendant bound exceeded');
        const identity = processIdentity(childPid);
        if (identity) { found.set(childPid, identity); queue.push(childPid); }
      }
    }
  }
  return [...found.values()];
}

// Tests replace only setup/launch adapters; native behavior and its probe stay intact.
export async function withOwnedBridgeResources({
  program, executable, argumentsForPaths, receiptBase, directoryPrefix,
  timeoutMs = 90000, closeWaitMs = 5000,
}, operation, adapters = {}) {
  const makeFifo = adapters.makeFifo ?? (path => execFileSync('mkfifo', ['-m', '600', path]));
  const openFifo = adapters.openFifo ?? (path => fs.openSync(path, fs.constants.O_RDWR | fs.constants.O_NONBLOCK));
  const spawnJava = adapters.spawnJava ?? spawn;
  const inspectDescendants = adapters.inspectDescendants ?? ownedDescendants;
  const inspectIdentity = adapters.inspectIdentity ?? processIdentity;
  const signalDescendant = adapters.signalDescendant ?? ((pid, signal) => process.kill(pid, signal));
  const lifecycle = {
    phase: 'directory', launchAttempted: false, spawnEventObserved: false, closeEventObserved: false,
    deadlineExpired: false, terminationRequests: [], childErrors: [], exitEvent: null, childStatus: null,
    descriptorOpened: false, descriptorClosed: false, fifoUnlinked: false, cleanupErrors: [],
    descendantSamples: 0, observedDescendants: [], descendantInspectionFailed: false,
    sampledChildPeakRssKiB: null, childMemorySamples: 0,
    launch: { shell: false, detached: false, executableKind: 'direct-java', descendantsExpected: 0 },
  };
  const evidence = {};
  let directory, pipe, descriptor, fifoIdentity, child, closed, deadline, sampling, failure, result;
  let rejectInterrupted;
  const interrupted = new Promise((_, reject) => { rejectInterrupted = reject; });
  interrupted.catch(() => {});
  const descendants = new Map();
  const sampleDescendants = () => {
    if (!child?.pid) return;
    lifecycle.descendantSamples += 1;
    try {
      if (!adapters.spawnJava) {
        try {
          const status = fs.readFileSync(`/proc/${child.pid}/status`, 'utf8');
          const peak = Number(status.match(/^VmHWM:\s+(\d+) kB$/m)?.[1]);
          if (peak > 0) {
            lifecycle.sampledChildPeakRssKiB = Math.max(lifecycle.sampledChildPeakRssKiB ?? 0, peak);
            lifecycle.childMemorySamples += 1;
          }
        } catch (error) { if (error.code !== 'ENOENT' && error.code !== 'ESRCH') throw error; }
      }
      for (const identity of inspectDescendants(child.pid)) descendants.set(`${identity.pid}:${identity.startTime}`, identity);
      lifecycle.observedDescendants = [...descendants.values()];
      if (descendants.size) rejectInterrupted(new Error('Unexpected owned Java descendant observed'));
    } catch (error) {
      lifecycle.descendantInspectionFailed = true;
      rejectInterrupted(error);
    }
  };
  const requestTermination = reason => {
    sampleDescendants();
    if (child && !lifecycle.closeEventObserved) {
      try {
        lifecycle.terminationRequests.push({ target: 'direct-child', reason, signal: 'SIGKILL',
          accepted: child.kill('SIGKILL') });
      } catch (error) { lifecycle.cleanupErrors.push(`Child termination: ${error.message}`); }
    }
    for (const identity of descendants.values()) {
      try {
        const current = inspectIdentity(identity.pid);
        if (current?.startTime === identity.startTime) {
          signalDescendant(identity.pid, 'SIGKILL');
          lifecycle.terminationRequests.push({ target: 'observed-descendant', pid: identity.pid,
            startTime: identity.startTime, reason, signal: 'SIGKILL', accepted: true });
        }
      } catch (error) { lifecycle.cleanupErrors.push(`Descendant termination: ${error.message}`); }
    }
  };
  const waitForClose = async () => {
    if (!child || lifecycle.closeEventObserved) return;
    let timer;
    try {
      const confirmed = await Promise.race([closed.then(() => true),
        new Promise(resolveWait => { timer = setTimeout(() => resolveWait(false), closeWaitMs); })]);
      if (!confirmed) lifecycle.cleanupErrors.push('Direct child close event was not confirmed within cleanup bound');
    } finally { clearTimeout(timer); }
  };
  const sameFifo = stat => fifoIdentity && stat.isFIFO() &&
    stat.dev === fifoIdentity.dev && stat.ino === fifoIdentity.ino;
  try {
    directory = fs.mkdtempSync(directoryPrefix ?? join(workspace, '.artifacts/b01-addon-ui-native-bridge-'));
    fs.chmodSync(directory, 0o700);
    pipe = join(directory, 'commands.fifo');
    const programPath = join(directory, 'bridge.groovy');
    lifecycle.phase = 'program';
    fs.writeFileSync(programPath, program, { mode: 0o600, flag: 'wx' });
    lifecycle.phase = 'fifo-create';
    try { makeFifo(pipe); }
    finally {
      try {
        const stat = fs.lstatSync(pipe);
        assert.ok(stat.isFIFO(), 'Owned FIFO path is not a FIFO');
        fifoIdentity = { dev: stat.dev, ino: stat.ino };
      } catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
    assert.ok(fifoIdentity, 'Owned FIFO was not created');
    lifecycle.phase = 'fifo-open';
    descriptor = openFifo(pipe);
    lifecycle.descriptorOpened = true;
    assert.ok(sameFifo(fs.fstatSync(descriptor)), 'Opened descriptor differs from exact owned FIFO');
    lifecycle.phase = 'launch';
    lifecycle.launchAttempted = true;
    child = spawnJava(executable, argumentsForPaths({ programPath, pipe }),
      { stdio: ['pipe', 'pipe', 'pipe'], shell: false, detached: false });
    closed = new Promise(resolveClosed => {
      child.once('spawn', () => { lifecycle.spawnEventObserved = true; sampleDescendants(); });
      child.on('error', error => {
        lifecycle.childErrors.push({ message: error.message, code: error.code ?? null });
        rejectInterrupted(error);
      });
      child.once('exit', (code, signal) => { lifecycle.exitEvent = { code, signal }; });
      child.once('close', (code, signal) => {
        lifecycle.closeEventObserved = true;
        lifecycle.childStatus = { code, signal };
        resolveClosed(lifecycle.childStatus);
        if (code !== 0 || signal !== null) rejectInterrupted(new Error(`Owned JVM closed ${code}/${signal}`));
      });
    });
    deadline = setTimeout(() => {
      lifecycle.deadlineExpired = true;
      rejectInterrupted(new Error(`Owned native bridge deadline expired after ${timeoutMs}ms`));
      requestTermination('deadline');
    }, timeoutMs);
    sampling = setInterval(sampleDescendants, 250);
    sampleDescendants();
    lifecycle.phase = 'bridge';
    const operationPromise = Promise.resolve().then(() => operation({
      child, descriptor, closed, interrupted, lifecycle, evidence, sampleDescendants,
    }));
    result = await Promise.race([operationPromise, interrupted]);
    lifecycle.phase = 'completion';
    await waitForClose();
    assert.equal(lifecycle.closeEventObserved, true, 'Child exit not confirmed');
    assert.deepEqual(lifecycle.childStatus, { code: 0, signal: null });
    assert.equal(lifecycle.deadlineExpired, false, 'Deadline termination is not a successful run');
    assert.equal(lifecycle.childErrors.length, 0, 'Child launch/runtime errors were observed');
    assert.equal(lifecycle.descendantInspectionFailed, false);
    assert.equal(descendants.size, 0, 'Direct Java execution unexpectedly created descendants');
  } catch (error) {
    failure = { name: error.name, message: error.message, stack: error.stack, phase: lifecycle.phase };
  } finally {
    clearTimeout(deadline);
    clearInterval(sampling);
    if (child && (!lifecycle.closeEventObserved || descendants.size)) requestTermination('cleanup');
    await waitForClose();
    if (descriptor !== undefined) {
      try {
        assert.ok(sameFifo(fs.fstatSync(descriptor)), 'Refusing to close a replaced FIFO descriptor');
        fs.closeSync(descriptor);
        lifecycle.descriptorClosed = true;
      } catch (error) { lifecycle.cleanupErrors.push(`FIFO descriptor: ${error.message}`); }
    }
    if (fifoIdentity) {
      try {
        assert.ok(sameFifo(fs.lstatSync(pipe)), 'Refusing to unlink a replaced FIFO path');
        fs.unlinkSync(pipe);
        lifecycle.fifoUnlinked = true;
      } catch (error) { lifecycle.cleanupErrors.push(`FIFO path: ${error.message}`); }
    }
  }
  const survivingDescendants = [];
  for (const identity of descendants.values()) {
    try {
      const current = inspectIdentity(identity.pid);
      if (current?.startTime === identity.startTime) survivingDescendants.push(identity);
    } catch (error) {
      lifecycle.descendantInspectionFailed = true;
      lifecycle.cleanupErrors.push(`Descendant exit verification: ${error.message}`);
    }
  }
  lifecycle.survivingObservedDescendants = survivingDescendants;
  const allOwnedProcessesExited = (!child || lifecycle.closeEventObserved) &&
    !survivingDescendants.length && !lifecycle.descendantInspectionFailed;
  if (!failure && (!allOwnedProcessesExited || lifecycle.cleanupErrors.length)) {
    failure = { name: 'Error', message: 'Owned bridge cleanup is incomplete', phase: 'cleanup' };
  }
  const nodePeak = peakRssKiB();
  if (!failure && evidence.closing &&
      !(evidence.closing.peakRssKiB > 0 && evidence.closing.peakRssKiB < 384 * 1024 &&
        nodePeak > 0 && evidence.closing.peakRssKiB + nodePeak < 768 * 1024)) {
    failure = { name: 'Error', message: 'Final owned process-image memory limits exceeded or unavailable', phase: 'resource-limits' };
  }
  if (!directory) {
    try {
      directory = fs.mkdtempSync(join(workspace, '.artifacts/b01-addon-ui-native-bridge-setup-failure-'));
      fs.chmodSync(directory, 0o700);
      lifecycle.receiptDirectoryFallbackUsed = true;
    } catch (error) { lifecycle.cleanupErrors.push(`Fallback receipt directory: ${error.message}`); }
  }
  const receipt = { ...receiptBase, timestamp: new Date().toISOString(), ...evidence,
    failure: failure ?? null, lifecycle, nodePeakRssKiB: nodePeak,
    privateDirectory: directory ?? null, allOwnedProcessesExited,
    processVerificationScope: 'direct child close event and sampled /proc task descendants; no shell or detached process' };
  if (!directory) {
    throw Object.assign(new Error(failure?.message ?? 'Unable to create private receipt directory'),
      { receipt, receiptUnwritten: true, allOwnedProcessesExited });
  }
  const receiptPath = join(directory, 'report.private.json');
  fs.writeFileSync(receiptPath, `${JSON.stringify(receipt, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
  const receiptSha256 = sha(fs.readFileSync(receiptPath));
  if (failure) throw Object.assign(new Error(failure.message), { receiptPath, receiptSha256, allOwnedProcessesExited });
  return { result, receipt, receiptPath, receiptSha256 };
}

export async function runProductAddonUiBridge({ slotReleased = false } = {}) {
  assert.equal(slotReleased, true, 'Explicit exclusive native slot release required');
  const plan = prepareProductAddonUiBridge();
  const verify = () => {
    for (const item of plan.inputs) assert.equal(sha(read(item.path)), item.sha256, item.path);
    for (const item of plan.provider.dependencies) assert.equal(sha(fs.readFileSync(item.file)), item.sha256);
  };
  verify();
  const uiReads = new Map();
  const harnesses = loadFrozenUiHarness(plan.origins, uiReads);
  const execution = await withOwnedBridgeResources({
    program: plan.program, executable: plan.provider.compilation.command.executable,
    argumentsForPaths: ({ programPath, pipe }) => [
    '-Xmx160m', '-XX:MaxMetaspaceSize=128m', '-XX:ReservedCodeCacheSize=64m',
    '-XX:+UseSerialGC', '-XX:ActiveProcessorCount=2', '-Dgroovy.grape.enable=false',
    '-cp', plan.provider.dependencies.map(row => row.file).join(':'), 'groovy.ui.GroovyMain',
    programPath, join(workspace, 'plm/model'), pipe,
    ],
    receiptBase: { contract: 'product-addon-ui-native-bridge-private-v1', plan: plan.manifest },
  }, async ({ child, descriptor, closed, interrupted, lifecycle, evidence, sampleDescendants }) => {
  assert.equal(lifecycle.closeEventObserved, false, 'Owned JVM closed before transport attachment');
  const output = [], errors = [], exchanges = [], pending = new Map(), results = [];
  Object.assign(evidence, { output, exchanges, results });
  let readyResolve, readyReject, nextId = 0, closing;
  const ready = new Promise((resolveReady, rejectReady) => { readyResolve = resolveReady; readyReject = rejectReady; });
  ready.catch(() => {});
  const abortPending = error => {
    readyReject(error);
    for (const entry of pending.values()) entry.reject(error);
    pending.clear();
  };
  interrupted.catch(abortPending);
  child.once('close', (code, signal) => {
    const error = new Error(`Owned JVM exited ${code}/${signal}`);
    abortPending(error);
  });
  closed.then(({ code, signal }) => abortPending(new Error(`Owned JVM closed ${code}/${signal}`)));
  child.stdin.on('error', error => { errors.push(error.message); abortPending(error); });
  child.stderr.on('data', data => errors.push(data.toString()));
  const lines = readline.createInterface({ input: child.stdout });
  lines.on('line', line => {
    output.push(line);
    let message;
    try { message = JSON.parse(line); } catch { return; }
    if (!message.bridge) return;
    if (message.ready) readyResolve();
    else {
      const waiter = pending.get(message.requestId);
      if (waiter) { pending.delete(message.requestId); waiter.resolve(message); }
    }
  });
  const send = async command => {
    assert.equal(lifecycle.closeEventObserved, false, 'Owned JVM is no longer running');
    sampleDescendants();
    const request = { requestId: ++nextId, ...command }, bytes = `${JSON.stringify(request)}\n`;
    assert.ok(Buffer.byteLength(bytes) <= 4096);
    const response = new Promise((resolveReply, rejectReply) => pending.set(request.requestId, { resolve: resolveReply, reject: rejectReply }));
    response.catch(() => {});
    try { fs.writeSync(descriptor, bytes); }
    catch (error) { pending.delete(request.requestId); throw error; }
    const reply = await response;
    exchanges.push({ request, reply });
    return reply;
  };
  const connect = (harness, actor) => {
    const refreshReadbacks = [];
    harness.app.deService.exec = async (...values) => {
      harness.calls.push(values);
      const [entity, method, context, body, params] = values;
      const response = await send({ operation: 'initialize', actor, entity, method,
        context: JSON.parse(JSON.stringify(context)), body, params });
      if (!response.ok) throw Object.assign(new Error(response.error.message), response.error);
      return { ok: true };
    };
    harness.args.view.callUIAction = async tag => {
      harness.refreshes.push(tag);
      assert.equal(tag, harness.constants.SysUIActionTag.REFRESH);
      refreshReadbacks.push(await send({ operation: 'fetch' }));
    };
    return refreshReadbacks;
  };
  try {
    const condition = json('plm/model/PSMODULES/ProdMgmt/PSDATAENTITIES/product/PSDEDATAQUERIES/admin/PSDEDQCODES/MYSQL5.json')
      .getPSDEDataQueryCodeConds[0].customCond;
    child.stdin.end(JSON.stringify({ logicPath: PRODUCT_ADDON_INIT_PATHS.logic.slice('plm/model/'.length),
      code: PRODUCT_ADDON_INITIALIZATION_CODE, adminCondition: condition }));
    await ready;
    const owner = harnesses.actionHarness({ language: 'en' }), readbacks = connect(owner, 'owner');
    await owner.exec();
    assert.equal(owner.calls.length, 1);
    assert.equal(owner.refreshes.length, 1);
    assert.equal(readbacks.length, 1);
    assert.equal(readbacks[0].rows.length, 3);
    assert.equal(readbacks[0].rows.find(row => row.type === 'beta').enabled, 0);
    assert.equal(readbacks[0].rows.find(row => row.type === 'alpha').enabled, 1);
    results.push({ id: 'provider-native-commit-and-normal-refresh', backendCalls: 1, refreshes: 1,
      independentReadback: true, datasetReadback: true });
    const chosen = await send({ operation: 'disable-existing' });
    const repeat = harnesses.actionHarness(), repeatReadbacks = connect(repeat, 'owner');
    await repeat.exec();
    assert.deepEqual(repeatReadbacks[0].rows, chosen.rows);
    results.push({ id: 'provider-repeat-preserves-owner-disabled-choice', unchanged: true, refreshes: 1 });
    for (const actor of ['member', 'reader', 'nonmember', 'foreign']) {
      const deniedHarness = await harnesses.authorityHarness();
      deniedHarness.productAuthority.setDataAccAction({ srfkey: 'owned-product' }, 'UPDATE:-1');
      const state = await deniedHarness.buttonState();
      assert.equal(state.visible, true);
      assert.equal(state.disabled, false);
      connect(deniedHarness, actor);
      const before = await send({ operation: 'state' });
      await assert.rejects(deniedHarness.exec(), error => error.code === 2);
      const after = await send({ operation: 'state' });
      assert.deepEqual(after.rows, before.rows);
      assert.equal(after.createAttempts, before.createAttempts);
      assert.equal(deniedHarness.refreshes.length, 0);
      results.push({ id: `malformed-visible-${actor}-native-denied`, errorCode: 2,
        persistentUnchanged: true, createAttemptsUnchanged: true, refreshes: 0 });
    }
    const cancelled = harnesses.actionHarness({ confirmation: false });
    connect(cancelled, 'owner');
    const exchangesBeforeCancel = exchanges.length;
    await cancelled.exec();
    assert.equal(exchanges.length, exchangesBeforeCancel);
    assert.equal(cancelled.calls.length, 0);
    assert.equal(cancelled.refreshes.length, 0);
    results.push({ id: 'normal-cancel-zero-native-calls', backendCalls: 0, refreshes: 0 });
    const invalid = harnesses.actionHarness();
    delete invalid.context.product;
    connect(invalid, 'owner');
    await assert.rejects(invalid.exec(), /没有找到数据主键/);
    assert.equal(invalid.calls.length, 0);
    assert.equal(invalid.refreshes.length, 0);
    results.push({ id: 'invalid-context-zero-native-calls', backendCalls: 0, refreshes: 0 });
    await send({ operation: 'reset' });
    for (const mode of ['duplicate-template', 'mid-create']) {
      await send({ operation: 'failure', mode });
      const rejected = harnesses.actionHarness();
      connect(rejected, 'owner');
      await assert.rejects(rejected.exec(), error => mode === 'duplicate-template'
        ? error.code === 5 : error.type === 'java.lang.IllegalStateException');
      const state = await send({ operation: 'state' });
      assert.deepEqual(state.rows, []);
      assert.equal(rejected.refreshes.length, 0);
      results.push({ id: `provider-${mode}-no-success-refresh`, persistentRows: 0,
        refreshes: 0, nativeErrorCode: mode === 'duplicate-template' ? 5 : null });
    }
    await send({ operation: 'failure', mode: 'none' });
    closing = await send({ operation: 'close' });
    await closed;
    assert.deepEqual(lifecycle.childStatus, { code: 0, signal: null });
    assert.ok(closing.peakRssKiB > 0 && closing.peakRssKiB < 384 * 1024);
    assert.ok(closing.peakRssKiB + peakRssKiB() < 768 * 1024);
    verify();
    for (const [path, digest] of uiReads) assert.equal(sha(read(path)), digest, path);
  } finally {
    lines.close();
    Object.assign(evidence, { stderr: errors.join(''), closing,
      uiRuntimeInputs: [...uiReads].map(([path, sha256]) => ({ path, sha256 })) });
  }
  return { results, closing };
  });
  const { receipt, receiptPath, receiptSha256, result: { results, closing } } = execution;
  return { contract: 'product-addon-ui-native-bridge-summary-v1', receiptPath,
    receiptSha256, programSha256: plan.manifest.programSha256,
    inputFingerprint: plan.manifest.inputFingerprint, acceptedCases: results.length, results,
    jvmPeakRssKiB: closing.peakRssKiB, nodePeakRssKiB: receipt.nodePeakRssKiB,
    actualHttpOrBrowserAcceptance: false, sharedOperations: false,
    allOwnedProcessesExited: receipt.allOwnedProcessesExited };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ strict: true, options: { run: { type: 'boolean', default: false } } });
  if (values.run) {
    assert.equal(process.env.AIBIZ_ADDON_UI_NATIVE_SLOT_RELEASED, '1', 'Explicit native slot release environment required');
    console.log(JSON.stringify(await runProductAddonUiBridge({ slotReleased: true }), null, 2));
  } else console.log(JSON.stringify(prepareProductAddonUiBridge().manifest, null, 2));
}
