import { createContext, useContext, useState } from 'react';
import { Routes, Route, Navigate, Link, useNavigate } from 'react-router-dom';
import { getAuth, setAuth } from './api.js';
import AuthPage from './pages/AuthPage.jsx';
import Dashboard from './pages/Dashboard.jsx';
import QuizEditor from './pages/QuizEditor.jsx';
import Host from './pages/Host.jsx';
import Play from './pages/Play.jsx';

const AuthCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);

function Protected({ role, children }) {
  const { auth } = useAuth();
  if (!auth) return <Navigate to="/auth" replace />;
  if (role && auth.user.role !== role) return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  const [auth, setAuthState] = useState(getAuth());
  const nav = useNavigate();
  const login = (a) => { setAuth(a); setAuthState(a); nav('/'); };
  const logout = () => { setAuth(null); setAuthState(null); nav('/auth'); };

  return (
    <AuthCtx.Provider value={{ auth, login, logout }}>
      <header className="topbar">
        <Link to="/" className="brand">QuizRoom</Link>
        {auth && (
          <div className="who">
            <span>{auth.user.name} · {auth.user.role === 'organizer' ? 'организатор' : 'участник'}</span>
            <button className="btn ghost sm" onClick={logout}>Выйти</button>
          </div>
        )}
      </header>
      <main className="page">
        <Routes>
          <Route path="/auth" element={auth ? <Navigate to="/" replace /> : <AuthPage />} />
          <Route path="/" element={<Protected><Dashboard /></Protected>} />
          <Route path="/quiz/new" element={<Protected role="organizer"><QuizEditor /></Protected>} />
          <Route path="/quiz/:id" element={<Protected role="organizer"><QuizEditor /></Protected>} />
          <Route path="/host/:code" element={<Protected role="organizer"><Host /></Protected>} />
          <Route path="/play/:code" element={<Protected role="participant"><Play /></Protected>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </AuthCtx.Provider>
  );
}
