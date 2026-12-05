import java.nio.file.*
import groovy.json.JsonOutput
import liquibase.changelog.ChangeLogParameters
import liquibase.parser.ChangeLogParserFactory
import liquibase.resource.ClassLoaderResourceAccessor
import liquibase.change.core.InsertDataChange
import liquibase.change.core.CreateTableChange
import liquibase.change.core.AddForeignKeyConstraintChange
import liquibase.change.core.DropColumnChange
import cn.ibizlab.util.config.LiquibaseConfiguration
import org.springframework.context.annotation.AnnotationConfigApplicationContext
import org.springframework.core.env.PropertiesPropertySource
import org.springframework.jdbc.datasource.DriverManagerDataSource

def properties = new Properties()
Files.newInputStream(Paths.get(args[0])).withCloseable { properties.load(it) }
def schema = args[2]
assert schema ==~ /scoped_admin_[a-f0-9]{12}/
assert properties.getProperty('spring.datasource.url').startsWith('jdbc:mysql://127.0.0.1:13306/' + schema + '?')
assert properties.getProperty('spring.datasource.defaultSchema') == schema
properties.setProperty('spring.datasource.isSyncDBSchema', 'true')
properties.setProperty('spring.liquibase.enabled', 'true')
def dataSource = new DriverManagerDataSource(properties.getProperty('spring.datasource.url'),
    properties.getProperty('spring.datasource.username'), properties.getProperty('spring.datasource.password'))
dataSource.setDriverClassName('com.mysql.jdbc.Driver')
dataSource.connection.withCloseable { connection ->
    assert connection.catalog == schema
    connection.createStatement().withCloseable { statement ->
        statement.executeQuery("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA='" + schema + "'").withCloseable {
            assert it.next() && it.getInt(1) == 0
        }
    }
}
// The native Spring bean owns all schema/seed execution and its preconditions.
def context = new AnnotationConfigApplicationContext()
context.environment.propertySources.addFirst(new PropertiesPropertySource('owned-native', properties))
context.beanFactory.registerSingleton('dataSource', dataSource)
context.register(LiquibaseConfiguration)
try { context.refresh() } finally { context.close() }
def replay = new AnnotationConfigApplicationContext()
replay.environment.propertySources.addFirst(new PropertiesPropertySource('owned-native', properties))
replay.beanFactory.registerSingleton('dataSource', dataSource)
replay.register(LiquibaseConfiguration)
try { replay.refresh() } finally { replay.close() }
def accessor = new ClassLoaderResourceAccessor()
def parsed = ChangeLogParserFactory.instance.getParser('liquibase/master.xml', accessor)
    .parse('liquibase/master.xml', new ChangeLogParameters(), accessor)
def initialFile = 'liquibase/changelog/20231201040231_changelog.xml'
def initial = parsed.changeSets.findAll { it.filePath == initialFile }.collectMany { changeSet ->
    changeSet.changes.findAll { it instanceof InsertDataChange }.collect {
        [table: it.tableName, columns: it.columns.collectEntries { [(it.name.toUpperCase()): it.valueObject?.toString()] }]
    }
}
def person = initial.find { it.table == 'SYS_PERSON' }.columns
def password = person.USER_PASSWORD
assert password != null && password.length() > 0 && password.length() < 64
Files.write(Paths.get(args[1], 'bootstrap-login.private.json'),
    JsonOutput.toJson([loginname: person.UID, password: password]).bytes, StandardOpenOption.CREATE_NEW)
def checks = []
def schemaChecks = []
dataSource.connection.withCloseable { connection ->
    parsed.changeSets.collectMany { it.changes }.findAll { it instanceof CreateTableChange }.each { table ->
        def dropped = parsed.changeSets.collectMany { it.changes }.findAll {
            it instanceof DropColumnChange && it.tableName.equalsIgnoreCase(table.tableName)
        }.collectMany { change -> (change.columns.collect { it.name } + [change.columnName])
            .findAll { it != null }.collect { it.toUpperCase() } }
        def actualColumns = []
        connection.metaData.getColumns(schema, null, table.tableName.toLowerCase(), null).withCloseable {
            while (it.next()) actualColumns.add(it.getString('COLUMN_NAME').toUpperCase())
        }
        assert table.columns.every { it.name.toUpperCase() in actualColumns || it.name.toUpperCase() in dropped }:
            'NATIVE_PHYSICAL_COLUMN_GAP_' + table.tableName
        def actualKeys = []
        connection.metaData.getPrimaryKeys(schema, null, table.tableName.toLowerCase()).withCloseable {
            while (it.next()) actualKeys.add(it.getString('COLUMN_NAME').toUpperCase())
        }
        def expectedKeys = table.columns.findAll { it.constraints?.primaryKey }.collect { it.name.toUpperCase() }
        assert expectedKeys.every { it in actualKeys }: 'NATIVE_PHYSICAL_PRIMARY_KEY_GAP'
        schemaChecks.add([table: table.tableName, columnsMatched: true, primaryKeysMatched: true])
    }
    parsed.changeSets.collectMany { it.changes }.findAll { it instanceof AddForeignKeyConstraintChange }.each { key ->
        def keys = []
        connection.metaData.getImportedKeys(schema, null, key.baseTableName.toLowerCase()).withCloseable {
            while (it.next()) keys.add(it.getString('FK_NAME'))
        }
        assert key.constraintName in keys: 'NATIVE_PHYSICAL_FOREIGN_KEY_GAP'
    }
    initial.each { seed ->
        assert seed.table ==~ /[A-Z_]+/
        connection.prepareStatement('SELECT * FROM `' + seed.table + '` WHERE ID=?').withCloseable { statement ->
            statement.setString(1, seed.columns.ID)
            statement.executeQuery().withCloseable { rows ->
                assert rows.next(): 'NATIVE_SEED_ROW_MISSING'
                seed.columns.each { key, value ->
                    def actual = rows.getObject(key)
                    assert (actual == null ? null : actual.toString()) == value: 'NATIVE_SEED_VALUE_MISMATCH'
                }
                assert !rows.next()
                checks.add([table: seed.table, matched: true])
            }
        }
    }
    connection.createStatement().withCloseable { statement ->
        statement.executeQuery('SELECT COUNT(*) FROM DATABASECHANGELOG').withCloseable {
            assert it.next()
            assert it.getInt(1) == parsed.changeSets.size(): 'NATIVE_CHANGELOG_LEDGER_INCOMPLETE'
        }
    }
}
Files.write(Paths.get(args[1], 'bootstrap-evidence.private.json'), JsonOutput.toJson([
    status: 'PASS-NATIVE-LIQUIBASE-BOOTSTRAP', changeSets: parsed.changeSets.size(),
    initialRows: checks, credentialSource: 'literal-in-native-changeset',
    authority: 'native-global-bootstrap-only', organizationOwner: false,
    nativeConfiguration: LiquibaseConfiguration.name,
    schemaChecks: schemaChecks, nativeForeignKeysMatched: true,
    nativeInitializationPasses: 2,
]).bytes, StandardOpenOption.CREATE_NEW)
