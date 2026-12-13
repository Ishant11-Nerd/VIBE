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

// 2. Patch MainActivity.java for VIBE dark bars, Google Auth bridge & native Android notifications
// Note: Capacitor 7's built-in BridgeWebChromeClient already handles WebRTC camera/mic
// permission prompts and <input type="file"> pickers natively.
function patchMainActivity() {
  const javaDir = path.join(mainDir, 'java', 'com', 'vibe', 'messaging');
  const mainActivityPath = path.join(javaDir, 'MainActivity.java');
  fs.mkdirSync(javaDir, { recursive: true });

  const javaSource = `package com.vibe.messaging;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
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
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.atomic.AtomicInteger;

public class MainActivity extends BridgeActivity {
    private static final String PRE_AUTH_ORIGIN =
        "https://ais-pre-tuqr5hqnvom5i6pxbuqhyc-729027538399.asia-southeast1.run.app";
    private static final String DEV_AUTH_ORIGIN =
        "https://ais-dev-tuqr5hqnvom5i6pxbuqhyc-729027538399.asia-southeast1.run.app";

    private static final int REQ_POST_NOTIFICATIONS = 9001;
    private static final String PREFS_NAME = "vibe_android_prefs";
    private static final String KEY_NOTIF_ASKED = "notif_permission_asked";
    private static final String CHANNEL_MESSAGES = "vibe_messages";
    private static final String CHANNEL_UPDATES = "vibe_updates";

    private final Object authLock = new Object();
    private String pendingAuthFragment = null;
    private final AtomicInteger notificationIdSeq = new AtomicInteger(1000);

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

        Intent launchIntent = new Intent(this, MainActivity.class);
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
  console.log('✓ Configured MainActivity.java with Google Auth bridge, native notifications & dark theme');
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
