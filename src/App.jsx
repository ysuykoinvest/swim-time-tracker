import { useState, useEffect } from 'react'
import './App.css'

// お子さま3人の名前（あとで好きな名前に書き換えられます）
const CHILDREN = ['長男', '次男', '末っ子']
const EVENTS = ['自由形 25m', '自由形 50m', '自由形 100m', '平泳ぎ 50m', '背泳ぎ 50m', 'バタフライ 50m', '個人メドレー 100m']

function App() {
  // ブラウザに保存されたデータを読み込む
  const [records, setRecords] = useState(() => {
    const saved = localStorage.getItem('swim-records')
    return saved ? JSON.parse(saved) : []
  })

  const [selectedChild, setSelectedChild] = useState(CHILDREN[0])
  const [date, setDate] = useState(() => new Date().toISOString().split('T')[0])
  const [event, setEvent] = useState(EVENTS[1])
  const [time, setTime] = useState('')
  const [memo, setMemo] = useState('')

  // 記録が変わるたびにブラウザへ自動保存
  useEffect(() => {
    localStorage.setItem('swim-records', JSON.stringify(records))
  }, [records])

  const handleAdd = (e) => {
    e.preventDefault()
    if (!time.trim()) return

    const newRecord = {
      id: Date.now(),
      child: selectedChild,
      date,
      event,
      time: time.trim(),
      memo: memo.trim(),
    }

    setRecords([newRecord, ...records])
    setTime('')
    setMemo('')
  }

  const handleDelete = (id) => {
    if (window.confirm('この記録を削除しますか？')) {
      setRecords(records.filter((r) => r.id !== id))
    }
  }

  // 選択中の子どもの記録だけ絞り込む
  const filteredRecords = records.filter((r) => r.child === selectedChild)

  return (
    <div style={{ maxWidth: '480px', margin: '0 auto', padding: '16px', fontFamily: 'sans-serif' }}>
      <h2 style={{ textAlign: 'center', marginBottom: '16px' }}>🏊 水泳タイム記録</h2>

      {/* 3人の切り替えタブ */}
      <div style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
        {CHILDREN.map((child) => (
          <button
            key={child}
            type="button"
            onClick={() => setSelectedChild(child)}
            style={{
              flex: 1,
              padding: '10px',
              borderRadius: '8px',
              border: 'none',
              fontWeight: 'bold',
              cursor: 'pointer',
              backgroundColor: selectedChild === child ? '#0284c7' : '#e2e8f0',
              color: selectedChild === child ? '#ffffff' : '#334155',
            }}
          >
            {child}
          </button>
        ))}
      </div>

      {/* 入力フォーム */}
      <form onSubmit={handleAdd} style={{ display: 'flex', flexDirection: 'column', gap: '10px', background: '#f8fafc', padding: '14px', borderRadius: '10px', marginBottom: '20px' }}>
        <div style={{ display: 'flex', gap: '8px' }}>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            style={{ flex: 1, padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
          />
          <select
            value={event}
            onChange={(e) => setEvent(e.target.value)}
            style={{ flex: 1, padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
          >
            {EVENTS.map((ev) => (
              <option key={ev} value={ev}>{ev}</option>
            ))}
          </select>
        </div>

        <input
          type="text"
          placeholder="タイム（例: 34.56 または 1:15.20）"
          value={time}
          onChange={(e) => setTime(e.target.value)}
          style={{ padding: '10px', fontSize: '16px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
        />

        <input
          type="text"
          placeholder="メモ（大会名・プールなど任意）"
          value={memo}
          onChange={(e) => setMemo(e.target.value)}
          style={{ padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
        />

        <button
          type="submit"
          style={{ padding: '12px', backgroundColor: '#0ea5e9', color: 'white', border: 'none', borderRadius: '8px', fontWeight: 'bold', fontSize: '16px', cursor: 'pointer' }}
        >
          {selectedChild}のタイムを記録する
        </button>
      </form>

      {/* 記録一覧 */}
      <h3 style={{ fontSize: '16px', marginBottom: '10px' }}>{selectedChild}の記録一覧（{filteredRecords.length}件）</h3>
      {filteredRecords.length === 0 ? (
        <p style={{ color: '#64748b', textAlign: 'center' }}>まだ記録がありません</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {filteredRecords.map((r) => (
            <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px', border: '1px solid #e2e8f0', borderRadius: '8px', background: '#fff' }}>
              <div>
                <div style={{ fontSize: '12px', color: '#64748b' }}>{r.date} / {r.event}</div>
                <div style={{ fontSize: '20px', fontWeight: 'bold', color: '#0f172a' }}>{r.time}</div>
                {r.memo && <div style={{ fontSize: '13px', color: '#475569' }}>{r.memo}</div>}
              </div>
              <button
                type="button"
                onClick={() => handleDelete(r.id)}
                style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', fontSize: '14px' }}
              >
                削除
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export default App