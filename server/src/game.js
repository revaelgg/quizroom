import { db } from './db.js';
import { verifyToken } from './auth.js';

const games = new Map(); // code -> game
const GRACE_MS = 300;

export function createGame({ sessionId, code, hostId, quiz }) {
  const game = {
    sessionId, code, hostId, quiz,
    status: 'lobby', // lobby | question | reveal | finished
    qIndex: -1,
    endsAt: 0,
    timer: null,
    players: new Map(), // userId -> { userId, name, score, socketId, connected, log: [] }
    current: new Map(), // userId -> { optionIds, ms }
    lastReveal: null,
    finalBoard: null,
  };
  games.set(code, game);
  return game;
}

export const hasGame = (code) => games.has(code);

const question = (g) => g.quiz.questions[g.qIndex];

function leaderboard(g) {
  const list = [...g.players.values()]
    .map((p) => ({ userId: p.userId, name: p.name, score: p.score }))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  let rank = 0, prev = null;
  list.forEach((p, i) => {
    if (p.score !== prev) { rank = i + 1; prev = p.score; }
    p.rank = rank;
  });
  return list;
}

function publicQuestion(g) {
  const q = question(g);
  return {
    id: q.id, index: g.qIndex, total: g.quiz.questions.length,
    type: q.type, text: q.text, imageUrl: q.image_url, points: q.points,
    timeLimit: g.quiz.time_limit,
    options: q.options.map((o) => ({ id: o.id, text: o.text })),
  };
}

function snapshot(g, userId) {
  const isHost = userId === g.hostId;
  const s = {
    code: g.code, status: g.status, quizTitle: g.quiz.title, isHost,
    players: [...g.players.values()].map((p) => p.name),
    playerCount: g.players.size,
    leaderboard: leaderboard(g),
  };
  if (g.status === 'question') {
    s.question = publicQuestion(g);
    s.remainingMs = Math.max(0, g.endsAt - Date.now());
    s.answeredCount = g.current.size;
    s.myAnswer = g.current.get(userId)?.optionIds ?? null;
  }
  if (g.status === 'reveal') {
    s.question = publicQuestion(g);
    s.reveal = g.lastReveal;
    s.isLast = g.qIndex === g.quiz.questions.length - 1;
  }
  return s;
}

function startQuestion(io, g, index) {
  g.qIndex = index;
  g.status = 'question';
  g.current = new Map();
  const ms = g.quiz.time_limit * 1000;
  g.endsAt = Date.now() + ms;
  io.to(g.code).emit('question:show', {
    question: publicQuestion(g), remainingMs: ms, answeredCount: 0, playerCount: g.players.size,
  });
  clearTimeout(g.timer);
  g.timer = setTimeout(() => endQuestion(io, g), ms + GRACE_MS);
}

function endQuestion(io, g) {
  if (g.status !== 'question') return;
  clearTimeout(g.timer);
  g.status = 'reveal';
  const q = question(g);
  const correctIds = q.options.filter((o) => o.is_correct).map((o) => o.id).sort((a, b) => a - b);
  const limitMs = g.quiz.time_limit * 1000;
  const perPlayer = {};

  for (const p of g.players.values()) {
    const a = g.current.get(p.userId);
    let correct = false, gained = 0;
    if (a) {
      const chosen = [...a.optionIds].sort((x, y) => x - y);
      correct = chosen.length === correctIds.length && chosen.every((v, i) => v === correctIds[i]);
      if (correct) {
        gained = g.quiz.speed_bonus
          ? Math.round(q.points * (0.5 + 0.5 * Math.max(0, 1 - a.ms / limitMs)))
          : q.points;
      }
      p.log.push({ questionId: q.id, optionIds: a.optionIds, correct, gained, ms: a.ms });
    }
    p.score += gained;
    perPlayer[p.userId] = { answered: !!a, correct, gained };
  }

  g.lastReveal = { correctIds, perPlayer, leaderboard: leaderboard(g) };
  io.to(g.code).emit('question:result', {
    ...g.lastReveal, isLast: g.qIndex === g.quiz.questions.length - 1,
  });
}

function finishGame(io, g) {
  if (g.status === 'finished') return;
  clearTimeout(g.timer);
  g.status = 'finished';
  const board = leaderboard(g);
  g.finalBoard = board;

  const tx = db.transaction(() => {
    db.prepare(`UPDATE sessions SET status='finished', finished_at=datetime('now') WHERE id=?`).run(g.sessionId);
    const insR = db.prepare('INSERT INTO results (session_id, user_id, score, rank) VALUES (?,?,?,?)');
    const insA = db.prepare('INSERT INTO answers (session_id, question_id, user_id, option_ids, is_correct, points, response_ms) VALUES (?,?,?,?,?,?,?)');
    for (const row of board) {
      insR.run(g.sessionId, row.userId, row.score, row.rank);
      for (const l of g.players.get(row.userId).log) {
        insA.run(g.sessionId, l.questionId, row.userId, JSON.stringify(l.optionIds), l.correct ? 1 : 0, l.gained, l.ms);
      }
    }
  });
  tx();

  io.to(g.code).emit('game:finished', { leaderboard: board });
  setTimeout(() => games.delete(g.code), 10 * 60 * 1000);
}

export function setupGame(io) {
  io.use((socket, next) => {
    try {
      socket.data.user = verifyToken(socket.handshake.auth?.token || '');
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    const user = socket.data.user;
    const getGame = (code) => games.get(String(code || '').trim());

    socket.on('host:join', ({ code }, ack = () => {}) => {
      const g = getGame(code);
      if (!g) return ack({ error: 'Комната не найдена или уже закрыта' });
      if (g.hostId !== user.id) return ack({ error: 'Это не ваша комната' });
      socket.join(g.code);
      socket.data.code = g.code;
      ack({ state: snapshot(g, user.id) });
    });

    socket.on('player:join', ({ code }, ack = () => {}) => {
      const g = getGame(code);
      if (!g) return ack({ error: 'Комната с таким кодом не найдена' });
      if (user.role !== 'participant') return ack({ error: 'Подключаться к квизу могут участники' });
      let p = g.players.get(user.id);
      if (!p) {
        if (g.status !== 'lobby') return ack({ error: 'Квиз уже начался, подключиться нельзя' });
        p = { userId: user.id, name: user.name, score: 0, socketId: socket.id, connected: true, log: [] };
        g.players.set(user.id, p);
      }
      p.socketId = socket.id;
      p.connected = true;
      socket.join(g.code);
      socket.data.code = g.code;
      io.to(g.code).emit('lobby:update', { players: [...g.players.values()].map((x) => x.name) });
      ack({ state: snapshot(g, user.id) });
    });

    socket.on('host:start', ({ code }, ack = () => {}) => {
      const g = getGame(code);
      if (!g || g.hostId !== user.id) return ack({ error: 'Нет доступа' });
      if (g.status !== 'lobby') return ack({ error: 'Квиз уже запущен' });
      if (g.players.size === 0) return ack({ error: 'Подождите хотя бы одного участника' });
      db.prepare(`UPDATE sessions SET status='active' WHERE id=?`).run(g.sessionId);
      startQuestion(io, g, 0);
      ack({ ok: true });
    });

    // Организатор: завершить вопрос досрочно или перейти к следующему
    socket.on('host:next', ({ code }, ack = () => {}) => {
      const g = getGame(code);
      if (!g || g.hostId !== user.id) return ack({ error: 'Нет доступа' });
      if (g.status === 'question') endQuestion(io, g);
      else if (g.status === 'reveal') {
        if (g.qIndex + 1 < g.quiz.questions.length) startQuestion(io, g, g.qIndex + 1);
        else finishGame(io, g);
      }
      ack({ ok: true });
    });

    socket.on('host:finish', ({ code }, ack = () => {}) => {
      const g = getGame(code);
      if (!g || g.hostId !== user.id) return ack({ error: 'Нет доступа' });
      if (g.status === 'lobby') {
        db.prepare(`UPDATE sessions SET status='aborted' WHERE id=?`).run(g.sessionId);
        clearTimeout(g.timer);
        g.status = 'finished';
        io.to(g.code).emit('game:closed');
        games.delete(g.code);
      } else {
        if (g.status === 'question') endQuestion(io, g);
        finishGame(io, g);
      }
      ack({ ok: true });
    });

    socket.on('player:answer', ({ code, optionIds }, ack = () => {}) => {
      const g = getGame(code);
      const p = g?.players.get(user.id);
      if (!g || !p) return ack({ error: 'Вы не участвуете в этой игре' });
      if (g.status !== 'question' || Date.now() > g.endsAt + GRACE_MS) return ack({ error: 'Время вышло' });
      if (g.current.has(user.id)) return ack({ error: 'Ответ уже принят' });

      const q = question(g);
      const valid = new Set(q.options.map((o) => o.id));
      const ids = [...new Set((optionIds || []).map(Number))].filter((id) => valid.has(id));
      if (ids.length === 0) return ack({ error: 'Выберите вариант ответа' });
      if (q.type === 'single' && ids.length > 1) return ack({ error: 'В этом вопросе один ответ' });

      const ms = Math.min(g.quiz.time_limit * 1000, Math.max(0, Date.now() - (g.endsAt - g.quiz.time_limit * 1000)));
      g.current.set(user.id, { optionIds: ids, ms });
      ack({ ok: true });

      io.to(g.code).emit('answers:count', { answeredCount: g.current.size, playerCount: g.players.size });
      if ([...g.players.values()].every((x) => g.current.has(x.userId))) endQuestion(io, g);
    });

    socket.on('disconnect', () => {
      const g = games.get(socket.data.code);
      const p = g?.players.get(user.id);
      if (p && p.socketId === socket.id) p.connected = false;
    });
  });
}
