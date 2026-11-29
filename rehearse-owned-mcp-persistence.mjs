#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { mcpMetadataSQL, validateMcpMetadata } from './inspect-plm-mcp-startup-runtime.mjs';

const filename = fileURLToPath(import.meta.url);
const workspace = path.resolve(path.dirname(filename), '..');
const artifacts = path.join(workspace, '.artifacts');
const startup = path.join(artifacts, 'plm-mcp-startup-20261129-r7');
const candidate = path.join(artifacts, 'plm-no-install-data-provider-20261129-r2');
const startupSha = 'ddecde3b1afb04df9ee526d124181e343bc14a209157a65f702f0b775936c536';
const candidateSha = '31b0e495ecd283c4ee745414f944d90f99618cd6d4eec812823a10ba8b140931';
export const limits = Object.freeze({ memory: 512 * 1024 ** 2, tmpfs: 768 * 1024 ** 2,
  copiedInputs: 96 * 1024 ** 2, retainedOutputs: 32 * 1024 ** 2, disk: 1024 ** 3 });
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const encode = value => `${JSON.stringify(value, null, 2)}\n`;
const fileHash = file => hash(fs.readFileSync(file));
const identifier = value => {
  assert.match(value, /^[A-Za-z_][A-Za-z0-9_]*$/);
  return `\`${value}\``;
};

export function ownedTableDDL(metadata, expectedTable) {
  assert.equal(metadata.table.toUpperCase(), expectedTable);
  assert.ok(['AI_TOOL', 'AI_AGENT_TOOL_REL'].includes(expectedTable));
  assert.equal(metadata.triggers.length, 0);
  assert.equal(metadata.foreignKeys.length, 0);
  const columns = [...metadata.columns].sort((a, b) => a.ordinal - b.ordinal);
  assert.equal(new Set(columns.map(row => row.column)).size, columns.length);
  const definitions = columns.map(row => {
    assert.match(row.type, /^(?:varchar\([1-9][0-9]*\)|int\([1-9][0-9]*\)|datetime|mediumtext)$/);
    assert.equal(row.default, null);
    assert.equal(row.extra, '');
    assert.ok(['YES', 'NO'].includes(row.nullable));
    assert.ok(row.collation === null || row.collation === 'utf8mb4_general_ci');
    return `${identifier(row.column)} ${row.type}${row.collation ? ' COLLATE utf8mb4_general_ci' : ''}`
      + (row.nullable === 'NO' ? ' NOT NULL' : ' NULL');
  });
  const primary = metadata.indexes.filter(row => row.index === 'PRIMARY').sort((a, b) => a.position - b.position);
  assert.deepEqual(primary.map(row => row.column), ['ID']);
  definitions.push('PRIMARY KEY (`ID`)');
  for (const name of new Set(metadata.indexes.filter(row => row.index !== 'PRIMARY').map(row => row.index))) {
    const parts = metadata.indexes.filter(row => row.index === name).sort((a, b) => a.position - b.position);
    assert.ok(parts.every((row, index) => row.position === index + 1
      && columns.some(column => column.column === row.column) && row.nonUnique === parts[0].nonUnique));
    assert.ok([0, 1].includes(parts[0].nonUnique));
    definitions.push(`${parts[0].nonUnique === 0 ? 'UNIQUE ' : ''}KEY ${identifier(name)}`
      + ` (${parts.map(row => identifier(row.column)).join(',')})`);
  }
  return `CREATE TABLE ${identifier(metadata.table)} (${definitions.join(',')}) ENGINE=InnoDB`
    + ' DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci';
}

export function ownedMysqldArguments(directory) {
  assert.equal(path.dirname(path.resolve(directory)), fs.realpathSync(artifacts));
  assert.match(path.basename(directory), /^plm-mcp-owned-[a-z0-9-]+$/);
  const runtime = path.join(directory, 'runtime');
  return ['--no-defaults', `--basedir=${directory}/mysql`, `--datadir=${runtime}/data`,
    `--socket=${runtime}/m.sock`, '--skip-networking', '--skip-name-resolve', '--skip-log-bin',
    `--pid-file=${runtime}/m.pid`, `--log-error=${runtime}/mysql-error.log`,
    `--tmpdir=${runtime}/tmp`, `--secure-file-priv=${runtime}/files`,
    `--lc-messages-dir=${directory}/mysql/share`, '--performance-schema=OFF',
    '--innodb-buffer-pool-size=16M', '--innodb-log-file-size=8M', '--innodb-log-files-in-group=2',
    '--innodb-data-file-path=ibdata1:12M:autoextend:max:64M', '--innodb-temp-data-file-path=ibtmp1:12M:autoextend:max:32M',
    '--innodb-use-native-aio=OFF', '--innodb-flush-method=fsync', '--max-connections=4',
    '--table-open-cache=32', '--table-definition-cache=128', '--key-buffer-size=1M',
    '--sort-buffer-size=256K', '--join-buffer-size=128K', '--read-buffer-size=128K',
    '--max-allowed-packet=2M', '--lower-case-table-names=1',
    '--character-set-server=utf8mb4', '--collation-server=utf8mb4_general_ci'];
}

export function validateOwnedConnection(observed, directory, pid) {
  assert.equal(observed.socket, `${directory}/runtime/m.sock`);
  assert.equal(observed.datadir, `${directory}/runtime/data/`);
  assert.equal(observed.pidFile, `${directory}/runtime/m.pid`);
  assert.equal(observed.pid, pid);
  assert.equal(Number(observed.skipNetworking), 1);
  assert.equal(observed.schema, 'owned_mcp');
  assert.match(observed.version, /^5\.7\.41/);
  return true;
}

export function validateOwnedResults(result) {
  assert.equal(result.status, 'PASS-OWNED-MYSQL-NATIVE-MCP-PERSISTENCE');
  assert.equal(result.actualDatabasePersistence, true);
  assert.equal(result.fullSystemInitialization, false);
  assert.equal(result.externalSynchronization, false);
  assert.equal(result.nativeSqlColumnMapping, true);
  assert.equal(result.independentCommittedReadback, true);
  assert.equal(result.restoredMetadataVerified, true);
  assert.deepEqual(result.modes.map(row => row.mode), ['old-default', 'candidate-false']);
  const names = ['absent', 'active', 'inactive', 'null-active', 'nonzero-active', 'main-uninstall',
    'duplicate-tags', 'create-before', 'create-after-sql', 'create-after-commit',
    'update-before', 'update-after-sql', 'update-after-commit',
    'uninstall-update-before', 'uninstall-update-after-sql', 'uninstall-update-after-commit',
    'conditional-created-remove', 'conditional-existing-restore', 'concurrent-row-refused',
    'reference-refused', 'remove-before', 'remove-after-sql', 'remove-after-commit'];
  for (const mode of result.modes) {
    assert.deepEqual(mode.cases.map(row => row.scenario), names);
    for (const row of mode.cases) assert.equal(row.passed, true, row.scenario);
    for (const name of ['create-after-sql', 'update-after-sql', 'uninstall-update-after-sql',
      'remove-after-sql']) {
      const row = mode.cases.find(item => item.scenario === name);
      assert.equal(row.persistenceRetained, false, name);
      assert.equal(row.transactionRolledBack, true, name);
    }
    for (const name of ['create-after-commit', 'update-after-commit',
      'uninstall-update-after-commit', 'remove-after-commit']) {
      assert.equal(mode.cases.find(item => item.scenario === name).persistenceRetained, true, name);
    }
    for (const name of ['conditional-created-remove', 'conditional-existing-restore']) {
      assert.equal(mode.cases.find(item => item.scenario === name).repeatRecoveryRefused, true, name);
    }
  }
  assert.deepEqual(result.modes[0].cases.map(row => row.comparison),
    result.modes[1].cases.map(row => row.comparison));
  return { configurations: 2, casesPerConfiguration: names.length, actualDatabasePersistence: true,
    wholeStackAcceptance: false };
}

export const socketFactoryJava = String.raw`
import java.io.*;
import java.net.*;
import java.nio.channels.*;
import java.nio.file.*;
import com.mysql.cj.conf.PropertySet;
import com.mysql.cj.protocol.*;
public final class OwnedUnixSocketFactory implements SocketFactory {
  public <T extends Closeable> T connect(String host, int port, PropertySet properties, int timeout) throws IOException {
    if (!"owned.invalid".equals(host) || port != 1) throw new IOException("Unowned JDBC endpoint");
    Path root = Path.of(System.getProperty("owned.root")).toRealPath();
    Path target = root.resolve("runtime/m.sock");
    if (!target.getParent().toRealPath().equals(root.resolve("runtime").toRealPath()))
      throw new IOException("Unowned socket directory");
    if (!Files.getAttribute(target, "unix:uid").equals((int)Long.parseLong(System.getProperty("owned.uid"))))
      throw new IOException("Unexpected socket owner");
    SocketChannel channel = SocketChannel.open(StandardProtocolFamily.UNIX);
    channel.connect(UnixDomainSocketAddress.of(target));
    return (T)new OwnedSocket(channel);
  }
  public <T extends Closeable> T performTlsHandshake(SocketConnection connection, ServerSession server) throws IOException {
    throw new IOException("TLS/network fallback is forbidden for owned Unix sockets");
  }
  public boolean isLocallyConnected(com.mysql.cj.Session session) { return true; }
  private static final class OwnedSocket extends Socket {
    private final SocketChannel channel;
    OwnedSocket(SocketChannel channel) { this.channel = channel; }
    public InputStream getInputStream() { return Channels.newInputStream(channel); }
    public OutputStream getOutputStream() { return Channels.newOutputStream(channel); }
    public void setTcpNoDelay(boolean value) {}
    public void setKeepAlive(boolean value) {}
    public void setSoTimeout(int value) {}
    public void setSendBufferSize(int value) {}
    public void setReceiveBufferSize(int value) {}
    public int getSoTimeout() { return 0; }
    public boolean isConnected() { return channel.isConnected(); }
    public boolean isClosed() { return !channel.isOpen(); }
    public InetAddress getInetAddress() { return InetAddress.getLoopbackAddress(); }
    public InetAddress getLocalAddress() { return InetAddress.getLoopbackAddress(); }
    public int getPort() { return 1; }
    public int getLocalPort() { return 0; }
    public synchronized void close() throws IOException { channel.close(); }
    public void shutdownInput() throws IOException { channel.shutdownInput(); }
    public void shutdownOutput() throws IOException { channel.shutdownOutput(); }
  }
}
`;

export const persistenceGroovy = String.raw`
import groovy.json.JsonSlurper
import groovy.json.JsonOutput
import java.lang.reflect.Proxy
import java.sql.*
import java.util.concurrent.TimeUnit
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.datasource.SingleConnectionDataSource
import org.springframework.jdbc.datasource.DataSourceTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import net.ibizsys.central.ISystemRuntime
import net.ibizsys.central.ISystemRuntimeContext
import net.ibizsys.central.ISystemPersistentAdapter
import net.ibizsys.central.cloud.core.ServiceSystemRuntime
import net.ibizsys.central.cloud.core.IServiceSystemRuntime
import net.ibizsys.central.cloud.core.util.domain.V2DeploySystem
import net.ibizsys.central.cloud.core.util.domain.V2SystemMerge
import net.ibizsys.central.dataentity.DataEntityRuntime
import net.ibizsys.central.dataentity.IDataEntityRuntime
import net.ibizsys.central.database.SysDBPersistentAdapter
import net.ibizsys.central.database.ISysDBSchemeRuntime
import net.ibizsys.central.util.*
import net.ibizsys.model.PSModelServiceImpl
import net.ibizsys.model.dataentity.IPSDataEntity
import net.ibizsys.model.dataentity.action.IPSDEAction
import net.ibizsys.model.dataentity.defield.IPSDEField
import net.ibizsys.runtime.util.*
import net.ibizsys.runtime.security.*
import net.ibizsys.central.security.UserContextRuntime
import net.ibizsys.runtime.IDynaInstRuntime
import cn.ibizlab.plm.user.plugin.groovy.sysutil.PlmSysMcpServerUtilRuntime

class OwnedStore {
  JdbcTemplate jdbc
  JdbcTemplate observer
  TransactionTemplate transaction
  List trace = []
  String failure
  List columns
  String table = 'AI_TOOL'
  String quote(String name) { assert name ==~ /[A-Za-z_][A-Za-z0-9_]*/; ((char)96).toString() + name + ((char)96).toString() }
  List snapshot() {
    def hex = columns.collect { 'HEX(CAST(' + quote(it) + ' AS BINARY)) AS ' + quote(it) }.join(',')
    observer.queryForList('SELECT ' + hex + ' FROM AI_TOOL ORDER BY ID').collect { new LinkedHashMap(it) }
  }
  List rows(String tag) {
    jdbc.queryForList('SELECT * FROM AI_TOOL WHERE TOOL_TAG=? LIMIT 1', tag).collect { raw ->
      def result = [:]
      raw.each { key,value -> result[key.toLowerCase()] = value }
      result
    }
  }
  Object write(String op, String sql, List values) {
    trace.add([op:op, sql:sql, parameters:values.collect { it instanceof Timestamp ? it.toString() : it }])
    if (failure == op + '-before') throw new IllegalStateException('owned ' + failure)
    int count = jdbc.update(sql, values as Object[])
    assert count == 1 : [op:op, affected:count]
    trace.add([op:'affected', count:count])
    if (failure == op + '-after-sql') throw new IllegalStateException('owned ' + failure)
    count
  }
  Object transact(Closure body) {
    trace.add([op:'begin'])
    try {
      def result = transaction.execute { body() }
      trace.add([op:'commit'])
      if (failure?.endsWith('-after-commit')) throw new IllegalStateException('owned ' + failure)
      result
    } catch (Throwable thrown) {
      if (!trace || trace[-1].op != 'commit') trace.add([op:'rollback'])
      throw thrown
    }
  }
}
class OwnedSystem extends ServiceSystemRuntime {
  IDataEntityRuntime entity
  IServiceSystemRuntime main
  List logs = []
  String getDeploySystemId() { 'owned-mcp-deployment' }
  String getName() { 'owned-mcp-system' }
  String getId() { 'owned-mcp-deployment' }
  IDataEntityRuntime getDataEntityRuntime(String name) { assert name == 'AI_TOOL'; entity }
  IServiceSystemRuntime getMainSystemRuntime(boolean tryMode) { main }
  V2DeploySystem getV2DeploySystem() { null }
  V2SystemMerge getV2SystemMerge() { null }
  void log(int level, String category, String message, Object data) { logs.add([level:level, message:message]) }
}
class OwnedAdapter extends SysDBPersistentAdapter {
  OwnedStore store
  protected Object executeInsert(String table, Map values, Map extra, IDataEntityRuntime entity,
    IEntity dto, boolean systemMode) {
    assert table == 'AI_TOOL'
    def fields = new LinkedHashMap(values)
    extra?.each { key,value -> assert value instanceof SqlParam && !value.isRawCode(); fields[key] = value.getValue() }
    def names = fields.keySet().toList().sort()
    store.write('create', 'INSERT INTO AI_TOOL (' + names.collect { store.quote(it) }.join(',') +
      ') VALUES (' + names.collect { '?' }.join(',') + ')', names.collect { fields[it] })
  }
  protected Object executeUpdate(String table, Map values, Map extra, IDataEntityRuntime entity,
    IEntity dto, boolean systemMode) {
    assert table == 'AI_TOOL' && extra == null && systemMode
    def fields = new LinkedHashMap(values)
    def key = fields.remove('id')
    assert key
    def names = fields.keySet().toList().sort()
    store.write('update', 'UPDATE AI_TOOL SET ' + names.collect { store.quote(it) + '=?' }.join(',') +
      ' WHERE ID=?', names.collect { fields[it] } + [key])
  }
  protected Object doGetAfterCreate(IDataEntityRuntime entity, IPSDEAction action, IEntity dto, Object key,
    String[] fields) {
    def row = store.rows(dto.get('tool_tag'))[0]
    assert row.id == key
    def result = new EntityDTO()
    result.putAll(row)
    result
  }
}
class OwnedEntity extends DataEntityRuntime {
  IPSDataEntity model
  OwnedSystem owner
  OwnedStore store
  ISystemPersistentAdapter adapter
  int depth
  protected void prepare() {}
  String getName() { model.getName() }
  String getId() { model.getId() }
  String getTableName() { model.getTableName() }
  protected IPSDataEntity internalGetPSDataEntity() { model }
  int getStorageMode() { model.getStorageMode() }
  List<IPSDEField> getPSDEFields(boolean extension) { model.getAllPSDEFields() }
  IPSDEField getKeyPSDEField() { model.getAllPSDEFields().find { it.isKeyDEField() } }
  IPSDEField getPSDEFieldByPredefinedType(String type, boolean tryMode) {
    model.getAllPSDEFields().find { it.getPredefinedType() == type }
  }
  ISystemRuntime getSystemRuntime() { owner }
  IUserContext getUserContext() { UserContext.getCurrent() }
  IEntityDTO createEntity() { new EntityDTO() }
  ISearchContextDTO createSearchContext() { new SearchContextDTO() }
  ISystemPersistentAdapter getSystemPersistentAdapter() { adapter }
  protected void pushDataSource() { depth++ }
  protected void pollDataSource() { depth--; assert depth >= 0 }
  protected void syncEntityAfterProceed(int event, Object input, Object result, String action,
    IPSDEAction actionModel, IPSDataEntity entityModel, IDynaInstRuntime dynamic, Object data) {
    store.trace.add([op:'external-sync-boundary', action:action])
  }
  protected Object onExecute(IAction action, Object[] values, String lock, String session, long time,
    TimeUnit unit, int propagation) { store.transact { action.execute(values) } }
  Object executeAction(String name, IPSDEAction ignored, Object[] values) {
    def action = model.getAllPSDEActions().find { it.getName().equalsIgnoreCase(name) }
    assert action != null && name.equalsIgnoreCase('Create')
    boolean opened = ActionSessionManager.getCurrentSession() == null
    if (opened) ActionSessionManager.openSession()
    try {
      // Preserve the native GUID generator while isolating the surrounding full-system action pipeline.
      assert values[0].get('id') == null
      assert !fillEntityKeyValue(values[0])
      assert values[0].get('id')
      store.trace.add([op:'native-generated-key', key:values[0].get('id')])
      return super.doExecuteActionReal(name, action, values, null)
    } finally { if (opened) ActionSessionManager.closeSession(true) }
  }
  List<IEntityDTO> rawSelect(ISearchContextDTO context) {
    def conditions = context.getSearchConds()
    assert conditions.size() == 1
    def condition = conditions[0]
    assert condition.getFieldName().equalsIgnoreCase('tool_tag')
    assert condition.getCondOp() == 'EQ' && condition.isParamMode()
    def tag = context.get(condition.getValue().toString())
    assert tag == 'owned-mcp-deployment' && context.getPageable().getPageSize() == 1
    store.trace.add([op:'select', field:'tool_tag', tag:tag, limit:1])
    store.rows(tag).collect { row -> def dto = new EntityDTO(); dto.putAll(row); dto }
  }
}
class OwnedMcp extends PlmSysMcpServerUtilRuntime {
  OwnedSystem owner
  String getName() { 'owned-mcp-utility' }
  String getId() { 'owned-mcp-utility' }
  OwnedSystem getSystemRuntime() { owner }
  protected String getBaseUrl() { 'http://owned.invalid/owned-mcp/mcp' }
  protected void prepareSysCacheUtilRuntime() {}
  protected void prepareSysFileUtilRuntime() {}
}
def input = new JsonSlurper().parse(new File(args[0]))
Class.forName('com.mysql.cj.jdbc.Driver')
def connection = DriverManager.getConnection(
  'jdbc:mysql://owned.invalid:1/owned_mcp?socketFactory=OwnedUnixSocketFactory&sslMode=DISABLED' +
  '&allowPublicKeyRetrieval=false&characterEncoding=UTF-8&useUnicode=true&serverTimezone=UTC', 'root', '')
def datasource = new SingleConnectionDataSource(connection, true)
def jdbc = new JdbcTemplate(datasource)
def observerConnection = DriverManager.getConnection(
  'jdbc:mysql://owned.invalid:1/owned_mcp?socketFactory=OwnedUnixSocketFactory&sslMode=DISABLED' +
  '&allowPublicKeyRetrieval=false&characterEncoding=UTF-8&useUnicode=true&serverTimezone=UTC', 'root', '')
def observer = new JdbcTemplate(new SingleConnectionDataSource(observerConnection, true))
def observed = jdbc.queryForMap('SELECT @@socket AS socket,@@datadir AS datadir,@@pid_file AS pidFile,' +
  '@@skip_networking AS skipNetworking,DATABASE() AS schemaName,VERSION() AS version')
assert observed.socket == input.root + '/runtime/m.sock'
assert observed.datadir == input.root + '/runtime/data/'
assert observed.pidFile == input.root + '/runtime/m.pid'
assert observed.skipNetworking == 1 && observed.schemaName == 'owned_mcp'
assert new File(observed.pidFile).text.trim().toInteger() == input.pid
observed.pid = input.pid
observed.schema = observed.remove('schemaName')
jdbc.execute("SET SESSION time_zone='+00:00'")
input.ddl.each { jdbc.execute(it) }
for (table in input.tables) {
  def actual = jdbc.queryForList('SELECT COLUMN_NAME AS columnName,COLUMN_TYPE AS columnType,' +
    'IS_NULLABLE AS nullableFlag,COLUMN_DEFAULT AS defaultValue,EXTRA AS extraValue,' +
    'COLLATION_NAME AS collationName,ORDINAL_POSITION AS ordinalValue FROM information_schema.COLUMNS ' +
    'WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? ORDER BY ORDINAL_POSITION', table.table).collect {
      [column:it.columnName,type:it.columnType,nullable:it.nullableFlag,default:it.defaultValue,
        extra:it.extraValue,collation:it.collationName,ordinal:it.ordinalValue.toInteger()]
    }
  assert actual == table.columns.collect { [column:it.column,type:it.type,nullable:it.nullable,
    default:it.default,extra:it.extra,collation:it.collation,ordinal:it.ordinal] }
  def actualIndexes = jdbc.queryForList('SELECT INDEX_NAME AS indexName,COLUMN_NAME AS columnName,' +
    'SEQ_IN_INDEX AS positionValue,NON_UNIQUE AS nonUniqueValue,SUB_PART AS prefixLength ' +
    'FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? ' +
    'ORDER BY INDEX_NAME,SEQ_IN_INDEX', table.table).collect {
      assert it.prefixLength == null
      [index:it.indexName,column:it.columnName,position:it.positionValue.toInteger(),nonUnique:it.nonUniqueValue.toInteger()]
    }
  assert actualIndexes == table.indexes.collect {
    [index:it.index,column:it.column,position:it.position,nonUnique:it.nonUnique] }
}
def columns = input.columns
assert columns.size() == 23
def store = new OwnedStore(jdbc:jdbc, observer:observer,
  transaction:new TransactionTemplate(new DataSourceTransactionManager(datasource)),
  columns:columns)
def models = new PSModelServiceImpl()
models.setPSModelFolderPath(input.model)
def model = models.getPSModelObject(null, IPSDataEntity, 'PSMODULES/ai/PSDATAENTITIES/ai_tool.json')
assert model.getName() == 'AI_TOOL' && model.getKeyPSDEField().getDataType() == 'GUID'
def fixture = { main ->
  def entity = new OwnedEntity(model:model, store:store)
  def owner = new OwnedSystem(entity:entity)
  entity.owner = owner
  if (main) owner.main = new OwnedSystem(entity:entity)
  def adapter = new OwnedAdapter(store:store)
  def context = Proxy.newProxyInstance(ISystemRuntimeContext.classLoader, [ISystemRuntimeContext] as Class[],
    { proxy, method, values -> assert method.name == 'getSystemRuntime'; owner } as java.lang.reflect.InvocationHandler)
  def scheme = Proxy.newProxyInstance(ISysDBSchemeRuntime.classLoader, [ISysDBSchemeRuntime] as Class[],
    { proxy, method, values ->
      assert method.name == 'delete' && values[0] == 'AI_TOOL' && values[2] == null
      def keys = values[1] instanceof List ? values[1] : [values[1]]
      keys.each { key -> assert key.size() == 1 && key.id
        store.write('remove', 'DELETE FROM AI_TOOL WHERE ID=?', [key.id]) }
      null
    } as java.lang.reflect.InvocationHandler)
  adapter.init(context as ISystemRuntimeContext, scheme as ISysDBSchemeRuntime)
  entity.adapter = adapter
  [entity:entity, system:owner, utility:new OwnedMcp(owner:owner)]
}
def call = { f, name ->
  def previous = new UserContextRuntime()
  previous.setUserid('owned-prior-user')
  UserContext.setCurrent(previous)
  def before = store.snapshot()
  int traceAt = store.trace.size()
  String error = null
  try { f.utility."$name"() }
  catch (Throwable thrown) { error = thrown.getClass().getName() + ':' + thrown.message }
  assert UserContext.getCurrent().is(previous) && f.entity.depth == 0
  UserContext.setCurrent(null)
  [action:name,before:before,after:store.snapshot(),error:error,installed:f.utility.isInstalled(),
    trace:store.trace.drop(traceAt),logs:f.system.logs.toList()]
}
def seed = { active, key = 'owned-existing-key', tag = 'owned-mcp-deployment' ->
  jdbc.update('INSERT INTO AI_TOOL (ID,TOOL_TAG,ACTIVE,NAME,API_URL,API_AUTH_TYPE,BEARER_TOKEN,API_HEADERS) ' +
    'VALUES (?,?,?,?,?,?,?,?)',key,tag,active,"owned 中文 😀 e\u0301 ' \\\n", 'http://owned.invalid/preserved',
    'custom', null, '{"owned":"quote\\" slash\\\\ newline\\n"}')
}
def guard = { before, expected, created, entity ->
  store.transact {
    def rows = jdbc.queryForList('SELECT ID FROM AI_TOOL WHERE TOOL_TAG=? FOR UPDATE', 'owned-mcp-deployment')
    assert rows.size() == 1
    assert store.snapshot() == expected : 'Concurrent bytes block recovery'
    def key = rows[0].ID
    assert jdbc.queryForObject('SELECT COUNT(*) FROM AI_AGENT_TOOL_REL WHERE AI_TOOL_ID=?',
      Long, key) == 0 : 'References block recovery'
    if (created) {
      assert before.empty && expected[0].ID == key.toString().bytes.encodeHex().toString().toUpperCase()
      entity.rawRemove([key], true)
    } else {
      assert before.size() == 1 && before[0].ID == expected[0].ID
      def values = columns.collect { column ->
        def raw = before[0][column]
        raw == null ? null : new String(raw.decodeHex(), 'UTF-8')
      }
      def original = entity.createEntity()
      columns.eachWithIndex { column,index -> original.set(column.toLowerCase(), values[index]) }
      assert original.get('id') == key
      entity.sysUpdate(original)
    }
  }
}
def results = []
for (mode in ['old-default','candidate-false']) {
  def cases = []
  for (scenario in ['absent','active','inactive','null-active','nonzero-active','main-uninstall',
    'duplicate-tags','create-before','create-after-sql','create-after-commit','update-before',
    'update-after-sql','update-after-commit','uninstall-update-before','uninstall-update-after-sql',
    'uninstall-update-after-commit']) {
    jdbc.update('DELETE FROM AI_AGENT_TOOL_REL')
    jdbc.update('DELETE FROM AI_TOOL')
    store.trace.clear(); store.failure = null
    boolean missing = scenario == 'absent' || scenario.startsWith('create-')
    if (!missing) seed(scenario == 'null-active' ? null : scenario in ['inactive','update-before',
      'update-after-sql','update-after-commit'] ? 0 : scenario == 'nonzero-active' ? 2 : 1)
    if (scenario == 'duplicate-tags') seed(0, 'owned-second-key')
    def baseline = store.snapshot()
    boolean main = scenario == 'main-uninstall' || scenario.startsWith('uninstall-')
    def f = fixture(main)
    if (scenario.startsWith('create-') || scenario.startsWith('update-')) store.failure = scenario
    def events = [call(f,'install')]
    boolean uninstallFailure = scenario.startsWith('uninstall-')
    if (uninstallFailure) {
      store.failure = scenario.substring('uninstall-'.length())
      events.add(call(f,'uninstall'))
    } else if (store.failure) {
      assert events[0].error && !events[0].installed
    } else {
      events.add(call(f,'install')); assert events[-1].trace.empty
      f.utility = new OwnedMcp(owner:f.system)
      events.add(call(f,'install'))
      assert events[-1].trace.every { it.op == 'select' }
      events.add(call(f,'uninstall'))
      assert !events[-1].installed
      events.add(call(f,'uninstall')); assert events[-1].trace.empty
    }
    def failed = uninstallFailure ? events[1] : events[0]
    boolean failure = scenario.contains('-before') || scenario.contains('-after-')
    def expectedAfter = failure && scenario.endsWith('-after-commit')
    boolean retained = failed.after != failed.before
    if (failure) {
      assert retained == expectedAfter
      if (uninstallFailure) assert !failed.error && failed.installed && !failed.logs.empty
      else assert failed.error && !failed.installed
      assert failed.trace.any { it.op == (expectedAfter ? 'commit' : 'rollback') }
      store.failure = null
      if (!uninstallFailure) { events.add(call(f,'install')); assert !events[-1].error && events[-1].installed }
      else {
        events.add(call(f,'uninstall'))
        assert !events[-1].error && !events[-1].installed
        assert store.rows('owned-mcp-deployment')[0].active == 0
        events.add(call(f,'uninstall')); assert events[-1].trace.empty
      }
    } else if (scenario == 'absent') {
      assert events[0].after.size() == 1
      def row = store.rows('owned-mcp-deployment')[0]
      assert row.id instanceof String && row.id.size() > 10 && row.active == 1
      assert row.name == '' && row.api_auth_type == 'bearer_token' && row.tool_type == 'mcp'
      assert row.api_key == null && row.client_secret == null
      assert row.create_man == 'SYSTEM' && row.create_time != null
    } else if (scenario in ['inactive','null-active']) {
      assert store.rows('owned-mcp-deployment')[0].active == 1
      assert events[0].after[0].findAll { k,v -> k != 'ACTIVE' } == baseline[0].findAll { k,v -> k != 'ACTIVE' }
    } else if (scenario == 'main-uninstall') assert store.rows('owned-mcp-deployment')[0].active == 0
    else assert store.snapshot() == baseline
    def writes = events.collect { event -> event.trace.findAll { it.op in ['create','update','remove'] }*.op }
    cases.add([scenario:scenario,passed:true,events:events,persistenceRetained:failure ? retained : null,
      transactionRolledBack:failure ? failed.trace.any { it.op == 'rollback' } : null,
      comparison:[writes:writes, installed:events*.installed, failed:events.collect { it.error != null },
        retained:failure ? retained : null]])
  }
  for (scenario in ['conditional-created-remove','conditional-existing-restore','concurrent-row-refused',
    'reference-refused','remove-before','remove-after-sql','remove-after-commit']) {
    jdbc.update('DELETE FROM AI_AGENT_TOOL_REL'); jdbc.update('DELETE FROM AI_TOOL')
    store.trace.clear(); store.failure = null
    boolean existing = scenario == 'conditional-existing-restore'
    if (existing) seed(0)
    def before = store.snapshot()
    def f = fixture(false)
    assert !call(f,'install').error
    def expected = store.snapshot()
    def row = store.rows('owned-mcp-deployment')[0]
    if (scenario == 'concurrent-row-refused') jdbc.update('UPDATE AI_TOOL SET NAME=? WHERE ID=?', 'concurrent',row.id)
    if (scenario == 'reference-refused') jdbc.update('INSERT INTO AI_AGENT_TOOL_REL (ID,AI_TOOL_ID) VALUES (?,?)',
      'owned-reference',row.id)
    def current = store.snapshot()
    if (scenario.startsWith('remove-')) store.failure = scenario
    boolean rejected = false
    try { guard(before, expected, !existing, f.entity) } catch (Throwable thrown) { rejected = true }
    def after = store.snapshot()
    boolean fault = scenario.startsWith('remove-')
    if (scenario.endsWith('-refused')) assert rejected && after == current
    else if (fault) {
      assert rejected
      assert after == (scenario == 'remove-after-commit' ? [] : expected)
    } else assert !rejected && after == before
    boolean repeatRefused = false
    if (scenario in ['conditional-created-remove','conditional-existing-restore']) {
      try { guard(before, expected, !existing, f.entity) } catch (Throwable thrown) { repeatRefused = true }
      assert repeatRefused && store.snapshot() == after
    }
    cases.add([scenario:scenario,passed:true,before:before,expectedAfter:expected,after:after,trace:store.trace.toList(),
      repeatRecoveryRefused:repeatRefused,
      persistenceRetained:fault ? after != current : null,
      transactionRolledBack:fault ? store.trace[-1].op == 'rollback' : null,
      comparison:[rejected:rejected,writeOps:store.trace.findAll { it.op in ['create','update','remove','restore'] }*.op,
        restored:after == before,retained:fault ? after != current : null]])
    store.failure = null
  }
  results.add([mode:mode,declaredInstallData:mode == 'old-default' ? null : 'FALSE',cases:cases])
}
def bindings = [:]
[plugin:PlmSysMcpServerUtilRuntime,entity:DataEntityRuntime,adapter:SysDBPersistentAdapter,
  transaction:DataSourceTransactionManager,jdbc:JdbcTemplate].each { key,type ->
  bindings[key] = [name:type.getName(),origin:type.getProtectionDomain().getCodeSource().getLocation().toString(),
    sha256:java.security.MessageDigest.getInstance('SHA-256').digest(
      type.getResourceAsStream('/' + type.getName().replace('.','/') + '.class').bytes).encodeHex().toString()]
}
connection.close()
observerConnection.close()
println JsonOutput.toJson([status:'PASS-OWNED-MYSQL-NATIVE-MCP-PERSISTENCE',modes:results,connection:observed,
  classes:bindings,actualDatabasePersistence:true,nativeSqlColumnMapping:true,nativeGuidGeneration:true,
  realSpringJdbcTransactions:true,independentCommittedReadback:true,restoredMetadataVerified:true,
  fullSystemInitialization:false,externalSynchronization:false,
  frameworkDbDataService:false,authorizationAcceptance:false,sharedWrites:0,capabilityDisabled:false])
`;

function readSealedInputs() {
  const startupBytes = fs.readFileSync(`${startup}/report.private.json`);
  assert.equal(hash(startupBytes), startupSha);
  const source = JSON.parse(startupBytes);
  assert.equal(source.status, 'PASS-READONLY-BINDING-BACKUP-AND-CONTROLLED-NATIVE-HOOKS');
  const sealBytes = fs.readFileSync(`${startup}/${source.seal.path}`);
  assert.equal(hash(sealBytes), source.seal.sha256);
  for (const row of JSON.parse(sealBytes).inputsAndOutputs) {
    assert.equal(fileHash(path.join(startup, row.path)), row.sha256);
  }
  for (const row of source.sourceBindings.filter(row => row.source.startsWith('scripts/'))) {
    assert.equal(fileHash(path.join(workspace, row.source)), row.sha256);
  }
  const candidateBytes = fs.readFileSync(`${candidate}/report.private.json`);
  assert.equal(hash(candidateBytes), candidateSha);
  const receipt = JSON.parse(candidateBytes);
  const candidateManifest = JSON.parse(fs.readFileSync(`${candidate}/candidate-manifest.private.json`));
  assert.equal(fileHash(`${candidate}/candidate-manifest.private.json`),
    '843b2f703335c5e1a3007389b24fa52b4aa2fc4b29f9a8767b602129bd7f5b3d');
  for (const row of candidateManifest.privateFiles.filter(row =>
    row.path.startsWith('toolchain/openjdk/'))) assert.equal(fileHash(path.join(candidate, row.path)), row.sha256);
  for (const row of receipt.dependencies) assert.equal(fileHash(row.file), row.sha256);
  const plugin = source.native.classes.plugin;
  assert.equal(fileHash(path.join(startup, 'classes', plugin.name.replaceAll('.', '/') + '.class')), plugin.sha256);
  const modelManifest = JSON.parse(fs.readFileSync(path.join(candidate, receipt.recovery.currentModel.manifest)));
  for (const row of modelManifest) {
    assert.equal(fileHash(path.join(candidate, 'recovery/current-model', row.path)), row.sha256);
  }
  return { source, receipt };
}

function privateWrite(directory, relative, value) {
  const target = path.join(directory, relative);
  assert.ok(!path.isAbsolute(relative) && !relative.split('/').includes('..'));
  fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
  const bytes = typeof value === 'string' || Buffer.isBuffer(value) ? value : encode(value);
  fs.writeFileSync(target, bytes, { mode: 0o600, flag: 'wx' });
  return { path: relative, sha256: hash(bytes), bytes: Buffer.byteLength(bytes) };
}

function runLogged(directory, label, executable, args, input, options = {}) {
  const result = spawnSync(executable, args, { input, encoding: 'utf8', timeout: 60000,
    maxBuffer: 8 * 1024 ** 2, ...options });
  const stdout = privateWrite(directory, `commands/${label}.stdout.private.log`, result.stdout ?? '');
  const stderr = privateWrite(directory, `commands/${label}.stderr.private.log`, result.stderr ?? '');
  return { command: { label, executable, args, status: result.status, signal: result.signal,
    error: result.error?.message, stdout, stderr }, output: result.stdout ?? '' };
}

async function innerRun(directory) {
  process.umask(0o077);
  const input = JSON.parse(fs.readFileSync(`${directory}/input.private.json`));
  assert.equal(input.root, directory);
  assert.equal(process.env.OWNED_MCP_NONCE, input.nonce);
  assert.notEqual(fs.readlinkSync('/proc/self/ns/net'), input.outerNetwork);
  assert.notEqual(fs.readlinkSync('/proc/self/ns/mnt'), input.outerMount);
  const cgroup = fs.readFileSync('/proc/self/cgroup', 'utf8').trim().match(/^0::(.+)$/)[1];
  const cgroupRoot = `/sys/fs/cgroup${cgroup}`;
  assert.equal(Number(fs.readFileSync(`${cgroupRoot}/memory.max`, 'utf8').trim()), limits.memory);
  assert.equal(fs.readFileSync(`${cgroupRoot}/memory.swap.max`, 'utf8').trim(), '0');
  const mounts = fs.readFileSync('/proc/self/mountinfo', 'utf8');
  const runtimeMount = mounts.split('\n').find(row => row.split(' ')[4] === `${directory}/runtime`);
  assert.ok(runtimeMount?.includes(' - tmpfs '));
  assert.match(runtimeMount, /size=786432k/);
  const runtime = `${directory}/runtime`;
  for (const sub of ['data', 'tmp', 'files']) fs.mkdirSync(`${runtime}/${sub}`, { mode: 0o700 });
  const report = { contract: 'owned-mcp-persistence-inner-v1', status: 'FAILED',
    sharedWrites: 0, fullSystemInitialization: false, externalSynchronization: false,
    isolation: { networkNamespace: fs.readlinkSync('/proc/self/ns/net'),
      mountNamespace: fs.readlinkSync('/proc/self/ns/mnt'), runtimeMount, memoryMax: limits.memory,
      memorySwapMax: 0, cgroup }, commands: [], processStarted: false, processExited: false };
  let child;
  let exited;
  try {
    const daemon = `${directory}/mysql/bin/mysqld`;
    const loader = `${directory}/mysql/lib/ld-linux-aarch64.so.1`;
    const prefix = ['--library-path', `${directory}/mysql/lib`, daemon];
    const daemonArgs = ownedMysqldArguments(directory);
    assert.match(input.sqlMode, /^[A-Z_,]*$/);
    daemonArgs.push(`--sql-mode=${input.sqlMode}`);
    const initialized = runLogged(directory, 'initialize-owned-datadir', loader,
      [...prefix, ...daemonArgs, '--initialize-insecure']);
    report.commands.push(initialized.command);
    assert.equal(initialized.command.status, 0, 'Owned initialization failed; inspect private logs');
    const fd = fs.openSync(`${runtime}/process.log`, 'wx', 0o600);
    child = spawn(loader, [...prefix, ...daemonArgs], { stdio: ['ignore', fd, fd], env: {
      PATH: '/usr/bin:/bin', MALLOC_ARENA_MAX: '2', LANG: 'C.UTF-8' } });
    fs.closeSync(fd);
    exited = new Promise(resolve => {
      child.once('exit', (code, signal) => resolve({ code, signal }));
      child.once('error', error => resolve({ error: error.message }));
    });
    report.processStarted = true;
    report.pid = child.pid;
    const socket = `${runtime}/m.sock`;
    for (let count = 0; count < 200 && !fs.existsSync(socket) && child.exitCode === null; count++) {
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.ok(fs.statSync(socket).isSocket());
    assert.equal(fs.readFileSync(`${runtime}/m.pid`, 'utf8').trim(), String(child.pid));
    const actualCommand = fs.readFileSync(`/proc/${child.pid}/cmdline`, 'utf8').split('\0').filter(Boolean);
    assert.deepEqual(actualCommand, [loader, ...prefix, ...daemonArgs]);
    assert.equal(fs.readlinkSync(`/proc/${child.pid}/exe`), loader);
    report.commandIdentityVerified = true;
    const client = (label, sql) => {
      const result = runLogged(directory, label, loader, ['--library-path', `${directory}/mysql/lib`,
        `${directory}/mysql/bin/mysql`, '--no-defaults', '--protocol=SOCKET', `--socket=${socket}`,
        '-uroot', '--batch', '--skip-column-names'], sql);
      report.commands.push(result.command);
      assert.equal(result.command.status, 0, `${label} failed; inspect private logs`);
      return result.output;
    };
    client('create-owned-schema', 'CREATE DATABASE owned_mcp CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;\n');
    privateWrite(directory, 'native-input.private.json', { root: directory, pid: child.pid, ddl: input.ddl,
      columns: input.columns, tables: input.tables, model: `${candidate}/recovery/current-model` });
    const java = `${candidate}/toolchain/openjdk/bin/java`;
    const javac = `${candidate}/toolchain/openjdk/bin/javac`;
    const classes = `${directory}/runtime/classes`;
    fs.mkdirSync(classes, { mode: 0o700 });
    const classpath = [`${startup}/classes`, ...input.dependencies].join(path.delimiter);
    let result = runLogged(directory, 'compile-owned-unix-transport', javac,
      ['-J-Xmx96m', '-cp', classpath, '-d', classes, `${directory}/OwnedUnixSocketFactory.java`]);
    report.commands.push(result.command);
    assert.equal(result.command.status, 0, 'Unix transport compilation failed');
    result = runLogged(directory, 'native-owned-persistence', java, ['-Xmx128m', '-XX:ActiveProcessorCount=2',
      '-Dgroovy.grape.enable=false', `-Djava.io.tmpdir=${runtime}/tmp`, `-Downed.root=${directory}`,
      `-Downed.uid=${process.getuid()}`, '-cp', `${classes}${path.delimiter}${classpath}`, 'groovy.ui.GroovyMain',
      `${directory}/persistence.private.groovy`, `${directory}/native-input.private.json`]);
    report.commands.push(result.command);
    assert.equal(result.command.status, 0, 'Native owned persistence failed; inspect private logs');
    report.native = JSON.parse(result.output.trim().split('\n').at(-1));
    validateOwnedConnection(report.native.connection, directory, child.pid);
    report.matrix = validateOwnedResults(report.native);
    for (const binding of Object.values(report.native.classes)) {
      const origin = fileURLToPath(binding.origin);
      const resource = binding.name.replaceAll('.', '/') + '.class';
      if (binding.name.endsWith('.PlmSysMcpServerUtilRuntime')) {
        assert.equal(origin, `${startup}/classes/`);
        assert.equal(fileHash(path.join(origin, resource)), binding.sha256);
      } else {
        assert.ok(input.dependencies.includes(origin));
        assert.equal(hash(execFileSync('/usr/bin/unzip', ['-p', origin, resource],
          { maxBuffer: 4 * 1024 ** 2 })), binding.sha256);
      }
    }
    report.loadedClassesVerified = true;
    const runtimeSize = runLogged(directory, 'owned-running-datadir-size', '/usr/bin/du', ['-sb', runtime]);
    report.commands.push(runtimeSize.command);
    report.runningRuntimeBytes = Number(runtimeSize.output.trim().split(/\s/)[0]);
    report.memoryPeak = Number(fs.readFileSync(`${cgroupRoot}/memory.peak`, 'utf8').trim());
    assert.ok(report.memoryPeak <= limits.memory);
    report.status = 'PASS-OWNED-MYSQL-NATIVE-MCP-PERSISTENCE';
  } catch (error) {
    report.failure = error.message;
  } finally {
    report.memoryPeak = Number(fs.readFileSync(`${cgroupRoot}/memory.peak`, 'utf8').trim());
    report.memoryCurrentAtCleanup = Number(fs.readFileSync(`${cgroupRoot}/memory.current`, 'utf8').trim());
    if (child?.pid && child.exitCode === null && child.signalCode === null) {
      child.kill('SIGTERM');
      const deadline = new Promise(resolve => setTimeout(() => resolve(null), 10000).unref());
      let outcome = await Promise.race([exited, deadline]);
      if (!outcome) { child.kill('SIGKILL'); outcome = await exited; }
      report.processExit = outcome;
    } else if (exited) report.processExit = await exited;
    report.processExited = !child?.pid || !fs.existsSync(`/proc/${child.pid}`);
    if (fs.existsSync(`${runtime}/mysql-error.log`)) {
      privateWrite(directory, 'mysql-error.private.log', fs.readFileSync(`${runtime}/mysql-error.log`));
    }
    const size = runLogged(directory, 'owned-datadir-size', '/usr/bin/du', ['-sb', runtime]);
    report.commands.push(size.command);
    report.ownedRuntimeBytes = Number(size.output.trim().split(/\s/)[0]);
    assert.ok(report.ownedRuntimeBytes < limits.tmpfs);
    assert.ok(report.processExited, 'Owned process must exit before data cleanup');
    for (const entry of fs.readdirSync(runtime)) fs.rmSync(path.join(runtime, entry), { recursive: true, force: true });
    report.ownedDatadirRemoved = !fs.existsSync(`${runtime}/data`);
    privateWrite(directory, 'inner-report.private.json', report);
  }
  assert.equal(report.status, 'PASS-OWNED-MYSQL-NATIVE-MCP-PERSISTENCE', 'Owned rehearsal failed; inspect private receipt');
  return report;
}

export async function rehearseOwnedMcp({ output }) {
  const directory = path.resolve(output);
  assert.equal(path.dirname(directory), fs.realpathSync(artifacts));
  assert.match(path.basename(directory), /^plm-mcp-owned-[a-z0-9-]+$/);
  assert.equal(fs.existsSync(directory), false);
  process.umask(0o077);
  fs.mkdirSync(directory, { mode: 0o700 });
  const report = { contract: 'owned-mcp-real-persistence-v1', status: 'FAILED', startedAt: new Date().toISOString(),
    sharedWrites: 0, containerCreated: false, imagePulled: false, dependenciesDownloaded: false,
    previousReceiptsModified: false, fullSystemInitialization: false, commands: [], limits };
  const run = (label, executable, args, input, options) => {
    const result = runLogged(directory, label, executable, args, input, options);
    report.commands.push(result.command);
    return result;
  };
  let mysqlRoot;
  try {
    const { source, receipt } = readSealedInputs();
    report.sourceBinding = privateWrite(directory, 'source/rehearse-owned-mcp-persistence.mjs', fs.readFileSync(filename));
    report.testBinding = privateWrite(directory, 'source/rehearse-owned-mcp-persistence.test.mjs',
      fs.readFileSync(`${workspace}/scripts/tests/rehearse-owned-mcp-persistence.test.mjs`));
    report.startupReportSha256 = startupSha;
    report.candidateReportSha256 = candidateSha;
    const inspect = run('inspect-exact-mysql', 'docker', ['inspect', source.before.mysql.id]);
    assert.equal(inspect.command.status, 0);
    const container = JSON.parse(inspect.output)[0];
    assert.equal(container.Id, source.before.mysql.id);
    assert.equal(container.Image, source.before.mysql.image);
    assert.equal(container.State.Status, 'running');
    assert.equal(process.arch, 'arm64');
    report.mysqlSource = { id: container.Id, image: container.Image, startedAt: container.State.StartedAt,
      restartCount: container.RestartCount };
    report.localBinaries = ['/usr/sbin/mysqld', '/usr/local/mysql/bin/mysqld', '/usr/libexec/mysqld']
      .map(file => ({ file, exists: fs.existsSync(file) }));
    assert.equal(report.localBinaries.some(row => row.exists), false, 'Review a host binary before selecting it');
    const namespace = run('verify-bwrap-isolation', '/usr/bin/bwrap', ['--unshare-user', '--unshare-net',
      '--ro-bind', '/', '/', '--proc', '/proc', '/usr/bin/true']);
    assert.equal(namespace.command.status, 0, 'Reliable namespace isolation unavailable');
    mysqlRoot = `${directory}/mysql`;
    for (const sub of ['bin', 'lib']) fs.mkdirSync(`${mysqlRoot}/${sub}`, { recursive: true, mode: 0o700 });
    const listing = run('inspect-owned-mysql-binary-inputs', 'docker', ['exec', container.Id, 'sh', '-c',
      'ldd /opt/bitnami/mysql/bin/mysqld; ldd /opt/bitnami/mysql/bin/mysql']);
    assert.equal(listing.command.status, 0);
    const libraries = [...new Set([...listing.output.matchAll(/(?:=>\s+)?(\/[A-Za-z0-9_./+-]+)\s+\(/g)]
      .map(match => match[1]))];
    assert.ok(libraries.length >= 10 && libraries.includes('/lib/ld-linux-aarch64.so.1'));
    const expectedBytes = run('bound-source-copy-size', 'docker', ['exec', container.Id, 'du', '-sbL',
      '/opt/bitnami/mysql/bin/mysqld', '/opt/bitnami/mysql/bin/mysql', '/opt/bitnami/mysql/share', ...libraries]);
    assert.equal(expectedBytes.command.status, 0);
    report.expectedCopiedBytes = expectedBytes.output.trim().split('\n')
      .reduce((sum, line) => sum + Number(line.split(/\s/)[0]), 0);
    assert.ok(report.expectedCopiedBytes < limits.copiedInputs);
    report.copiedInputs = [];
    for (const [origin, target] of [
      ['/opt/bitnami/mysql/bin/mysqld', `${mysqlRoot}/bin/mysqld`],
      ['/opt/bitnami/mysql/bin/mysql', `${mysqlRoot}/bin/mysql`],
      ...libraries.map(file => [file, `${mysqlRoot}/lib/${path.basename(file)}`]),
      ['/opt/bitnami/mysql/share', `${mysqlRoot}/share`],
    ]) {
      const copied = run(`copy-input-${report.copiedInputs.length}`, 'docker', ['cp', '-L',
        `${container.Id}:${origin}`, target]);
      assert.equal(copied.command.status, 0);
      report.copiedInputs.push({ origin, target: path.relative(directory, target) });
    }
    const size = run('copied-input-size', '/usr/bin/du', ['-sb', mysqlRoot]);
    report.copiedInputBytes = Number(size.output.trim().split(/\s/)[0]);
    assert.ok(report.copiedInputBytes < limits.copiedInputs);
    report.binaryHashes = ['bin/mysqld', 'bin/mysql', 'lib/ld-linux-aarch64.so.1'].map(file =>
      ({ file, sha256: fileHash(`${mysqlRoot}/${file}`) }));
    const version = run('owned-binary-version', `${mysqlRoot}/lib/ld-linux-aarch64.so.1`,
      ['--library-path', `${mysqlRoot}/lib`, `${mysqlRoot}/bin/mysqld`, '--no-defaults', '--version']);
    assert.equal(version.command.status, 0);
    assert.match(version.output, /Ver 5\.7\.41/);
    report.binaryVersion = version.output.trim();
    const metadata = JSON.parse(fs.readFileSync(`${startup}/database/metadata.private.json`));
    const reference = JSON.parse(fs.readFileSync(`${startup}/database/related-metadata.private.json`));
    const currentMetadata = run('read-current-exact-schema', 'docker', ['exec', '-i', container.Id, 'sh', '-c',
      'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" exec /opt/bitnami/mysql/bin/mysql --protocol=TCP -h127.0.0.1 -uroot'
      + ' --default-character-set=utf8mb4 --batch --raw --skip-column-names'],
    mcpMetadataSQL(metadata.schema, metadata.table) + mcpMetadataSQL(reference.schema, reference.table));
    assert.equal(currentMetadata.command.status, 0);
    const rows = currentMetadata.output.trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
    for (const prior of [metadata, reference]) {
      assert.deepEqual(validateMcpMetadata(rows.filter(row => row.table?.toUpperCase() === prior.table.toUpperCase()),
        { table: prior.table.toUpperCase(), columns: prior.columns.map(row => row.column.toUpperCase()) }, prior.schema), prior);
    }
    const settings = run('read-current-mysql-semantics', 'docker', ['exec', '-i', container.Id, 'sh', '-c',
      'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" exec /opt/bitnami/mysql/bin/mysql --protocol=TCP -h127.0.0.1 -uroot'
      + ' --default-character-set=utf8mb4 --batch --raw --skip-column-names'],
    "START TRANSACTION READ ONLY;\nSELECT JSON_OBJECT('lowerCaseTableNames',@@lower_case_table_names,"
      + "'sqlMode',@@sql_mode,'version',VERSION());\n"
      + "SELECT JSON_OBJECT('kind','index-prefix','prefix',SUB_PART) FROM information_schema.STATISTICS"
      + ` WHERE TABLE_SCHEMA=CONVERT(0x${Buffer.from(metadata.schema).toString('hex')} USING utf8mb4)`
      + ' AND TABLE_NAME IN ('
      + [metadata.table, reference.table].map(name =>
        `CONVERT(0x${Buffer.from(name).toString('hex')} USING utf8mb4)`).join(',') + ');\nCOMMIT;\n');
    assert.equal(settings.command.status, 0);
    const semanticsRows = settings.output.trim().split('\n').map(line => JSON.parse(line));
    report.mysqlSemantics = semanticsRows[0];
    assert.ok(semanticsRows.length > 1 && semanticsRows.slice(1).every(row =>
      row.kind === 'index-prefix' && row.prefix === null));
    report.currentIndexPrefixesVerified = true;
    assert.equal(report.mysqlSemantics.lowerCaseTableNames, 1);
    privateWrite(directory, 'schema-input.private.json', { metadata, reference });
    privateWrite(directory, 'OwnedUnixSocketFactory.java', socketFactoryJava);
    privateWrite(directory, 'persistence.private.groovy', persistenceGroovy);
    privateWrite(directory, 'input.private.json', { root: directory, nonce: randomUUID(),
      outerNetwork: fs.readlinkSync('/proc/self/ns/net'), outerMount: fs.readlinkSync('/proc/self/ns/mnt'),
      sqlMode: report.mysqlSemantics.sqlMode,
      dependencies: receipt.dependencies.map(row => row.file), columns: metadata.columns.map(row => row.column),
      tables: [metadata, reference],
      ddl: [ownedTableDDL(metadata, 'AI_TOOL'), ownedTableDDL(reference, 'AI_AGENT_TOOL_REL')] });
    const input = JSON.parse(fs.readFileSync(`${directory}/input.private.json`));
    fs.mkdirSync(`${directory}/runtime`, { mode: 0o700 });
    const unit = `aibiz-mcp-owned-${randomUUID().replaceAll('-', '')}`;
    report.ownedUnit = unit;
    const execution = run('bounded-owned-rehearsal', '/usr/bin/systemd-run', ['--user', `--unit=${unit}`,
      '--wait', '--pipe', '--collect', `--property=MemoryMax=${limits.memory}`, '--property=MemorySwapMax=0',
      '--property=TasksMax=128', '--property=LimitCORE=0', '--property=LimitFSIZE=67108864',
      '/usr/bin/bwrap', '--unshare-user', '--unshare-net', '--unshare-pid', '--unshare-ipc', '--unshare-uts',
      '--new-session', '--die-with-parent', '--ro-bind', '/', '/', '--bind', directory, directory,
      '--size', String(limits.tmpfs), '--tmpfs', `${directory}/runtime`, '--proc', '/proc', '--dev', '/dev',
      '--size', '1048576', '--tmpfs', '/tmp', '--size', '1048576', '--tmpfs', '/run',
      '--clearenv', '--setenv', 'PATH', '/usr/bin:/bin', '--setenv', 'LANG', 'C.UTF-8',
      '--setenv', 'MALLOC_ARENA_MAX', '2', '--setenv', 'OWNED_MCP_NONCE', input.nonce,
      process.execPath, filename, '--inner', directory],
    undefined, { timeout: 120000 });
    assert.equal(execution.command.status, 0, 'Bounded owned rehearsal failed; inspect private receipt');
    const inner = JSON.parse(fs.readFileSync(`${directory}/inner-report.private.json`));
    assert.equal(inner.processExited, true);
    assert.equal(inner.ownedDatadirRemoved, true);
    assert.deepEqual(fs.readdirSync(`${directory}/runtime`), []);
    report.inner = inner;
    report.matrix = validateOwnedResults(inner.native);
    report.status = 'PASS-OWNED-MYSQL-NATIVE-MCP-PERSISTENCE';
    const after = run('after-exact-mysql', 'docker', ['inspect', container.Id]);
    assert.equal(after.command.status, 0);
    const observedAfter = JSON.parse(after.output)[0];
    assert.equal(observedAfter.State.StartedAt, container.State.StartedAt);
    assert.equal(observedAfter.RestartCount, container.RestartCount);
    assert.equal(hash(encode(observedAfter.Config)), hash(encode(container.Config)));
    report.sharedMysqlLifecycleUnchanged = true;
    assert.equal(fileHash(`${startup}/report.private.json`), startupSha);
    assert.equal(fileHash(filename), report.sourceBinding.sha256);
  } catch (error) {
    report.failure = error.message;
    report.status = 'FAILED-OWNED-PERSISTENCE-REHEARSAL';
    throw error;
  } finally {
    if (report.ownedUnit) {
      const state = run('final-owned-unit-state', '/usr/bin/systemctl', ['--user', 'show',
        report.ownedUnit, '--property=ActiveState', '--property=LoadState', '--property=MainPID']);
      if (/ActiveState=(?:active|activating|deactivating)/.test(state.output)) {
        run('stop-only-owned-unit', '/usr/bin/systemctl', ['--user', 'stop', report.ownedUnit]);
      }
      const stopped = run('verify-owned-unit-exited', '/usr/bin/systemctl', ['--user', 'show',
        report.ownedUnit, '--property=ActiveState', '--property=LoadState', '--property=MainPID']);
      report.ownedUnitExited = /MainPID=0/.test(stopped.output)
        && /ActiveState=(?:inactive|failed)/.test(stopped.output);
      assert.equal(report.ownedUnitExited, true, 'Owned unit must exit before copied binary cleanup');
    }
    if (mysqlRoot) fs.rmSync(mysqlRoot, { recursive: true, force: true });
    report.copiedBinariesCleaned = !mysqlRoot || !fs.existsSync(mysqlRoot);
    const files = [];
    const visit = relative => {
      for (const entry of fs.readdirSync(path.join(directory, relative), { withFileTypes: true })) {
        const name = path.posix.join(relative, entry.name);
        if (entry.isDirectory()) visit(name);
        else {
          assert.ok(entry.isFile() && !entry.isSymbolicLink());
          const file = path.join(directory, name);
          assert.equal(fs.statSync(file).mode & 0o077, 0);
          files.push({ path: name, bytes: fs.statSync(file).size, sha256: fileHash(file) });
        }
      }
    };
    visit('');
    report.retainedOutputBytes = files.reduce((total, row) => total + row.bytes, 0);
    assert.ok(report.retainedOutputBytes < limits.retainedOutputs);
    report.seal = privateWrite(directory, 'input-output-manifest.private.json',
      { startupSha, candidateSha, files });
    report.finishedAt = new Date().toISOString();
    privateWrite(directory, 'report.private.json', report);
  }
  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === filename) {
  try {
    const { values } = parseArgs({ strict: true, options: { output: { type: 'string' }, inner: { type: 'string' } } });
    if (values.inner) await innerRun(path.resolve(values.inner));
    else {
      const report = await rehearseOwnedMcp({ output: values.output });
      console.log(JSON.stringify({ status: report.status, report: `${path.resolve(values.output)}/report.private.json`,
        reportSha256: fileHash(`${path.resolve(values.output)}/report.private.json`), matrix: report.matrix,
        sharedWrites: 0, wholeStackAcceptance: false }));
    }
  } catch {
    console.error('Owned MCP persistence rehearsal failed; inspect the private output receipt');
    process.exitCode = 1;
  }
}
