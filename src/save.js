// Save slots in localStorage (persists in Safari, home-screen apps and the native WKWebView app).
const KEY = 'emberfall.slot.';
export const SLOT_COUNT = 3;
export const SAVE_VERSION = 1;

export function readSlot(i) {
  try { const raw = localStorage.getItem(KEY + i); if (!raw) return null; const d = JSON.parse(raw); return d && d.v ? d : null; } catch { return null; }
}
export function writeSlot(i, data) {
  try { localStorage.setItem(KEY + i, JSON.stringify({ ...data, v: SAVE_VERSION, savedAt: Date.now() })); return true; } catch { return false; }
}
export function deleteSlot(i) { try { localStorage.removeItem(KEY + i); } catch { /* ignore */ } }
export function lastSlot() { try { const v = localStorage.getItem('emberfall.lastSlot'); return v === null ? null : +v; } catch { return null; } }
export function setLastSlot(i) { try { if (i === null) localStorage.removeItem('emberfall.lastSlot'); else localStorage.setItem('emberfall.lastSlot', String(i)); } catch { /* ignore */ } }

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
export function importCode(code) {
  const m = String(code).trim().match(/^EMBER1:([A-Za-z0-9+/=\s]+)$/);
  if (!m) return null;
  try {
    const bin = atob(m[1].replace(/\s/g, ''));
    const d = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
    return d && d.v && d.floor ? d : null;
  } catch { return null; }
}
export function writeRaw(i, d) { try { localStorage.setItem('emberfall.slot.' + i, JSON.stringify(d)); return true; } catch { return false; } }
