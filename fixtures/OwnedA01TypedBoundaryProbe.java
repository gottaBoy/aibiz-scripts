import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.InputStream;
import java.lang.reflect.InvocationHandler;
import java.lang.reflect.Proxy;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import net.ibizsys.central.ISystemRuntime;
import net.ibizsys.central.SystemRuntime;
import net.ibizsys.central.dataentity.IDataEntityRuntime;
import net.ibizsys.central.dataentity.service.DEServiceAPIRuntime;
import net.ibizsys.central.service.ISysServiceAPIRuntime;
import net.ibizsys.central.service.SysServiceAPILevels;
import net.ibizsys.central.util.EntityDTO;
import net.ibizsys.central.util.IEntityDTO;
import net.ibizsys.central.util.ISearchContextDTO;
import net.ibizsys.central.util.SearchContextDTO;
import net.ibizsys.model.dataentity.action.IPSDEAction;
import net.ibizsys.model.dataentity.action.IPSDEActionInput;
import net.ibizsys.model.dataentity.ds.IPSDEDataSet;
import net.ibizsys.model.dataentity.ds.IPSDEDataSetInput;
import net.ibizsys.model.dataentity.defield.IPSDEField;
import net.ibizsys.model.dataentity.service.IPSDEServiceAPIMethod;
import net.ibizsys.modeling.core.dataentity.security.PSModelDEAccessManager;
import net.ibizsys.modeling.core.security.ISystemAccessManager;
import net.ibizsys.runtime.dataentity.service.DEMethodInputTypes;
import net.ibizsys.runtime.security.IUserContext;
import net.ibizsys.runtime.security.UserContext;
import net.ibizsys.runtime.util.AppContext;
import net.ibizsys.runtime.util.DataTypes;
import net.ibizsys.runtime.util.ErrorException;
import net.ibizsys.runtime.util.Errors;
import net.ibizsys.runtime.util.EntityBase;
import org.springframework.http.ResponseEntity;
import net.ibizsys.central.cloud.core.service.util.ResponseExceptionHandler;

/**
 * Controlled native entry/argument contract, never authenticated HTTP acceptance.
 * Method metadata, DTO factories and user contexts are explicit fixture dependencies.
 * The inherited invokeMethod/argument/access paths and real root policy execute.
 */
public final class OwnedA01TypedBoundaryProbe {
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final String ROOT = "PSDEVSLNSYS";
    private static final String CONTRACT = "a01-native-typed-entry-rehearsal-v1";

    private static Map<String, Object> row(Object... values) {
        Map<String, Object> result = new LinkedHashMap<>();
        for (int i = 0; i < values.length; i += 2) result.put((String) values[i], values[i + 1]);
        return result;
    }
    private static void require(boolean value, String message) {
        if (!value) throw new AssertionError(message);
    }
    @SuppressWarnings("unchecked")
    private static <T> T proxy(Class<T> type, InvocationHandler handler) {
        return (T) Proxy.newProxyInstance(type.getClassLoader(), new Class<?>[] {type}, (object, method, args) -> {
            if (method.getDeclaringClass() == Object.class) {
                if ("toString".equals(method.getName())) return "Controlled-" + type.getSimpleName();
                if ("hashCode".equals(method.getName())) return System.identityHashCode(object);
                if ("equals".equals(method.getName())) return object == args[0];
            }
            return handler.invoke(object, method, args);
        });
    }
    private static String sha(byte[] bytes) throws Exception {
        StringBuilder text = new StringBuilder();
        for (byte value : MessageDigest.getInstance("SHA-256").digest(bytes))
            text.append(String.format("%02x", value & 255));
        return text.toString();
    }
    private static Map<String, Object> image() throws Exception {
        String stat = Files.readString(Path.of("/proc/self/stat"));
        String[] fields = stat.substring(stat.lastIndexOf(')') + 2).split(" ");
        return row("pid", ProcessHandle.current().pid(), "startTicks", fields[19],
            "exe", Files.readSymbolicLink(Path.of("/proc/self/exe")).toString(),
            "status", Files.readString(Path.of("/proc/self/status")),
            "children", ProcessHandle.current().children().count());
    }
    private static Map<String, Object> root(AppContext app) {
        if (!app.contains(ROOT)) return row("present", false, "javaType", "absent");
        Object value = app.get(ROOT);
        return row("present", true, "javaType", value == null ? "null" : value.getClass().getName(), "value", value);
    }
    private static final class LookupReached extends Error {
        LookupReached() { super("String surrogate reached grant lookup; not an authorization outcome"); }
    }
    private static final class Manager extends PSModelDEAccessManager {
        int calls;
        int lookups;
        Map<String, Object> observedRoot;
        final AppContext app;
        Manager(AppContext app) { this.app = app; }
        private void observe() { calls++; observedRoot = root(app); }
        @Override public boolean testDataAccessAction(IUserContext user, IDataEntityRuntime parent,
                String parentKey, Object key, IEntityDTO input, String action) throws Exception {
            observe(); return super.testDataAccessAction(user, parent, parentKey, key, input, action);
        }
        @Override public boolean testDataAccessAction(IUserContext user, IDataEntityRuntime parent,
                String parentKey, ISearchContextDTO input, String action) throws Exception {
            observe(); return super.testDataAccessAction(user, parent, parentKey, input, action);
        }
        @Override public ISystemAccessManager getSystemAccessManager() {
            return proxy(ISystemAccessManager.class, (object, method, args) -> {
                if ("getPSDevUserBase".equals(method.getName())) { lookups++; throw new LookupReached(); }
                throw new AssertionError("Unexpected authorization operation: " + method.getName());
            });
        }
    }
    private static final class Runtime extends DEServiceAPIRuntime {
        final Manager manager;
        final Object input;
        final String action;
        int dataCalls;
        int metadataCalls;
        Runtime(Manager manager, Object input, String action) {
            this.manager = manager; this.input = input; this.action = action;
        }
        @Override public ISystemRuntime getSystemRuntime() { return new SystemRuntime(); }
        @Override public ISysServiceAPIRuntime getSysServiceAPIRuntime() {
            return proxy(ISysServiceAPIRuntime.class, (object, method, args) -> {
                if ("getAPILevel".equals(method.getName())) return SysServiceAPILevels.CORE;
                throw new AssertionError("Unexpected API metadata: " + method.getName());
            });
        }
        @Override public IDataEntityRuntime getDataEntityRuntime() {
            return proxy(IDataEntityRuntime.class, (object, method, args) -> {
                switch (method.getName()) {
                case "getDataEntityAccessManager": return manager;
                case "isEnableVersionControl": case "isEnableVersionStorage": return false;
                case "getDEMethodDTO": return input;
                case "getKeyPSDEField": return proxy(IPSDEField.class, (field, entry, values) -> {
                    if ("getStdDataType".equals(entry.getName())) return DataTypes.VARCHAR;
                    if ("getLowerCaseName".equals(entry.getName())) return "psmoduleid";
                    throw new AssertionError("Unexpected key metadata: " + entry.getName());
                });
                default:
                    dataCalls++;
                    throw new AssertionError("Native denial reached downstream data operation: " + method.getName());
                }
            });
        }
        @Override public IPSDEServiceAPIMethod getPSDEServiceAPIMethod(String name, boolean tryMode) {
            require(name.equals("READ".equals(action) ? "FetchCurSys" : "Update"), "Wrong native method");
            metadataCalls++;
            return proxy(IPSDEServiceAPIMethod.class, (object, method, args) -> {
                String key = method.getName();
                if ("getDataAccessAction".equals(key)) return action;
                if ("getPSDEAction".equals(key) || "getPSDEActionMust".equals(key))
                    return "READ".equals(action) ? null : action();
                if ("getPSDEDataSet".equals(key) || "getPSDEDataSetMust".equals(key)) return dataset();
                throw new AssertionError("Unexpected native method metadata: " + key);
            });
        }
        private IPSDEAction action() {
            return proxy(IPSDEAction.class, (object, method, args) -> {
                if ("getPSDEActionInput".equals(method.getName()))
                    return proxy(IPSDEActionInput.class, (value, entry, values) -> {
                        if ("getType".equals(entry.getName())) return DEMethodInputTypes.DTO;
                        if ("getPSDEMethodDTOMust".equals(entry.getName())) return null;
                        throw new AssertionError("Unexpected action input metadata: " + entry.getName());
                    });
                throw new AssertionError("Denial passed action access checking: " + method.getName());
            });
        }
        private IPSDEDataSet dataset() {
            return proxy(IPSDEDataSet.class, (object, method, args) -> {
                if ("getPSDEDataSetInput".equals(method.getName()))
                    return proxy(IPSDEDataSetInput.class, (value, entry, values) -> {
                        if ("getType".equals(entry.getName())) return DEMethodInputTypes.DTO;
                        throw new AssertionError("Unexpected search input metadata: " + entry.getName());
                    });
                throw new AssertionError("Denial passed dataset access checking: " + method.getName());
            });
        }
    }
    @SuppressWarnings("unchecked")
    private static Map<String, Object> invoke(Map<String, Object> entry, boolean surrogate) throws Throwable {
        Map<String, Object> setup = (Map<String, Object>) entry.get("root");
        AppContext app = new AppContext();
        if (Boolean.TRUE.equals(setup.get("present"))) app.set(ROOT, setup.get("value"));
        require(root(app).equals(setup), "Typed value changed during plan decoding");
        Map<String, Object> canonical = surrogate ? null : (Map<String, Object>) entry.get("canonicalCase");
        String action = surrogate ? (String) entry.get("accessAction") : (String) canonical.get("accessAction");
        String id = surrogate ? (String) entry.get("id") : (String) canonical.get("id");
        String actor = surrogate ? (String) entry.get("actorLabel")
            : (String) ((Map<String, Object>) canonical.get("principal")).get("personId");
        EntityBase body = "READ".equals(action) ? new SearchContextDTO() : new EntityDTO();
        ((Map<String, Object>) entry.get("body")).forEach(body::set);
        Map<String, Object> before = new LinkedHashMap<>(body.any());
        IUserContext previous = UserContext.getCurrent();
        IUserContext controlled = proxy(IUserContext.class, (object, method, args) -> {
            if ("getAppContext".equals(method.getName())) return app;
            throw new AssertionError("Controlled root contract requested identity/authority: " + method.getName());
        });
        Manager manager = new Manager(app);
        Runtime runtime = new Runtime(manager, body, action);
        require(Runtime.class.getMethod("invokeMethod", String.class,
            net.ibizsys.central.dataentity.service.IDEServiceAPIRSRuntime.class, String.class,
            String.class, Object.class, String.class, Object.class).getDeclaringClass() == DEServiceAPIRuntime.class,
            "Native public entry was overridden");
        Map<String, Object> result = row("id", id, "actorLabel", actor, "method", entry.get("method"),
            "beforeRoot", root(app), "inputBefore", before);
        try {
            UserContext.setCurrent(controlled);
            Throwable failure = null;
            try {
                runtime.invokeMethod(null, null, null, (String) entry.get("method"),
                    body, (String) entry.get("key"), null);
            } catch (Throwable error) { failure = error; }
            require(manager.calls == 1 && runtime.metadataCalls == 1, "Native entry/manager path did not execute once");
            require(before.equals(body.any()), "Native denial mutated input DTO");
            require(root(app).equals(setup) && manager.observedRoot.equals(setup), "Native typed context was coerced");
            require(runtime.dataCalls == 0, "A downstream physical operation was attempted");
            if (surrogate) {
                require(failure instanceof LookupReached && manager.lookups == 1, "String surrogate was treated as typed/null root");
                result.put("root", root(app));
                result.put("outcome", "grant-lookup-tripwire-not-authorization-result");
            } else {
                require(failure instanceof ErrorException, "Expected actual root ErrorException, not parser/runtime failure");
                require(((ErrorException) failure).getErrorCode() == Errors.ACCESSDENY, "Wrong native error code");
                ResponseEntity<?> mapped = new ResponseExceptionHandler().getResponseEntity(failure);
                require(mapped.getStatusCodeValue() == 403, "Actual error mapper did not produce403");
                require(JSON.valueToTree(mapped.getBody()).get("code").asInt() == Errors.ACCESSDENY, "Wrong mapped error");
                require(manager.lookups == 0, "Invalid root reached grant lookup");
                result.putAll(row("caseSha256", entry.get("sha256"), "entryCalls", runtime.metadataCalls,
                    "managerCalls", manager.calls, "managerRoot", manager.observedRoot, "afterRoot", root(app),
                    "mappedStatus", mapped.getStatusCodeValue(), "errorCode", Errors.ACCESSDENY,
                    "inputAfter", new LinkedHashMap<>(body.any())));
            }
            result.putAll(row("grantLookups", manager.lookups, "dataCalls", runtime.dataCalls));
        } finally { UserContext.setCurrent(previous); }
        result.put("contextRestored", UserContext.getCurrent() == previous);
        require(Boolean.TRUE.equals(result.get("contextRestored")), "Previous thread context was not restored");
        return result;
    }
    private static Map<String, Object> origin(Class<?> type, Path classes) throws Exception {
        String entry = type.getName().replace('.', '/') + ".class";
        Path actual = Path.of(type.getProtectionDomain().getCodeSource().getLocation().toURI()).toRealPath();
        require(actual.equals(classes), "Current compiled class not selected: " + type.getName());
        try (InputStream input = type.getResourceAsStream("/" + entry)) {
            require(input != null, "Class resource absent");
            return row("name", type.getName(), "entry", entry, "origin", actual.toString(), "sha256", sha(input.readAllBytes()));
        }
    }
    @SuppressWarnings("unchecked")
    public static void main(String[] args) throws Exception {
        require(args.length == 3, "Plan, private output and current classes are required");
        Path directory = Path.of(args[1]).toRealPath(), classes = Path.of(args[2]).toRealPath();
        byte[] bytes = Files.readAllBytes(Path.of(args[0]));
        Map<String, Object> plan = JSON.readValue(bytes, LinkedHashMap.class);
        require(CONTRACT.equals(plan.get("contract")), "Unknown native contract");
        IUserContext previous = UserContext.getCurrent();
        Map<String, Object> result = row("contract", CONTRACT, "status", "FAILED", "planSha256", sha(bytes),
            "entryOwner", DEServiceAPIRuntime.class.getName(),
            "initialIdentity", image(),
            "realActorAuthentication", false, "fullPhysicalDatabaseReadback", false,
            "typedRootHTTPAcceptance", false, "fullA01Acceptance", false);
        List<Map<String, Object>> cases = new ArrayList<>(), surrogates = new ArrayList<>();
        result.put("cases", cases); result.put("surrogateControls", surrogates);
        Throwable failure = null;
        try {
            for (Map<String, Object> entry : (List<Map<String, Object>>) plan.get("cases")) {
                Map<String, Object> unsigned = new LinkedHashMap<>(entry);
                Object expected = unsigned.remove("sha256");
                require(sha(JSON.writeValueAsBytes(unsigned)).equals(expected), "Case binding changed");
                cases.add(invoke(entry, false));
            }
            for (Map<String, Object> entry : (List<Map<String, Object>>) plan.get("surrogateControls"))
                surrogates.add(invoke(entry, true));
            require(cases.size() == 60 && surrogates.size() == 24, "Incomplete native case coverage");
            List<Map<String, Object>> origins = new ArrayList<>();
            for (Class<?> type : Arrays.asList(DEServiceAPIRuntime.class, PSModelDEAccessManager.class,
                    AppContext.class, net.ibizsys.runtime.util.EntityBase.class, ResponseExceptionHandler.class))
                origins.add(origin(type, classes));
            result.put("classes", origins); result.put("status", "PASS-CONTROLLED-NATIVE-ENTRY");
        } catch (Throwable error) {
            failure = error;
            result.put("failure", row("type", error.getClass().getName(), "message", error.getMessage()));
        } finally {
            result.put("threadContextRestored", UserContext.getCurrent() == previous);
            result.put("finalIdentity", image());
            Files.writeString(directory.resolve("native-result.private.json"), JSON.writeValueAsString(result) + "\n",
                StandardOpenOption.CREATE_NEW);
        }
        if (failure != null) throw new IllegalStateException("Native typed boundary failed; original evidence retained", failure);
    }
}
