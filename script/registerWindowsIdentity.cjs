const { execFileSync } = require('node:child_process');
const { existsSync } = require('node:fs');
const { dirname, join } = require('node:path');
const { fileURLToPath } = require('node:url');

const root = join(__dirname, '..');
const appName = 'LosslessCut ZKP';
const appUserModelId = 'com.zkp.losslesscut';
const exePath = join(root, 'dist', 'win-unpacked', 'LosslessCut ZKP.exe');
const iconPath = join(root, 'dist', 'win-unpacked', 'resources', 'app.ico');
const fallbackIconPath = join(root, 'icon-build', 'app.ico');
const shortcutNames = ['LosslessCut ZKP.lnk', 'LosslessCut.lnk'];

function quotePowerShell(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}

function getAssociations() {
  const packageJson = require('../package.json');
  const fileAssociations = packageJson.build?.win?.fileAssociations ?? [];

  return fileAssociations.flatMap((association) => {
    const name = association.name === 'Audio' ? 'Audio' : 'Video';
    const progId = `LosslessCutZKP.${name}`;
    return (association.ext ?? []).map((ext) => ({
      ext: ext.startsWith('.') ? ext.toLowerCase() : `.${ext.toLowerCase()}`,
      progId,
      fileName: `${appName} ${name} File`,
    }));
  });
}

function writeShortcutsWithElectron() {
  const electronExe = join(root, 'node_modules', 'electron', 'dist', 'electron.exe');
  if (!existsSync(electronExe)) return false;

  execFileSync(electronExe, [__filename, '--write-shortcuts'], { stdio: 'inherit' });
  return true;
}

async function writeShortcuts() {
  const { app, shell } = require('electron');
  if (app == null || shell == null) {
    writeShortcutsWithPowerShell();
    return;
  }

  await app.whenReady();

  const startMenuDir = join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs');
  for (const shortcutName of shortcutNames) {
    const shortcutPath = join(startMenuDir, shortcutName);
    shell.writeShortcutLink(shortcutPath, {
      target: exePath,
      cwd: dirname(exePath),
      args: '',
      description: appName,
      icon: existsSync(iconPath) ? iconPath : fallbackIconPath,
      iconIndex: 0,
      appUserModelId,
    });
  }

  app.quit();
}

function writeShortcutsWithPowerShell() {
  const shortcutScript = `
$ErrorActionPreference = "Stop"
$startMenuDir = Join-Path $env:APPDATA "Microsoft\\Windows\\Start Menu\\Programs"
New-Item -ItemType Directory -Path $startMenuDir -Force | Out-Null
$shell = New-Object -ComObject WScript.Shell
${shortcutNames.map((shortcutName) => `
$shortcut = $shell.CreateShortcut((Join-Path $startMenuDir ${quotePowerShell(shortcutName)}))
$shortcut.TargetPath = ${quotePowerShell(exePath)}
$shortcut.WorkingDirectory = ${quotePowerShell(dirname(exePath))}
$shortcut.Description = ${quotePowerShell(appName)}
$shortcut.IconLocation = ${quotePowerShell(`${existsSync(iconPath) ? iconPath : fallbackIconPath},0`)}
$shortcut.Save()
`).join('\n')}
`;

  execFileSync('powershell.exe', [
    '-NoProfile',
    '-ExecutionPolicy',
    'Bypass',
    '-Command',
    shortcutScript,
  ], { stdio: 'inherit' });
}

function registerWindowsIdentity() {
  if (process.platform !== 'win32') {
    console.log('Windows identity registration skipped on non-Windows platform.');
    return;
  }

  if (!existsSync(exePath)) {
    throw new Error(`Packaged EXE not found: ${exePath}`);
  }

  const associations = getAssociations();
  const extensions = [...new Set(associations.map(({ ext }) => ext))];
  const associationLiteral = associations
    .map(({ ext, progId, fileName }) => `@{ Ext = ${quotePowerShell(ext)}; ProgId = ${quotePowerShell(progId)}; FileName = ${quotePowerShell(fileName)} }`)
    .join(', ');

  const script = `
$ErrorActionPreference = "Stop"
$appName = ${quotePowerShell(appName)}
$appUserModelId = ${quotePowerShell(appUserModelId)}
$exePath = ${quotePowerShell(exePath)}
$iconPath = ${quotePowerShell(existsSync(iconPath) ? iconPath : fallbackIconPath)}
$associations = @(${associationLiteral})
$appKey = "HKCU:\\Software\\Classes\\Applications\\LosslessCut ZKP.exe"
$capabilityKeys = @(
  "$appKey\\Capabilities",
  "HKCU:\\Software\\LosslessCutZKP\\Capabilities"
)

function Ensure-Key($path) {
  if (!(Test-Path $path)) {
    New-Item -Path $path -Force | Out-Null
  }
}

Ensure-Key $appKey
New-ItemProperty -Path $appKey -Name "FriendlyAppName" -Value $appName -PropertyType String -Force | Out-Null
New-ItemProperty -Path $appKey -Name "AppUserModelID" -Value $appUserModelId -PropertyType String -Force | Out-Null

Ensure-Key "$appKey\\DefaultIcon"
Set-ItemProperty -Path "$appKey\\DefaultIcon" -Name "(default)" -Value ('"' + $iconPath + '",0')

Ensure-Key "$appKey\\shell\\open\\command"
Set-ItemProperty -Path "$appKey\\shell\\open\\command" -Name "(default)" -Value ('"' + $exePath + '" "%1"')

Ensure-Key "$appKey\\SupportedTypes"

foreach ($capabilityKey in $capabilityKeys) {
  Ensure-Key $capabilityKey
  New-ItemProperty -Path $capabilityKey -Name "ApplicationName" -Value $appName -PropertyType String -Force | Out-Null
  New-ItemProperty -Path $capabilityKey -Name "ApplicationDescription" -Value "Custom LosslessCut ZKP video player/editor" -PropertyType String -Force | Out-Null
  Ensure-Key "$capabilityKey\\FileAssociations"
}

Ensure-Key "HKCU:\\Software\\RegisteredApplications"
New-ItemProperty -Path "HKCU:\\Software\\RegisteredApplications" -Name $appName -Value "Software\\Classes\\Applications\\LosslessCut ZKP.exe\\Capabilities" -PropertyType String -Force | Out-Null

foreach ($association in $associations) {
  $extension = $association.Ext
  $progId = $association.ProgId
  $fileName = $association.FileName

  New-ItemProperty -Path "$appKey\\SupportedTypes" -Name $extension -Value "" -PropertyType String -Force | Out-Null

  foreach ($capabilityKey in $capabilityKeys) {
    New-ItemProperty -Path "$capabilityKey\\FileAssociations" -Name $extension -Value $progId -PropertyType String -Force | Out-Null
  }

  Ensure-Key "HKCU:\\Software\\Classes\\$progId"
  Set-ItemProperty -Path "HKCU:\\Software\\Classes\\$progId" -Name "(default)" -Value $fileName

  Ensure-Key "HKCU:\\Software\\Classes\\$progId\\DefaultIcon"
  Set-ItemProperty -Path "HKCU:\\Software\\Classes\\$progId\\DefaultIcon" -Name "(default)" -Value ('"' + $iconPath + '",0')

  Ensure-Key "HKCU:\\Software\\Classes\\$progId\\shell\\open\\command"
  Set-ItemProperty -Path "HKCU:\\Software\\Classes\\$progId\\shell\\open\\command" -Name "(default)" -Value ('"' + $exePath + '" "%1"')

  Ensure-Key "HKCU:\\Software\\Classes\\$extension"
  Ensure-Key "HKCU:\\Software\\Classes\\$extension\\OpenWithProgids"
  New-ItemProperty -Path "HKCU:\\Software\\Classes\\$extension\\OpenWithProgids" -Name $progId -Value ([byte[]]@()) -PropertyType Binary -Force | Out-Null

  $openWithProgidsKey = "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\FileExts\\$extension\\OpenWithProgids"
  Ensure-Key $openWithProgidsKey
  New-ItemProperty -Path $openWithProgidsKey -Name $progId -Value ([byte[]]@()) -PropertyType Binary -Force | Out-Null
}

Start-Process -FilePath "$env:SystemRoot\\System32\\ie4uinit.exe" -ArgumentList "-show" -WindowStyle Hidden -ErrorAction SilentlyContinue
Write-Host "Registered $appName identity and $(${extensions.length}) file association icon entries."
`;

  execFileSync('powershell.exe', [
    '-NoProfile',
    '-ExecutionPolicy',
    'Bypass',
    '-Command',
    script,
  ], { stdio: 'inherit' });

  writeShortcutsWithElectron();
}

if (process.argv.includes('--write-shortcuts')) {
  writeShortcuts().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
} else {
  registerWindowsIdentity();
}
