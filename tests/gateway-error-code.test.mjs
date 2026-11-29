import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const source = 'ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/' +
  'net/ibizsys/central/cloud/core/service/util/ResponseExceptionHandler.java';
const receipt = '.artifacts/plm-publication-provider-candidate-20261123-r4/report.private.json';
const receiptSha256 = '57b4be760a3f0ec4e90d14fa851bee318ad337206b65fe5df74fa2fbabe65b24';
const digest = value => createHash('sha256').update(value).digest('hex');
let evidence;

const probe = String.raw`
import groovy.json.JsonOutput
import net.ibizsys.central.SystemGatewayException
import net.ibizsys.central.cloud.core.service.util.ResponseExceptionHandler
import net.ibizsys.runtime.util.ErrorException
import net.ibizsys.runtime.util.Errors

def denied = new SystemGatewayException(null, 'owned denial', Errors.ACCESSDENY)
def samples = [
  [id: 'gateway-denial', failure: denied],
  [id: 'gateway-wrapper', failure: new SystemGatewayException(null, 'controller wrapper', denied)],
  [id: 'double-wrapper', failure: new SystemGatewayException(null, 'outer',
    new SystemGatewayException(null, 'inner', denied))],
  [id: 'default-gateway', failure: new SystemGatewayException(null, 'ordinary gateway failure')],
  [id: 'other-code', failure: new SystemGatewayException(null, 'owned invalid input', 3)],
  [id: 'message-only', failure: new RuntimeException('ACCESSDENY and 403 are text only')],
  [id: 'typed-cause', failure: new SystemGatewayException(null, 'script wrapper',
    new ErrorException('owned script denial', Errors.ACCESSDENY))],
  [id: 'standalone-business', failure: new ErrorException('owned direct denial', Errors.ACCESSDENY)],
  [id: 'ordinary-cause', failure: new SystemGatewayException(null, 'ordinary wrapper',
    new IllegalStateException('ordinary cause'))]
]
def handler = new ResponseExceptionHandler()
def rows = samples.collect { sample ->
  def response = handler.getResponseEntity((Throwable)sample.failure)
  [id: sample.id, status: response.statusCodeValue,
    code: response.body.get('code').asInt(), type: response.body.get('type').asText(),
    message: response.body.get('message').asText()]
}
println JsonOutput.toJson([
  rows: rows, accessDenyCode: Errors.ACCESSDENY, internalErrorCode: Errors.INTERNALERROR,
  handlerOrigin: ResponseExceptionHandler.protectionDomain.codeSource.location.toString(),
  gatewayOrigin: SystemGatewayException.protectionDomain.codeSource.location.toString(),
  databaseExecuted: false, httpExecuted: false, deployed: false
])
`;

function executeEvidence() {
  if (evidence) return evidence;
  const receiptBytes = fs.readFileSync(path.join(workspace, receipt));
  assert.equal(digest(receiptBytes), receiptSha256);
  const provider = JSON.parse(receiptBytes);
  const verifyDependencies = () => {
    for (const item of provider.dependencies) {
      assert.equal(digest(fs.readFileSync(item.file)), item.sha256,
        `Sealed dependency drift: ${path.basename(item.file)}`);
    }
  };
  verifyDependencies();
  const output = fs.mkdtempSync(path.join(workspace, '.artifacts/gateway-error-code-'));
  fs.chmodSync(output, 0o700);
  const classes = path.join(output, 'classes');
  fs.mkdirSync(classes, { mode: 0o700 });
  const inputs = [source, 'scripts/tests/gateway-error-code.test.mjs', receipt].map(relative =>
    ({ path: relative, sha256: digest(fs.readFileSync(path.join(workspace, relative))) }));
  const java = provider.compilation.command.executable;
  const javac = path.join(path.dirname(java), 'javac');
  const classpath = provider.dependencies.map(item => item.file).join(path.delimiter);
  const commands = [];
  const run = (phase, executable, args) => {
    const result = spawnSync(executable, args, { cwd: workspace, encoding: 'utf8',
      timeout: 30000, maxBuffer: 4 * 1024 * 1024 });
    const log = Buffer.from(`${result.stdout ?? ''}${result.stderr ?? ''}`);
    fs.writeFileSync(path.join(output, `${phase}.private.log`), log, { flag: 'wx', mode: 0o600 });
    commands.push({ phase, executable, args, status: result.status, signal: result.signal,
      logSha256: digest(log) });
    assert.equal(result.error, undefined, result.error?.message);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.signal, null);
    return result.stdout;
  };
  const execute = (phase, cp) => JSON.parse(run(phase, java, [
    '-Xmx256m', '-XX:ActiveProcessorCount=2', '-Dgroovy.grape.enable=false',
    '-cp', cp, 'groovy.ui.GroovyMain', '-e', probe,
  ]).trim().split('\n').at(-1));
  const old = execute('sealed-old', classpath);
  assert.ok(provider.dependencies.some(item =>
    path.resolve(item.file) === path.resolve(fileURLToPath(old.handlerOrigin))));
  run('compile-current', javac, ['--release', '11', '-encoding', 'UTF-8', '-proc:none',
    '-cp', classpath, '-d', classes, path.join(workspace, source)]);
  const current = execute('compiled-current', [classes, classpath].join(path.delimiter));
  assert.equal(path.resolve(fileURLToPath(current.handlerOrigin)), classes);
  assert.equal(current.gatewayOrigin, old.gatewayOrigin, 'The exception class must remain sealed');
  verifyDependencies();
  for (const input of inputs) {
    assert.equal(digest(fs.readFileSync(path.join(workspace, input.path))), input.sha256);
  }
  evidence = { contract: 'native-gateway-error-code-source-regression-v1', old, current, inputs, commands,
    toolchain: { javaSha256: digest(fs.readFileSync(java)), javacSha256: digest(fs.readFileSync(javac)) },
    databaseExecuted: false, httpExecuted: false, deployed: false, parentAcceptance: false };
  fs.writeFileSync(path.join(output, 'report.private.json'), `${JSON.stringify(evidence, null, 2)}\n`,
    { flag: 'wx', mode: 0o600 });
  return evidence;
}

test('sealed gateway ACCESSDENY reproduces 500 while the maintained handler maps all gateway wrappers to 403', () => {
  const result = executeEvidence();
  for (const id of ['gateway-denial', 'gateway-wrapper', 'double-wrapper']) {
    const old = result.old.rows.find(row => row.id === id);
    const current = result.current.rows.find(row => row.id === id);
    assert.equal(old.status, 500);
    assert.equal(old.code, result.old.internalErrorCode);
    assert.equal(current.status, 403);
    assert.equal(current.code, result.current.accessDenyCode);
    assert.equal(current.type, 'SystemGatewayException');
    assert.equal(current.message, 'owned denial');
  }
});

test('ordinary faults and error-looking text stay 500, while other explicit error codes are preserved', () => {
  const result = executeEvidence();
  for (const id of ['default-gateway', 'message-only', 'ordinary-cause']) {
    assert.deepEqual(result.current.rows.find(row => row.id === id), result.old.rows.find(row => row.id === id));
    assert.equal(result.current.rows.find(row => row.id === id).status, 500);
  }
  assert.equal(result.current.rows.find(row => row.id === 'other-code').status, 500);
  assert.equal(result.current.rows.find(row => row.id === 'other-code').code, 3);
});

test('existing typed business denials retain their original HTTP status, code and message', () => {
  const result = executeEvidence();
  for (const id of ['typed-cause', 'standalone-business']) {
    assert.deepEqual(result.current.rows.find(row => row.id === id), result.old.rows.find(row => row.id === id));
    assert.equal(result.current.rows.find(row => row.id === id).status, 403);
  }
  assert.equal(result.deployed, false);
  assert.equal(result.httpExecuted, false);
  assert.equal(result.databaseExecuted, false);
});
