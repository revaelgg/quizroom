import { useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../App.jsx';

export default function AuthPage() {
  const { login } = useAuth();
  const [mode, setMode] = useState('login');
  const [role, setRole] = useState('participant');
  const [f, setF] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setError(''); setBusy(true);
    try {
      const data = mode === 'login'
        ? await api('/auth/login', { method: 'POST', body: { email: f.email, password: f.password } })
        : await api('/auth/register', { method: 'POST', body: { ...f, role } });
      login(data);
    } catch (err) { setError(err.message); }
    setBusy(false);
  }

  return (
    <div className="auth">
      <div className="auth-intro">
        <h1>Квиз, который идёт у всех на экранах одновременно</h1>
        <p>Организатор запускает комнату, участники входят по шестизначному коду и отвечают, пока вопрос на экране.</p>
      </div>
      <form className="card" onSubmit={submit}>
        <div className="tabs">
          <button type="button" className={mode === 'login' ? 'on' : ''} onClick={() => setMode('login')}>Вход</button>
          <button type="button" className={mode === 'register' ? 'on' : ''} onClick={() => setMode('register')}>Регистрация</button>
        </div>
        {mode === 'register' && (
          <>
            <label>Имя, которое увидят другие<input value={f.name} onChange={set('name')} required /></label>
            <div className="seg" role="radiogroup" aria-label="Роль">
              <button type="button" className={role === 'participant' ? 'on' : ''} onClick={() => setRole('participant')}>Я участник</button>
              <button type="button" className={role === 'organizer' ? 'on' : ''} onClick={() => setRole('organizer')}>Я организатор</button>
            </div>
          </>
        )}
        <label>Email<input type="email" value={f.email} onChange={set('email')} required /></label>
        <label>Пароль{mode === 'register' && <small> — не короче 6 символов</small>}
          <input type="password" value={f.password} onChange={set('password')} required />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn" disabled={busy}>{mode === 'login' ? 'Войти' : 'Создать аккаунт'}</button>
      </form>
    </div>
  );
}
