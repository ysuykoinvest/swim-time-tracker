import React, { useEffect, useMemo, useState } from 'react';
import { isSupabaseConfigured, supabase } from './supabaseClient';

const DEFAULT_SWIMMERS = ['莉玖', '葵生', '敬大'];
const DEFAULT_POOLS = [];
const DEFAULT_FAMILY_ID = 'family-a';

const COURSES = [
  { id: '25m', label: '短水路 (25m)', shortLabel: '短水路' },
  { id: '50m', label: '長水路 (50m)', shortLabel: '長水路' },
];

const EVENTS = [
  '25m 自由形',
  '50m 自由形',
  '100m 自由形',
  '200m 自由形',
  '400m 自由形',
  '800m 自由形',
  '1500m 自由形',
  '25m 背泳ぎ',
  '50m 背泳ぎ',
  '100m 背泳ぎ',
  '200m 背泳ぎ',
  '25m 平泳ぎ',
  '50m 平泳ぎ',
  '100m 平泳ぎ',
  '200m 平泳ぎ',
  '25m バタフライ',
  '50m バタフライ',
  '100m バタフライ',
  '200m バタフライ',
  '100m 個人メドレー',
  '200m 個人メドレー',
  '400m 個人メドレー',
];

const ACTIVE_FAMILY_KEY = 'swim_time_tracker_active_family_v1';

function familyStorageKeys(familyId) {
  const safe = encodeURIComponent(familyId || DEFAULT_FAMILY_ID);
  return {
    records: `swim_time_tracker_records_${safe}_v1`,
    birthdays: `swim_time_tracker_birthdays_${safe}_v1`,
    swimmers: `swim_time_tracker_swimmers_${safe}_v1`,
    pools: `swim_time_tracker_pools_${safe}_v1`,
  };
}

function loadJsonFromStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function getAgeYearsMonths(birthDateStr, targetDateStr) {
  if (!birthDateStr || !targetDateStr) return null;
  const [by, bm, bd] = birthDateStr.split('-').map(Number);
  const [ty, tm, td] = targetDateStr.split('-').map(Number);
  if ([by, bm, bd, ty, tm, td].some(Number.isNaN)) return null;

  let years = ty - by;
  let months = tm - bm;

  if (td < bd) {
    months -= 1;
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }

  if (years < 0) return null;
  return { years, months };
}

function formatAgeYearsMonths(ageObj) {
  if (!ageObj) return '';
  return `${ageObj.years}歳${ageObj.months}ヶ月`;
}

function getAvailableEventsForCourse(courseId) {
  if (courseId === '50m') {
    return EVENTS.filter((ev) => !ev.startsWith('25m '));
  }
  return EVENTS;
}

function digitsToMs(digits) {
  const clean = String(digits || '').replace(/\D/g, '').slice(0, 6);
  if (!clean) return null;
  const padded = clean.padStart(6, '0');
  const minutes = parseInt(padded.slice(0, 2), 10);
  const seconds = parseInt(padded.slice(2, 4), 10);
  const centis = parseInt(padded.slice(4, 6), 10);
  if (seconds >= 60) return null;
  const total = (minutes * 60 + seconds) * 1000 + centis * 10;
  return total > 0 ? total : null;
}

function msToDigits(ms) {
  if (typeof ms !== 'number' || Number.isNaN(ms) || ms <= 0) return '';
  const totalCentis = Math.round(ms / 10);
  const centis = totalCentis % 100;
  const totalSeconds = Math.floor(totalCentis / 100);
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60);

  const cc = String(centis).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  if (minutes > 0) {
    return `${minutes}${ss}${cc}`.slice(0, 6);
  }
  return `${parseInt(ss, 10) || 0}${cc}`.replace(/^0+(?=\d{3,})/, '');
}

function formatDigitsPreview(digits) {
  const clean = String(digits || '').replace(/\D/g, '').slice(0, 6);
  if (!clean) return '';
  if (clean.length <= 2) {
    return `0.${clean.padStart(2, '0')}`;
  }
  if (clean.length <= 4) {
    const sec = clean.slice(0, -2);
    const centi = clean.slice(-2);
    return `${parseInt(sec, 10)}.${centi}`;
  }
  const min = parseInt(clean.slice(0, -4), 10);
  const sec = clean.slice(-4, -2);
  const centi = clean.slice(-2);
  return `${min}:${sec}.${centi}`;
}

function formatMs(ms) {
  if (ms == null || Number.isNaN(ms) || ms < 0) return '--:--.--';
  const totalCentis = Math.round(ms / 10);
  const centis = totalCentis % 100;
  const totalSeconds = Math.floor(totalCentis / 100);
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60);

  const cc = String(centis).padStart(2, '0');
  const ss = minutes > 0 ? String(seconds).padStart(2, '0') : String(seconds);
  return minutes > 0 ? `${minutes}:${ss}.${cc}` : `${ss}.${cc}`;
}

function todayString() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function courseShortLabel(courseId) {
  return courseId === '50m' ? '長水路' : '短水路';
}

function getEventDistance(eventName) {
  const m = String(eventName).match(/^(\d+)m/);
  return m ? parseInt(m[1], 10) : 100;
}

function getLapStep(eventName, courseId) {
  if (courseId === '50m') return 50;
  const totalDist = getEventDistance(eventName);
  return totalDist <= 50 ? 25 : 50;
}

function createDefaultLapsForEvent(eventName, courseId = '25m') {
  const totalDist = getEventDistance(eventName);
  const step = getLapStep(eventName, courseId);
  const count = totalDist >= 400 ? 1 : Math.max(1, Math.floor(totalDist / step));
  return Array.from({ length: count }, (_, idx) => ({
    id: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
    distance: `${(idx + 1) * step}m`,
    digits: '',
  }));
}

function suggestNextLapDistance(existingLaps, eventName, courseId = '25m') {
  const step = getLapStep(eventName, courseId);
  if (existingLaps.length === 0) return `${step}m`;
  const lastDist = parseInt(existingLaps[existingLaps.length - 1].distance, 10);
  if (!Number.isNaN(lastDist)) {
    return `${lastDist + step}m`;
  }
  return `${step * (existingLaps.length + 1)}m`;
}

function DigitTimeInput({ digits, onChangeDigits, placeholder = '3245', size = 'normal' }) {
  const formatted = formatDigitsPreview(digits);
  const padded = String(digits || '').replace(/\D/g, '').slice(0, 6).padStart(6, '0');
  const secVal = parseInt(padded.slice(2, 4), 10);
  const isInvalidSec = digits.length >= 3 && secVal >= 60;

  const handleChange = (e) => {
    const next = e.target.value.replace(/\D/g, '').slice(0, 6);
    onChangeDigits(next);
  };

  return (
    <div className="relative">
      <div
        className={`flex items-center justify-between rounded-xl border bg-white px-3 transition focus-within:ring-2 ${
          isInvalidSec
            ? 'border-rose-400 focus-within:border-rose-500 focus-within:ring-rose-200'
            : 'border-sky-200 focus-within:border-sky-400 focus-within:ring-sky-200'
        } ${size === 'small' ? 'py-1.5' : 'py-2'}`}
      >
        <input
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          placeholder={`例: ${placeholder}`}
          value={digits}
          onChange={handleChange}
          className={`w-full bg-transparent font-bold tracking-wider text-sky-950 tabular-nums placeholder:font-normal placeholder:text-sky-300 focus:outline-none ${
            size === 'small' ? 'text-xs' : 'text-sm'
          }`}
        />
        <div className="ml-2 flex shrink-0 items-center gap-1.5">
          {digits ? (
            <>
              <span
                className={`rounded-md px-2 py-0.5 font-bold tabular-nums ${
                  isInvalidSec
                    ? 'bg-rose-100 text-rose-700'
                    : 'bg-sky-100 text-sky-800'
                } ${size === 'small' ? 'text-xs' : 'text-sm'}`}
              >
                {isInvalidSec ? '秒エラー' : formatted}
              </span>
              <button
                type="button"
                onClick={() => onChangeDigits('')}
                className="rounded px-1.5 py-0.5 text-[11px] font-semibold text-sky-400 hover:bg-sky-50 hover:text-sky-700"
                title="クリア"
              >
                ×
              </button>
            </>
          ) : (
            <span className="text-[11px] text-sky-400">数字のみ</span>
          )}
        </div>
      </div>
    </div>
  );
}

function TimeTrendChart({ records, swimmerName, eventName, courseId }) {
  const series = useMemo(() => {
    return [...records]
      .filter(
        (r) =>
          r.swimmer === swimmerName &&
          r.event === eventName &&
          (r.course || '25m') === courseId &&
          typeof r.timeMs === 'number'
      )
      .sort((a, b) => {
        if (a.date !== b.date) return a.date.localeCompare(b.date);
        return a.createdAt - b.createdAt;
      });
  }, [records, swimmerName, eventName, courseId]);

  if (series.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-sky-200 bg-sky-50/70 p-6 text-center text-sm text-sky-700">
        {swimmerName}の「{eventName}（{courseShortLabel(courseId)}）」の記録がまだありません。
      </div>
    );
  }

  const bestMs = Math.min(...series.map((d) => d.timeMs));
  const minMs = Math.min(...series.map((d) => d.timeMs));
  const maxMs = Math.max(...series.map((d) => d.timeMs));
  const padding = Math.max(100, Math.round((maxMs - minMs) * 0.15));
  const yMin = Math.max(0, minMs - padding);
  const yMax = maxMs + padding;
  const ySpan = Math.max(1, yMax - yMin);

  const width = 640;
  const height = 240;
  const padLeft = 64;
  const padRight = 24;
  const padTop = 24;
  const padBottom = 42;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const points = series.map((item, idx) => {
    const x =
      series.length === 1
        ? padLeft + plotW / 2
        : padLeft + (idx / (series.length - 1)) * plotW;
    const ratio = (item.timeMs - yMin) / ySpan;
    const y = padTop + ratio * plotH;
    return { ...item, x, y, isBest: item.timeMs === bestMs };
  });

  const polylinePoints = points.map((p) => `${p.x},${p.y}`).join(' ');

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-sky-800">
        <span>
          表示件数: <strong className="text-sky-950">{series.length}件</strong>（上が速いタイム）
        </span>
        <span>
          {courseShortLabel(courseId)}ベスト:{' '}
          <strong className="text-amber-600">{formatMs(bestMs)}</strong>
        </span>
      </div>

      <div className="overflow-x-auto rounded-xl border border-sky-100 bg-sky-50/50 p-2">
        <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full min-w-[420px]">
          {[0, 0.5, 1].map((t) => {
            const y = padTop + t * plotH;
            const labelMs = yMin + t * ySpan;
            return (
              <g key={t}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#bae6fd"
                  strokeDasharray="4 4"
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="11"
                  fill="#0369a1"
                >
                  {formatMs(labelMs)}
                </text>
              </g>
            );
          })}

          {points.length > 1 && (
            <polyline
              fill="none"
              stroke="#0ea5e9"
              strokeWidth="3"
              strokeLinejoin="round"
              strokeLinecap="round"
              points={polylinePoints}
            />
          )}

          {points.map((p, idx) => (
            <g key={p.id}>
              <circle
                cx={p.x}
                cy={p.y}
                r={p.isBest ? 6.5 : 4.5}
                fill={p.isBest ? '#f59e0b' : '#0284c7'}
                stroke="#ffffff"
                strokeWidth="2"
              />
              <text
                x={p.x}
                y={p.y - 10}
                textAnchor="middle"
                fontSize="11"
                fontWeight={p.isBest ? '700' : '600'}
                fill={p.isBest ? '#b45309' : '#0369a1'}
              >
                {formatMs(p.timeMs)}
              </text>
              <text
                x={p.x}
                y={height - 14}
                textAnchor="middle"
                fontSize="10"
                fill="#0284c7"
              >
                {p.date.slice(5)} #{idx + 1}
              </text>
            </g>
          ))}
        </svg>
      </div>
    </div>
  );
}

export default function App() {
  const [familyId, setFamilyId] = useState(() => {
    try {
      return localStorage.getItem(ACTIVE_FAMILY_KEY) || DEFAULT_FAMILY_ID;
    } catch {
      return DEFAULT_FAMILY_ID;
    }
  });
  const [familyInput, setFamilyInput] = useState(familyId);

  const keys = useMemo(() => familyStorageKeys(familyId), [familyId]);

  const [swimmers, setSwimmers] = useState(() => {
    const loaded = loadJsonFromStorage(familyStorageKeys(familyId).swimmers, DEFAULT_SWIMMERS);
    return Array.isArray(loaded) && loaded.length > 0 ? loaded : DEFAULT_SWIMMERS;
  });

  const [poolMaster, setPoolMaster] = useState(() => {
    const loaded = loadJsonFromStorage(familyStorageKeys(familyId).pools, DEFAULT_POOLS);
    return Array.isArray(loaded) ? loaded : DEFAULT_POOLS;
  });

  const [records, setRecords] = useState(() => {
    const loaded = loadJsonFromStorage(familyStorageKeys(familyId).records, []);
    return Array.isArray(loaded) ? loaded : [];
  });

  const [birthdays, setBirthdays] = useState(() => {
    const loaded = loadJsonFromStorage(familyStorageKeys(familyId).birthdays, {});
    return loaded && typeof loaded === 'object' ? loaded : {};
  });

  // Supabase同期状態
  const [syncing, setSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState('');

  // 管理パネル開閉状態
  const [activePanel, setActivePanel] = useState(null); // 'family' | 'swimmers' | 'pools' | 'birthdays' | null
  const [newSwimmerName, setNewSwimmerName] = useState('');
  const [swimmerEditDrafts, setSwimmerEditDrafts] = useState({});
  const [newPoolName, setNewPoolName] = useState('');
  const [panelMsg, setPanelMsg] = useState('');

  // 共通の選択人物
  const [activeSwimmer, setActiveSwimmer] = useState(() => swimmers[0] || '莉玖');

  // 編集中レコードID
  const [editingRecordId, setEditingRecordId] = useState(null);

  // 入力フォーム状態
  const [course, setCourse] = useState('25m');
  const [eventName, setEventName] = useState('50m 自由形');
  const [date, setDate] = useState(todayString);
  const [laps, setLaps] = useState(() => createDefaultLapsForEvent('50m 自由形', '25m'));
  const [manualGoalDigits, setManualGoalDigits] = useState(null);
  const [poolName, setPoolName] = useState('');
  const [memo, setMemo] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // グラフ・一覧の絞り込み状態
  const [chartEvent, setChartEvent] = useState('50m 自由形');
  const [chartCourse, setChartCourse] = useState('25m');
  const [filterEvent, setFilterEvent] = useState('ALL');

  // 家族ID切替時にその家族の localStorage データを読み込む
  const switchFamilyId = (nextRaw) => {
    const normalized = (nextRaw || '').trim() || DEFAULT_FAMILY_ID;
    setFamilyId(normalized);
    setFamilyInput(normalized);
    try {
      localStorage.setItem(ACTIVE_FAMILY_KEY, normalized);
    } catch {
      // ignore
    }

    const nextKeys = familyStorageKeys(normalized);
    const nextSwimmers = loadJsonFromStorage(nextKeys.swimmers, DEFAULT_SWIMMERS);
    const validSwimmers =
      Array.isArray(nextSwimmers) && nextSwimmers.length > 0
        ? nextSwimmers
        : DEFAULT_SWIMMERS;
    const nextPools = loadJsonFromStorage(nextKeys.pools, DEFAULT_POOLS);
    const nextRecords = loadJsonFromStorage(nextKeys.records, []);
    const nextBirthdays = loadJsonFromStorage(nextKeys.birthdays, {});

    setSwimmers(validSwimmers);
    setPoolMaster(Array.isArray(nextPools) ? nextPools : DEFAULT_POOLS);
    setRecords(Array.isArray(nextRecords) ? nextRecords : []);
    setBirthdays(nextBirthdays && typeof nextBirthdays === 'object' ? nextBirthdays : {});
    setActiveSwimmer(validSwimmers[0]);
    setEditingRecordId(null);
    setSyncStatus(`家族ID「${normalized}」のローカルデータを読み込みました。`);
  };

  useEffect(() => {
    try {
      localStorage.setItem(keys.swimmers, JSON.stringify(swimmers));
    } catch {
      // ignore
    }
  }, [keys.swimmers, swimmers]);

  useEffect(() => {
    try {
      localStorage.setItem(keys.pools, JSON.stringify(poolMaster));
    } catch {
      // ignore
    }
  }, [keys.pools, poolMaster]);

  useEffect(() => {
    try {
      localStorage.setItem(keys.records, JSON.stringify(records));
    } catch {
      // ignore
    }
  }, [keys.records, records]);

  useEffect(() => {
    try {
      localStorage.setItem(keys.birthdays, JSON.stringify(birthdays));
    } catch {
      // ignore
    }
  }, [keys.birthdays, birthdays]);

  useEffect(() => {
    if (!swimmers.includes(activeSwimmer) && swimmers.length > 0) {
      setActiveSwimmer(swimmers[0]);
    }
    setSwimmerEditDrafts((prev) => {
      const next = {};
      for (const s of swimmers) {
        next[s] = prev[s] !== undefined ? prev[s] : s;
      }
      return next;
    });
  }, [swimmers, activeSwimmer]);

  // Supabaseへ手動同期（送信・上書き）
  const handleSyncToSupabase = async () => {
    if (!isSupabaseConfigured || !supabase) {
      setSyncStatus('環境変数（VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY）が未設定です。');
      return;
    }
    setSyncing(true);
    setSyncStatus('');

    try {
      // 1. 家族設定（選手・生年月日・プールマスタ）を upsert
      const { error: settingsError } = await supabase
        .from('swim_family_settings')
        .upsert(
          {
            family_id: familyId,
            swimmers,
            birthdays,
            pool_master: poolMaster,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'family_id' }
        );
      if (settingsError) throw settingsError;

      // 2. 記録を upsert（現在のローカル記録を同期）
      if (records.length > 0) {
        const rows = records.map((r) => ({
          family_id: familyId,
          id: r.id,
          swimmer: r.swimmer,
          course: r.course || '25m',
          event: r.event,
          date: r.date,
          time_ms: r.timeMs,
          laps: Array.isArray(r.laps) ? r.laps : [],
          pool: r.pool || '',
          memo: r.memo || '',
          created_at: r.createdAt || Date.now(),
        }));

        const { error: recordsError } = await supabase
          .from('swim_records')
          .upsert(rows, { onConflict: 'family_id,id' });
        if (recordsError) throw recordsError;
      }

      const nowTime = new Date().toLocaleTimeString('ja-JP', {
        hour: '2-digit',
        minute: '2-digit',
      });
      setSyncStatus(`「${familyId}」をSupabaseへ同期しました（${nowTime}・${records.length}件）`);
    } catch (err) {
      setSyncStatus(`同期エラー: ${err?.message || '通信に失敗しました'}`);
    } finally {
      setSyncing(false);
    }
  };

  // Supabaseから手動取得（読み込み）
  const handlePullFromSupabase = async () => {
    if (!isSupabaseConfigured || !supabase) {
      setSyncStatus('環境変数（VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY）が未設定です。');
      return;
    }
    setSyncing(true);
    setSyncStatus('');

    try {
      const { data: settingsRow, error: settingsError } = await supabase
        .from('swim_family_settings')
        .select('swimmers, birthdays, pool_master')
        .eq('family_id', familyId)
        .maybeSingle();
      if (settingsError) throw settingsError;

      const { data: recordRows, error: recordsError } = await supabase
        .from('swim_records')
        .select('id, swimmer, course, event, date, time_ms, laps, pool, memo, created_at')
        .eq('family_id', familyId)
        .order('created_at', { ascending: false });
      if (recordsError) throw recordsError;

      if (settingsRow) {
        if (Array.isArray(settingsRow.swimmers) && settingsRow.swimmers.length > 0) {
          setSwimmers(settingsRow.swimmers);
        }
        if (settingsRow.birthdays && typeof settingsRow.birthdays === 'object') {
          setBirthdays(settingsRow.birthdays);
        }
        if (Array.isArray(settingsRow.pool_master)) {
          setPoolMaster(settingsRow.pool_master);
        }
      }

      const mappedRecords = Array.isArray(recordRows)
        ? recordRows.map((row) => ({
            id: row.id,
            swimmer: row.swimmer,
            course: row.course || '25m',
            event: row.event,
            date: row.date,
            timeMs: Number(row.time_ms),
            laps: Array.isArray(row.laps) ? row.laps : [],
            pool: row.pool || '',
            memo: row.memo || '',
            createdAt: Number(row.created_at) || Date.now(),
          }))
        : [];

      setRecords(mappedRecords);
      setEditingRecordId(null);
      setSyncStatus(`「${familyId}」の最新データを取得しました（${mappedRecords.length}件）`);
    } catch (err) {
      setSyncStatus(`取得エラー: ${err?.message || '通信に失敗しました'}`);
    } finally {
      setSyncing(false);
    }
  };

  const formEventOptions = useMemo(
    () => getAvailableEventsForCourse(course),
    [course]
  );

  const chartEventOptions = useMemo(
    () => getAvailableEventsForCourse(chartCourse),
    [chartCourse]
  );

  const lastFilledLapDigits = useMemo(() => {
    for (let i = laps.length - 1; i >= 0; i--) {
      if (laps[i].digits) return laps[i].digits;
    }
    return '';
  }, [laps]);

  const effectiveGoalDigits =
    manualGoalDigits !== null ? manualGoalDigits : lastFilledLapDigits;
  const isAutoSyncedFromLap =
    manualGoalDigits === null && Boolean(lastFilledLapDigits);

  const isLongDistanceEvent = getEventDistance(eventName) >= 400;
  const nextLapLabel = suggestNextLapDistance(laps, eventName, course);

  const bestByKey = useMemo(() => {
    const map = new Map();
    for (const r of records) {
      if (typeof r.timeMs !== 'number') continue;
      const c = r.course || '25m';
      const key = `${r.swimmer}__${r.event}__${c}`;
      const currentBest = map.get(key);
      if (currentBest == null || r.timeMs < currentBest) {
        map.set(key, r.timeMs);
      }
    }
    return map;
  }, [records]);

  const selectablePools = useMemo(() => {
    const list = [...poolMaster];
    const seen = new Set(list);
    for (const r of records) {
      if (r.pool && r.pool.trim() && !seen.has(r.pool.trim())) {
        seen.add(r.pool.trim());
        list.push(r.pool.trim());
      }
    }
    return list;
  }, [poolMaster, records]);

  const swimmerRecords = useMemo(() => {
    return records
      .filter((r) => r.swimmer === activeSwimmer)
      .sort((a, b) => {
        if (b.date !== a.date) return b.date.localeCompare(a.date);
        return b.createdAt - a.createdAt;
      });
  }, [records, activeSwimmer]);

  const availableEventsForSwimmer = useMemo(() => {
    const recordedSet = new Set(swimmerRecords.map((r) => r.event));
    return EVENTS.filter((ev) => recordedSet.has(ev));
  }, [swimmerRecords]);

  const effectiveFilterEvent =
    filterEvent === 'ALL' || availableEventsForSwimmer.includes(filterEvent)
      ? filterEvent
      : 'ALL';

  const visibleRecords = useMemo(() => {
    if (effectiveFilterEvent === 'ALL') return swimmerRecords;
    return swimmerRecords.filter((r) => r.event === effectiveFilterEvent);
  }, [swimmerRecords, effectiveFilterEvent]);

  const togglePanel = (panelName) => {
    setPanelMsg('');
    setActivePanel((prev) => (prev === panelName ? null : panelName));
  };

  const handleAddSwimmer = (e) => {
    e.preventDefault();
    setPanelMsg('');
    const trimmed = newSwimmerName.trim();
    if (!trimmed) {
      setPanelMsg('追加する名前を入力してください。');
      return;
    }
    if (swimmers.includes(trimmed)) {
      setPanelMsg(`「${trimmed}」はすでに登録されています。`);
      return;
    }
    setSwimmers((prev) => [...prev, trimmed]);
    setActiveSwimmer(trimmed);
    setNewSwimmerName('');
    setPanelMsg(`「${trimmed}」を追加しました。`);
  };

  const handleRenameSwimmer = (oldName) => {
    setPanelMsg('');
    const nextName = (swimmerEditDrafts[oldName] ?? oldName).trim();
    if (!nextName) {
      setPanelMsg('名前を空にはできません。');
      return;
    }
    if (nextName === oldName) return;
    if (swimmers.includes(nextName)) {
      setPanelMsg(`「${nextName}」はすでに存在します。`);
      return;
    }

    setSwimmers((prev) => prev.map((s) => (s === oldName ? nextName : s)));
    setRecords((prev) =>
      prev.map((r) => (r.swimmer === oldName ? { ...r, swimmer: nextName } : r))
    );
    setBirthdays((prev) => {
      const next = { ...prev };
      if (next[oldName] !== undefined) {
        next[nextName] = next[oldName];
        delete next[oldName];
      }
      return next;
    });
    if (activeSwimmer === oldName) {
      setActiveSwimmer(nextName);
    }
    setPanelMsg(`「${oldName}」を「${nextName}」に変更しました。`);
  };

  const handleRemoveSwimmer = (targetName) => {
    setPanelMsg('');
    if (swimmers.length <= 1) {
      setPanelMsg('選手は最低1人必要です。');
      return;
    }
    const ok = window.confirm(
      `「${targetName}」をリストから削除しますか？\n（※すでに保存されている記録データはそのまま残ります）`
    );
    if (!ok) return;

    const nextList = swimmers.filter((s) => s !== targetName);
    setSwimmers(nextList);
    if (activeSwimmer === targetName) {
      setActiveSwimmer(nextList[0]);
    }
    setPanelMsg(`「${targetName}」を削除しました。`);
  };

  const handleAddPoolMaster = (e) => {
    e.preventDefault();
    setPanelMsg('');
    const trimmed = newPoolName.trim();
    if (!trimmed) {
      setPanelMsg('プール名を入力してください。');
      return;
    }
    if (poolMaster.includes(trimmed)) {
      setPanelMsg(`「${trimmed}」はすでにプールマスタに登録されています。`);
      return;
    }
    setPoolMaster((prev) => [...prev, trimmed]);
    setPoolName(trimmed);
    setNewPoolName('');
    setPanelMsg(`プールマスタに「${trimmed}」を追加しました。`);
  };

  const handleRemovePoolMaster = (targetPool) => {
    setPoolMaster((prev) => prev.filter((p) => p !== targetPool));
    setPanelMsg(`プールマスタから「${targetPool}」を削除しました。`);
  };

  const handleBirthdayChange = (name, value) => {
    setBirthdays((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleCourseChange = (nextCourse) => {
    setCourse(nextCourse);
    const available = getAvailableEventsForCourse(nextCourse);
    const nextEvent = available.includes(eventName)
      ? eventName
      : available[0] || '50m 自由形';
    setEventName(nextEvent);
    setLaps(createDefaultLapsForEvent(nextEvent, nextCourse));
    setManualGoalDigits(null);
  };

  const handleChartCourseChange = (nextCourse) => {
    setChartCourse(nextCourse);
    const available = getAvailableEventsForCourse(nextCourse);
    if (!available.includes(chartEvent) && available.length > 0) {
      setChartEvent(available[0]);
    }
  };

  const handleEventChange = (nextEvent) => {
    setEventName(nextEvent);
    setLaps(createDefaultLapsForEvent(nextEvent, course));
    setManualGoalDigits(null);
  };

  const handleAddLapRow = () => {
    const nextDist = suggestNextLapDistance(laps, eventName, course);
    setLaps((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        distance: nextDist,
        digits: '',
      },
    ]);
  };

  const handleUpdateLap = (id, patch) => {
    setLaps((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  };

  const handleRemoveLap = (id) => {
    setLaps((prev) => prev.filter((l) => l.id !== id));
  };

  const handleStartEditRecord = (record) => {
    setErrorMsg('');
    setEditingRecordId(record.id);
    if (record.swimmer && swimmers.includes(record.swimmer)) {
      setActiveSwimmer(record.swimmer);
    }
    const recCourse = record.course || '25m';
    const available = getAvailableEventsForCourse(recCourse);
    const recEvent = available.includes(record.event)
      ? record.event
      : available[0] || '50m 自由形';

    setCourse(recCourse);
    setEventName(recEvent);
    setDate(record.date || todayString());

    const loadedLaps =
      Array.isArray(record.laps) && record.laps.length > 0
        ? record.laps.map((lap, idx) => ({
            id: `${record.id}-lap-${idx}`,
            distance: lap.distance || `${(idx + 1) * getLapStep(recEvent, recCourse)}m`,
            digits: msToDigits(lap.timeMs),
          }))
        : createDefaultLapsForEvent(recEvent, recCourse);

    setLaps(loadedLaps);
    setManualGoalDigits(msToDigits(record.timeMs));
    setPoolName(record.pool || '');
    setMemo(record.memo || '');

    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCancelEdit = () => {
    setEditingRecordId(null);
    setErrorMsg('');
    setLaps(createDefaultLapsForEvent(eventName, course));
    setManualGoalDigits(null);
    setMemo('');
  };

  const handleSubmitRecord = (e) => {
    e.preventDefault();
    setErrorMsg('');

    const ms = digitsToMs(effectiveGoalDigits);
    if (ms == null) {
      setErrorMsg('Lapタイム（またはゴールタイム）を数字で入力してください（例: 32.45 なら「3245」）。');
      return;
    }

    const parsedLaps = [];
    const step = getLapStep(eventName, course);
    for (const lap of laps) {
      if (!lap.digits) continue;
      const lapMs = digitsToMs(lap.digits);
      if (lapMs == null) {
        setErrorMsg(`Lap（${lap.distance || '区間'}）のタイムが正しくありません。`);
        return;
      }
      parsedLaps.push({
        distance: (lap.distance || '').trim() || `${(parsedLaps.length + 1) * step}m`,
        timeMs: lapMs,
      });
    }

    const trimmedPool = poolName.trim();
    if (trimmedPool && !poolMaster.includes(trimmedPool)) {
      setPoolMaster((prev) => [...prev, trimmedPool]);
    }

    if (editingRecordId) {
      setRecords((prev) =>
        prev.map((r) =>
          r.id === editingRecordId
            ? {
                ...r,
                swimmer: activeSwimmer,
                course,
                event: eventName,
                date: date || todayString(),
                timeMs: ms,
                laps: parsedLaps,
                pool: trimmedPool,
                memo: memo.trim(),
              }
            : r
        )
      );
      setEditingRecordId(null);
    } else {
      const newRecord = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        swimmer: activeSwimmer,
        course,
        event: eventName,
        date: date || todayString(),
        timeMs: ms,
        laps: parsedLaps,
        pool: trimmedPool,
        memo: memo.trim(),
        createdAt: Date.now(),
      };
      setRecords((prev) => [newRecord, ...prev]);
    }

    setLaps(createDefaultLapsForEvent(eventName, course));
    setManualGoalDigits(null);
    setMemo('');
    setChartEvent(eventName);
    setChartCourse(course);
  };

  const handleDelete = (record) => {
    const target = typeof record === 'object' && record !== null ? record : null;
    const id = target ? target.id : record;
    const summary = target
      ? `${target.swimmer}の「${target.event}（${formatMs(target.timeMs)}・${target.date}）」`
      : 'この記録';
    const ok = window.confirm(`${summary}を削除しますか？\n削除した記録は元に戻せません。`);
    if (!ok) return;
    if (editingRecordId === id) {
      setEditingRecordId(null);
    }
    setRecords((prev) => prev.filter((r) => r.id !== id));
  };

  const handleExportCsv = () => {
    const header = [
      '日付',
      '名前',
      '年齢',
      '水路',
      '種目',
      'タイム',
      '自己ベスト',
      'Lapタイム',
      'プール名',
      'メモ',
    ];
    const sorted = [...records].sort((a, b) => b.date.localeCompare(a.date));

    const rows = sorted.map((r) => {
      const c = r.course || '25m';
      const bestMs = bestByKey.get(`${r.swimmer}__${r.event}__${c}`);
      const isBest = bestMs != null && r.timeMs === bestMs ? 'PB' : '';
      const ageObj = birthdays[r.swimmer]
        ? getAgeYearsMonths(birthdays[r.swimmer], r.date)
        : null;
      const ageLabel = formatAgeYearsMonths(ageObj);
      const lapSummary = Array.isArray(r.laps)
        ? r.laps.map((l) => `${l.distance}:${formatMs(l.timeMs)}`).join(' / ')
        : '';
      const cols = [
        r.date,
        r.swimmer,
        ageLabel,
        courseShortLabel(c),
        r.event,
        formatMs(r.timeMs),
        isBest,
        lapSummary,
        r.pool || '',
        r.memo || '',
      ];
      return cols
        .map((v) => `"${String(v).replaceAll('"', '""')}"`)
        .join(',');
    });

    const csvContent = '\uFEFF' + [header.join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `swim-records_${familyId}_${todayString()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-sky-100/80 via-sky-50/40 to-cyan-50/70 pb-12 text-sky-950">
      {/* ヘッダー ＋ 家族ID・同期バー ＋ 人物セレクター */}
      <header className="sticky top-0 z-20 border-b border-sky-200 bg-white/95 shadow-xs backdrop-blur-xs">
        <div className="bg-gradient-to-r from-sky-500 to-cyan-500 text-white">
          <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-2 px-4 py-2.5">
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold tracking-tight sm:text-lg">
                スイムタイム記録
              </h1>
              <button
                type="button"
                onClick={() => togglePanel('family')}
                className="rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-bold text-white hover:bg-white/30"
                title="家族IDを切り替える"
              >
                ID: {familyId}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => togglePanel('swimmers')}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold transition ${
                  activePanel === 'swimmers'
                    ? 'border-white bg-white text-sky-700'
                    : 'border-white/60 bg-white/15 text-white hover:bg-white/25'
                }`}
              >
                選手
              </button>
              <button
                type="button"
                onClick={() => togglePanel('pools')}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold transition ${
                  activePanel === 'pools'
                    ? 'border-white bg-white text-sky-700'
                    : 'border-white/60 bg-white/15 text-white hover:bg-white/25'
                }`}
              >
                プール
              </button>
              <button
                type="button"
                onClick={() => togglePanel('birthdays')}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold transition ${
                  activePanel === 'birthdays'
                    ? 'border-white bg-white text-sky-700'
                    : 'border-white/60 bg-white/15 text-white hover:bg-white/25'
                }`}
              >
                生年月日
              </button>
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={records.length === 0}
                className="rounded-lg bg-white px-2.5 py-1.5 text-xs font-bold text-sky-600 shadow-xs transition hover:bg-sky-50 disabled:cursor-not-allowed disabled:opacity-45"
              >
                CSV
              </button>
            </div>
          </div>
        </div>

        {/* 家族ID・Supabase手動同期バー ＋ 人物切り替えタブ */}
        <div className="mx-auto max-w-3xl space-y-2.5 px-4 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-200/80 bg-sky-50/70 px-3 py-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-bold text-sky-900">保存: localStorage</span>
              <span className="text-sky-400">|</span>
              <span className="font-semibold text-sky-700">家族: {familyId}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handlePullFromSupabase}
                disabled={syncing || !isSupabaseConfigured}
                className="rounded-lg border border-sky-300 bg-white px-2.5 py-1 text-xs font-bold text-sky-800 transition hover:bg-sky-100 disabled:cursor-not-allowed disabled:opacity-45"
              >
                {syncing ? '処理中...' : 'Supabaseから取得'}
              </button>
              <button
                type="button"
                onClick={handleSyncToSupabase}
                disabled={syncing || !isSupabaseConfigured}
                className="rounded-lg bg-teal-600 px-2.5 py-1 text-xs font-bold text-white shadow-2xs transition hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-45"
              >
                {syncing ? '同期中...' : 'Supabaseへ同期'}
              </button>
            </div>
          </div>

          {syncStatus && (
            <p className="rounded-lg bg-sky-100/80 px-3 py-1.5 text-xs font-semibold text-sky-900">
              {syncStatus}
            </p>
          )}

          <div
            className="grid gap-2"
            style={{
              gridTemplateColumns: `repeat(${Math.min(swimmers.length, 4)}, minmax(0, 1fr))`,
            }}
          >
            {swimmers.map((name) => {
              const active = activeSwimmer === name;
              const birth = birthdays[name];
              const ageToday = birth ? getAgeYearsMonths(birth, todayString()) : null;

              return (
                <button
                  key={name}
                  type="button"
                  onClick={() => setActiveSwimmer(name)}
                  className={`rounded-xl border py-2 text-center text-sm font-bold transition ${
                    active
                      ? 'border-sky-500 bg-sky-500 text-white shadow-xs'
                      : 'border-sky-200/80 bg-sky-50/70 text-sky-900 hover:bg-sky-100/80'
                  }`}
                >
                  <div className="truncate px-1">{name}</div>
                  {ageToday && (
                    <div
                      className={`text-[10px] font-semibold ${
                        active ? 'text-sky-100' : 'text-sky-600'
                      }`}
                    >
                      {formatAgeYearsMonths(ageToday)}
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          {/* ① 家族ID切替パネル */}
          {activePanel === 'family' && (
            <div className="space-y-2.5 rounded-xl border border-sky-200 bg-sky-50/80 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-sky-900">
                  家族IDの切替（家族A / 家族B などの識別子）
                </span>
                <button
                  type="button"
                  onClick={() => setActivePanel(null)}
                  className="text-xs font-semibold text-sky-600 hover:text-sky-800"
                >
                  閉じる
                </button>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={familyInput}
                  onChange={(e) => setFamilyInput(e.target.value)}
                  placeholder="例: family-a / family-b"
                  className="flex-1 rounded-lg border border-sky-200 bg-white px-3 py-1.5 text-xs text-sky-950 focus:border-sky-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    switchFamilyId(familyInput);
                    setActivePanel(null);
                  }}
                  className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-sky-700"
                >
                  切替
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {['family-a', 'family-b'].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      switchFamilyId(preset);
                      setActivePanel(null);
                    }}
                    className="rounded-md bg-white px-2.5 py-1 text-xs font-semibold text-sky-800 ring-1 ring-sky-200 hover:bg-sky-100"
                  >
                    {preset} に切替
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* ② 選手管理パネル */}
          {activePanel === 'swimmers' && (
            <div className="space-y-3 rounded-xl border border-sky-200 bg-sky-50/80 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-sky-900">
                  選手の追加・名前変更・削除（現在 {swimmers.length}名）
                </span>
                <button
                  type="button"
                  onClick={() => setActivePanel(null)}
                  className="text-xs font-semibold text-sky-600 hover:text-sky-800"
                >
                  閉じる
                </button>
              </div>

              <form onSubmit={handleAddSwimmer} className="flex gap-2">
                <input
                  type="text"
                  value={newSwimmerName}
                  onChange={(e) => setNewSwimmerName(e.target.value)}
                  placeholder="新しい選手名を入力"
                  className="flex-1 rounded-lg border border-sky-200 bg-white px-3 py-1.5 text-xs text-sky-950 focus:border-sky-400 focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-sky-700"
                >
                  追加
                </button>
              </form>

              <div className="space-y-2">
                {swimmers.map((name) => {
                  const draft = swimmerEditDrafts[name] ?? name;
                  const changed = draft.trim() !== name && draft.trim() !== '';
                  return (
                    <div
                      key={name}
                      className="flex items-center gap-2 rounded-lg bg-white p-2 ring-1 ring-sky-200/70"
                    >
                      <input
                        type="text"
                        value={draft}
                        onChange={(e) =>
                          setSwimmerEditDrafts((prev) => ({
                            ...prev,
                            [name]: e.target.value,
                          }))
                        }
                        className="min-w-0 flex-1 rounded-lg border border-sky-200 px-2.5 py-1 text-xs font-bold text-sky-950 focus:border-sky-400 focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={!changed}
                        onClick={() => handleRenameSwimmer(name)}
                        className="rounded-lg bg-sky-100 px-2.5 py-1 text-xs font-bold text-sky-800 hover:bg-sky-200 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        変更
                      </button>
                      <button
                        type="button"
                        disabled={swimmers.length <= 1}
                        onClick={() => handleRemoveSwimmer(name)}
                        className="rounded-lg px-2 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-30"
                      >
                        削除
                      </button>
                    </div>
                  );
                })}
              </div>

              {panelMsg && (
                <p className="text-xs font-semibold text-sky-800">{panelMsg}</p>
              )}
            </div>
          )}

          {/* ③ プールマスタ管理パネル */}
          {activePanel === 'pools' && (
            <div className="space-y-3 rounded-xl border border-sky-200 bg-sky-50/80 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-sky-900">
                  プールマスタ登録・管理（{poolMaster.length}件）
                </span>
                <button
                  type="button"
                  onClick={() => setActivePanel(null)}
                  className="text-xs font-semibold text-sky-600 hover:text-sky-800"
                >
                  閉じる
                </button>
              </div>

              <form onSubmit={handleAddPoolMaster} className="flex gap-2">
                <input
                  type="text"
                  value={newPoolName}
                  onChange={(e) => setNewPoolName(e.target.value)}
                  placeholder="例: アクアパレットまつやま"
                  className="flex-1 rounded-lg border border-sky-200 bg-white px-3 py-1.5 text-xs text-sky-950 focus:border-sky-400 focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-teal-700"
                >
                  マスタ追加
                </button>
              </form>

              {poolMaster.length === 0 ? (
                <p className="text-xs text-sky-600">
                  登録済みのプールマスタはありません。よく行くプールを追加しておくと入力時にすぐ選べます。
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {poolMaster.map((p) => (
                    <span
                      key={p}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-sky-900 ring-1 ring-sky-200/80"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setPoolName(p);
                          setActivePanel(null);
                        }}
                        className="hover:text-sky-600"
                        title="このプールを入力欄にセット"
                      >
                        {p}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemovePoolMaster(p)}
                        className="text-sky-400 hover:text-rose-600"
                        title="マスタから削除"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}

              {panelMsg && (
                <p className="text-xs font-semibold text-sky-800">{panelMsg}</p>
              )}
            </div>
          )}

          {/* ④ 生年月日設定パネル */}
          {activePanel === 'birthdays' && (
            <div className="rounded-xl border border-sky-200 bg-sky-50/80 p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-bold text-sky-900">
                  生年月日登録（「○歳○ヶ月」表示に使用）
                </span>
                <button
                  type="button"
                  onClick={() => setActivePanel(null)}
                  className="text-xs font-semibold text-sky-600 hover:text-sky-800"
                >
                  閉じる
                </button>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {swimmers.map((name) => (
                  <div key={name} className="rounded-lg bg-white p-2 ring-1 ring-sky-200/70">
                    <label className="mb-1 block text-xs font-bold text-sky-900">
                      {name}
                    </label>
                    <input
                      type="date"
                      value={birthdays[name] || ''}
                      onChange={(e) => handleBirthdayChange(name, e.target.value)}
                      className="w-full rounded-lg border border-sky-200 px-2 py-1 text-xs text-sky-950 focus:border-sky-400 focus:outline-none"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-5 px-4 pt-4">
        {/* 入力・編集カード */}
        <section
          className={`rounded-2xl border bg-white p-4 shadow-xs sm:p-5 ${
            editingRecordId ? 'border-amber-400 ring-2 ring-amber-200/70' : 'border-sky-200/80'
          }`}
        >
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-sky-900">
              {editingRecordId
                ? `${activeSwimmer}の記録を編集する`
                : `${activeSwimmer}のタイムを記録する`}
            </h2>
            {editingRecordId && (
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                編集中
              </span>
            )}
          </div>

          <div className="mb-3 grid grid-cols-2 gap-2">
            {COURSES.map((c) => {
              const active = course === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => handleCourseChange(c.id)}
                  className={`rounded-xl border px-3 py-2 text-center text-xs font-bold transition sm:text-sm ${
                    active
                      ? c.id === '50m'
                        ? 'border-teal-600 bg-teal-600 text-white shadow-xs'
                        : 'border-sky-600 bg-sky-600 text-white shadow-xs'
                      : 'border-sky-200/80 bg-sky-50/60 text-sky-800 hover:bg-sky-100/70'
                  }`}
                >
                  {c.label}
                </button>
              );
            })}
          </div>

          <form onSubmit={handleSubmitRecord} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-sky-800">
                  日付
                </label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full rounded-xl border border-sky-200 bg-white px-3 py-2 text-sm text-sky-950 focus:border-sky-400 focus:ring-2 focus:ring-sky-200 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-sky-800">
                  種目
                </label>
                <select
                  value={eventName}
                  onChange={(e) => handleEventChange(e.target.value)}
                  className="w-full rounded-xl border border-sky-200 bg-white px-3 py-2 text-sm text-sky-950 focus:border-sky-400 focus:ring-2 focus:ring-sky-200 focus:outline-none"
                >
                  {formEventOptions.map((ev) => (
                    <option key={ev} value={ev}>
                      {ev}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* ① Lapタイム入力エリア */}
            <div className="rounded-xl border border-sky-200/80 bg-sky-50/60 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-bold text-sky-900">
                    Lapタイム（通過タイム）
                  </span>
                  <span className="ml-1.5 text-[11px] text-sky-600">
                    {isLongDistanceEvent
                      ? '※長距離は必要なLapを順に追加（最後のLapがゴールに反映）'
                      : '※最後のLapがゴールタイムに自動反映'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleAddLapRow}
                  className="rounded-lg border border-sky-300 bg-white px-2.5 py-1 text-xs font-bold text-sky-700 shadow-2xs transition hover:bg-sky-100"
                >
                  {isLongDistanceEvent ? `＋ Lapを追加（${nextLapLabel}）` : '＋ Lapを追加'}
                </button>
              </div>

              {laps.length > 0 && (
                <div className="mt-2.5 space-y-2">
                  {laps.map((lap, idx) => (
                    <div key={lap.id} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={lap.distance}
                        onChange={(e) =>
                          handleUpdateLap(lap.id, { distance: e.target.value })
                        }
                        placeholder={`${(idx + 1) * getLapStep(eventName, course)}m`}
                        className="w-20 shrink-0 rounded-xl border border-sky-200 bg-white px-2.5 py-1.5 text-center text-xs font-bold text-sky-950 focus:border-sky-400 focus:outline-none"
                      />
                      <div className="flex-1">
                        <DigitTimeInput
                          digits={lap.digits}
                          onChangeDigits={(val) =>
                            handleUpdateLap(lap.id, { digits: val })
                          }
                          placeholder={idx === 0 ? '3120' : '10520'}
                          size="small"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveLap(lap.id)}
                        className="rounded-lg px-2 py-1 text-xs font-semibold text-sky-400 hover:bg-rose-50 hover:text-rose-600"
                        title="行を削除"
                      >
                        削除
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* ② ゴールタイム入力エリア */}
            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-sky-800">
                  ゴールタイム（最終Lapから自動反映）
                </label>
                {isAutoSyncedFromLap && (
                  <span className="rounded-full bg-teal-100 px-2 py-0.5 text-[11px] font-bold text-teal-800">
                    最終Lapから自動反映中
                  </span>
                )}
                {manualGoalDigits !== null && lastFilledLapDigits && (
                  <button
                    type="button"
                    onClick={() => setManualGoalDigits(null)}
                    className="text-[11px] font-bold text-sky-600 underline hover:text-sky-800"
                  >
                    最終Lapに戻す
                  </button>
                )}
              </div>
              <DigitTimeInput
                digits={effectiveGoalDigits}
                onChangeDigits={(val) => setManualGoalDigits(val)}
                placeholder="3245 / 10520"
              />
            </div>

            {/* プール名・メモ */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-sky-800">
                    プール名（マスタ選択・手入力可）
                  </label>
                  <button
                    type="button"
                    onClick={() => togglePanel('pools')}
                    className="text-[11px] font-semibold text-sky-600 underline hover:text-sky-800"
                  >
                    マスタ編集
                  </button>
                </div>
                {selectablePools.length > 0 && (
                  <select
                    value={selectablePools.includes(poolName) ? poolName : ''}
                    onChange={(e) => {
                      if (e.target.value) setPoolName(e.target.value);
                    }}
                    className="mb-1.5 w-full rounded-xl border border-sky-200 bg-sky-50/70 px-3 py-1.5 text-xs font-semibold text-sky-900 focus:border-sky-400 focus:outline-none"
                  >
                    <option value="">-- 登録済みプールから選ぶ --</option>
                    {selectablePools.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                )}
                <input
                  type="text"
                  placeholder="例: アクアパレットまつやま"
                  value={poolName}
                  onChange={(e) => setPoolName(e.target.value)}
                  className="w-full rounded-xl border border-sky-200 bg-white px-3 py-2 text-sm text-sky-950 focus:border-sky-400 focus:ring-2 focus:ring-sky-200 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-sky-800">
                  メモ（大会名・ターン・体調など任意）
                </label>
                <input
                  type="text"
                  placeholder="例: 冬季記録会・ベスト更新！"
                  value={memo}
                  onChange={(e) => setMemo(e.target.value)}
                  className="w-full rounded-xl border border-sky-200 bg-white px-3 py-2 text-sm text-sky-950 focus:border-sky-400 focus:ring-2 focus:ring-sky-200 focus:outline-none"
                />
              </div>
            </div>

            {errorMsg && (
              <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-600">
                {errorMsg}
              </p>
            )}

            <div className="flex gap-2">
              {editingRecordId && (
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-2.5 text-sm font-bold text-sky-800 transition hover:bg-sky-100"
                >
                  キャンセル
                </button>
              )}
              <button
                type="submit"
                className={`flex-1 rounded-xl py-2.5 text-sm font-bold text-white shadow-xs transition ${
                  editingRecordId
                    ? 'bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600'
                    : 'bg-gradient-to-r from-sky-500 to-cyan-500 hover:from-sky-600 hover:to-cyan-600'
                }`}
              >
                {editingRecordId
                  ? `${activeSwimmer}の記録を更新する（${courseShortLabel(course)}）`
                  : `${activeSwimmer}のタイムを保存（${courseShortLabel(course)}）`}
              </button>
            </div>
          </form>
        </section>

        {/* 種目別タイム推移グラフ */}
        <section className="rounded-2xl border border-sky-200/80 bg-white p-4 shadow-xs sm:p-5">
          <div className="mb-3 flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
            <h2 className="text-sm font-bold text-sky-900">
              {activeSwimmer}のタイム推移グラフ
            </h2>
            <div className="flex flex-wrap gap-2">
              <select
                value={chartCourse}
                onChange={(e) => handleChartCourseChange(e.target.value)}
                className="rounded-lg border border-sky-200 bg-sky-50/70 px-2.5 py-1.5 text-xs font-semibold text-sky-900"
              >
                {COURSES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
              <select
                value={chartEvent}
                onChange={(e) => setChartEvent(e.target.value)}
                className="rounded-lg border border-sky-200 bg-sky-50/70 px-2.5 py-1.5 text-xs font-semibold text-sky-900"
              >
                {chartEventOptions.map((ev) => (
                  <option key={ev} value={ev}>
                    {ev}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <TimeTrendChart
            records={records}
            swimmerName={activeSwimmer}
            eventName={chartEvent}
            courseId={chartCourse}
          />
        </section>

        {/* 記録一覧 */}
        <section className="rounded-2xl border border-sky-200/80 bg-white p-4 shadow-xs sm:p-5">
          <div className="mb-3 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-sky-900">
                {activeSwimmer}の記録一覧
              </h2>
              <span className="text-xs font-semibold text-sky-600">
                {visibleRecords.length}件
              </span>
            </div>

            {availableEventsForSwimmer.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setFilterEvent('ALL')}
                  className={`rounded-full px-3 py-1 text-xs font-bold transition ${
                    effectiveFilterEvent === 'ALL'
                      ? 'bg-sky-500 text-white'
                      : 'bg-sky-50 text-sky-800 hover:bg-sky-100'
                  }`}
                >
                  すべて
                </button>
                {availableEventsForSwimmer.map((ev) => {
                  const active = effectiveFilterEvent === ev;
                  return (
                    <button
                      key={ev}
                      type="button"
                      onClick={() => setFilterEvent(ev)}
                      className={`rounded-full px-3 py-1 text-xs font-bold transition ${
                        active
                          ? 'bg-sky-500 text-white'
                          : 'bg-sky-50 text-sky-800 hover:bg-sky-100'
                      }`}
                    >
                      {ev}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {visibleRecords.length === 0 ? (
            <p className="py-8 text-center text-sm text-sky-700">
              {activeSwimmer}の記録がまだありません。上のフォームからタイムを追加してください。
            </p>
          ) : (
            <ul className="space-y-2">
              {visibleRecords.map((r) => {
                const c = r.course || '25m';
                const bestMs = bestByKey.get(`${r.swimmer}__${r.event}__${c}`);
                const isBest = bestMs != null && r.timeMs === bestMs;
                const hasLaps = Array.isArray(r.laps) && r.laps.length > 0;
                const ageObj = birthdays[r.swimmer]
                  ? getAgeYearsMonths(birthdays[r.swimmer], r.date)
                  : null;
                const ageLabel = formatAgeYearsMonths(ageObj);
                const isEditingThis = editingRecordId === r.id;

                return (
                  <li
                    key={r.id}
                    className={`rounded-xl border px-3 py-3 ${
                      isEditingThis
                        ? 'border-amber-400 bg-amber-100/70'
                        : isBest
                        ? 'border-amber-300 bg-amber-50/90'
                        : 'border-sky-100 bg-sky-50/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                              c === '50m'
                                ? 'bg-teal-100 text-teal-800'
                                : 'bg-sky-100 text-sky-800'
                            }`}
                          >
                            {courseShortLabel(c)}
                          </span>
                          <span className="text-xs font-bold text-sky-950">{r.event}</span>
                          <span className="text-xs text-sky-600">{r.date}</span>
                          {ageLabel && (
                            <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-800">
                              {ageLabel}
                            </span>
                          )}
                          {isBest && (
                            <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[11px] font-bold text-amber-950">
                              自己ベスト
                            </span>
                          )}
                        </div>

                        {(r.pool || r.memo) && (
                          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-sky-700">
                            {r.pool && (
                              <span className="font-semibold text-sky-800">
                                @{r.pool}
                              </span>
                            )}
                            {r.memo && <span className="truncate">{r.memo}</span>}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <span
                          className={`text-base font-bold tabular-nums ${
                            isBest ? 'text-amber-700' : 'text-sky-950'
                          }`}
                        >
                          {formatMs(r.timeMs)}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleStartEditRecord(r)}
                          className="rounded px-2 py-1 text-xs font-semibold text-sky-600 hover:bg-sky-100 hover:text-sky-800"
                          title="編集"
                        >
                          編集
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(r)}
                          className="rounded px-2 py-1 text-xs text-sky-500 hover:bg-rose-50 hover:text-rose-600"
                          title="削除"
                        >
                          削除
                        </button>
                      </div>
                    </div>

                    {hasLaps && (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-sky-200/60 pt-2">
                        <span className="text-[11px] font-bold text-sky-700">Lap:</span>
                        {r.laps.map((lap, idx) => {
                          const prevMs = idx === 0 ? 0 : r.laps[idx - 1].timeMs;
                          const splitMs = lap.timeMs - prevMs;
                          return (
                            <span
                              key={`${lap.distance}-${idx}`}
                              className="rounded-md bg-white/90 px-2 py-0.5 text-[11px] text-sky-900 shadow-2xs ring-1 ring-sky-200/70 tabular-nums"
                            >
                              <strong>{lap.distance}</strong> {formatMs(lap.timeMs)}
                              {idx > 0 && splitMs > 0 && (
                                <span className="ml-1 text-sky-600">
                                  (+{formatMs(splitMs)})
                                </span>
                              )}
                            </span>
                          );
                        })}
                        {(() => {
                          const lastLap = r.laps[r.laps.length - 1];
                          const finishSplit = r.timeMs - lastLap.timeMs;
                          if (finishSplit <= 0) return null;
                          return (
                            <span className="rounded-md bg-sky-100/80 px-2 py-0.5 text-[11px] font-semibold text-sky-800 tabular-nums">
                              Finish +{formatMs(finishSplit)}
                            </span>
                          );
                        })()}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}