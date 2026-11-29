import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.lang.reflect.Proxy;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.UUID;
import net.ibizsys.central.ISystemRuntime;
import net.ibizsys.central.dataentity.IDataEntityRuntime;
import net.ibizsys.central.database.mysql.MySQL5Dialect;
import net.ibizsys.central.plugin.util.dataentity.ds.util.PSDEDQSQLCodeGenEngine;
import net.ibizsys.model.IPSModelObject;
import net.ibizsys.model.PSModelServiceImpl;
import net.ibizsys.model.dataentity.IPSDataEntity;
import net.ibizsys.model.dataentity.defield.IPSDEField;
import net.ibizsys.model.dataentity.der.IPSDERBase;
import net.ibizsys.model.dataentity.ds.IPSDEDQFieldCondition;
import net.ibizsys.model.dataentity.ds.IPSDEDQGroupCondition;
import net.ibizsys.model.dataentity.ds.IPSDEDataQuery;
import net.ibizsys.model.dataentity.ds.IPSDEDataQueryCode;
import net.ibizsys.model.dataentity.service.IPSDEServiceAPIMethod;
import net.ibizsys.model.service.IPSSysServiceAPI;
import org.apache.ibatis.builder.SqlSourceBuilder;
import org.apache.ibatis.mapping.BoundSql;
import org.apache.ibatis.mapping.MappedStatement;
import org.apache.ibatis.mapping.SqlCommandType;
import org.apache.ibatis.mapping.SqlSource;
import org.apache.ibatis.scripting.defaults.DefaultParameterHandler;
import org.apache.ibatis.session.Configuration;

public class CurrentCentralMemberParserProbe {
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final String ENTITY = "PSMODULES/SysDesign/PSDATAENTITIES/PSDevSln.json";
    private static final String SERVICE = "PSSYSSERVICEAPIS/ModelAPI.json";
    private static final List<String> BRANCHES = List.of("CurDCAdmin", "CurDCSLNAdmin", "CurDCSLNUser");
    private static final List<String> ALL_A = List.of("a_empty", "a_expired", "a_other", "a_owned");
    private static final List<String> ALL_B = List.of("b_empty", "b_owned");
    private static final List<String> MEMBERED_A = List.of("a_expired", "a_other", "a_owned");
    private final Map<String, Object> classBindings = new TreeMap<>();
    private final List<Map<String, Object>> checks = new ArrayList<>();
    private final Set<String> parameterProperties = new TreeSet<>();
    private final Configuration configuration = new Configuration();
    private Connection connection;

    static final class TrackingModels extends PSModelServiceImpl {
        final Path root;
        final Path legacyRoot;
        final Set<String> legacyPaths;
        final Map<String, Map<String, Object>> reads = new LinkedHashMap<>();

        TrackingModels(Path root, Path legacyRoot, Set<String> legacyPaths) {
            this.root = root;
            this.legacyRoot = legacyRoot;
            this.legacyPaths = legacyPaths;
            setPSModelFolderPath(root.toString(), false);
        }

        @Override
        protected ObjectNode getObjectNode(String name) throws Exception {
            require(!Path.of(name).isAbsolute() && !Arrays.asList(name.split("/")).contains(".."),
                "Only relative native model paths may resolve");
            boolean historical = legacyPaths.contains(name);
            Path source = (historical ? legacyRoot : root).resolve(name);
            require(!Files.isSymbolicLink(source), "Native model symlinks are forbidden");
            byte[] bytes = Files.readAllBytes(source);
            require(bytes.length < 12 * 1024 * 1024, "Bounded native model required");
            ObjectNode parsed = historical ? (ObjectNode) JSON.readTree(bytes) : super.getObjectNode(name);
            require(JSON.readTree(bytes).equals(parsed), "Native loader readback differs from hashed input");
            require(sha(bytes).equals(sha(Files.readAllBytes(source))), "Native source changed during read");
            String scope = historical ? "fixed96e" : "current";
            reads.put(scope + ":" + name, row("scope", scope, "path", name, "sha256", sha(bytes),
                "bytes", bytes.length));
            return parsed;
        }
    }

    static final class Version {
        final String name;
        final TrackingModels models;
        final IPSDataEntity entity;
        final Map<String, IPSDEDataQueryCode> linked = new LinkedHashMap<>();
        final Map<String, IPSDEDataQueryCode> generated = new LinkedHashMap<>();
        final List<Map<String, Object>> runtimeCalls = new ArrayList<>();
        final Map<String, IDataEntityRuntime> runtimes = new LinkedHashMap<>();
        final MySQL5Dialect dialect = new MySQL5Dialect();
        final List<Map<String, Object>> generation = new ArrayList<>();
        ISystemRuntime system;

        Version(String name, TrackingModels models) {
            this.name = name;
            this.models = models;
            this.entity = models.getPSModelObject(IPSDataEntity.class, ENTITY);
        }

        IDataEntityRuntime runtime(String id) {
            if (runtimes.containsKey(id)) return runtimes.get(id);
            IPSDataEntity model = models.getPSModelObject(IPSDataEntity.class, id);
            require(model != null && id.equals(model.getId()), "Native entity identity must resolve exactly");
            IDataEntityRuntime proxy = (IDataEntityRuntime) Proxy.newProxyInstance(
                IDataEntityRuntime.class.getClassLoader(), new Class<?>[] { IDataEntityRuntime.class },
                (self, method, args) -> {
                    String key = method.getName();
                    runtimeCalls.add(row("boundary", "metadata-only-IDataEntityRuntime", "entity", id, "method", key));
                    switch (key) {
                        case "getSystemRuntime": return system;
                        case "getPSDataEntity": return model;
                        case "getId": return model.getId();
                        case "getName": return model.getName();
                        case "getTableName": return model.getTableName();
                        case "getPSDEFields": return model.getAllPSDEFields();
                        case "getKeyPSDEField": return model.getKeyPSDEField();
                        case "getPSDEField":
                            for (IPSDEField field : model.getAllPSDEFields()) {
                                if (args[0].toString().equalsIgnoreCase(field.getName())
                                    || args[0].toString().equalsIgnoreCase(field.getCodeName())) return field;
                            }
                            require(args.length > 1 && Boolean.TRUE.equals(args[1]), "Unresolved metadata field");
                            return null;
                        case "getPSDERInherit": return model.getPSDERInherit();
                        case "getVirtualMode": return model.getVirtualMode();
                        case "isVirtual": return model.isVirtual();
                        case "isEnableLogicValid": return model.isLogicValid();
                        case "getValidLogicValue": return model.getValidLogicValue();
                        case "getPSDEDBConfig":
                            if (model.getAllPSDEDBConfigs() != null) {
                                for (var config : model.getAllPSDEDBConfigs()) {
                                    if (args[0].equals(config.getDBType())) return config;
                                }
                            }
                            require(args.length == 2 && Boolean.TRUE.equals(args[1]), "Unresolved mandatory DB config");
                            return null;
                        case "getPSDEFieldByPredefinedType":
                            for (IPSDEField field : model.getAllPSDEFields()) {
                                if (args[0].toString().equals(field.getPredefinedType())) return field;
                            }
                            require(args.length > 1 && Boolean.TRUE.equals(args[1]), "Unresolved predefined field");
                            return null;
                        case "toString": return "ControlledMetadataRuntime:" + id;
                        case "hashCode": return System.identityHashCode(self);
                        case "equals": return self == args[0];
                        default: throw new UnsupportedOperationException("Unisolated entity runtime call: " + key);
                    }
                });
            runtimes.put(id, proxy);
            return proxy;
        }

        void prepareSystemBoundary() {
            system = (ISystemRuntime) Proxy.newProxyInstance(ISystemRuntime.class.getClassLoader(),
                new Class<?>[] { ISystemRuntime.class }, (self, method, args) -> {
                    String key = method.getName();
                    runtimeCalls.add(row("boundary", "metadata-only-ISystemRuntime", "method", key));
                    switch (key) {
                        case "getPSSystemService": return models;
                        case "getDataEntityRuntime": return runtime((String) args[0]);
                        case "getDBDialect": return dialect;
                        case "getPSDER": return models.getPSModelObject(IPSDERBase.class, (String) args[0]);
                        case "toString": return "ControlledMetadataSystem";
                        case "hashCode": return System.identityHashCode(self);
                        case "equals": return self == args[0];
                        default: throw new UnsupportedOperationException("Unisolated system runtime call: " + key);
                    }
                });
        }
    }

    public static void main(String[] args) throws Exception {
        require(args.length == 1, "One source-bound parser input required");
        new CurrentCentralMemberParserProbe().run(JSON.readTree(Files.readAllBytes(Path.of(args[0]))));
    }

    void run(JsonNode input) throws Exception {
        Path currentRoot = Path.of(input.path("modelRoot").asText());
        Path legacyRoot = Path.of(input.path("legacyRoot").asText());
        Set<String> oldPaths = new LinkedHashSet<>();
        input.path("legacyPaths").elements().forEachRemaining(value -> oldPaths.add(value.path("path").asText()));
        require("96e9e54e5a20c0eea7f9ada21bdd1a38177caf9f".equals(input.path("legacyCommit").asText()),
            "Historical control must be the fixed 96e revision");
        Version current = new Version("current", new TrackingModels(currentRoot, legacyRoot, Set.of()));
        Version legacy = new Version("fixed96e", new TrackingModels(currentRoot, legacyRoot, oldPaths));
        Map<String, Object> currentReport = inspectVersion(current, true);
        Map<String, Object> legacyReport = inspectVersion(legacy, false);
        for (Version version : List.of(current, legacy)) generate(version);
        currentReport.put("generator", row("attempts", current.generation, "controlledMetadataCalls", current.runtimeCalls));
        legacyReport.put("generator", row("attempts", legacy.generation, "controlledMetadataCalls", legacy.runtimeCalls));
        List<Actor> actors = actors();
        String before;
        String after;
        String url = "jdbc:h2:mem:m01_current_parser_" + UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=0";
        require(url.startsWith("jdbc:h2:mem:") && !url.contains("tcp:"), "Only owned in-memory JDBC is allowed");
        try (Connection db = DriverManager.getConnection(url)) {
            connection = db;
            seed(current.models);
            before = snapshot();
            for (Actor actor : actors) {
                for (Version version : List.of(current, legacy)) {
                    List<String> expectedUnion = new ArrayList<>();
                    for (String branch : BRANCHES) {
                        List<String> expected = expected(version.name, branch, actor);
                        expect(version.name + ":linked:" + branch + ":" + actor.name,
                            select(querySQL(version.linked.get(branch)), actor), expected);
                        expectedUnion.addAll(expected);
                        if (version.generated.containsKey(branch)) {
                            expect(version.name + ":vendor-generated:" + branch + ":" + actor.name,
                                select(querySQL(version.generated.get(branch)), actor), expected);
                        }
                    }
                    String union = String.join("\nUNION\n", BRANCHES.stream()
                        .map(branch -> querySQL(version.linked.get(branch))).toList());
                    expect(version.name + ":linked-union:" + actor.name, select(union, actor),
                        new ArrayList<>(new TreeSet<>(expectedUnion)));
                    if (version.generated.size() == 3) {
                        String generatedUnion = String.join("\nUNION\n", BRANCHES.stream()
                            .map(branch -> querySQL(version.generated.get(branch))).toList());
                        expect(version.name + ":vendor-generated-union:" + actor.name, select(generatedUnion, actor),
                            new ArrayList<>(new TreeSet<>(expectedUnion)));
                    }
                }
            }
            Actor outsider = actors.stream().filter(actor -> actor.name.equals("nonmember-a")).findFirst().orElseThrow();
            require(select(querySQL(current.linked.get("CurDCSLNUser")), outsider).isEmpty()
                && !select(querySQL(legacy.linked.get("CurDCSLNUser")), outsider).isEmpty(),
                "Historical negative control must disclose a nonempty fixture");
            check("fixed96e-nonmember-defect-reproduced", true);
            Actor member = actors.get(0);
            require(select(querySQL(current.linked.get("CurDCSLNUser")), member).contains("a_expired"),
                "Expiry/access mode must remain an explicit open gate");
            check("expiry-access-mode-gate-retained", true);
            try {
                select("SELECT PSDEVSLNID FROM T_SRFPSDEVSLN WHERE PSDEVSLNID=#{ctx.request.person}", outsider);
                throw new IllegalStateException("Unknown parameter property unexpectedly accepted");
            } catch (IllegalArgumentException expected) {
                check("unknown-placeholder-rejected-before-JDBC", true);
            }
            after = snapshot();
            require(before.equals(after), "SELECT checks must leave every fixture column unchanged");
        }
        boolean closed = connection.isClosed();
        require(closed, "Owned H2 connection must close");
        for (Class<?> type : List.of(PSModelServiceImpl.class, MySQL5Dialect.class, PSDEDQSQLCodeGenEngine.class,
            SqlSourceBuilder.class, DefaultParameterHandler.class, Configuration.class, org.h2.Driver.class)) bindClass(type);
        Map<String, Map<String, Object>> resolved = new LinkedHashMap<>(current.models.reads);
        resolved.putAll(legacy.models.reads);
        Map<String, Object> report = row("contract", "current-central-native-parser-result-v1",
            "status", "PASS-NATIVE-PARSER-AND-PREDICATES", "current", currentReport, "legacy", legacyReport,
            "actors", actors.size(), "checks", checks, "resolvedInputs", new ArrayList<>(resolved.values()),
            "classes", classBindings, "nativeMyBatisParameterBinding", true,
            "parameterProperties", parameterProperties, "databaseClosed", closed,
            "allFixtureColumnsUnchanged", before.equals(after), "fixtureSnapshotSha256", before,
            "engine", "H2 1.4.200 MODE=MySQL in-memory",
            "nativeAcceptance", false, "parentClosure", false,
            "controlledBoundaries", List.of("metadata-only ISystemRuntime/IDataEntityRuntime proxies",
                "synthetic actor map instead of production authentication/session",
                "native queryCode plus native CUSTOM conditions assembled by probe",
                "H2 fixture columns are VARCHAR(2000), not production SQL types",
                "direct MyBatis DefaultParameterHandler plus JDBC; no DBDataService/HTTP/authorization"));
        System.out.println(JSON.writeValueAsString(report));
    }

    Map<String, Object> inspectVersion(Version version, boolean current) throws Exception {
        bindClass(version.entity.getClass());
        require("PSDEVSLN".equals(version.entity.getName()), "Whole native PSDevSln entity required");
        List<Map<String, Object>> linked = new ArrayList<>();
        for (IPSDEDataQuery query : version.entity.getAllPSDEDataQueries()) {
            bindClass(query.getClass());
            List<IPSDEDataQueryCode> codes = query.getAllPSDEDataQueryCodes();
            require(codes != null && codes.size() == 1, "Every actual linked query must resolve once");
            IPSDEDataQueryCode code = codes.get(0);
            bindClass(code.getClass());
            require("MYSQL5".equals(code.getDBType()), "Linked dialect mismatch");
            String reference = query.getObjectNode().path("getAllPSDEDataQueryCodes").get(0).path("path").asText();
            require(reference.equals(code.getId()), "Actual native linked SQL identity mismatch");
            linked.add(row("query", query.getCodeName(), "reference", reference,
                "resolvedId", code.getId(), "class", code.getClass().getName(),
                "queryCodeSha256", sha(code.getQueryCode().getBytes(java.nio.charset.StandardCharsets.UTF_8)),
                "fullSQLSha256", sha(querySQL(code).getBytes(java.nio.charset.StandardCharsets.UTF_8))));
            version.linked.put(query.getCodeName(), code);
        }
        require(linked.size() == 7, "Whole entity query list must retain seven resolved MYSQL5 references");
        IPSDEDataQuery member = version.entity.getPSDEDataQuery("CurDCSLNUser", false);
        var join = member.getPSDEDQMain().getChildPSDEDQJoins().get(0);
        require("1N".equals(join.getJoinType()), "Member EXISTS relation must remain 1:N");
        require(join.getJoinPSDataEntityMust().getAllPSDEFields().stream()
            .anyMatch(field -> "PSDEVUSEROBJID".equals(field.getName())),
            "Member user-object field must resolve in the actual linked entity");
        var relationship = join.getJoinPSDERMust();
        bindClass(relationship.getClass());
        IPSDEDQGroupCondition group = join.getPSDEDQGroupCondition();
        Map<String, Object> identity = null;
        if (current) {
            require(group != null && "AND".equals(group.getCondOp()) && group.getPSDEDQConditions().size() == 1,
                "Current native group requires exactly one AND identity condition");
            IPSDEDQFieldCondition field = (IPSDEDQFieldCondition) group.getPSDEDQConditions().get(0);
            bindClass(group.getClass());
            bindClass(field.getClass());
            IPSDEField nativeField = field.getPSDEFieldMust();
            bindClass(nativeField.getClass());
            require("PSDEVUSEROBJID".equals(nativeField.getName()) && "SESSIONCONTEXT".equals(field.getPSVARTypeId())
                && "SRFPERSONID".equals(field.getCondValue()) && "EQ".equals(field.getCondOp()) && !field.isIgnoreEmpty(),
                "Actual typed native identity must be trusted, equal and non-optional");
            identity = row("field", nativeField.getName(), "fieldClass", nativeField.getClass().getName(),
                "fieldId", nativeField.getId(), "variableKind", field.getPSVARTypeId(), "value", field.getCondValue(),
                "operator", field.getCondOp(), "ignoreEmpty", field.isIgnoreEmpty(), "conditions", 1,
                "groupClass", group.getClass().getName(), "conditionClass", field.getClass().getName(),
                "relationship", relationship.getId());
        } else require(group == null, "Fixed 96e native negative control must lack the identity group");
        List<String> union = version.entity.getPSDEDataSet("CurDCSLNUser", false).getPSDEDataQueries().stream()
            .map(IPSDEDataQuery::getCodeName).toList();
        require(union.equals(BRANCHES), "Native dataset must retain both administrator branches");
        IPSSysServiceAPI service = version.models.getPSModelObject(IPSSysServiceAPI.class, SERVICE);
        bindClass(service.getClass());
        var centers = service.getPSDEServiceAPIs().stream().filter(api -> "PSDEVCENTER".equals(api.getName())).toList();
        require(centers.size() == 1, "Native center service must resolve uniquely");
        var published = centers.get(0).getPSDEServiceAPIMethods().stream()
            .filter(method -> "FetchDefault".equals(method.getCodeName())).toList();
        require(published.size() == (current ? 1 : 0), "Current and fixed96e publication must stay distinct");
        if (current) {
            IPSDEServiceAPIMethod method = published.get(0);
            require("POST".equals(method.getRequestMethod()) && "READ".equals(method.getDataAccessAction()),
                "Native current center publication must retain POST/READ");
            bindClass(method.getClass());
        }
        check(version.name + ":actual-typed-model-and-linked-references", true);
        return row("sourceCommit", current ? "e6a61c450939fa4afb369fbd368d7200718934d2-plus-reviewed-structured-patch"
            : "96e9e54e5a20c0eea7f9ada21bdd1a38177caf9f",
            "typedIdentity", identity, "linkedQueries", linked, "datasetUnion", union,
            "centerFetchDefaultPOSTREAD", current);
    }

    void generate(Version version) throws Exception {
        version.prepareSystemBoundary();
        for (String branch : BRANCHES) {
            Map<String, Object> attempt = row("query", branch,
                "generatorClass", PSDEDQSQLCodeGenEngine.class.getName(),
                "method", "generatePSDEDataQueryCode(IPSDEDataQuery,Map)");
            try {
                IPSDEDataQuery query = version.entity.getPSDEDataQuery(branch, false);
                PSDEDQSQLCodeGenEngine engine = new PSDEDQSQLCodeGenEngine(version.runtime(version.entity.getId()), version.dialect);
                IPSDEDataQueryCode generated = engine.generatePSDEDataQueryCode(query, null);
                bindClass(generated.getClass());
                version.generated.put(branch, generated);
                IPSDEDataQueryCode source = version.linked.get(branch);
                boolean currentMember = "current".equals(version.name) && "CurDCSLNUser".equals(branch);
                String placeholder = "#{ctx.sessioncontext.srfpersonid}";
                int identityBindings = querySQL(generated).split(java.util.regex.Pattern.quote(placeholder), -1).length - 1;
                boolean memberGroupParenthesesOnly = false;
                if (currentMember) {
                    String bare = "  AND  t41.`PSDEVUSEROBJID` = " + placeholder + " )";
                    String grouped = "  AND  ( t41.`PSDEVUSEROBJID` = " + placeholder + " ) )";
                    List<String> expected = new ArrayList<>(conditions(source));
                    require(expected.get(0).contains(bare), "Reviewed current native member condition changed");
                    expected.set(0, expected.get(0).replace(bare, grouped));
                    memberGroupParenthesesOnly = source.getQueryCode().equals(generated.getQueryCode())
                        && expected.equals(conditions(generated));
                    require(memberGroupParenthesesOnly && identityBindings == 1,
                        "Actual vendor member generation must retain exactly one trusted binding; only explicit group parentheses may differ");
                }
                if ("fixed96e".equals(version.name) && "CurDCSLNUser".equals(branch)) {
                    require(identityBindings == 0, "Fixed96e generation must reproduce the missing identity predicate");
                }
                attempt.putAll(row("status", "generated", "generated", generated.getObjectNode(),
                    "fullSQL", querySQL(generated),
                    "fullSQLSha256", sha(querySQL(generated).getBytes(java.nio.charset.StandardCharsets.UTF_8)),
                    "linkedFullSQLSha256", sha(querySQL(source).getBytes(java.nio.charset.StandardCharsets.UTF_8)),
                    "wholeQueryCodeEqual", source.getQueryCode().equals(generated.getQueryCode()),
                    "wholeConditionsEqual", conditions(source).equals(conditions(generated)),
                    "wholeSQLByteEqual", querySQL(source).equals(querySQL(generated)),
                    "memberIdentityBindingCount", identityBindings,
                    "reviewedMemberGroupParenthesesOnly", memberGroupParenthesesOnly,
                    "firstSQLDifference", firstDifference(querySQL(source), querySQL(generated))));
            } catch (Throwable error) {
                attempt.putAll(row("status", "failed", "error", row("type", error.getClass().getName(),
                    "message", String.valueOf(error.getMessage()),
                    "stack", Arrays.stream(error.getStackTrace()).limit(12).map(Object::toString).toList())));
            }
            version.generation.add(attempt);
        }
    }

    static List<String> conditions(IPSDEDataQueryCode code) {
        if (code.getPSDEDataQueryCodeConds() == null) return List.of();
        return code.getPSDEDataQueryCodeConds().stream().map(condition -> {
            require("CUSTOM".equals(condition.getCondType()), "Only actual native CUSTOM conditions allowed");
            return condition.getCustomCond();
        }).toList();
    }

    static String querySQL(IPSDEDataQueryCode code) {
        String sql = code.getQueryCode();
        List<String> conditions = conditions(code);
        if (!conditions.isEmpty()) sql += " WHERE " + String.join(" AND ", conditions.stream().map(value -> "(" + value + ")").toList());
        require(sql.startsWith("SELECT") && !sql.contains(";"), "Only one actual native SELECT is permitted");
        return sql;
    }

    List<String> select(String sql, Actor actor) throws Exception {
        Map<String, Object> session = new LinkedHashMap<>();
        session.put("srfpersonid", actor.person);
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("psdevcenterid", actor.center);
        data.put("srfpersonid", "request_override_must_not_be_actor");
        Map<String, Object> params = Map.of("ctx", Map.of("sessioncontext", session, "datacontext", data));
        SqlSource source = new SqlSourceBuilder(configuration).parse(sql, Map.class, Collections.emptyMap());
        BoundSql bound = source.getBoundSql(params);
        for (var mapping : bound.getParameterMappings()) {
            String property = mapping.getProperty();
            if (!Set.of("ctx.sessioncontext.srfpersonid", "ctx.datacontext.psdevcenterid").contains(property)) {
                throw new IllegalArgumentException("Unreviewed native parameter property: " + property);
            }
            parameterProperties.add(property);
        }
        MappedStatement mapped = new MappedStatement.Builder(configuration, "current_native_probe", source, SqlCommandType.SELECT).build();
        List<String> ids = new ArrayList<>();
        try (PreparedStatement statement = connection.prepareStatement(bound.getSql())) {
            new DefaultParameterHandler(mapped, params, bound).setParameters(statement);
            try (ResultSet rows = statement.executeQuery()) {
                while (rows.next()) ids.add(rows.getString("PSDEVSLNID"));
            }
        }
        Collections.sort(ids);
        return ids;
    }

    private final Map<String, IPSDataEntity> tables = new LinkedHashMap<>();
    void seed(TrackingModels models) throws Exception {
        for (String path : List.of(ENTITY,
            "PSMODULES/SysDesign/PSDATAENTITIES/PSDevSlnUser.json",
            "PSMODULES/DevCenter/PSDATAENTITIES/PSDevUser.json",
            "PSMODULES/DevCenter/PSDATAENTITIES/PSDevUserObj.json",
            "PSMODULES/DevCenter/PSDATAENTITIES/PSDevCenter.json",
            "PSMODULES/DevCenter/PSDATAENTITIES/PSDCDeployCenter.json")) {
            IPSDataEntity entity = models.getPSModelObject(IPSDataEntity.class, path);
            require(entity.getTableName().matches("T_[A-Z0-9_]+"), "Unsafe native table");
            tables.put(entity.getTableName(), entity);
            List<String> columns = new ArrayList<>();
            for (IPSDEField field : entity.getAllPSDEFields()) {
                require(field.getName().matches("[A-Z][A-Z0-9_]*"), "Unsafe native column");
                columns.add("`" + field.getName() + "` VARCHAR(2000)");
            }
            connection.createStatement().execute("CREATE TABLE `" + entity.getTableName() + "` (" + String.join(",", columns) + ")");
        }
        for (String dc : List.of("center_a", "center_b")) insert("T_SRFPSDEVCENTER", row("PSDEVCENTERID", dc));
        for (Actor actor : actors().subList(0, 7)) {
            insert("T_SRFPSDEVUSER", row("PSDEVUSERID", actor.person, "LOGINNAME", "login_" + actor.person,
                "ADMINMODE", actor.centerAdmin ? "1" : "0", "ENABLE", "1"));
            insert("T_SRFPSDEVUSEROBJ", row("PSDEVUSEROBJID", actor.person, "PSDEVCENTERID", actor.center,
                "ENABLE", "1", "VALIDFLAG", "1"));
        }
        for (String id : ALL_A) insert("T_SRFPSDEVSLN", row("PSDEVSLNID", id, "PSDEVCENTERID", "center_a", "ADMINPSDEVUSERID", "person_owner_a"));
        for (String id : ALL_B) insert("T_SRFPSDEVSLN", row("PSDEVSLNID", id, "PSDEVCENTERID", "center_b", "ADMINPSDEVUSERID", "person_owner_b"));
        grant("grant_a_owned", "a_owned", "person_member_a", "3", null);
        grant("grant_a_other", "a_other", "person_other_a", "1", null);
        grant("grant_a_expired", "a_expired", "person_member_a", "0", "2000-01-01");
        grant("grant_b_owned", "b_owned", "person_member_b", "3", null);
    }

    void grant(String id, String scheme, String person, String mode, String expiry) throws Exception {
        insert("T_SRFPSDEVSLNUSER", row("PSDEVSLNUSERID", id, "PSDEVSLNID", scheme,
            "PSDEVUSEROBJID", person, "ACCMODE", mode, "EXPIREDTIME", expiry, "ALLSYSFLAG", "1"));
    }

    void insert(String table, Map<String, Object> values) throws Exception {
        String sql = "INSERT INTO `" + table + "` (`" + String.join("`,`", values.keySet()) + "`) VALUES ("
            + String.join(",", Collections.nCopies(values.size(), "?")) + ")";
        try (PreparedStatement statement = connection.prepareStatement(sql)) {
            int index = 1;
            for (Object value : values.values()) statement.setString(index++, (String) value);
            require(statement.executeUpdate() == 1, "Owned fixture insert failed");
        }
    }

    String snapshot() throws Exception {
        Map<String, Object> snapshot = new TreeMap<>();
        for (String table : tables.keySet()) {
            List<Map<String, String>> rows = new ArrayList<>();
            try (var statement = connection.createStatement(); ResultSet result = statement.executeQuery("SELECT * FROM `" + table + "`")) {
                ResultSetMetaData metadata = result.getMetaData();
                while (result.next()) {
                    Map<String, String> row = new TreeMap<>();
                    for (int index = 1; index <= metadata.getColumnCount(); index++) row.put(metadata.getColumnLabel(index), result.getString(index));
                    rows.add(row);
                }
            }
            rows.sort((a, b) -> a.toString().compareTo(b.toString()));
            snapshot.put(table, rows);
        }
        return sha(JSON.writeValueAsBytes(snapshot));
    }

    static List<Actor> actors() {
        return List.of(new Actor("member-a", "person_member_a", "center_a", false, false),
            new Actor("other-member-a", "person_other_a", "center_a", false, false),
            new Actor("nonmember-a", "person_outsider_a", "center_a", false, false),
            new Actor("member-b", "person_member_b", "center_b", false, false),
            new Actor("center-admin-a", "person_admin_a", "center_a", true, false),
            new Actor("scheme-owner-a", "person_owner_a", "center_a", false, true),
            new Actor("scheme-owner-b", "person_owner_b", "center_b", false, true),
            new Actor("foreign-person-at-a", "person_member_b", "center_a", false, false),
            new Actor("a-person-at-b", "person_member_a", "center_b", false, false),
            new Actor("login-not-object-id", "login_person_member_a", "center_a", false, false),
            new Actor("grant-row-not-object-id", "grant_a_owned", "center_a", false, false),
            new Actor("anonymous", null, null, false, false),
            new Actor("missing-person", null, "center_a", false, false),
            new Actor("empty-person", "", "center_a", false, false),
            new Actor("injected-person", "' OR 1=1 --", "center_a", false, false));
    }

    static List<String> expected(String version, String branch, Actor actor) {
        if ("CurDCAdmin".equals(branch)) return actor.centerAdmin && "center_a".equals(actor.center) ? ALL_A : List.of();
        if ("CurDCSLNAdmin".equals(branch)) return actor.schemeOwner ? ("center_a".equals(actor.center) ? ALL_A : ALL_B) : List.of();
        if (actor.center == null) return List.of();
        if ("fixed96e".equals(version)) return "center_a".equals(actor.center) ? MEMBERED_A : List.of("b_owned");
        if ("person_member_a".equals(actor.person) && "center_a".equals(actor.center)) return List.of("a_expired", "a_owned");
        if ("person_other_a".equals(actor.person) && "center_a".equals(actor.center)) return List.of("a_other");
        if ("person_member_b".equals(actor.person) && "center_b".equals(actor.center)) return List.of("b_owned");
        return List.of();
    }

    void expect(String name, List<String> actual, List<String> expected) {
        require(actual.equals(expected), name + ": expected " + expected + ", actual " + actual);
        checks.add(row("name", name, "passed", true, "rows", actual));
    }

    void check(String name, boolean passed) { require(passed, name); checks.add(row("name", name, "passed", passed)); }

    void bindClass(Class<?> type) throws Exception {
        if (classBindings.containsKey(type.getName())) return;
        String entry = "/" + type.getName().replace('.', '/') + ".class";
        byte[] bytes;
        try (var stream = type.getResourceAsStream(entry)) { bytes = stream.readAllBytes(); }
        classBindings.put(type.getName(), row("origin", type.getProtectionDomain().getCodeSource().getLocation().toURI().getPath(),
            "entry", entry.substring(1), "sha256", sha(bytes), "bytes", bytes.length,
            "major", ((bytes[6] & 255) << 8) | (bytes[7] & 255)));
    }

    static int firstDifference(String a, String b) {
        int length = Math.min(a.length(), b.length());
        for (int index = 0; index < length; index++) if (a.charAt(index) != b.charAt(index)) return index;
        return a.length() == b.length() ? -1 : length;
    }
    static Map<String, Object> row(Object... values) {
        Map<String, Object> result = new LinkedHashMap<>();
        for (int index = 0; index < values.length; index += 2) result.put((String) values[index], values[index + 1]);
        return result;
    }
    static String sha(byte[] bytes) throws Exception {
        return java.util.HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
    }
    static void require(boolean test, String message) { if (!test) throw new IllegalStateException(message); }
    record Actor(String name, String person, String center, boolean centerAdmin, boolean schemeOwner) {}
}
