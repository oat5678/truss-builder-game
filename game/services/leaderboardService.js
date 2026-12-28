/*************************************************************************
 * game/services/leaderboardService.js
 * บันทึกและดึงอันดับ Top 10 (งบประมาณรวมถูกที่สุดครบ 5 ด่าน)
 * - เชื่อมต่อ Supabase REST API (ไม่ต้องติดตั้ง package เพิ่ม / ไม่ต้อง Login)
 * - หากยังไม่ได้สร้างตาราง SQL หรือออฟไลน์ จะสลับมาเก็บ/อ่านใน localStorage อัตโนมัติ
 *************************************************************************/

const LOCAL_KEY = 'truss_leaderboard_local_v1';
const TABLE_NAME = 'truss_leaderboard';

function getSupabaseConfig() {
  const env = (typeof import.meta !== 'undefined' && import.meta.env) ? import.meta.env : {};
  const url = typeof env.VITE_SUPABASE_URL === 'string' ? env.VITE_SUPABASE_URL.trim().replace(/\/+$/, '') : '';
  const key = typeof env.VITE_SUPABASE_PUBLISHABLE_KEY === 'string'
    ? env.VITE_SUPABASE_PUBLISHABLE_KEY.trim()
    : (typeof env.VITE_SUPABASE_ANON_KEY === 'string' ? env.VITE_SUPABASE_ANON_KEY.trim() : '');
  return { url, key };
}

export function isSupabaseConfigured() {
  const { url, key } = getSupabaseConfig();
  return Boolean(url && key);
}

function normalizePlayerKey(name) {
  return String(name || '').trim().toLowerCase();
}

function sortAndTrim(entries, limit = 10) {
  const sorted = [...entries]
    .filter((e) => e && normalizePlayerKey(e.player_name) && Number.isFinite(Number(e.total_cost)) && Number(e.total_cost) > 0)
    .sort((a, b) => {
      const diff = Number(a.total_cost) - Number(b.total_cost);
      if (diff !== 0) return diff;
      return String(a.created_at || '').localeCompare(String(b.created_at || ''));
    });

  // เก็บเฉพาะสถิติที่ถูกที่สุด 1 รายการต่อ 1 ชื่อผู้เล่น (กันชื่อซ้ำบนตาราง Top 10)
  const seenPlayers = new Set();
  const deduped = [];
  for (const row of sorted) {
    const key = normalizePlayerKey(row.player_name);
    if (seenPlayers.has(key)) continue;
    seenPlayers.add(key);
    deduped.push(row);
    if (deduped.length >= limit) break;
  }
  return deduped;
}

export function readLocalLeaderboard() {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeLocalLeaderboard(entries) {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(LOCAL_KEY, JSON.stringify(entries));
  } catch {
    // ignore storage quota errors
  }
}

export function addLocalEntry(entry, limit = 50) {
  const current = readLocalLeaderboard();
  const next = sortAndTrim([...current, entry], limit);
  writeLocalLeaderboard(next);
  return next;
}

export async function fetchTopLeaderboard(limit = 10) {
  const { url, key } = getSupabaseConfig();
  if (!url || !key || typeof fetch !== 'function') {
    return {
      entries: sortAndTrim(readLocalLeaderboard(), limit),
      source: 'local'
    };
  }

  try {
    const fetchLimit = Math.max(limit * 20, 200);
    const endpoint = `${url}/rest/v1/${TABLE_NAME}?select=id,player_name,total_cost,level_costs,created_at&order=total_cost.asc,created_at.asc&limit=${fetchLimit}`;
    const res = await fetch(endpoint, {
      method: 'GET',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        Accept: 'application/json'
      }
    });

    if (!res.ok) {
      return {
        entries: sortAndTrim(readLocalLeaderboard(), limit),
        source: 'local',
        error: res.status === 404
          ? 'ยังไม่พบตาราง truss_leaderboard ใน Supabase (กำลังแสดงข้อมูลในเครื่อง)'
          : `เชื่อมต่อ Supabase ไม่สำเร็จ (${res.status})`
      };
    }

    const rows = await res.json();
    const sorted = sortAndTrim(Array.isArray(rows) ? rows : [], limit);
    return { entries: sorted, source: 'supabase' };
  } catch {
    return {
      entries: sortAndTrim(readLocalLeaderboard(), limit),
      source: 'local',
      error: 'ออฟไลน์ — กำลังแสดงอันดับที่บันทึกในเครื่อง'
    };
  }
}

export async function submitLeaderboardEntry({ playerName, totalCost, levelCosts }) {
  const cleanName = String(playerName || '').trim().slice(0, 32);
  const cleanCost = Math.round(Number(totalCost));
  if (!cleanName || !Number.isFinite(cleanCost) || cleanCost <= 0) {
    return { ok: false, source: 'local', error: 'ข้อมูลชื่อผู้เล่นหรืองบประมาณไม่ถูกต้อง' };
  }

  const localEntry = {
    id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    player_name: cleanName,
    total_cost: cleanCost,
    level_costs: { ...(levelCosts || {}) },
    created_at: new Date().toISOString()
  };

  // เก็บสำรองในเครื่องเสมอ
  addLocalEntry(localEntry);

  const { url, key } = getSupabaseConfig();
  if (!url || !key || typeof fetch !== 'function') {
    return { ok: true, source: 'local', entry: localEntry };
  }

  try {
    // ตรวจสอบสถิติเดิมของชื่อนี้บน Supabase เพื่อป้องกันการบันทึกแถวซ้ำหรือสถิติที่แพงกว่าเดิม
    const checkEndpoint = `${url}/rest/v1/${TABLE_NAME}?select=id,player_name,total_cost,level_costs,created_at&order=total_cost.asc,created_at.asc&limit=200`;
    const checkRes = await fetch(checkEndpoint, {
      method: 'GET',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        Accept: 'application/json'
      }
    });
    if (checkRes.ok) {
      const existingRows = await checkRes.json();
      const targetKey = normalizePlayerKey(cleanName);
      const bestExisting = Array.isArray(existingRows)
        ? existingRows.find((r) => normalizePlayerKey(r.player_name) === targetKey && Number.isFinite(Number(r.total_cost)))
        : null;
      if (bestExisting && Number(bestExisting.total_cost) <= cleanCost) {
        return { ok: true, source: 'supabase', skippedDuplicate: true, entry: bestExisting };
      }
    }

    const endpoint = `${url}/rest/v1/${TABLE_NAME}`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        Prefer: 'return=representation'
      },
      body: JSON.stringify({
        player_name: cleanName,
        total_cost: cleanCost,
        level_costs: levelCosts || {}
      })
    });

    if (!res.ok) {
      return {
        ok: true,
        source: 'local',
        entry: localEntry,
        error: res.status === 404
          ? 'บันทึกในเครื่องแล้ว (รัน supabase/leaderboard_schema.sql เพื่อขึ้นตารางออนไลน์)'
          : `บันทึกในเครื่องแล้ว (Supabase HTTP ${res.status})`
      };
    }

    const rows = await res.json();
    const saved = Array.isArray(rows) && rows[0] ? rows[0] : localEntry;
    return { ok: true, source: 'supabase', entry: saved };
  } catch {
    return {
      ok: true,
      source: 'local',
      entry: localEntry,
      error: 'บันทึกในเครื่องแล้ว (ไม่สามารถติดต่อ Supabase ได้)'
    };
  }
}

export function clearLocalLeaderboard() {
  writeLocalLeaderboard([]);
}
