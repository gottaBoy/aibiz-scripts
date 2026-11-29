#!/usr/bin/env node

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { gunzipSync } from 'node:zlib';
import { requestOwnedA01 } from './owned-a01-root-http.mjs';

const workspaceDefault = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
export const A01_FAILURE_INPUTS = Object.freeze({
  baseline: '.artifacts/owned-a01-host-replay-20261129-r7',
  failed: '.artifacts/owned-a01-host-replay-20261130-current-access-r1',
  baselineReport: 'bbd95f495eb1fa6c6ace1717b161ecda5d43d5254a5eb10a9a628134464d2fd5',
  failedReport: 'bbf53de6158c89c0e2d93d423253a165b473a08948ae9be6d483a2d3196b65ea',
  baselineCampaign: '02b8431feea5129f0f53f8216b56fc1e36a50b14698382da0c3f033bca032fdf',
  failedCampaign: 'e1fe21afc6d8d3e4af1cee086d24d1c12edeffe0b73123ef458cb8cd5ef74623',
  driver: '98b50b32bcc18fbb735effdfbbe37af8b73b8a18f4e9e67d36716bf3e58d3063',
  candidate: '2e1883791fde6d4bd92d5c4c78ec69f638bdd6daf3c7f1f0c4687230b29d4fa0',
  candidateReceipt: '4450fc34ef0b7713f96c3e6dfa8db21099fea3d1a91ac9d8a010c6f9a0487b26',
});

export function tokenWindowUpperBound(loginBoundary, lastSnapshot, lifetimeSeconds = 20) {
  assert.equal(lifetimeSeconds, 20, 'This diagnosis is bound to the unchanged native token lifetime');
  const received = loginBoundary?.after?.startedAtMs;
  assert.ok(Number.isSafeInteger(received));
  assert.ok(Number.isSafeInteger(lastSnapshot?.capturedAtMs) && lastSnapshot.capturedAtMs >= received);
  // Tokens are not retained in login receipts. Receipt time bounds issuance from above.
  const latestExpiryMs = (Math.floor(received / 1000) + lifetimeSeconds) * 1000;
  const latestFreshnessCutoffMs = latestExpiryMs - 5000;
  return { latestExpiryMs, latestFreshnessCutoffMs,
    maximumMsUntilFreshnessCutoff: latestFreshnessCutoffMs - lastSnapshot.capturedAtMs,
    actualTokenClaimsAvailable: false, issuanceIsUpperBound: true };
}

export async function probePreDispatchWindow(transport, verify, manifest, request) {
  const initialTime = 1_800_000_000_000;
  let time = initialTime + 14_600;
  const token = `e30.${Buffer.from(JSON.stringify({
    iat: initialTime / 1000, exp: initialTime / 1000 + 20,
  })).toString('base64url')}.c2ln`;
  verify(token, time);
  let fetched = 0;
  let guards = 0;
  const stages = [];
  let failure;
  try {
    await transport({
      manifest, includeParentlessAbsent: true, guard: () => {
        guards++; time += 600;
        return { origins: { backend: 'http://127.0.0.1:13086' } };
      },
    }, { ...request, token }, {
      now: () => time, onPreflight: stage => stages.push(stage),
      fetchImplementation: async () => { fetched++; throw new Error('Unexpected controlled fetch'); },
    });
  } catch (error) {
    failure = { name: error.name, code: error.code ?? null, remainingMs: error.remainingMs ?? null };
  }
  assert.equal(guards, 1); assert.equal(fetched, 0);
  assert.ok(failure, 'A stale preflight must stop, never synthesize an HTTP denial');
  return { earlierReadinessPassed: true, initialRemainingMs: 5400, controlledGuardMs: 600,
    finalRemainingMs: 4800, fetchCalls: fetched, guards, failure, stages,
    actualNetworkUsed: false, realProviderInvoked: false };
}

async function fileHash(path) {
  const digest = createHash('sha256');
  for await (const bytes of fs.createReadStream(path)) digest.update(bytes);
  return digest.digest('hex');
}

function lockedJSON(path, expected) {
  const bytes = fs.readFileSync(path);
  assert.equal(hash(bytes), expected, 'Historical input drift; keep the failed and r7 receipts immutable');
  return JSON.parse(bytes);
}

function readHTTP(directory, row) {
  const reference = row.evidence ?? row.snapshot;
  assert.match(reference.path, /^a01-http-evidence\/\d{3}-(?:http|authentication)\.private\.json\.gz$/);
  const path = join(directory, 'runtime-evidence', reference.path);
  const bytes = fs.readFileSync(path);
  assert.equal(bytes.length, reference.bytes);
  assert.equal(hash(bytes), reference.sha256);
  const value = JSON.parse(gunzipSync(bytes));
  assert.deepEqual(value.snapshotBoundary, row.snapshotBoundary);
  assert.ok(isDeepStrictEqual(value.before, value.after), 'Completed HTTP boundary changed physical data');
  return value;
}

function providerLog(directory, matrix) {
  const folder = join(directory, 'runtime-evidence');
  const names = fs.readdirSync(folder).filter(name => /^provider-host-[a-f0-9]{12}\.private\.log$/.test(name));
  assert.equal(names.length, 1);
  const bytes = fs.readFileSync(join(folder, names[0]));
  const text = bytes.toString('utf8');
  const lines = text.split('\n');
  const target = matrix.invalidRootCases.find(row => row.rootKind === 'whitespace' && row.accessAction === 'UPDATE');
  const route = target.path ?? matrix.failedStage.path;
  const updatePath = route.replace('/api/ibizmodeling__modeldesign', '/ibizmodeling/modelapi');
  const readPath = updatePath.replace(/\/psmodules\/[^/]+$/, '/psmodules/fetchcursys');
  const locate = path => lines.findIndex(line => line.includes(`MethodHandlerBase : 请求[${path}]`));
  const read = locate(readPath);
  assert.ok(read >= 0);
  const nextTimestamp = lines.findIndex((line, index) => index > read && /^\d{4}-/.test(line));
  const stack = lines.slice(read + 1, nextTimestamp).join('\n');
  assert.ok(stack.includes('PSModelDEAccessManager.getPSDevSysUser(PSModelDEAccessManager.java:61)'));
  return { file: names[0], sha256: hash(bytes),
    cloudClientAuthenticationFailures: (text.match(/外部服务接口\[CloudClient\]认证发生异常/g) ?? []).length,
    unavailableLogCheckpoints: (text.match(/503 from POST lb:\/\/ibizcloud-log\/log/g) ?? []).length,
    whitespaceRead: { line: read + 1, localWallTime: lines[read].slice(0, 23),
      origin: 'PSModelDEAccessManager.getPSDevSysUser:61',
      candidateManagerOrHolderOnStack: /SystemAccessManagerBase|PSDevSysUserHolder/.test(stack) },
    whitespaceUpdateHandlerLogged: locate(updatePath) >= 0,
    absenceOfHandlerLogAloneProvesNoDispatch: false };
}

export async function inspectA01CurrentAccessFailure({ workspace = workspaceDefault } = {}) {
  workspace = resolve(workspace);
  const locked = A01_FAILURE_INPUTS;
  const failedDirectory = join(workspace, locked.failed);
  const baselineDirectory = join(workspace, locked.baseline);
  const failed = lockedJSON(join(failedDirectory, 'report.private.json'), locked.failedReport);
  const baseline = lockedJSON(join(baselineDirectory, 'report.private.json'), locked.baselineReport);
  const failedCampaign = lockedJSON(join(failedDirectory, 'campaign-result.private.json'), locked.failedCampaign);
  const baselineCampaign = lockedJSON(join(baselineDirectory, 'campaign-result.private.json'), locked.baselineCampaign);
  assert.equal(failed.status, 'FAILED-NATIVE-CAMPAIGN');
  assert.equal(baseline.status, 'PASS-BOUNDED-OWNED-A01-HOST-REPLAY');
  const failure = failedCampaign.rootMatrix;
  const original = baselineCampaign.rootMatrix;
  assert.equal(failure.failedStage.stage, 'model-dispatch');
  assert.equal(failure.failedStage.errorKind, 'assertion-failed');
  assert.equal(failure.physicalModelsUnchanged, false);
  assert.equal(failedCampaign.currentSourceMatches.currentAccess, false);
  assert.equal(failedCampaign.currentAccessProvider.runtimeOriginsVerified, false);
  assert.deepEqual(failedCampaign.modelInput, baselineCampaign.modelInput);
  const originals = new Map(baselineCampaign.sourceBindings.map(row => [row.path, row.sha256]));
  const common = failedCampaign.sourceBindings.filter(row => originals.has(row.path));
  assert.ok(common.length > 20);
  for (const row of common) assert.equal(row.sha256, originals.get(row.path), 'Common input changed between campaigns');
  const failedDriver = join(failedDirectory, 'workspace/scripts/owned-a01-root-http.mjs');
  assert.equal(await fileHash(failedDriver), locked.driver);
  assert.equal(await fileHash(join(baselineDirectory, 'workspace/scripts/owned-a01-root-http.mjs')), locked.driver);
  const completed = [...failure.authentication, ...failure.controls, ...failure.invalidRootCases]
    .filter(row => row.evidence || row.snapshot);
  const baselineRows = new Map([...original.authentication, ...original.controls, ...original.invalidRootCases]
    .map(row => [row.id, row]));
  let identicalModelResponses = 0;
  for (const row of completed) {
    const actual = readHTTP(failedDirectory, row);
    const expected = readHTTP(baselineDirectory, baselineRows.get(row.id));
    assert.equal(actual.response.status, expected.response.status);
    if (actual.request) {
      assert.deepEqual(actual.request, expected.request);
      assert.equal(actual.response.responseSha256, expected.response.responseSha256);
      identicalModelResponses++;
    }
  }
  assert.equal(completed.length, 18); assert.equal(identicalModelResponses, 7);
  const login = failure.authentication.find(row => row.id.endsWith('-parentless-update-backend-login'));
  const oldLogin = baselineRows.get(login.id);
  const lastSnapshot = failure.snapshotSequence.at(-1);
  const oldSnapshot = original.snapshotSequence.find(row => row.id === lastSnapshot.id);
  const candidatePath = failedCampaign.currentAccessProvider.selection.candidatePath;
  assert.equal(failedCampaign.providerRuntimeArchive.actualPath, resolve(workspace, candidatePath));
  assert.equal(failedCampaign.providerRuntimeArchive.actualSha256, locked.candidate);
  assert.equal(failedCampaign.providerRuntimeArchive.overlay, true);
  assert.equal(await fileHash(resolve(workspace, candidatePath)), locked.candidate);
  assert.equal(await fileHash(resolve(workspace, failedCampaign.currentAccessProvider.selection.receiptPath)),
    locked.candidateReceipt);
  const packageReceipt = JSON.parse(fs.readFileSync(resolve(workspace,
    failedCampaign.currentAccessProvider.selection.receiptPath)));
  const sources = [];
  for (const row of packageReceipt.sources) {
    assert.equal(await fileHash(resolve(workspace, row.path)), row.sha256, 'Maintained source changed since package preparation');
    sources.push({ path: row.path, sha256: row.sha256 });
  }
  const manifestPath = failedCampaign.sourceBindings.find(row =>
    row.path.endsWith('/manifest.json') && row.path.includes('/native-nonadmin-fixtures/'));
  assert.equal(await fileHash(join(workspace, manifestPath.path)), manifestPath.sha256);
  const manifest = JSON.parse(fs.readFileSync(join(workspace, manifestPath.path)));
  const target = failure.invalidRootCases.find(row => row.id === failure.failedStage.operationId);
  assert.equal(target.rootKind, 'whitespace'); assert.equal(target.accessAction, 'UPDATE');
  assert.equal(target.evidence, undefined);
  const previous = failure.invalidRootCases.find(row => row.rootKind === 'whitespace' && row.accessAction === 'READ');
  const request = { method: 'PUT', peer: 'backend', path: failure.failedStage.path,
    data: { psmoduleid: manifest.roots[0].sentinelId, pssystemid: manifest.roots[0].logicalSystemId,
      psmodulename: manifest.roots[0].sentinelName, modtag: manifest.roots[0].sentinelTag },
    applicationContext: { system: 'ibizmodeling', organization: `${manifest.roots[0].centerId}_org` } };
  const legacy = await import(pathToFileURL(failedDriver));
  const oldProbe = await probePreDispatchWindow(legacy.requestOwnedA01, legacy.verifyA01BackendToken, manifest, request);
  const newProbe = await probePreDispatchWindow(requestOwnedA01, legacy.verifyA01BackendToken, manifest, request);
  assert.equal(oldProbe.failure.code, 'ERR_ASSERTION');
  assert.equal(newProbe.failure.name, 'A01PreDispatchTokenError');
  const cleanupKeys = ['ownedUnitExited', 'privateTmpfsUnmounted', 'originalColdInputUnchanged'];
  for (const key of cleanupKeys) assert.equal(failed[key], true);
  assert.equal(failedCampaign.exactProcessesCleaned, true);
  const executableInputs = [];
  for (const path of ['scripts/inspect-owned-a01-current-access-failure.mjs',
    'scripts/tests/inspect-owned-a01-current-access-failure.test.mjs',
    'scripts/owned-a01-root-http.mjs', 'scripts/tests/owned-a01-root-http.test.mjs']) {
    executableInputs.push({ path, sha256: await fileHash(join(workspace, path)) });
  }
  for (const [path, expected] of [
    [join(failedDirectory, 'report.private.json'), locked.failedReport],
    [join(failedDirectory, 'campaign-result.private.json'), locked.failedCampaign],
    [join(baselineDirectory, 'report.private.json'), locked.baselineReport],
    [join(baselineDirectory, 'campaign-result.private.json'), locked.baselineCampaign],
  ]) assert.equal(await fileHash(path), expected, 'Historical receipt changed during diagnosis');
  for (const source of sources) assert.equal(await fileHash(join(workspace, source.path)), source.sha256);
  return {
    contract: 'owned-a01-current-access-failure-diagnosis-v1',
    status: 'REPRODUCED-EXISTING-CLIENT-PREFLIGHT-RACE-PARTIAL-FORENSIC-DIAGNOSIS',
    inputs: locked, sources, executableInputs,
    executionBoundary: { actualProviderArchiveRecorded: true, liveClassOriginAttachmentCompleted: false,
      providerArchiveWasRehashed: true, sourceFilesWereRehashed: true },
    comparison: { commonUnchangedInputBindings: common.length, identicalWholeModelInput: true,
      identicalRequestDriver: true, completedHTTPBoundariesVerifiedPerRun: completed.length,
      identicalModelRequestsAndResponseBytes: identicalModelResponses,
      failedInvalidRootHTTPPasses: failure.invalidRootCases.filter(row => row.executionStatus === 'passed-http').length,
      baselineHTTPBoundaries: original.authentication.length + original.controls.length
        + original.invalidRootCases.filter(row => row.executionStatus === 'passed-http').length },
    historicalFailure: { stage: failure.failedStage.stage, errorKind: failure.failedStage.errorKind,
      operation: 'first-editor-own-whitespace-UPDATE', completedUpdateEvidence: false,
      previousWhitespaceReadStatus: previous.httpStatus,
      actualThrownAssertionWasRetained: false,
      requestAttemptedFieldMeansTransportInvoked: true,
      exactHistoricalAssertionCauseProven: false,
      candidateArchiveSelected: true, candidateRuntimeOriginsVerified: false,
      physicalModelsUnchanged: false, finalPhysicalVerificationReached: false },
    windowUpperBounds: {
      failed: tokenWindowUpperBound(login.snapshotBoundary, lastSnapshot),
      baseline: tokenWindowUpperBound(oldLogin.snapshotBoundary, oldSnapshot),
      actualGuardDurationWasRetained: false,
    },
    logs: { failed: providerLog(failedDirectory, failure), baseline: providerLog(baselineDirectory, original),
      wallTimeOffsetToUTCMinutes: 480,
      cloudAuthenticationAndMissingLogServiceAlsoPresentInPassingBaseline: true,
      neighboringCloudErrorsProvenCauseOfStoppedUpdate: false },
    controlledProbe: { sealedOldDriver: oldProbe, currentDriver: newProbe },
    cleanup: { ...Object.fromEntries(cleanupKeys.map(key => [key, failed[key]])),
      exactProcessesCleaned: true, historicalMemoryPeakBytes: failed.memoryPeakBytes,
      newServiceProcessesStarted: 0, oldReceiptsChanged: false },
    limitations: ['The old driver swallowed the specific assertion and its timestamp; exact historical causation remains unproven.',
      'The guard delay and tokens in the focused probe are controlled; no provider, cloud login or authorization is executed.',
      'Candidate currentAccess and physicalModelsUnchanged stay false in the preserved failed receipt.',
      'No eight-service replay, full A01, typed-root, A02 or A03 acceptance is claimed.'],
    currentDriver: { path: 'scripts/owned-a01-root-http.mjs',
      sha256: await fileHash(join(workspace, 'scripts/owned-a01-root-http.mjs')) },
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { output: { type: 'string' } } });
  assert.ok(values.output, 'Use a new private output directory');
  const output = resolve(values.output);
  assert.ok(output.startsWith(`${join(workspaceDefault, '.artifacts')}/`));
  assert.equal(fs.existsSync(output), false, 'Never overwrite a historical diagnosis');
  const report = await inspectA01CurrentAccessFailure();
  fs.mkdirSync(output, { mode: 0o700 });
  const bytes = Buffer.from(`${JSON.stringify(report, null, 2)}\n`);
  fs.writeFileSync(join(output, 'report.private.json'), bytes, { mode: 0o600, flag: 'wx' });
  console.log(JSON.stringify({ status: report.status, reportSHA256: hash(bytes), output }));
}
