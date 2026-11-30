import React, { useEffect, useMemo, useState } from 'react';

const SWIMMERS = ['莉玖', '葵生', '敬大'];

const EVENTS = [
  '25m 自由形',
  '50m 自由形',
  '100m 自由形',
  '25m 背泳ぎ',
  '50m 背泳ぎ',
  '25m 平泳ぎ',
  '50m 平泳ぎ',
  '25m バタフライ',
  '50m バタフライ',
  '100m 個人メドレー',
  '200m 個人メドレー',
];

const STORAGE_KEY = 'swim_time_tracker_records_v1';

function parseTimeToMs(input) {
  if (!input) return null;
  const cleaned = String(input).trim().replace('：', ':');
  const match = cleaned.match(/^(?:(\d+):)?(\d{1,2})(?:\.(\d{1,2}))?$/);
  if (!match) return null;

  const minutes = match[1] ? parseInt(match[1], 10) : 0;
  const seconds = parseInt(match[2], 10);
  const centiRaw = match[3] ? match[3].padEnd(2, '0') : '00';
  const centiseconds = parseInt(centiRaw, 10);

  if (seconds >= 60) return null;
  return (minutes * 60 + seconds) * 1000 + centiseconds * 10;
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

function TimeTrendChart({ records, swimmerName, eventName }) {
  const series = useMemo(() => {
    return [...records]
      .filter(
        (r) =>
          r.swimmer === swimmerName &&
          r.event === eventName &&
          typeof r.timeMs === 'number'
      )
      .sort((a, b) => {
        if (a.date !== b.date) return a.date.localeCompare(b.date);
        return a.createdAt - b.createdAt;
      });
  }, [records, swimmerName, eventName]);

  if (series.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-sky-200 bg-sky-50/70 p-6 text-center text-sm text-sky-700">
        {swimmerName}の「{eventName}」の記録がまだありません。記録を追加すると推移グラフが表示されます。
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
          自己ベスト: <strong className="text-amber-600">{formatMs(bestMs)}</strong>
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
  const [records, setRecords] = useState(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  const [selectedSwimmer, setSelectedSwimmer] = useState('莉玖');
  const [eventName, setEventName] = useState('50m 自由形');
  const [date, setDate] = useState(todayString);
  const [timeInput, setTimeInput] = useState('');
  const [memo, setMemo] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [filterSwimmer, setFilterSwimmer] = useState('ALL');
  const [chartSwimmer, setChartSwimmer] = useState('莉玖');
  const [chartEvent, setChartEvent] = useState('50m 自由形');

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
    } catch {
      // ストレージ容量超過時は無視
    }
  }, [records]);

  const bestBySwimmerAndEvent = useMemo(() => {
    const map = new Map();
    for (const r of records) {
      if (typeof r.timeMs !== 'number') continue;
      const key = `${r.swimmer}__${r.event}`;
      const currentBest = map.get(key);
      if (currentBest == null || r.timeMs < currentBest) {
        map.set(key, r.timeMs);
      }
    }
    return map;
  }, [records]);

  const handleAddRecord = (e) => {
    e.preventDefault();
    setErrorMsg('');

    const ms = parseTimeToMs(timeInput);
    if (ms == null || ms <= 0) {
      setErrorMsg('タイムは「32.45」や「1:04.12」のように入力してください。');
      return;
    }

    const newRecord = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      swimmer: selectedSwimmer,
      event: eventName,
      date: date || todayString(),
      timeMs: ms,
      memo: memo.trim(),
      createdAt: Date.now(),
    };

    setRecords((prev) => [newRecord, ...prev]);
    setTimeInput('');
    setMemo('');
    setChartSwimmer(selectedSwimmer);
    setChartEvent(eventName);
  };

  const handleDelete = (id) => {
    setRecords((prev) => prev.filter((r) => r.id !== id));
  };

  const handleExportCsv = () => {
    const header = ['日付', '名前', '種目', 'タイム', '自己ベスト', 'メモ'];
    const sorted = [...records].sort((a, b) => b.date.localeCompare(a.date));

    const rows = sorted.map((r) => {
      const bestMs = bestBySwimmerAndEvent.get(`${r.swimmer}__${r.event}`);
      const isBest = bestMs != null && r.timeMs === bestMs ? 'PB' : '';
      const cols = [
        r.date,
        r.swimmer,
        r.event,
        formatMs(r.timeMs),
        isBest,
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
    a.download = `swim-records_${todayString()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const visibleRecords = useMemo(() => {
    const list =
      filterSwimmer === 'ALL'
        ? records
        : records.filter((r) => r.swimmer === filterSwimmer);
    return [...list].sort((a, b) => {
      if (b.date !== a.date) return b.date.localeCompare(a.date);
      return b.createdAt - a.createdAt;
    });
  }, [records, filterSwimmer]);

  return (
    <div className="min-h-screen bg-gradient-to-b from-sky-100/80 via-sky-50/40 to-cyan-50/70 pb-12 text-sky-950">
      <header className="sticky top-0 z-10 border-b border-sky-200 bg-gradient-to-r from-sky-500 to-cyan-500 text-white shadow-sm">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3">
          <div>
            <h1 className="text-lg font-bold tracking-tight">スイムタイム記録</h1>
            <p className="text-xs text-sky-50">莉玖・葵生・敬大のタイム＆ベスト管理</p>
          </div>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={records.length === 0}
            className="rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-sky-600 shadow-xs transition hover:bg-sky-50 disabled:cursor-not-allowed disabled:opacity-45"
          >
            CSV書き出し
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-5 px-4 pt-5">
        {/* 入力カード */}
        <section className="rounded-2xl border border-sky-200/80 bg-white p-4 shadow-xs sm:p-5">
          <h2 className="mb-3 text-sm font-bold text-sky-900">タイムを記録する</h2>

          <div className="mb-4 grid grid-cols-3 gap-2">
            {SWIMMERS.map((name) => {
              const active = selectedSwimmer === name;
              return (
                <button
                  key={name}
                  type="button"
                  onClick={() => setSelectedSwimmer(name)}
                  className={`rounded-xl border px-3 py-2.5 text-center text-sm font-bold transition ${
                    active
                      ? 'border-sky-500 bg-sky-500 text-white shadow-xs'
                      : 'border-sky-200/80 bg-sky-50/70 text-sky-900 hover:bg-sky-100/80'
                  }`}
                >
                  {name}
                </button>
              );
            })}
          </div>

          <form onSubmit={handleAddRecord} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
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
                  onChange={(e) => setEventName(e.target.value)}
                  className="w-full rounded-xl border border-sky-200 bg-white px-3 py-2 text-sm text-sky-950 focus:border-sky-400 focus:ring-2 focus:ring-sky-200 focus:outline-none"
                >
                  {EVENTS.map((ev) => (
                    <option key={ev} value={ev}>
                      {ev}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-sky-800">
                  タイム（例: 32.45 / 1:05.20）
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="32.45"
                  value={timeInput}
                  onChange={(e) => setTimeInput(e.target.value)}
                  className="w-full rounded-xl border border-sky-200 bg-white px-3 py-2 text-sm font-bold text-sky-950 tabular-nums focus:border-sky-400 focus:ring-2 focus:ring-sky-200 focus:outline-none"
                />
              </div>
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

            {errorMsg && (
              <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-600">
                {errorMsg}
              </p>
            )}

            <button
              type="submit"
              className="w-full rounded-xl bg-gradient-to-r from-sky-500 to-cyan-500 py-2.5 text-sm font-bold text-white shadow-xs transition hover:from-sky-600 hover:to-cyan-600"
            >
              {selectedSwimmer}のタイムを保存
            </button>
          </form>
        </section>

        {/* 種目別タイム推移グラフ */}
        <section className="rounded-2xl border border-sky-200/80 bg-white p-4 shadow-xs sm:p-5">
          <div className="mb-3 flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
            <h2 className="text-sm font-bold text-sky-900">種目別タイム推移グラフ</h2>
            <div className="flex flex-wrap gap-2">
              <select
                value={chartSwimmer}
                onChange={(e) => setChartSwimmer(e.target.value)}
                className="rounded-lg border border-sky-200 bg-sky-50/70 px-2.5 py-1.5 text-xs font-semibold text-sky-900"
              >
                {SWIMMERS.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
              <select
                value={chartEvent}
                onChange={(e) => setChartEvent(e.target.value)}
                className="rounded-lg border border-sky-200 bg-sky-50/70 px-2.5 py-1.5 text-xs font-semibold text-sky-900"
              >
                {EVENTS.map((ev) => (
                  <option key={ev} value={ev}>
                    {ev}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <TimeTrendChart
            records={records}
            swimmerName={chartSwimmer}
            eventName={chartEvent}
          />
        </section>

        {/* 記録一覧（自己ベスト自動ハイライト） */}
        <section className="rounded-2xl border border-sky-200/80 bg-white p-4 shadow-xs sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-sky-900">記録一覧</h2>
            <div className="flex flex-wrap gap-1.5">
              {['ALL', ...SWIMMERS].map((tab) => {
                const active = filterSwimmer === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setFilterSwimmer(tab)}
                    className={`rounded-full px-3 py-1 text-xs font-bold transition ${
                      active
                        ? 'bg-sky-500 text-white'
                        : 'bg-sky-50 text-sky-800 hover:bg-sky-100'
                    }`}
                  >
                    {tab === 'ALL' ? '全員' : tab}
                  </button>
                );
              })}
            </div>
          </div>

          {visibleRecords.length === 0 ? (
            <p className="py-8 text-center text-sm text-sky-700">
              表示できる記録がありません。上のフォームからタイムを追加してください。
            </p>
          ) : (
            <ul className="space-y-2">
              {visibleRecords.map((r) => {
                const bestMs = bestBySwimmerAndEvent.get(`${r.swimmer}__${r.event}`);
                const isBest = bestMs != null && r.timeMs === bestMs;

                return (
                  <li
                    key={r.id}
                    className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-3 ${
                      isBest
                        ? 'border-amber-300 bg-amber-50/90'
                        : 'border-sky-100 bg-sky-50/40'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-sky-100 px-2 py-0.5 text-xs font-bold text-sky-800">
                          {r.swimmer}
                        </span>
                        <span className="text-xs font-bold text-sky-950">{r.event}</span>
                        <span className="text-xs text-sky-600">{r.date}</span>
                        {isBest && (
                          <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[11px] font-bold text-amber-950">
                            自己ベスト
                          </span>
                        )}
                      </div>
                      {r.memo && (
                        <p className="mt-1 truncate text-xs text-sky-700">{r.memo}</p>
                      )}
                    </div>

                    <div className="flex items-center gap-3">
                      <span
                        className={`text-base font-bold tabular-nums ${
                          isBest ? 'text-amber-700' : 'text-sky-950'
                        }`}
                      >
                        {formatMs(r.timeMs)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDelete(r.id)}
                        className="rounded px-2 py-1 text-xs text-sky-500 hover:bg-rose-50 hover:text-rose-600"
                        title="削除"
                      >
                        削除
                      </button>
                    </div>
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