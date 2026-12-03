import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import test from 'node:test';
import {
  BASIS, CAPS, assertFreshOutput, assertMemoryImage, boundedHash, compileUnitArguments,
  exportPinnedSources, parseStatus, readFrozenBasis, runObserved, sandboxArguments,
  serialTasks, validateBuildOutputs, validateSandbox, networkInterfacesFromProc,
  RESOLVE_EXTENSIONS, prioritizeFailures,
  observeCompileCgroup,
  forEachSequential, moduleCacheKey, pretransformModule, readModuleCache,
  readLastPhaseProgress, diagnoseNativeFailure,
} from '../build-vue3-components-runtime-candidate.mjs';

const workspace = resolve(import.meta.dirname, '../..');
const sha = value => createHash('sha256').update(value).digest('hex');
function fixture(t) {
  const directory = join(workspace, '.artifacts', `l02-shared-components-build-test-${randomUUID()}`);
  fs.mkdirSync(directory, { mode: 0o700 });
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  return directory;
}
test('frozen r11 source/tool/config inputs are read from exact receipts, with release gaps retained', () => {
  const plan = readFrozenBasis();
  assert.equal(plan.sourceCommit, BASIS.commit);
  assert.equal(plan.sourceSelection.name, 'pagination-filter');
  assert.equal(plan.sourceSelection.changedInputs.length, 2);
  assert.ok(plan.sourceSelection.changedInputs.some(row => row.path.endsWith('.scss')));
  assert.equal(plan.externalPolicy.values.includes('@floating-ui/dom'), true);
  assert.equal(plan.externalPolicy.values.includes('dayjs/locale/zh-cn'), false);
  assert.equal(plan.externalPolicy.values.includes('element-plus/dist/locale/zh-cn.mjs'), false);
  assert.ok(plan.blockers.some(row => row.code.includes('LICENSE')));
  assert.equal(plan.builderPlan.commandIsExecutableInThisDelivery, false);
});
test('fresh output refuses existing paths, traversal, aliases and unrelated artifacts', t => {
  const directory = fixture(t), root = join(workspace, '.artifacts');
  assert.throws(() => assertFreshOutput(directory), /not fresh/);
  assert.throws(() => assertFreshOutput(join(root, 'unrelated')), /match/);
  assert.throws(() => assertFreshOutput(join(directory, 'l02-shared-components-build-nested')), /direct child/);
  assert.throws(() => assertFreshOutput(join(root, '../../l02-shared-components-build-outside')), /direct child/);
  const fresh = directory + '-new';
  assert.equal(assertFreshOutput(fresh), fresh);
});
test('input hashing binds bytes and enforces bounds without parsing or execution', t => {
  const directory = fixture(t), file = join(directory, 'input.js');
  const code = 'throw new Error("not executed");';
  fs.writeFileSync(file, code);
  assert.deepEqual(boundedHash(file), { file, bytes: Buffer.byteLength(code), sha256: sha(code) });
  assert.throws(() => boundedHash(file, 3), /bound/);
  assert.throws(() => boundedHash(directory), /bound/);
});
test('immutable source export checks exact object header/mode/hash/path and preserves Unicode', t => {
  const directory = fixture(t), repo = join(directory, 'repo'), destination = join(directory, 'source');
  fs.mkdirSync(repo); fs.mkdirSync(destination);
  execFileSync('/usr/bin/git', ['init', '--quiet', repo]);
  const bytes = Buffer.from('export const label = "中文 😀 é";\n');
  const oid = execFileSync('/usr/bin/git', ['-C', repo, 'hash-object', '-w', '--stdin'], { input: bytes }).toString().trim();
  const row = { path: 'src/index.ts', mode: '100644', gitOid: oid, bytes: bytes.length, sha256: sha(bytes) };
  const files = exportPinnedSources({ source: { inputs: [row] } }, repo, destination);
  assert.equal(files[0].sha256, sha(bytes));
  assert.deepEqual(fs.readFileSync(join(destination, row.path)), bytes);
  assert.equal(fs.statSync(join(destination, row.path)).mode & 0o777, 0o400);
  for (const patch of [{ mode: '120000' }, { path: '../escape' }, { sha256: '0'.repeat(64) }, { bytes: bytes.length + 1 }])
    assert.throws(() => exportPinnedSources({ source: { inputs: [{ ...row, ...patch }] } }, repo,
      join(directory, 'other-source')));
});
test('hard compile/control budget and read-only namespace command cannot inherit permissive defaults', () => {
  const output = '/fixture/output', manifest = {
    node: { file: '/pinned/node' }, guard: { file: '/pinned/guard' }, compileUnit: 'aibiz-l02-fixture.service',
  };
  const args = compileUnitArguments(output, manifest), sandbox = sandboxArguments(output, manifest);
  assert.ok(args.includes(`--property=MemoryMax=${576 * 1024 ** 2}`));
  assert.ok(args.includes('--property=MemorySwapMax=0'));
  assert.ok(args.includes('--property=KillMode=control-group'));
  assert.ok(args.includes('--property=RuntimeMaxSec=580'));
  assert.equal(CAPS.compileBytes + CAPS.controllerBytes + 32 * 1024 ** 2, CAPS.aggregateBytes);
  assert.ok(CAPS.controllerBytes <= 192 * 1024 ** 2);
  assert.ok(sandbox.includes('--unshare-all') && sandbox.includes('--clearenv'));
  assert.deepEqual(sandbox.slice(sandbox.indexOf('--ro-bind'), sandbox.indexOf('--ro-bind') + 3), ['--ro-bind', '/', '/']);
  assert.deepEqual(sandbox.slice(sandbox.indexOf('--bind'), sandbox.indexOf('--bind') + 3), ['--bind', output, output]);
  assert.ok(sandbox.includes('/pinned/guard'));
  assert.ok(!sandbox.some(value => value.includes('node_modules=') || value === '--share-net' || value === '--tmpfs'));
});
test('namespace validation rejects host networking, writable root, routes and privilege gaps', () => {
  const manifest = { output: '/private', outerNamespaces: { mnt: 'm1', net: 'n1', pid: 'p1' } };
  const args = [
    'NoNewPrivs:\t1\nSeccomp:\t2\n',
    '1 2 0:1 / / ro - ext4 /dev/x ro\n2 1 0:1 / /private rw - ext4 /dev/x rw',
    { mnt: 'm2', net: 'n2', pid: 'p2' }, manifest, 'Iface Destination\n', ['lo'],
  ];
  assert.equal(validateSandbox(...args).hostRootReadOnly, true);
  assert.deepEqual(networkInterfacesFromProc('Inter-| Receive\nface |bytes\n lo: 0 0 0\n'), ['lo']);
  assert.throws(() => networkInterfacesFromProc('malformed'), /Malformed/);
  for (const [index, value] of [[0, 'NoNewPrivs: 0\nSeccomp: 0\n'],
    [1, args[1].replace('/ ro ', '/ rw ')], [2, { ...args[2], net: 'n1' }],
    [4, 'Iface Destination\neth0 00000000\n'], [5, ['lo', 'eth0']]]) {
    const bad = [...args]; bad[index] = value; assert.throws(() => validateSandbox(...bad));
  }
});
test('process identity parser preserves executable/start ticks and rejects main/child high-water overruns', () => {
  const fields = ['S', ...Array(18).fill('0'), '1234', ...Array(10).fill('0')];
  const image = parseStatus('VmRSS:\t100 kB\nVmHWM:\t200 kB\n', `42 (name with ) marks) ${fields.join(' ')}`,
    '/pinned/node', 'node\0--inner\0/private\0', 42);
  assert.equal(image.startTicks, '1234');
  assert.equal(assertMemoryImage(image, 42), false);
  assert.throws(() => assertMemoryImage({ ...image, hwmKiB: CAPS.mainRssKiB + 1 }, 42), /bound/);
  const child = { ...image, pid: 43, cmdline: ['node', '--transform', '/private'] };
  assert.equal(assertMemoryImage(child, 42), true);
  assert.throws(() => assertMemoryImage({ ...child, rssKiB: CAPS.childRssKiB + 1 }, 42), /bound/);
  assert.throws(() => assertMemoryImage({ ...image, pid: 45, exe: '/pinned/unknown',
    hwmKiB: CAPS.everyProcessKiB + 1 }, 42), /bound/);
});
test('sequential task queue has exactly one active operation and poisons later work on failure', async () => {
  const serial = serialTasks(), order = []; let active = 0, peak = 0;
  const jobs = [1, 2, 3].map(value => serial(async () => {
    active += 1; peak = Math.max(peak, active); order.push(value);
    await new Promise(done => setImmediate(done)); active -= 1; return value;
  }));
  assert.deepEqual(await Promise.all(jobs), [1, 2, 3]); assert.equal(peak, 1);
  assert.deepEqual(order, [1, 2, 3]);
  const denied = serialTasks(); let laterExecuted = false;
  await assert.rejects(denied(() => { throw new Error('first failure'); }), /first failure/);
  await assert.rejects(denied(() => { laterExecuted = true; }), /first failure/);
  assert.equal(laterExecuted, false);
  const interrupted = serialTasks(); let unblock, cancelledExecuted = false;
  const inFlight = interrupted(async () => new Promise(done => { unblock = done; }));
  await new Promise(done => setImmediate(done));
  const cancelled = interrupted(() => { cancelledExecuted = true; });
  interrupted.abort(new Error('resolver rejected graph'));
  unblock('existing child exited');
  assert.equal(await inFlight, 'existing child exited');
  await assert.rejects(cancelled, /resolver rejected graph/);
  await interrupted.drain();
  assert.equal(cancelledExecuted, false);
});
test('launch failure keeps an exact failed process receipt, closes handles and never hangs', async t => {
  const directory = fixture(t);
  await assert.rejects(runObserved('/does-not-exist-aibiz-l02', [], {
    output: directory, label: 'missing-child', timeoutMs: 100,
  }), /ENOENT/);
  const receipt = JSON.parse(fs.readFileSync(join(directory, 'missing-child-process.private.json')));
  assert.equal(receipt.closeObserved, true);
  assert.equal(receipt.pid, null);
  assert.match(receipt.launchError, /ENOENT/);
  assert.equal(receipt.timedOut, false);
});
test('output contracts require original namespace exports, System.register, CSS and exact external imports', () => {
  const rows = [
    { fileName: 'index.system.js', type: 'chunk', isEntry: true, bytes: 99,
      exports: ['IBizVue3', 'i18n', 'IBizPagination'], imports: ['vue', 'chunk.system.js'], dynamicImports: [] },
    { fileName: 'chunk.system.js', type: 'chunk', bytes: 99, exports: [], imports: [], dynamicImports: [] },
    { fileName: 'index.css', type: 'asset', bytes: 10 },
  ];
  const read = () => Buffer.from('System.register([], function() { return { execute() {} }; });');
  validateBuildOutputs(rows, read, ['vue']);
  assert.throws(() => validateBuildOutputs(rows.slice(0, 2), read, ['vue']), /CSS/);
  assert.throws(() => validateBuildOutputs([{ ...rows[0], exports: [] }, ...rows.slice(1)], read, ['vue']), /exports/);
  assert.throws(() => validateBuildOutputs(rows, () => Buffer.from('export {}'), ['vue']), /match/);
  assert.throws(() => validateBuildOutputs([{ ...rows[0], imports: ['vue/subpath'] }, ...rows.slice(1)], read, ['vue']),
    /Unexpected output import/);
});
test('pinned real resolver handles relative/dynamic/directory TSX while preserving original extension precedence', async t => {
  const directory = fixture(t), plan = readFrozenBasis();
  const load = name => {
    const tool = plan.tools.find(row => row.name === name);
    assert.equal(boundedHash(tool.entry).sha256, tool.entrySha256);
    return createRequire(tool.entry)(tool.entry);
  };
  const rollup = load('rollup'), resolver = load('@rollup/plugin-node-resolve'), bundleRows = [];
  fs.mkdirSync(join(directory, 'folder'));
  for (const [file, code] of Object.entries({
    'entry.js': `export { relative } from './relative'; export { directory } from './folder';
      export { winner } from './ambiguous'; export const lazy = () => import('./dynamic');`,
    'relative.tsx': 'export const relative = 1;',
    'dynamic.tsx': 'export const dynamic = 2;',
    'folder/index.tsx': 'export const directory = 3;',
    'ambiguous.ts': 'export const winner = "original-ts";',
    'ambiguous.tsx': 'export const winner = "tsx-must-not-shadow-ts";',
  })) fs.writeFileSync(join(directory, file), code);
  assert.deepEqual(RESOLVE_EXTENSIONS, ['.cjs', '.mjs', '.js', '.ts', '.tsx']);
  const bundle = await rollup.rollup({
    input: join(directory, 'entry.js'),
    plugins: [resolver.nodeResolve({ browser: false, extensions: RESOLVE_EXTENSIONS }),
      { name: 'record-real-resolved-fixture', load(id) { bundleRows.push(id); return null; } }],
  });
  try {
    const output = await bundle.generate({ format: 'system' });
    assert.ok(bundleRows.includes(join(directory, 'relative.tsx')));
    assert.ok(bundleRows.includes(join(directory, 'dynamic.tsx')));
    assert.ok(bundleRows.includes(join(directory, 'folder/index.tsx')));
    assert.ok(bundleRows.includes(join(directory, 'ambiguous.ts')));
    assert.ok(!bundleRows.includes(join(directory, 'ambiguous.tsx')));
    const code = output.output.filter(row => row.type === 'chunk').map(row => row.code).join('\n');
    assert.ok(code.includes('original-ts')); assert.ok(!code.includes('tsx-must-not-shadow-ts'));
    assert.ok(output.output.some(row => row.type === 'chunk' && !row.isEntry));
  } finally { await bundle.close(); }
});
test('primary native compile error stays visible alongside a cgroup exit race or monitor failure', () => {
  const native = { message: 'UNRESOLVED_IMPORT: ./real', code: 'PLUGIN_ERROR' };
  const monitor = Object.assign(new Error('cgroup disappeared'), { code: 'ENOENT' });
  const failures = prioritizeFailures(native, monitor);
  assert.equal(failures.primaryFailure, native);
  assert.equal(failures.monitorFailure.code, 'ENOENT');
  assert.equal(prioritizeFailures(null, monitor).primaryFailure.message, 'cgroup disappeared');
  assert.equal(prioritizeFailures(null, null), null);
});
test('only vanished compile-cgroup file reads with confirmed exit qualify as harmless monitoring exit races', () => {
  const path = '/sys/fs/cgroup/owned-compile.service';
  const missing = file => Object.assign(new Error('missing'), { code: 'ENOENT', path: file });
  const failedRead = error => () => { throw error; };
  const valid = { max: CAPS.compileBytes, pids: [1] };
  assert.deepEqual(observeCompileCgroup(path, () => valid, () => { throw new Error('unused'); }),
    { snapshot: valid, removedAfterExit: false });
  for (const ActiveState of ['inactive', 'failed']) {
    const result = observeCompileCgroup(path, failedRead(missing(join(path, 'memory.max'))),
      () => ({ MainPID: '0', ActiveState }));
    assert.equal(result.removedAfterExit, true);
    assert.equal(result.snapshot, null);
  }
  const absent = missing(join(path, 'memory.events'));
  for (const state of [{ MainPID: '1', ActiveState: 'active' }, { MainPID: '0', ActiveState: 'active' },
    { MainPID: '0', ActiveState: 'deactivating' }, { ActiveState: 'inactive' },
    { MainPID: '', ActiveState: 'inactive' }, { MainPID: false, ActiveState: 'failed' }])
    assert.throws(() => observeCompileCgroup(path, failedRead(absent), () => state), error => error === absent);
  const inspection = Object.assign(new Error('unit inspection refused'), { code: 'EACCES' });
  assert.throws(() => observeCompileCgroup(path, failedRead(absent), () => { throw inspection; }),
    error => error === absent && error.exitInspectionFailure.code === 'EACCES');
  let unitInspected = false;
  for (const error of [missing('/proc/123/status'), missing('/sys/fs/cgroup/another.service/memory.max'),
    Object.assign(new Error('denied'), { code: 'EACCES', path: join(path, 'memory.max') }),
    missing(join(path, 'unexpected-file'))])
    assert.throws(() => observeCompileCgroup(path, failedRead(error),
      () => { unitInspected = true; return { MainPID: '0', ActiveState: 'inactive' }; }), caught => caught === error);
  assert.equal(unitInspected, false);
});
test('phased cache module contract keeps code/maps on disk and calls only one controlled transform adapter at a time', async t => {
  const directory = fixture(t);
  fs.mkdirSync(join(directory, 'cache')); fs.mkdirSync(join(directory, 'jobs'));
  const file = join(directory, 'fixture.tsx'), source = 'export const node = <ion-test title="中文 😀" />;';
  fs.writeFileSync(file, source);
  const row = { file, sha256: sha(source), bytes: Buffer.byteLength(source) };
  const manifest = { builderSha256: 'a'.repeat(64), esbuild: { file: '/fixture/esbuild' }, node: { file: '/fixture/node' } };
  const calls = [], map = { version: 3, sources: ['fixture.tsx'], sourcesContent: [source], mappings: '' };
  let active = 0, peak = 0;
  const controlledAdapter = async (executable, args, options) => {
    active += 1; peak = Math.max(peak, active); calls.push(executable);
    await new Promise(done => setImmediate(done));
    if (executable === manifest.esbuild.file) {
      assert.ok(args.includes('--jsx=preserve'));
      assert.ok(args.includes('--target=es2020,edge79,firefox67,chrome64,safari12'));
      const output = args.find(value => value.startsWith('--outfile=')).slice('--outfile='.length);
      fs.writeFileSync(output, 'export const node = <ion-test title="中文 😀" />;');
      fs.writeFileSync(output + '.map', JSON.stringify(map));
      fs.writeFileSync(join(directory, options.label + '-process.private.json'), '{"code":0,"fixture":true}');
    } else {
      assert.equal(executable, manifest.node.file);
      assert.equal(args[0], '--max-old-space-size=128');
      const job = JSON.parse(fs.readFileSync(args.at(-1)));
      assert.equal(job.kind, 'babel'); assert.ok(job.inputMap.endsWith('.map'));
      fs.writeFileSync(job.destination, 'export const node = h("ion-test", {title:"中文 😀"});');
      fs.writeFileSync(job.destination + '.map', JSON.stringify(map));
      fs.writeFileSync(job.receipt, '{"ok":true,"fixture":true}');
    }
    active -= 1;
    return { code: 0, signal: null, timedOut: false, closeObserved: true };
  };
  const record = await pretransformModule(directory, manifest, row, 0, controlledAdapter);
  assert.deepEqual(calls, ['/fixture/esbuild', '/fixture/node']); assert.equal(peak, 1);
  assert.equal(typeof record.code.file, 'string'); assert.equal(record.code.code, undefined);
  const cached = readModuleCache(directory, row, manifest.builderSha256);
  assert.equal(cached.code.sha256, sha(fs.readFileSync(cached.code.file)));
  assert.deepEqual(JSON.parse(fs.readFileSync(cached.map.file)), map);
  assert.ok(fs.readFileSync(cached.code.file, 'utf8').includes('中文 😀'));
  assert.notEqual(moduleCacheKey(file, row.sha256, 'b'.repeat(64)), cached.key);
  assert.notEqual(moduleCacheKey(file, 'c'.repeat(64), manifest.builderSha256), cached.key);
  fs.appendFileSync(cached.code.file, '\nchanged');
  assert.throws(() => readModuleCache(directory, row, manifest.builderSha256), /Cache drift/);
});
test('a failed prepass module cannot commit a cache record or enqueue a Babel transform', async t => {
  const directory = fixture(t); fs.mkdirSync(join(directory, 'cache')); fs.mkdirSync(join(directory, 'jobs'));
  const file = join(directory, 'failed.tsx'); fs.writeFileSync(file, 'const node = <ion-test />;');
  const row = boundedHash(file), manifest = { builderSha256: 'd'.repeat(64),
    esbuild: { file: '/fixture/esbuild' }, node: { file: '/fixture/node' } };
  let calls = 0;
  await assert.rejects(pretransformModule(directory, manifest, row, 0, async () => {
    calls += 1; return { code: 7, signal: null, timedOut: false };
  }), /esbuild failed/);
  assert.equal(calls, 1);
  assert.deepEqual(fs.readdirSync(join(directory, 'cache')), []);
  assert.deepEqual(fs.readdirSync(join(directory, 'jobs')), []);
});
test('source prepass consumes lazily and retains one in-flight payload rather than a graph-sized promise queue', async () => {
  let created = 0, completed = 0, peakOutstanding = 0;
  function* sourceModules() {
    for (let index = 0; index < 40; index += 1) {
      created += 1; peakOutstanding = Math.max(peakOutstanding, created - completed);
      yield { index, payload: Buffer.alloc(65536, index) };
    }
  }
  const result = await forEachSequential(sourceModules(), async (row, index) => {
    assert.equal(row.index, index); assert.equal(created - completed, 1);
    await new Promise(done => setImmediate(done));
    assert.equal(row.payload.length, 65536); completed += 1;
  });
  assert.equal(result, 40); assert.equal(peakOutstanding, 1);
  assert.equal(completed, created);
});
test('bounded phase diagnostics survive missing/partial progress and identify native heap abort without claiming a pass', t => {
  const directory = fixture(t), file = join(directory, 'phase-progress.private.jsonl');
  assert.equal(readLastPhaseProgress(directory), null);
  fs.writeFileSync(file, '{"phase":"source-prepass","completed":1}\n{"phase":"link","event":"start"}\n{"partial":');
  assert.equal(readLastPhaseProgress(directory).phase, 'link');
  const failed = diagnoseNativeFailure('FATAL ERROR: Reached heap limit JavaScript heap out of memory', 134,
    readLastPhaseProgress(directory));
  assert.equal(failed.code, 'V8_HEAP_EXHAUSTED'); assert.equal(failed.phase, 'link');
  const variant = 'Ineffective mark-compacts near heap limit Allocation failed - JavaScript heap out of memory';
  const exactVariant = diagnoseNativeFailure(`FATAL ERROR: ${variant}\n----- Native stack trace -----`, 134,
    { phase: 'link' });
  assert.equal(exactVariant.code, 'V8_HEAP_EXHAUSTED');
  assert.equal(exactVariant.message, variant);
  assert.equal(exactVariant.phase, 'link');
  assert.equal(diagnoseNativeFailure('', 1, null).phase, 'UNKNOWN');
  assert.equal(diagnoseNativeFailure('', 0, null), null);
  fs.truncateSync(file, 4 * 1024 ** 2 + 1);
  assert.throws(() => readLastPhaseProgress(directory), /bound/);
});
test('maintained executor has direct native CLI transforms, no hidden build services and no package CLI', () => {
  const source = fs.readFileSync(join(workspace, 'scripts/build-vue3-components-runtime-candidate.mjs'), 'utf8');
  assert.ok(source.includes("browser: false, extensions: RESOLVE_EXTENSIONS"));
  assert.ok(source.includes("configFile: false, babelrc: false"));
  assert.ok(source.includes("tag.startsWith('ion-')"));
  assert.ok(source.includes("failOnError: true"));
  assert.ok(source.includes("process.execve('/usr/bin/systemd-run'"));
  assert.ok(source.includes('UNEXPECTED_TOOL_CHILD_OR_WORKER'));
  assert.ok(source.includes("phaseExec(output, 'source-prepass', manifest)"));
  assert.ok(source.includes("phaseExec(output, 'link', manifest)"));
  assert.ok(source.includes("kind: 'verified-disk-cache'"));
  assert.ok(source.includes("const record = manifest.toolEntries.find"));
  assert.equal(source.includes("tool(manifest, '@ibiz-template/cli')"), false);
  assert.equal(source.includes('--service='), false);
  assert.equal(source.includes('writeFileSync(join(workspace'), false);
});
