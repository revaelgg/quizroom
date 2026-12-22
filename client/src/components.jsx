import { useEffect, useState } from 'react';

export const OPTION_COLORS = ['c0', 'c1', 'c2', 'c3', 'c4', 'c5'];

export function Countdown({ remainingMs, total }) {
  const [end] = useState(() => Date.now() + remainingMs);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(t);
  }, []);
  const left = Math.max(0, end - now);
  return (
    <div className="countdown" aria-label="Оставшееся время">
      <div className="bar"><div style={{ width: `${Math.min(100, (left / (total * 1000)) * 100)}%` }} /></div>
      <b>{Math.ceil(left / 1000)} с</b>
    </div>
  );
}

export function Leaderboard({ rows, meId, limit }) {
  const list = limit ? rows.slice(0, limit) : rows;
  if (rows.length === 0) return <p className="muted">Пока нет результатов</p>;
  return (
    <ol className="board">
      {list.map((r) => (
        <li key={r.userId} className={r.userId === meId ? 'me' : ''}>
          <span className="rank">{r.rank}</span>
          <span className="nm">{r.name}</span>
          <span className="sc">{r.score}</span>
        </li>
      ))}
    </ol>
  );
}

export function QuestionBody({ q }) {
  return (
    <div className="qbody">
      {q.imageUrl && <img src={q.imageUrl} alt="Изображение к вопросу" />}
      {q.text && <h2>{q.text}</h2>}
    </div>
  );
}

export const fmtDate = (s) => (s ? new Date(s.replace(' ', 'T') + 'Z').toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
