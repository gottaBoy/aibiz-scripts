import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { extractFrozenBridgeOrigins, loadFrozenUiHarness, prepareProductAddonUiBridge,
  runProductAddonUiBridge, UI_NATIVE_BRIDGE_POSTLUDE,
  withOwnedBridgeResources } from '../run-product-addon-ui-native-bridge.mjs';

const workspace = resolve(import.meta.dirname, '../..');
const sha = value => createHash('sha256').update(value).digest('hex');

test('bridge reuses complete immutable probe and exact named UI AST declarations with no body rewriting', () => {
  const origins = extractFrozenBridgeOrigins();
  assert.deepEqual(origins.selected.map(row => row.name),
    ['loadTs', 'fragment', 'actionHarness', 'authorityHarness', 'publishedAction']);
  const plan = prepareProductAddonUiBridge();
  assert.equal(plan.program, `${origins.nativeProbe}\n${UI_NATIVE_BRIDGE_POSTLUDE}`);
  assert.equal(plan.manifest.internalFixtureRewrites, 0);
  assert.equal(plan.manifest.completeOriginalProbeRetained, true);
  assert.equal(plan.manifest.fixtureOrigins.nativeFixture.probeSha256, sha(origins.nativeProbe));
  for (const input of plan.inputs) {
    assert.equal(sha(fs.readFileSync(resolve(workspace, input.path))), input.sha256);
  }
  assert.equal(plan.manifest.executionAuthorizedByPlan, false);
});

test('extracted ordinary provider cancels normally without any native process or transport call', async () => {
  const observed = new Map();
  const harnesses = loadFrozenUiHarness(extractFrozenBridgeOrigins(), observed);
  const h = harnesses.actionHarness({ confirmation: false });
  h.app.deService.exec = async () => { throw new Error('Transport must not run on cancel'); };
  await h.exec();
  assert.equal(h.calls.length, 0);
  assert.equal(h.refreshes.length, 0);
  assert.ok(observed.has('ibiz-app-hub/packages/runtime/src/ui-action/provider/front-ui-action-provider.ts'));
  assert.ok(observed.has('ibiz-app-hub/packages/runtime/src/ui-action/provider/ui-action-provider-base.ts'));
});

test('extracted current provider emits exact maintained payload and propagates transport denial without refresh', async () => {
  const harnesses = loadFrozenUiHarness();
  const h = await harnesses.authorityHarness();
  h.productAuthority.setDataAccAction({ srfkey: 'owned-product' }, 'UPDATE:-1');
  const state = await h.buttonState();
  assert.equal(state.visible, true);
  const denied = Object.assign(new Error('controlled-transport-denied'), { code: 2 });
  const calls = [];
  h.app.deService.exec = async (...args) => { calls.push(args); throw denied; };
  await assert.rejects(h.exec(), error => error === denied);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'plmweb.product');
  assert.equal(calls[0][1], 'initialize_addon_settings');
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0][3])), { id: 'owned-product' });
  assert.equal(h.refreshes.length, 0);
});

test('native execution refuses to start without explicit exclusive-slot release', async () => {
  await assert.rejects(runProductAddonUiBridge(), /Explicit exclusive native slot release required/);
});

function mockedResources(t, adapters = {}, operation = async () => { throw new Error('Operation must not be reached'); }) {
  const root = fs.mkdtempSync(join(os.tmpdir(), 'aibiz-addon-bridge-cleanup-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return withOwnedBridgeResources({
    directoryPrefix: join(root, 'attempt-'), program: '// owned setup fixture\n',
    executable: '/this-test-must-never-start-java', argumentsForPaths: () => [],
    timeoutMs: 50, closeWaitMs: 30,
    receiptBase: { contract: 'owned-bridge-mocked-cleanup-test', mockedProcessOnly: true },
  }, operation, {
    spawnJava() { throw new Error('mocked synchronous launch failure'); },
    inspectDescendants: () => [],
    inspectIdentity: () => null,
    signalDescendant() { throw new Error('Unexpected real descendant signal'); },
    ...adapters,
  });
}
async function failedReceipt(promise, pattern) {
  let thrown;
  await assert.rejects(promise, error => {
    thrown = error;
    return pattern.test(error.message) && typeof error.receiptPath === 'string';
  });
  const bytes = fs.readFileSync(thrown.receiptPath);
  assert.equal(sha(bytes), thrown.receiptSha256);
  const receipt = JSON.parse(bytes);
  assert.equal(fs.statSync(thrown.receiptPath).mode & 0o777, 0o600);
  return { thrown, receipt, directory: dirname(thrown.receiptPath) };
}
function fakeJava() {
  const child = new EventEmitter();
  child.pid = 2147483000;
  child.kill = () => {
    setImmediate(() => {
      child.emit('exit', null, 'SIGKILL');
      child.emit('close', null, 'SIGKILL');
    });
    return true;
  };
  return child;
}

test('partial FIFO creation failure retains a receipt and removes only the exact owned FIFO', async t => {
  let spawned = false;
  const { receipt, directory } = await failedReceipt(mockedResources(t, {
    makeFifo(path) {
      execFileSync('mkfifo', ['-m', '600', path]);
      throw new Error('mocked mkfifo failure after creation');
    },
    spawnJava() { spawned = true; throw new Error('Must not launch'); },
  }), /mocked mkfifo failure/);
  assert.equal(spawned, false);
  assert.equal(receipt.failure.phase, 'fifo-create');
  assert.equal(receipt.lifecycle.fifoUnlinked, true);
  assert.equal(receipt.lifecycle.descriptorOpened, false);
  assert.equal(receipt.allOwnedProcessesExited, true);
  assert.equal(fs.existsSync(join(directory, 'commands.fifo')), false);
  assert.equal(fs.existsSync(join(directory, 'bridge.groovy')), true);
});

test('FIFO open and synchronous spawn failures close/unlink owned resources and retain private receipts', async t => {
  for (const stage of ['open', 'spawn']) {
    const adapters = stage === 'open' ? { openFifo() { throw new Error('mocked FIFO open failure'); } } : {};
    const { receipt, directory } = await failedReceipt(mockedResources(t, adapters),
      stage === 'open' ? /mocked FIFO open failure/ : /mocked synchronous launch failure/);
    assert.equal(receipt.failure.phase, stage === 'open' ? 'fifo-open' : 'launch');
    assert.equal(receipt.lifecycle.descriptorOpened, stage === 'spawn');
    assert.equal(receipt.lifecycle.descriptorClosed, stage === 'spawn');
    assert.equal(receipt.lifecycle.fifoUnlinked, true);
    assert.equal(receipt.allOwnedProcessesExited, true);
    assert.equal(fs.existsSync(join(directory, 'commands.fifo')), false);
  }
});

test('asynchronous launch error and abnormal exit cannot hang or be reported as a passing native run', async t => {
  for (const outcome of ['error', 'exit']) {
    const { receipt } = await failedReceipt(mockedResources(t, {
      spawnJava() {
        const child = fakeJava();
        setImmediate(() => {
          if (outcome === 'error') {
            child.emit('error', Object.assign(new Error('mocked ENOENT launch error'), { code: 'ENOENT' }));
            child.emit('close', -2, null);
          } else {
            child.emit('spawn');
            child.emit('exit', 7, null);
            child.emit('close', 7, null);
          }
        });
        return child;
      },
    }, async () => new Promise(() => {})), outcome === 'error' ? /mocked ENOENT/ : /Owned JVM closed 7/);
    assert.equal(receipt.lifecycle.closeEventObserved, true);
    assert.equal(receipt.lifecycle.childStatus.code, outcome === 'error' ? -2 : 7);
    assert.equal(receipt.failure.phase, 'bridge');
    assert.equal(receipt.allOwnedProcessesExited, true);
    assert.equal(receipt.lifecycle.descriptorClosed, true);
    assert.equal(receipt.lifecycle.fifoUnlinked, true);
  }
});

test('deadline records signal termination and confirms close before claiming owned processes exited', async t => {
  const { receipt } = await failedReceipt(mockedResources(t, {
    spawnJava() {
      const child = fakeJava();
      setImmediate(() => child.emit('spawn'));
      return child;
    },
  }, async () => new Promise(() => {})), /deadline expired/);
  assert.equal(receipt.lifecycle.deadlineExpired, true);
  assert.deepEqual(receipt.lifecycle.childStatus, { code: null, signal: 'SIGKILL' });
  assert.equal(receipt.lifecycle.closeEventObserved, true);
  assert.equal(receipt.allOwnedProcessesExited, true);
  assert.ok(receipt.lifecycle.terminationRequests.some(row => row.reason === 'deadline'));
});

test('missing close confirmation remains explicitly incomplete even after a termination request', async t => {
  const { receipt, thrown } = await failedReceipt(mockedResources(t, {
    spawnJava() {
      const child = fakeJava();
      child.kill = () => true;
      setImmediate(() => child.emit('error', new Error('mocked launch error without close')));
      return child;
    },
  }, async () => new Promise(() => {})), /mocked launch error without close/);
  assert.equal(receipt.lifecycle.closeEventObserved, false);
  assert.equal(receipt.allOwnedProcessesExited, false);
  assert.equal(thrown.allOwnedProcessesExited, false);
  assert.ok(receipt.lifecycle.cleanupErrors.some(value => value.includes('close event was not confirmed')));
  assert.equal(receipt.lifecycle.descriptorClosed, true);
  assert.equal(receipt.lifecycle.fifoUnlinked, true);
});

test('cleanup refuses to delete a replacement FIFO path while closing its original owned descriptor', async t => {
  let ownedPipe;
  const root = fs.mkdtempSync(join(os.tmpdir(), 'aibiz-addon-bridge-replacement-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const { receipt } = await failedReceipt(withOwnedBridgeResources({
    directoryPrefix: join(root, 'attempt-'), program: '// replacement test\n', executable: '/never-java',
    argumentsForPaths({ pipe }) { ownedPipe = pipe; return []; },
    timeoutMs: 1000, closeWaitMs: 30, receiptBase: { mockedProcessOnly: true },
  }, async () => {
    fs.unlinkSync(ownedPipe);
    fs.writeFileSync(ownedPipe, 'unrelated replacement bytes', { flag: 'wx' });
    throw new Error('mocked failure after FIFO replacement');
  }, { spawnJava: () => fakeJava(), inspectDescendants: () => [], inspectIdentity: () => null }),
  /mocked failure after FIFO replacement/);
  assert.equal(receipt.lifecycle.descriptorClosed, true);
  assert.equal(receipt.lifecycle.fifoUnlinked, false);
  assert.equal(fs.readFileSync(ownedPipe, 'utf8'), 'unrelated replacement bytes');
  assert.ok(receipt.lifecycle.cleanupErrors.some(value => value.includes('replaced FIFO path')));
});

test('unexpected descendants are recorded, identity-bound for cleanup and never ignored as success', async t => {
  let descendantAlive = true;
  const identity = { pid: 2147483001, startTime: 'mock-start', state: 'S' };
  const signals = [];
  const { receipt } = await failedReceipt(mockedResources(t, {
    spawnJava: () => fakeJava(),
    inspectDescendants: () => [identity],
    inspectIdentity: pid => pid === identity.pid && descendantAlive ? identity : null,
    signalDescendant(pid, signal) { signals.push({ pid, signal }); descendantAlive = false; },
  }, async () => new Promise(() => {})), /Unexpected owned Java descendant/);
  assert.deepEqual(receipt.lifecycle.observedDescendants, [identity]);
  assert.deepEqual(signals, [{ pid: identity.pid, signal: 'SIGKILL' }]);
  assert.equal(receipt.allOwnedProcessesExited, true);
  assert.deepEqual(receipt.lifecycle.survivingObservedDescendants, []);
});

test('setup directory failure retains an explicit fallback receipt without launching any process', async t => {
  const root = fs.mkdtempSync(join(os.tmpdir(), 'aibiz-addon-bridge-no-parent-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  let launched = false;
  const { receipt, directory } = await failedReceipt(withOwnedBridgeResources({
    directoryPrefix: join(root, 'missing-parent', 'attempt-'), program: '// directory failure\n',
    executable: '/never-java', argumentsForPaths: () => [], receiptBase: { mockedProcessOnly: true },
  }, async () => { throw new Error('Operation must not run'); }, {
    spawnJava() { launched = true; throw new Error('Must not launch'); },
  }), /ENOENT/);
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  assert.equal(launched, false);
  assert.equal(receipt.failure.phase, 'directory');
  assert.equal(receipt.lifecycle.receiptDirectoryFallbackUsed, true);
  assert.equal(receipt.allOwnedProcessesExited, true);
  assert.equal(receipt.lifecycle.launchAttempted, false);
});

test('final peak-limit failure is retained after confirmed clean child exit and never returned as success', async t => {
  const { receipt } = await failedReceipt(mockedResources(t, {
    spawnJava() {
      const child = fakeJava();
      setImmediate(() => {
        child.emit('spawn');
        child.emit('exit', 0, null);
        child.emit('close', 0, null);
      });
      return child;
    },
  }, async ({ closed, evidence }) => {
    await closed;
    evidence.closing = { peakRssKiB: 500 * 1024 };
    return { mocked: true };
  }), /memory limits exceeded/);
  assert.equal(receipt.failure.phase, 'resource-limits');
  assert.equal(receipt.lifecycle.closeEventObserved, true);
  assert.deepEqual(receipt.lifecycle.childStatus, { code: 0, signal: null });
  assert.equal(receipt.allOwnedProcessesExited, true);
  assert.equal(receipt.lifecycle.fifoUnlinked, true);
});

test('owned UI/native bridge executes only under explicit native slot opt-in', {
  skip: process.env.AIBIZ_ADDON_UI_NATIVE_SLOT_RELEASED !== '1' &&
    'Native slot is gated; static/light tests do not start JVM',
}, async () => {
  const result = await runProductAddonUiBridge({ slotReleased: true });
  assert.equal(result.allOwnedProcessesExited, true);
  assert.equal(result.actualHttpOrBrowserAcceptance, false);
  assert.ok(result.results.some(row => row.id === 'provider-native-commit-and-normal-refresh'));
  assert.ok(result.results.some(row => row.id === 'malformed-visible-reader-native-denied'));
  assert.ok(result.results.some(row => row.id === 'normal-cancel-zero-native-calls'));
  console.log(JSON.stringify(result));
});
