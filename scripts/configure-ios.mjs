import fs from 'fs';
import path from 'path';

const rootDir = process.cwd();
const iosDir = path.join(rootDir, 'ios');
const appDir = path.join(iosDir, 'App', 'App');
const infoPlistPath = path.join(appDir, 'Info.plist');
const pbxprojPath = path.join(iosDir, 'App', 'App.xcodeproj', 'project.pbxproj');
const assetsDir = path.join(appDir, 'Assets.xcassets');
const launchStoryboardPath = path.join(appDir, 'Base.lproj', 'LaunchScreen.storyboard');

if (!fs.existsSync(iosDir)) {
  console.error('Error: ios/ directory not found. Run "npx cap add ios" first.');
  process.exit(1);
}

function upsertPlistEntry(plist, key, valueXml) {
  const existingPattern = new RegExp(
    `\\t<key>${key}</key>\\s*(?:<string>[\\s\\S]*?</string>|<true/>|<false/>|<array>[\\s\\S]*?</array>)`,
    'm'
  );
  const replacement = `\t<key>${key}</key>\n\t${valueXml}`;
  if (existingPattern.test(plist)) {
    return plist.replace(existingPattern, replacement);
  }
  return plist.replace(/\n<\/dict>\s*<\/plist>/, `\n${replacement}\n</dict>\n</plist>`);
}

// 1. Patch Info.plist with camera, mic, photo permissions, dark launch mode & version info
function patchInfoPlist() {
  if (!fs.existsSync(infoPlistPath)) {
    throw new Error(`Info.plist not found at ${infoPlistPath}`);
  }
  let plist = fs.readFileSync(infoPlistPath, 'utf8');

  const versionName = (process.env.VIBE_VERSION_NAME || '1.0.0').replace(/^v/i, '').replace(/[^0-9.]/g, '') || '1.0.0';
  const versionCode = String(
    Number.parseInt(process.env.VIBE_VERSION_CODE || process.env.GITHUB_RUN_NUMBER || '1', 10) || 1
  );

  const entries = [
    ['CFBundleDisplayName', '<string>VIBE</string>'],
    ['CFBundleShortVersionString', `<string>${versionName}</string>`],
    ['CFBundleVersion', `<string>${versionCode}</string>`],
    ['NSCameraUsageDescription', '<string>VIBE needs camera access to capture photos, share Daily Status videos, and make video calls.</string>'],
    ['NSMicrophoneUsageDescription', '<string>VIBE needs microphone access for voice messages, video stories, and voice/video calls.</string>'],
    ['NSPhotoLibraryUsageDescription', '<string>VIBE needs photo library access so you can share photos and videos in chats, memories, and status updates.</string>'],
    ['NSPhotoLibraryAddUsageDescription', '<string>VIBE saves shared photos and media to your photo library when requested.</string>'],
    ['UIUserInterfaceStyle', '<string>Dark</string>'],
    ['UIStatusBarStyle', '<string>UIStatusBarStyleLightContent</string>'],
    ['ITSAppUsesNonExemptEncryption', '<false/>'],
    ['UIBackgroundModes', '<array>\n\t\t<string>audio</string>\n\t</array>'],
  ];

  for (const [key, valueXml] of entries) {
    plist = upsertPlistEntry(plist, key, valueXml);
  }

  fs.writeFileSync(infoPlistPath, plist, 'utf8');
  console.log(`✓ Patched iOS Info.plist (v${versionName}, build ${versionCode}) & permissions`);
}

// 2. Sync version & deployment settings in Xcode project.pbxproj
function patchXcodeProject() {
  if (!fs.existsSync(pbxprojPath)) {
    return;
  }
  let pbx = fs.readFileSync(pbxprojPath, 'utf8');
  const versionName = (process.env.VIBE_VERSION_NAME || '1.0.0').replace(/^v/i, '').replace(/[^0-9.]/g, '') || '1.0.0';
  const versionCode = String(
    Number.parseInt(process.env.VIBE_VERSION_CODE || process.env.GITHUB_RUN_NUMBER || '1', 10) || 1
  );

  pbx = pbx.replace(/MARKETING_VERSION = [^;]+;/g, `MARKETING_VERSION = ${versionName};`);
  pbx = pbx.replace(/CURRENT_PROJECT_VERSION = [^;]+;/g, `CURRENT_PROJECT_VERSION = ${versionCode};`);

  fs.writeFileSync(pbxprojPath, pbx, 'utf8');
  console.log('✓ Synced MARKETING_VERSION & CURRENT_PROJECT_VERSION in App.xcodeproj');
}

// 3. Copy VIBE PNG icon into iOS AppIcon.appiconset
function copyAppIcon() {
  const candidates = [
    path.join(rootDir, 'public', 'pwa-512x512.png'),
    path.join(rootDir, 'public', 'apple-touch-icon.png'),
    path.join(rootDir, 'public', 'pwa-192x192.png'),
  ];
  const sourceIcon = candidates.find((p) => fs.existsSync(p));
  const iconSetDir = path.join(assetsDir, 'AppIcon.appiconset');

  if (!sourceIcon || !fs.existsSync(iconSetDir)) {
    console.warn('! Skipping iOS AppIcon copy (source PNG or AppIcon.appiconset missing).');
    return;
  }

  const pngFiles = fs.readdirSync(iconSetDir).filter((f) => f.endsWith('.png'));
  if (pngFiles.length > 0) {
    for (const file of pngFiles) {
      fs.copyFileSync(sourceIcon, path.join(iconSetDir, file));
    }
    console.log(`✓ Installed VIBE app icon across ${pngFiles.length} iOS AppIcon asset(s)`);
  } else {
    fs.copyFileSync(sourceIcon, path.join(iconSetDir, 'AppIcon-512@2x.png'));
    console.log('✓ Installed VIBE app icon to AppIcon-512@2x.png');
  }
}

// 4. Match LaunchScreen.storyboard background to VIBE dark launch color (#0b0f19)
function patchLaunchScreen() {
  if (!fs.existsSync(launchStoryboardPath)) {
    return;
  }
  let xml = fs.readFileSync(launchStoryboardPath, 'utf8');
  const darkBgTag = '<color key="backgroundColor" red="0.0431" green="0.0588" blue="0.0980" alpha="1" colorSpace="custom" customColorSpace="sRGB"/>';

  if (xml.includes('key="backgroundColor"')) {
    xml = xml.replace(/<color key="backgroundColor"[^>]*\/>/g, darkBgTag);
  }
  fs.writeFileSync(launchStoryboardPath, xml, 'utf8');
  console.log('✓ Updated iOS LaunchScreen.storyboard to dark background (#0b0f19)');
}

// 5. Ensure a shared Xcode scheme exists for headless CI builds (xcodebuild -scheme App)
function ensureSharedScheme() {
  const schemesDir = path.join(iosDir, 'App', 'App.xcodeproj', 'xcshareddata', 'xcschemes');
  const schemePath = path.join(schemesDir, 'App.xcscheme');
  if (fs.existsSync(schemePath)) {
    return;
  }

  let targetId = '504EC3031FED79650016851F';
  if (fs.existsSync(pbxprojPath)) {
    const pbx = fs.readFileSync(pbxprojPath, 'utf8');
    const match = pbx.match(/([A-F0-9]{24})\s*\/\*\s*App\s*\*\/\s*=\s*\{\s*isa = PBXNativeTarget;/);
    if (match?.[1]) {
      targetId = match[1];
    }
  }

  fs.mkdirSync(schemesDir, { recursive: true });
  const schemeXml = `<?xml version="1.0" encoding="UTF-8"?>
<Scheme
   LastUpgradeVersion = "1600"
   version = "1.7">
   <BuildAction
      parallelizeBuildables = "YES"
      buildImplicitDependencies = "YES">
      <BuildActionEntries>
         <BuildActionEntry
            buildForTesting = "YES"
            buildForRunning = "YES"
            buildForProfiling = "YES"
            buildForArchiving = "YES"
            buildForAnalyzing = "YES">
            <BuildableReference
               BuildableIdentifier = "primary"
               BlueprintIdentifier = "${targetId}"
               BuildableName = "App.app"
               BlueprintName = "App"
               ReferencedContainer = "container:App.xcodeproj">
            </BuildableReference>
         </BuildActionEntry>
      </BuildActionEntries>
   </BuildAction>
   <TestAction
      buildConfiguration = "Debug"
      selectedDebuggerIdentifier = "Xcode.DebuggerFoundation.Debugger.LLDB"
      selectedLauncherIdentifier = "Xcode.DebuggerFoundation.Launcher.LLDB"
      shouldUseLaunchSchemeArgsEnv = "YES">
      <Testables>
      </Testables>
   </TestAction>
   <LaunchAction
      buildConfiguration = "Debug"
      selectedDebuggerIdentifier = "Xcode.DebuggerFoundation.Debugger.LLDB"
      selectedLauncherIdentifier = "Xcode.DebuggerFoundation.Launcher.LLDB"
      launchStyle = "0"
      useCustomWorkingDirectory = "NO"
      ignoresPersistentStateOnLaunch = "NO"
      debugDocumentVersioning = "YES"
      debugServiceExtension = "internal"
      allowLocationSimulation = "YES">
      <BuildableProductRunnable
         runnableDebuggingMode = "0">
         <BuildableReference
            BuildableIdentifier = "primary"
            BlueprintIdentifier = "${targetId}"
            BuildableName = "App.app"
            BlueprintName = "App"
            ReferencedContainer = "container:App.xcodeproj">
         </BuildableReference>
      </BuildableProductRunnable>
   </LaunchAction>
   <ProfileAction
      buildConfiguration = "Release"
      shouldUseLaunchSchemeArgsEnv = "YES"
      savedToolIdentifier = ""
      useCustomWorkingDirectory = "NO"
      debugDocumentVersioning = "YES">
      <BuildableProductRunnable
         runnableDebuggingMode = "0">
         <BuildableReference
            BuildableIdentifier = "primary"
            BlueprintIdentifier = "${targetId}"
            BuildableName = "App.app"
            BlueprintName = "App"
            ReferencedContainer = "container:App.xcodeproj">
         </BuildableReference>
      </BuildableProductRunnable>
   </ProfileAction>
   <AnalyzeAction
      buildConfiguration = "Debug">
   </AnalyzeAction>
   <ArchiveAction
      buildConfiguration = "Release"
      revealArchiveInOrganizer = "YES">
   </ArchiveAction>
</Scheme>
`;

  fs.writeFileSync(schemePath, schemeXml, 'utf8');
  console.log(`✓ Created shared Xcode scheme App.xcscheme (target ${targetId})`);
}

patchInfoPlist();
patchXcodeProject();
copyAppIcon();
patchLaunchScreen();
ensureSharedScheme();
console.log('✓ iOS project configuration complete.');
