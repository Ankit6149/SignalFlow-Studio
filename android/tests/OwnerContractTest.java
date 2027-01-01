package studio.signalflow.owner;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Map;

public final class OwnerContractTest {
    public static void main(String[] args) throws Exception {
        validatesOriginAndRoutes();
        passesExactMethodAndBody();
        isolatesSyntheticSessionCookies();
        rejectsRedirectWithoutFollowing();
        requiresExactReviewedRevision();
        requiresExactCurrentCopy();
        System.out.println("6 Android owner contract tests passed (synthetic; no network).");
    }

    private static void validatesOriginAndRoutes() throws Exception {
        equal("https://workspace.example:8443", OwnerTransport.requireOrigin(" https://workspace.example:8443/ ").toString());
        for (String url : Arrays.asList("http://workspace.example", "https://workspace.example/sign-in",
                "https://owner@workspace.example", "https://workspace.example/?key=unused", "https://workspace.example/#private")) {
            expectThrows(IllegalArgumentException.class, () -> OwnerTransport.requireOrigin(url));
        }
        OwnerTransport transport = new OwnerTransport("https://workspace.example", uri -> {
            throw new AssertionError("Invalid path reached transport: " + uri);
        });
        for (String path : Arrays.asList("//example.test/api/signals", "/settings", "/api/../settings",
                "/api/%2e%2e/settings", "/api%2fsignals")) {
            expectThrows(IllegalArgumentException.class, () -> transport.send("GET", path, null));
        }
    }

    private static void passesExactMethodAndBody() throws Exception {
        FakeHttp http = new FakeHttp("https://workspace.example/api/opportunities", 200);
        OwnerTransport transport = new OwnerTransport("https://workspace.example", uri -> {
            equal("/api/opportunities", uri.getPath());
            return http;
        });
        OwnerTransport.Response response = transport.send("PATCH", "/api/opportunities",
                "{\"action\":\"evaluate\",\"signalId\":\"fixture\"}".getBytes(StandardCharsets.UTF_8));
        equal("PATCH", http.method);
        equal("application/json", http.getRequestProperty("Content-Type"));
        equal("{\"action\":\"evaluate\",\"signalId\":\"fixture\"}", http.body.toString("UTF-8"));
        equal(200, response.status);
        equal("{}", response.body);
    }

    private static void isolatesSyntheticSessionCookies() throws Exception {
        FakeHttp first = new FakeHttp("https://workspace.example/api/session", 200);
        first.headers = Collections.singletonMap("Set-Cookie",
                Collections.singletonList("fixture_cookie=fake; Path=/; Secure; HttpOnly"));
        FakeHttp second = new FakeHttp("https://workspace.example/api/signals", 401);
        FakeHttp third = new FakeHttp("https://workspace.example/api/signals", 200);
        List<FakeHttp> steps = Arrays.asList(first, second, third);
        int[] calls = {0};
        OwnerTransport transport = new OwnerTransport("https://workspace.example", uri -> steps.get(calls[0]++));
        transport.send("GET", "/api/session", null);
        transport.send("GET", "/api/signals", null);
        transport.send("GET", "/api/signals", null);
        equal("fixture_cookie=fake", second.getRequestProperty("Cookie"));
        equal(null, third.getRequestProperty("Cookie"));
        equal(3, calls[0]);
    }

    private static void rejectsRedirectWithoutFollowing() throws Exception {
        FakeHttp http = new FakeHttp("https://workspace.example/api/signals", 302);
        http.headers = Collections.singletonMap("Location", Collections.singletonList("https://elsewhere.example/api/signals"));
        int[] calls = {0};
        OwnerTransport transport = new OwnerTransport("https://workspace.example", uri -> {
            calls[0]++;
            return http;
        });
        expectThrows(IOException.class, () -> transport.send("GET", "/api/signals", null));
        equal(1, calls[0]);
        equal(false, http.getInstanceFollowRedirects());
    }

    private static void requiresExactReviewedRevision() {
        equal(true, ReviewRules.canApprove(true, true, false, "rev2", "rev2", "checks", "warn"));
        equal(false, ReviewRules.canApprove(true, true, false, "rev2", "rev1", "checks", "pass"));
        equal(false, ReviewRules.canApprove(true, true, false, "rev2", "rev2", "", "pass"));
        equal(false, ReviewRules.canApprove(true, false, false, "rev2", "rev2", "checks", "pass"));
        equal(false, ReviewRules.canApprove(true, true, true, "rev2", "rev2", "checks", "pass"));
        equal(false, ReviewRules.canApprove(true, true, false, "rev2", "rev2", "checks", "block"));
    }

    private static void requiresExactCurrentCopy() {
        equal("one\n\ntwo", ReviewRules.copyText("ignored", Arrays.asList("one", "two")));
        equal("unchanged", ReviewRules.copyText("unchanged", Collections.emptyList()));
        equal(true, ReviewRules.matchesApproved("a", "r2", "one\n\ntwo", "a", "r2", "one\n\ntwo", "approved"));
        equal(false, ReviewRules.matchesApproved("a", "r2", "one\n\ntwo", "a", "r2", "two\n\none", "approved"));
        equal(false, ReviewRules.matchesApproved("a", "r2", "same", "a", "r3", "same", "approved"));
        equal(false, ReviewRules.matchesApproved("a", "r2", "same", "b", "r2", "same", "approved"));
        equal(false, ReviewRules.matchesApproved("a", "r2", "same", "a", "r2", "same", "reviewed"));
    }

    private interface Check { void run() throws Exception; }

    private static void expectThrows(Class<? extends Exception> type, Check check) throws Exception {
        try {
            check.run();
        } catch (Exception error) {
            if (!type.isInstance(error)) throw error;
            return;
        }
        throw new AssertionError("Expected " + type.getName());
    }

    private static void equal(Object expected, Object actual) {
        if (!java.util.Objects.equals(expected, actual)) {
            throw new AssertionError("Expected " + expected + " but received " + actual);
        }
    }

    private static final class FakeHttp extends HttpURLConnection {
        final ByteArrayOutputStream body = new ByteArrayOutputStream();
        final int status;
        Map<String, List<String>> headers = Collections.emptyMap();
        String method;

        FakeHttp(String url, int status) throws Exception {
            super(URI.create(url).toURL());
            this.status = status;
        }

        @Override public void setRequestMethod(String value) { method = value; }
        @Override public int getResponseCode() { return status; }
        @Override public OutputStream getOutputStream() { return body; }
        @Override public Map<String, List<String>> getHeaderFields() { return headers; }
        @Override public InputStream getInputStream() { return new ByteArrayInputStream(new byte[] {'{', '}'}); }
        @Override public InputStream getErrorStream() { return getInputStream(); }
        @Override public void connect() {}
        @Override public void disconnect() {}
        @Override public boolean usingProxy() { return false; }
    }
}
