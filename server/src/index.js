import express from 'express';
import cors from 'cors';
import http from 'http';
import path from 'path';
import fs from 'fs';
import multer from 'multer';
import bcrypt from 'bcryptjs';
import { Server } from 'socket.io';
import { fileURLToPath } from 'url';
import { randomBytes } from 'crypto';

import { db, loadQuiz, saveQuestions } from './db.js';
import { auth, requireRole, signToken } from './auth.js';
import { createGame, hasGame, setupGame } from './game.js';

const dir = path.dirname(fileURLToPath(import.meta.url));
const uploadsDir = path.join(dir, '..', 'uploads');
const PORT = process.env.PORT || 3001;

const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));
app.use('/uploads', express.static(uploadsDir));

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });
setupGame(io);

/* ---------- Авторизация ---------- */
app.post('/api/auth/register', (req, res) => {
  const { name, email, password, role } = req.body || {};
  if (!name?.trim() || !email?.trim() || !password) return res.status(400).json({ error: 'Заполните имя, email и пароль' });
  if (password.length < 6) return res.status(400).json({ error: 'Пароль должен быть не короче 6 символов' });
  if (!['organizer', 'participant'].includes(role)) return res.status(400).json({ error: 'Выберите роль' });
  const mail = email.trim().toLowerCase();
  if (db.prepare('SELECT id FROM users WHERE email = ?').get(mail)) return res.status(409).json({ error: 'Этот email уже зарегистрирован' });

  const hash = bcrypt.hashSync(password, 10);
  const { lastInsertRowid } = db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?,?,?,?)').run(name.trim(), mail, hash, role);
  const user = { id: Number(lastInsertRowid), name: name.trim(), role };
  res.json({ token: signToken(user), user });
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(String(email || '').trim().toLowerCase());
  if (!row || !bcrypt.compareSync(String(password || ''), row.password_hash)) return res.status(401).json({ error: 'Неверный email или пароль' });
  const user = { id: row.id, name: row.name, role: row.role };
  res.json({ token: signToken(user), user });
});

/* ---------- Загрузка изображений ---------- */
const upload = multer({
  storage: multer.diskStorage({
    destination: uploadsDir,
    filename: (_req, file, cb) => cb(null, randomBytes(8).toString('hex') + path.extname(file.originalname).toLowerCase()),
  }),
  limits: { fileSize: 3 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => cb(null, /^image\/(png|jpe?g|gif|webp)$/.test(file.mimetype)),
});

app.post('/api/upload', auth, requireRole('organizer'), upload.single('image'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Нужен файл PNG, JPG, GIF или WebP до 3 МБ' });
  res.json({ url: '/uploads/' + req.file.filename });
});

/* ---------- Квизы ---------- */
function validateQuiz(b) {
  if (!b?.title?.trim()) return 'Укажите название квиза';
  if (!Array.isArray(b.questions) || b.questions.length === 0) return 'Добавьте хотя бы один вопрос';
  const t = Number(b.timeLimit);
  if (!(t >= 5 && t <= 300)) return 'Время на вопрос — от 5 до 300 секунд';
  for (const [i, q] of b.questions.entries()) {
    const n = i + 1;
    if (!['single', 'multiple'].includes(q.type)) return `Вопрос ${n}: неверный тип`;
    if (!q.text?.trim() && !q.imageUrl) return `Вопрос ${n}: добавьте текст или изображение`;
    if (!Array.isArray(q.options) || q.options.length < 2 || q.options.length > 6) return `Вопрос ${n}: нужно от 2 до 6 вариантов`;
    if (q.options.some((o) => !o.text?.trim())) return `Вопрос ${n}: заполните все варианты`;
    const correct = q.options.filter((o) => o.isCorrect).length;
    if (correct === 0) return `Вопрос ${n}: отметьте правильный ответ`;
    if (q.type === 'single' && correct !== 1) return `Вопрос ${n}: при одиночном выборе правильный ответ один`;
  }
  return null;
}

const quizDto = (quiz) => ({
  id: quiz.id, title: quiz.title, description: quiz.description, category: quiz.category,
  timeLimit: quiz.time_limit, speedBonus: !!quiz.speed_bonus,
  questions: quiz.questions.map((q) => ({
    type: q.type, text: q.text, imageUrl: q.image_url, points: q.points,
    options: q.options.map((o) => ({ text: o.text, isCorrect: !!o.is_correct })),
  })),
});

app.get('/api/quizzes', auth, requireRole('organizer'), (req, res) => {
  res.json(db.prepare(`
    SELECT q.id, q.title, q.category, q.time_limit AS timeLimit, q.created_at AS createdAt,
           (SELECT COUNT(*) FROM questions WHERE quiz_id = q.id) AS questionCount
    FROM quizzes q WHERE owner_id = ? ORDER BY q.id DESC`).all(req.user.id));
});

app.get('/api/quizzes/:id', auth, requireRole('organizer'), (req, res) => {
  const quiz = loadQuiz(req.params.id);
  if (!quiz || quiz.owner_id !== req.user.id) return res.status(404).json({ error: 'Квиз не найден' });
  res.json(quizDto(quiz));
});

app.post('/api/quizzes', auth, requireRole('organizer'), (req, res) => {
  const err = validateQuiz(req.body);
  if (err) return res.status(400).json({ error: err });
  const b = req.body;
  const id = db.transaction(() => {
    const { lastInsertRowid } = db.prepare('INSERT INTO quizzes (owner_id, title, description, category, time_limit, speed_bonus) VALUES (?,?,?,?,?,?)')
      .run(req.user.id, b.title.trim(), b.description?.trim() || '', b.category?.trim() || 'Общее', Number(b.timeLimit), b.speedBonus ? 1 : 0);
    saveQuestions(lastInsertRowid, b.questions);
    return Number(lastInsertRowid);
  })();
  res.json({ id });
});

app.put('/api/quizzes/:id', auth, requireRole('organizer'), (req, res) => {
  const quiz = db.prepare('SELECT * FROM quizzes WHERE id = ?').get(req.params.id);
  if (!quiz || quiz.owner_id !== req.user.id) return res.status(404).json({ error: 'Квиз не найден' });
  const err = validateQuiz(req.body);
  if (err) return res.status(400).json({ error: err });
  const b = req.body;
  db.transaction(() => {
    db.prepare('UPDATE quizzes SET title=?, description=?, category=?, time_limit=?, speed_bonus=? WHERE id=?')
      .run(b.title.trim(), b.description?.trim() || '', b.category?.trim() || 'Общее', Number(b.timeLimit), b.speedBonus ? 1 : 0, quiz.id);
    db.prepare('DELETE FROM questions WHERE quiz_id = ?').run(quiz.id);
    saveQuestions(quiz.id, b.questions);
  })();
  res.json({ id: quiz.id });
});

app.delete('/api/quizzes/:id', auth, requireRole('organizer'), (req, res) => {
  const r = db.prepare('DELETE FROM quizzes WHERE id = ? AND owner_id = ?').run(req.params.id, req.user.id);
  r.changes ? res.json({ ok: true }) : res.status(404).json({ error: 'Квиз не найден' });
});

/* ---------- Комнаты ---------- */
function newCode() {
  for (let i = 0; i < 50; i++) {
    const code = String(Math.floor(100000 + Math.random() * 900000));
    if (!hasGame(code)) return code;
  }
  throw new Error('Не удалось создать код комнаты');
}

app.post('/api/sessions', auth, requireRole('organizer'), (req, res) => {
  const quiz = loadQuiz(req.body?.quizId);
  if (!quiz || quiz.owner_id !== req.user.id) return res.status(404).json({ error: 'Квиз не найден' });
  if (quiz.questions.length === 0) return res.status(400).json({ error: 'В квизе нет вопросов' });
  const code = newCode();
  const { lastInsertRowid } = db.prepare('INSERT INTO sessions (quiz_id, quiz_title, host_id, code) VALUES (?,?,?,?)').run(quiz.id, quiz.title, req.user.id, code);
  createGame({ sessionId: Number(lastInsertRowid), code, hostId: req.user.id, quiz });
  res.json({ code });
});

app.get('/api/rooms/:code', auth, (req, res) => {
  hasGame(req.params.code) ? res.json({ ok: true }) : res.status(404).json({ error: 'Комната с таким кодом не найдена' });
});

/* ---------- История ---------- */
app.get('/api/history', auth, (req, res) => {
  if (req.user.role === 'participant') {
    return res.json(db.prepare(`
      SELECT s.id AS sessionId, s.quiz_title AS title, s.finished_at AS finishedAt, r.score, r.rank,
             (SELECT COUNT(*) FROM results WHERE session_id = s.id) AS players
      FROM results r JOIN sessions s ON s.id = r.session_id
      WHERE r.user_id = ? ORDER BY s.id DESC`).all(req.user.id));
  }
  res.json(db.prepare(`
    SELECT s.id AS sessionId, s.quiz_title AS title, s.finished_at AS finishedAt, s.status,
           (SELECT COUNT(*) FROM results WHERE session_id = s.id) AS players,
           (SELECT u.name FROM results r JOIN users u ON u.id = r.user_id WHERE r.session_id = s.id ORDER BY r.rank, r.id LIMIT 1) AS winner
    FROM sessions s WHERE s.host_id = ? AND s.status = 'finished' ORDER BY s.id DESC`).all(req.user.id));
});

app.get('/api/sessions/:id/leaderboard', auth, (req, res) => {
  const s = db.prepare('SELECT * FROM sessions WHERE id = ?').get(req.params.id);
  if (!s) return res.status(404).json({ error: 'Игра не найдена' });
  const rows = db.prepare('SELECT u.id AS userId, u.name, r.score, r.rank FROM results r JOIN users u ON u.id = r.user_id WHERE r.session_id = ? ORDER BY r.rank, r.id').all(s.id);
  if (s.host_id !== req.user.id && !rows.some((r) => r.userId === req.user.id)) return res.status(403).json({ error: 'Нет доступа' });
  res.json({ title: s.quiz_title, finishedAt: s.finished_at, leaderboard: rows });
});

/* ---------- Раздача собранного клиента (production) ---------- */
const clientDist = path.join(dir, '..', '..', 'client', 'dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get(/^\/(?!api|uploads|socket\.io).*/, (_req, res) => res.sendFile(path.join(clientDist, 'index.html')));
}

server.listen(PORT, () => console.log(`Сервер: http://localhost:${PORT}`));
