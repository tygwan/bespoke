import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const PACKAGE_ROOT = path.resolve(__dirname, '..');

export function getBespokeHome() {
  if (process.env.BESPOKE_HOME) return path.resolve(process.env.BESPOKE_HOME);
  return path.join(os.homedir(), '.bespoke');
}

export function getConfigPath() {
  return path.join(getBespokeHome(), 'config.json');
}

export function getStateDir() {
  return path.join(getBespokeHome(), 'state');
}

export function getLogsDir() {
  return path.join(getStateDir(), 'logs');
}

export function getSessionsFile() {
  return path.join(getStateDir(), 'sessions.json');
}

export function getBackupsDir() {
  return path.join(getBespokeHome(), 'backups');
}

export function isWslRuntime() {
  if (process.platform !== 'linux') return false;
  if (process.env.WSL_DISTRO_NAME || process.env.WSL_INTEROP) return true;
  try {
    return /microsoft|wsl/i.test(fs.readFileSync('/proc/version', 'utf8'));
  } catch {
    return false;
  }
}

export function toWslPath(inputPath) {
  if (!inputPath) return null;
  const p = String(inputPath).trim();
  if (!p) return null;
  if (p.startsWith('/')) return p;

  const normalized = p.replace(/\\/g, '/');
  const wslUnc = normalized.match(/^\/\/(?:wsl\.localhost|wsl\$)\/[^/]+(\/.*)$/i);
  if (wslUnc) return wslUnc[1];

  const driveMatch = normalized.match(/^([A-Za-z]):\/(.*)$/);
  if (driveMatch) {
    return `/mnt/${driveMatch[1].toLowerCase()}/${driveMatch[2]}`;
  }
  return normalized;
}

export function normalizeExecPath(inputPath, useWslBridge = false) {
  if (!inputPath) return null;
  return useWslBridge ? toWslPath(inputPath) : path.resolve(String(inputPath));
}

export function defaultConfig() {
  return {
    version: 1,
    suit: 'full',
    includeNotion: true,
    targets: ['gemini', 'claude', 'codex'],
    executionMode: process.platform === 'win32' ? 'auto' : 'native',
    wslDistro: process.env.BESPOKE_WSL_DISTRO || null,
    modelOverrides: {},
    updatedAt: null,
  };
}

export function loadConfig() {
  const cfgPath = getConfigPath();
  if (!fs.existsSync(cfgPath)) return defaultConfig();
  try {
    const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    return {
      ...defaultConfig(),
      ...raw,
      modelOverrides: raw.modelOverrides && typeof raw.modelOverrides === 'object' ? raw.modelOverrides : {},
    };
  } catch {
    return defaultConfig();
  }
}

export function saveConfig(nextConfig) {
  const cfgPath = getConfigPath();
  fs.mkdirSync(path.dirname(cfgPath), { recursive: true });
  const merged = {
    ...defaultConfig(),
    ...nextConfig,
    updatedAt: new Date().toISOString(),
  };
  fs.writeFileSync(cfgPath, JSON.stringify(merged, null, 2) + '\n', 'utf8');
  return merged;
}

export function resolveTargetPaths(homeDir = os.homedir()) {
  return {
    gemini: {
      name: 'gemini',
      instructionFile: path.join(homeDir, '.gemini', 'GEMINI.md'),
      skillsDir: path.join(homeDir, '.gemini', 'config', 'skills'),
    },
    claude: {
      name: 'claude',
      instructionFile: path.join(homeDir, '.claude', 'CLAUDE.md'),
      skillsDir: path.join(homeDir, '.claude', 'skills'),
    },
    codex: {
      name: 'codex',
      instructionFile: path.join(homeDir, '.codex', 'AGENTS.md'),
      skillsDir: path.join(homeDir, '.codex', 'skills'),
    },
  };
}
