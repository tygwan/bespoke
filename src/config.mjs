import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { usageError } from './errors.mjs';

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

export function resolveSuitOptions(flags, { suit = 'full', includeNotion }) {
  return {
    suit: flags.suit ?? process.env.BESPOKE_SUIT ?? suit,
    includeNotion: !flags['no-notion'] && process.env.BESPOKE_NO_NOTION !== '1' && includeNotion !== false,
  };
}

export function loadConfig(flags = {}) {
  const file = getConfigPath();
  let saved = {};
  try {
    saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    if (err?.code !== 'ENOENT') {
      throw usageError(`Cannot load ${file}: ${err instanceof SyntaxError ? 'invalid JSON' : err.message}`);
    }
  }
  if (saved === null || typeof saved !== 'object' || Array.isArray(saved)) {
    throw usageError(`Expected a JSON object in ${file}`);
  }
  const { executionMode: savedMode = process.platform === 'win32' ? 'auto' : 'native' } = saved;
  const executionMode = process.env.BESPOKE_EXECUTION_MODE ?? savedMode;
  if (!['auto', 'native', 'wsl'].includes(executionMode)) {
    const source = process.env.BESPOKE_EXECUTION_MODE !== undefined ? 'BESPOKE_EXECUTION_MODE' : file;
    throw usageError(`Invalid executionMode in ${source}. Expected auto, native or wsl.`);
  }
  return {
    ...resolveSuitOptions(flags, saved),
    executionMode,
    wslDistro: process.env.BESPOKE_WSL_DISTRO || saved.wslDistro || null,
    modelOverrides: saved.modelOverrides && typeof saved.modelOverrides === 'object' ? saved.modelOverrides : {},
  };
}
