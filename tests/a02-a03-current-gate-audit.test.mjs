import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import {
  WORKSPACE, SOURCE_PATHS, HISTORY, GATES, maskJava, scanCallers,
  compareReceiptInputs, inspectHistoricalReceipt, buildAudit, main,
} from '../a02-a03-current-gate-audit.mjs';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');

test('caller inventory ignores comments/literals and retains static imports and references', () => {
  const source = [
    'import static net.ibizsys.runtime.util.ActionSessionManager.closeSession;',
    '// ActionSessionManager.openSession();',
    'String x = "ActionSessionManager.openSession()";',
    '/* PSDevSysUserHolder.peek(); */',
    'ActionSessionManager . executeSession("a", fn, null);',
    'closeSession(false);',
    'fn = ActionSessionManager::openSession;',
    'PSDevSysUserHolder.peek();',
  ].join('\n');
  assert.equal(maskJava(source).length, source.length);
  assert.deepEqual(scanCallers(source, 'sample.java').map(row =>
    [row.line, row.owner, row.method, row.kind]), [
    [5, 'ActionSessionManager', 'executeSession', 'qualified-call'],
    [6, 'ActionSessionManager', 'closeSession', 'static-import-candidate'],
    [7, 'ActionSessionManager', 'openSession', 'method-reference'],
    [8, 'PSDevSysUserHolder', 'peek', 'qualified-call'],
  ]);
});

test('missing, stale, tampered and mismatched private evidence cannot claim current inputs', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'a02-a03-evidence-'));
  try {
    assert.equal(inspectHistoricalReceipt(root, HISTORY[0]).currentInputBinding, false);
    fs.writeFileSync(path.join(root, 'source.java'), 'current');
    const input = { path: 'source.java', bytes: 7, sha256: sha('current') };
    assert.equal(compareReceiptInputs(root, [input])[0].matches, true);
    assert.equal(compareReceiptInputs(root, [{ ...input, bytes: 8 }])[0].matches, false);
    assert.equal(compareReceiptInputs(root, [{ ...input, sha256: sha('old') }])[0].matches, false);
    assert.throws(() => compareReceiptInputs(root, [{ ...input, path: '../source.java' }]));
    assert.throws(() => compareReceiptInputs(root, []));
    fs.writeFileSync(path.join(root, 'report.json'), '{}');
    assert.equal(inspectHistoricalReceipt(root, { path: 'report.json', sha256: sha('wrong') })
      .status, 'RECEIPT_HASH_MISMATCH');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('current audit separates source, pinned history, runtime gates and stale contradictions', () => {
  const audit = buildAudit({ now: '2026-11-29T00:00:00.000Z' });
  assert.deepEqual(audit.items, { A02: 'BLOCKED', A03: 'BLOCKED' });
  assert.equal(audit.acceptance.fullA02, false);
  assert.equal(audit.acceptance.fullA03, false);
  assert.equal(audit.acceptance.sameTokenNativeRevocation, false);
  assert.equal(audit.acceptance.javaRegressionRerun, false);
  assert.ok(Object.values(audit.boundaries).every(value => value === 0));
  assert.equal(audit.observations.tokenDecodeAsGrantAuthorityObserved, false);
  assert.equal(audit.observations.sessionGrantRestoreObserved, false);
  assert.equal(audit.observations.authenticatedHolderReauthorizes, true);
  assert.equal(audit.observations.wxmpChecksNonemptySameCenter, true);
  assert.deepEqual(audit.callers.summary.ownedScopeFiles.sort(),
    [SOURCE_PATHS.backend, SOURCE_PATHS.callback].sort());
  assert.ok(audit.callers.summary.legacyOpenFiles.length > 0);
  assert.ok(audit.callers.summary.rawHolderReaderFiles.length > 1);
  const old = audit.history.find(row => row.id === HISTORY[0].id);
  assert.equal(old.currentInputBinding, false);
  assert.deepEqual(old.mismatches.map(row => row.path).sort(),
    [SOURCE_PATHS.session, SOURCE_PATHS.filter].sort());
  assert.equal(audit.knownDefect.status, 'FIXED_SOURCE_REGRESSION_RUNTIME_GATES_OPEN');
  const current = audit.history.find(row => row.id === HISTORY[1].id);
  assert.equal(current.currentInputBinding, false);
  assert.equal(current.comparedInputs, 52);
  assert.equal(current.counts.successful, 393);
  const servlet = audit.history.find(row => row.id === HISTORY[2].id);
  assert.equal(servlet.currentInputBinding, false);
  assert.deepEqual(current.mismatches.map(row => row.path), [SOURCE_PATHS.session]);
  assert.deepEqual(servlet.mismatches.map(row => row.path), [SOURCE_PATHS.session]);
  assert.deepEqual(servlet.nativeDispatches, ['REQUEST', 'ASYNC', 'ERROR']);
  assert.equal(servlet.realIdentityAuthorization, false);
  assert.equal(servlet.businessHttpAcceptance, false);
  assert.equal(servlet.cleanupRecheckedNow, false);
  assert.equal(servlet.afterDispatchStateLeaks, 0);
  assert.ok(GATES.every(gate => ['BLOCKED', 'MISSING', 'PARTIAL'].includes(gate.status)));
  assert.throws(() => main(['--deploy']));
  assert.throws(() => main(['--output=unowned.json']));
});

// This is a local regression for the fixed afterCommit outcome classification.
// It proves only the source-level transaction contract; deployment gates remain open.
const afterCommitProbe = `
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import org.h2.jdbcx.JdbcDataSource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import net.ibizsys.central.cloud.core.spring.rt.util.TransactionalUtil;
import net.ibizsys.runtime.util.*;

public class A02A03AfterCommitDefect {
  public static void main(String[] args) throws Throwable {
    JdbcDataSource ds = new JdbcDataSource();
    ds.setURL("jdbc:h2:mem:a02_a03_defect;DB_CLOSE_DELAY=-1");
    JdbcTemplate jdbc = new JdbcTemplate(ds);
    jdbc.execute("create table owned_records (id int)");
    final DataSourceTransactionManager tm = new DataSourceTransactionManager(ds);
    TransactionalUtil transactions = new TransactionalUtil() {
      protected org.springframework.transaction.PlatformTransactionManager getRealPlatformTransactionManager() {
        return tm;
      }
    };
    ITransactionalUtil previous = ActionSessionManager.getTransactionalUtil();
    List<String> events = new ArrayList<>();
    RuntimeException expected = new IllegalStateException("afterCommit observer failed");
    Throwable observed = null;
    try {
      ActionSessionManager.setTransactionalUtil(transactions);
      ActionSession session = ActionSessionManager.openSession("known-defect");
      try {
        session.execute(call -> {
          jdbc.update("insert into owned_records values (1)");
          session.registerFutureAction(new ASFutureActionBase() {
            public void commit() { events.add("future-commit"); }
            public void rollback() { events.add("future-rollback"); }
          });
          TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            public void afterCommit() { throw expected; }
          });
          return null;
        }, null, ITransactionalUtil.PROPAGATION_REQUIRES_NEW);
      } catch (Throwable failure) { observed = failure; }
      int rows;
      try (Connection c = ds.getConnection(); Statement s = c.createStatement();
           ResultSet result = s.executeQuery("select count(*) from owned_records")) {
        result.next();
        rows = result.getInt(1);
      }
      if (observed != expected || rows != 1 || !events.toString().equals("[future-commit]"))
        throw new AssertionError("A03 afterCommit outcome contract regressed");
      if (TransactionSynchronizationManager.isActualTransactionActive()
          || !TransactionSynchronizationManager.getResourceMap().isEmpty())
        throw new AssertionError("Spring resources leaked");
      System.out.println("A03_AFTERCOMMIT_COMMITTED committedRows=1 futureCommit=1 originalFailurePreserved=true");
    } finally {
      ActionSessionManager.clearThreadState();
      ActionSessionManager.setTransactionalUtil(previous);
      try (Connection c = ds.getConnection(); Statement s = c.createStatement()) { s.execute("shutdown"); }
    }
    if (ActionSessionManager.getCurrentSession() != null)
      throw new AssertionError("ActionSession cleanup failed");
  }
}
`;

test('A03 fixed outcome: committed database followed by afterCommit error runs commit future', { timeout: 90000 }, () => {
  const descriptor = HISTORY[1];
  const receiptBytes = fs.readFileSync(path.join(WORKSPACE, descriptor.path));
  assert.equal(sha(receiptBytes), descriptor.sha256);
  const receipt = JSON.parse(receiptBytes);
  const localPath = file => {
    const resolved = path.resolve(file);
    assert.ok(resolved.startsWith(`${WORKSPACE}${path.sep}`), 'Use only existing workspace toolchain/dependencies');
    return resolved;
  };
  const javaHome = localPath(receipt.javaHome);
  const supporting = localPath(receipt.supportingClasses);
  const dependencyRoot = localPath(receipt.dependencyRoot);
  const selected = ['session', 'manager', 'transaction'];
  const sources = selected.map(key => SOURCE_PATHS[key]);
  const before = sources.map(file => sha(fs.readFileSync(path.join(WORKSPACE, file))));
  const deps = receipt.dependencyInputs.map(input => {
    const file = path.join(dependencyRoot, input.name);
    assert.equal(path.dirname(file), dependencyRoot);
    assert.equal(sha(fs.readFileSync(file)), input.sha256, 'Cached JAR changed');
    return file;
  });
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'a02-a03-aftercommit-'));
  try {
    const fixture = path.join(temporary, 'A02A03AfterCommitDefect.java');
    fs.writeFileSync(fixture, afterCommitProbe);
    const classpath = [temporary, supporting, ...deps].join(path.delimiter);
    const run = (binary, args) => spawnSync(path.join(javaHome, 'bin', binary), args, {
      cwd: WORKSPACE, encoding: 'utf8', timeout: 60000, maxBuffer: 1024 * 1024,
    });
    const compile = run('javac', ['--release', '11', '-proc:none', '-encoding', 'UTF-8',
      '-cp', classpath, '-d', temporary, ...sources, fixture]);
    assert.equal(compile.status, 0, compile.stderr);
    const result = run('java', ['-Xmx256m', '-XX:ActiveProcessorCount=2',
      '-cp', classpath, 'A02A03AfterCommitDefect']);
    assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
    assert.match(result.stdout,
      /A03_AFTERCOMMIT_COMMITTED committedRows=1 futureCommit=1 originalFailurePreserved=true/);
  } finally {
    fs.rmSync(temporary, { recursive: true, force: true });
    assert.equal(fs.existsSync(temporary), false);
    assert.deepEqual(sources.map(file => sha(fs.readFileSync(path.join(WORKSPACE, file)))), before);
  }
});
