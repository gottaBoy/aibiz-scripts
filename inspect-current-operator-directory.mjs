#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import Module, { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const artifacts = path.join(workspace, '.artifacts');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const sourcePaths = [
  'scripts/inspect-current-operator-directory.mjs',
  'scripts/tests/current-operator-directory.test.mjs',
  'plm-e2e/tests/current-owned-product-helper.ts',
  'plm/model/PSCODELISTS/SysOperator.json',
  'ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/codelist/CloudCodeListRuntime.java',
  'ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/codelist/OperatorCodeListRuntime.java',
];
const credentialFiles = {
  ordinary: 'native-actors-run-20261124-r7/ordinary.credentials.private.json',
  readonly: 'native-actors-run-20261124-r7/readonly.credentials.private.json',
  crossorg: 'native-crossorg-20261124-r1/crossorg.credentials.private.json',
};
export const operatorDirectoryUrl = 'http://127.0.0.1:30000/dictionaries/codelist/SysOperator';

export function validateCurrentOperatorDirectory(value) {
  assert.ok(value && typeof value === 'object' && !Array.isArray(value));
  assert.equal(value.code, 'SysOperator');
  const items = value.items ?? [];
  assert.ok(Array.isArray(items) && items.length <= 1000);
  const seen = new Set();
  for (const item of items) {
    assert.ok(item && typeof item === 'object' && !Array.isArray(item));
    assert.ok(typeof item.value === 'string' && item.value.length > 0);
    assert.ok(typeof item.text === 'string' && item.text.length > 0);
    assert.equal(seen.has(item.value), false, 'Duplicate operator identity');
    seen.add(item.value);
    for (const key of Object.keys(item)) {
      assert.ok(['value', 'text', 'id', 'label', 'iconclass', 'iconurl', 'color', 'bkcolor',
        'cls', 'disabled'].includes(key), 'Unreviewed operator response field');
    }
    if (Object.hasOwn(item, 'id')) assert.equal(item.id, item.value);
    if (Object.hasOwn(item, 'label')) assert.equal(item.label, item.text);
  }
  return items;
}

export function inspectOperatorDirectoryActors(observations) {
  const summaries = [];
  for (const observation of observations) {
    const { identity } = observation;
    for (const key of ['srfuserid', 'srfpersonid', 'srfdcid', 'srforgid', 'srfusername']) {
      assert.ok(typeof identity[key] === 'string' && identity[key].length > 0,
        'A native selected employee context is required');
    }
    assert.equal(identity.srfuserid, identity.srfpersonid);
    const own = observation.items.filter(item => item.value === identity.srfpersonid);
    const foreignActors = observations.filter(other =>
      other.identity.srfdcid !== identity.srfdcid || other.identity.srforgid !== identity.srforgid);
    summaries.push({
      role: observation.role, items: observation.items.length,
      currentPersonMatches: own.length,
      currentPersonDisplayMatches: own.length === 1 && own[0].text === identity.srfusername,
      foreignConfiguredActorsPresent: foreignActors.filter(other =>
        observation.items.some(item => item.value === other.identity.srfpersonid)).length,
    });
  }
  return summaries;
}

function privateJson(filename) {
  assert.equal(fs.realpathSync(filename), filename);
  const info = fs.lstatSync(filename);
  assert.ok(info.isFile() && info.nlink === 1 && info.uid === process.geteuid() &&
    (info.mode & 0o077) === 0 && info.size < 4 * 1024 * 1024);
  const bytes = fs.readFileSync(filename);
  return { value: JSON.parse(bytes), sha256: digest(bytes) };
}

function helper() {
  const require = createRequire(path.join(workspace, 'plm-e2e/package.json'));
  const ts = require('typescript');
  const filename = path.join(workspace, 'plm-e2e/tests/current-owned-product-helper.ts');
  const module = new Module(filename);
  module.filename = filename;
  module.paths = Module._nodeModulePaths(path.dirname(filename));
  module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
      esModuleInterop: true },
  }).outputText, filename);
  return { ...module.exports, playwright: require('@playwright/test') };
}

export async function inspectCurrentOperatorDirectory({ output }) {
  const directory = path.resolve(output);
  assert.equal(fs.realpathSync(path.dirname(directory)), artifacts);
  assert.match(path.basename(directory), /^current-operator-directory-[a-zA-Z0-9-]+$/);
  assert.equal(fs.existsSync(directory), false, 'Retain previous observations');
  fs.mkdirSync(directory, { mode: 0o700 });
  const write = (relative, bytes) => {
    const filename = path.join(directory, relative);
    fs.mkdirSync(path.dirname(filename), { recursive: true, mode: 0o700 });
    fs.writeFileSync(filename, bytes, { flag: 'wx', mode: 0o600 });
    return { path: filename, sha256: digest(bytes) };
  };
  const report = { contract: 'current-native-operator-directory-readonly-v1',
    status: 'FAILED', startedAt: new Date().toISOString(), sourceBindings: [],
    observations: [], createdBusinessObjects: 0, sharedRuntimeModified: false,
    fullNotificationAcceptance: false, fullRoleMatrixAcceptance: false };
  const tools = helper();
  report.runtimeBefore = tools.runtimeWitness();
  for (const relative of sourcePaths) {
    const bytes = fs.readFileSync(path.join(workspace, relative));
    report.sourceBindings.push({ path: relative, sha256: digest(bytes),
      snapshot: write(`source/${relative}`, bytes).path });
  }
  const browser = await tools.playwright.chromium.launch({
    executablePath: '/usr/bin/google-chrome', headless: true,
  });
  let failure;
  try {
    for (const [index, role] of ['ordinary', 'readonly', 'crossorg', 'ordinary'].entries()) {
      const credentialPath = path.join(artifacts, credentialFiles[role]);
      const credential = privateJson(credentialPath);
      const credentials = credential.value;
      credentials.declaredRole ??= credentials.productRole ?? role;
      assert.ok(credentials.username && credentials.password);
      const relative = `${String(index + 1).padStart(2, '0')}-${role}`;
      const testInfo = { project: { name: relative,
        use: { locale: 'zh-CN', viewport: { width: 1440, height: 900 } } },
      outputPath: (...parts) => path.join(directory, relative, ...parts) };
      fs.mkdirSync(testInfo.outputPath(), { mode: 0o700 });
      const evidence = tools.createProductEvidence(testInfo, 'operator-directory-readonly', credentials);
      evidence.contract = 'operator-directory-normal-ui-context-v1';
      let session;
      let iterationFailure;
      try {
        session = await tools.loginProductSession(browser, credentials, evidence, 'zh-CN', testInfo,
          { businessEventMode: 'observe' });
        const projection = await session.identity();
        const appdata = await session.request('GET', '/appdata');
        assert.ok(appdata?.context, 'Declared native appdata must return the full employee context');
        const identity = appdata.context;
        for (const [key, value] of Object.entries(projection)) assert.equal(identity[key] ?? null, value);
        tools.validateProductIdentity(identity, await session.headers(), credentials);
        const appdataBinding = write(`${relative}/native-appdata.private.json`,
          `${JSON.stringify(appdata, null, 2)}\n`);
        const response = await session.context.request.get(operatorDirectoryUrl,
          { headers: await session.headers() });
        const bytes = await response.body();
        const responseFile = write(`${relative}/operator-response.private.json`, bytes);
        const observation = { role, normalUiLogin: true, identity,
          identitySource: 'declared-native-appdata-read-matching-normal-ui-projection', appdataBinding,
          credential: { path: credentialPath, sha256: credential.sha256 },
          request: { url: operatorDirectoryUrl, method: 'GET', status: response.status(),
            response: responseFile, manufacturedIdentityHeaders: false } };
        report.observations.push(observation);
        assert.equal(response.status(), 200, 'Native operator directory must succeed');
        observation.items = validateCurrentOperatorDirectory(JSON.parse(bytes));
        await session.page.waitForLoadState('networkidle');
        await session.quiet();
        evidence.unexpectedConsoleErrors = tools.classifyProductConsole(evidence).unexpected;
        for (const field of ['unexpectedConsoleErrors', 'pageErrors', 'failedRequests',
          'httpErrors', 'captureErrors']) assert.deepEqual(evidence[field], [], field);
        evidence.status = 'PASS-NORMAL-UI-AND-READONLY-DICTIONARY-OBSERVATION';
      } catch (error) {
        iterationFailure = error;
        evidence.status = 'FAILED-NORMAL-UI-OR-READONLY-DICTIONARY';
        throw error;
      } finally {
        if (session) await session.close();
        evidence.unexpectedConsoleErrors = tools.classifyProductConsole(evidence).unexpected;
        const errorFields = ['unexpectedConsoleErrors', 'pageErrors', 'failedRequests',
          'httpErrors', 'captureErrors'];
        if (errorFields.some(field => evidence[field].length > 0)) {
          evidence.status = 'FAILED-NORMAL-UI-OR-READONLY-DICTIONARY';
        }
        write(`${relative}/browser-evidence.private.json`, `${JSON.stringify(evidence, null, 2)}\n`);
        if (!iterationFailure) {
          for (const field of errorFields) {
            assert.deepEqual(evidence[field], [], `after-close:${field}`);
          }
        }
      }
    }
    report.actorChecks = inspectOperatorDirectoryActors(report.observations);
    for (const binding of report.sourceBindings) {
      assert.equal(digest(fs.readFileSync(path.join(workspace, binding.path))), binding.sha256);
    }
    report.status = report.actorChecks.every(row =>
      row.currentPersonMatches === 1 && row.currentPersonDisplayMatches &&
      row.foreignConfiguredActorsPresent === 0)
      ? 'PASS-BOUNDED-CURRENT-DIRECTORY-NOT-NOTIFICATION-ACCEPTANCE'
      : 'FAILED-CURRENT-DIRECTORY-CONTENT';
  } catch (error) {
    failure = error;
    report.failure = { name: error.name, message: String(error.message) };
  } finally {
    await browser.close();
    try {
      report.runtimeAfter = tools.runtimeWitness();
      report.runtimeEquality = tools.assertProductRuntimeUnchanged(report.runtimeBefore, report.runtimeAfter);
    } catch (error) {
      report.runtimeFailure = { name: error.name, message: String(error.message) };
      report.status = 'FAILED';
      failure ??= error;
    }
    report.finishedAt = new Date().toISOString();
    write('report.private.json', `${JSON.stringify(report, null, 2)}\n`);
  }
  if (failure) throw Object.assign(failure, { privateReport: path.join(directory, 'report.private.json') });
  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  assert.equal(process.argv.length, 3);
  const report = await inspectCurrentOperatorDirectory({ output: process.argv[2] });
  console.log(JSON.stringify({ status: report.status, actorChecks: report.actorChecks,
    createdBusinessObjects: 0, fullNotificationAcceptance: false }));
  if (report.status !== 'PASS-BOUNDED-CURRENT-DIRECTORY-NOT-NOTIFICATION-ACCEPTANCE') process.exitCode = 1;
}
