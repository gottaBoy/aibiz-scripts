#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import Module, { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkEscapedIdeaAssigneeTemplates } from './prepare-idea-assignee-template-escaping.mjs';
import {
  documentationNotificationSnapshot, documentationStableValue, pageDocumentationNotifications,
} from '../plm-e2e/tests/current-api-documentation-notifications.mjs';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const artifacts = path.join(workspace, '.artifacts');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const json = value => `${JSON.stringify(value, null, 2)}\n`;
const failureDirectory = '.artifacts/current-person-select-notify-20261129-r2/test-results/' +
  'current-person-select-nati-d1bac-t-and-cleans-its-owned-idea-person-select-zh-desktop';
export const notificationRecoveryReceipt = Object.freeze({
  evidence: `${failureDirectory}/person-select-evidence.private.json`,
  evidenceSha256: 'f363a4206a905fee16792d4d4ad40a71187b15a3fdef7b57b9f7019f454d973f',
  originalModelSha256: '382c5cf8d967ba648f7e377891c2425a3cee64c9888185c0e9231b085a0b59ef',
});

export function buildNotificationRecoveryScope(evidence) {
  assert.equal(evidence.contract, 'current-native-person-select-v1');
  assert.equal(evidence.status, 'FAILED');
  assert.match(evidence.marker ?? '', /^PS-[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
  const actor = evidence.roleAccounts.ordinary.nativeIdentity.srfuserid;
  const receiver = evidence.roleAccounts.readonly.nativeIdentity.srfuserid;
  const ideaId = evidence.cleanup.ideaId;
  const productId = evidence.productId;
  for (const id of [actor, receiver, ideaId, productId]) assert.match(id ?? '', /^[A-Za-z0-9_-]{1,100}$/);
  assert.notEqual(actor, receiver);
  assert.equal(evidence.stages.create.ideaId, ideaId);
  assert.equal(evidence.cleanup.exactKeyed404, true);
  assert.equal(evidence.cleanup.normalArchivedDeletedMarkerRows, 0);
  assert.equal(evidence.stages.create.source, 'normal-native-ui');
  assert.equal(evidence.stages.notificationTarget.targetUserId, receiver);
  assert.equal(evidence.stages.notificationTarget.selfAssignment, false);
  assert.deepEqual(evidence.stages.notificationTarget.actingUserIds, [actor, actor]);
  assert.equal(evidence.roleAccounts.readonly.normalUiLogin, true);
  assert.equal(evidence.roleAccounts.readonly.tokenInjected, false);
  const baseline = evidence.notificationSnapshots.find(row => row.role === 'readonly' && row.round === 0);
  assert.ok(baseline);
  const last = evidence.notificationSnapshots.find(row => row.role === 'readonly' && row.round === 2);
  const ids = last.retainedUnverified.map(row => row.id).sort();
  assert.equal(ids.length, 2);
  assert.equal(new Set(ids).size, 2);
  ids.forEach(id => assert.match(id, /^[A-Za-z0-9_-]{1,100}$/));
  assert.ok(ids.every(id => !baseline.before.some(row => row.id === id)));
  return Object.freeze({ marker: evidence.marker, actor, receiver, ideaId, productId, ids: Object.freeze(ids) });
}

export function validateNotificationRecoveryReceipt(bytes) {
  assert.equal(sha(bytes), notificationRecoveryReceipt.evidenceSha256,
    'The original failure receipt must remain immutable');
  const evidence = JSON.parse(bytes);
  buildNotificationRecoveryScope(evidence);
  return evidence;
}

export function validateLegacyRecoveryMessage({ scope, row, archivedRow, snapshot, expectedHtml, identity, template, idea }) {
  assert.ok(scope.ids.includes(row.id), 'Only the two immutable failure-receipt keys are eligible');
  assert.deepEqual(documentationStableValue(row), documentationStableValue(archivedRow),
    'The complete current receiver row must equal the archived row');
  assert.deepEqual(documentationNotificationSnapshot([row]), [snapshot]);
  assert.equal(row.receiver, scope.receiver);
  assert.equal(identity.srfuserid, scope.receiver);
  assert.equal(row.owner_id, scope.receiver);
  assert.equal(row.owner_type, 'PERSONAL');
  assert.equal(row.system_tag, identity.srfdcsystemid);
  assert.equal(row.content_type, 'HTML');
  assert.equal(row.status, 'RECEIVED');
  assert.equal(template.codeName, row.message_type);
  assert.ok(['idea_assignee', 'idea_assignee_cancel'].includes(row.message_type));
  assert.equal(row.content, expectedHtml, 'Native legacy FreeMarker rendering must match byte for byte');
  assert.equal(idea.id, scope.ideaId);
  assert.equal(idea.product_id, scope.productId);
  assert.equal(idea.create_man, scope.actor);
  assert.equal(idea.update_man, scope.actor);
  assert.equal(idea.title, `${scope.marker} 需求🙂 e\u0301 ' " \\`);
  assert.equal(row.create_time, idea.update_time);
  assert.equal(row.timestamp, idea.update_time);
  const fill = text => text.replaceAll('${data.id}', scope.ideaId).replaceAll('${data.product_id}', scope.productId);
  assert.equal(row.url, fill(template.taskUrl));
  assert.equal(row.mobile_url, fill(template.mobTaskUrl));
  return row;
}

function loadArchivedRows(evidence, scope) {
  const trace = path.join(workspace, failureDirectory, 'trace.zip');
  const zipRead = name => {
    assert.match(name, /^(?:\d+-trace\.network|resources\/[a-f0-9]+\.(?:json|dat))$/);
    return execFileSync('unzip', ['-p', trace, name], { maxBuffer: 16 * 1024 * 1024 });
  };
  const entries = execFileSync('unzip', ['-Z1', trace], { encoding: 'utf8', maxBuffer: 1024 * 1024 })
    .split('\n').filter(name => /^\d+-trace\.network$/.test(name));
  const cache = new Map();
  const observed = [];
  for (const entry of entries) {
    for (const line of zipRead(entry).toString().trim().split('\n')) {
      if (!line) continue;
      const record = JSON.parse(line).snapshot;
      if (!record || record.response.status !== 200 || !record.response.content.size) continue;
      const pathname = new URL(record.request.url).pathname;
      if (!pathname.endsWith(`/${scope.ideaId}`) && !pathname.endsWith('/fetch_cur_receiver')) continue;
      const name = record.response.content._file;
      if (!cache.has(name)) cache.set(name, zipRead(name));
      const bytes = cache.get(name);
      const bound = evidence.apiResponses.some(row => row.path === pathname &&
        row.method === record.request.method && row.status === 200 && row.sha256 === sha(bytes));
      if (!bound) continue;
      observed.push({ entry, resource: name, method: record.request.method, path: pathname,
        time: record.startedDateTime, bodySha256: sha(bytes), value: JSON.parse(bytes) });
    }
  }
  const messages = scope.ids.map(id => {
    const rows = observed.flatMap(row => Array.isArray(row.value) ? row.value : [])
      .filter(row => row.id === id);
    assert.ok(rows.length > 0, 'The immutable receipt must bind the archived raw receiver response');
    rows.forEach(row => assert.deepEqual(documentationStableValue(row), documentationStableValue(rows[0])));
    return rows[0];
  });
  const snapshots = evidence.notificationSnapshots.find(row => row.role === 'readonly' && row.round === 2)
    .retainedUnverified;
  assert.deepEqual(documentationNotificationSnapshot(messages), snapshots);
  const ideas = messages.map(message => {
    const rows = observed.filter(row => row.value.id === scope.ideaId &&
      row.value.update_time === message.create_time);
    assert.ok(rows.length > 0, 'Each message time must bind an original successful idea response');
    const idea = rows[0].value;
    assert.equal(idea.assignee_id ?? null, message.message_type === 'idea_assignee' ? scope.receiver : null);
    return idea;
  });
  return { messages, ideas, snapshots, traceSha256: sha(fs.readFileSync(trace)),
    boundResponses: observed.map(({ value, ...row }) => row) };
}

function renderLegacyMessages(directory, archived, scope, write) {
  const source = fs.readFileSync(path.join(workspace, 'plm/model/PSSYSTEM.json'));
  const original = checkEscapedIdeaAssigneeTemplates(source).original;
  assert.equal(sha(original), notificationRecoveryReceipt.originalModelSha256);
  const system = JSON.parse(original);
  const codeListSourcePath = 'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/runtime/codelist/CodeListRuntimeBase.java';
  const codeListSource = fs.readFileSync(path.join(workspace, codeListSourcePath));
  assert.ok(codeListSource.includes('String.format("无法获取值[%1$s]对应的代码项", strItemValue)'));
  const actorFallback = `无法获取值[${scope.actor}]对应的代码项`;
  const rows = archived.messages.map((message, index) => {
    const template = system.getAllPSSysMsgTempls.find(row => row.codeName === message.message_type);
    assert.ok(template);
    return { id: message.id, template, data: { ...archived.ideas[index], update_mantext: actorFallback } };
  });
  const dependencyPath = '.artifacts/plm-publication-provider-candidate-20261123-r4/report.private.json';
  const dependencyBytes = fs.readFileSync(path.join(workspace, dependencyPath));
  assert.equal(sha(dependencyBytes), '57b4be760a3f0ec4e90d14fa851bee318ad337206b65fe5df74fa2fbabe65b24');
  const dependency = JSON.parse(dependencyBytes);
  dependency.dependencies.forEach(row => assert.equal(sha(fs.readFileSync(row.file)), row.sha256));
  write('legacy-input.private.json', json({ rows }));
  write('legacy-render.groovy', String.raw`
import groovy.json.JsonSlurper
import groovy.json.JsonOutput
import java.text.SimpleDateFormat
class LegacyNotificationProbe extends net.ibizsys.runtime.msg.SysMsgTemplRuntime {
  LegacyNotificationProbe(String source) { this.setContent(source); this.prepareFreeMarkerEngine() }
  @Override
  net.ibizsys.runtime.ISystemRuntime getSystemRuntime() {
    return [getSystemRTScriptContext:{ -> null }] as net.ibizsys.runtime.ISystemRuntime
  }
  String render(Map data) { return this.getTemplContent(TEMPL_CONTENT, data, null) }
}
TimeZone.setDefault(TimeZone.getTimeZone("Asia/Shanghai"))
def input = new JsonSlurper().parse(new File(args[0]))
def rows = input.rows.collect { row ->
  def format = new SimpleDateFormat("yyyy-MM-dd HH:mm:ss")
  row.data.update_time = format.parse(row.data.update_time)
  [id:row.id, html:new LegacyNotificationProbe(row.template.content).render(row.data)]
}
println JsonOutput.toJson([rows:rows, engine:"real-SysMsgTemplRuntime-legacy-negative-control",
  freemarkerVersion:freemarker.template.Configuration.getVersion().toString()])
`);
  const result = spawnSync(dependency.compilation.command.executable,
    ['-Xmx512m', '-XX:ActiveProcessorCount=2', '-Dgroovy.grape.enable=false',
      '-cp', dependency.dependencies.map(row => row.file).join(path.delimiter), 'groovy.ui.GroovyMain',
      path.join(directory, 'legacy-render.groovy'), path.join(directory, 'legacy-input.private.json')],
    { encoding: 'utf8', timeout: 60000, maxBuffer: 4 * 1024 * 1024 });
  write('legacy-render.stdout.private.log', result.stdout ?? '');
  write('legacy-render.stderr.private.log', result.stderr ?? '');
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0);
  const rendered = JSON.parse(result.stdout.trim().split('\n').at(-1));
  assert.equal(rendered.rows.length, 2);
  return { rows: rows.map(row => ({ ...row, expectedHtml: rendered.rows.find(item => item.id === row.id).html })),
    sourceSha256: sha(source), originalModelSha256: sha(original),
    actorFallbackSource: { path: codeListSourcePath, sha256: sha(codeListSource) },
    actorDisplayFailureAcceptedAsFeature: false, nativeEngine: rendered.engine,
    freemarkerVersion: rendered.freemarkerVersion, dependencyReceiptSha256: sha(dependencyBytes) };
}

function loadUiHelper() {
  const helperPath = path.join(workspace, 'plm-e2e/tests/current-owned-product-helper.ts');
  const ts = createRequire(path.join(workspace, 'plm-e2e/package.json'))('typescript');
  const compiled = ts.transpileModule(fs.readFileSync(helperPath, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const helper = new Module(helperPath);
  helper.filename = helperPath;
  helper.paths = Module._nodeModulePaths(path.dirname(helperPath));
  helper._compile(compiled, helperPath);
  return helper.exports;
}

export async function recoverPersonSelectNotifications(output, { apply = false } = {}) {
  const directory = path.resolve(output);
  assert.equal(path.dirname(directory), artifacts);
  assert.match(path.basename(directory), /^person-select-notification-recovery-[a-z0-9-]+$/);
  assert.equal(fs.existsSync(directory), false);
  assert.equal(fs.realpathSync(artifacts), artifacts);
  const originalBytes = fs.readFileSync(path.join(workspace, notificationRecoveryReceipt.evidence));
  const originalEvidence = validateNotificationRecoveryReceipt(originalBytes);
  const scope = buildNotificationRecoveryScope(originalEvidence);
  fs.mkdirSync(directory, { mode: 0o700 });
  const write = (name, bytes) => {
    const target = path.join(directory, name);
    fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
    fs.writeFileSync(target, bytes, { flag: 'wx', mode: 0o600 });
  };
  const report = { contract: 'person-select-exact-legacy-notification-recovery-v1', status: 'FAILED',
    originalEvidence: { path: notificationRecoveryReceipt.evidence,
      sha256: notificationRecoveryReceipt.evidenceSha256, unchanged: false,
      originalCleanupPassScope: 'idea-cleanup-only-two-notifications-retained' },
    messageDeliveryAcceptance: false, templateRuntimeAcceptance: false, fullB01Acceptance: false,
    databaseWriteCount: 0, serviceMutations: 0, ownReceiverMessageDeletes: [], apply };
  let browser;
  let session;
  try {
    const archived = loadArchivedRows(originalEvidence, scope);
    const legacy = renderLegacyMessages(directory, archived, scope, write);
    const identity = originalEvidence.roleAccounts.readonly.nativeIdentity;
    legacy.rows.forEach((row, index) => validateLegacyRecoveryMessage({ scope, row: archived.messages[index],
      archivedRow: archived.messages[index], snapshot: archived.snapshots.find(item => item.id === row.id),
      expectedHtml: row.expectedHtml, identity, template: row.template, idea: archived.ideas[index] }));
    write('archived-rows.private.json', json(archived));
    report.legacy = { ...legacy, rows: legacy.rows.map(({ id, expectedHtml }) => ({ id, htmlSha256: sha(expectedHtml) })) };
    if (apply) {
      const helper = loadUiHelper();
      const credentialPath = path.join(artifacts, 'native-actors-run-20261124-r7/readonly.credentials.private.json');
      const stat = fs.statSync(credentialPath);
      assert.equal(stat.mode & 0o077, 0);
      const credentials = JSON.parse(fs.readFileSync(credentialPath));
      const testInfo = { project: { name: 'notification-recovery-zh-desktop',
        use: { locale: 'zh-CN', viewport: { width: 1440, height: 900 } } },
      outputPath: (...parts) => path.join(directory, ...parts) };
      const evidence = helper.createProductEvidence(testInfo, scope.marker, credentials);
      const { chromium } = createRequire(path.join(workspace, 'plm-e2e/package.json'))('@playwright/test');
      browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
      session = await helper.loginProductSession(browser, credentials, evidence, 'zh-CN', testInfo,
        { businessEventMode: 'observe' });
      const currentIdentity = await session.identity();
      assert.deepEqual(currentIdentity, identity);
      const request = async (method, suffix, data) => {
        assert.ok(suffix.startsWith('/') && !suffix.includes('..'));
        const response = await session.context.request.fetch(`${helper.productOrigin}${helper.productApi}${suffix}`,
          { method, headers: await session.headers(), ...(data === undefined ? {} : { data }) });
        const raw = await response.body();
        const value = raw.length ? JSON.parse(raw) : null;
        evidence.apiResponses.push({ method, path: `${helper.productApi}${suffix}`, status: response.status(),
          bytes: raw.length, sha256: sha(raw), source: 'normal-ui-issued-headers-exact-recovery' });
        return { status: response.status(), headers: response.headers(), value };
      };
      const before = await pageDocumentationNotifications(request, currentIdentity);
      assert.deepEqual(before.filter(row => row.content?.includes(scope.marker)).map(row => row.id).sort(), [...scope.ids].sort());
      const check = row => {
        const index = archived.messages.findIndex(item => item.id === row.id);
        validateLegacyRecoveryMessage({ scope, row, archivedRow: archived.messages[index],
          snapshot: archived.snapshots.find(item => item.id === row.id), expectedHtml: legacy.rows[index].expectedHtml,
          identity: currentIdentity, template: legacy.rows[index].template, idea: archived.ideas[index] });
      };
      before.filter(row => scope.ids.includes(row.id)).forEach(check);
      for (const id of scope.ids) {
        const response = await request('GET', `/extension/internal_messages/${id}`);
        assert.equal(response.status, 200);
        check(response.value);
      }
      const refreshed = await pageDocumentationNotifications(request, currentIdentity);
      assert.deepEqual(documentationStableValue(refreshed), documentationStableValue(before));
      write('before-delete.private.json', json({ rows: before, identity: currentIdentity,
        keys: scope.ids, originalEvidenceSha256: notificationRecoveryReceipt.evidenceSha256,
        exactLegacyNativeRendering: true }));
      for (const id of scope.ids) {
        const current = await request('GET', `/extension/internal_messages/${id}`);
        assert.equal(current.status, 200);
        check(current.value);
        assert.equal((await request('DELETE', `/extension/internal_messages/${id}`)).status, 200);
        assert.equal((await request('GET', `/extension/internal_messages/${id}`)).status, 404);
        report.ownReceiverMessageDeletes.push({ id, deleteStatus: 200, exactKeyedReadbackStatus: 404 });
      }
      const after = await pageDocumentationNotifications(request, currentIdentity);
      assert.deepEqual(documentationStableValue(after), documentationStableValue(before.filter(row => !scope.ids.includes(row.id))));
      write('after-delete.private.json', json({ rows: after, unrelatedReceiverRowsPreserved: true }));
      await session.close();
      session = undefined;
      evidence.unexpectedConsoleErrors = helper.classifyProductConsole(evidence).unexpected;
      assert.equal(evidence.unexpectedConsoleErrors.length, 0);
      assert.equal(evidence.failedRequests.length, 0);
      assert.equal(evidence.pageErrors.length, 0);
      assert.equal(evidence.httpErrors.length, 0);
      assert.equal(evidence.captureErrors.length, 0);
      evidence.runtimeAfter = helper.runtimeWitness();
      evidence.runtimeComparison = helper.assertProductRuntimeUnchanged(evidence.runtimeBefore, evidence.runtimeAfter);
      write('browser-evidence.private.json', json(evidence));
      report.unrelatedReceiverRowsPreserved = true;
      report.normalUiIdentityVerified = true;
    }
    assert.ok(fs.readFileSync(path.join(workspace, notificationRecoveryReceipt.evidence)).equals(originalBytes));
    report.originalEvidence.unchanged = true;
    report.status = apply ? 'CLEANED-EXACT-TWO-LEGACY-ROWS-FEATURE-ACCEPTANCE-STILL-FAILED'
      : 'PREPARED-EXACT-LEGACY-RENDERING-NO-DELETES';
  } catch (error) {
    report.failure = error.message;
    throw error;
  } finally {
    if (session) await session.close();
    if (browser) await browser.close();
    write('report.private.json', json(report));
  }
  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const report = await recoverPersonSelectNotifications(process.argv[2], { apply: process.argv.includes('--apply') });
  console.log(json({ status: report.status, deleted: report.ownReceiverMessageDeletes.length,
    originalEvidenceUnchanged: report.originalEvidence.unchanged, messageDeliveryAcceptance: false }));
}
