import { spawnSync } from 'node:child_process';
import { selectSuitForProviders } from './suits.mjs';

export const PORTABLE_POSIX_PATH = [
  'export PATH="$HOME/.local/bin:$HOME/.npm-global/bin:$HOME/.pnpm:$PATH"',
  'if [ -d "$HOME/.nvm/versions/node" ]; then',
  '  _BESPOKE_NVM_BIN="$(ls -1d "$HOME/.nvm/versions/node"/*/bin 2>/dev/null | sort -V | tail -n 1)"',
  '  [ -n "$_BESPOKE_NVM_BIN" ] && export PATH="$_BESPOKE_NVM_BIN:$PATH"',
  'fi',
].join('\n');

export function detectDefaultWslDistro() {
  if (process.env.BESPOKE_WSL_DISTRO) return process.env.BESPOKE_WSL_DISTRO;
  if (process.platform !== 'win32') return null;
  try {
    const res = spawnSync('wsl.exe', ['-l', '-q'], { encoding: 'utf16le', timeout: 5000 });
    if (res.status !== 0) return null;
    const lines = String(res.stdout || '')
      .replace(/\0/g, '')
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    return lines[0] || null;
  } catch {
    return null;
  }
}

function probeNativeBinary(binName) {
  const isWin = process.platform === 'win32';
  const cmd = isWin ? 'where.exe' : 'bash';
  const args = isWin
    ? [binName]
    : ['-c', `${PORTABLE_POSIX_PATH}\ncommand -v ${binName} 2>/dev/null || true`];
  try {
    const res = spawnSync(cmd, args, { encoding: 'utf8', timeout: 5000 });
    if (res.status !== 0) return null;
    const first = String(res.stdout || '')
      .split(/\r?\n/)
      .map((s) => s.trim())
      .find(Boolean);
    return first || null;
  } catch {
    return null;
  }
}

function probeWslBinaries(distro, names) {
  const out = {};
  if (!distro) return out;
  const script = `${PORTABLE_POSIX_PATH}\n` + names.map((n) => `printf "%s=%s\\n" "${n}" "$(command -v ${n} 2>/dev/null || true)"`).join('\n');
  try {
    const res = spawnSync('wsl.exe', ['-d', distro, '--', 'bash', '-s'], {
      input: script + '\n',
      encoding: 'utf8',
      timeout: 8000,
    });
    if (res.status !== 0) return out;
    for (const line of String(res.stdout || '').split(/\r?\n/)) {
      const idx = line.indexOf('=');
      if (idx === -1) continue;
      const k = line.slice(0, idx).trim();
      const v = line.slice(idx + 1).trim();
      if (k && v) out[k] = v;
    }
  } catch {
    // ignore WSL probe error
  }
  return out;
}

export function detectEnvironment({ preferredMode = 'auto', wslDistro = null } = {}) {
  const cliNames = ['agy', 'codex', 'claude'];
  const nativeFound = {};
  for (const name of cliNames) {
    const found = probeNativeBinary(name);
    if (found) nativeFound[name] = found;
  }

  let effectiveMode = 'native';
  let resolvedDistro = wslDistro || detectDefaultWslDistro();
  let chosenFound = nativeFound;

  if (process.platform === 'win32' && preferredMode !== 'native') {
    const wslFound = probeWslBinaries(resolvedDistro, cliNames);
    const nativeCount = Object.keys(nativeFound).length;
    const wslCount = Object.keys(wslFound).length;
    if (preferredMode === 'wsl' || (wslCount > nativeCount)) {
      effectiveMode = 'wsl';
      chosenFound = wslFound;
    }
  }

  const providers = {};
  const availableProviders = [];
  for (const name of cliNames) {
    const p = chosenFound[name] || null;
    providers[name] = { available: Boolean(p), path: p };
    if (p) availableProviders.push(name);
  }

  const recommendedSuit = selectSuitForProviders(availableProviders);

  return {
    platform: process.platform,
    executionMode: effectiveMode,
    wslDistro: effectiveMode === 'wsl' ? resolvedDistro : null,
    providers,
    availableProviders,
    recommendedSuit: recommendedSuit ? recommendedSuit.name : null,
    recommendedPiece: recommendedSuit ? recommendedSuit.piece : null,
  };
}
