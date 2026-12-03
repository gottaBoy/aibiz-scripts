import java.io.IOException;
import java.lang.reflect.Field;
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
import net.ibizsys.runtime.util.ActionSessionManager;
import net.ibizsys.runtime.util.ITransactionalUtil;

public final class A03RequestTransactionCleanupProbe {
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final List<Map<String, Object>> EVENTS = new CopyOnWriteArrayList<>();
    private static final List<Map<String, Object>> CALLBACKS = new CopyOnWriteArrayList<>();
    private static final List<Map<String, Object>> CHECKS = new CopyOnWriteArrayList<>();
    private static final List<String> UNEXPECTED = new CopyOnWriteArrayList<>();
    private static final ITransactionalUtil PREVIOUS = ActionSessionManager.getTransactionalUtil();
    private static final List<Pending> pending = new ArrayList<>();
    private static Path runtime;
    private static JdbcDataSource source;
    private static JdbcTemplate jdbc;
    private static CountingManager manager;
    private static TransactionalUtil transactions;
    private static Entry entry;
    private static Object forwardParent;

    private static Map<String, Object> row(Object... values) {
        Map<String, Object> result = new LinkedHashMap<>();
        for (int index = 0; index < values.length; index += 2) result.put(String.valueOf(values[index]), values[index + 1]);
        return result;
    }
    private static void require(boolean value, String message) { if (!value) throw new AssertionError(message); }
    private static TransactionStatus status(Object token) throws Exception {
        Field field = token.getClass().getDeclaredField("status");
        field.setAccessible(true);
        return (TransactionStatus) field.get(token);
    }
    private static int committed(String id) throws Exception {
        try (Connection c = source.getConnection();
                PreparedStatement q = c.prepareStatement("select count(*) from owned_records where id = ?")) {
            q.setString(1, id);
            try (ResultSet rows = q.executeQuery()) { require(rows.next(), "Missing JDBC readback"); return rows.getInt(1); }
        }
    }
    private static boolean physicalClean() {
        return transactions.getCurrentManualTransactionToken() == null
            && !TransactionSynchronizationManager.isActualTransactionActive()
            && !TransactionSynchronizationManager.isSynchronizationActive()
            && TransactionSynchronizationManager.getResourceMap().isEmpty();
    }
    private static boolean logicalClean() {
        return ActionSessionManager.getCurrentSession() == null && ActionSessionManager.getResponseHeaders() == null
            && ActionSessionManager.getActionInfoBuilder() == null;
    }
    private static void event(String phase, HttpServletRequest request) {
        EVENTS.add(row("phase", phase, "dispatcher", request.getDispatcherType().name(), "uri", request.getRequestURI(),
            "thread", Thread.currentThread().getId(), "physicalClean", physicalClean(), "logicalClean", logicalClean()));
    }
    private static long callbacks(String id) { return CALLBACKS.stream().filter(x -> id.equals(x.get("id"))).count(); }
    private static void write(String id) throws Throwable {
        ActionSessionManager.executeSession(id, args -> {
            jdbc.update("insert into owned_records values (?)", id);
            ActionSessionManager.getCurrentSessionMust().registerFutureAction(new ASFutureActionBase() {
                private void record(String outcome) {
                    try { CALLBACKS.add(row("id", id, "outcome", outcome, "rows", committed(id))); }
                    catch (Exception failure) { throw new IllegalStateException(failure); }
                }
                @Override public void commit() { record("commit"); }
                @Override public void rollback() { record("rollback"); }
            });
            return null;
        }, null);
    }
    private static final class Pending {
        final String id;
        final TransactionStatus status;
        Pending(String id) throws Exception {
            this.id = id;
            this.status = status(transactions.getCurrentManualTransactionToken());
        }
    }
    private static void begin(String id, int mode) throws Throwable {
        transactions.begin(mode);
        pending.add(new Pending(id));
        write(id);
        require(committed(id) == 0 && callbacks(id) == 0, "Transaction/future completed before owner");
    }
    private static void inspect() throws Throwable {
        require(physicalClean() && logicalClean(), "Next HTTP worker inherited abandoned state");
        for (Pending item : pending) {
            require(item.status.isCompleted(), "Owned context was not consumed at dispatch exit");
            require(committed(item.id) == 0 && callbacks(item.id) == 1, "Owned cleanup data/future mismatch");
        }
        CHECKS.add(row("kind", "NEXT_HTTP_CLEAN", "completedBornContexts", pending.size()));
        pending.clear();
        transactions.required(args -> {
            String id = "independent-" + CHECKS.size();
            jdbc.update("insert into owned_records values (?)", id);
            return null;
        }, null);
        require(physicalClean(), "Independent subsequent transaction leaked");
    }
    private static final class Entry {
        final String name;
        final boolean external;
        final boolean commit;
        final TransactionStatus status;
        final Object token;
        final Object resource;
        Entry(String name) throws Exception {
            this.name = name;
            this.external = name.startsWith("external-");
            this.commit = name.endsWith("commit");
            if (external) { status = manager.getTransaction(new DefaultTransactionDefinition()); token = null; }
            else {
                try { transactions.begin(ITransactionalUtil.PROPAGATION_REQUIRED); }
                catch (Throwable failure) { throw new IllegalStateException(failure); }
                token = transactions.getCurrentManualTransactionToken();
                status = status(token);
            }
            resource = TransactionSynchronizationManager.getResource(source);
        }
        void verify() throws Exception {
            require(!status.isCompleted() && !status.isRollbackOnly(), "Inherited owner completed or marked");
            require(token == transactions.getCurrentManualTransactionToken(), "Entry manual token changed");
            require(resource == TransactionSynchronizationManager.getResource(source), "Entry resource changed");
            require(committed(name) == 0 && callbacks(name) == 0, "Entry owner completed before actual owner");
        }
        void complete() throws Throwable {
            verify();
            if (external) { if (commit) manager.commit(status); else manager.rollback(status); }
            else { if (commit) transactions.commit(); else transactions.rollback(); }
            require(committed(name) == (commit ? 1 : 0) && callbacks(name) == 1, "Inherited owner's outcome differs");
            CHECKS.add(row("kind", "ENTRY_OWNER_PRESERVED", "name", name, "external", external,
                "ownOutcome", commit ? "commit" : "rollback"));
        }
    }
    private static void respond(HttpServletResponse response, int code, Object body) throws IOException {
        response.setStatus(code);
        response.setContentType("application/json");
        response.getWriter().write(JSON.writeValueAsString(body));
    }
    private static void body(HttpServletRequest request, HttpServletResponse response) throws Throwable {
        event("servlet", request);
        String name = request.getRequestURI().substring(request.getRequestURI().lastIndexOf('/') + 1);
        if (name.equals("inspect")) { inspect(); respond(response, 200, row("clean", true)); return; }
        if (name.equals("error-target")) {
            require(request.getDispatcherType() == DispatcherType.ERROR, "Not true ERROR dispatch");
            require(physicalClean() && logicalClean(), "ERROR dispatch entered with abandoned context");
            Throwable original = (Throwable) request.getAttribute("a03.original");
            Throwable dispatched = (Throwable) request.getAttribute("javax.servlet.error.exception");
            while (dispatched != null && dispatched != original) dispatched = dispatched.getCause();
            require(original != null && dispatched == original, "Original ERROR cause replaced");
            respond(response, 500, row("originalPreserved", true));
            return;
        }
        if (name.equals("async-target")) {
            require(request.getDispatcherType() == DispatcherType.ASYNC, "Not true ASYNC dispatch");
            require(physicalClean(), "Initial ASYNC dispatch leaked physical transaction");
            begin(name, ITransactionalUtil.PROPAGATION_REQUIRED);
            respond(response, 200, row("async", true));
            return;
        }
        if (name.equals("forward-target")) {
            require(request.getDispatcherType() == DispatcherType.FORWARD, "Not true nested FORWARD");
            require(forwardParent == transactions.getCurrentManualTransactionToken(), "Nested dispatch lost parent");
            try { transactions.rollback(); throw new AssertionError("Nested scope completed parent"); }
            catch (IllegalTransactionStateException expected) { }
            begin(name, ITransactionalUtil.PROPAGATION_REQUIRES_NEW);
            respond(response, 200, row("nestedForward", true));
            return;
        }
        if (entry != null) {
            entry.verify();
            write(name);
            if (name.contains("required-refusal") || name.contains("mandatory-refusal")) {
                int before = manager.acquisitions;
                int mode = name.contains("mandatory") ? ITransactionalUtil.PROPAGATION_MANDATORY : ITransactionalUtil.PROPAGATION_REQUIRED;
                try { transactions.begin(mode); throw new AssertionError("Unsafe participant accepted"); }
                catch (IllegalTransactionStateException expected) { }
                require(manager.acquisitions == before, "Refused begin acquired a status");
                entry.verify();
                CHECKS.add(row("kind", "PARTICIPATION_REFUSED_BEFORE_ACQUISITION", "name", name));
            } else if (name.contains("child")) begin(name + "-child", ITransactionalUtil.PROPAGATION_REQUIRES_NEW);
            respond(response, 200, row("entryOwner", true));
            return;
        }
        require(physicalClean(), "Scenario entered contaminated worker");
        if (name.equals("async")) {
            begin("async-request", ITransactionalUtil.PROPAGATION_REQUIRED);
            request.startAsync().dispatch("/cleanup/async-target");
            return;
        }
        if (name.equals("forward")) {
            begin("forward-parent", ITransactionalUtil.PROPAGATION_REQUIRED);
            forwardParent = transactions.getCurrentManualTransactionToken();
            request.getRequestDispatcher("/cleanup/forward-target").forward(request, response);
            require(forwardParent == transactions.getCurrentManualTransactionToken(), "Parent scope lost after nested forward");
            require(callbacks("forward-parent") == 0 && callbacks("forward-target") == 1,
                "Nested dispatch completed parent or failed to complete child");
            return;
        }
        begin(name + "-outer", name.startsWith("new-") ? ITransactionalUtil.PROPAGATION_REQUIRES_NEW : ITransactionalUtil.PROPAGATION_REQUIRED);
        if (name.startsWith("nested-")) begin(name + "-inner", ITransactionalUtil.PROPAGATION_REQUIRES_NEW);
        ActionSessionManager.openSession("logical-leak");
        ActionSessionManager.getResponseHeadersIf().add("X-Cleanup", name);
        if (name.endsWith("throw")) {
            ServletException original = new ServletException("Expected cleanup request failure");
            request.setAttribute("a03.original", original);
            throw original;
        }
        respond(response, 200, row("cleanupOnReturn", true));
    }

    @Configuration(proxyBeanMethods = false)
    @EnableWebMvc
    @Import(ServletAppConfig.class)
    public static class ConfigurationUnderTest {
        @Bean public AuthorizationFilter authorizationFilter() {
            return new AuthorizationFilter() {
                @Override protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
                        throws ServletException, IOException {
                    event("authorization", request);
                    super.doFilterInternal(request, response, chain);
                }
            };
        }
        @Bean public FilterRegistrationBean<AuthorizationFilter> nestedForwardFilter() {
            FilterRegistrationBean<AuthorizationFilter> registration = new FilterRegistrationBean<>(new AuthorizationFilter());
            registration.setName("owned-forward-authorization");
            registration.setDispatcherTypes(EnumSet.of(DispatcherType.FORWARD));
            registration.setAsyncSupported(true);
            return registration;
        }
        @Bean public IServiceHub serviceHub() {
            return (IServiceHub) java.lang.reflect.Proxy.newProxyInstance(getClass().getClassLoader(),
                new Class<?>[] { IServiceHub.class, IServiceHubFilter.class }, (proxy, method, args) -> {
                    switch (method.getName()) {
                    case "doFilter": return true;
                    case "getServletAppBaseUrl": return "owned-resources";
                    case "toString": return "controlled-cleanup-probe-no-grants";
                    case "hashCode": return System.identityHashCode(proxy);
                    case "equals": return proxy == args[0];
                    default: throw new UnsupportedOperationException(method.getName());
                    }
                });
        }
        @Bean public FilterRegistrationBean<Filter> inheritedOwnerObserver() {
            Filter observer = (request, response, chain) -> {
                HttpServletRequest http = (HttpServletRequest) request;
                event("before", http);
                String name = http.getRequestURI().substring(http.getRequestURI().lastIndexOf('/') + 1);
                boolean inherited = http.getDispatcherType() == DispatcherType.REQUEST
                    && (name.startsWith("external-") || name.startsWith("entry-manual-"));
                try {
                    if (inherited) entry = new Entry(name);
                    chain.doFilter(request, response);
                    if (inherited) { entry.complete(); entry = null; }
                } catch (IOException | ServletException failure) { throw failure; }
                catch (Throwable failure) { UNEXPECTED.add(failure.toString()); throw new ServletException(failure); }
                finally { event("after", http); }
            };
            FilterRegistrationBean<Filter> registration = new FilterRegistrationBean<>(observer);
            registration.setOrder(Ordered.HIGHEST_PRECEDENCE);
            registration.setAsyncSupported(true);
            registration.setDispatcherTypes(EnumSet.of(DispatcherType.REQUEST, DispatcherType.ERROR, DispatcherType.ASYNC));
            return registration;
        }
        @Bean public ServletRegistrationBean<HttpServlet> cleanupServlet() {
            HttpServlet servlet = new HttpServlet() {
                @Override protected void doGet(HttpServletRequest request, HttpServletResponse response) throws IOException, ServletException {
                    try { body(request, response); }
                    catch (IOException | ServletException failure) { throw failure; }
                    catch (Throwable failure) { UNEXPECTED.add(failure.toString()); throw new ServletException(failure); }
                }
            };
            ServletRegistrationBean<HttpServlet> registration = new ServletRegistrationBean<>(servlet, "/cleanup/*");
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
                connector.setProperty("maxThreads", "1"); connector.setProperty("minSpareThreads", "1");
            });
            factory.addErrorPages(new ErrorPage(Throwable.class, "/cleanup/error-target"));
            return factory;
        }
    }
    private static final class CountingManager extends DataSourceTransactionManager {
        int acquisitions;
        CountingManager(JdbcDataSource source) { super(source); }
        @Override protected Object doGetTransaction() { acquisitions++; return super.doGetTransaction(); }
    }
    private static String hex(byte[] bytes) {
        StringBuilder value = new StringBuilder();
        for (byte item : bytes) value.append(String.format("%02x", item & 255));
        return value.toString();
    }
    public static List<Map<String, Object>> bindClasses(Path classes, List<String> extra) throws Exception {
        List<Map<String, Object>> result = new ArrayList<>();
        List<String> names = new ArrayList<>(Arrays.asList(ActionSessionManager.class.getName(),
            "net.ibizsys.runtime.util.ActionSession", TransactionalUtil.class.getName(), DELogicSession.class.getName(),
            DataEntityRuntime.class.getName(), AuthorizationFilter.class.getName(), ServletAppConfig.class.getName(),
            A03RequestTransactionCleanupProbe.class.getName()));
        names.addAll(extra);
        names.addAll(Arrays.asList("org.apache.catalina.startup.Tomcat", JdbcDataSource.class.getName(),
            DataSourceTransactionManager.class.getName(), TransactionSynchronizationManager.class.getName()));
        for (String name : names) {
            Class<?> type = Class.forName(name);
            String entry = name.replace('.', '/') + ".class";
            byte[] bytes;
            try (java.io.InputStream input = type.getClassLoader().getResourceAsStream(entry)) { bytes = input.readAllBytes(); }
            Path origin = Path.of(type.getProtectionDomain().getCodeSource().getLocation().toURI()).toRealPath();
            if (!name.startsWith("org.")) {
                require(origin.equals(classes.toRealPath()), "Wrong maintained origin " + name);
                require(Arrays.equals(bytes, Files.readAllBytes(classes.resolve(entry))), "Wrong maintained bytes " + name);
            }
            result.add(row("name", name, "entry", entry, "origin", origin.toString(),
                "sha256", hex(MessageDigest.getInstance("SHA-256").digest(bytes))));
        }
        return result;
    }
    public static void main(String[] args) throws Exception {
        if (args[0].equals("--tests")) {
            Path classes = Path.of(args[1]);
            List<String> tests = Arrays.asList(Arrays.copyOfRange(args, 2, args.length));
            System.out.println("A03_BINDINGS " + JSON.writeValueAsString(bindClasses(classes, tests)));
            RunAuthorizationTests.main(tests.toArray(new String[0]));
            return;
        }
        runtime = Path.of(args[0]);
        Path classes = Path.of(args[1]);
        Map<String, Object> result = row("contract", "a03-request-transaction-cleanup-native-v1", "status", "FAILED",
            "realIdentityAuthorization", false, "businessHttpAcceptance", false, "parentClosure", false);
        AnnotationConfigServletWebServerApplicationContext context = new AnnotationConfigServletWebServerApplicationContext();
        List<Map<String, Object>> requests = new ArrayList<>();
        int port = -1;
        try {
            source = new JdbcDataSource();
            source.setURL("jdbc:h2:mem:a03_cleanup_http_" + UUID.randomUUID() + ";DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=1000");
            jdbc = new JdbcTemplate(source);
            jdbc.execute("create table owned_records (id varchar(100) primary key)");
            manager = new CountingManager(source);
            transactions = new TransactionalUtil() {
                @Override public DataSourceTransactionManager getRealPlatformTransactionManager() { return manager; }
            };
            ActionSessionManager.setTransactionalUtil(transactions);
            context.register(ConfigurationUnderTest.class);
            context.refresh();
            port = context.getWebServer().getPort();
            List<String> scenarios = Arrays.asList("required-return", "required-throw", "new-return", "new-throw",
                "nested-return", "nested-throw", "external-commit", "external-rollback", "entry-manual-commit",
                "entry-manual-rollback", "external-child-commit", "entry-manual-child-commit",
                "external-required-refusal-commit", "external-mandatory-refusal-commit", "async", "forward");
            HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(4)).build();
            for (String scenario : scenarios) for (String route : Arrays.asList(scenario, "inspect")) {
                HttpResponse<String> response = client.send(HttpRequest.newBuilder()
                    .uri(URI.create("http://127.0.0.1:" + port + "/cleanup/" + route))
                    .timeout(Duration.ofSeconds(8)).GET().build(), HttpResponse.BodyHandlers.ofString());
                requests.add(row("route", route, "status", response.statusCode(), "body", response.body()));
                require(response.statusCode() == (route.endsWith("throw") ? 500 : 200), "Unexpected cleanup HTTP result " + route);
                JSON.readValue(response.body(), Map.class);
                require(UNEXPECTED.isEmpty(), "Unexpected cleanup failure " + UNEXPECTED);
            }
            require(entry == null && pending.isEmpty(), "Fixture still has incomplete observations");
            List<Long> workers = new ArrayList<>();
            List<String> dispatches = new ArrayList<>();
            for (Map<String, Object> event : EVENTS) {
                if (event.get("phase").equals("servlet")) {
                    if (!workers.contains(event.get("thread"))) workers.add((Long)event.get("thread"));
                    if (!dispatches.contains(event.get("dispatcher"))) dispatches.add((String)event.get("dispatcher"));
                }
                if (event.get("phase").equals("after"))
                    require(Boolean.TRUE.equals(event.get("physicalClean")) && Boolean.TRUE.equals(event.get("logicalClean")),
                        "Dispatch exit state leaked");
            }
            require(workers.size() == 1, "Worker not reused");
            require(dispatches.containsAll(Arrays.asList("REQUEST", "ASYNC", "ERROR", "FORWARD")), "Actual dispatch coverage absent");
            require(CHECKS.stream().filter(x -> x.get("kind").equals("ENTRY_OWNER_PRESERVED")).count() == 8, "Entry owner controls missing");
            require(CHECKS.stream().filter(x -> x.get("kind").equals("PARTICIPATION_REFUSED_BEFORE_ACQUISITION")).count() == 2,
                "Scoped participation refusals absent");
            for (Map<String, Object> callback : CALLBACKS)
                require(callback.get("rows").equals(callback.get("outcome").equals("commit") ? 1 : 0), "Callback physical readback mismatch");
            result.put("classes", bindClasses(classes, Arrays.asList("A03CurrentServletTransactionsProbe")));
            result.put("scenarios", scenarios);
            result.put("workerThreads", workers);
            result.put("dispatches", dispatches);
            result.put("status", "PASS-REQUEST-TRANSACTION-CLEANUP");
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
                if (source != null) try (Connection c = source.getConnection(); Statement statement = c.createStatement()) {
                    statement.execute("shutdown"); result.put("databaseShutdown", true);
                }
            } catch (Throwable failure) { result.put("databaseShutdown", false); result.put("status", "FAILED-H2-CLEANUP"); }
            ActionSessionManager.setTransactionalUtil(PREVIOUS);
            result.put("requests", requests); result.put("events", EVENTS); result.put("callbacks", CALLBACKS);
            result.put("checks", CHECKS); result.put("unexpected", UNEXPECTED);
            Files.writeString(runtime.resolve("native-result.private.json"), JSON.writeValueAsString(result));
        }
        System.out.println(JSON.writeValueAsString(row("status", result.get("status"), "requests", requests.size())));
        if (!"PASS-REQUEST-TRANSACTION-CLEANUP".equals(result.get("status"))) System.exit(2);
    }
}
