import fs from 'fs';
import path from 'path';

const rootDir = process.cwd();
const androidDir = path.join(rootDir, 'android');
const appDir = path.join(androidDir, 'app');
const mainDir = path.join(appDir, 'src', 'main');
const manifestPath = path.join(mainDir, 'AndroidManifest.xml');
const buildGradlePath = path.join(appDir, 'build.gradle');
const resDir = path.join(mainDir, 'res');

if (!fs.existsSync(androidDir)) {
  console.error('Error: android/ directory not found. Run "npx cap add android" first.');
  process.exit(1);
}

// 1. Patch AndroidManifest.xml with required messaging, media, call & keyboard permissions
function patchManifest() {
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`AndroidManifest.xml not found at ${manifestPath}`);
  }
  let xml = fs.readFileSync(manifestPath, 'utf8');

  const permissions = [
    '<uses-permission android:name="android.permission.INTERNET" />',
    '<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />',
    '<uses-permission android:name="android.permission.CAMERA" />',
    '<uses-permission android:name="android.permission.RECORD_AUDIO" />',
    '<uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />',
    '<uses-permission android:name="android.permission.VIBRATE" />',
    '<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />',
    '<uses-permission android:name="android.permission.READ_MEDIA_IMAGES" />',
    '<uses-permission android:name="android.permission.READ_MEDIA_VIDEO" />',
    '<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />',
    '<uses-feature android:name="android.hardware.camera" android:required="false" />',
    '<uses-feature android:name="android.hardware.microphone" android:required="false" />',
  ];

  const missingLines = permissions.filter((line) => {
    const match = line.match(/android:name="([^"]+)"/);
    return match ? !xml.includes(match[1]) : false;
  });

  if (missingLines.length > 0) {
    xml = xml.replace(
      '<application',
      `    ${missingLines.join('\n    ')}\n\n    <application`
    );
  }

  // Ensure keyboard resizes the WebView cleanly so chat composer sits above keyboard
  if (!xml.includes('android:windowSoftInputMode=')) {
    xml = xml.replace(
      /<activity([^>]*android:name="[^"]*MainActivity"[^>]*)>/,
      '<activity$1\n            android:windowSoftInputMode="adjustResize">'
    );
  }

  // Register com.vibe.messaging://auth-callback deep link so Chrome returns to VIBE after Google Sign-In
  if (!xml.includes('android:host="auth-callback"')) {
    const deepLinkFilter = `            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="com.vibe.messaging" android:host="auth-callback" />
            </intent-filter>
        </activity>`;
    xml = xml.replace('</activity>', deepLinkFilter);
  }

  fs.writeFileSync(manifestPath, xml, 'utf8');
  console.log('✓ Patched AndroidManifest.xml permissions, keyboard resize & auth deep-link');
}

// 2. Patch MainActivity.java for VIBE dark bars, Chrome Custom Tab Google Auth bridge & deep-link callback
// Note: Capacitor 7's built-in BridgeWebChromeClient already handles WebRTC camera/mic
// permission prompts and <input type="file"> pickers natively.
function patchMainActivity() {
  const javaDir = path.join(mainDir, 'java', 'com', 'vibe', 'messaging');
  const mainActivityPath = path.join(javaDir, 'MainActivity.java');
  fs.mkdirSync(javaDir, { recursive: true });

  const javaSource = `package com.vibe.messaging;

import android.content.Intent;
import android.content.res.AssetManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.core.view.WindowCompat;
import com.getcapacitor.BridgeActivity;
import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private final Object authLock = new Object();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private String pendingAuthFragment = null;
    private LocalAuthServer localAuthServer = null;

    private final class VibeAndroidBridge {
        @JavascriptInterface
        public void startGoogleAuth(final String state) {
            final String safeState = state != null ? state.replaceAll("[^a-zA-Z0-9_-]", "") : "";
            runOnUiThread(() -> {
                stopLocalAuthServer();
                try {
                    LocalAuthServer server = new LocalAuthServer(getAssets());
                    int port = server.start();
                    localAuthServer = server;
                    String authUrl = "http://localhost:" + port + "/?vibe_apk_auth=1&state=" + Uri.encode(safeState);
                    openExternalBrowser(authUrl);
                } catch (Exception ignored) {
                    // Fallback if loopback socket cannot bind
                }
            });
        }

        @JavascriptInterface
        public void openAuthUrl(final String url) {
            if (url == null || (!url.startsWith("https://") && !url.startsWith("http://localhost:"))) {
                return;
            }
            runOnUiThread(() -> openExternalBrowser(url));
        }

        @JavascriptInterface
        public String consumePendingAuthFragment() {
            String value;
            synchronized (authLock) {
                value = pendingAuthFragment;
                pendingAuthFragment = null;
            }
            if (value != null && !value.isEmpty()) {
                mainHandler.postDelayed(MainActivity.this::stopLocalAuthServer, 1500);
            }
            return value != null ? value : "";
        }
    }

    private void openExternalBrowser(final String url) {
        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
        intent.addCategory(Intent.CATEGORY_BROWSABLE);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            startActivity(intent);
        } catch (Exception ignored) {
            Intent fallback = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            startActivity(fallback);
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Match VIBE dark launch aesthetic for system bars & WebView
        getWindow().setStatusBarColor(Color.parseColor("#0b0f19"));
        getWindow().setNavigationBarColor(Color.parseColor("#0b0f19"));
        WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView())
            .setAppearanceLightStatusBars(false);

        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView webView = getBridge().getWebView();
            webView.setBackgroundColor(Color.parseColor("#0b0f19"));
            webView.addJavascriptInterface(new VibeAndroidBridge(), "VibeAndroidBridge");
        }

        captureAuthIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (captureAuthIntent(intent)) {
            notifyWebViewOfPendingAuth();
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        if (hasPendingAuthFragment()) {
            notifyWebViewOfPendingAuth();
        }
    }

    @Override
    public void onDestroy() {
        stopLocalAuthServer();
        super.onDestroy();
    }

    private void stopLocalAuthServer() {
        LocalAuthServer server = localAuthServer;
        localAuthServer = null;
        if (server != null) {
            server.stop();
        }
    }

    private boolean hasPendingAuthFragment() {
        synchronized (authLock) {
            return pendingAuthFragment != null && !pendingAuthFragment.isEmpty();
        }
    }

    private void storePendingAuthFragment(String fragment) {
        if (fragment == null || fragment.isEmpty()) return;
        synchronized (authLock) {
            pendingAuthFragment = fragment;
        }
    }

    private boolean captureAuthIntent(Intent intent) {
        if (intent == null) return false;
        Uri data = intent.getData();
        if (data != null
            && "com.vibe.messaging".equals(data.getScheme())
            && "auth-callback".equals(data.getHost())) {
            String fragment = data.getEncodedFragment();
            if (fragment != null && !fragment.isEmpty()) {
                storePendingAuthFragment(fragment);
                setIntent(new Intent());
                return true;
            }
        }
        return false;
    }

    private void notifyWebViewOfPendingAuth() {
        if (getBridge() == null || getBridge().getWebView() == null) {
            return;
        }
        final String js = "window.dispatchEvent(new CustomEvent('vibe-native-auth'));";
        runOnUiThread(() -> {
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().evaluateJavascript(js, null);
            }
        });
    }

    private final class LocalAuthServer {
        private final AssetManager assets;
        private ServerSocket serverSocket;
        private ExecutorService workers;
        private volatile boolean running = false;

        LocalAuthServer(AssetManager assets) {
            this.assets = assets;
        }

        int start() throws IOException {
            serverSocket = new ServerSocket(0);
            running = true;
            workers = Executors.newCachedThreadPool();
            final int port = serverSocket.getLocalPort();

            Thread acceptThread = new Thread(() -> {
                while (running && serverSocket != null && !serverSocket.isClosed()) {
                    try {
                        Socket client = serverSocket.accept();
                        if (client.getInetAddress() == null || !client.getInetAddress().isLoopbackAddress()) {
                            client.close();
                            continue;
                        }
                        if (workers != null && !workers.isShutdown()) {
                            workers.execute(() -> handleClient(client));
                        } else {
                            client.close();
                        }
                    } catch (IOException ignored) {
                        if (!running) break;
                    }
                }
            }, "VibeLoopbackAuthServer");
            acceptThread.setDaemon(true);
            acceptThread.start();

            // Auto-shutdown safety timer after 5 minutes
            mainHandler.postDelayed(this::stop, 300000);
            return port;
        }

        void stop() {
            running = false;
            try {
                if (serverSocket != null && !serverSocket.isClosed()) {
                    serverSocket.close();
                }
            } catch (IOException ignored) {
                // ignore
            }
            if (workers != null) {
                workers.shutdownNow();
            }
        }

        private void handleClient(Socket client) {
            try (Socket socket = client) {
                socket.setSoTimeout(15000);
                BufferedInputStream in = new BufferedInputStream(socket.getInputStream());
                OutputStream out = socket.getOutputStream();

                ByteArrayOutputStream headerBuf = new ByteArrayOutputStream();
                int prev3 = -1, prev2 = -1, prev1 = -1, cur;
                while ((cur = in.read()) != -1) {
                    headerBuf.write(cur);
                    if (headerBuf.size() > 16384) {
                        sendResponse(out, "431 Request Header Fields Too Large", "text/plain", new byte[0]);
                        return;
                    }
                    if (prev3 == '\\r' && prev2 == '\\n' && prev1 == '\\r' && cur == '\\n') {
                        break;
                    }
                    prev3 = prev2;
                    prev2 = prev1;
                    prev1 = cur;
                }

                String headerText = new String(headerBuf.toByteArray(), StandardCharsets.US_ASCII);
                String[] lines = headerText.split("\\r\\n");
                if (lines.length == 0 || lines[0].isEmpty()) return;

                String[] reqParts = lines[0].split(" ");
                if (reqParts.length < 2) return;
                String method = reqParts[0].toUpperCase(Locale.US);
                String rawTarget = reqParts[1];

                int contentLength = 0;
                for (int i = 1; i < lines.length; i++) {
                    String lower = lines[i].toLowerCase(Locale.US);
                    if (lower.startsWith("content-length:")) {
                        try {
                            contentLength = Integer.parseInt(lines[i].substring(15).trim());
                        } catch (NumberFormatException ignored) {
                            contentLength = 0;
                        }
                    }
                }

                String pathOnly = rawTarget;
                int qIdx = pathOnly.indexOf('?');
                if (qIdx >= 0) {
                    pathOnly = pathOnly.substring(0, qIdx);
                }

                if ("OPTIONS".equals(method) && "/__vibe_auth_done".equals(pathOnly)) {
                    sendResponse(out, "204 No Content", "text/plain", new byte[0]);
                    return;
                }

                if ("POST".equals(method) && "/__vibe_auth_done".equals(pathOnly)) {
                    if (contentLength <= 0 || contentLength > 32768) {
                        sendResponse(out, "400 Bad Request", "application/json", "{\\"ok\\":false}".getBytes(StandardCharsets.UTF_8));
                        return;
                    }
                    byte[] bodyBytes = new byte[contentLength];
                    int offset = 0;
                    while (offset < contentLength) {
                        int read = in.read(bodyBytes, offset, contentLength - offset);
                        if (read == -1) break;
                        offset += read;
                    }
                    String bodyStr = new String(bodyBytes, 0, offset, StandardCharsets.UTF_8);
                    try {
                        JSONObject json = new JSONObject(bodyStr);
                        String idToken = json.optString("idToken", "");
                        String accessToken = json.optString("accessToken", "");
                        String stateVal = json.optString("state", "");
                        StringBuilder fragment = new StringBuilder();
                        if (!idToken.isEmpty()) {
                            fragment.append("idToken=").append(Uri.encode(idToken));
                        }
                        if (!accessToken.isEmpty()) {
                            if (fragment.length() > 0) fragment.append("&");
                            fragment.append("accessToken=").append(Uri.encode(accessToken));
                        }
                        if (!stateVal.isEmpty()) {
                            if (fragment.length() > 0) fragment.append("&");
                            fragment.append("state=").append(Uri.encode(stateVal));
                        }
                        storePendingAuthFragment(fragment.toString());
                        notifyWebViewOfPendingAuth();
                        sendResponse(out, "200 OK", "application/json", "{\\"ok\\":true}".getBytes(StandardCharsets.UTF_8));
                        mainHandler.postDelayed(MainActivity.this::stopLocalAuthServer, 4000);
                    } catch (Exception e) {
                        sendResponse(out, "400 Bad Request", "application/json", "{\\"ok\\":false}".getBytes(StandardCharsets.UTF_8));
                    }
                    return;
                }

                if (!"GET".equals(method) && !"HEAD".equals(method)) {
                    sendResponse(out, "405 Method Not Allowed", "text/plain", new byte[0]);
                    return;
                }

                String decodedPath = URLDecoder.decode(pathOnly, "UTF-8");
                while (decodedPath.startsWith("/")) {
                    decodedPath = decodedPath.substring(1);
                }
                if (decodedPath.isEmpty()) {
                    decodedPath = "index.html";
                }
                if (decodedPath.contains("..") || decodedPath.contains("\\\\") || decodedPath.indexOf('\\0') >= 0) {
                    sendResponse(out, "403 Forbidden", "text/plain", new byte[0]);
                    return;
                }

                byte[] fileBytes = readAssetBytes("public/" + decodedPath);
                String contentType = guessContentType(decodedPath);
                if (fileBytes == null) {
                    fileBytes = readAssetBytes("public/index.html");
                    contentType = "text/html; charset=utf-8";
                }
                if (fileBytes == null) {
                    sendResponse(out, "404 Not Found", "text/plain", "Not Found".getBytes(StandardCharsets.UTF_8));
                    return;
                }

                if ("HEAD".equals(method)) {
                    sendHeadersOnly(out, "200 OK", contentType, fileBytes.length);
                } else {
                    sendResponse(out, "200 OK", contentType, fileBytes);
                }
            } catch (Exception ignored) {
                // ignore broken client sockets
            }
        }

        private byte[] readAssetBytes(String assetPath) {
            try (InputStream is = assets.open(assetPath);
                 ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[8192];
                int n;
                while ((n = is.read(buffer)) != -1) {
                    bos.write(buffer, 0, n);
                }
                return bos.toByteArray();
            } catch (IOException e) {
                return null;
            }
        }

        private String guessContentType(String path) {
            String lower = path.toLowerCase(Locale.US);
            if (lower.endsWith(".html")) return "text/html; charset=utf-8";
            if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "application/javascript; charset=utf-8";
            if (lower.endsWith(".css")) return "text/css; charset=utf-8";
            if (lower.endsWith(".json") || lower.endsWith(".webmanifest")) return "application/json; charset=utf-8";
            if (lower.endsWith(".svg")) return "image/svg+xml";
            if (lower.endsWith(".png")) return "image/png";
            if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
            if (lower.endsWith(".webp")) return "image/webp";
            if (lower.endsWith(".ico")) return "image/x-icon";
            if (lower.endsWith(".woff2")) return "font/woff2";
            if (lower.endsWith(".woff")) return "font/woff";
            return "application/octet-stream";
        }

        private void sendHeadersOnly(OutputStream out, String status, String contentType, int length) throws IOException {
            String headers = "HTTP/1.1 " + status + "\\r\\n"
                + "Content-Type: " + contentType + "\\r\\n"
                + "Content-Length: " + length + "\\r\\n"
                + "Cache-Control: no-store\\r\\n"
                + "Connection: close\\r\\n\\r\\n";
            out.write(headers.getBytes(StandardCharsets.US_ASCII));
            out.flush();
        }

        private void sendResponse(OutputStream out, String status, String contentType, byte[] body) throws IOException {
            sendHeadersOnly(out, status, contentType, body.length);
            if (body.length > 0) {
                out.write(body);
                out.flush();
            }
        }
    }
}
`;

  fs.writeFileSync(mainActivityPath, javaSource, 'utf8');
  console.log('✓ Configured MainActivity.java with loopback localhost Google Auth server & dark theme');
}

// 3. Copy VIBE icons into Android mipmap launcher directories
function copyLauncherIcons() {
  const icon512 = path.join(rootDir, 'public', 'pwa-512x512.png');
  const icon192 = path.join(rootDir, 'public', 'pwa-192x192.png');
  const sourceIcon = fs.existsSync(icon512) ? icon512 : icon192;
  if (!fs.existsSync(sourceIcon)) {
    console.warn('! No VIBE PNG icon found in public/, keeping default Capacitor launcher icon.');
    return;
  }

  const mipmapDirs = fs
    .readdirSync(resDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name.startsWith('mipmap-'))
    .map((d) => path.join(resDir, d.name));

  let copied = 0;
  for (const dir of mipmapDirs) {
    for (const targetName of ['ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png']) {
      const targetPath = path.join(dir, targetName);
      if (fs.existsSync(targetPath)) {
        fs.copyFileSync(sourceIcon, targetPath);
        copied++;
      }
    }
  }
  console.log(`✓ Installed VIBE launcher icon across ${copied} mipmap assets`);
}

// 4. Configure dark splash/theme colors in res/values/colors.xml and ic_launcher_background.xml
// Note: Capacitor 7 already ships res/values/ic_launcher_background.xml, so defining
// ic_launcher_background inside colors.xml causes a duplicate resource build error.
function patchColorsXml() {
  const valuesDir = path.join(resDir, 'values');
  fs.mkdirSync(valuesDir, { recursive: true });

  const colorsPath = path.join(valuesDir, 'colors.xml');
  const colorsXml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="colorPrimary">#0b0f19</color>
    <color name="colorPrimaryDark">#0b0f19</color>
    <color name="colorAccent">#3b82f6</color>
</resources>
`;
  fs.writeFileSync(colorsPath, colorsXml, 'utf8');

  const launcherBgPath = path.join(valuesDir, 'ic_launcher_background.xml');
  const launcherBgXml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#0b0f19</color>
</resources>
`;
  fs.writeFileSync(launcherBgPath, launcherBgXml, 'utf8');
  console.log('✓ Updated Android values/colors.xml and ic_launcher_background.xml (no duplicates)');
}

// 5. Patch android/app/build.gradle for CI versioning & optional release signing
function patchBuildGradle() {
  if (!fs.existsSync(buildGradlePath)) {
    throw new Error(`build.gradle not found at ${buildGradlePath}`);
  }
  let gradle = fs.readFileSync(buildGradlePath, 'utf8');

  // Dynamic CI versionCode & versionName
  const versionCode = Number.parseInt(process.env.VIBE_VERSION_CODE || process.env.GITHUB_RUN_NUMBER || '1', 10) || 1;
  const versionName = (process.env.VIBE_VERSION_NAME || '1.0.0').replace(/[^0-9A-Za-z._-]/g, '');

  gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`);
  gradle = gradle.replace(/versionName\s+"[^"]*"/, `versionName "${versionName}"`);

  // Inject optional env-var based release signing block (idempotent)
  if (!gradle.includes('VIBE_KEYSTORE_FILE')) {
    gradle = gradle.replace(
      /    buildTypes\s*\{\s*release\s*\{/,
      `    if (System.getenv("VIBE_KEYSTORE_FILE") != null) {
        signingConfigs {
            release {
                storeFile file(System.getenv("VIBE_KEYSTORE_FILE"))
                storePassword System.getenv("VIBE_KEYSTORE_PASSWORD")
                keyAlias System.getenv("VIBE_KEY_ALIAS")
                keyPassword System.getenv("VIBE_KEY_PASSWORD")
            }
        }
    }
    buildTypes {
        release {
            if (System.getenv("VIBE_KEYSTORE_FILE") != null) {
                signingConfig signingConfigs.release
            }`
    );
  }

  fs.writeFileSync(buildGradlePath, gradle, 'utf8');
  console.log(`✓ Configured android/app/build.gradle (v${versionName}, code ${versionCode})`);
}

patchManifest();
patchMainActivity();
copyLauncherIcons();
patchColorsXml();
patchBuildGradle();
console.log('✓ Android project configuration complete.');
