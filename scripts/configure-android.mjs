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

// 1. Patch AndroidManifest.xml with permissions, full-screen call intent, predictive back,
//    keyboard resize, auth deep-link & 15 dynamic Chevron launcher aliases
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
    '<uses-permission android:name="android.permission.USE_FULL_SCREEN_INTENT" />',
    '<uses-permission android:name="android.permission.WAKE_LOCK" />',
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

  // Enable Android 13+/14+ predictive back gestures cleanly
  if (!xml.includes('android:enableOnBackInvokedCallback=')) {
    xml = xml.replace(
      '<application',
      '<application\n        android:enableOnBackInvokedCallback="true"'
    );
  }

  // Ensure keyboard resizes the WebView cleanly so chat composer sits above keyboard
  if (!xml.includes('android:windowSoftInputMode=')) {
    xml = xml.replace(
      /<activity([^>]*android:name="[^"]*MainActivity"[^>]*)>/,
      '<activity$1\n            android:windowSoftInputMode="adjustResize"\n            android:showWhenLocked="true"\n            android:turnScreenOn="true">'
    );
  }

  // Register com.vibe.messaging://auth-callback and com.vibe.messaging://invite deep links on MainActivity
  if (!xml.includes('android:host="auth-callback"')) {
    const deepLinkFilter = `            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="com.vibe.messaging" android:host="auth-callback" />
            </intent-filter>
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="com.vibe.messaging" android:host="invite" />
            </intent-filter>
        </activity>`;
    xml = xml.replace('</activity>', deepLinkFilter);
  } else if (!xml.includes('android:host="invite"')) {
    const inviteFilter = `            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="com.vibe.messaging" android:host="invite" />
            </intent-filter>
        </activity>`;
    xml = xml.replace('</activity>', inviteFilter);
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
  console.log('✓ Patched AndroidManifest.xml permissions, call intents, predictive back & 15 Chevron launcher aliases');
}

// 2. Patch MainActivity.java with:
//    - Native AndroidX Credential Manager Google Sign-In (zero browser 404 redirects!)
//    - Safe validated optional web-auth fallback (never opens a 404 URL)
//    - High-priority Incoming Call notifications with Accept/Decline actions & caller avatar
//    - Predictive Android back button / swipe gesture bridge
//    - Dynamic status/navigation bar color sync
//    - 15 live Chevron homescreen icons & instant onStop/onStart presence sync
function patchMainActivity() {
  const javaDir = path.join(mainDir, 'java', 'com', 'vibe', 'messaging');
  const mainActivityPath = path.join(javaDir, 'MainActivity.java');
  fs.mkdirSync(javaDir, { recursive: true });

  const aliasMapInit = CHEVRON_LAUNCHER_STYLES.map(
    (s) => `        LAUNCHER_ALIASES.put("${s.id}", "com.vibe.messaging.${s.alias}");`
  ).join('\n');

  const javaSource = `package com.vibe.messaging;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ComponentName;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.content.pm.SigningInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.annotation.NonNull;
import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialException;
import androidx.credentials.exceptions.NoCredentialException;
import com.getcapacitor.BridgeActivity;
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private static final int REQ_POST_NOTIFICATIONS = 9001;
    private static final int CALL_NOTIFICATION_ID = 77001;
    private static final String PREFS_NAME = "vibe_android_prefs";
    private static final String KEY_NOTIF_ASKED = "notif_permission_asked";
    private static final String KEY_ACTIVE_LOGO = "active_chevron_logo_id";
    private static final String DEFAULT_LOGO_ID = "chevron-classic";
    private static final String CHANNEL_MESSAGES = "vibe_messages";
    private static final String CHANNEL_UPDATES = "vibe_updates";
    private static final String CHANNEL_CALLS = "vibe_calls";
    private static final String EXTRA_CALL_ID = "vibe_call_id";
    private static final String EXTRA_CALL_ACTION = "vibe_call_action";

    private static final Map<String, String> LAUNCHER_ALIASES = new LinkedHashMap<>();
    static {
${aliasMapInit}
    }

    private final Object authLock = new Object();
    private String pendingAuthFragment = null;
    private String pendingGoogleResultJson = null;

    private final Object callActionLock = new Object();
    private String pendingCallActionJson = null;

    private final Object inviteLock = new Object();
    private String pendingInviteUsername = null;

    private final AtomicInteger notificationIdSeq = new AtomicInteger(1000);
    private final ExecutorService ioExecutor = Executors.newCachedThreadPool();

    private volatile String presenceProjectId = null;
    private volatile String presenceDatabaseId = null;
    private volatile String presenceUid = null;
    private volatile String presenceIdToken = null;

    private OnBackPressedCallback vibeBackCallback;

    private final class VibeAndroidBridge {
        /**
         * Primary Android Google Sign-In using AndroidX Credential Manager.
         * Authenticates natively inside the OS Google Account Picker and returns a verified idToken
         * straight to Firebase Auth without launching Chrome or risking 404 redirects.
         */
        @JavascriptInterface
        public void startNativeGoogleSignIn(final String webClientId, final String preferredWebOrigin, final String state) {
            final String safeClientId = webClientId != null ? webClientId.trim() : "";
            final String safeState = state != null ? state.replaceAll("[^a-zA-Z0-9_-]", "") : "";

            if (safeClientId.isEmpty()) {
                deliverGoogleResult(null, "config_error", "Google Web Client ID is missing from app configuration.");
                return;
            }

            runOnUiThread(() -> {
                try {
                    CredentialManager credentialManager = CredentialManager.create(MainActivity.this);
                    // Do NOT pass an unhashed raw nonce here: Firebase JS GoogleAuthProvider.credential(idToken)
                    // does not take a rawNonce and can reject tokens carrying an unexpected nonce claim.
                    GetSignInWithGoogleOption googleSignInOption =
                        new GetSignInWithGoogleOption.Builder(safeClientId).build();
                    GetCredentialRequest request = new GetCredentialRequest.Builder()
                        .addCredentialOption(googleSignInOption)
                        .build();

                    credentialManager.getCredentialAsync(
                        MainActivity.this,
                        request,
                        new CancellationSignal(),
                        ioExecutor,
                        new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                            @Override
                            public void onResult(GetCredentialResponse result) {
                                Credential credential = result.getCredential();
                                if (credential instanceof CustomCredential
                                    && GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(credential.getType())) {
                                    try {
                                        GoogleIdTokenCredential googleCred =
                                            GoogleIdTokenCredential.createFrom(credential.getData());
                                        String idToken = googleCred.getIdToken();
                                        if (idToken != null && !idToken.isEmpty()) {
                                            deliverGoogleResult(idToken, null, null);
                                        } else {
                                            deliverGoogleResult(null, "empty_token", "Google did not return an ID token. Please try again.");
                                        }
                                    } catch (Exception e) {
                                        deliverGoogleResult(null, "parse_error", "Could not read Google sign-in token. Please try again.");
                                    }
                                } else {
                                    deliverGoogleResult(null, "unsupported_credential", "Unexpected Google credential type returned.");
                                }
                            }

                            @Override
                            public void onError(@NonNull GetCredentialException e) {
                                final String rawMsg = e.getMessage() != null ? e.getMessage().trim() : "";
                                final String lowerMsg = rawMsg.toLowerCase();

                                // IMPORTANT: Google Play Services often wraps OAuth / SHA-1 / reauth rejections
                                // (e.g. "[16] Account reauth failed", "28444", "Caller is not authorized",
                                // "Caller has been temporarily blocked", "10:") inside GetCredentialCancellationException.
                                // Check for real configuration, network, and Play Services failures FIRST so they
                                // are never falsely displayed as "Google sign-in was cancelled".
                                final boolean isConfigError =
                                    lowerMsg.contains("28444")
                                    || lowerMsg.contains("developer console is not set up")
                                    || lowerMsg.contains("developer_error")
                                    || lowerMsg.contains("10:")
                                    || lowerMsg.contains("[16]")
                                    || lowerMsg.contains("16:")
                                    || lowerMsg.contains("reauth failed")
                                    || lowerMsg.contains("caller is not authorized")
                                    || lowerMsg.contains("caller has been temporarily blocked")
                                    || lowerMsg.contains("not authorized")
                                    || lowerMsg.contains("sha-1")
                                    || lowerMsg.contains("sha1")
                                    || lowerMsg.contains("invalid_client")
                                    || lowerMsg.contains("misconfigured");

                                final boolean isNetworkError =
                                    lowerMsg.contains("network")
                                    || lowerMsg.contains("offline")
                                    || lowerMsg.contains("timeout")
                                    || lowerMsg.contains("timed out")
                                    || lowerMsg.contains("unable to resolve")
                                    || lowerMsg.contains("connection");

                                final boolean isPlayServicesError =
                                    lowerMsg.contains("play services")
                                    || lowerMsg.contains("gms")
                                    || lowerMsg.contains("provider");

                                // Only treat as genuine user cancellation if no config/network/Play Services error marker is present
                                if (e instanceof GetCredentialCancellationException
                                    && !isConfigError
                                    && !isNetworkError
                                    && !isPlayServicesError) {
                                    deliverGoogleResult(null, "cancelled", "Google sign-in was cancelled.");
                                    return;
                                }

                                // Optional verified web-auth fallback ONLY if an explicitly configured
                                // custom HTTPS origin responds with HTTP 200 HTML (never opens a 404 page)
                                if (!isNetworkError
                                    && preferredWebOrigin != null
                                    && preferredWebOrigin.startsWith("https://")) {
                                    String trimmed = preferredWebOrigin.replaceAll("/+$", "");
                                    if (isVerifiedVibeAuthOrigin(trimmed)) {
                                        String authUrl = trimmed + "/?vibe_apk_auth=1&state=" + Uri.encode(safeState);
                                        runOnUiThread(() -> openExternalBrowser(authUrl));
                                        deliverGoogleResult(null, "fallback_browser", "Continuing Google sign-in in your browser...");
                                        return;
                                    }
                                }

                                if (isConfigError) {
                                    String detail = rawMsg.isEmpty() ? "" : " [" + rawMsg.substring(0, Math.min(rawMsg.length(), 120)) + "]";
                                    deliverGoogleResult(
                                        null,
                                        "sha1_not_configured",
                                        "Google Sign-In was rejected by Google Play Services for this APK certificate. Add Android app com.vibe.messaging with this APK's SHA-1 & SHA-256 fingerprints in Firebase Console > Project Settings > Your apps." + detail
                                    );
                                } else if (isNetworkError) {
                                    deliverGoogleResult(
                                        null,
                                        "network_error",
                                        "Network error during Google Sign-In. Check your internet connection and try again."
                                    );
                                } else if (e instanceof NoCredentialException) {
                                    deliverGoogleResult(
                                        null,
                                        "no_credential",
                                        "No eligible Google account was found on this device. Add a Google account in Android Settings and ensure Google Play Services is up to date."
                                    );
                                } else if (isPlayServicesError) {
                                    deliverGoogleResult(
                                        null,
                                        "play_services_error",
                                        "Google Play Services is unavailable or outdated on this device. Update Google Play Services and try again."
                                    );
                                } else {
                                    deliverGoogleResult(
                                        null,
                                        "auth_failed",
                                        rawMsg.isEmpty()
                                            ? "Google Sign-In failed. Check your internet connection and Google Play Services."
                                            : "Google Sign-In failed: " + rawMsg.substring(0, Math.min(rawMsg.length(), 160))
                                    );
                                }
                            }
                        }
                    );
                } catch (Exception ex) {
                    deliverGoogleResult(
                        null,
                        "bridge_error",
                        ex.getMessage() != null ? ex.getMessage() : "Could not launch Google Sign-In."
                    );
                }
            });
        }

        /**
         * Legacy signature preserved for compatibility; validates origin strictly so it never opens a 404 URL.
         */
        @JavascriptInterface
        public void startGoogleAuth(final String state, final String preferredOrigin) {
            final String safeState = state != null ? state.replaceAll("[^a-zA-Z0-9_-]", "") : "";
            ioExecutor.execute(() -> {
                if (preferredOrigin != null && preferredOrigin.startsWith("https://")) {
                    String trimmed = preferredOrigin.replaceAll("/+$", "");
                    if (isVerifiedVibeAuthOrigin(trimmed)) {
                        String authUrl = trimmed + "/?vibe_apk_auth=1&state=" + Uri.encode(safeState);
                        runOnUiThread(() -> openExternalBrowser(authUrl));
                        return;
                    }
                }
                deliverGoogleResult(
                    null,
                    "no_web_origin",
                    "Web auth fallback URL is not reachable. Please use native Google Sign-In."
                );
            });
        }

        @JavascriptInterface
        public String consumePendingGoogleResult() {
            synchronized (authLock) {
                String val = pendingGoogleResultJson;
                pendingGoogleResultJson = null;
                return val != null ? val : "";
            }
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
        public String consumePendingInviteUsername() {
            synchronized (inviteLock) {
                String value = pendingInviteUsername;
                pendingInviteUsername = null;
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
        public void showIncomingCallNotification(
            final String callId,
            final String callerName,
            final String callKind,
            final String callerPhotoUrl
        ) {
            if (callId == null || callId.trim().isEmpty()) return;
            ioExecutor.execute(() -> {
                Bitmap avatarBitmap = fetchAvatarBitmap(callerPhotoUrl);
                runOnUiThread(() -> postIncomingCallNotification(callId.trim(), callerName, callKind, avatarBitmap));
            });
        }

        @JavascriptInterface
        public void dismissIncomingCallNotification(final String callId) {
            runOnUiThread(() -> {
                try {
                    NotificationManagerCompat.from(MainActivity.this).cancel(CALL_NOTIFICATION_ID);
                } catch (Exception ignored) {
                    // ignore
                }
            });
        }

        @JavascriptInterface
        public String consumePendingCallAction() {
            synchronized (callActionLock) {
                String val = pendingCallActionJson;
                pendingCallActionJson = null;
                return val != null ? val : "";
            }
        }

        @JavascriptInterface
        public void setCanGoBack(final boolean canGoBack) {
            runOnUiThread(() -> {
                if (vibeBackCallback != null) {
                    vibeBackCallback.setEnabled(canGoBack);
                }
            });
        }

        @JavascriptInterface
        public void updateSystemBars(final String bgColorHex, final boolean lightIcons) {
            runOnUiThread(() -> applySystemBarAppearance(bgColorHex, lightIcons));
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

        @JavascriptInterface
        public String getApkSigningInfo() {
            return buildApkSigningInfoJson().toString();
        }
    }

    @SuppressWarnings("deprecation")
    private byte[] getInstalledApkCertBytes() {
        try {
            PackageManager pm = getApplicationContext().getPackageManager();
            String pkg = getApplicationContext().getPackageName();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                PackageInfo info = pm.getPackageInfo(pkg, PackageManager.GET_SIGNING_CERTIFICATES);
                SigningInfo signingInfo = info.signingInfo;
                if (signingInfo != null) {
                    Signature[] sigs = signingInfo.hasMultipleSigners()
                        ? signingInfo.getApkContentsSigners()
                        : signingInfo.getSigningCertificateHistory();
                    if (sigs != null && sigs.length > 0) {
                        return sigs[0].toByteArray();
                    }
                }
            } else {
                PackageInfo info = pm.getPackageInfo(pkg, PackageManager.GET_SIGNATURES);
                if (info.signatures != null && info.signatures.length > 0) {
                    return info.signatures[0].toByteArray();
                }
            }
        } catch (Exception ignored) {
            // Unable to inspect package signing certificate
        }
        return null;
    }

    private static String computeCertDigest(final byte[] certBytes, final String algorithm) {
        if (certBytes == null || certBytes.length == 0) return "";
        try {
            MessageDigest md = MessageDigest.getInstance(algorithm);
            byte[] digest = md.digest(certBytes);
            StringBuilder sb = new StringBuilder(digest.length * 3);
            for (int i = 0; i < digest.length; i++) {
                if (i > 0) sb.append(':');
                sb.append(String.format(Locale.US, "%02X", digest[i] & 0xFF));
            }
            return sb.toString();
        } catch (Exception ignored) {
            return "";
        }
    }

    private JSONObject buildApkSigningInfoJson() {
        JSONObject info = new JSONObject();
        try {
            String pkg = getApplicationContext().getPackageName();
            boolean isDebug = (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
            byte[] certBytes = getInstalledApkCertBytes();
            info.put("packageName", pkg);
            info.put("buildType", isDebug ? "debug" : "release");
            info.put("sha1", computeCertDigest(certBytes, "SHA-1"));
            info.put("sha256", computeCertDigest(certBytes, "SHA-256"));
        } catch (Exception ignored) {
            // ignore serialization failure
        }
        return info;
    }

    private void deliverGoogleResult(final String idToken, final String errorCode, final String errorMessage) {
        try {
            JSONObject obj = new JSONObject();
            if (idToken != null) obj.put("idToken", idToken);
            if (errorCode != null) obj.put("errorCode", errorCode);
            if (errorMessage != null) obj.put("errorMessage", errorMessage);
            if ("sha1_not_configured".equals(errorCode)) {
                JSONObject signing = buildApkSigningInfoJson();
                obj.put("packageName", signing.optString("packageName", ""));
                obj.put("buildType", signing.optString("buildType", ""));
                obj.put("sha1", signing.optString("sha1", ""));
                obj.put("sha256", signing.optString("sha256", ""));
            }
            String serialized = obj.toString();
            synchronized (authLock) {
                pendingGoogleResultJson = serialized;
            }
            dispatchJsEvent("vibe-native-google-result");
        } catch (Exception ignored) {
            // ignore serialization failure
        }
    }

    private void dispatchJsEvent(final String eventName) {
        if (getBridge() == null || getBridge().getWebView() == null) {
            return;
        }
        final String safeName = eventName.replaceAll("[^a-zA-Z0-9_-]", "");
        final String js = "window.dispatchEvent(new CustomEvent('" + safeName + "'));";
        runOnUiThread(() -> {
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().evaluateJavascript(js, null);
            }
        });
    }

    private void applySystemBarAppearance(final String bgColorHex, final boolean lightIcons) {
        try {
            int color = Color.parseColor(bgColorHex);
            getWindow().setStatusBarColor(color);
            getWindow().setNavigationBarColor(color);
            WindowInsetsControllerCompat controller =
                WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
            if (controller != null) {
                controller.setAppearanceLightStatusBars(lightIcons);
                controller.setAppearanceLightNavigationBars(lightIcons);
            }
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().setBackgroundColor(color);
            }
        } catch (Exception ignored) {
            // Ignore malformed color values
        }
    }

    private static String sanitizeField(final String raw) {
        if (raw == null) return null;
        String clean = raw.replaceAll("[^a-zA-Z0-9._()-]", "");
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

        ioExecutor.execute(() -> {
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
        });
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

        NotificationChannel callChannel = new NotificationChannel(
            CHANNEL_CALLS,
            "Incoming Calls",
            NotificationManager.IMPORTANCE_HIGH
        );
        callChannel.setDescription("Incoming voice and video calls on VIBE");
        callChannel.enableVibration(true);
        callChannel.setVibrationPattern(new long[] { 0, 500, 300, 500 });
        callChannel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        Uri ringtoneUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
        if (ringtoneUri != null) {
            AudioAttributes audioAttrs = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build();
            callChannel.setSound(ringtoneUri, audioAttrs);
        }
        manager.createNotificationChannel(callChannel);
    }

    private Bitmap fetchAvatarBitmap(final String photoUrl) {
        if (photoUrl == null || !photoUrl.startsWith("https://")) {
            return null;
        }
        HttpURLConnection conn = null;
        try {
            URL url = new URL(photoUrl);
            conn = (HttpURLConnection) url.openConnection();
            conn.setConnectTimeout(2500);
            conn.setReadTimeout(2500);
            conn.setInstanceFollowRedirects(true);
            if (conn.getResponseCode() == 200) {
                try (InputStream is = conn.getInputStream()) {
                    return BitmapFactory.decodeStream(is);
                }
            }
        } catch (Exception ignored) {
            return null;
        } finally {
            if (conn != null) conn.disconnect();
        }
        return null;
    }

    private void postIncomingCallNotification(
        final String callId,
        final String callerName,
        final String callKind,
        final Bitmap avatarBitmap
    ) {
        if (!"granted".equals(resolveNotificationPermissionStatus())) {
            return;
        }
        ensureNotificationChannels();

        final String safeCaller = (callerName != null && !callerName.trim().isEmpty()) ? callerName.trim() : "VIBE Caller";
        final boolean isVideo = "video".equalsIgnoreCase(callKind);
        final String subtitle = isVideo ? "Incoming video call on VIBE" : "Incoming voice call on VIBE";

        int pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            pendingFlags |= PendingIntent.FLAG_IMMUTABLE;
        }

        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
        openIntent.putExtra(EXTRA_CALL_ID, callId);
        openIntent.putExtra(EXTRA_CALL_ACTION, "open");
        PendingIntent fullScreenIntent = PendingIntent.getActivity(this, 7701, openIntent, pendingFlags);

        Intent acceptIntent = new Intent(this, MainActivity.class);
        acceptIntent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
        acceptIntent.putExtra(EXTRA_CALL_ID, callId);
        acceptIntent.putExtra(EXTRA_CALL_ACTION, "accept");
        PendingIntent acceptPending = PendingIntent.getActivity(this, 7702, acceptIntent, pendingFlags);

        Intent declineIntent = new Intent(this, MainActivity.class);
        declineIntent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
        declineIntent.putExtra(EXTRA_CALL_ID, callId);
        declineIntent.putExtra(EXTRA_CALL_ACTION, "decline");
        PendingIntent declinePending = PendingIntent.getActivity(this, 7703, declineIntent, pendingFlags);

        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CHANNEL_CALLS)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(safeCaller)
            .setContentText(subtitle)
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setAutoCancel(false)
            .setContentIntent(fullScreenIntent)
            .setFullScreenIntent(fullScreenIntent, true)
            .setVibrate(new long[] { 0, 500, 300, 500 })
            .addAction(0, "Decline", declinePending)
            .addAction(0, "Accept", acceptPending);

        if (avatarBitmap != null) {
            builder.setLargeIcon(avatarBitmap);
        }

        Notification notif = builder.build();
        notif.flags |= Notification.FLAG_INSISTENT;

        try {
            NotificationManagerCompat.from(this).notify(CALL_NOTIFICATION_ID, notif);
        } catch (SecurityException ignored) {
            // Permission revoked concurrently
        }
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

    private boolean isVerifiedVibeAuthOrigin(final String origin) {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(origin + "/?vibe_apk_auth=1");
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(2500);
            conn.setReadTimeout(2500);
            int code = conn.getResponseCode();
            String contentType = conn.getContentType();
            return code == 200 && contentType != null && contentType.toLowerCase().contains("text/html");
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

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                    | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
            );
        }

        // Default dark launch appearance; JS syncs live theme colors immediately on boot
        applySystemBarAppearance("#0b0f19", false);
        ensureNotificationChannels();

        // Register Android 13+/14+ predictive-back compatible callback (disabled on root home screen)
        vibeBackCallback = new OnBackPressedCallback(false) {
            @Override
            public void handleOnBackPressed() {
                dispatchJsEvent("vibe-android-back");
            }
        };
        getOnBackPressedDispatcher().addCallback(this, vibeBackCallback);

        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView webView = getBridge().getWebView();
            webView.addJavascriptInterface(new VibeAndroidBridge(), "VibeAndroidBridge");
        }

        captureAuthIntent(getIntent());
        captureCallIntent(getIntent());
        captureInviteIntent(getIntent());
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
        ioExecutor.shutdownNow();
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
            dispatchJsEvent("vibe-native-auth");
        }
        if (captureCallIntent(intent)) {
            dispatchJsEvent("vibe-native-call-action");
        }
        if (captureInviteIntent(intent)) {
            dispatchJsEvent("vibe-native-invite");
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        if (hasPendingAuthFragment()) {
            dispatchJsEvent("vibe-native-auth");
        }
        if (hasPendingGoogleResult()) {
            dispatchJsEvent("vibe-native-google-result");
        }
        if (hasPendingCallAction()) {
            dispatchJsEvent("vibe-native-call-action");
        }
        if (hasPendingInviteUsername()) {
            dispatchJsEvent("vibe-native-invite");
        }
    }

    private boolean hasPendingAuthFragment() {
        synchronized (authLock) {
            return pendingAuthFragment != null && !pendingAuthFragment.isEmpty();
        }
    }

    private boolean hasPendingGoogleResult() {
        synchronized (authLock) {
            return pendingGoogleResultJson != null && !pendingGoogleResultJson.isEmpty();
        }
    }

    private boolean hasPendingCallAction() {
        synchronized (callActionLock) {
            return pendingCallActionJson != null && !pendingCallActionJson.isEmpty();
        }
    }

    private boolean hasPendingInviteUsername() {
        synchronized (inviteLock) {
            return pendingInviteUsername != null && !pendingInviteUsername.isEmpty();
        }
    }

    private boolean captureInviteIntent(Intent intent) {
        if (intent == null) return false;
        Uri data = intent.getData();
        if (data == null) return false;
        String candidate = null;
        if ("com.vibe.messaging".equals(data.getScheme()) && "invite".equals(data.getHost())) {
            String path = data.getPath();
            if (path != null && path.length() > 1) {
                candidate = path.substring(1).split("/")[0];
            } else {
                candidate = data.getQueryParameter("u");
            }
        } else if ("https".equals(data.getScheme())) {
            candidate = data.getQueryParameter("invite");
        }
        if (candidate != null) {
            String clean = candidate.trim().toLowerCase().replaceAll("[^a-z0-9_]", "");
            if (clean.length() >= 3 && clean.length() <= 24) {
                synchronized (inviteLock) {
                    pendingInviteUsername = clean;
                }
                setIntent(new Intent());
                return true;
            }
        }
        return false;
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

    private boolean captureCallIntent(Intent intent) {
        if (intent == null) return false;
        String callId = intent.getStringExtra(EXTRA_CALL_ID);
        String action = intent.getStringExtra(EXTRA_CALL_ACTION);
        if (callId == null || callId.isEmpty() || action == null || action.isEmpty()) {
            return false;
        }
        try {
            NotificationManagerCompat.from(this).cancel(CALL_NOTIFICATION_ID);
        } catch (Exception ignored) {
            // ignore
        }
        try {
            JSONObject obj = new JSONObject();
            obj.put("callId", callId);
            obj.put("action", action);
            synchronized (callActionLock) {
                pendingCallActionJson = obj.toString();
            }
            intent.removeExtra(EXTRA_CALL_ID);
            intent.removeExtra(EXTRA_CALL_ACTION);
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }
}
`;

  fs.writeFileSync(mainActivityPath, javaSource, 'utf8');
  console.log('✓ Configured MainActivity.java with native Credential Manager Google Auth, call notifications, predictive back & dynamic icons');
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

// 5. Patch android/app/build.gradle for Credential Manager Google Sign-In, CI versioning & optional release signing
function patchBuildGradle() {
  if (!fs.existsSync(buildGradlePath)) {
    throw new Error(`build.gradle not found at ${buildGradlePath}`);
  }
  let gradle = fs.readFileSync(buildGradlePath, 'utf8');

  const parsedCode = Number.parseInt(
    process.env.VIBE_VERSION_CODE || process.env.GITHUB_RUN_NUMBER || '2',
    10
  );
  const versionCode = Number.isFinite(parsedCode) && parsedCode >= 2 ? parsedCode : 2;
  const versionName = (process.env.VIBE_VERSION_NAME || '1.1.0').replace(/[^0-9A-Za-z._-]/g, '');

  gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`);
  gradle = gradle.replace(/versionName\s+"[^"]*"/, `versionName "${versionName}"`);

  // Inject AndroidX Credential Manager + Google Identity dependencies for native Google Sign-In
  if (!gradle.includes('androidx.credentials:credentials:')) {
    const credDeps = `    implementation "androidx.credentials:credentials:1.3.0"
    implementation "androidx.credentials:credentials-play-services-auth:1.3.0"
    implementation "com.google.android.libraries.identity.googleid:googleid:1.1.1"`;
    gradle = gradle.replace(/dependencies\s*\{/, `dependencies {\n${credDeps}`);
  }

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
  console.log(`✓ Configured android/app/build.gradle (v${versionName}, code ${versionCode}, Credential Manager enabled)`);
}

// 6. Verify google-services.json alignment if present (never fabricates or alters project config)
function verifyGoogleServicesJson() {
  const gsPath = path.join(appDir, 'google-services.json');
  const expectedConfigPath = path.join(rootDir, 'firebase-applet-config.json');
  let expectedProjectId = 'deep-collective-b6t0w';
  let expectedWebClientId = '';
  try {
    const cfg = JSON.parse(fs.readFileSync(expectedConfigPath, 'utf8'));
    if (cfg.projectId) expectedProjectId = cfg.projectId;
    if (cfg.oAuthClientId) expectedWebClientId = cfg.oAuthClientId;
  } catch {
    // Use default expected project ID
  }

  if (!fs.existsSync(gsPath)) {
    console.log(
      `ℹ No android/app/google-services.json bundled (optional for Credential Manager, required if adding FCM). Make sure com.vibe.messaging + APK SHA-1/SHA-256 are registered in Firebase project "${expectedProjectId}".`
    );
    return;
  }

  try {
    const gs = JSON.parse(fs.readFileSync(gsPath, 'utf8'));
    const actualProjectId = gs?.project_info?.project_id || '';
    if (actualProjectId !== expectedProjectId) {
      console.warn(
        `⚠ google-services.json project_id mismatch: found "${actualProjectId}", expected "${expectedProjectId}". Download a fresh google-services.json from Firebase project "${expectedProjectId}".`
      );
    }
    const clients = Array.isArray(gs?.client) ? gs.client : [];
    const vibeClient = clients.find(
      (c) => c?.client_info?.android_client_info?.package_name === 'com.vibe.messaging'
    );
    if (!vibeClient) {
      console.warn(
        '⚠ google-services.json does not contain an Android app entry for package "com.vibe.messaging".'
      );
      return;
    }
    const oauthClients = Array.isArray(vibeClient.oauth_client) ? vibeClient.oauth_client : [];
    const androidOauthHashes = oauthClients
      .filter((o) => o?.client_type === 1 && o?.android_info?.certificate_hash)
      .map((o) => String(o.android_info.certificate_hash).toLowerCase());
    const webClientIds = oauthClients
      .filter((o) => o?.client_type === 3 && o?.client_id)
      .map((o) => String(o.client_id));

    console.log(
      `✓ Verified google-services.json for project "${actualProjectId}" & package "com.vibe.messaging" (${androidOauthHashes.length} Android SHA-1 OAuth client(s), ${webClientIds.length} Web OAuth client(s))`
    );
    if (androidOauthHashes.length === 0) {
      console.warn(
        '⚠ google-services.json has 0 Android OAuth clients (client_type=1). Add SHA-1 & SHA-256 in Firebase Console and re-download google-services.json.'
      );
    }
    if (expectedWebClientId && !webClientIds.includes(expectedWebClientId)) {
      console.warn(
        `⚠ Web OAuth client "${expectedWebClientId}" from firebase-applet-config.json was not listed inside google-services.json oauth_client.`
      );
    }
  } catch (err) {
    console.warn(`⚠ Could not parse android/app/google-services.json: ${err.message}`);
  }
}

patchManifest();
patchMainActivity();
copyLauncherIcons();
patchColorsXml();
patchBuildGradle();
verifyGoogleServicesJson();
console.log('✓ Android project configuration complete.');
