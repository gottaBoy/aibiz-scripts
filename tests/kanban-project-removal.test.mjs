import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const entityRoot = 'plm/model/PSMODULES/ProjMgmt/PSDATAENTITIES/';
const logicPath = `${entityRoot}board/PSDELOGICS/before_remove.json`;
const relationPath = `${entityRoot}board/PSDERS/DER1N_BOARD_PROJECT_PROJECT_ID.json`;
const hub = 'ibiz-service-hub/libs/';
const sourcePaths = [
  `${hub}ibiz-runtime/src/main/java/net/ibizsys/runtime/dataentity/CascadeRemoveContext.java`,
  `${hub}ibiz-runtime/src/main/java/net/ibizsys/runtime/dataentity/DataEntityRuntimeBase.java`,
  `${hub}ibiz-modeling-core/src/test/java/net/ibizsys/runtime/dataentity/CascadeRemoveContextTest.java`,
];
const sessionSources = ['ActionSession.java', 'ActionSessionManager.java']
  .map(name => `${hub}ibiz-runtime/src/main/java/net/ibizsys/runtime/util/${name}`);
const providerPath = '.artifacts/plm-publication-provider-candidate-20261123-r4/report.private.json';
const providerSha256 = '57b4be760a3f0ec4e90d14fa851bee318ad337206b65fe5df74fa2fbabe65b24';
const read = relative => fs.readFileSync(path.join(workspace, relative), 'utf8');
const json = relative => JSON.parse(read(relative));
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const model = json(logicPath);
const nodes = new Map(model.getPSDELogicNodes.map(node => [node.codeName, node]));

test('standalone and embedded models preserve the same explicit cascade and board guard', () => {
  const board = json(`${entityRoot}board.json`);
  const project = json(`${entityRoot}project.json`);
  const relation = json(relationPath);
  assert.deepEqual(board.getAllPSDELogics.find(logic => logic.codeName === 'before_remove'), model);
  for (const embedded of [
    board.getMinorPSDERs.find(item => item.name === relation.name),
    project.getMajorPSDERs.find(item => item.name === relation.name),
  ]) assert.deepEqual(embedded, relation);
  assert.equal(relation.removeActionType, 1);
  assert.equal(relation.pickupDEFName, 'PROJECT_ID');
  assert.equal(relation.getMajorPSDataEntity.path, `${entityRoot.slice(10)}project.json`);
  for (const child of ['entry', 'swimlane']) {
    const childRelation = json(`${entityRoot}${child}/PSDERS/DER1N_${child.toUpperCase()}_BOARD_BOARD_ID.json`);
    assert.equal(childRelation.removeActionType, 1);
    assert.equal(childRelation.pickupDEFName, 'BOARD_ID');
  }
});

test('the active standalone last board still reaches the original parameterized count guard', () => {
  const get = nodes.get('DEACTION1');
  assert.equal(get.getDstPSDEAction.path,
    'PSMODULES/ProjMgmt/PSDATAENTITIES/board/PSDEACTIONS/Get.json');
  assert.equal(get.getRetPSDELogicParam.id, 'Default');
  assert.equal(get.getPSDELogicLinks[0].getDstPSDELogicNode.id, 'CheckParentCascade');
  const guard = nodes.get('CheckParentCascade');
  const branches = guard.getPSDELogicLinks;
  assert.deepEqual(branches.map(link => [
    link.getDstPSDELogicNode.id,
    link.getPSDELogicLinkGroupCond.getPSDELogicLinkConds[0].condOP,
    link.getPSDELogicLinkGroupCond.getPSDELogicLinkConds[0].paramValue,
  ]), [['END1', 'EQ', '1'], ['RAWSQLCALL1', 'NOTEQ', '1']]);
  const count = nodes.get('RAWSQLCALL1');
  assert.equal(count.sql, 'select count(1) as project_with_board_num from `board` where project_id = ?');
  assert.equal(count.getPSDELogicNodeParams[0].srcFieldName, 'PROJECT_ID');
  assert.deepEqual(count.getPSDELogicLinks.map(link => [
    link.getDstPSDELogicNode.id,
    link.getPSDELogicLinkGroupCond.getPSDELogicLinkConds[0].condOP,
    link.getPSDELogicLinkGroupCond.getPSDELogicLinkConds[0].paramValue,
  ]), [['THROWEXCEPTION1', 'EQ', '1'], ['END1', 'GT', '1']]);
  assert.equal(nodes.get('THROWEXCEPTION1').errorInfo, '项目中至少保留一个看板');
  assert.doesNotMatch(guard.code, /is_deleted|IS_DELETED|header|request|queryparam|setActionParam/);
  assert.match(guard.code, /CascadeRemoveContext\.isActive\(project, projectId, relation, board\)/);
  assert.match(guard.code, /cascading \? 'DELETE' : 'SUBDATA'/);
  assert.match(guard.code, /testDataAccessActionIf\(actor, projectId, privilege\)/);
});

test('new scope exposes only a read API and wraps both existing cascade dispatch paths', () => {
  const scope = read(sourcePaths[0]);
  const runtime = read(sourcePaths[1]);
  assert.match(scope, /\n    static Scope open\(/);
  assert.doesNotMatch(scope, /public static Scope open/);
  assert.match(scope, /public static boolean isActive\(/);
  assert.match(scope, /scope\.session == ActionSessionManager\.getCurrentSession\(\)/);
  assert.match(scope, /scope\.parent == parent && scope\.child == child/);
  assert.match(scope, /Objects\.equals\(scope\.parentKey, parentKey\)/);
  assert.match(scope, /Objects\.equals\(relationId, relation\.getId\(\)\)/);
  assert.match(scope, /parent\.getId\(\), relation\.getMajorPSDataEntityMust\(\)\.getId\(\)/);
  assert.equal((runtime.match(/try \(CascadeRemoveContext\.Scope scope = CascadeRemoveContext\.open\(/g) ?? []).length, 2);
  assert.doesNotMatch(scope, /setActionParam|UserContext|setUserContext|setIgnoreCheck/);
});

test('current Java runtime and actual Groovy guard cover scope isolation and denied roles', {
  timeout: 90000,
  skip: process.env.KANBAN_VERIFY_NATIVE_CANDIDATE !== '1'
    ? 'Opt in with retained private dependencies for native candidate verification.' : false,
}, t => {
  const receiptBytes = fs.readFileSync(path.join(workspace, providerPath));
  assert.equal(sha256(receiptBytes), providerSha256);
  const receipt = JSON.parse(receiptBytes);
  for (const dependency of receipt.dependencies) {
    assert.equal(sha256(fs.readFileSync(dependency.file)), dependency.sha256,
      `Sealed native dependency changed: ${path.basename(dependency.file)}`);
  }
  const output = fs.mkdtempSync(path.join(workspace, '.artifacts/kanban-project-removal-20261201-'));
  fs.chmodSync(output, 0o700);
  const classes = path.join(output, 'classes');
  fs.mkdirSync(classes, { mode: 0o700 });
  const inputs = [...sourcePaths, ...sessionSources, logicPath, relationPath,
    `${entityRoot}board.json`, `${entityRoot}project.json`,
    'scripts/tests/kanban-project-removal.test.mjs']
    .map(relative => ({ path: relative, sha256: sha256(read(relative)) }));
  const classpath = receipt.dependencies.map(item => item.file).join(path.delimiter);
  const java = receipt.compilation.command.executable;
  const javac = path.join(path.dirname(java), 'javac');
  const commands = [];
  const run = (phase, executable, args) => {
    const result = spawnSync(executable, args, {
      cwd: workspace, encoding: 'utf8', timeout: 60000, maxBuffer: 2 * 1024 * 1024,
    });
    const bytes = Buffer.from(`${result.stdout ?? ''}${result.stderr ?? ''}`);
    fs.writeFileSync(path.join(output, `${phase}.private.log`), bytes, { mode: 0o600 });
    commands.push({ phase, executable, args, status: result.status,
      signal: result.signal, logSha256: sha256(bytes) });
    assert.equal(result.error, undefined, result.error?.message);
    assert.equal(result.signal, null);
    assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
    return result.stdout;
  };
  run('compile-current', javac, ['-J-Xmx512m', '--release', '11',
    '-encoding', 'UTF-8', '-proc:none', '-cp', classpath, '-d', classes,
    ...[...sourcePaths, ...sessionSources].map(relative => path.join(workspace, relative))]);
  const result = run('current-runtime-and-guard', java, [
    '-Xmx384m', '-XX:ActiveProcessorCount=2', '-Dgroovy.grape.enable=false',
    '-cp', [classes, classpath].join(path.delimiter),
    'net.ibizsys.runtime.dataentity.CascadeRemoveContextTest', path.join(workspace, logicPath),
  ]);
  assert.match(result, /CASCADE_REMOVE_TESTS_PASSED=9 databaseExecuted=false httpExecuted=false deployed=false/);
  for (const input of inputs) assert.equal(sha256(read(input.path)), input.sha256);
  fs.writeFileSync(path.join(output, 'report.private.json'), `${JSON.stringify({
    contract: 'kanban-project-removal-source-candidate-v1', status: 'PASS_SOURCE_CANDIDATE_ONLY',
    inputs, commands, databaseExecuted: false, httpExecuted: false, deployed: false,
    cleanupOfResidualProjectExecuted: false, parentClosed: false,
  }, null, 2)}\n`, { mode: 0o600 });
  t.diagnostic(`Source candidate only; private evidence: ${path.relative(workspace, output)}`);
});
