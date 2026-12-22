import jwt from 'jsonwebtoken';

export const SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';

export const signToken = (user) =>
  jwt.sign({ id: user.id, name: user.name, role: user.role }, SECRET, { expiresIn: '7d' });

export function verifyToken(token) {
  return jwt.verify(token, SECRET);
}

export function auth(req, res, next) {
  const h = req.headers.authorization || '';
  try {
    req.user = verifyToken(h.startsWith('Bearer ') ? h.slice(7) : '');
    next();
  } catch {
    res.status(401).json({ error: 'Нужно войти в аккаунт' });
  }
}

export const requireRole = (role) => (req, res, next) =>
  req.user.role === role ? next() : res.status(403).json({ error: 'Это действие доступно только для роли: ' + (role === 'organizer' ? 'организатор' : 'участник') });
