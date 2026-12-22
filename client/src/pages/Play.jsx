import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { connectSocket } from '../api.js';
import { useAuth } from '../App.jsx';
import { Countdown, Leaderboard, QuestionBody, OPTION_COLORS } from '../components.jsx';

export default function Play() {
  const { code } = useParams();
  const { auth } = useAuth();
  const me = auth.user.id;
  const nav = useNavigate();
  const sock = useRef(null);
  const [s, setS] = useState(null);
  const [picked, setPicked] = useState([]);
  const [error, setError] = useState('');
  const [closed, setClosed] = useState(false);

  useEffect(() => {
    const socket = connectSocket();
    sock.current = socket;
    socket.on('connect', () => socket.emit('player:join', { code }, (r) => {
      if (r.error) return setError(r.error);
      setS(r.state);
      setPicked(r.state.myAnswer || []);
    }));
    socket.on('lobby:update', (d) => setS((p) => p && { ...p, players: d.players, playerCount: d.players.length }));
    socket.on('question:show', (d) => { setPicked([]); setS((p) => p && { ...p, status: 'question', question: d.question, remainingMs: d.remainingMs, myAnswer: null, reveal: null }); });
    socket.on('question:result', (d) => setS((p) => p && { ...p, status: 'reveal', reveal: d, leaderboard: d.leaderboard }));
    socket.on('game:finished', (d) => setS((p) => p && { ...p, status: 'finished', leaderboard: d.leaderboard }));
    socket.on('game:closed', () => setClosed(true));
    return () => socket.disconnect();
  }, [code]);

  function send(ids) {
    sock.current.emit('player:answer', { code, optionIds: ids }, (r) => {
      if (r?.error) setError(r.error); else { setError(''); setS((p) => ({ ...p, myAnswer: ids })); }
    });
  }
  function choose(id) {
    if (s.myAnswer) return;
    if (s.question.type === 'single') { setPicked([id]); send([id]); }
    else setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  }

  if (closed) return <div className="card"><p>Организатор закрыл комнату.</p><button className="btn" onClick={() => nav('/')}>В кабинет</button></div>;
  if (error && !s) return <div className="card"><p className="error" role="alert">{error}</p><button className="btn" onClick={() => nav('/')}>В кабинет</button></div>;
  if (!s) return <p className="muted">Подключение…</p>;

  if (s.status === 'lobby') return (
    <div className="stage center">
      <p className="muted">{s.quizTitle}</p>
      <h1>Вы в комнате {code}</h1>
      <p>Ждём, пока организатор начнёт квиз. Сейчас в комнате: {s.players.length}</p>
      <div className="players">{s.players.map((n) => <span className="chip" key={n}>{n}</span>)}</div>
    </div>
  );

  if (s.status === 'question') {
    const answered = !!s.myAnswer;
    return (
      <div className="stage">
        <span className="muted">Вопрос {s.question.index + 1} из {s.question.total}{s.question.type === 'multiple' ? ' · несколько ответов' : ''}</span>
        <Countdown key={s.question.index} remainingMs={s.remainingMs} total={s.question.timeLimit} />
        <QuestionBody q={s.question} />
        <div className="answers">
          {s.question.options.map((o, i) => (
            <button key={o.id} disabled={answered} onClick={() => choose(o.id)}
              className={'answer ' + OPTION_COLORS[i] + (picked.includes(o.id) ? ' picked' : answered ? ' dim' : '')}>{o.text}</button>
          ))}
        </div>
        {s.question.type === 'multiple' && !answered && <button className="btn" disabled={picked.length === 0} onClick={() => send(picked)}>Ответить</button>}
        {answered && <p className="muted">Ответ принят. Ждём остальных…</p>}
        {error && <p className="error" role="alert">{error}</p>}
      </div>
    );
  }

  if (s.status === 'reveal') {
    const my = s.reveal.perPlayer[me] || { answered: false };
    const row = s.leaderboard.find((r) => r.userId === me);
    return (
      <div className="stage">
        <div className={'verdict ' + (my.correct ? 'ok' : 'bad')}>
          <h1>{!my.answered ? 'Вы не успели ответить' : my.correct ? 'Верно' : 'Неверно'}</h1>
          {my.correct && <p>+{my.gained} баллов</p>}
        </div>
        <div className="answers">
          {s.question.options.map((o, i) => (
            <div key={o.id} className={'answer ' + OPTION_COLORS[i] + (s.reveal.correctIds.includes(o.id) ? ' right' : ' dim') + (picked.includes(o.id) ? ' picked' : '')}>{o.text}</div>
          ))}
        </div>
        {row && <p>Ваше место: <b>{row.rank}</b> · баллов: <b>{row.score}</b></p>}
        <p className="muted">Ждём следующий вопрос…</p>
      </div>
    );
  }

  const row = s.leaderboard.find((r) => r.userId === me);
  return (
    <div className="stage">
      <h1>Квиз завершён</h1>
      {row && <p className="winner">Ваше место: {row.rank} из {s.leaderboard.length}, баллов: {row.score}</p>}
      <Leaderboard rows={s.leaderboard} meId={me} />
      <p className="muted">Результат сохранён в вашей истории.</p>
      <button className="btn" onClick={() => nav('/')}>В кабинет</button>
    </div>
  );
}
