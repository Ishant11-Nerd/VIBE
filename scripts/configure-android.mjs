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

const CHEVRON_LAUNCHER_STYLES = [
  { id: 'chevron-classic', alias: 'LauncherChevronClassic', icon: 'ic_vibe_chevron_classic', isDefault: true },
  { id: 'chevron-neon', alias: 'LauncherChevronNeon', icon: 'ic_vibe_chevron_neon', isDefault: false },
  { id: 'chevron-gold', alias: 'LauncherChevronGold', icon: 'ic_vibe_chevron_gold', isDefault: false },
  { id: 'chevron-glass', alias: 'LauncherChevronGlass', icon: 'ic_vibe_chevron_glass', isDefault: false },
  { id: 'chevron-sunset', alias: 'LauncherChevronSunset', icon: 'ic_vibe_chevron_sunset', isDefault: false },
  { id: 'chevron-emerald', alias: 'LauncherChevronEmerald', icon: 'ic_vibe_chevron_emerald', isDefault: false },
  { id: 'chevron-rose', alias: 'LauncherChevronRose', icon: 'ic_vibe_chevron_rose', isDefault: false },
  { id: 'chevron-ocean', alias: 'LauncherChevronOcean', icon: 'ic_vibe_chevron_ocean', isDefault: false },
  { id: 'chevron-swiss', alias: 'LauncherChevronSwiss', icon: 'ic_vibe_chevron_swiss', isDefault: false },
  { id: 'chevron-aurora', alias: 'LauncherChevronAurora', icon: 'ic_vibe_chevron_aurora', isDefault: false },
  { id: 'chevron-retro', alias: 'LauncherChevronRetro', icon: 'ic_vibe_chevron_retro', isDefault: false },
  { id: 'chevron-blueprint', alias: 'LauncherChevronBlueprint', icon: 'ic_vibe_chevron_blueprint', isDefault: false },
  { id: 'chevron-clay', alias: 'LauncherChevronClay', icon: 'ic_vibe_chevron_clay', isDefault: false },
  { id: 'chevron-prism', alias: 'LauncherChevronPrism', icon: 'ic_vibe_chevron_prism', isDefault: false },
  { id: 'chevron-ink', alias: 'LauncherChevronInk', icon: 'ic_vibe_chevron_ink', isDefault: false },
];

// 1. Patch AndroidManifest.xml with permissions, keyboard resize, auth deep-link & 15 dynamic Chevron launcher aliases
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

  // Register com.vibe.messaging://auth-callback deep link on MainActivity so Chrome always returns cleanly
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

  // Move MAIN/LAUNCHER intent-filter into 15 selectable <activity-alias> entries for live homescreen icon switching
  if (!xml.includes('LauncherChevronClassic')) {
    xml = xml.replace(
      /\s*<intent-filter>\s*<action android:name="android\.intent\.action\.MAIN"\s*\/>\s*<category android:name="android\.intent\.category\.LAUNCHER"\s*\/>\s*<\/intent-filter>/,
      ''
    );

    const aliasBlocks = CHEVRON_LAUNCHER_STYLES.map(
      (s) => `
        <activity-alias
            android:name=".${s.alias}"
            android:enabled="${s.isDefault ? 'true' : 'false'}"
            android:exported="true"
            android:icon="@mipmap/${s.icon}"
            android:roundIcon="@mipmap/${s.icon}"
            android:label="@string/title_activity_main"
            android:targetActivity=".MainActivity">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity-alias>`
    ).join('\n');

    xml = xml.replace('</activity>', `</activity>\n${aliasBlocks}`);
  }

  fs.writeFileSync(manifestPath, xml, 'utf8');
  console.log('✓ Patched AndroidManifest.xml permissions, auth deep-link & 15 Chevron launcher aliases');
}

// 2. Patch MainActivity.java for VIBE dark bars, Google Auth bridge, native notifications,
//    live homescreen icon switching, and instant onStop/onStart Firestore presence sync.
function patchMainActivity() {
  const javaDir = path.join(mainDir, 'java', 'com', 'vibe', 'messaging');
  const mainActivityPath = path.join(javaDir, 'MainActivity.java');
  fs.mkdirSync(javaDir, { recursive: true });

  const aliasMapInit = CHEVRON_LAUNCHER_STYLES.map(
    (s) => `        LAUNCHER_ALIASES.put("${s.id}", "com.vibe.messaging.${s.alias}");`
  ).join('\n');

  const javaSource = `package com.vibe.messaging;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ComponentName;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import androidx.core.view.WindowCompat;
import com.getcapacitor.BridgeActivity;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

public class MainActivity extends BridgeActivity {
    private static final String PRE_AUTH_ORIGIN =
        "https://ais-pre-tuqr5hqnvom5i6pxbuqhyc-729027538399.asia-southeast1.run.app";
    private static final String DEV_AUTH_ORIGIN =
        "https://ais-dev-tuqr5hqnvom5i6pxbuqhyc-729027538399.asia-southeast1.run.app";

    private static final int REQ_POST_NOTIFICATIONS = 9001;
    private static final String PREFS_NAME = "vibe_android_prefs";
    private static final String KEY_NOTIF_ASKED = "notif_permission_asked";
    private static final String KEY_ACTIVE_LOGO = "active_chevron_logo_id";
    private static final String DEFAULT_LOGO_ID = "chevron-classic";
    private static final String CHANNEL_MESSAGES = "vibe_messages";
    private static final String CHANNEL_UPDATES = "vibe_updates";

    private static final Map<String, String> LAUNCHER_ALIASES = new LinkedHashMap<>();
    static {
${aliasMapInit}
    }

    private final Object authLock = new Object();
    private String pendingAuthFragment = null;
    private final AtomicInteger notificationIdSeq = new AtomicInteger(1000);

    private volatile String presenceProjectId = null;
    private volatile String presenceDatabaseId = null;
    private volatile String presenceUid = null;
    private volatile String presenceIdToken = null;

    private final class VibeAndroidBridge {
        @JavascriptInterface
        public void startGoogleAuth(final String state, final String preferredOrigin) {
            final String safeState = state != null ? state.replaceAll("[^a-zA-Z0-9_-]", "") : "";
            new Thread(() -> {
                String origin = resolveLiveAuthOrigin(preferredOrigin);
                String authUrl = origin + "/?vibe_apk_auth=1&state=" + Uri.encode(safeState);
                runOnUiThread(() -> openExternalBrowser(authUrl));
            }, "VibeAuthOriginProbe").start();
        }

        @JavascriptInterface
        public void openAuthUrl(final String url) {
            if (url == null || !url.startsWith("https://")) {
                return;
            }
            runOnUiThread(() -> openExternalBrowser(url));
        }

        @JavascriptInterface
        public String consumePendingAuthFragment() {
            synchronized (authLock) {
                String value = pendingAuthFragment;
                pendingAuthFragment = null;
                return value != null ? value : "";
            }
        }

        @JavascriptInterface
        public String getNotificationPermissionStatus() {
            return resolveNotificationPermissionStatus();
        }

        @JavascriptInterface
        public void requestNotificationPermission() {
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    if (ContextCompat.checkSelfPermission(
                            MainActivity.this,
                            Manifest.permission.POST_NOTIFICATIONS
                        ) == PackageManager.PERMISSION_GRANTED) {
                        dispatchNotificationPermissionEvent("granted");
                        return;
                    }
                    SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
                    prefs.edit().putBoolean(KEY_NOTIF_ASKED, true).apply();
                    ActivityCompat.requestPermissions(
                        MainActivity.this,
                        new String[] { Manifest.permission.POST_NOTIFICATIONS },
                        REQ_POST_NOTIFICATIONS
                    );
                } else {
                    boolean enabled = NotificationManagerCompat.from(MainActivity.this).areNotificationsEnabled();
                    dispatchNotificationPermissionEvent(enabled ? "granted" : "denied");
                }
            });
        }

        @JavascriptInterface
        public void showLocalNotification(final String title, final String body, final String channelType) {
            runOnUiThread(() -> postNativeNotification(title, body, channelType));
        }

        @JavascriptInterface
        public boolean setAppLauncherIcon(final String logoId) {
            return switchLauncherIcon(logoId);
        }

        @JavascriptInterface
        public String getAppLauncherIcon() {
            SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
            String saved = prefs.getString(KEY_ACTIVE_LOGO, DEFAULT_LOGO_ID);
            return LAUNCHER_ALIASES.containsKey(saved) ? saved : DEFAULT_LOGO_ID;
        }

        @JavascriptInterface
        public void setPresenceCredentials(
            final String projectId,
            final String databaseId,
            final String uid,
            final String idToken
        ) {
            presenceProjectId = sanitizeField(projectId);
            presenceDatabaseId = sanitizeField(databaseId);
            presenceUid = sanitizeField(uid);
            presenceIdToken = idToken != null ? idToken.trim() : null;
        }

        @JavascriptInterface
        public void clearPresenceCredentials() {
            presenceProjectId = null;
            presenceDatabaseId = null;
            presenceUid = null;
            presenceIdToken = null;
        }
    }

    private static String sanitizeField(final String raw) {
        if (raw == null) return null;
        String clean = raw.replaceAll("[^a-zA-Z0-9._()\\-]", "");
        return clean.isEmpty() ? null : clean;
    }

    private boolean switchLauncherIcon(final String rawLogoId) {
        final String targetId = (rawLogoId != null && LAUNCHER_ALIASES.containsKey(rawLogoId))
            ? rawLogoId
            : DEFAULT_LOGO_ID;
        final String targetAlias = LAUNCHER_ALIASES.get(targetId);
        if (targetAlias == null) {
            return false;
        }
        try {
            PackageManager pm = getApplicationContext().getPackageManager();
            String pkg = getApplicationContext().getPackageName();

            // Enable the newly selected alias FIRST so the launcher never loses the app icon
            pm.setComponentEnabledSetting(
                new ComponentName(pkg, targetAlias),
                PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
                PackageManager.DONT_KILL_APP
            );

            for (Map.Entry<String, String> entry : LAUNCHER_ALIASES.entrySet()) {
                if (!entry.getKey().equals(targetId)) {
                    pm.setComponentEnabledSetting(
                        new ComponentName(pkg, entry.getValue()),
                        PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                        PackageManager.DONT_KILL_APP
                    );
                }
            }

            SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
            prefs.edit().putString(KEY_ACTIVE_LOGO, targetId).apply();
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }

    private void sendNativePresenceSync(final boolean isOnline) {
        final String projectId = presenceProjectId;
        final String databaseId = presenceDatabaseId;
        final String uid = presenceUid;
        final String token = presenceIdToken;
        if (projectId == null || databaseId == null || uid == null || token == null || token.isEmpty()) {
            return;
        }

        new Thread(() -> {
            HttpURLConnection conn = null;
            try {
                String endpoint =
                    "https://firestore.googleapis.com/v1/projects/"
                        + Uri.encode(projectId)
                        + "/databases/"
                        + Uri.encode(databaseId)
                        + "/documents:commit";
                String docName =
                    "projects/" + projectId + "/databases/" + databaseId + "/documents/users/" + uid;
                String jsonBody =
                    "{\\"writes\\":[{\\"update\\":{\\"name\\":\\""
                        + docName
                        + "\\",\\"fields\\":{\\"isOnline\\":{\\"booleanValue\\":"
                        + (isOnline ? "true" : "false")
                        + "}}},\\"updateMask\\":{\\"fieldPaths\\":[\\"isOnline\\"]},"
                        + "\\"updateTransforms\\":["
                        + "{\\"fieldPath\\":\\"lastSeen\\",\\"setToServerValue\\":\\"REQUEST_TIME\\"},"
                        + "{\\"fieldPath\\":\\"updatedAt\\",\\"setToServerValue\\":\\"REQUEST_TIME\\"}"
                        + "]}]}";

                URL url = new URL(endpoint);
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("POST");
                conn.setConnectTimeout(3000);
                conn.setReadTimeout(3000);
                conn.setDoOutput(true);
                conn.setRequestProperty("Authorization", "Bearer " + token);
                conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8");

                byte[] payload = jsonBody.getBytes(StandardCharsets.UTF_8);
                conn.setFixedLengthStreamingMode(payload.length);
                try (OutputStream os = conn.getOutputStream()) {
                    os.write(payload);
                    os.flush();
                }
                conn.getResponseCode();
            } catch (Exception ignored) {
                // Best-effort instant presence commit
            } finally {
                if (conn != null) {
                    conn.disconnect();
                }
            }
        }, "VibeNativePresenceSync").start();
    }

    private void dispatchLifecycleEvent(final String state) {
        if (getBridge() == null || getBridge().getWebView() == null) {
            return;
        }
        final String safeState = "active".equals(state) ? "active" : "background";
        final String js = "window.dispatchEvent(new CustomEvent('vibe-app-lifecycle', { detail: '" + safeState + "' }));";
        runOnUiThread(() -> {
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().evaluateJavascript(js, null);
            }
        });
    }

    private String resolveNotificationPermissionStatus() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(
                    this,
                    Manifest.permission.POST_NOTIFICATIONS
                ) == PackageManager.PERMISSION_GRANTED) {
                return "granted";
            }
            SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
            boolean askedBefore = prefs.getBoolean(KEY_NOTIF_ASKED, false);
            if (askedBefore && !ActivityCompat.shouldShowRequestPermissionRationale(
                    this,
                    Manifest.permission.POST_NOTIFICATIONS
                )) {
                return "denied";
            }
            return "default";
        }
        return NotificationManagerCompat.from(this).areNotificationsEnabled() ? "granted" : "denied";
    }

    private void ensureNotificationChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return;
        }
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager == null) {
            return;
        }

        NotificationChannel msgChannel = new NotificationChannel(
            CHANNEL_MESSAGES,
            "Messages",
            NotificationManager.IMPORTANCE_HIGH
        );
        msgChannel.setDescription("New chat messages and friend requests on VIBE");
        msgChannel.enableVibration(true);
        manager.createNotificationChannel(msgChannel);

        NotificationChannel updateChannel = new NotificationChannel(
            CHANNEL_UPDATES,
            "Friend Updates",
            NotificationManager.IMPORTANCE_HIGH
        );
        updateChannel.setDescription("Daily updates and stories shared by friends");
        updateChannel.enableVibration(true);
        manager.createNotificationChannel(updateChannel);
    }

    private void postNativeNotification(final String title, final String body, final String channelType) {
        if (!"granted".equals(resolveNotificationPermissionStatus())) {
            return;
        }
        ensureNotificationChannels();

        final String safeTitle = (title != null && !title.trim().isEmpty()) ? title.trim() : "VIBE";
        final String safeBody = (body != null && !body.trim().isEmpty()) ? body.trim() : "New activity on VIBE";
        final String channelId = "update".equals(channelType) ? CHANNEL_UPDATES : CHANNEL_MESSAGES;

        Intent launchIntent = getPackageManager().getLaunchIntentForPackage(getPackageName());
        if (launchIntent == null) {
            launchIntent = new Intent(this, MainActivity.class);
        }
        launchIntent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            pendingFlags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent contentIntent = PendingIntent.getActivity(this, 0, launchIntent, pendingFlags);

        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, channelId)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(safeTitle)
            .setContentText(safeBody)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(safeBody))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            .setAutoCancel(true)
            .setContentIntent(contentIntent);

        try {
            NotificationManagerCompat.from(this).notify(notificationIdSeq.incrementAndGet(), builder.build());
        } catch (SecurityException ignored) {
            // Permission revoked concurrently
        }
    }

    private void dispatchNotificationPermissionEvent(final String status) {
        if (getBridge() == null || getBridge().getWebView() == null) {
            return;
        }
        final String safeStatus = "granted".equals(status) ? "granted" : "denied";
        final String js = "window.dispatchEvent(new CustomEvent('vibe-notif-perm', { detail: '" + safeStatus + "' }));";
        runOnUiThread(() -> {
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().evaluateJavascript(js, null);
            }
        });
    }

    private String resolveLiveAuthOrigin(final String preferredOrigin) {
        if (preferredOrigin != null && preferredOrigin.startsWith("https://")) {
            String trimmed = preferredOrigin.replaceAll("/+$", "");
            if (isOriginReachable(trimmed)) {
                return trimmed;
            }
        }
        if (isOriginReachable(PRE_AUTH_ORIGIN)) {
            return PRE_AUTH_ORIGIN;
        }
        return DEV_AUTH_ORIGIN;
    }

    private boolean isOriginReachable(final String origin) {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(origin + "/");
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("HEAD");
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(2500);
            conn.setReadTimeout(2500);
            int code = conn.getResponseCode();
            return code >= 200 && code < 400;
        } catch (Exception ignored) {
            return false;
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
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

        ensureNotificationChannels();

        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView webView = getBridge().getWebView();
            webView.setBackgroundColor(Color.parseColor("#0b0f19"));
            webView.addJavascriptInterface(new VibeAndroidBridge(), "VibeAndroidBridge");
        }

        captureAuthIntent(getIntent());
    }

    @Override
    public void onStart() {
        super.onStart();
        sendNativePresenceSync(true);
        dispatchLifecycleEvent("active");
    }

    @Override
    public void onStop() {
        sendNativePresenceSync(false);
        dispatchLifecycleEvent("background");
        super.onStop();
    }

    @Override
    public void onDestroy() {
        sendNativePresenceSync(false);
        super.onDestroy();
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_POST_NOTIFICATIONS) {
            boolean granted = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            dispatchNotificationPermissionEvent(granted ? "granted" : "denied");
        }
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

    private boolean hasPendingAuthFragment() {
        synchronized (authLock) {
            return pendingAuthFragment != null && !pendingAuthFragment.isEmpty();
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
                synchronized (authLock) {
                    pendingAuthFragment = fragment;
                }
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
}
`;

  fs.writeFileSync(mainActivityPath, javaSource, 'utf8');
  console.log('✓ Configured MainActivity.java with dynamic Chevron icons, instant presence & notifications');
}

// 3. Copy VIBE default icon + all 15 Chevron art-style launcher icons into Android mipmap directories
function copyLauncherIcons() {
  const icon512 = path.join(rootDir, 'public', 'pwa-512x512.png');
  const icon192 = path.join(rootDir, 'public', 'pwa-192x192.png');
  const sourceIcon = fs.existsSync(icon512) ? icon512 : icon192;

  const mipmapDirs = fs
    .readdirSync(resDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name.startsWith('mipmap-'))
    .map((d) => path.join(resDir, d.name));

  let copied = 0;
  if (fs.existsSync(sourceIcon)) {
    for (const dir of mipmapDirs) {
      for (const targetName of ['ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png']) {
        const targetPath = path.join(dir, targetName);
        if (fs.existsSync(targetPath)) {
          fs.copyFileSync(sourceIcon, targetPath);
          copied++;
        }
      }
    }
  }

  // Install all 15 dynamic Chevron art-style icons into res/mipmap-xxxhdpi/
  const chevronIconsDir = path.join(rootDir, 'scripts', 'android-icons');
  const xxxhdpiDir = path.join(resDir, 'mipmap-xxxhdpi');
  fs.mkdirSync(xxxhdpiDir, { recursive: true });
  let styleCopied = 0;
  for (const style of CHEVRON_LAUNCHER_STYLES) {
    const src = path.join(chevronIconsDir, `${style.icon}.png`);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(xxxhdpiDir, `${style.icon}.png`));
      styleCopied++;
    } else if (fs.existsSync(sourceIcon)) {
      fs.copyFileSync(sourceIcon, path.join(xxxhdpiDir, `${style.icon}.png`));
      styleCopied++;
    }
  }

  console.log(`✓ Installed default launcher icon (${copied} mipmaps) + ${styleCopied} dynamic Chevron styles`);
}

// 4. Configure dark splash/theme colors in res/values/colors.xml and ic_launcher_background.xml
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
    <color name="ic_launcher_background">#18181b</color>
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

  const versionCode = Number.parseInt(process.env.VIBE_VERSION_CODE || process.env.GITHUB_RUN_NUMBER || '1', 10) || 1;
  const versionName = (process.env.VIBE_VERSION_NAME || '1.0.0').replace(/[^0-9A-Za-z._-]/g, '');

  gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`);
  gradle = gradle.replace(/versionName\s+"[^"]*"/, `versionName "${versionName}"`);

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
