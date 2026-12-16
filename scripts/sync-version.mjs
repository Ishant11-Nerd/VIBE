import fs from 'fs';
import path from 'path';

const rootDir = process.cwd();
const versionPath = path.join(rootDir, 'version.json');
const pkgPath = path.join(rootDir, 'package.json');
const tauriConfPath = path.join(rootDir, 'src-tauri', 'tauri.conf.json');
const cargoTomlPath = path.join(rootDir, 'src-tauri', 'Cargo.toml');

const cfg = JSON.parse(fs.readFileSync(versionPath, 'utf8'));

const cliVersion = (process.env.VIBE_VERSION_NAME || process.argv[2] || '').replace(/^v/i, '').trim();
const cliCode = process.env.VIBE_VERSION_CODE || process.argv[3] || '';

if (cliVersion) {
  if (!/^\d+\.\d+\.\d+$/.test(cliVersion)) {
    console.error(`Invalid semantic version "${cliVersion}". Expected MAJOR.MINOR.PATCH (e.g. 1.2.0).`);
    process.exit(1);
  }
  cfg.versionName = cliVersion;
  const [maj, min, pat] = cliVersion.split('.').map(Number);
  cfg.androidVersionName = pat === 0 ? `${maj}.${min}` : cliVersion;
  cfg.releaseLabel = `VIBE ${maj}.${min}`;
  if (!cliCode) {
    // Monotonically increasing versionCode scheme: never reset or regress below existing versionCode
    const computed = maj * 10000 + min * 100 + pat;
    cfg.versionCode = Math.max(computed, Number(cfg.versionCode || 1));
  }
}

if (cliCode) {
  const parsed = Number.parseInt(String(cliCode), 10);
  if (!Number.isFinite(parsed) || parsed < 1) {
    console.error(`Invalid versionCode "${cliCode}". Must be a positive integer.`);
    process.exit(1);
  }
  cfg.versionCode = parsed;
}

fs.writeFileSync(versionPath, JSON.stringify(cfg, null, 2) + '\n', 'utf8');

if (fs.existsSync(pkgPath)) {
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  pkg.version = cfg.versionName;
  fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
}

if (fs.existsSync(tauriConfPath)) {
  const tauriConf = JSON.parse(fs.readFileSync(tauriConfPath, 'utf8'));
  tauriConf.version = cfg.versionName;
  if (tauriConf.productName !== cfg.appName) {
    tauriConf.productName = cfg.appName;
  }
  fs.writeFileSync(tauriConfPath, JSON.stringify(tauriConf, null, 2) + '\n', 'utf8');
}

if (fs.existsSync(cargoTomlPath)) {
  let cargo = fs.readFileSync(cargoTomlPath, 'utf8');
  cargo = cargo.replace(
    /^version\s*=\s*"[^"]*"/m,
    `version = "${cfg.versionName}"`
  );
  fs.writeFileSync(cargoTomlPath, cargo, 'utf8');
}

console.log(
  `✓ Synced VIBE version across repository: v${cfg.versionName} (versionCode ${cfg.versionCode}, label "${cfg.releaseLabel}")`
);
