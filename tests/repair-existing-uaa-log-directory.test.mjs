import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createUaaRepairJournal, repairExistingUaaLogDirectory } from '../repair-existing-uaa-log-directory.mjs';

function fixture() {
  const containerId = 'a'.repeat(64);
  const imageId = `sha256:${'b'.repeat(64)}`;
  const container = {
    Id: containerId, Image: imageId, Name: '/ibizlab-uaa-api',
    Config: { User: '65532:65532', WorkingDir: '/opt/uaa', Labels: {
      'com.docker.compose.project': 'compose', 'com.docker.compose.service': 'ibizlab-uaa-api',
      'aibiz.acceptance': 'packaging-candidate-not-native',
    } },
    HostConfig: { Tmpfs: { '/opt/uaa/logs': 'rw,noexec,nosuid,size=64m' } },
    State: { Status: 'running', StartedAt: '2026-11-22T00:00:00.000Z' },
    RestartCount: 3, Mounts: [],
  };
  let owner = '0:0:755';
  const commands = [];
  return {
    containerId, imageId, container, commands, attempts: 2, delay: async () => {},
    execute(args) {
      commands.push(args);
      if (args[0] === 'inspect') return { status: 0, stdout: JSON.stringify([container]) };
      assert.equal(args[0], 'exec');
      if (args.includes('chown')) owner = '65532:65532:755';
      return { status: 0, stdout: args.at(-1).includes('stat -c') ? owner : '' };
    },
  };
}

test('repair journals rollback before changing only the exact existing tmpfs directory owner', async () => {
  const input = fixture(), journal = [];
  input.journal = value => journal.push(structuredClone(value));
  const report = await repairExistingUaaLogDirectory(input);
  assert.equal(report.status, 'passed-existing-log-directory-owner-repair-only');
  assert.deepEqual(report.before, { uid: 0, gid: 0, mode: '755' });
  assert.equal(journal[1].status, 'prepared-exact-directory-owner-repair');
  assert.equal(journal[1].rollback.at(-1), '/opt/uaa/logs');
  assert.ok(input.commands.every(args => ['inspect', 'exec'].includes(args[0])));
  assert.equal(input.commands.filter(args => args.includes('chown')).length, 1);
  assert.ok(!input.commands.some(args => args.includes('-R') || args.includes('chmod')));
});

test('foreign identities, mutable image selectors and persistent mounts fail before mutation', async () => {
  for (const mutate of [
    input => { input.container.Id = 'c'.repeat(64); },
    input => { input.imageId = 'aibiz/uaa:latest'; },
    input => { input.container.Config.User = '0'; },
    input => { input.container.Name = '/other-project'; },
    input => { input.container.HostConfig.Tmpfs = {}; },
    input => { input.container.Mounts = [{ Destination: '/opt/uaa/logs', Type: 'bind' }]; },
  ]) {
    const input = fixture();
    mutate(input);
    await assert.rejects(repairExistingUaaLogDirectory(input));
    assert.ok(!input.commands.some(args => args.includes('chown')));
  }
});

test('automatic restart waits are bounded and never request a restart or new container', async () => {
  const input = fixture();
  input.container.State.Status = 'restarting';
  await assert.rejects(repairExistingUaaLogDirectory(input), /bounded retry/);
  assert.equal(input.commands.length, 2);
  assert.ok(input.commands.every(args => args[0] === 'inspect'));
});

test('a journal failure or unrecognized mounted directory prevents repair', async () => {
  const input = fixture();
  input.journal = report => { if (report.before) throw new Error('journal unavailable'); };
  await assert.rejects(repairExistingUaaLogDirectory(input), /journal unavailable/);
  assert.ok(!input.commands.some(args => args.includes('chown')));
  const invalid = fixture(), execute = invalid.execute;
  invalid.execute = args => args[0] === 'exec' ? { status: 1, stdout: '' } : execute(args);
  await assert.rejects(repairExistingUaaLogDirectory(invalid), /bounded retry/);
  assert.ok(!invalid.commands.some(args => args.includes('chown')));
});

test('a restart after the directory checks cannot produce a successful repair receipt', async () => {
  for (const status of ['running', 'restarting']) {
    const input = fixture(), execute = input.execute;
    let inspections = 0;
    input.execute = args => {
      if (args[0] === 'inspect' && ++inspections === 3) {
        input.container.State.Status = status;
        input.container.State.StartedAt = '2026-11-22T00:01:00.000Z';
        input.container.RestartCount++;
      }
      return execute(args);
    };
    await assert.rejects(repairExistingUaaLogDirectory(input), error => {
      assert.match(error.message, /lifecycle changed|restarted/);
      assert.equal(error.evidence.status, 'failed-existing-log-directory-owner-repair');
      assert.ok(error.evidence.rollback);
      return true;
    });
  }
});

test('final report failure cannot truncate the immutable prepared rollback event', t => {
  const output = fs.mkdtempSync(join(tmpdir(), 'uaa-repair-journal-'));
  t.after(() => fs.rmSync(output, { recursive: true, force: true }));
  const reportPath = join(output, 'report.private.json');
  let fail = false;
  const journal = createUaaRepairJournal(reportPath, { write(descriptor, bytes) {
    if (fail) throw new Error('final report storage unavailable');
    fs.writeFileSync(descriptor, bytes);
  } });
  const prepared = { status: 'prepared-exact-directory-owner-repair',
    before: { uid: 0, gid: 0, mode: '755' }, rollback: ['exact', 'rollback'] };
  journal(prepared);
  const event = fs.readFileSync(join(output, 'event-0001.private.json'));
  journal({ ...prepared, status: 'passed-existing-log-directory-owner-repair-only' });
  fail = true;
  assert.throws(() => journal.finalize(), /storage unavailable/);
  assert.deepEqual(fs.readFileSync(join(output, 'event-0001.private.json')), event);
  assert.deepEqual(JSON.parse(event).rollback, prepared.rollback);
  assert.equal(fs.statSync(join(output, 'event-0001.private.json')).mode & 0o777, 0o600);
});
