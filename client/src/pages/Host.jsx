import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { connectSocket } from '../api.js';
import { Countdown, Leaderboard, QuestionBody, OPTION_COLORS } from '../components.jsx';

export default function Host() {
  const { code } = useParams();
  const nav = useNavigate();
  const sock = useRef(null);
  const [s, setS] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const socket = connectSocket();
    sock.current = socket;
    socket.on('connect', () => socket.emit('host:join', { code }, (r) => (r.error ? setError(r.error) : setS(r.state))));
    socket.on('lobby:update', (d) => setS((p) => p && { ...p, players: d.players, playerCount: d.players.length }));
    socket.on('question:show', (d) => setS((p) => p && { ...p, status: 'question', question: d.question, remainingMs: d.remainingMs, answeredCount: 0, playerCount: d.playerCount, reveal: null }));
    socket.on('answers:count', (d) => setS((p) => p && { ...p, answeredCount: d.answeredCount, playerCount: d.playerCount }));
    socket.on('question:result', (d) => setS((p) => p && { ...p, status: 'reveal', reveal: d, leaderboard: d.leaderboard, isLast: d.isLast }));
    socket.on('game:finished', (d) => setS((p) => p && { ...p, status: 'finished', leaderboard: d.leaderboard }));
    socket.on('game:closed', () => nav('/'));
    return () => socket.disconnect();
  }, [code]);

  const emit = (ev) => sock.current.emit(ev, { code }, (r) => r?.error && setError(r.error));

  if (error) return <div className="card"><p className="error" role="alert">{error}</p><button className="btn" onClick={() => nav('/')}>В кабинет</button></div>;
  if (!s) return <p className="muted">Подключение…</p>;

  if (s.status === 'lobby') return (
    <div className="stage center">
      <p className="muted">{s.quizTitle}</p>
      <h1 className="small">Код комнаты</h1>
      <div className="bigcode" aria-label={'Код комнаты ' + code}>{code}</div>
      <p className="muted">Участники вводят этот код в своём кабинете</p>
      <div className="players">
        {s.players.length === 0 ? <p className="muted">Ждём первых участников…</p> : s.players.map((n) => <span className="chip" key={n}>{n}</span>)}
      </div>
      <div className="row">
        <button className="btn" onClick={() => emit('host:start')} disabled={s.players.length === 0}>Начать квиз ({s.players.length})</button>
        <button className="btn ghost danger" onClick={() => emit('host:finish')}>Закрыть комнату</button>
      </div>
    </div>
  );

  if (s.status === 'question') return (
    <div className="stage">
      <div className="row between">
        <span className="muted">Вопрос {s.question.index + 1} из {s.question.total}</span>
        <span className="muted">Ответили: {s.answeredCount} из {s.playerCount}</span>
      </div>
      <Countdown key={s.question.index} remainingMs={s.remainingMs} total={s.question.timeLimit} />
      <QuestionBody q={s.question} />
      <div className="answers">
        {s.question.options.map((o, i) => <div key={o.id} className={'answer ' + OPTION_COLORS[i]}>{o.text}</div>)}
      </div>
      <button className="btn ghost" onClick={() => emit('host:next')}>Завершить вопрос</button>
    </div>
  );

  if (s.status === 'reveal') return (
    <div className="stage">
      <span className="muted">Вопрос {s.question.index + 1} из {s.question.total} · правильный ответ</span>
      <QuestionBody q={s.question} />
      <div className="answers">
        {s.question.options.map((o, i) => (
          <div key={o.id} className={'answer ' + OPTION_COLORS[i] + (s.reveal.correctIds.includes(o.id) ? ' right' : ' dim')}>{o.text}</div>
        ))}
      </div>
      <h2>Лидеры</h2>
      <Leaderboard rows={s.leaderboard} limit={5} />
      <button className="btn" onClick={() => emit('host:next')}>{s.isLast ? 'Показать итоги' : 'Следующий вопрос'}</button>
    </div>
  );

  return (
    <div className="stage">
      <h1>Итоги: {s.quizTitle}</h1>
      {s.leaderboard[0] && <p className="winner">Победитель — {s.leaderboard[0].name}, {s.leaderboard[0].score} баллов</p>}
      <Leaderboard rows={s.leaderboard} />
      <p className="muted">Результаты сохранены в истории.</p>
      <button className="btn" onClick={() => nav('/')}>В кабинет</button>
    </div>
  );
}
