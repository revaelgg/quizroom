import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';

const CATEGORIES = ['Общее', 'Наука', 'История', 'География', 'Кино и музыка', 'Спорт', 'IT', 'Литература'];
const newOption = (isCorrect = false) => ({ text: '', isCorrect });
const newQuestion = () => ({ type: 'single', text: '', imageUrl: null, points: 100, options: [newOption(true), newOption(), newOption(), newOption()] });

export default function QuizEditor() {
  const { id } = useParams();
  const nav = useNavigate();
  const [quiz, setQuiz] = useState({ title: '', description: '', category: 'Общее', timeLimit: 20, speedBonus: true, questions: [newQuestion()] });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(!!id);

  useEffect(() => {
    if (id) api('/quizzes/' + id).then((q) => { setQuiz(q); setLoading(false); }).catch((e) => { setError(e.message); setLoading(false); });
  }, [id]);

  const setQ = (i, patch) => setQuiz((z) => ({ ...z, questions: z.questions.map((q, k) => (k === i ? { ...q, ...patch } : q)) }));
  const setOpt = (i, j, patch) => setQ(i, { options: quiz.questions[i].options.map((o, k) => (k === j ? { ...o, ...patch } : o)) });

  function setType(i, type) {
    const q = quiz.questions[i];
    let options = q.options;
    if (type === 'single') {
      const first = options.findIndex((o) => o.isCorrect);
      options = options.map((o, k) => ({ ...o, isCorrect: k === (first < 0 ? 0 : first) }));
    }
    setQ(i, { type, options });
  }
  function toggleCorrect(i, j) {
    const q = quiz.questions[i];
    if (q.type === 'single') setQ(i, { options: q.options.map((o, k) => ({ ...o, isCorrect: k === j })) });
    else setOpt(i, j, { isCorrect: !q.options[j].isCorrect });
  }
  const move = (i, d) => setQuiz((z) => {
    const qs = [...z.questions]; const k = i + d;
    if (k < 0 || k >= qs.length) return z;
    [qs[i], qs[k]] = [qs[k], qs[i]];
    return { ...z, questions: qs };
  });

  async function upload(i, file) {
    if (!file) return;
    const form = new FormData(); form.append('image', file);
    try { const { url } = await api('/upload', { method: 'POST', form }); setQ(i, { imageUrl: url }); }
    catch (e) { setError(e.message); }
  }

  async function save() {
    setError(''); setBusy(true);
    try {
      await api(id ? '/quizzes/' + id : '/quizzes', { method: id ? 'PUT' : 'POST', body: quiz });
      nav('/');
    } catch (e) { setError(e.message); window.scrollTo({ top: 0, behavior: 'smooth' }); }
    setBusy(false);
  }

  if (loading) return <p className="muted">Загрузка…</p>;

  return (
    <div className="editor">
      <h1>{id ? 'Редактирование квиза' : 'Новый квиз'}</h1>
      {error && <p className="error" role="alert">{error}</p>}

      <section className="card grid2">
        <label className="span2">Название<input value={quiz.title} onChange={(e) => setQuiz({ ...quiz, title: e.target.value })} /></label>
        <label className="span2">Описание<textarea rows={2} value={quiz.description} onChange={(e) => setQuiz({ ...quiz, description: e.target.value })} /></label>
        <label>Категория
          <input list="cats" value={quiz.category} onChange={(e) => setQuiz({ ...quiz, category: e.target.value })} />
          <datalist id="cats">{CATEGORIES.map((c) => <option key={c} value={c} />)}</datalist>
        </label>
        <label>Время на вопрос, секунд
          <input type="number" min={5} max={300} value={quiz.timeLimit} onChange={(e) => setQuiz({ ...quiz, timeLimit: e.target.value })} />
        </label>
        <label className="check span2">
          <input type="checkbox" checked={quiz.speedBonus} onChange={(e) => setQuiz({ ...quiz, speedBonus: e.target.checked })} />
          Быстрые ответы получают больше баллов (от 50% до 100% за вопрос)
        </label>
      </section>

      {quiz.questions.map((q, i) => (
        <section className="card qcard" key={i}>
          <div className="row between">
            <h3>Вопрос {i + 1}</h3>
            <div className="row">
              <button className="btn ghost sm" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Поднять вопрос">Выше</button>
              <button className="btn ghost sm" onClick={() => move(i, 1)} disabled={i === quiz.questions.length - 1} aria-label="Опустить вопрос">Ниже</button>
              <button className="btn ghost sm danger" onClick={() => setQuiz({ ...quiz, questions: quiz.questions.filter((_, k) => k !== i) })} disabled={quiz.questions.length === 1}>Удалить</button>
            </div>
          </div>
          <label>Текст вопроса<textarea rows={2} value={q.text} onChange={(e) => setQ(i, { text: e.target.value })} /></label>

          <div className="row wrap">
            {q.imageUrl ? (
              <div className="thumb">
                <img src={q.imageUrl} alt="Изображение к вопросу" />
                <button className="btn ghost sm" onClick={() => setQ(i, { imageUrl: null })}>Убрать картинку</button>
              </div>
            ) : (
              <label className="btn ghost sm filebtn">Добавить картинку
                <input type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden onChange={(e) => upload(i, e.target.files[0])} />
              </label>
            )}
            <div className="seg">
              <button type="button" className={q.type === 'single' ? 'on' : ''} onClick={() => setType(i, 'single')}>Один ответ</button>
              <button type="button" className={q.type === 'multiple' ? 'on' : ''} onClick={() => setType(i, 'multiple')}>Несколько ответов</button>
            </div>
            <label className="inline">Баллы
              <input type="number" min={10} max={1000} step={10} value={q.points} onChange={(e) => setQ(i, { points: Number(e.target.value) })} />
            </label>
          </div>

          <div className="opts">
            {q.options.map((o, j) => (
              <div className="opt" key={j}>
                <input type={q.type === 'single' ? 'radio' : 'checkbox'} checked={o.isCorrect} onChange={() => toggleCorrect(i, j)} aria-label={`Вариант ${j + 1} правильный`} />
                <input value={o.text} placeholder={`Вариант ${j + 1}`} onChange={(e) => setOpt(i, j, { text: e.target.value })} />
                <button className="btn ghost sm" disabled={q.options.length <= 2}
                  onClick={() => setQ(i, { options: q.options.filter((_, k) => k !== j) })} aria-label="Удалить вариант">×</button>
              </div>
            ))}
            {q.options.length < 6 && <button className="btn ghost sm" onClick={() => setQ(i, { options: [...q.options, newOption()] })}>Добавить вариант</button>}
          </div>
        </section>
      ))}

      <div className="row between sticky">
        <button className="btn ghost" onClick={() => setQuiz({ ...quiz, questions: [...quiz.questions, newQuestion()] })}>Добавить вопрос</button>
        <div className="row">
          <button className="btn ghost" onClick={() => nav('/')}>Отмена</button>
          <button className="btn" onClick={save} disabled={busy}>Сохранить квиз</button>
        </div>
      </div>
    </div>
  );
}
