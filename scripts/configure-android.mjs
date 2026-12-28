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
  { id: 'chevron-neon', alias: 'LauncherChevronNeon', icon: 'ic_vibe_chevron_neon', isDefault: true },
  { id: 'chevron-classic', alias: 'LauncherChevronClassic', icon: 'ic_vibe_chevron_classic', isDefault: false },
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
    '<uses-permission android:name="android.permission.RECORD_AUDIO" />',
    '<uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />',
    '<uses-permission android:name="android.permission.VIBRATE" />',
    '<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />',
    '<uses-permission android:name="android.permission.USE_FULL_SCREEN_INTENT" />',
    '<uses-permission android:name="android.permission.WAKE_LOCK" />',
    '<uses-permission android:name="android.permission.FOREGROUND_SERVICE" />',
    '<uses-permission android:name="android.permission.FOREGROUND_SERVICE_MICROPHONE" />',
    '<uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />',
    '<uses-permission android:name="android.permission.READ_MEDIA_IMAGES" />',
    '<uses-permission android:name="android.permission.READ_MEDIA_VIDEO" />',
    '<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />',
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

  // Register com.vibe.messaging://invite deep link on MainActivity
  if (!xml.includes('android:host="invite"')) {
    const inviteFilter = `            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="com.vibe.messaging" android:host="invite" />
            </intent-filter>
        </activity>`;
    xml = xml.replace('</activity>', inviteFilter);
  }

  // Register https://ishant11-nerd.github.io/VIBE App Link on MainActivity
  if (!xml.includes('android:host="ishant11-nerd.github.io"')) {
    const httpsInviteFilter = `            <intent-filter android:autoVerify="true">
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="https" android:host="ishant11-nerd.github.io" android:pathPrefix="/VIBE" />
            </intent-filter>
        </activity>`;
    xml = xml.replace('</activity>', httpsInviteFilter);
  }

  // Register Android system Share sheet (ACTION_SEND text/plain) so YouTube, Instagram & web links share into VIBE
  if (!xml.includes('android.intent.action.SEND')) {
    const shareFilter = `            <intent-filter android:label="Share to VIBE">
                <action android:name="android.intent.action.SEND" />
                <category android:name="android.intent.category.DEFAULT" />
                <data android:mimeType="text/plain" />
            </intent-filter>
        </activity>`;
    xml = xml.replace('</activity>', shareFilter);
  }

  // Allow resolving external apps & browsers (YouTube, Instagram, https/http) on Android 11+ (API 30+)
  if (!xml.includes('<queries>')) {
    const queriesBlock = `    <queries>
        <intent>
            <action android:name="android.intent.action.VIEW" />
            <data android:scheme="https" />
        </intent>
        <intent>
            <action android:name="android.intent.action.VIEW" />
            <data android:scheme="http" />
        </intent>
    </queries>

    <application`;
    xml = xml.replace('<application', queriesBlock);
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

  // Register Firebase Cloud Messaging background service & default notification metadata
  if (!xml.includes('VibeFirebaseMessagingService')) {
    const fcmServiceBlock = `
        <meta-data
            android:name="com.google.firebase.messaging.default_notification_channel_id"
            android:value="vibe_messages" />
        <meta-data
            android:name="com.google.firebase.messaging.default_notification_icon"
            android:resource="@mipmap/ic_launcher" />
        <service
            android:name=".VibeFirebaseMessagingService"
            android:exported="false">
            <intent-filter>
                <action android:name="com.google.firebase.MESSAGING_EVENT" />
            </intent-filter>
        </service>`;
    xml = xml.replace('</application>', `${fcmServiceBlock}\n    </application>`);
  }

  // Register microphone ForegroundService & silent background Decline BroadcastReceiver for calls
  if (!xml.includes('VibeCallForegroundService')) {
    const callServiceBlock = `
        <service
            android:name=".VibeCallForegroundService"
            android:exported="false"
            android:foregroundServiceType="microphone" />`;
    xml = xml.replace('</application>', `${callServiceBlock}\n    </application>`);
  }

  if (!xml.includes('VibeCallActionReceiver')) {
    const callReceiverBlock = `
        <receiver
            android:name=".VibeCallActionReceiver"
            android:exported="false" />`;
    xml = xml.replace('</application>', `${callReceiverBlock}\n    </application>`);
  }

  fs.writeFileSync(manifestPath, xml, 'utf8');
  console.log('✓ Patched AndroidManifest.xml permissions, call intents, FCM service, predictive back & 15 Chevron launcher aliases');
}

// 2. Patch MainActivity.java with:
//    - High-priority Incoming Call notifications with Accept/Decline actions & caller avatar
//    - Predictive Android back button / swipe gesture bridge
//    - Dynamic status/navigation bar color sync
//    - 15 live Chevron homescreen icons & instant onStop/onStart presence sync
//    - Friend invite deep links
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
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.content.pm.SigningInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.media.AudioAttributes;
import android.media.AudioDeviceInfo;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;
import android.util.Log;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import com.google.firebase.messaging.FirebaseMessaging;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import org.json.JSONArray;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private static final int REQ_POST_NOTIFICATIONS = 9001;
    private static final int REQ_INSTALL_APK = 9002;
    private static final int REQ_CALL_MEDIA = 9003;
    static final int CALL_NOTIFICATION_ID = 77001;
    private static final String TRUSTED_RELEASE_PREFIX = "https://github.com/Ishant11-Nerd/VIBE/releases/download/";
    static final String PREFS_NAME = "vibe_android_prefs";
    private static final String KEY_NOTIF_ASKED = "notif_permission_asked";
    private static final String KEY_MIC_ASKED = "mic_permission_asked";
    private static final String KEY_ACTIVE_LOGO = "active_chevron_logo_id";
    static final String KEY_FCM_TOKEN = "vibe_fcm_token";
    private static final String FCM_LOG_TAG = "VibeFCM";
    static final String KEY_PRESENCE_PROJECT_ID = "presence_project_id";
    static final String KEY_PRESENCE_DATABASE_ID = "presence_database_id";
    static final String KEY_PRESENCE_UID = "presence_uid";
    static final String KEY_PRESENCE_ID_TOKEN = "presence_id_token";
    static final String KEY_FIREBASE_API_KEY = "firebase_api_key";
    static final String KEY_FIREBASE_REFRESH_TOKEN = "firebase_refresh_token";
    private static final String DEFAULT_LOGO_ID = "chevron-neon";
    static final String CHANNEL_MESSAGES = "vibe_messages";
    static final String CHANNEL_UPDATES = "vibe_updates";
    static final String CHANNEL_FRIEND_REQUESTS = "vibe_friend_requests";
    static final String CHANNEL_CALLS = "vibe_calls";
    static final String EXTRA_CALL_ID = "vibe_call_id";
    static final String EXTRA_CALL_ACTION = "vibe_call_action";
    static final String EXTRA_CONVERSATION_ID = "vibe_conversation_id";

    static volatile boolean isAppInForeground = false;
    static volatile String activeConversationId = "";
    private static volatile MainActivity activeInstance = null;
    private static final AtomicInteger backgroundNotifIdSeq = new AtomicInteger(30000);

    private static final Map<String, String> LAUNCHER_ALIASES = new LinkedHashMap<>();
    static {
${aliasMapInit}
    }

    private final Object callActionLock = new Object();
    private String pendingCallActionJson = null;

    private final Object inviteLock = new Object();
    private String pendingInviteUsername = null;

    private final Object convLock = new Object();
    private String pendingConversationId = null;

    private final Object sharedLock = new Object();
    private String pendingSharedText = null;

    private final Object updateLock = new Object();
    private String lastUpdateEventJson = null;
    private File verifiedUpdateApkFile = null;
    private final AtomicBoolean updateDownloadCancelled = new AtomicBoolean(false);
    private final AtomicBoolean updateDownloadRunning = new AtomicBoolean(false);
    private volatile HttpURLConnection activeUpdateConnection = null;
    private volatile Thread activeUpdateThread = null;
    private volatile boolean pendingInstallAfterPermission = false;
    private final Map<String, String> pendingTextFetchResults = new ConcurrentHashMap<>();

    private final AtomicInteger notificationIdSeq = new AtomicInteger(1000);
    private final AtomicBoolean fcmTokenFetchInFlight = new AtomicBoolean(false);
    private final ExecutorService ioExecutor = Executors.newCachedThreadPool();

    private volatile String presenceProjectId = null;
    private volatile String presenceDatabaseId = null;
    private volatile String presenceUid = null;
    private volatile String presenceIdToken = null;
    private volatile AudioFocusRequest activeCallAudioFocusRequest = null;
    private volatile boolean isInCallAudioMode = false;
    private final AudioManager.OnAudioFocusChangeListener callFocusChangeListener = focusChange -> {};
    private final Set<PermissionRequest> pendingWebViewMicRequests = Collections.newSetFromMap(new ConcurrentHashMap<>());

    private OnBackPressedCallback vibeBackCallback;

    private static boolean containsResource(final String[] resources, final String target) {
        if (resources == null || target == null) return false;
        for (String res : resources) {
            if (target.equals(res)) {
                return true;
            }
        }
        return false;
    }

    private static String describeAudioInputType(final int type) {
        switch (type) {
            case AudioDeviceInfo.TYPE_BUILTIN_MIC: return "builtin_mic";
            case AudioDeviceInfo.TYPE_BLUETOOTH_SCO: return "bluetooth_sco";
            case AudioDeviceInfo.TYPE_WIRED_HEADSET: return "wired_headset";
            case AudioDeviceInfo.TYPE_USB_DEVICE: return "usb_device";
            case AudioDeviceInfo.TYPE_USB_HEADSET: return "usb_headset";
            default: return "type_" + type;
        }
    }

    private final class VibeWebChromeClient extends BridgeWebChromeClient {
        VibeWebChromeClient(final Bridge bridge) {
            super(bridge);
        }

        @Override
        public void onPermissionRequest(final PermissionRequest request) {
            if (request == null) return;
            runOnUiThread(() -> {
                if (isFinishing() || isDestroyed()) {
                    try { request.deny(); } catch (Exception ignored) {}
                    return;
                }
                final String[] resources = request.getResources();
                if (!containsResource(resources, PermissionRequest.RESOURCE_AUDIO_CAPTURE)) {
                    try { request.deny(); } catch (Exception ignored) {}
                    return;
                }
                if (ContextCompat.checkSelfPermission(
                        MainActivity.this,
                        Manifest.permission.RECORD_AUDIO
                    ) == PackageManager.PERMISSION_GRANTED) {
                    try {
                        request.grant(new String[] { PermissionRequest.RESOURCE_AUDIO_CAPTURE });
                    } catch (Exception ignored) {}
                    return;
                }
                pendingWebViewMicRequests.add(request);
                getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                    .edit()
                    .putBoolean(KEY_MIC_ASKED, true)
                    .apply();
                ActivityCompat.requestPermissions(
                    MainActivity.this,
                    new String[] { Manifest.permission.RECORD_AUDIO },
                    REQ_CALL_MEDIA
                );
            });
        }

        @Override
        public void onPermissionRequestCanceled(final PermissionRequest request) {
            if (request != null) {
                pendingWebViewMicRequests.remove(request);
            }
            super.onPermissionRequestCanceled(request);
        }
    }

    private final class VibeAndroidBridge {
        @JavascriptInterface
        public String consumePendingInviteUsername() {
            synchronized (inviteLock) {
                String value = pendingInviteUsername;
                pendingInviteUsername = null;
                return value != null ? value : "";
            }
        }

        @JavascriptInterface
        public String consumePendingSharedText() {
            synchronized (sharedLock) {
                String value = pendingSharedText;
                pendingSharedText = null;
                return value != null ? value : "";
            }
        }

        @JavascriptInterface
        public boolean openExternalUrl(final String rawUrl) {
            if (rawUrl == null || rawUrl.trim().isEmpty()) {
                return false;
            }
            try {
                Uri uri = Uri.parse(rawUrl.trim());
                String scheme = uri.getScheme();
                String host = uri.getHost();
                if (scheme == null || (!"https".equalsIgnoreCase(scheme) && !"http".equalsIgnoreCase(scheme))) {
                    return false;
                }
                if (host == null || host.trim().isEmpty() || uri.getUserInfo() != null) {
                    return false;
                }
                Intent viewIntent = new Intent(Intent.ACTION_VIEW, uri);
                viewIntent.addCategory(Intent.CATEGORY_BROWSABLE);
                viewIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(viewIntent);
                return true;
            } catch (ActivityNotFoundException | SecurityException | IllegalArgumentException ignored) {
                return false;
            }
        }

        @JavascriptInterface
        public String getCallMediaPermissionStatus() {
            return resolveCallMediaPermissionStatus();
        }

        @JavascriptInterface
        public boolean hasMicrophoneHardware() {
            PackageManager pm = getApplicationContext().getPackageManager();
            if (pm.hasSystemFeature(PackageManager.FEATURE_MICROPHONE)) {
                return true;
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
                if (am != null) {
                    AudioDeviceInfo[] inputs = am.getDevices(AudioManager.GET_DEVICES_INPUTS);
                    return inputs != null && inputs.length > 0;
                }
            }
            return false;
        }

        @JavascriptInterface
        public String getCallAudioDiagnostics() {
            JSONObject obj = new JSONObject();
            try {
                obj.put("sdkInt", Build.VERSION.SDK_INT);
                obj.put("micPermissionStatus", resolveCallMediaPermissionStatus());
                obj.put("hasMicrophoneHardware", hasMicrophoneHardware());
                AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
                obj.put("audioMode", am != null ? am.getMode() : -1);
                JSONArray inputTypes = new JSONArray();
                int inputCount = 0;
                if (am != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    AudioDeviceInfo[] inputs = am.getDevices(AudioManager.GET_DEVICES_INPUTS);
                    if (inputs != null) {
                        inputCount = inputs.length;
                        for (AudioDeviceInfo dev : inputs) {
                            inputTypes.put(describeAudioInputType(dev.getType()));
                        }
                    }
                }
                obj.put("inputDeviceCount", inputCount);
                obj.put("inputDeviceTypes", inputTypes);
            } catch (Exception ignored) {
                // ignore serialization error
            }
            return obj.toString();
        }

        @JavascriptInterface
        public void requestCallMediaPermissions() {
            runOnUiThread(() -> {
                if (ContextCompat.checkSelfPermission(
                        MainActivity.this,
                        Manifest.permission.RECORD_AUDIO
                    ) == PackageManager.PERMISSION_GRANTED) {
                    dispatchMediaPermissionEvent("granted");
                    return;
                }
                getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                    .edit()
                    .putBoolean(KEY_MIC_ASKED, true)
                    .apply();
                ActivityCompat.requestPermissions(
                    MainActivity.this,
                    new String[] { Manifest.permission.RECORD_AUDIO },
                    REQ_CALL_MEDIA
                );
            });
        }

        @JavascriptInterface
        public void setCallForegroundService(final boolean active, final String peerName) {
            runOnUiThreadSync(() -> {
                try {
                    Intent svcIntent = new Intent(MainActivity.this, VibeCallForegroundService.class);
                    if (active) {
                        if (ContextCompat.checkSelfPermission(
                                MainActivity.this,
                                Manifest.permission.RECORD_AUDIO
                            ) != PackageManager.PERMISSION_GRANTED) {
                            return;
                        }
                        svcIntent.putExtra(
                            VibeCallForegroundService.EXTRA_PEER_NAME,
                            peerName != null ? peerName.trim() : ""
                        );
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                            ContextCompat.startForegroundService(MainActivity.this, svcIntent);
                        } else {
                            startService(svcIntent);
                        }
                    } else {
                        stopService(svcIntent);
                    }
                } catch (Exception ignored) {
                    // OS background restriction
                }
            });
        }

        @JavascriptInterface
        public void openAppSettings() {
            runOnUiThread(() -> {
                try {
                    Intent settingsIntent = new Intent(
                        Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                        Uri.parse("package:" + getPackageName())
                    );
                    settingsIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(settingsIntent);
                } catch (Exception ignored) {
                    // ignore
                }
            });
        }

        @JavascriptInterface
        public void setCallAudioRoute(final boolean speakerOn, final boolean inCall) {
            runOnUiThreadSync(() -> applyCallAudioRoute(speakerOn, inCall));
        }

        @JavascriptInterface
        public void setCallSpeakerRoute(final boolean speakerOn) {
            runOnUiThread(() -> applyCallSpeakerRouteOnly(speakerOn));
        }

        @JavascriptInterface
        public void setCallKeepScreenOn(final boolean keepOn) {
            runOnUiThread(() -> {
                if (keepOn) {
                    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                } else {
                    getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
            });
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
            runOnUiThread(() -> postNativeNotification(title, body, channelType, "", ""));
        }

        @JavascriptInterface
        public void showConversationNotification(
            final String title,
            final String body,
            final String channelType,
            final String conversationId,
            final String tag
        ) {
            runOnUiThread(() -> postNativeNotification(title, body, channelType, conversationId, tag));
        }

        @JavascriptInterface
        public String consumePendingConversationId() {
            synchronized (convLock) {
                String value = pendingConversationId;
                pendingConversationId = null;
                return value != null ? value : "";
            }
        }

        @JavascriptInterface
        public void showIncomingCallNotification(
            final String callId,
            final String callerName,
            final String callKind,
            final String callerPhotoUrl
        ) {
            if (callId == null || callId.trim().isEmpty()) return;
            if (!"voice".equalsIgnoreCase(callKind)) return;
            ioExecutor.execute(() -> {
                Bitmap avatarBitmap = fetchAvatarBitmap(callerPhotoUrl);
                runOnUiThread(() -> postIncomingCallNotification(callId.trim(), callerName, callKind, avatarBitmap));
            });
        }

        @JavascriptInterface
        public void dismissIncomingCallNotification(final String callId) {
            runOnUiThread(() -> cancelIncomingCallNotification(MainActivity.this, callId));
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
            final String cleanProj = sanitizeField(projectId);
            final String cleanDb = sanitizeField(databaseId);
            final String cleanUid = sanitizeField(uid);
            final String cleanTok = idToken != null ? idToken.trim() : null;
            presenceProjectId = cleanProj;
            presenceDatabaseId = cleanDb;
            presenceUid = cleanUid;
            presenceIdToken = cleanTok;
            getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                .edit()
                .putString(KEY_PRESENCE_PROJECT_ID, cleanProj)
                .putString(KEY_PRESENCE_DATABASE_ID, cleanDb)
                .putString(KEY_PRESENCE_UID, cleanUid)
                .putString(KEY_PRESENCE_ID_TOKEN, cleanTok)
                .apply();
        }

        @JavascriptInterface
        public void clearPresenceCredentials() {
            presenceProjectId = null;
            presenceDatabaseId = null;
            presenceUid = null;
            presenceIdToken = null;
            activeConversationId = "";
            getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                .edit()
                .remove(KEY_PRESENCE_PROJECT_ID)
                .remove(KEY_PRESENCE_DATABASE_ID)
                .remove(KEY_PRESENCE_UID)
                .remove(KEY_PRESENCE_ID_TOKEN)
                .remove(KEY_FIREBASE_API_KEY)
                .remove(KEY_FIREBASE_REFRESH_TOKEN)
                .apply();
        }

        @JavascriptInterface
        public String getFcmToken() {
            String tok = getSharedPreferences(PREFS_NAME, MODE_PRIVATE).getString(KEY_FCM_TOKEN, "");
            return tok != null ? tok : "";
        }

        @JavascriptInterface
        public void setActiveConversationForPush(final String conversationId) {
            activeConversationId = conversationId != null ? conversationId.trim() : "";
        }

        @JavascriptInterface
        public void setPushAuthCredentials(final String apiKey, final String refreshToken) {
            final String cleanKey = apiKey != null ? apiKey.trim() : "";
            final String cleanRefresh = refreshToken != null ? refreshToken.trim() : "";
            SharedPreferences.Editor editor = getSharedPreferences(PREFS_NAME, MODE_PRIVATE).edit();
            if (cleanKey.isEmpty() || cleanRefresh.isEmpty()) {
                editor.remove(KEY_FIREBASE_API_KEY).remove(KEY_FIREBASE_REFRESH_TOKEN);
            } else {
                editor.putString(KEY_FIREBASE_API_KEY, cleanKey)
                    .putString(KEY_FIREBASE_REFRESH_TOKEN, cleanRefresh);
            }
            editor.apply();
        }

        @JavascriptInterface
        public String getInstalledAppInfo() {
            return buildInstalledAppInfoJson().toString();
        }

        @JavascriptInterface
        public boolean canRequestPackageInstalls() {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                return getPackageManager().canRequestPackageInstalls();
            }
            return true;
        }

        @JavascriptInterface
        public void openInstallUnknownAppsSettings() {
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    pendingInstallAfterPermission = true;
                    try {
                        Intent intent = new Intent(
                            Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                            Uri.parse("package:" + getPackageName())
                        );
                        startActivity(intent);
                    } catch (Exception e) {
                        emitUpdateEvent("error", 0, 0, 0, "Could not open Install unknown apps settings.", "settings_open_failed");
                    }
                } else {
                    launchApkInstaller();
                }
            });
        }

        @JavascriptInterface
        public void startApkUpdateDownload(
            final String downloadUrl,
            final String expectedSha256,
            final long expectedVersionCode
        ) {
            beginNativeApkDownload(downloadUrl, expectedSha256, expectedVersionCode);
        }

        @JavascriptInterface
        public void cancelApkUpdateDownload() {
            updateDownloadCancelled.set(true);
            final HttpURLConnection activeConn = activeUpdateConnection;
            final Thread worker = activeUpdateThread;
            if (worker != null) {
                worker.interrupt();
            }
            if (activeConn != null) {
                ioExecutor.execute(() -> {
                    try {
                        activeConn.disconnect();
                    } catch (Exception ignored) {
                        // ignore
                    }
                });
            }
            emitUpdateEvent("cancelled", 0, 0, 0, "Update download cancelled.", "cancelled");
        }

        @JavascriptInterface
        public void installDownloadedApk() {
            runOnUiThread(() -> launchApkInstaller());
        }

        @JavascriptInterface
        public String consumeLastUpdateEvent() {
            synchronized (updateLock) {
                return lastUpdateEventJson != null ? lastUpdateEventJson : "";
            }
        }

        @JavascriptInterface
        public void requestTrustedReleaseText(final String requestId, final String rawUrl) {
            fetchTrustedReleaseTextAsync(requestId, rawUrl);
        }

        @JavascriptInterface
        public String consumeTrustedReleaseText(final String requestId) {
            if (requestId == null) return "";
            String safeId = requestId.replaceAll("[^a-zA-Z0-9_-]", "");
            if (safeId.isEmpty()) return "";
            String val = pendingTextFetchResults.remove(safeId);
            return val != null ? val : "";
        }
    }

    private void fetchTrustedReleaseTextAsync(final String requestId, final String rawUrl) {
        final String safeId = requestId != null ? requestId.replaceAll("[^a-zA-Z0-9_-]", "") : "";
        if (safeId.isEmpty()) return;

        final String cleanUrl = rawUrl != null ? rawUrl.trim() : "";
        if (!cleanUrl.toLowerCase(Locale.US).startsWith(TRUSTED_RELEASE_PREFIX.toLowerCase(Locale.US))) {
            pendingTextFetchResults.put(safeId, "");
            dispatchJsEvent("vibe-release-text-" + safeId);
            return;
        }

        ioExecutor.execute(() -> {
            HttpURLConnection conn = null;
            String result = "";
            try {
                conn = openTrustedDownloadConnection(cleanUrl);
                try (InputStream is = conn.getInputStream();
                     ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
                    byte[] buffer = new byte[4096];
                    int total = 0;
                    int read;
                    while ((read = is.read(buffer)) != -1) {
                        total += read;
                        if (total > 65536) {
                            throw new IllegalStateException("Checksum manifest exceeds maximum allowed size.");
                        }
                        baos.write(buffer, 0, read);
                    }
                    result = baos.toString(StandardCharsets.UTF_8.name());
                }
            } catch (Exception ignored) {
                result = "";
            } finally {
                if (conn != null) conn.disconnect();
                pendingTextFetchResults.put(safeId, result);
                dispatchJsEvent("vibe-release-text-" + safeId);
            }
        });
    }

    private void emitUpdateEvent(
        final String stage,
        final int progress,
        final long bytesDownloaded,
        final long totalBytes,
        final String message,
        final String errorCode
    ) {
        try {
            JSONObject obj = new JSONObject();
            obj.put("stage", stage);
            obj.put("progress", Math.max(0, Math.min(100, progress)));
            obj.put("bytesDownloaded", bytesDownloaded);
            obj.put("totalBytes", totalBytes);
            obj.put("message", message != null ? message : "");
            if (errorCode != null && !errorCode.isEmpty()) {
                obj.put("errorCode", errorCode);
            }
            synchronized (updateLock) {
                lastUpdateEventJson = obj.toString();
            }
            dispatchJsEvent("vibe-apk-update-progress");
        } catch (Exception ignored) {
            // ignore serialization failure
        }
    }

    @SuppressWarnings("deprecation")
    private byte[] extractFirstCertBytes(final PackageInfo info) {
        if (info == null) return null;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            SigningInfo signingInfo = info.signingInfo;
            if (signingInfo != null) {
                Signature[] sigs = signingInfo.hasMultipleSigners()
                    ? signingInfo.getApkContentsSigners()
                    : signingInfo.getSigningCertificateHistory();
                if (sigs != null && sigs.length > 0) {
                    return sigs[0].toByteArray();
                }
            }
        } else if (info.signatures != null && info.signatures.length > 0) {
            return info.signatures[0].toByteArray();
        }
        return null;
    }

    private static String sha256Hex(final byte[] data) {
        if (data == null || data.length == 0) return "";
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(data);
            StringBuilder sb = new StringBuilder(digest.length * 2);
            for (byte b : digest) {
                sb.append(String.format(Locale.US, "%02x", b & 0xFF));
            }
            return sb.toString();
        } catch (Exception ignored) {
            return "";
        }
    }

    @SuppressWarnings("deprecation")
    private long getInstalledVersionCode(final PackageInfo info) {
        if (info == null) return 0L;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            return info.getLongVersionCode();
        }
        return info.versionCode;
    }

    @SuppressWarnings("deprecation")
    private PackageInfo getCurrentPackageInfoWithCert() {
        try {
            int flags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? PackageManager.GET_SIGNING_CERTIFICATES
                : PackageManager.GET_SIGNATURES;
            return getApplicationContext().getPackageManager().getPackageInfo(getPackageName(), flags);
        } catch (Exception ignored) {
            return null;
        }
    }

    private JSONObject buildInstalledAppInfoJson() {
        JSONObject info = new JSONObject();
        try {
            PackageInfo pkgInfo = getCurrentPackageInfoWithCert();
            info.put("packageName", getPackageName());
            info.put("versionName", pkgInfo != null && pkgInfo.versionName != null ? pkgInfo.versionName : "1.1.1");
            info.put("versionCode", getInstalledVersionCode(pkgInfo));
            JSONArray abis = new JSONArray();
            if (Build.SUPPORTED_ABIS != null) {
                for (String abi : Build.SUPPORTED_ABIS) {
                    abis.put(abi);
                }
            }
            info.put("supportedAbis", abis);
            info.put("signingCertSha256", sha256Hex(extractFirstCertBytes(pkgInfo)));
        } catch (Exception ignored) {
            // ignore
        }
        return info;
    }

    private static boolean isAllowedDownloadHost(final URL url) {
        if (url == null || !"https".equalsIgnoreCase(url.getProtocol())) {
            return false;
        }
        String host = url.getHost() != null ? url.getHost().toLowerCase(Locale.US) : "";
        return host.equals("github.com")
            || host.equals("objects.githubusercontent.com")
            || host.equals("release-assets.githubusercontent.com")
            || host.equals("github-releases.githubusercontent.com")
            || host.endsWith(".githubusercontent.com");
    }

    private HttpURLConnection openTrustedDownloadConnection(final String initialUrl, final boolean trackAsActiveUpdate) throws Exception {
        String current = initialUrl;
        for (int hops = 0; hops < 6; hops++) {
            if (trackAsActiveUpdate && (updateDownloadCancelled.get() || Thread.currentThread().isInterrupted())) {
                throw new InterruptedException("Update download cancelled.");
            }
            URL url = new URL(current);
            if (!isAllowedDownloadHost(url)) {
                throw new SecurityException("Blocked redirect to untrusted download host.");
            }
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            if (trackAsActiveUpdate) {
                activeUpdateConnection = conn;
            }
            conn.setInstanceFollowRedirects(false);
            conn.setUseCaches(false);
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(30000);
            conn.setRequestProperty("User-Agent", "VIBE-Android-Updater");
            conn.setRequestProperty("Accept", "*/*");
            conn.setRequestProperty("Accept-Encoding", "identity");
            int status = conn.getResponseCode();
            if (status == HttpURLConnection.HTTP_MOVED_TEMP
                || status == HttpURLConnection.HTTP_MOVED_PERM
                || status == HttpURLConnection.HTTP_SEE_OTHER
                || status == 307
                || status == 308) {
                String location = conn.getHeaderField("Location");
                conn.disconnect();
                if (location == null || location.trim().isEmpty()) {
                    throw new IllegalStateException("Empty redirect location from GitHub.");
                }
                current = new URL(url, location).toString();
                continue;
            }
            if (status != HttpURLConnection.HTTP_OK) {
                conn.disconnect();
                throw new IllegalStateException("Download server returned HTTP " + status);
            }
            return conn;
        }
        throw new IllegalStateException("Too many redirects while downloading update.");
    }

    private HttpURLConnection openTrustedDownloadConnection(final String initialUrl) throws Exception {
        return openTrustedDownloadConnection(initialUrl, false);
    }

    @SuppressWarnings("deprecation")
    private void beginNativeApkDownload(
        final String downloadUrl,
        final String expectedSha256,
        final long expectedVersionCode
    ) {
        final String cleanUrl = downloadUrl != null ? downloadUrl.trim() : "";
        final String cleanSha = expectedSha256 != null ? expectedSha256.trim().toLowerCase(Locale.US) : "";

        if (!cleanUrl.toLowerCase(Locale.US).startsWith(TRUSTED_RELEASE_PREFIX.toLowerCase(Locale.US))) {
            emitUpdateEvent("error", 0, 0, 0, "Blocked APK download from an untrusted source.", "untrusted_url");
            return;
        }
        if (!cleanSha.matches("^[a-f0-9]{64}$")) {
            emitUpdateEvent("error", 0, 0, 0, "Invalid or missing SHA-256 checksum for this release.", "invalid_checksum");
            return;
        }
        if (!updateDownloadRunning.compareAndSet(false, true)) {
            if (updateDownloadCancelled.get()) {
                final HttpURLConnection staleConn = activeUpdateConnection;
                if (staleConn != null) {
                    ioExecutor.execute(() -> {
                        try {
                            staleConn.disconnect();
                        } catch (Exception ignored) {
                            // ignore
                        }
                    });
                }
                emitUpdateEvent("error", 0, 0, 0, "Previous download is still closing. Tap Download & Update again.", "download_busy");
            } else {
                dispatchJsEvent("vibe-apk-update-progress");
            }
            return;
        }

        updateDownloadCancelled.set(false);
        emitUpdateEvent("downloading", 0, 0, 0, "Connecting to GitHub Releases...", null);

        ioExecutor.execute(() -> {
            HttpURLConnection conn = null;
            PowerManager.WakeLock wakeLock = null;
            activeUpdateThread = Thread.currentThread();
            File updatesDir = new File(getCacheDir(), "updates");
            if (!updatesDir.exists()) {
                updatesDir.mkdirs();
            }
            File partFile = new File(updatesDir, "vibe-update.apk.part");
            File finalFile = new File(updatesDir, "vibe-update.apk");

            try {
                try {
                    PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                    if (pm != null) {
                        wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "VIBE:ApkUpdater");
                        wakeLock.setReferenceCounted(false);
                        wakeLock.acquire(5 * 60 * 1000L);
                    }
                } catch (Exception ignored) {
                    wakeLock = null;
                }

                if (partFile.exists()) partFile.delete();
                if (finalFile.exists()) finalFile.delete();

                conn = openTrustedDownloadConnection(cleanUrl, true);
                long totalBytes = conn.getContentLengthLong();
                long downloaded = 0L;
                long lastEmittedBytes = -1L;
                int lastPct = -1;
                long lastEmitTime = 0L;

                emitUpdateEvent(
                    "downloading",
                    0,
                    0,
                    totalBytes > 0 ? totalBytes : 0,
                    "Connected to GitHub. Downloading update...",
                    null
                );

                MessageDigest sha256 = MessageDigest.getInstance("SHA-256");

                try (InputStream is = conn.getInputStream();
                     FileOutputStream fos = new FileOutputStream(partFile)) {
                    byte[] buffer = new byte[16384];
                    int read;
                    while ((read = is.read(buffer)) != -1) {
                        if (updateDownloadCancelled.get() || Thread.currentThread().isInterrupted()) {
                            partFile.delete();
                            emitUpdateEvent("cancelled", 0, downloaded, Math.max(0L, totalBytes), "Update download cancelled.", "cancelled");
                            return;
                        }
                        fos.write(buffer, 0, read);
                        sha256.update(buffer, 0, read);
                        downloaded += read;

                        int pct = totalBytes > 0 ? (int) Math.min(99L, (downloaded * 100L) / totalBytes) : 0;
                        long now = System.currentTimeMillis();
                        boolean pctChanged = pct != lastPct && (now - lastEmitTime >= 150 || pct == 99);
                        boolean byteHeartbeat = (now - lastEmitTime >= 350) && downloaded > lastEmittedBytes;
                        if (pctChanged || byteHeartbeat) {
                            lastPct = pct;
                            lastEmittedBytes = downloaded;
                            lastEmitTime = now;
                            emitUpdateEvent(
                                "downloading",
                                pct,
                                downloaded,
                                totalBytes > 0 ? totalBytes : 0,
                                "Downloading update...",
                                null
                            );
                        }
                    }
                    fos.flush();
                }

                if (downloaded <= 0) {
                    partFile.delete();
                    emitUpdateEvent("error", 0, 0, 0, "Downloaded APK file is empty. Please try again.", "empty_file");
                    return;
                }

                emitUpdateEvent("verifying", 100, downloaded, totalBytes > 0 ? totalBytes : downloaded, "Verifying SHA-256 checksum & APK compatibility...", null);

                // 1. Constant-time SHA-256 checksum verification
                byte[] actualDigest = sha256.digest();
                StringBuilder hex = new StringBuilder(actualDigest.length * 2);
                for (byte b : actualDigest) {
                    hex.append(String.format(Locale.US, "%02x", b & 0xFF));
                }
                if (!MessageDigest.isEqual(
                        hex.toString().getBytes(StandardCharsets.UTF_8),
                        cleanSha.getBytes(StandardCharsets.UTF_8))) {
                    partFile.delete();
                    emitUpdateEvent("error", 0, 0, 0, "SHA-256 checksum verification failed. The downloaded file may be corrupted or tampered with.", "checksum_mismatch");
                    return;
                }

                if (!partFile.renameTo(finalFile)) {
                    partFile.delete();
                    emitUpdateEvent("error", 0, 0, 0, "Could not prepare verified APK for installation.", "io_error");
                    return;
                }

                // 2. Inspect APK archive: verify package ID, versionCode, and signing certificate match!
                PackageManager pm = getApplicationContext().getPackageManager();
                int archiveFlags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                    ? PackageManager.GET_SIGNING_CERTIFICATES
                    : PackageManager.GET_SIGNATURES;
                PackageInfo archiveInfo = pm.getPackageArchiveInfo(finalFile.getAbsolutePath(), archiveFlags);
                if (archiveInfo == null) {
                    finalFile.delete();
                    emitUpdateEvent("error", 0, 0, 0, "Downloaded APK is invalid or incompatible with this Android device.", "invalid_apk");
                    return;
                }
                if (!getPackageName().equals(archiveInfo.packageName)) {
                    finalFile.delete();
                    emitUpdateEvent("error", 0, 0, 0, "Security check failed: APK package ID does not match VIBE.", "package_mismatch");
                    return;
                }

                PackageInfo installedInfo = getCurrentPackageInfoWithCert();
                long installedCode = getInstalledVersionCode(installedInfo);
                long archiveCode = getInstalledVersionCode(archiveInfo);
                if (archiveCode < installedCode) {
                    finalFile.delete();
                    emitUpdateEvent("error", 0, 0, 0, "Blocked downgrade: downloaded APK version code is older than the installed version.", "downgrade_blocked");
                    return;
                }

                String installedCert = sha256Hex(extractFirstCertBytes(installedInfo));
                String archiveCert = sha256Hex(extractFirstCertBytes(archiveInfo));
                if (!installedCert.isEmpty() && !archiveCert.isEmpty() && !installedCert.equals(archiveCert)) {
                    finalFile.delete();
                    emitUpdateEvent(
                        "error",
                        0,
                        0,
                        0,
                        "Incompatible APK signature: this update was signed with a different certificate than the installed VIBE app. Updating in place requires the same signing certificate.",
                        "signature_mismatch"
                    );
                    return;
                }

                synchronized (updateLock) {
                    verifiedUpdateApkFile = finalFile;
                }

                runOnUiThread(() -> launchApkInstaller());
            } catch (Exception e) {
                if (partFile.exists()) partFile.delete();
                if (finalFile.exists()) finalFile.delete();
                if (updateDownloadCancelled.get()) {
                    emitUpdateEvent("cancelled", 0, 0, 0, "Update download cancelled.", "cancelled");
                } else {
                    String msg = e.getMessage() != null && !e.getMessage().isEmpty()
                        ? e.getMessage()
                        : "Download interrupted. Check your connection and try again.";
                    emitUpdateEvent("error", 0, 0, 0, msg, "download_failed");
                }
            } finally {
                if (conn != null) conn.disconnect();
                activeUpdateConnection = null;
                activeUpdateThread = null;
                if (wakeLock != null && wakeLock.isHeld()) {
                    try {
                        wakeLock.release();
                    } catch (Exception ignored) {
                        // ignore
                    }
                }
                updateDownloadRunning.set(false);
            }
        });
    }

    private void launchApkInstaller() {
        File apkFile;
        synchronized (updateLock) {
            apkFile = verifiedUpdateApkFile;
        }
        if (apkFile == null || !apkFile.exists()) {
            emitUpdateEvent("error", 0, 0, 0, "No verified APK file found. Tap Download & Update to try again.", "missing_file");
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !getPackageManager().canRequestPackageInstalls()) {
            emitUpdateEvent(
                "permission_required",
                100,
                apkFile.length(),
                apkFile.length(),
                "Allow VIBE to install updates in Android settings, then return here to finish installing.",
                "install_permission_required"
            );
            return;
        }

        try {
            Uri apkUri = FileProvider.getUriForFile(
                this,
                getPackageName() + ".fileprovider",
                apkFile
            );
            Intent installIntent = new Intent(Intent.ACTION_VIEW);
            installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
            installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            installIntent.putExtra(Intent.EXTRA_RETURN_RESULT, true);
            startActivityForResult(installIntent, REQ_INSTALL_APK);
            emitUpdateEvent(
                "installer_launched",
                100,
                apkFile.length(),
                apkFile.length(),
                "Android installer opened. Confirm installation to update VIBE while preserving your data.",
                null
            );
        } catch (Exception e) {
            emitUpdateEvent(
                "error",
                100,
                apkFile.length(),
                apkFile.length(),
                "Could not launch Android package installer: " + (e.getMessage() != null ? e.getMessage() : "unknown error"),
                "installer_failed"
            );
        }
    }

    private void dispatchJsEvent(final String eventName) {
        if (isFinishing() || isDestroyed()) {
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

    static void ensureNotificationChannels(final Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || context == null) {
            return;
        }
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null) {
            return;
        }

        NotificationChannel msgChannel = new NotificationChannel(
            CHANNEL_MESSAGES,
            "Messages",
            NotificationManager.IMPORTANCE_HIGH
        );
        msgChannel.setDescription("New chat messages on VIBE");
        msgChannel.enableVibration(true);
        msgChannel.setShowBadge(true);
        msgChannel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        manager.createNotificationChannel(msgChannel);

        NotificationChannel friendReqChannel = new NotificationChannel(
            CHANNEL_FRIEND_REQUESTS,
            "Friend Requests",
            NotificationManager.IMPORTANCE_HIGH
        );
        friendReqChannel.setDescription("New friend requests on VIBE");
        friendReqChannel.enableVibration(true);
        friendReqChannel.setShowBadge(true);
        friendReqChannel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        manager.createNotificationChannel(friendReqChannel);

        NotificationChannel updateChannel = new NotificationChannel(
            CHANNEL_UPDATES,
            "Friend Updates",
            NotificationManager.IMPORTANCE_HIGH
        );
        updateChannel.setDescription("Daily updates and stories shared by friends");
        updateChannel.enableVibration(true);
        updateChannel.setShowBadge(true);
        updateChannel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        manager.createNotificationChannel(updateChannel);

        NotificationChannel callChannel = new NotificationChannel(
            CHANNEL_CALLS,
            "Incoming Calls",
            NotificationManager.IMPORTANCE_HIGH
        );
        callChannel.setDescription("Incoming voice calls on VIBE");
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

    private void ensureNotificationChannels() {
        ensureNotificationChannels(this);
    }

    static boolean hasNotificationPermission(final Context context) {
        if (context == null) return false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED;
        }
        return NotificationManagerCompat.from(context).areNotificationsEnabled();
    }

    private String resolveCallMediaPermissionStatus() {
        if (ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.RECORD_AUDIO
            ) == PackageManager.PERMISSION_GRANTED) {
            return "granted";
        }
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        boolean askedBefore = prefs.getBoolean(KEY_MIC_ASKED, false);
        if (askedBefore && !ActivityCompat.shouldShowRequestPermissionRationale(
                this,
                Manifest.permission.RECORD_AUDIO
            )) {
            return "permanently_denied";
        }
        return "denied";
    }

    static void cancelIncomingCallNotification(final Context context) {
        cancelIncomingCallNotification(context, null);
    }

    static void cancelIncomingCallNotification(final Context context, final String callId) {
        if (context == null) return;
        try {
            NotificationManagerCompat nm = NotificationManagerCompat.from(context);
            if (callId != null && !callId.trim().isEmpty()) {
                nm.cancel("call_" + callId.trim(), CALL_NOTIFICATION_ID);
            }
            nm.cancel(CALL_NOTIFICATION_ID);
        } catch (Exception ignored) {
            // ignore
        }
    }

    static void showIncomingCallNotificationFromContext(
        final Context context,
        final String callId,
        final String callerName,
        final String callKind,
        final Bitmap avatarBitmap
    ) {
        if (context == null || callId == null || callId.trim().isEmpty()) return;
        if (!"voice".equalsIgnoreCase(callKind)) return;
        if (!hasNotificationPermission(context)) return;
        ensureNotificationChannels(context);

        final String safeCallId = callId.trim();
        final String notifTag = "call_" + safeCallId;
        final String safeCaller = (callerName != null && !callerName.trim().isEmpty())
            ? callerName.trim()
            : "VIBE Caller";
        final String subtitle = "Incoming voice call on VIBE";

        int pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            pendingFlags |= PendingIntent.FLAG_IMMUTABLE;
        }

        int openCode = (safeCallId + ":open").hashCode() & 0x7fffffff;
        int acceptCode = (safeCallId + ":accept").hashCode() & 0x7fffffff;
        int declineCode = (safeCallId + ":decline").hashCode() & 0x7fffffff;

        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
        openIntent.putExtra(EXTRA_CALL_ID, safeCallId);
        openIntent.putExtra(EXTRA_CALL_ACTION, "open");
        PendingIntent fullScreenIntent = PendingIntent.getActivity(context, openCode, openIntent, pendingFlags);

        Intent acceptIntent = new Intent(context, MainActivity.class);
        acceptIntent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
        acceptIntent.putExtra(EXTRA_CALL_ID, safeCallId);
        acceptIntent.putExtra(EXTRA_CALL_ACTION, "accept");
        PendingIntent acceptPending = PendingIntent.getActivity(context, acceptCode, acceptIntent, pendingFlags);

        Intent declineIntent = new Intent(context, VibeCallActionReceiver.class);
        declineIntent.setAction("com.vibe.messaging.ACTION_DECLINE_CALL");
        declineIntent.putExtra(EXTRA_CALL_ID, safeCallId);
        declineIntent.putExtra(EXTRA_CALL_ACTION, "decline");
        PendingIntent declinePending = PendingIntent.getBroadcast(context, declineCode, declineIntent, pendingFlags);

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_CALLS)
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
            NotificationManagerCompat.from(context).notify(notifTag, CALL_NOTIFICATION_ID, notif);
        } catch (SecurityException ignored) {
            // Permission revoked concurrently
        }
    }

    static void showNotificationFromContext(
        final Context context,
        final String title,
        final String body,
        final String channelType,
        final String conversationId,
        final String tag
    ) {
        if (context == null || !hasNotificationPermission(context)) {
            return;
        }
        ensureNotificationChannels(context);

        final String safeTitle = (title != null && !title.trim().isEmpty()) ? title.trim() : "VIBE";
        final String safeBody = (body != null && !body.trim().isEmpty()) ? body.trim() : "New activity on VIBE";
        final String channelId;
        final String category;
        if ("friend".equals(channelType) || "friend_request".equals(channelType)) {
            channelId = CHANNEL_FRIEND_REQUESTS;
            category = NotificationCompat.CATEGORY_SOCIAL;
        } else if ("update".equals(channelType) || "status".equals(channelType)) {
            channelId = CHANNEL_UPDATES;
            category = NotificationCompat.CATEGORY_SOCIAL;
        } else {
            channelId = CHANNEL_MESSAGES;
            category = NotificationCompat.CATEGORY_MESSAGE;
        }
        final String safeConvId = conversationId != null ? conversationId.trim() : "";
        final String safeTag = (tag != null && !tag.trim().isEmpty())
            ? tag.trim()
            : (!safeConvId.isEmpty() ? "msg_" + safeConvId : "");

        Intent launchIntent = new Intent(context, MainActivity.class);
        launchIntent.setAction(
            !safeConvId.isEmpty()
                ? "com.vibe.messaging.OPEN_CONVERSATION"
                : Intent.ACTION_MAIN
        );
        launchIntent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
        if (!safeConvId.isEmpty()) {
            launchIntent.putExtra(EXTRA_CONVERSATION_ID, safeConvId);
        }
        int pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            pendingFlags |= PendingIntent.FLAG_IMMUTABLE;
        }
        final int requestCode = !safeTag.isEmpty() ? (safeTag.hashCode() & 0x7fffffff) : 1001;
        PendingIntent contentIntent = PendingIntent.getActivity(context, requestCode, launchIntent, pendingFlags);

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, channelId)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(safeTitle)
            .setContentText(safeBody)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(safeBody))
            .setCategory(category)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            .setAutoCancel(true)
            .setOnlyAlertOnce(false)
            .setContentIntent(contentIntent);

        if (!safeConvId.isEmpty()) {
            builder.setGroup("vibe_" + safeConvId);
        }

        final int notifId = !safeTag.isEmpty()
            ? (20000 + (safeTag.hashCode() & 0x7ffff))
            : backgroundNotifIdSeq.incrementAndGet();

        try {
            NotificationManagerCompat.from(context).notify(notifId, builder.build());
        } catch (SecurityException ignored) {
            // Permission revoked concurrently
        }
    }

    static Bitmap fetchAvatarBitmapStatic(final String photoUrl) {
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

    static void notifyFcmTokenRefreshed(final String token) {
        final MainActivity instance = activeInstance;
        if (instance == null || token == null || token.trim().isEmpty()) return;
        instance.dispatchFcmTokenToWebView(token.trim());
    }

    private void dispatchFcmTokenToWebView(final String token) {
        if (isFinishing() || isDestroyed() || token == null || token.trim().isEmpty()) {
            return;
        }
        final String safeToken = JSONObject.quote(token.trim());
        final String js = "window.dispatchEvent(new CustomEvent('vibe-fcm-token', { detail: " + safeToken + " }));";
        runOnUiThread(() -> {
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().evaluateJavascript(js, null);
            }
        });
    }

    private void fetchFcmTokenAsync() {
        if (!fcmTokenFetchInFlight.compareAndSet(false, true)) {
            return;
        }
        try {
            FirebaseMessaging.getInstance().getToken()
                .addOnSuccessListener(token -> {
                    if (token != null && !token.trim().isEmpty()) {
                        String clean = token.trim();
                        getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                            .edit()
                            .putString(KEY_FCM_TOKEN, clean)
                            .apply();
                        Log.i(FCM_LOG_TAG, "FCM token generated successfully");
                        dispatchFcmTokenToWebView(clean);
                    } else {
                        Log.w(FCM_LOG_TAG, "FCM token generation returned empty token");
                    }
                })
                .addOnFailureListener(e -> {
                    Log.e(FCM_LOG_TAG, "FCM token generation failed", e);
                })
                .addOnCompleteListener(task -> {
                    fcmTokenFetchInFlight.set(false);
                });
        } catch (Throwable t) {
            fcmTokenFetchInFlight.set(false);
            Log.e(FCM_LOG_TAG, "FCM token generation failed", t);
        }
    }

    private Bitmap fetchAvatarBitmap(final String photoUrl) {
        return fetchAvatarBitmapStatic(photoUrl);
    }

    private void postIncomingCallNotification(
        final String callId,
        final String callerName,
        final String callKind,
        final Bitmap avatarBitmap
    ) {
        showIncomingCallNotificationFromContext(this, callId, callerName, callKind, avatarBitmap);
    }

    private void postNativeNotification(
        final String title,
        final String body,
        final String channelType,
        final String conversationId,
        final String tag
    ) {
        showNotificationFromContext(this, title, body, channelType, conversationId, tag);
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

    private void dispatchMediaPermissionEvent(final String status) {
        if (getBridge() == null || getBridge().getWebView() == null) {
            return;
        }
        final String safeStatus = "granted".equals(status)
            ? "granted"
            : ("permanently_denied".equals(status) ? "permanently_denied" : "denied");
        final String js = "window.dispatchEvent(new CustomEvent('vibe-media-perm', { detail: '" + safeStatus + "' }));";
        runOnUiThread(() -> {
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().evaluateJavascript(js, null);
            }
        });
    }

    private void runOnUiThreadSync(final Runnable action) {
        if (action == null || isFinishing() || isDestroyed()) {
            return;
        }
        if (Looper.myLooper() == Looper.getMainLooper()) {
            action.run();
            return;
        }
        final CountDownLatch latch = new CountDownLatch(1);
        runOnUiThread(() -> {
            try {
                if (!isFinishing() && !isDestroyed()) {
                    action.run();
                }
            } finally {
                latch.countDown();
            }
        });
        try {
            latch.await(450L, TimeUnit.MILLISECONDS);
        } catch (InterruptedException ignored) {
            Thread.currentThread().interrupt();
        }
    }

    @SuppressWarnings("deprecation")
    private void applyCallSpeakerDevice(final AudioManager am, final boolean speakerOn) {
        if (am == null) {
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            List<AudioDeviceInfo> devices = am.getAvailableCommunicationDevices();
            AudioDeviceInfo matched = null;
            if (speakerOn) {
                for (AudioDeviceInfo dev : devices) {
                    if (dev.getType() == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER) {
                        matched = dev;
                        break;
                    }
                }
            } else {
                // Prefer connected Bluetooth or wired/USB headset before falling back to earpiece
                for (AudioDeviceInfo dev : devices) {
                    int t = dev.getType();
                    if (t == AudioDeviceInfo.TYPE_BLE_HEADSET
                        || t == AudioDeviceInfo.TYPE_BLUETOOTH_SCO
                        || t == AudioDeviceInfo.TYPE_WIRED_HEADSET
                        || t == AudioDeviceInfo.TYPE_USB_HEADSET) {
                        matched = dev;
                        break;
                    }
                }
                if (matched == null) {
                    for (AudioDeviceInfo dev : devices) {
                        if (dev.getType() == AudioDeviceInfo.TYPE_BUILTIN_EARPIECE) {
                            matched = dev;
                            break;
                        }
                    }
                }
            }
            if (matched != null) {
                am.setCommunicationDevice(matched);
            } else {
                am.setSpeakerphoneOn(speakerOn);
            }
        } else {
            am.setSpeakerphoneOn(speakerOn);
        }
    }

    private void applyCallSpeakerRouteOnly(final boolean speakerOn) {
        try {
            if (!isInCallAudioMode) {
                return;
            }
            AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
            if (am == null) {
                return;
            }
            applyCallSpeakerDevice(am, speakerOn);
        } catch (Exception ignored) {
            // Audio device routing unavailable on this emulator/device
        }
    }

    @SuppressWarnings("deprecation")
    private void applyCallAudioRoute(final boolean speakerOn, final boolean inCall) {
        try {
            AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
            if (am == null) {
                return;
            }
            if (!inCall) {
                isInCallAudioMode = false;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    am.clearCommunicationDevice();
                } else {
                    am.setSpeakerphoneOn(false);
                }
                am.setMode(AudioManager.MODE_NORMAL);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    if (activeCallAudioFocusRequest != null) {
                        am.abandonAudioFocusRequest(activeCallAudioFocusRequest);
                        activeCallAudioFocusRequest = null;
                    }
                } else {
                    am.abandonAudioFocus(callFocusChangeListener);
                }
                return;
            }

            if (!isInCallAudioMode || am.getMode() != AudioManager.MODE_IN_COMMUNICATION) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    if (activeCallAudioFocusRequest == null) {
                        AudioAttributes focusAttrs = new AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                            .build();
                        activeCallAudioFocusRequest = new AudioFocusRequest.Builder(
                            AudioManager.AUDIOFOCUS_GAIN_TRANSIENT
                        )
                            .setAudioAttributes(focusAttrs)
                            .setOnAudioFocusChangeListener(callFocusChangeListener)
                            .build();
                    }
                    am.requestAudioFocus(activeCallAudioFocusRequest);
                } else {
                    am.requestAudioFocus(
                        callFocusChangeListener,
                        AudioManager.STREAM_VOICE_CALL,
                        AudioManager.AUDIOFOCUS_GAIN_TRANSIENT
                    );
                }
                am.setMode(AudioManager.MODE_IN_COMMUNICATION);
                isInCallAudioMode = true;
            }

            applyCallSpeakerDevice(am, speakerOn);
        } catch (Exception ignored) {
            // Audio device routing unavailable on this emulator/device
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

        // Ensure Android 15+ edge-to-edge shrinks the WebView smoothly when the keyboard opens
        android.view.View rootContent = findViewById(android.R.id.content);
        if (rootContent != null) {
            ViewCompat.setOnApplyWindowInsetsListener(rootContent, (view, windowInsets) -> {
                boolean imeVisible = windowInsets.isVisible(WindowInsetsCompat.Type.ime());
                Insets imeInsets = windowInsets.getInsets(WindowInsetsCompat.Type.ime());
                Insets systemBarInsets = windowInsets.getInsets(WindowInsetsCompat.Type.systemBars());
                int bottomPadding = imeVisible ? Math.max(0, imeInsets.bottom - systemBarInsets.bottom) : 0;
                if (view.getPaddingBottom() != bottomPadding) {
                    view.setPadding(0, 0, 0, bottomPadding);
                }
                return windowInsets;
            });
            ViewCompat.requestApplyInsets(rootContent);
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
            webView.setWebChromeClient(new VibeWebChromeClient(getBridge()));
            webView.getSettings().setMediaPlaybackRequiresUserGesture(false);
            webView.addJavascriptInterface(new VibeAndroidBridge(), "VibeAndroidBridge");
        }

        activeInstance = this;
        fetchFcmTokenAsync();

        captureCallIntent(getIntent());
        captureConversationIntent(getIntent());
        captureInviteIntent(getIntent());
        captureShareIntent(getIntent());
    }

    @Override
    public void onStart() {
        super.onStart();
        isAppInForeground = true;
        sendNativePresenceSync(true);
        dispatchLifecycleEvent("active");
    }

    @Override
    public void onStop() {
        isAppInForeground = false;
        sendNativePresenceSync(false);
        dispatchLifecycleEvent("background");
        super.onStop();
    }

    @Override
    public void onDestroy() {
        isAppInForeground = false;
        if (activeInstance == this) {
            activeInstance = null;
        }
        for (PermissionRequest req : pendingWebViewMicRequests) {
            try { req.deny(); } catch (Exception ignored) {}
        }
        pendingWebViewMicRequests.clear();
        try {
            stopService(new Intent(this, VibeCallForegroundService.class));
        } catch (Exception ignored) {
            // Ignore service stop error on destroy
        }
        applyCallAudioRoute(false, false);
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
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
        } else if (requestCode == REQ_CALL_MEDIA) {
            final boolean audioGranted = ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.RECORD_AUDIO
            ) == PackageManager.PERMISSION_GRANTED;
            final List<PermissionRequest> pending = new ArrayList<>(pendingWebViewMicRequests);
            pendingWebViewMicRequests.clear();
            for (PermissionRequest req : pending) {
                try {
                    if (audioGranted) {
                        req.grant(new String[] { PermissionRequest.RESOURCE_AUDIO_CAPTURE });
                    } else {
                        req.deny();
                    }
                } catch (Exception ignored) {
                    // Request already canceled or WebView destroyed
                }
            }
            dispatchMediaPermissionEvent(resolveCallMediaPermissionStatus());
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (captureCallIntent(intent)) {
            dispatchJsEvent("vibe-native-call-action");
        }
        if (captureConversationIntent(intent)) {
            dispatchJsEvent("vibe-open-conversation");
        }
        if (captureInviteIntent(intent)) {
            dispatchJsEvent("vibe-native-invite");
        }
        if (captureShareIntent(intent)) {
            dispatchJsEvent("vibe-shared-text");
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_INSTALL_APK) {
            if (resultCode == RESULT_CANCELED) {
                emitUpdateEvent(
                    "ready_to_install",
                    100,
                    0,
                    0,
                    "Installation was not completed. Tap Install Update whenever you are ready.",
                    "install_cancelled"
                );
            }
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        if (pendingInstallAfterPermission) {
            pendingInstallAfterPermission = false;
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || getPackageManager().canRequestPackageInstalls()) {
                launchApkInstaller();
            } else {
                emitUpdateEvent(
                    "permission_required",
                    100,
                    0,
                    0,
                    "Install unknown apps permission is still disabled. Enable it to install the update.",
                    "install_permission_required"
                );
            }
        }
        if (hasPendingCallAction()) {
            dispatchJsEvent("vibe-native-call-action");
        }
        if (hasPendingConversationId()) {
            dispatchJsEvent("vibe-open-conversation");
        }
        if (hasPendingInviteUsername()) {
            dispatchJsEvent("vibe-native-invite");
        }
        if (hasPendingSharedText()) {
            dispatchJsEvent("vibe-shared-text");
        }
        String cachedFcmToken = getSharedPreferences(PREFS_NAME, MODE_PRIVATE).getString(KEY_FCM_TOKEN, "");
        if (cachedFcmToken == null || cachedFcmToken.trim().isEmpty()) {
            fetchFcmTokenAsync();
        }
    }

    private boolean hasPendingSharedText() {
        synchronized (sharedLock) {
            return pendingSharedText != null && !pendingSharedText.isEmpty();
        }
    }

    private boolean captureShareIntent(Intent intent) {
        if (intent == null) return false;
        String action = intent.getAction();
        String type = intent.getType();
        if (!Intent.ACTION_SEND.equals(action) || type == null || !type.startsWith("text/")) {
            return false;
        }
        String shared = intent.getStringExtra(Intent.EXTRA_TEXT);
        if (shared == null || shared.trim().isEmpty()) {
            return false;
        }
        String normalized = shared.trim();
        if (normalized.length() > 4000) {
            normalized = normalized.substring(0, 4000);
        }
        synchronized (sharedLock) {
            pendingSharedText = normalized;
        }
        intent.removeExtra(Intent.EXTRA_TEXT);
        intent.setAction(null);
        return true;
    }

    private boolean hasPendingCallAction() {
        synchronized (callActionLock) {
            return pendingCallActionJson != null && !pendingCallActionJson.isEmpty();
        }
    }

    private boolean hasPendingConversationId() {
        synchronized (convLock) {
            return pendingConversationId != null && !pendingConversationId.isEmpty();
        }
    }

    private boolean captureConversationIntent(Intent intent) {
        if (intent == null) return false;
        String convId = intent.getStringExtra(EXTRA_CONVERSATION_ID);
        if (convId == null || convId.trim().isEmpty()) {
            return false;
        }
        synchronized (convLock) {
            pendingConversationId = convId.trim();
        }
        intent.removeExtra(EXTRA_CONVERSATION_ID);
        return true;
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
            }
            if (candidate == null || candidate.isEmpty()) {
                candidate = data.getQueryParameter("invite");
            }
            if (candidate == null || candidate.isEmpty()) {
                candidate = data.getQueryParameter("u");
            }
        } else if ("https".equals(data.getScheme())) {
            candidate = data.getQueryParameter("invite");
            if (candidate == null || candidate.isEmpty()) {
                candidate = data.getQueryParameter("u");
            }
            if (candidate == null || candidate.isEmpty()) {
                String path = data.getPath();
                if (path != null) {
                    String[] parts = path.split("/");
                    for (int i = 0; i < parts.length - 1; i++) {
                        if ("invite".equalsIgnoreCase(parts[i]) && !parts[i + 1].isEmpty()) {
                            candidate = parts[i + 1];
                            break;
                        }
                    }
                }
            }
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

    private boolean captureCallIntent(Intent intent) {
        if (intent == null) return false;
        String callId = intent.getStringExtra(EXTRA_CALL_ID);
        String action = intent.getStringExtra(EXTRA_CALL_ACTION);
        if (callId == null || callId.isEmpty() || action == null || action.isEmpty()) {
            return false;
        }
        cancelIncomingCallNotification(this, callId);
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
  console.log('✓ Configured MainActivity.java with FCM token bridge, call notifications, predictive back, invite deep links & 15 dynamic icons');
}

// 2b. Write VibeFirebaseMessagingService.java for background/terminated FCM push handling + device-level delivery acks
function patchFirebaseMessagingService() {
  const javaDir = path.join(mainDir, 'java', 'com', 'vibe', 'messaging');
  const servicePath = path.join(javaDir, 'VibeFirebaseMessagingService.java');
  fs.mkdirSync(javaDir, { recursive: true });

  const serviceSource = `package com.vibe.messaging;

import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.net.Uri;
import androidx.annotation.NonNull;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import org.json.JSONObject;

public class VibeFirebaseMessagingService extends FirebaseMessagingService {

    @Override
    public void onNewToken(@NonNull final String token) {
        super.onNewToken(token);
        String clean = token.trim();
        if (clean.isEmpty()) return;
        getSharedPreferences(MainActivity.PREFS_NAME, MODE_PRIVATE)
            .edit()
            .putString(MainActivity.KEY_FCM_TOKEN, clean)
            .apply();
        MainActivity.notifyFcmTokenRefreshed(clean);
    }

    @Override
    public void onMessageReceived(@NonNull final RemoteMessage remoteMessage) {
        super.onMessageReceived(remoteMessage);
        Map<String, String> data = remoteMessage.getData();
        if (data == null || data.isEmpty()) {
            return;
        }

        SharedPreferences prefs = getSharedPreferences(MainActivity.PREFS_NAME, MODE_PRIVATE);
        String myUid = sanitizeId(prefs.getString(MainActivity.KEY_PRESENCE_UID, null));
        String type = safeStr(data.get("type"));
        String senderId = sanitizeId(data.get("senderId"));
        String conversationId = sanitizeId(data.get("conversationId"));
        String messageId = sanitizeId(data.get("messageId"));

        // Never notify or ack our own messages
        if (myUid != null && myUid.equals(senderId)) {
            return;
        }

        if ("call_ended".equals(type)) {
            String callId = sanitizeId(data.get("callId"));
            MainActivity.cancelIncomingCallNotification(this, callId);
            return;
        }

        // When UI is actively running in foreground, live Firestore listeners handle sounds, banners,
        // notifications AND delivery acknowledgements — return early to prevent duplicate writes & alerts.
        if (MainActivity.isAppInForeground) {
            return;
        }

        // Suppress duplicate notification if the user is already viewing this exact conversation
        // (e.g. during transient split-screen or activity focus transitions).
        String activeConv = safeStr(MainActivity.activeConversationId);
        if ("message".equals(type) && conversationId != null && !activeConv.isEmpty() && activeConv.equals(conversationId)) {
            return;
        }

        // Strict State 2: Record recipient device delivery ONLY when VIBE wakes in background via FCM
        if ("message".equals(type) && myUid != null && conversationId != null && messageId != null) {
            acknowledgeMessageDeliveredRest(prefs, conversationId, messageId, myUid);
        }

        if ("call".equals(type)) {
            String callId = safeStr(data.get("callId"));
            if (callId.isEmpty()) return;
            String createdAtMsRaw = safeStr(data.get("createdAtMs"));
            if (!createdAtMsRaw.isEmpty()) {
                try {
                    long createdMs = Long.parseLong(createdAtMsRaw);
                    if (createdMs > 0 && (System.currentTimeMillis() - createdMs) > 120_000L) {
                        return;
                    }
                } catch (NumberFormatException ignored) {
                    // ignore unparseable timestamp
                }
            }
            String callerName = safeStr(data.get("callerName"));
            String callerPhotoUrl = safeStr(data.get("callerPhotoUrl"));
            Bitmap avatar = MainActivity.fetchAvatarBitmapStatic(callerPhotoUrl);
            MainActivity.showIncomingCallNotificationFromContext(
                this,
                callId,
                callerName.isEmpty() ? "VIBE Caller" : callerName,
                "voice",
                avatar
            );
            return;
        }

        if (!MainActivity.hasNotificationPermission(this)) {
            return;
        }

        String title = safeStr(data.get("title"));
        String body = safeStr(data.get("body"));
        String tag = safeStr(data.get("tag"));
        String channelType;
        if ("friend_request".equals(type) || "friend".equals(type)) {
            channelType = "friend";
        } else if ("status".equals(type) || "update".equals(type)) {
            channelType = "update";
        } else {
            channelType = "message";
        }

        MainActivity.showNotificationFromContext(
            this,
            title.isEmpty() ? "VIBE" : title,
            body.isEmpty() ? "New notification on VIBE" : body,
            channelType,
            conversationId != null ? conversationId : "",
            tag
        );
    }

    private void acknowledgeMessageDeliveredRest(
        final SharedPreferences prefs,
        final String conversationId,
        final String messageId,
        final String uid
    ) {
        String projectId = sanitizeId(prefs.getString(MainActivity.KEY_PRESENCE_PROJECT_ID, null));
        String databaseId = sanitizeDb(prefs.getString(MainActivity.KEY_PRESENCE_DATABASE_ID, "(default)"));
        String idToken = safeStr(prefs.getString(MainActivity.KEY_PRESENCE_ID_TOKEN, ""));
        if (projectId == null || databaseId == null || idToken.isEmpty()) {
            return;
        }

        int code = commitDeliveryTransform(projectId, databaseId, conversationId, messageId, uid, idToken);
        if (code == 401 || code == 403) {
            String freshToken = refreshFirebaseIdToken(prefs);
            if (freshToken != null && !freshToken.isEmpty()) {
                commitDeliveryTransform(projectId, databaseId, conversationId, messageId, uid, freshToken);
            }
        }
    }

    private int commitDeliveryTransform(
        final String projectId,
        final String databaseId,
        final String conversationId,
        final String messageId,
        final String uid,
        final String idToken
    ) {
        HttpURLConnection conn = null;
        try {
            String endpoint =
                "https://firestore.googleapis.com/v1/projects/"
                    + Uri.encode(projectId)
                    + "/databases/"
                    + Uri.encode(databaseId)
                    + "/documents:commit";
            String docName =
                "projects/" + projectId
                    + "/databases/" + databaseId
                    + "/documents/conversations/" + conversationId
                    + "/messages/" + messageId;

            String jsonBody =
                "{\\"writes\\":[{\\"transform\\":{\\"document\\":" + JSONObject.quote(docName)
                    + ",\\"fieldTransforms\\":["
                    + "{\\"fieldPath\\":\\"deliveredTo\\",\\"appendMissingElements\\":{\\"values\\":[{\\"stringValue\\":" + JSONObject.quote(uid) + "}]}},"
                    + "{\\"fieldPath\\":\\"deliveredAt." + uid + "\\",\\"setToServerValue\\":\\"REQUEST_TIME\\"},"
                    + "{\\"fieldPath\\":\\"updatedAt\\",\\"setToServerValue\\":\\"REQUEST_TIME\\"}"
                    + "]}}]}";

            URL url = new URL(endpoint);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(4500);
            conn.setReadTimeout(4500);
            conn.setDoOutput(true);
            conn.setRequestProperty("Authorization", "Bearer " + idToken);
            conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8");

            byte[] payload = jsonBody.getBytes(StandardCharsets.UTF_8);
            conn.setFixedLengthStreamingMode(payload.length);
            try (OutputStream os = conn.getOutputStream()) {
                os.write(payload);
                os.flush();
            }
            return conn.getResponseCode();
        } catch (Exception ignored) {
            return -1;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    static String refreshFirebaseIdToken(final SharedPreferences prefs) {
        String apiKey = safeStr(prefs.getString(MainActivity.KEY_FIREBASE_API_KEY, ""));
        String refreshToken = safeStr(prefs.getString(MainActivity.KEY_FIREBASE_REFRESH_TOKEN, ""));
        if (apiKey.isEmpty() || refreshToken.isEmpty()) {
            return null;
        }

        HttpURLConnection conn = null;
        try {
            URL url = new URL("https://securetoken.googleapis.com/v1/token?key=" + Uri.encode(apiKey));
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(4500);
            conn.setReadTimeout(4500);
            conn.setDoOutput(true);
            conn.setRequestProperty("Content-Type", "application/x-www-form-urlencoded; charset=UTF-8");

            String body = "grant_type=refresh_token&refresh_token=" + Uri.encode(refreshToken);
            byte[] payload = body.getBytes(StandardCharsets.UTF_8);
            conn.setFixedLengthStreamingMode(payload.length);
            try (OutputStream os = conn.getOutputStream()) {
                os.write(payload);
                os.flush();
            }

            if (conn.getResponseCode() != 200) {
                return null;
            }
            try (InputStream is = conn.getInputStream();
                 ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
                byte[] buf = new byte[2048];
                int n;
                while ((n = is.read(buf)) != -1) {
                    baos.write(buf, 0, n);
                }
                JSONObject json = new JSONObject(baos.toString(StandardCharsets.UTF_8.name()));
                String nextToken = safeStr(json.optString("id_token", ""));
                String nextRefresh = safeStr(json.optString("refresh_token", ""));
                if (!nextToken.isEmpty()) {
                    SharedPreferences.Editor editor = prefs.edit();
                    editor.putString(MainActivity.KEY_PRESENCE_ID_TOKEN, nextToken);
                    if (!nextRefresh.isEmpty()) {
                        editor.putString(MainActivity.KEY_FIREBASE_REFRESH_TOKEN, nextRefresh);
                    }
                    editor.apply();
                    return nextToken;
                }
            }
        } catch (Exception ignored) {
            return null;
        } finally {
            if (conn != null) conn.disconnect();
        }
        return null;
    }

    private static String safeStr(final String raw) {
        return raw != null ? raw.trim() : "";
    }

    private static String sanitizeId(final String raw) {
        if (raw == null) return null;
        String clean = raw.trim().replaceAll("[^a-zA-Z0-9_-]", "");
        return clean.isEmpty() ? null : clean;
    }

    private static String sanitizeDb(final String raw) {
        if (raw == null) return null;
        String clean = raw.trim().replaceAll("[^a-zA-Z0-9._()-]", "");
        return clean.isEmpty() ? null : clean;
    }
}
`;

  fs.writeFileSync(servicePath, serviceSource, 'utf8');
  console.log('✓ Created VibeFirebaseMessagingService.java for background FCM alerts & delivery acks');
}

// 2c. Write VibeCallForegroundService.java so Android keeps microphone capture alive when screen turns off or app is backgrounded during calls
function patchCallForegroundService() {
  const javaDir = path.join(mainDir, 'java', 'com', 'vibe', 'messaging');
  const servicePath = path.join(javaDir, 'VibeCallForegroundService.java');
  fs.mkdirSync(javaDir, { recursive: true });

  const source = `package com.vibe.messaging;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

public class VibeCallForegroundService extends Service {
    static final String EXTRA_PEER_NAME = "vibe_call_peer_name";
    private static final int FGS_NOTIFICATION_ID = 77002;
    private static final String CHANNEL_ACTIVE_CALL = "vibe_active_call";

    @Override
    public IBinder onBind(final Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(final Intent intent, final int flags, final int startId) {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
                != PackageManager.PERMISSION_GRANTED) {
            stopSelf();
            return START_NOT_STICKY;
        }

        ensureActiveCallChannel();

        String rawPeer = intent != null ? intent.getStringExtra(EXTRA_PEER_NAME) : "";
        String peerName = rawPeer != null ? rawPeer.trim() : "";
        String bodyText = peerName.isEmpty()
            ? "Voice call in progress · Microphone active"
            : "Voice call with " + peerName + " · Microphone active";

        int pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            pendingFlags |= PendingIntent.FLAG_IMMUTABLE;
        }

        Intent returnIntent = new Intent(this, MainActivity.class);
        returnIntent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent returnPending = PendingIntent.getActivity(this, 7705, returnIntent, pendingFlags);

        Notification notification = new NotificationCompat.Builder(this, CHANNEL_ACTIVE_CALL)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle("VIBE Voice Call")
            .setContentText(bodyText)
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(returnPending)
            .build();

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                startForeground(
                    FGS_NOTIFICATION_ID,
                    notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
                );
            } else {
                startForeground(FGS_NOTIFICATION_ID, notification);
            }
        } catch (Exception ignored) {
            stopSelf();
            return START_NOT_STICKY;
        }
        return START_NOT_STICKY;
    }

    @Override
    public void onTaskRemoved(final Intent rootIntent) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                stopForeground(STOP_FOREGROUND_REMOVE);
            } else {
                stopForeground(true);
            }
        } catch (Exception ignored) {
            // ignore
        }
        stopSelf();
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public void onDestroy() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                stopForeground(STOP_FOREGROUND_REMOVE);
            } else {
                stopForeground(true);
            }
        } catch (Exception ignored) {
            // ignore
        }
        super.onDestroy();
    }

    private void ensureActiveCallChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager == null) return;
        NotificationChannel channel = new NotificationChannel(
            CHANNEL_ACTIVE_CALL,
            "Active Voice Calls",
            NotificationManager.IMPORTANCE_LOW
        );
        channel.setDescription("Ongoing status indicator while microphone is active during VIBE calls");
        channel.setShowBadge(false);
        manager.createNotificationChannel(channel);
    }
}
`;

  fs.writeFileSync(servicePath, source, 'utf8');
  console.log('✓ Created VibeCallForegroundService.java with microphone foregroundServiceType');
}

// 2d. Write VibeCallActionReceiver.java so tapping Decline on an incoming call notification works silently without opening MainActivity
function patchCallActionReceiver() {
  const javaDir = path.join(mainDir, 'java', 'com', 'vibe', 'messaging');
  const receiverPath = path.join(javaDir, 'VibeCallActionReceiver.java');
  fs.mkdirSync(javaDir, { recursive: true });

  const source = `package com.vibe.messaging;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

public class VibeCallActionReceiver extends BroadcastReceiver {
    private static final ExecutorService DECLINE_EXECUTOR = Executors.newSingleThreadExecutor();

    @Override
    public void onReceive(final Context context, final Intent intent) {
        if (context == null || intent == null) return;
        final String rawCallId = intent.getStringExtra(MainActivity.EXTRA_CALL_ID);
        MainActivity.cancelIncomingCallNotification(context, rawCallId);

        final String cleanCallId = sanitizeId(rawCallId);
        if (cleanCallId == null) return;

        final PendingResult pendingResult = goAsync();
        DECLINE_EXECUTOR.execute(() -> {
            try {
                SharedPreferences prefs = context.getSharedPreferences(MainActivity.PREFS_NAME, Context.MODE_PRIVATE);
                String projectId = sanitizeId(prefs.getString(MainActivity.KEY_PRESENCE_PROJECT_ID, null));
                String databaseId = sanitizeDb(prefs.getString(MainActivity.KEY_PRESENCE_DATABASE_ID, "(default)"));
                String idToken = prefs.getString(MainActivity.KEY_PRESENCE_ID_TOKEN, "");
                if (projectId == null || databaseId == null || idToken == null || idToken.trim().isEmpty()) {
                    return;
                }

                int code = commitDecline(projectId, databaseId, cleanCallId, idToken.trim());
                if (code == 401 || code == 403) {
                    String freshToken = VibeFirebaseMessagingService.refreshFirebaseIdToken(prefs);
                    if (freshToken != null && !freshToken.isEmpty()) {
                        commitDecline(projectId, databaseId, cleanCallId, freshToken);
                    }
                }
            } catch (Exception ignored) {
                // Best-effort silent decline
            } finally {
                pendingResult.finish();
            }
        });
    }

    private static int commitDecline(
        final String projectId,
        final String databaseId,
        final String callId,
        final String idToken
    ) {
        HttpURLConnection conn = null;
        try {
            String endpoint =
                "https://firestore.googleapis.com/v1/projects/"
                    + Uri.encode(projectId)
                    + "/databases/"
                    + Uri.encode(databaseId)
                    + "/documents:commit";
            String docName =
                "projects/" + projectId + "/databases/" + databaseId + "/documents/calls/" + callId;

            String jsonBody =
                "{\\"writes\\":[{\\"update\\":{\\"name\\":"
                    + JSONObject.quote(docName)
                    + ",\\"fields\\":{\\"status\\":{\\"stringValue\\":\\"declined\\"}}},"
                    + "\\"updateMask\\":{\\"fieldPaths\\":[\\"status\\"]},"
                    + "\\"updateTransforms\\":[{\\"fieldPath\\":\\"updatedAt\\",\\"setToServerValue\\":\\"REQUEST_TIME\\"}]}]}";

            URL url = new URL(endpoint);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(4500);
            conn.setReadTimeout(4500);
            conn.setDoOutput(true);
            conn.setRequestProperty("Authorization", "Bearer " + idToken);
            conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8");

            byte[] payload = jsonBody.getBytes(StandardCharsets.UTF_8);
            conn.setFixedLengthStreamingMode(payload.length);
            try (OutputStream os = conn.getOutputStream()) {
                os.write(payload);
                os.flush();
            }
            return conn.getResponseCode();
        } catch (Exception ignored) {
            return -1;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private static String sanitizeId(final String raw) {
        if (raw == null) return null;
        String clean = raw.trim().replaceAll("[^a-zA-Z0-9_-]", "");
        return clean.isEmpty() ? null : clean;
    }

    private static String sanitizeDb(final String raw) {
        if (raw == null) return null;
        String clean = raw.trim().replaceAll("[^a-zA-Z0-9._()-]", "");
        return clean.isEmpty() ? null : clean;
    }
}
`;

  fs.writeFileSync(receiverPath, source, 'utf8');
  console.log('✓ Created VibeCallActionReceiver.java for silent background call Decline');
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

  const neonSquareIcon = path.join(rootDir, 'scripts', 'android-icons', 'ic_vibe_chevron_neon.png');
  const foregroundIcon = fs.existsSync(neonSquareIcon) ? neonSquareIcon : sourceIcon;

  let copied = 0;
  if (fs.existsSync(sourceIcon)) {
    for (const dir of mipmapDirs) {
      for (const targetName of ['ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png']) {
        const targetPath = path.join(dir, targetName);
        if (fs.existsSync(targetPath)) {
          fs.copyFileSync(
            targetName === 'ic_launcher_foreground.png' ? foregroundIcon : sourceIcon,
            targetPath
          );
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
    <color name="ic_launcher_background">#070b19</color>
</resources>
`;
  fs.writeFileSync(launcherBgPath, launcherBgXml, 'utf8');

  // Ensure user-visible app name on Android launcher & App Info is always "VIBE"
  const stringsPath = path.join(valuesDir, 'strings.xml');
  if (fs.existsSync(stringsPath)) {
    let stringsXml = fs.readFileSync(stringsPath, 'utf8');
    stringsXml = stringsXml.replace(
      /<string name="app_name">[^<]*<\/string>/,
      '<string name="app_name">VIBE</string>'
    );
    stringsXml = stringsXml.replace(
      /<string name="title_activity_main">[^<]*<\/string>/,
      '<string name="title_activity_main">VIBE</string>'
    );
    fs.writeFileSync(stringsPath, stringsXml, 'utf8');
  }
  // Ensure Capacitor FileProvider exposes cache-path "updates/" for secure content:// APK installs
  const xmlDir = path.join(resDir, 'xml');
  fs.mkdirSync(xmlDir, { recursive: true });
  const filePathsPath = path.join(xmlDir, 'file_paths.xml');
  if (fs.existsSync(filePathsPath)) {
    let fp = fs.readFileSync(filePathsPath, 'utf8');
    if (!fp.includes('path="updates/"')) {
      fp = fp.replace(
        '</paths>',
        '    <cache-path name="vibe_updates" path="updates/" />\n</paths>'
      );
      fs.writeFileSync(filePathsPath, fp, 'utf8');
    }
  } else {
    const defaultFp = `<?xml version="1.0" encoding="utf-8"?>
<paths xmlns:android="http://schemas.android.com/apk/res/android">
    <external-path name="my_images" path="." />
    <cache-path name="my_cache_images" path="." />
    <cache-path name="vibe_updates" path="updates/" />
</paths>
`;
    fs.writeFileSync(filePathsPath, defaultFp, 'utf8');
  }
  console.log('✓ Updated Android values/colors.xml, ic_launcher_background.xml, file_paths.xml & app_name=VIBE');
}

// 5. Patch android/app/build.gradle for CI versioning & optional release signing
function patchBuildGradle() {
  if (!fs.existsSync(buildGradlePath)) {
    throw new Error(`build.gradle not found at ${buildGradlePath}`);
  }
  let gradle = fs.readFileSync(buildGradlePath, 'utf8');

  let defaultVersionName = '1.1.1';
  let defaultVersionCode = '10102';
  try {
    const vCfg = JSON.parse(fs.readFileSync(path.join(rootDir, 'version.json'), 'utf8'));
    if (vCfg.androidVersionName || vCfg.versionName) {
      defaultVersionName = String(vCfg.androidVersionName || vCfg.versionName);
    }
    if (vCfg.versionCode) defaultVersionCode = String(vCfg.versionCode);
  } catch {
    // Fallback to defaults if version.json is missing
  }

  const parsedCode = Number.parseInt(
    process.env.VIBE_VERSION_CODE || process.env.GITHUB_RUN_NUMBER || defaultVersionCode,
    10
  );
  const versionCode = Number.isFinite(parsedCode) && parsedCode >= 1 ? parsedCode : 10102;
  const versionName = (
    process.env.VIBE_ANDROID_VERSION_NAME ||
    process.env.VIBE_VERSION_NAME ||
    defaultVersionName
  ).replace(/[^0-9A-Za-z._-]/g, '');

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

  if (!gradle.includes('com.google.firebase:firebase-messaging')) {
    gradle = gradle.replace(
      /dependencies\s*\{/,
      `dependencies {\n    implementation 'com.google.firebase:firebase-messaging:24.1.0'`
    );
  }

  // Strip Capacitor's silent try/catch block and any legacy conditional wrapper so
  // missing/invalid google-services.json or plugin errors fail Gradle immediately.
  const silentGoogleServicesTryBlock =
    /\ntry\s*\{\s*def\s+servicesJSON\s*=\s*file\(['"]google-services\.json['"]\)\s*if\s*\(\s*servicesJSON\.text\s*\)\s*\{\s*apply\s+plugin:\s*['"]com\.google\.gms\.google-services['"]\s*\}\s*\}\s*catch\s*\([^)]*\)\s*\{[^}]*\}\s*/g;
  gradle = gradle.replace(silentGoogleServicesTryBlock, '\n');

  const legacyConditionalGoogleServicesBlock =
    /\n(?:\/\/[^\n]*google[\s-]services[^\n]*\n)?if\s*\(\s*file\(['"]google-services\.json['"]\)\.exists\(\)\s*\)\s*\{\s*apply\s+plugin:\s*['"]com\.google\.gms\.google-services['"]\s*\}\s*/gi;
  gradle = gradle.replace(legacyConditionalGoogleServicesBlock, '\n');

  if (!/^\s*apply\s+plugin:\s*['"]com\.google\.gms\.google-services['"]\s*$/m.test(gradle)) {
    gradle =
      gradle.trimEnd() +
      `\n\n// Apply Google Services unconditionally so FirebaseInitProvider resources are always generated\napply plugin: 'com.google.gms.google-services'\n`;
  }

  fs.writeFileSync(buildGradlePath, gradle, 'utf8');

  const rootBuildGradlePath = path.join(androidDir, 'build.gradle');
  if (fs.existsSync(rootBuildGradlePath)) {
    let rootGradle = fs.readFileSync(rootBuildGradlePath, 'utf8');
    if (!rootGradle.includes('com.google.gms:google-services')) {
      const updatedRootGradle = rootGradle.replace(
        /(buildscript\s*\{[\s\S]*?dependencies\s*\{)/,
        `$1\n        classpath 'com.google.gms:google-services:4.4.2'`
      );
      if (updatedRootGradle === rootGradle) {
        throw new Error('Could not find buildscript dependencies block in android/build.gradle');
      }
      fs.writeFileSync(rootBuildGradlePath, updatedRootGradle, 'utf8');
    }
  }

  console.log(`✓ Configured android/app/build.gradle (v${versionName}, code ${versionCode}, firebase-messaging, google-services)`);
}

patchManifest();
patchMainActivity();
patchFirebaseMessagingService();
patchCallForegroundService();
patchCallActionReceiver();
copyLauncherIcons();
patchColorsXml();
patchBuildGradle();
console.log('✓ Android project configuration complete.');
