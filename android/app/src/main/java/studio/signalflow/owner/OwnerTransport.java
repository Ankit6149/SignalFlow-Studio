package studio.signalflow.owner;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.CookieManager;
import java.net.CookiePolicy;
import java.net.HttpURLConnection;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.List;
import java.util.Map;

/** One in-memory owner session, bound to an explicitly chosen HTTPS origin. */
final class OwnerTransport {
    interface ConnectionFactory {
        HttpURLConnection open(URI uri) throws IOException;
    }

    static final class Response {
        final int status;
        final String body;

        Response(int status, String body) {
            this.status = status;
            this.body = body;
        }
    }

    private static final int MAX_RESPONSE_BYTES = 4 * 1024 * 1024;
    final URI origin;
    private final CookieManager cookies = new CookieManager(null, CookiePolicy.ACCEPT_ORIGINAL_SERVER);
    private final ConnectionFactory connections;

    OwnerTransport(String address) {
        this(address, uri -> (HttpURLConnection) uri.toURL().openConnection());
    }

    OwnerTransport(String address, ConnectionFactory connections) {
        this.origin = requireOrigin(address);
        this.connections = connections;
    }

    static URI requireOrigin(String address) {
        try {
            URI uri = URI.create(address.trim());
            String path = uri.getRawPath();
            if ("https".equalsIgnoreCase(uri.getScheme()) && uri.getHost() != null
                    && uri.getUserInfo() == null && uri.getRawQuery() == null && uri.getRawFragment() == null
                    && uri.getPort() != 0 && uri.getPort() <= 65535 && (path.isEmpty() || "/".equals(path))) {
                return new URI("https", null, uri.getHost(), uri.getPort(), null, null, null);
            }
        } catch (Exception ignored) {
            // A pasted URL may contain private text. Never echo it in an error.
        }
        throw new IllegalArgumentException("Enter your workspace’s HTTPS origin, without a path or sign-in link.");
    }

    synchronized void clear() {
        cookies.getCookieStore().removeAll();
    }

    synchronized Response send(String method, String path, byte[] body) throws IOException {
        URI target = origin.resolve(path);
        if (!path.startsWith("/api/") || !origin.getRawAuthority().equals(target.getRawAuthority())
                || !"https".equals(target.getScheme()) || !target.getRawPath().matches("/api/[a-z0-9/_-]+")
                || !target.normalize().getRawPath().equals(target.getRawPath())) {
            throw new IllegalArgumentException("Invalid workspace API path.");
        }
        HttpURLConnection connection = connections.open(target);
        try {
            connection.setInstanceFollowRedirects(false);
            connection.setUseCaches(false);
            connection.setConnectTimeout(15_000);
            connection.setReadTimeout(190_000);
            connection.setRequestMethod(method);
            connection.setRequestProperty("Accept", "application/json");
            for (Map.Entry<String, List<String>> entry : cookies.get(target, Collections.emptyMap()).entrySet()) {
                if ("Cookie".equalsIgnoreCase(entry.getKey()) && !entry.getValue().isEmpty()) {
                    connection.setRequestProperty("Cookie", String.join("; ", entry.getValue()));
                }
            }
            if (body != null) {
                connection.setDoOutput(true);
                connection.setRequestProperty("Content-Type", "application/json");
                connection.setFixedLengthStreamingMode(body.length);
                try (OutputStream output = connection.getOutputStream()) {
                    output.write(body);
                }
            }
            int status = connection.getResponseCode();
            if (status == 401) clear();
            if (status >= 300 && status < 400) {
                throw new IOException("The workspace redirected this request. Use its final HTTPS origin.");
            }
            if (status >= 200 && status < 300) {
                cookies.put(target, connection.getHeaderFields());
            }
            InputStream stream = status >= 400 ? connection.getErrorStream() : connection.getInputStream();
            if (stream == null) return new Response(status, "");
            try (InputStream input = stream; ByteArrayOutputStream buffer = new ByteArrayOutputStream()) {
                byte[] bytes = new byte[4096];
                int count;
                while ((count = input.read(bytes)) != -1) {
                    if (buffer.size() + count > MAX_RESPONSE_BYTES) {
                        throw new IOException("The workspace response exceeded the app’s size limit.");
                    }
                    buffer.write(bytes, 0, count);
                }
                return new Response(status, new String(buffer.toByteArray(), StandardCharsets.UTF_8));
            }
        } finally {
            connection.disconnect();
        }
    }
}
