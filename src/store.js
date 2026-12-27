// Save file: one JSON blob in localStorage, plus two safety nets.
//   KEY      the save itself
//   BAK      the version from before the last import / reset, or from half an hour ago
//   BAD      a save that could not be read, kept exactly as it was found
// Nothing here ever deletes a save: 重置鱼缸 backs the current tank up first, and a save that
// fails to parse is copied aside instead of being overwritten.
const KEY = 'cybertank.save.v1';
const BAK = KEY + '.bak';
const BAD = KEY + '.broken';
const ROLL_MS = 30 * 60 * 1000;         // how old the backup may get before the next write rolls it

const get = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const set = (k, v) => { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } };
const parse = (raw) => {
  if (!raw) return null;
  try { const d = JSON.parse(raw); return d && d.v === 1 ? d : null; } catch (e) { return null; }
};

// { data, raw, broken }: data is null when there is no save or it could not be read, and broken
// tells those two apart.
export function readSave() {
  const raw = get(KEY), data = parse(raw);
  return { data, raw, broken: !!raw && !data };
}

// how big the save is in bytes (shown in 设置 → 关于)
export function saveSize() {
  const raw = get(KEY);
  if (!raw) return 0;
  try { return new TextEncoder().encode(raw).length; } catch (e) { return raw.length; }
}

export function readBackup() {
  const data = parse(get(BAK));
  return data ? { data, at: data.savedAt || 0 } : null;
}

// copy the current save into the backup slot right now (before an import or a reset)
export function backupNow() {
  const raw = get(KEY);
  return parse(raw) ? set(BAK, raw) : false;
}

export function writeSave(data, o = {}) {
  const json = JSON.stringify({ ...data, v: 1, savedAt: Date.now() });
  if (!o.keepBackup) {
    const cur = get(KEY), bak = parse(get(BAK));
    if (parse(cur) && (!bak || Date.now() - (bak.savedAt || 0) > ROLL_MS)) set(BAK, cur);
  }
  return set(KEY, json);
}

export const keepBroken = (raw) => (raw ? set(BAD, raw) : false);
export const readBroken = () => get(BAD);

export function clearSave() {
  try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
}
