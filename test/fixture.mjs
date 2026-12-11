import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after } from 'node:test';

export function isolatedHome() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bespoke-test-'));
  const bin = path.join(root, 'bin');
  fs.mkdirSync(bin);
  // No provider or user startup scripts from the host PATH.
  if (process.platform !== 'win32') {
    for (const [name, target] of [['bash', '/bin/bash'], ['git', '/usr/bin/git']]) {
      if (fs.existsSync(target)) fs.symlinkSync(target, path.join(bin, name));
    }
  }
  const env = { HOME: root, USERPROFILE: root, BESPOKE_HOME: path.join(root, 'bespoke'), PATH: bin,
    SystemRoot: process.env.SystemRoot, TEMP: root, TMP: root };
  after(() => fs.rmSync(root, { recursive: true, force: true }));
  return { root, env, bin };
}
