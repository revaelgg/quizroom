import { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../App.jsx';
import { fmtDate } from '../components.jsx';

export default function Dashboard() {
  const { auth } = useAuth();
  return auth.user.role === 'organizer' ? <Organizer /> : <Participant />;
}

function Participant() {
  const nav = useNavigate();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [history, setHistory] = useState(null);

  useEffect(() => { api('/history').then(setHistory).catch(() => setHistory([])); }, []);

  async function join(e) {
    e.preventDefault();
    setError('');
    try { await api('/rooms/' + code.trim()); nav('/play/' + code.trim()); }
    catch (err) { setError(err.message); }
  }

  return (
    <>
      <form className="card join" onSubmit={join}>
        <h1>Войти в комнату</h1>
        <p className="muted">Код показан на экране у организатора</p>
        <input className="codeinput" inputMode="numeric" maxLength={6} placeholder="000000" value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} aria-label="Код комнаты" />
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn" disabled={code.length !== 6}>Подключиться</button>
      </form>

      <section>
        <h2>История участия</h2>
        {history === null ? <p className="muted">Загрузка…</p> : history.length === 0 ? (
          <p className="muted">Вы ещё не участвовали в квизах. Введите код выше, чтобы начать.</p>
        ) : (
          <table className="table">
            <thead><tr><th>Квиз</th><th>Дата</th><th>Место</th><th>Баллы</th></tr></thead>
            <tbody>{history.map((h) => (
              <tr key={h.sessionId}><td>{h.title}</td><td>{fmtDate(h.finishedAt)}</td><td>{h.rank} из {h.players}</td><td>{h.score}</td></tr>
            ))}</tbody>
          </table>
        )}
      </section>
    </>
  );
}

function Organizer() {
  const nav = useNavigate();
  const [quizzes, setQuizzes] = useState(null);
  const [history, setHistory] = useState(null);
  const [error, setError] = useState('');

  const load = () => {
    api('/quizzes').then(setQuizzes).catch((e) => setError(e.message));
    api('/history').then(setHistory).catch(() => setHistory([]));
  };
  useEffect(load, []);

  async function launch(id) {
    setError('');
    try { const { code } = await api('/sessions', { method: 'POST', body: { quizId: id } }); nav('/host/' + code); }
    catch (e) { setError(e.message); }
  }
  async function remove(id) {
    if (!confirm('Удалить квиз? История проведённых игр сохранится.')) return;
    try { await api('/quizzes/' + id, { method: 'DELETE' }); load(); } catch (e) { setError(e.message); }
  }

  return (
    <>
      <div className="row between">
        <h1>Мои квизы</h1>
        <Link to="/quiz/new" className="btn">Создать квиз</Link>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {quizzes === null ? <p className="muted">Загрузка…</p> : quizzes.length === 0 ? (
        <p className="muted">Пока нет ни одного квиза. Создайте первый — это займёт пару минут.</p>
      ) : (
        <div className="list">
          {quizzes.map((q) => (
            <div className="card quizrow" key={q.id}>
              <div>
                <h3>{q.title}</h3>
                <p className="muted">{q.category} · вопросов: {q.questionCount} · {q.timeLimit} с на вопрос</p>
              </div>
              <div className="row">
                <button className="btn" onClick={() => launch(q.id)}>Запустить</button>
                <Link className="btn ghost" to={'/quiz/' + q.id}>Изменить</Link>
                <button className="btn ghost danger" onClick={() => remove(q.id)}>Удалить</button>
              </div>
            </div>
          ))}
        </div>
      )}

      <section>
        <h2>Проведённые квизы</h2>
        {history === null ? <p className="muted">Загрузка…</p> : history.length === 0 ? (
          <p className="muted">Здесь появятся игры после первого завершённого квиза.</p>
        ) : (
          <table className="table">
            <thead><tr><th>Квиз</th><th>Дата</th><th>Участников</th><th>Победитель</th></tr></thead>
            <tbody>{history.map((h) => (
              <tr key={h.sessionId}><td>{h.title}</td><td>{fmtDate(h.finishedAt)}</td><td>{h.players}</td><td>{h.winner || '—'}</td></tr>
            ))}</tbody>
          </table>
        )}
      </section>
    </>
  );
}
