// Save slots in localStorage (Safari, home-screen apps, and the native app's WKWebView).
// In the native iOS app every write is mirrored to Capacitor Preferences (UserDefaults),
// which iOS never evicts, and hydrated back into localStorage at launch.
import { Preferences } from '@capacitor/preferences';
const native = () => !!window.Capacitor?.isNativePlatform?.();
function mirror(key, value) {
  if (!native()) return;
  (value === null ? Preferences.remove({ key }) : Preferences.set({ key, value })).catch(() => {});
}
export async function hydrateFromNative() {
  if (!native()) return;
  try {
    const { keys } = await Preferences.keys();
    for (const key of keys) {
      if (!key.startsWith('emberfall.')) continue;
      const { value } = await Preferences.get({ key });
      if (value !== null && localStorage.getItem(key) === null) localStorage.setItem(key, value);
    }
  } catch { /* fall back to whatever localStorage has */ }
}
const KEY = 'emberfall.slot.';
export const SLOT_COUNT = 3;
export const SAVE_VERSION = 1;

export function readSlot(i) {
  try { const raw = localStorage.getItem(KEY + i); if (!raw) return null; const d = JSON.parse(raw); return d && d.v ? d : null; } catch { return null; }
}
export function writeSlot(i, data) {
  const json = JSON.stringify({ ...data, v: SAVE_VERSION, savedAt: Date.now() });
  mirror(KEY + i, json);
  try { localStorage.setItem(KEY + i, json); return true; } catch { return native(); }
}
export function deleteSlot(i) { mirror(KEY + i, null); try { localStorage.removeItem(KEY + i); } catch { /* ignore */ } }
export function lastSlot() { try { const v = localStorage.getItem('emberfall.lastSlot'); return v === null ? null : +v; } catch { return null; } }
export function setLastSlot(i) { mirror('emberfall.lastSlot', i === null ? null : String(i)); try { if (i === null) localStorage.removeItem('emberfall.lastSlot'); else localStorage.setItem('emberfall.lastSlot', String(i)); } catch { /* ignore */ } }

export function fmtTime(sec) {
  sec = Math.floor(sec || 0);
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}:${String(s).padStart(2, '0')}`;
}
export function fmtAgo(ts) {
  const d = (Date.now() - ts) / 1000;
  if (d < 60) return 'just now';
  if (d < 3600) return Math.floor(d / 60) + ' min ago';
  if (d < 86400) return Math.floor(d / 3600) + ' h ago';
  return new Date(ts).toLocaleDateString();
}

// Portable save codes: base64 of the slot JSON (UTF-8 safe), prefixed so pasted junk is rejected.
export function exportCode(i) {
  const d = readSlot(i); if (!d) return '';
  const bytes = new TextEncoder().encode(JSON.stringify(d));
  let bin = ''; bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return 'EMBER1:' + btoa(bin);
}
// A pasted code can come from anyone, and slot values are drawn into the page as
// HTML, so drop the characters that could turn a value into markup.
function plain(v) {
  if (typeof v === 'string') return v.replace(/[<>"`]/g, '');
  if (Array.isArray(v)) return v.map(plain);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [plain(k), plain(x)]));
  return v;
}
export function importCode(code) {
  const m = String(code).trim().match(/^EMBER1:([A-Za-z0-9+/=\s]+)$/);
  if (!m) return null;
  try {
    const bin = atob(m[1].replace(/\s/g, ''));
    const d = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
    return d && d.v && d.floor ? plain(d) : null;
  } catch { return null; }
}
export function writeRaw(i, d) { const json = JSON.stringify(d); mirror('emberfall.slot.' + i, json); try { localStorage.setItem('emberfall.slot.' + i, json); return true; } catch { return false; } }

// small JPEG of the scene at save time, shown on the slot card
export function writeThumb(i, dataUrl) { mirror('emberfall.thumb.' + i, dataUrl); try { localStorage.setItem('emberfall.thumb.' + i, dataUrl); } catch { /* storage full: skip thumbnail */ } }
export function readThumb(i) { try { return localStorage.getItem('emberfall.thumb.' + i); } catch { return null; } }
export function deleteThumb(i) { mirror('emberfall.thumb.' + i, null); try { localStorage.removeItem('emberfall.thumb.' + i); } catch { /* ignore */ } }
