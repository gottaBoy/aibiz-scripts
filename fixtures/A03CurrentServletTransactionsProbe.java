import java.io.File;
import java.io.IOException;
import java.lang.reflect.Proxy;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Statement;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;

import javax.servlet.DispatcherType;
import javax.servlet.Filter;
import javax.servlet.FilterChain;
import javax.servlet.ServletException;
import javax.servlet.ServletRequest;
import javax.servlet.ServletResponse;
import javax.servlet.http.HttpServlet;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpServletResponse;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.h2.jdbcx.JdbcDataSource;
import org.springframework.boot.web.embedded.tomcat.TomcatServletWebServerFactory;
import org.springframework.boot.web.server.ErrorPage;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.boot.web.servlet.ServletRegistrationBean;
import org.springframework.boot.web.servlet.context.AnnotationConfigServletWebServerApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.core.Ordered;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.IllegalTransactionStateException;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.DefaultTransactionDefinition;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;

import net.ibizsys.central.cloud.core.IServiceHub;
import net.ibizsys.central.cloud.core.servlet.IServiceHubFilter;
import net.ibizsys.central.cloud.core.spring.configuration.ServletAppConfig;
import net.ibizsys.central.cloud.core.spring.filter.AuthorizationFilter;
import net.ibizsys.central.cloud.core.spring.rt.util.TransactionalUtil;
import net.ibizsys.central.dataentity.DataEntityRuntime;
import net.ibizsys.central.dataentity.logic.DELogicSession;
import net.ibizsys.runtime.util.ASFutureActionBase;
import net.ibizsys.runtime.util.ActionSession;
import net.ibizsys.runtime.util.ActionSessionManager;
import net.ibizsys.runtime.util.DataEntityRuntimeHolder;
import net.ibizsys.runtime.util.ITransactionalUtil;

public final class A03CurrentServletTransactionsProbe {
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final List<Map<String, Object>> EVENTS = new CopyOnWriteArrayList<>();
    private static final List<Map<String, Object>> CALLBACKS = new CopyOnWriteArrayList<>();
    private static final List<Map<String, Object>> CASES = new CopyOnWriteArrayList<>();
    private static final List<String> UNEXPECTED = new CopyOnWriteArrayList<>();
    private static final ITransactionalUtil PREVIOUS = ActionSessionManager.getTransactionalUtil();
    private static final Fixture ENTITY = new Fixture();
    private static Path runtime;
    private static JdbcDataSource source;
    private static JdbcTemplate jdbc;
    private static DataSourceTransactionManager manager;
    private static TransactionalUtil transactions;
    private static int errorDispatches;

    private static Map<String, Object> row(Object... values) {
        Map<String, Object> result = new LinkedHashMap<>();
        for (int index = 0; index < values.length; index += 2) result.put(String.valueOf(values[index]), values[index + 1]);
        return result;
    }

    private static void require(boolean condition, String message) {
        if (!condition) throw new AssertionError(message);
    }

    private static Map<String, Object> state() {
        return row("session", ActionSessionManager.getCurrentSession() != null,
            "actionInfo", ActionSessionManager.getActionInfoBuilder() != null,
            "headers", ActionSessionManager.getResponseHeaders() != null,
            "download", ActionSessionManager.getDownloadFile() != null,
            "manual", transactions.getCurrentManualTransactionToken() != null,
            "physical", TransactionSynchronizationManager.isActualTransactionActive(),
            "synchronization", TransactionSynchronizationManager.isSynchronizationActive(),
            "resource", !TransactionSynchronizationManager.getResourceMap().isEmpty(),
            "holder", DataEntityRuntimeHolder.peek() != null);
    }

    private static void event(String phase, HttpServletRequest request) {
        Map<String, Object> state = state();
        EVENTS.add(row("phase", phase, "uri", request.getRequestURI(),
            "dispatcher", request.getDispatcherType().name(), "thread", Thread.currentThread().getId(),
            "state", state, "clean", state.values().stream().allMatch(Boolean.FALSE::equals)));
    }

    private static int committed(String id) throws Exception {
        try (Connection connection = source.getConnection();
                PreparedStatement query = connection.prepareStatement("select count(*) from owned_records where id = ?")) {
            query.setString(1, id);
            try (ResultSet result = query.executeQuery()) {
                require(result.next(), "JDBC readback missing");
                return result.getInt(1);
            }
        }
    }

    private static void insert(String id) {
        jdbc.update("insert into owned_records values (?)", id);
    }

    private static long callbacks(String id, String outcome) {
        return CALLBACKS.stream().filter(item -> id.equals(item.get("id")) && outcome.equals(item.get("outcome"))).count();
    }

    private static void future(String id) {
        ActionSessionManager.getCurrentSessionMust().registerFutureAction(new ASFutureActionBase() {
            private void record(String outcome) {
                try {
                    CALLBACKS.add(row("id", id, "outcome", outcome, "committedRows", committed(id),
                        "thread", Thread.currentThread().getId()));
                } catch (Exception failure) {
                    throw new IllegalStateException("Independent callback readback failed", failure);
                }
            }
            @Override public void commit() { record("commit"); }
            @Override public void rollback() { record("rollback"); }
        });
    }

    private static void scopedWrite(String id) throws Throwable {
        ActionSessionManager.executeSession(id, args -> {
            insert(id);
            future(id);
            return null;
        }, null);
    }

    private static void leaveRequestState(String id, boolean throwingCallback) {
        ActionSession session = ActionSessionManager.openSession("leaked-" + id);
        session.setActionParam("owned-marker", id);
        session.registerFutureAction(new ASFutureActionBase() {
            @Override public void commit() { throw new AssertionError("Leaked scope cannot commit"); }
            @Override public void rollback() {
                CALLBACKS.add(row("id", id, "outcome", "scope-rollback"));
                if (throwingCallback) throw new IllegalStateException("Expected leaked-scope cleanup failure");
            }
        });
        ActionSessionManager.openNestedSession("leaked-child-" + id);
        ActionSessionManager.setActionInfoBuilder(new StringBuilder(id));
        ActionSessionManager.getResponseHeadersIf().add("X-Owned-Marker", id);
        ActionSessionManager.setDownloadFile(new File(runtime.toFile(), "marker-" + id));
    }

    private static void manual(String id, boolean commit) throws Throwable {
        transactions.begin(ITransactionalUtil.PROPAGATION_REQUIRED);
        try {
            Object token = transactions.getCurrentManualTransactionToken();
            Object resource = TransactionSynchronizationManager.getResource(source);
            scopedWrite(id);
            require(ActionSessionManager.getCurrentSession() == null, "Logical scope did not close");
            require(committed(id) == 0 && callbacks(id, "commit") == 0 && callbacks(id, "rollback") == 0,
                "Manual future or row completed before physical owner");
            require(token == transactions.getCurrentManualTransactionToken(), "Manual token changed at logical close");
            require(resource == TransactionSynchronizationManager.getResource(source), "Manual resource changed");
            if (commit) transactions.commit(); else transactions.rollback();
            require(committed(id) == (commit ? 1 : 0), "Manual physical outcome differs");
            require(callbacks(id, commit ? "commit" : "rollback") == 1, "Manual callback outcome differs");
        } finally {
            if (transactions.getCurrentManualTransactionToken() != null) transactions.rollback();
        }
    }

    private static void external(String id, boolean commit) throws Throwable {
        TransactionStatus owner = manager.getTransaction(new DefaultTransactionDefinition());
        try {
            Object resource = TransactionSynchronizationManager.getResource(source);
            scopedWrite(id);
            require(!owner.isCompleted() && committed(id) == 0, "External status completed at logical close");
            require(resource == TransactionSynchronizationManager.getResource(source), "External resource changed");
            require(callbacks(id, "commit") == 0 && callbacks(id, "rollback") == 0, "External future completed early");
            if (commit) manager.commit(owner); else manager.rollback(owner);
            require(committed(id) == (commit ? 1 : 0), "External physical outcome differs");
            require(callbacks(id, commit ? "commit" : "rollback") == 1, "External callback outcome differs");
        } finally {
            if (!owner.isCompleted()) manager.rollback(owner);
        }
    }

    private static void requiresNew() throws Throwable {
        transactions.begin(ITransactionalUtil.PROPAGATION_REQUIRED);
        try {
            Object owner = transactions.getCurrentManualTransactionToken();
            Object resource = TransactionSynchronizationManager.getResource(source);
            scopedWrite("requires-new-outer");
            transactions.required_new(args -> {
                require(resource != TransactionSynchronizationManager.getResource(source), "REQUIRES_NEW did not suspend");
                scopedWrite("requires-new-inner");
                return null;
            }, null);
            require(owner == transactions.getCurrentManualTransactionToken(), "Outer token not resumed");
            require(resource == TransactionSynchronizationManager.getResource(source), "Outer resource not resumed");
            require(committed("requires-new-inner") == 1 && callbacks("requires-new-inner", "commit") == 1,
                "Independent inner commit missing");
            require(committed("requires-new-outer") == 0, "Outer row committed early");
            transactions.rollback();
            require(committed("requires-new-outer") == 0 && callbacks("requires-new-outer", "rollback") == 1,
                "Outer rollback missing");
        } finally {
            if (transactions.getCurrentManualTransactionToken() != null) transactions.rollback();
        }
    }

    private static void logicFailure() throws Throwable {
        transactions.begin(ITransactionalUtil.PROPAGATION_REQUIRED);
        try {
            Object owner = transactions.getCurrentManualTransactionToken();
            Object resource = TransactionSynchronizationManager.getResource(source);
            scopedWrite("logic-outer");
            DELogicSession logic = new DELogicSession(null);
            logic.beginTrans(ITransactionalUtil.PROPAGATION_REQUIRES_NEW);
            scopedWrite("logic-inner");
            RuntimeException original = new IllegalStateException("Expected logic inner afterCommit failure");
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override public void afterCommit() { throw original; }
            });
            try { logic.commitTrans(); throw new AssertionError("Missing logic completion exception"); }
            catch (RuntimeException failure) { require(failure == original, "Logic original error replaced"); }
            logic.close(false);
            require(owner == transactions.getCurrentManualTransactionToken(), "Logic close consumed outer owner");
            require(resource == TransactionSynchronizationManager.getResource(source), "Logic outer resource lost");
            require(committed("logic-inner") == 1 && committed("logic-outer") == 0, "Logic physical readback differs");
            transactions.rollback();
            require(callbacks("logic-inner", "commit") == 1 && callbacks("logic-outer", "rollback") == 1,
                "Logic callback outcomes differ");
        } finally {
            if (transactions.getCurrentManualTransactionToken() != null) transactions.rollback();
        }
    }

    private static void testExecuteRefusal() throws Throwable {
        transactions.begin(ITransactionalUtil.PROPAGATION_REQUIRED);
        try {
            Object owner = transactions.getCurrentManualTransactionToken();
            Object resource = TransactionSynchronizationManager.getResource(source);
            scopedWrite("test-outer");
            try {
                ENTITY.testExecute(args -> { throw new AssertionError("Refused test body executed"); }, null);
                throw new AssertionError("Missing testExecute begin refusal");
            } catch (IllegalTransactionStateException expected) {
                require(expected.getSuppressed().length == 0, "Refusal unexpectedly completed a status");
            }
            require(owner == transactions.getCurrentManualTransactionToken(), "testExecute consumed outer owner");
            require(resource == TransactionSynchronizationManager.getResource(source), "testExecute resource changed");
            require(committed("test-outer") == 0, "testExecute outer completed early");
            transactions.commit();
            require(committed("test-outer") == 1 && callbacks("test-outer", "commit") == 1,
                "testExecute owner could not independently commit");
        } finally {
            if (transactions.getCurrentManualTransactionToken() != null) transactions.rollback();
        }
    }

    private static void automatic(String id, boolean fail, HttpServletRequest request) throws Throwable {
        RuntimeException original = new IllegalStateException("Expected HTTP action failure");
        try {
            ActionSessionManager.executeSession(id, args -> ActionSessionManager.getCurrentSessionMust().execute(inner -> {
                insert(id);
                future(id);
                if (fail) throw original;
                return null;
            }, null, ITransactionalUtil.PROPAGATION_REQUIRED), null);
            require(!fail, "Missing action exception");
        } catch (RuntimeException failure) {
            if (!fail || failure != original) throw failure;
            require(committed(id) == 0 && callbacks(id, "rollback") == 1, "Failed action not physically rolled back");
            request.setAttribute("a03.original", original);
            CASES.add(row("case", id, "expectedOriginalException", true));
            throw new ServletException("Expected action failure", original);
        }
        require(committed(id) == 1 && callbacks(id, "commit") == 1, "Automatic completion differs");
    }

    private static void afterCommitError(HttpServletRequest request) throws Throwable {
        transactions.begin(ITransactionalUtil.PROPAGATION_REQUIRED);
        try {
            scopedWrite("aftercommit-error");
            RuntimeException original = new IllegalStateException("Expected HTTP afterCommit failure");
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override public void afterCommit() { throw original; }
            });
            try { transactions.commit(); throw new AssertionError("Missing afterCommit error"); }
            catch (RuntimeException failure) { require(failure == original, "afterCommit original replaced"); }
            require(committed("aftercommit-error") == 1 && callbacks("aftercommit-error", "commit") == 1,
                "Committed data or callback was relabeled after failure");
            request.setAttribute("a03.original", original);
            CASES.add(row("case", "aftercommit-error", "expectedOriginalException", true));
            throw new ServletException("Expected committed observer failure", original);
        } finally {
            if (transactions.getCurrentManualTransactionToken() != null) transactions.rollback();
        }
    }

    private static void dispatch(HttpServletRequest request, HttpServletResponse response) throws Throwable {
        event("servlet", request);
        require(state().values().stream().allMatch(Boolean.FALSE::equals), "Servlet entered with stale thread state");
        String name = request.getRequestURI().substring(request.getRequestURI().lastIndexOf('/') + 1);
        switch (name) {
        case "inspect":
            break;
        case "success":
        case "entry-stale":
            automatic(name, false, request);
            break;
        case "manual-commit": manual(name, true); break;
        case "manual-rollback": manual(name, false); break;
        case "external-commit": external(name, true); break;
        case "external-rollback": external(name, false); break;
        case "requires-new": requiresNew(); break;
        case "logic-failure": logicFailure(); break;
        case "test-refusal": testExecuteRefusal(); break;
        case "test-rollback":
            require(ENTITY.testExecute(args -> {
                insert(name); future(name); return "owned-test";
            }, null).equals("owned-test"), "Test result changed");
            require(committed(name) == 0 && callbacks(name, "rollback") == 1, "Owned test did not roll back");
            break;
        case "action-failure": automatic(name, true, request); break;
        case "aftercommit-error": afterCommitError(request); break;
        case "cleanup-error": leaveRequestState(name, true); break;
        case "async":
            manual("async-request", true);
            leaveRequestState("async-request-leak", false);
            request.startAsync().dispatch("/a03/async-target");
            CASES.add(row("case", name, "scheduled", true));
            return;
        case "async-target":
            require(request.getDispatcherType() == DispatcherType.ASYNC, "Not a true ASYNC dispatch");
            manual(name, false);
            leaveRequestState("async-target-leak", false);
            break;
        case "error-target":
            require(request.getDispatcherType() == DispatcherType.ERROR, "Not a true ERROR dispatch");
            Throwable expected = (Throwable) request.getAttribute("a03.original");
            if (expected != null) {
                Throwable actual = (Throwable) request.getAttribute("javax.servlet.error.exception");
                while (actual != null && actual != expected) actual = actual.getCause();
                require(actual == expected, "Servlet error dispatch lost original cause");
            }
            automatic("error-target-" + (++errorDispatches), false, request);
            leaveRequestState("error-target-leak-" + errorDispatches, false);
            response.setStatus(500);
            break;
        default: throw new AssertionError("Unexpected probe route " + name);
        }
        CASES.add(row("case", name, "dispatcher", request.getDispatcherType().name(), "ok", true));
        response.setContentType("application/json");
        response.getWriter().write(JSON.writeValueAsString(row("ok", true, "case", name,
            "dispatcher", request.getDispatcherType().name(), "thread", Thread.currentThread().getId())));
    }

    @Configuration(proxyBeanMethods = false)
    @EnableWebMvc
    @Import(ServletAppConfig.class)
    public static class ProbeConfiguration {
        @Bean public AuthorizationFilter authorizationFilter() {
            return new AuthorizationFilter() {
                @Override protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                        FilterChain chain) throws ServletException, IOException {
                    event("authorization", request);
                    super.doFilterInternal(request, response, chain);
                }
            };
        }

        @Bean public IServiceHub serviceHub() {
            // This controlled boundary issues no identity or authorization grants.
            return (IServiceHub) Proxy.newProxyInstance(getClass().getClassLoader(),
                new Class<?>[] { IServiceHub.class, IServiceHubFilter.class }, (proxy, method, args) -> {
                    switch (method.getName()) {
                    case "doFilter":
                        HttpServletRequest request = (HttpServletRequest) args[0];
                        HttpServletResponse response = (HttpServletResponse) args[1];
                        event("controlled-auth", request);
                        if (request.getRequestURI().endsWith("/deny")) {
                            leaveRequestState("deny-leak", false);
                            CASES.add(row("case", "deny", "controlledDenial", true));
                            response.setStatus(403);
                            response.getWriter().write("{\"controlledDenial\":true}");
                            return false;
                        }
                        if (request.getRequestURI().endsWith("/authentication-error")) {
                            leaveRequestState("authentication-error-leak", false);
                            IOException failure = new IOException("Expected controlled auth error");
                            request.setAttribute("a03.original", failure);
                            CASES.add(row("case", "authentication-error", "expectedOriginalException", true));
                            throw failure;
                        }
                        return true;
                    case "getServletAppBaseUrl": return "owned-resources";
                    case "toString": return "a03-controlled-auth-no-grants";
                    case "hashCode": return System.identityHashCode(proxy);
                    case "equals": return proxy == args[0];
                    default: throw new UnsupportedOperationException(method.getName());
                    }
                });
        }

        @Bean public FilterRegistrationBean<Filter> lifecycleObserver() {
            Filter observer = (ServletRequest request, ServletResponse response, FilterChain chain) -> {
                HttpServletRequest http = (HttpServletRequest) request;
                event("before", http);
                if (http.getDispatcherType() == DispatcherType.REQUEST && http.getRequestURI().endsWith("/entry-stale")) {
                    leaveRequestState("entry-stale-leak", false);
                }
                try { chain.doFilter(request, response); }
                finally { event("after", http); }
            };
            FilterRegistrationBean<Filter> registration = new FilterRegistrationBean<>(observer);
            registration.setOrder(Ordered.HIGHEST_PRECEDENCE);
            registration.setAsyncSupported(true);
            registration.setDispatcherTypes(EnumSet.of(DispatcherType.REQUEST, DispatcherType.ASYNC, DispatcherType.ERROR));
            return registration;
        }

        @Bean public ServletRegistrationBean<HttpServlet> ownedServlet() {
            HttpServlet servlet = new HttpServlet() {
                @Override protected void doGet(HttpServletRequest request, HttpServletResponse response)
                        throws IOException, ServletException {
                    try { dispatch(request, response); }
                    catch (IOException | ServletException failure) { throw failure; }
                    catch (Throwable failure) {
                        UNEXPECTED.add(failure.getClass().getName() + ": " + failure.getMessage());
                        throw new ServletException("Unexpected controlled probe failure", failure);
                    }
                }
            };
            ServletRegistrationBean<HttpServlet> registration = new ServletRegistrationBean<>(servlet, "/a03/*");
            registration.setAsyncSupported(true);
            registration.setLoadOnStartup(1);
            return registration;
        }

        @Bean public TomcatServletWebServerFactory servletWebServerFactory() throws Exception {
            TomcatServletWebServerFactory factory = new TomcatServletWebServerFactory();
            factory.setPort(0);
            factory.setAddress(InetAddress.getByName("127.0.0.1"));
            factory.setBaseDirectory(runtime.resolve("tomcat").toFile());
            factory.addConnectorCustomizers(connector -> {
                connector.setProperty("maxThreads", "1");
                connector.setProperty("minSpareThreads", "1");
                connector.setProperty("maxConnections", "4");
            });
            factory.addErrorPages(new ErrorPage(Throwable.class, "/a03/error-target"));
            return factory;
        }
    }

    private static final class Fixture extends DataEntityRuntime {
        @Override protected void prepare() { }
        @Override public String getName() { return "owned-servlet-test"; }
    }

    private static Map<String, Object> bindClass(Class<?> type, Path classes) throws Exception {
        String entry = type.getName().replace('.', '/') + ".class";
        byte[] bytes;
        try (java.io.InputStream input = type.getClassLoader().getResourceAsStream(entry)) { bytes = input.readAllBytes(); }
        Path origin = Path.of(type.getProtectionDomain().getCodeSource().getLocation().toURI()).toRealPath();
        String digest = hex(MessageDigest.getInstance("SHA-256").digest(bytes));
        if (type.getName().startsWith("net.ibizsys.") || type == A03CurrentServletTransactionsProbe.class) {
            require(origin.equals(classes.toRealPath()), "Wrong maintained class origin " + type.getName());
            require(Arrays.equals(bytes, Files.readAllBytes(classes.resolve(entry))), "Wrong loaded bytes " + entry);
        }
        return row("name", type.getName(), "entry", entry, "sha256", digest, "origin", origin.toString());
    }

    private static String hex(byte[] bytes) {
        StringBuilder value = new StringBuilder();
        for (byte item : bytes) value.append(String.format("%02x", item & 255));
        return value.toString();
    }

    public static void main(String[] args) throws Exception {
        runtime = Path.of(args[0]);
        Path classes = Path.of(args[1]);
        Map<String, Object> result = row("contract", "a03-current-servlet-transactions-native-v1", "status", "FAILED",
            "realIdentityAuthorization", false, "businessHttpAcceptance", false, "parentClosure", false,
            "controlledBoundary", "Probe-only IServiceHub authentication decisions, no grants or business endpoints");
        AnnotationConfigServletWebServerApplicationContext context = new AnnotationConfigServletWebServerApplicationContext();
        List<Map<String, Object>> requests = new ArrayList<>();
        int port = -1;
        try {
            source = new JdbcDataSource();
            source.setURL("jdbc:h2:mem:a03_servlet_" + UUID.randomUUID() + ";DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=1000");
            jdbc = new JdbcTemplate(source);
            jdbc.execute("create table owned_records (id varchar(80) primary key)");
            manager = new DataSourceTransactionManager(source);
            transactions = new TransactionalUtil() {
                @Override public DataSourceTransactionManager getRealPlatformTransactionManager() { return manager; }
            };
            ActionSessionManager.setTransactionalUtil(transactions);
            require(Fixture.class.getMethod("testExecute", net.ibizsys.runtime.util.IAction.class, Object[].class)
                .getDeclaringClass() == DataEntityRuntime.class, "testExecute was replaced by fixture");
            context.register(ProbeConfiguration.class);
            context.refresh();
            port = context.getWebServer().getPort();
            result.put("boundAddress", "127.0.0.1");
            result.put("port", port);
            require(context.getBean(ServletAppConfig.class) != null, "Maintained Servlet configuration absent");
            HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(4)).build();
            List<String> scenarios = Arrays.asList("success", "entry-stale", "deny", "manual-commit", "manual-rollback",
                "external-commit", "external-rollback", "requires-new", "logic-failure", "test-refusal", "test-rollback",
                "cleanup-error", "async", "action-failure", "aftercommit-error", "authentication-error");
            for (String scenario : scenarios) {
                for (String route : Arrays.asList(scenario, "inspect")) {
                    HttpResponse<String> response = client.send(HttpRequest.newBuilder()
                        .uri(URI.create("http://127.0.0.1:" + port + "/a03/" + route))
                        .timeout(Duration.ofSeconds(8)).GET().build(), HttpResponse.BodyHandlers.ofString());
                    int expected = route.equals("deny") ? 403 :
                        Arrays.asList("action-failure", "aftercommit-error", "authentication-error").contains(route) ? 500 : 200;
                    requests.add(row("afterScenario", scenario, "route", route, "status", response.statusCode(),
                        "body", response.body()));
                    require(response.statusCode() == expected, "Unexpected HTTP status for " + route);
                    Map<?, ?> body = JSON.readValue(response.body(), Map.class);
                    require(Boolean.TRUE.equals(body.get(route.equals("deny") ? "controlledDenial" : "ok")),
                        "Response failed its probe assertion for " + route);
                    require(UNEXPECTED.isEmpty(), "Unexpected native failures " + UNEXPECTED);
                }
            }
            List<Long> workers = new ArrayList<>();
            List<String> dispatches = new ArrayList<>();
            for (Map<String, Object> event : EVENTS) {
                if (event.get("phase").equals("before") || event.get("phase").equals("after"))
                    require(Boolean.TRUE.equals(event.get("clean")), "Dispatch thread-state leak: " + event);
                if (event.get("phase").equals("servlet")) {
                    if (!workers.contains(event.get("thread"))) workers.add((Long) event.get("thread"));
                    if (!dispatches.contains(event.get("dispatcher"))) dispatches.add((String) event.get("dispatcher"));
                }
            }
            require(workers.size() == 1, "Servlet worker was not reused deterministically");
            require(dispatches.containsAll(Arrays.asList("REQUEST", "ASYNC", "ERROR")), "Dispatch coverage missing");
            for (String kind : Arrays.asList("REQUEST", "ASYNC", "ERROR"))
                require(EVENTS.stream().anyMatch(e -> e.get("phase").equals("authorization") && e.get("dispatcher").equals(kind)),
                    "Maintained AuthorizationFilter did not execute " + kind);
            require(EVENTS.stream().filter(e -> e.get("phase").equals("controlled-auth"))
                .allMatch(e -> e.get("dispatcher").equals("REQUEST")), "Controlled auth unexpectedly reran on redispatch");
            require(EVENTS.stream().noneMatch(e -> e.get("phase").equals("servlet") && e.get("uri").equals("/a03/deny")),
                "Denied request reached servlet");
            for (Map<String, Object> callback : CALLBACKS) {
                String outcome = (String) callback.get("outcome");
                if (outcome.equals("commit")) require(callback.get("committedRows").equals(1), "Callback precedes physical commit");
                if (outcome.equals("rollback")) require(callback.get("committedRows").equals(0), "Rollback callback sees durable row");
            }
            for (String id : Arrays.asList("entry-stale-leak", "deny-leak", "cleanup-error",
                    "async-request-leak", "async-target-leak", "authentication-error-leak"))
                require(callbacks(id, "scope-rollback") == 1, "Scope callback did not execute once: " + id);
            Map<String, Object> readback = new LinkedHashMap<>();
            for (String id : Arrays.asList("success", "manual-commit", "manual-rollback", "external-commit",
                    "external-rollback", "requires-new-inner", "requires-new-outer", "logic-inner", "logic-outer",
                    "test-outer", "test-rollback", "action-failure", "aftercommit-error", "async-request", "async-target"))
                readback.put(id, committed(id));
            result.put("independentFinalReadback", readback);
            result.put("servletWorkerThreads", workers);
            result.put("servletDispatches", dispatches);
            result.put("scenarios", scenarios);
            result.put("classes", Arrays.asList(bindClass(ActionSession.class, classes), bindClass(ActionSessionManager.class, classes),
                bindClass(TransactionalUtil.class, classes), bindClass(DELogicSession.class, classes),
                bindClass(DataEntityRuntime.class, classes), bindClass(AuthorizationFilter.class, classes),
                bindClass(ServletAppConfig.class, classes), bindClass(A03CurrentServletTransactionsProbe.class, classes),
                bindClass(org.apache.catalina.startup.Tomcat.class, classes), bindClass(JdbcDataSource.class, classes),
                bindClass(DataSourceTransactionManager.class, classes), bindClass(TransactionSynchronizationManager.class, classes)));
            result.put("status", "PASS-CURRENT-SERVLET-TRANSACTIONS");
        } catch (Throwable failure) {
            result.put("failure", row("type", failure.getClass().getName(), "message", String.valueOf(failure.getMessage())));
            failure.printStackTrace();
        } finally {
            context.close();
            result.put("contextClosed", !context.isActive());
            if (port > 0) {
                try (Socket socket = new Socket()) {
                    socket.connect(new InetSocketAddress("127.0.0.1", port), 300);
                    result.put("listenerClosed", false);
                    result.put("status", "FAILED-LISTENER-CLEANUP");
                } catch (IOException expected) { result.put("listenerClosed", true); }
            }
            try {
                if (source != null) try (Connection connection = source.getConnection(); Statement statement = connection.createStatement()) {
                    statement.execute("shutdown");
                    result.put("databaseShutdown", true);
                }
            } catch (Throwable failure) {
                result.put("databaseShutdown", false);
                result.put("cleanupFailure", failure.toString());
                result.put("status", "FAILED-DATABASE-CLEANUP");
            }
            ActionSessionManager.setTransactionalUtil(PREVIOUS);
            result.put("requests", requests);
            result.put("events", EVENTS);
            result.put("callbacks", CALLBACKS);
            result.put("cases", CASES);
            result.put("unexpected", UNEXPECTED);
            Files.writeString(runtime.resolve("native-result.private.json"), JSON.writeValueAsString(result));
        }
        System.out.println(JSON.writeValueAsString(row("status", result.get("status"), "requests", requests.size(),
            "callbacks", CALLBACKS.size(), "contextClosed", result.get("contextClosed"),
            "listenerClosed", result.get("listenerClosed"), "databaseShutdown", result.get("databaseShutdown"))));
        if (!"PASS-CURRENT-SERVLET-TRANSACTIONS".equals(result.get("status"))) System.exit(2);
    }
}
