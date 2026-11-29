import java.io.File;
import java.io.IOException;
import java.lang.reflect.Proxy;
import java.net.InetAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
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
import org.springframework.boot.web.embedded.tomcat.TomcatServletWebServerFactory;
import org.springframework.boot.web.server.ErrorPage;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.boot.web.servlet.ServletRegistrationBean;
import org.springframework.boot.web.servlet.context.AnnotationConfigServletWebServerApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.core.Ordered;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.context.request.async.DeferredResult;
import org.springframework.web.servlet.DispatcherServlet;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.ModelAndView;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import net.ibizsys.central.cloud.core.IServiceHub;
import net.ibizsys.central.cloud.core.servlet.IServiceHubFilter;
import net.ibizsys.central.cloud.core.spring.configuration.ServletAppConfig;
import net.ibizsys.central.cloud.core.spring.filter.AuthorizationFilter;
import net.ibizsys.runtime.util.ASFutureActionBase;
import net.ibizsys.runtime.util.ActionSession;
import net.ibizsys.runtime.util.ActionSessionManager;

public final class OwnedAuthorizationServletProbe {
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final List<Map<String, Object>> EVENTS = new CopyOnWriteArrayList<>();
    private static final List<String> CALLBACKS = new CopyOnWriteArrayList<>();
    private static Path runtime;

    private static Map<String, Object> row(Object... values) {
        Map<String, Object> result = new LinkedHashMap<>();
        for (int index = 0; index < values.length; index += 2) {
            result.put(String.valueOf(values[index]), values[index + 1]);
        }
        return result;
    }

    private static Map<String, Object> state() {
        ActionSession session = ActionSessionManager.getCurrentSession();
        return row("session", session != null, "ignoreCheck", session != null && session.isIgnoreCheck(),
            "actionInfo", ActionSessionManager.getActionInfoBuilder() != null,
            "headers", ActionSessionManager.getResponseHeaders() != null,
            "download", ActionSessionManager.getDownloadFile() != null);
    }

    private static boolean clean(Map<String, Object> value) {
        return value.values().stream().allMatch(Boolean.FALSE::equals);
    }

    private static void event(String phase, HttpServletRequest request) {
        EVENTS.add(row("phase", phase, "uri", request.getRequestURI(),
            "dispatcher", request.getDispatcherType().name(), "thread", Thread.currentThread().getId(),
            "state", state(), "clean", clean(state())));
    }

    private static ASFutureActionBase future(String tag, boolean fail) {
        return new ASFutureActionBase() {
            @Override
            public void commit() {
                CALLBACKS.add(tag + ":unexpected-commit");
            }

            @Override
            public void rollback() {
                CALLBACKS.add(tag + ":rollback");
                if (fail) throw new IllegalStateException("owned cleanup failure");
            }
        };
    }

    private static void leaveState(String tag, boolean fail) {
        ActionSession root = ActionSessionManager.openSession(tag);
        root.setIgnoreCheck(true);
        root.setActionParam("owned-grant", tag);
        root.registerFutureAction(future(tag + ":root", fail));
        ActionSessionManager.openNestedSession(tag + ":child").registerFutureAction(future(tag + ":child", false));
        ActionSessionManager.setActionInfoBuilder(new StringBuilder(tag));
        ActionSessionManager.getResponseHeadersIf().add("X-Owned", tag);
        ActionSessionManager.setDownloadFile(new File(runtime.toFile(), tag));
    }

    @Configuration(proxyBeanMethods = false)
    @EnableWebMvc
    @Import({ServletAppConfig.class})
    public static class ProbeConfiguration implements WebMvcConfigurer {
        @Bean
        public AuthorizationFilter authorizationFilter() {
            return new AuthorizationFilter() {
                @Override
                protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                    FilterChain chain) throws ServletException, IOException {
                    event("authorization", request);
                    super.doFilterInternal(request, response, chain);
                }
            };
        }

        @Override
        public void addInterceptors(InterceptorRegistry registry) {
            registry.addInterceptor(new HandlerInterceptor() {
                @Override
                public void postHandle(HttpServletRequest request, HttpServletResponse response,
                    Object handler, ModelAndView modelAndView) {
                    if (request.getDispatcherType() == DispatcherType.ASYNC) {
                        event("servlet", request);
                        leaveState("mvc-async-target", false);
                    }
                }
            });
        }

        @Bean
        public OwnedAsyncController ownedAsyncController() {
            return new OwnedAsyncController();
        }

        @Bean
        public ServletRegistrationBean<DispatcherServlet> dispatcherServletRegistration(
                org.springframework.web.context.WebApplicationContext context) {
            ServletRegistrationBean<DispatcherServlet> registration =
                new ServletRegistrationBean<>(new DispatcherServlet(context), "/owned-mvc/*");
            registration.setAsyncSupported(true);
            registration.setLoadOnStartup(1);
            return registration;
        }

        @Bean
        public TomcatServletWebServerFactory servletWebServerFactory() throws Exception {
            TomcatServletWebServerFactory factory = new TomcatServletWebServerFactory();
            factory.setPort(0);
            factory.setAddress(InetAddress.getByName("127.0.0.1"));
            factory.setBaseDirectory(runtime.resolve("tomcat").toFile());
            factory.addConnectorCustomizers(connector -> {
                connector.setProperty("maxThreads", "1");
                connector.setProperty("minSpareThreads", "1");
            });
            factory.addErrorPages(new ErrorPage(Throwable.class, "/owned-filter/error-target"));
            return factory;
        }

        @Bean
        public IServiceHub serviceHub() {
            // Authentication is a controlled boundary; this probe tests Servlet lifecycle only.
            return (IServiceHub) Proxy.newProxyInstance(getClass().getClassLoader(),
                new Class<?>[] {IServiceHub.class, IServiceHubFilter.class}, (proxy, method, args) -> {
                    if (method.getName().equals("doFilter")) {
                        HttpServletRequest request = (HttpServletRequest) args[0];
                        HttpServletResponse response = (HttpServletResponse) args[1];
                        event("authorization", request);
                        if (request.getRequestURI().endsWith("/deny")) {
                            leaveState("deny", false);
                            response.setStatus(403);
                            return false;
                        }
                        if (request.getRequestURI().endsWith("/authentication-error")) {
                            leaveState("authentication-error", false);
                            throw new IOException("owned authentication failure");
                        }
                        return true;
                    }
                    if (method.getName().equals("getServletAppBaseUrl")) return "owned-resources";
                    if (method.getName().equals("toString")) return "owned-controlled-service-hub";
                    if (method.getName().equals("hashCode")) return System.identityHashCode(proxy);
                    if (method.getName().equals("equals")) return proxy == args[0];
                    throw new UnsupportedOperationException("Unexpected controlled hub call: " + method.getName());
                });
        }

        @Bean
        public FilterRegistrationBean<Filter> lifecycleObserver() {
            Filter observer = new Filter() {
                @Override
                public void doFilter(ServletRequest request, ServletResponse response, FilterChain chain)
                    throws IOException, ServletException {
                    HttpServletRequest http = (HttpServletRequest) request;
                    event("before", http);
                    try {
                        chain.doFilter(request, response);
                    } finally {
                        event("after", http);
                    }
                }
            };
            FilterRegistrationBean<Filter> registration = new FilterRegistrationBean<>(observer);
            registration.setOrder(Ordered.HIGHEST_PRECEDENCE);
            registration.setAsyncSupported(true);
            registration.setDispatcherTypes(EnumSet.of(DispatcherType.REQUEST, DispatcherType.ASYNC, DispatcherType.ERROR));
            return registration;
        }

        @Bean
        public ServletRegistrationBean<HttpServlet> ownedServlet() {
            HttpServlet servlet = new HttpServlet() {
                @Override
                protected void doGet(HttpServletRequest request, HttpServletResponse response)
                    throws IOException, ServletException {
                    event("servlet", request);
                    String uri = request.getRequestURI();
                    if (uri.endsWith("/async")) {
                        request.startAsync().dispatch("/owned-filter/async-target");
                        return;
                    }
                    if (uri.endsWith("/throw")) {
                        leaveState("throw", true);
                        throw new ServletException("owned servlet failure");
                    }
                    if (uri.endsWith("/error-target")) {
                        leaveState("error-target", false);
                        response.setStatus(500);
                    } else if (!uri.endsWith("/inspect")) {
                        leaveState(uri.substring(uri.lastIndexOf('/') + 1), false);
                    }
                    response.setContentType("application/json");
                    response.getWriter().write(JSON.writeValueAsString(row("dispatcher",
                        request.getDispatcherType().name(), "thread", Thread.currentThread().getId())));
                }
            };
            ServletRegistrationBean<HttpServlet> registration =
                new ServletRegistrationBean<>(servlet, "/owned-filter/*");
            registration.setAsyncSupported(true);
            registration.setLoadOnStartup(1);
            return registration;
        }
    }

    @RestController
    public static class OwnedAsyncController {
        @GetMapping("/async")
        public DeferredResult<Map<String, Object>> async() {
            DeferredResult<Map<String, Object>> result = new DeferredResult<>(5000L);
            result.setResult(row("owned", true));
            return result;
        }
    }

    private static Map<String, Object> bindClass(Class<?> type) throws Exception {
        String entry = type.getName().replace('.', '/') + ".class";
        byte[] bytes;
        try (java.io.InputStream input = type.getClassLoader().getResourceAsStream(entry)) {
            bytes = input.readAllBytes();
        }
        StringBuilder digest = new StringBuilder();
        for (byte value : MessageDigest.getInstance("SHA-256").digest(bytes)) {
            digest.append(String.format("%02x", value & 255));
        }
        return row("name", type.getName(), "entry", entry, "sha256", digest.toString(),
            "origin", Path.of(type.getProtectionDomain().getCodeSource().getLocation().toURI()).toString());
    }

    public static void main(String[] args) throws Exception {
        runtime = Path.of(args[0]);
        List<Map<String, Object>> requests = new ArrayList<>();
        AnnotationConfigServletWebServerApplicationContext context =
            new AnnotationConfigServletWebServerApplicationContext();
        Map<String, Object> result = row("contract", "owned-authorization-servlet-lifecycle-v1",
            "businessHttpAcceptance", false, "realIdentityAuthorization", false, "parentClosure", false,
            "controlledBoundary", "IServiceHub/IServiceHubFilter authentication and probe-only Servlet endpoints");
        try {
            context.register(ProbeConfiguration.class);
            context.refresh();
            int port = context.getWebServer().getPort();
            HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
            for (String suffix : Arrays.asList("leak", "inspect", "deny", "inspect", "async", "inspect",
                    "mvc-async", "inspect", "throw", "inspect", "authentication-error", "inspect")) {
                String route = suffix.equals("mvc-async") ? "/owned-mvc/async" : "/owned-filter/" + suffix;
                HttpResponse<String> response = client.send(HttpRequest.newBuilder()
                    .uri(URI.create("http://127.0.0.1:" + port + route))
                    .timeout(Duration.ofSeconds(10)).GET().build(), HttpResponse.BodyHandlers.ofString());
                requests.add(row("suffix", suffix, "status", response.statusCode(), "body", response.body()));
            }
            List<Map<String, Object>> after = new ArrayList<>();
            for (Map<String, Object> event : EVENTS) if (event.get("phase").equals("after")) after.add(event);
            long failures = after.stream().filter(event -> !Boolean.TRUE.equals(event.get("clean"))).count();
            List<String> dispatches = new ArrayList<>();
            List<Long> workers = new ArrayList<>();
            for (Map<String, Object> event : EVENTS) {
                if (!event.get("phase").equals("servlet")) continue;
                if (!dispatches.contains(event.get("dispatcher"))) dispatches.add((String) event.get("dispatcher"));
                if (!workers.contains(event.get("thread"))) workers.add((Long) event.get("thread"));
            }
            result.put("requests", requests);
            result.put("events", EVENTS);
            result.put("callbacks", CALLBACKS);
            result.put("servletDispatches", dispatches);
            result.put("servletWorkerThreads", workers);
            result.put("afterDispatchStateLeaks", failures);
            result.put("classes", Arrays.asList(bindClass(AuthorizationFilter.class), bindClass(ServletAppConfig.class),
                bindClass(ActionSession.class), bindClass(ActionSessionManager.class),
                bindClass(org.apache.catalina.startup.Tomcat.class),
                bindClass(org.springframework.web.filter.OncePerRequestFilter.class),
                bindClass(DispatcherServlet.class),
                bindClass(FilterRegistrationBean.class)));
            boolean statuses = true;
            for (Map<String, Object> request : requests) {
                String suffix = (String) request.get("suffix");
                int expected = suffix.equals("deny") ? 403 :
                    suffix.equals("throw") || suffix.equals("authentication-error") ? 500 : 200;
                statuses &= request.get("status").equals(expected);
            }
            boolean authorizationAsync = EVENTS.stream().anyMatch(event ->
                event.get("phase").equals("authorization") && event.get("dispatcher").equals("ASYNC"));
            boolean authorizationError = EVENTS.stream().anyMatch(event ->
                event.get("phase").equals("authorization") && event.get("dispatcher").equals("ERROR"));
            boolean authorizationMvcAsync = EVENTS.stream().anyMatch(event ->
                event.get("phase").equals("authorization") && event.get("dispatcher").equals("ASYNC")
                && event.get("uri").equals("/owned-mvc/async"));
            result.put("expectedStatuses", statuses);
            result.put("authorizationAsyncDispatchObserved", authorizationAsync);
            result.put("authorizationErrorDispatchObserved", authorizationError);
            result.put("authorizationMvcAsyncDispatchObserved", authorizationMvcAsync);
            result.put("status", failures == 0 && statuses && workers.size() == 1
                && dispatches.containsAll(Arrays.asList("REQUEST", "ASYNC", "ERROR"))
                && authorizationAsync && authorizationMvcAsync && authorizationError
                && CALLBACKS.stream().noneMatch(value -> value.endsWith(":unexpected-commit"))
                ? "PASS-BOUNDED-SERVLET-LIFECYCLE" : "FAIL-SERVLET-LIFECYCLE");
        } finally {
            context.close();
            result.put("contextClosed", !context.isActive());
        }
        Files.writeString(runtime.resolve("native-result.private.json"), JSON.writeValueAsString(result));
        System.out.println(JSON.writeValueAsString(row("status", result.get("status"),
            "afterDispatchStateLeaks", result.get("afterDispatchStateLeaks"), "contextClosed", !context.isActive())));
        if (!"PASS-BOUNDED-SERVLET-LIFECYCLE".equals(result.get("status"))) System.exit(2);
    }
}
