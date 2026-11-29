import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { main } from '../patch-existing-plm-runtime-lifecycle-ctrlparam.mjs';

test('retired versioned ctrlParam commands fail before any adapter calls', async () => {
  let calls = 0;
  const dependencies = { dockerRead() { calls++; }, httpGet() { calls++; } };
  for (const argv of [[], ['apply'], ['rollback'], ['prepare'], ['inspect', '--apply']]) {
    await assert.rejects(main(argv, dependencies), { code: 'ERR_RUNTIME_MUTATION_RETIRED' });
  }
  assert.equal(calls, 0);
});

test('importing the historical lifecycle tool and invoking its former default cannot mutate Docker', t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'aibiz-retired-lifecycle-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const log = path.join(directory, 'docker-called');
  fs.writeFileSync(path.join(directory, 'docker'),
    `#!${process.execPath}\nrequire('fs').appendFileSync(${JSON.stringify(log)},'called');process.exit(91);\n`,
    { mode: 0o700 });
  const module = new URL('../patch-existing-plm-runtime-lifecycle-ctrlparam.mjs', import.meta.url);
  const env = { ...process.env, PATH: `${directory}${path.delimiter}${process.env.PATH}` };
  const imported = spawnSync(process.execPath, ['--input-type=module', '-e',
    `globalThis.fetch=()=>{throw new Error('unexpected HTTP')};await import(${JSON.stringify(module.href)});`],
  { env, encoding: 'utf8' });
  assert.equal(imported.status, 0, imported.stderr);
  const formerDefault = spawnSync(process.execPath, [fileURLToPath(module)], { env, encoding: 'utf8' });
  assert.equal(formerDefault.status, 1);
  assert.match(formerDefault.stderr, /is retired/);
  assert.equal(fs.existsSync(log), false);
});
