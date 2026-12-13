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

  fs.writeFileSync(manifestPath, xml, 'utf8');
  console.log('✓ Patched AndroidManifest.xml permissions & keyboard resize mode');
}

// 2. Patch MainActivity.java to enable WebRTC camera/mic permissions inside WebView & dark bars
function patchMainActivity() {
  const javaDir = path.join(mainDir, 'java', 'com', 'vibe', 'messaging');
  const mainActivityPath = path.join(javaDir, 'MainActivity.java');
  fs.mkdirSync(javaDir, { recursive: true });

  const javaSource = `package com.vibe.messaging;

import android.Manifest;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.os.Bundle;
import android.webkit.PermissionRequest;
import android.webkit.WebView;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.view.WindowCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import java.util.ArrayList;
import java.util.List;

public class MainActivity extends BridgeActivity {
    private static final int MEDIA_PERMISSION_CODE = 1001;
    private PermissionRequest pendingWebPermissionRequest = null;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Match VIBE dark launch aesthetic for system bars
        getWindow().setStatusBarColor(Color.parseColor("#0b0f19"));
        getWindow().setNavigationBarColor(Color.parseColor("#0b0f19"));
        WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView())
            .setAppearanceLightStatusBars(false);

        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView webView = getBridge().getWebView();
            webView.setBackgroundColor(Color.parseColor("#0b0f19"));
            webView.setWebChromeClient(new BridgeWebChromeClient(getBridge()) {
                @Override
                public void onPermissionRequest(final PermissionRequest request) {
                    runOnUiThread(() -> handleWebViewPermissionRequest(request));
                }
            });
        }
    }

    private void handleWebViewPermissionRequest(PermissionRequest request) {
        List<String> needed = new ArrayList<>();
        for (String res : request.getResources()) {
            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res)
                && ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA)
                    != PackageManager.PERMISSION_GRANTED) {
                needed.add(Manifest.permission.CAMERA);
            }
            if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)
                && ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
                    != PackageManager.PERMISSION_GRANTED) {
                needed.add(Manifest.permission.RECORD_AUDIO);
            }
        }

        if (needed.isEmpty()) {
            request.grant(request.getResources());
        } else {
            pendingWebPermissionRequest = request;
            ActivityCompat.requestPermissions(
                this,
                needed.toArray(new String[0]),
                MEDIA_PERMISSION_CODE
            );
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == MEDIA_PERMISSION_CODE && pendingWebPermissionRequest != null) {
            boolean allGranted = grantResults.length > 0;
            for (int result : grantResults) {
                if (result != PackageManager.PERMISSION_GRANTED) {
                    allGranted = false;
                    break;
                }
            }
            if (allGranted) {
                pendingWebPermissionRequest.grant(pendingWebPermissionRequest.getResources());
            } else {
                pendingWebPermissionRequest.deny();
            }
            pendingWebPermissionRequest = null;
        }
    }
}
`;

  fs.writeFileSync(mainActivityPath, javaSource, 'utf8');
  console.log('✓ Configured MainActivity.java with WebRTC mic/camera permissions & dark theme');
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

// 4. Configure dark splash/theme colors in res/values/colors.xml
function patchColorsXml() {
  const valuesDir = path.join(resDir, 'values');
  fs.mkdirSync(valuesDir, { recursive: true });
  const colorsPath = path.join(valuesDir, 'colors.xml');

  const colorsXml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="colorPrimary">#0b0f19</color>
    <color name="colorPrimaryDark">#0b0f19</color>
    <color name="colorAccent">#3b82f6</color>
    <color name="ic_launcher_background">#0b0f19</color>
</resources>
`;
  fs.writeFileSync(colorsPath, colorsXml, 'utf8');
  console.log('✓ Updated Android values/colors.xml for dark opening screen');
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
      `    signingConfigs {
        release {
            if (System.getenv("VIBE_KEYSTORE_FILE") != null) {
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
