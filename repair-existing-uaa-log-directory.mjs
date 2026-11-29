#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const workspace = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const logDirectory = '/opt/uaa/logs';
const metadataCommand = 'test ! -L /opt/uaa/logs && test -d /opt/uaa/logs && ' +
  'awk \'$2 == "/opt/uaa/logs" && $3 == "tmpfs" { found = 1 } END { exit !found }\' /proc/mounts && ' +
  'stat -c "%u:%g:%a" /opt/uaa/logs';

export function validateExistingUaa(container, { containerId, imageId }) {
  assert.match(containerId ?? '', /^[a-f0-9]{64}$/);
  assert.match(imageId ?? '', /^sha256:[a-f0-9]{64}$/);
  assert.equal(container.Id, containerId, 'The existing container identity changed');
  assert.equal(container.Image, imageId, 'The existing image identity changed');
  assert.equal(container.Name, '/ibizlab-uaa-api');
  assert.equal(container.Config?.User, '65532:65532');
  assert.equal(container.Config?.WorkingDir, '/opt/uaa');
  assert.equal(container.Config?.Labels?.['com.docker.compose.project'], 'compose');
  assert.equal(container.Config?.Labels?.['com.docker.compose.service'], 'ibizlab-uaa-api');
  assert.ok(Object.keys(container.Config?.Labels ?? {}).some(key => key.startsWith('aibiz.')),
    'Aibiz ownership must be established');
  assert.equal(container.HostConfig?.Tmpfs?.[logDirectory], 'rw,noexec,nosuid,size=64m');
  assert.ok(!container.Mounts?.some(mount => mount.Destination === logDirectory),
    'The log directory cannot be a persistent or bind mount');
  assert.ok(['running', 'restarting'].includes(container.State?.Status));
  return true;
}

export async function repairExistingUaaLogDirectory({
  containerId, imageId, execute, journal = () => {}, delay = ms => new Promise(resolveDelay => setTimeout(resolveDelay, ms)),
  attempts = 150,
} = {}) {
  assert.equal(typeof execute, 'function');
  assert.ok(Number.isInteger(attempts) && attempts > 0 && attempts <= 150);
  const run = args => execute(args);
  const inspect = () => {
    const result = run(['inspect', containerId]);
    assert.equal(result.status, 0, 'Existing UAA inspection failed');
    const containers = JSON.parse(result.stdout);
    assert.equal(containers.length, 1);
    validateExistingUaa(containers[0], { containerId, imageId });
    return containers[0];
  };
  const report = {
    contract: 'existing-uaa-log-directory-repair-v1',
    status: 'waiting-existing-uaa',
    containerId, imageId, directory: logDirectory,
    containerCreated: false, imagePulled: false, restartRequested: false,
    persistentDataChanged: false, applicationAcceptance: false,
    startedAt: new Date().toISOString(),
  };
  journal(report);
  try {
    for (let attempt = 1; attempt <= attempts; attempt++) {
      const current = inspect();
      if (current.State.Status === 'running') {
        const result = run(['exec', '--user', '0', containerId, 'sh', '-c', metadataCommand]);
        if (result.status === 0) {
          const match = /^(\d+):(\d+):([0-7]{3,4})\s*$/.exec(result.stdout);
          assert.ok(match, 'Log directory metadata is not recognized');
          report.before = { uid: Number(match[1]), gid: Number(match[2]), mode: match[3] };
          assert.ok(Number.isFinite(Date.parse(current.State.StartedAt)),
            'The current UAA start identity is required');
          assert.ok(Number.isInteger(current.RestartCount) && current.RestartCount >= 0);
          report.lifecycle = { startedAt: current.State.StartedAt, restartCount: current.RestartCount };
          const verifyLifecycle = container => {
            assert.equal(container.State.Status, 'running', 'UAA restarted during the directory repair');
            assert.deepEqual({ startedAt: container.State.StartedAt, restartCount: container.RestartCount },
              report.lifecycle, 'UAA lifecycle changed during the directory repair');
          };
          report.rollback = ['docker', 'exec', '--user', '0', containerId,
            'chown', `${match[1]}:${match[2]}`, logDirectory];
          report.status = 'prepared-exact-directory-owner-repair';
          report.attempts = attempt;
          journal(report);
          verifyLifecycle(inspect());
          if (report.before.uid !== 65532 || report.before.gid !== 65532) {
            const change = run(['exec', '--user', '0', containerId,
              'chown', '65532:65532', logDirectory]);
            assert.equal(change.status, 0, 'Exact tmpfs log directory ownership repair failed');
          }
          const after = run(['exec', '--user', '0', containerId, 'sh', '-c', metadataCommand]);
          assert.equal(after.status, 0, 'Repaired directory could not be rechecked');
          assert.equal(after.stdout.trim(), `65532:65532:${report.before.mode}`,
            'Only the directory owner/group may change');
          const access = run(['exec', '--user', '65532:65532', containerId,
            'sh', '-c', 'test -w /opt/uaa/logs && test ! -L /opt/uaa/logs']);
          assert.equal(access.status, 0, 'The configured UAA user still cannot write its log directory');
          verifyLifecycle(inspect());
          report.status = 'passed-existing-log-directory-owner-repair-only';
          report.after = { uid: 65532, gid: 65532, mode: report.before.mode };
          return report;
        }
      }
      if (attempt < attempts) await delay(500);
    }
    throw new Error('The existing UAA did not allow a guarded directory check within the bounded retry window');
  } catch (error) {
    report.status = 'failed-existing-log-directory-owner-repair';
    report.error = error.message;
    throw Object.assign(error, { evidence: report });
  } finally {
    report.finishedAt = new Date().toISOString();
    journal(report);
  }
}

export function createUaaRepairJournal(output, { write = fs.writeFileSync } = {}) {
  let sequence = 0;
  let latest;
  const persist = (path, bytes) => {
    const descriptor = fs.openSync(path, fs.constants.O_WRONLY | fs.constants.O_CREAT
      | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 0o600);
    try {
      write(descriptor, bytes);
      fs.fsyncSync(descriptor);
    } finally { fs.closeSync(descriptor); }
  };
  const journal = report => {
    const bytes = Buffer.from(`${JSON.stringify(report, null, 2)}\n`);
    persist(resolve(dirname(output), `event-${String(++sequence).padStart(4, '0')}.private.json`), bytes);
    latest = bytes;
  };
  journal.finalize = () => {
    assert.ok(latest, 'At least one immutable repair event is required');
    persist(output, latest);
  };
  return journal;
}

export async function main(args = process.argv.slice(2)) {
  const { values } = parseArgs({ args, options: {
    'execute-existing-uaa-log-repair': { type: 'boolean' },
    'container-id': { type: 'string' }, 'image-id': { type: 'string' }, output: { type: 'string' },
  } });
  assert.equal(values['execute-existing-uaa-log-repair'], true);
  assert.match(values['container-id'] ?? '', /^[a-f0-9]{64}$/);
  assert.match(values['image-id'] ?? '', /^sha256:[a-f0-9]{64}$/);
  const output = resolve(values.output ?? '');
  assert.ok(relative(resolve(workspace, '.artifacts'), output).match(/^uaa-log-repair-[a-z0-9-]+\/report\.private\.json$/));
  fs.mkdirSync(dirname(output), { mode: 0o700 });
  const journal = createUaaRepairJournal(output);
  let report;
  try {
    report = await repairExistingUaaLogDirectory({
      containerId: values['container-id'], imageId: values['image-id'], journal,
      execute: dockerArgs => spawnSync('docker', dockerArgs, {
        encoding: 'utf8', timeout: 5000, maxBuffer: 4 * 1024 * 1024,
      }),
    });
  } finally { journal.finalize(); }
  console.log(JSON.stringify({ status: report.status, output }));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
