import { io } from 'socket.io-client';

export const getAuth = () => {
  try { return JSON.parse(localStorage.getItem('auth')) || null; } catch { return null; }
};
export const setAuth = (a) => (a ? localStorage.setItem('auth', JSON.stringify(a)) : localStorage.removeItem('auth'));

export async function api(path, { method = 'GET', body, form } = {}) {
  const auth = getAuth();
  const headers = {};
  if (auth) headers.Authorization = 'Bearer ' + auth.token;
  if (body) headers['Content-Type'] = 'application/json';
  const res = await fetch('/api' + path, { method, headers, body: form || (body ? JSON.stringify(body) : undefined) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Что-то пошло не так, попробуйте ещё раз');
  return data;
}

export const connectSocket = () => io({ auth: { token: getAuth()?.token } });
