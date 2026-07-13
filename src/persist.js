import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

export const VERSION = 1;

export function defaultStatePath() {
  const base =
    process.env.TERMINARIUM_HOME ||
    path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'), 'terminarium');
  return path.join(base, 'state.json');
}

export function load(file) {
  try {
    const raw = fs.readFileSync(file, 'utf8');
    const obj = JSON.parse(raw);
    if (obj.version !== VERSION) return null;
    return obj;
  } catch {
    return null;
  }
}

export function save(file, obj) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({ version: VERSION, savedAt: Date.now(), ...obj }));
    fs.renameSync(tmp, file);
    return true;
  } catch {
    return false;
  }
}
