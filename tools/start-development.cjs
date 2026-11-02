'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');

// npm needs Node already. Find PowerShell independently of the terminal's PATH.
const candidates = [
  path.join(root, '.tools', 'powershell', 'pwsh.exe'),
  ...String(process.env.PATH || '').split(path.delimiter).filter(Boolean)
    .map(directory => path.join(directory.replace(/^"|"$/g, ''), 'pwsh.exe')),
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'PowerShell', '7', 'pwsh.exe'),
  process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Microsoft', 'PowerShell', '7', 'pwsh.exe'),
  process.env.USERPROFILE && path.join(process.env.USERPROFILE, '.cache', 'codex-runtimes',
    'codex-primary-runtime', 'dependencies', 'native', 'powershell', 'pwsh.exe'),
].filter(Boolean);

const shell = [...new Set(candidates)].find(candidate => {
  if (!fs.existsSync(candidate)) return false;
  const check = spawnSync(candidate, ['-NoProfile', '-Command', '$PSVersionTable.PSVersion.Major'], {
    encoding: 'utf8', timeout: 15000, windowsHide: true,
  });
  return !check.error && check.status === 0 && Number(check.stdout.trim()) >= 7;
});

if (!shell) {
  console.error('Không tìm thấy PowerShell 7. Cài PowerShell 7 hoặc đặt bản portable tại .tools/powershell/pwsh.exe rồi chạy lại npm start.');
  process.exit(1);
}

const result = spawnSync(shell, [
  '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File',
  path.join(__dirname, 'start-development.ps1'), ...process.argv.slice(2),
], { cwd: root, stdio: 'inherit', windowsHide: true });
if (result.error) console.error('Không khởi động được UniAssets: ' + result.error.message);
process.exit(result.status ?? 1);
