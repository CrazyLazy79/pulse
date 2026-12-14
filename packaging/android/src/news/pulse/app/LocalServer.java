package news.pulse.app;

import android.content.Context;
import android.content.res.AssetManager;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

/** Serves the bundled Pulse shell and its last news snapshot to the WebView. */
public class LocalServer {
    private final AssetManager assets;
    private ServerSocket socket;
    private volatile boolean running;

    public LocalServer(Context context) {
        assets = context.getAssets();
    }

    public String start() throws IOException {
        // A fixed port keeps saved stories and settings in the same WebView origin.
        socket = new ServerSocket(47821, 50, InetAddress.getByName("127.0.0.1"));
        running = true;
        Thread thread = new Thread(() -> {
            while (running) {
                try (Socket client = socket.accept()) {
                    handle(client);
                } catch (IOException error) {
                    // A closed socket during shutdown is expected.
                }
            }
        }, "pulse-http");
        thread.setDaemon(true);
        thread.start();
        return "http://127.0.0.1:" + socket.getLocalPort() + "/";
    }

    public void stop() {
        running = false;
        if (socket != null) {
            try {
                socket.close();
            } catch (IOException ignored) {
                // Nothing to do.
            }
        }
    }

    private void handle(Socket client) {
        try {
            client.setSoTimeout(8000);
            BufferedReader reader = new BufferedReader(
                new InputStreamReader(client.getInputStream(), StandardCharsets.UTF_8));
            String request = reader.readLine();
            if (request == null) return;

            String[] parts = request.split(" ");
            if (parts.length < 2) return;
            String path = parts[1].split("\\?", 2)[0];

            int length = 0;
            String header;
            while ((header = reader.readLine()) != null && !header.isEmpty()) {
                int colon = header.indexOf(':');
                if (colon > 0 && header.substring(0, colon).trim().equalsIgnoreCase("Content-Length")) {
                    try {
                        length = Integer.parseInt(header.substring(colon + 1).trim());
                    } catch (NumberFormatException ignored) {
                        length = 0;
                    }
                }
            }
            // Alert rules are the only POST body. Read it so the socket closes cleanly.
            for (int left = length; left > 0; ) {
                long skipped = reader.skip(left);
                if (skipped <= 0) break;
                left -= (int) skipped;
            }

            if (path.startsWith("/api/")) {
                api(client, path);
                return;
            }
            asset(client, path);
        } catch (Exception ignored) {
            try {
                respond(client, 500, "application/json; charset=utf-8",
                    "{\"error\":\"Internal error\"}".getBytes(StandardCharsets.UTF_8));
            } catch (IOException ignoredAgain) {
                // The client is gone.
            }
        }
    }

    private void api(Socket client, String path) throws IOException {
        switch (path) {
            case "/api/news":
                sendAsset(client, "pulse-news.json", "application/json; charset=utf-8");
                return;
            case "/api/factchecks":
                json(client, "{\"at\":0,\"items\":[]}");
                return;
            case "/api/factcheck":
                json(client, "{\"configured\":false,\"reviews\":[]}");
                return;
            case "/api/read":
                json(client, "{\"paragraphs\":[]}");
                return;
            case "/api/image":
                json(client, "{\"image\":\"\"}");
                return;
            case "/api/storage":
                json(client, "{\"files\":{},\"images\":0,\"archived\":0,\"live\":0}");
                return;
            case "/api/alerts":
                json(client, "{\"enabled\":false}");
                return;
            case "/api/digest":
                respond(client, 200, "text/html; charset=utf-8",
                    ("<!doctype html><meta name=viewport content='width=device-width'>" +
                     "<body style='font:16px system-ui;padding:32px'><h1>Pulse digest</h1>" +
                     "<p>The digest is available in the desktop app.</p></body>")
                        .getBytes(StandardCharsets.UTF_8));
                return;
            default:
                json(client, "{}");
        }
    }

    private void json(Socket client, String body) throws IOException {
        respond(client, 200, "application/json; charset=utf-8", body.getBytes(StandardCharsets.UTF_8));
    }

    private void asset(Socket client, String rawPath) throws IOException {
        String path = rawPath;
        try {
            path = URLDecoder.decode(rawPath, "UTF-8");
        } catch (Exception ignored) {
            // Use the raw path.
        }
        String name = path.equals("/") || path.isEmpty() ? "index.html" : path.substring(1);
        if (name.contains("..") || name.startsWith("/")) {
            respond(client, 404, "text/plain; charset=utf-8", "Not found".getBytes(StandardCharsets.UTF_8));
            return;
        }
        if (name.equals("index.html")) {
            sendIndex(client);
            return;
        }
        sendAsset(client, name, mime(name));
    }

    private void sendIndex(Socket client) throws IOException {
        try (InputStream input = assets.open("index.html")) {
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            byte[] chunk = new byte[16384];
            int read;
            while ((read = input.read(chunk)) > 0) buffer.write(chunk, 0, read);
            String html = buffer.toString("UTF-8");
            String note = "<div style=\"background:#2a1e1e;color:#ffb4ae;font:12px system-ui;" +
                "text-align:center;padding:6px 10px\">Offline snapshot · refresh keeps the bundled stories</div>";
            html = html.replace("<body>", "<body>" + note);
            respond(client, 200, "text/html; charset=utf-8", html.getBytes(StandardCharsets.UTF_8));
        } catch (IOException missing) {
            respond(client, 404, "text/plain; charset=utf-8", "Not found".getBytes(StandardCharsets.UTF_8));
        }
    }

    private void sendAsset(Socket client, String name, String type) throws IOException {
        try (InputStream input = assets.open(name)) {
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            byte[] chunk = new byte[16384];
            int read;
            while ((read = input.read(chunk)) > 0) buffer.write(chunk, 0, read);
            respond(client, 200, type, buffer.toByteArray());
        } catch (IOException missing) {
            respond(client, 404, "text/plain; charset=utf-8", "Not found".getBytes(StandardCharsets.UTF_8));
        }
    }

    private String mime(String name) {
        String lower = name.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".html")) return "text/html; charset=utf-8";
        if (lower.endsWith(".css")) return "text/css; charset=utf-8";
        if (lower.endsWith(".js")) return "text/javascript; charset=utf-8";
        if (lower.endsWith(".json") || lower.endsWith(".webmanifest")) return "application/json; charset=utf-8";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".png")) return "image/png";
        return "application/octet-stream";
    }

    private void respond(Socket client, int status, String type, byte[] body) throws IOException {
        String reason = status == 200 ? "OK" : status == 404 ? "Not Found" : "Error";
        OutputStream out = client.getOutputStream();
        String head = "HTTP/1.1 " + status + " " + reason + "\r\n" +
            "Content-Type: " + type + "\r\n" +
            "Content-Length: " + body.length + "\r\n" +
            "Cache-Control: no-store\r\n" +
            "Connection: close\r\n\r\n";
        out.write(head.getBytes(StandardCharsets.UTF_8));
        out.write(body);
        out.flush();
    }
}
