import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../services/api';
import { CATEGORIES, SEVERITIES, PRIORITIES } from '../services/constants';
import { ErrorBox, Field, StatusBadge, SeverityBadge } from '../components/ui.jsx';

export default function Investigate() {
  const navigate = useNavigate();
  const [form, setForm] = useState({
    title: '', description: '', category: 'Database', severity: 'Medium', priority: 'P3',
    technologies: '', errorMessage: '',
  });
  const [errors, setErrors] = useState({});
  const [apiError, setApiError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [dupState, setDupState] = useState({ checking: false, result: null, error: null });
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const checkDuplicates = async () => {
    setDupState({ checking: true, result: null, error: null });
    try {
      const res = await api.checkDuplicates({
        title: form.title,
        description: form.description,
        category: form.category,
        technologies: form.technologies,
        errorMessage: form.errorMessage,
      });
      setDupState({ checking: false, result: res.data, error: null });
    } catch (err) {
      setDupState({ checking: false, result: null, error: err });
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    const found = {};
    if (form.title.trim().length < 5) found.title = 'Enter a short title of at least 5 characters.';
    if (form.description.trim().length < 20) found.description = 'Describe what happens in at least 20 characters. Include where and when it fails.';
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true); setApiError(null);
    const payload = {
      title: form.title.trim(),
      description: form.description.trim(),
      category: form.category,
      severity: form.severity,
      priority: form.priority,
      technologies: form.technologies,
      errorMessage: form.errorMessage.trim(),
    };
    try {
      const res = await api.analyze(payload);
      navigate(`/investigations/${res.data._id}`);
    } catch (err) { setApiError(err); setBusy(false); }
  };

  const resetForm = () => {
    setForm({
      title: '', description: '', category: 'Database', severity: 'Medium', priority: 'P3',
      technologies: '', errorMessage: '',
    });
    setErrors({});
    setApiError(null);
    setDupState({ checking: false, result: null, error: null });
  };

  return (
    <>
      <h1>Investigate an incident</h1>
      <p className="lead">Describe the new problem. The system compares it with resolved incidents and builds a report from what it finds.</p>
      <form onSubmit={submit} noValidate className="form">
        {apiError && <ErrorBox error={apiError} />}
        <Field label="Title" htmlFor="title" error={errors.title}>
          <input id="title" value={form.title} onChange={set('title')} maxLength={200} placeholder="For example: Cannot connect to MongoDB after deployment" />
        </Field>
        <Field label="Description" htmlFor="description" error={errors.description}>
          <textarea id="description" rows={6} value={form.description} onChange={set('description')} placeholder="What happened, what you expected, and what changed recently." />
        </Field>
        <div className="grid-2">
          <Field label="Category" htmlFor="category">
            <select id="category" value={form.category} onChange={set('category')}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
          </Field>
          <Field label="Technologies" htmlFor="tech" hint="Separate with commas">
            <input id="tech" value={form.technologies} onChange={set('technologies')} placeholder="MongoDB, Node.js" />
          </Field>
        </div>
        <div className="grid-2">
          <Field label="Severity" htmlFor="severity">
            <select id="severity" value={form.severity} onChange={set('severity')}>{SEVERITIES.map((s) => <option key={s}>{s}</option>)}</select>
          </Field>
          <Field label="Priority" htmlFor="priority">
            <select id="priority" value={form.priority} onChange={set('priority')}>{PRIORITIES.map((p) => <option key={p}>{p}</option>)}</select>
          </Field>
        </div>
        <div className="actions">
          <button
            type="button"
            className="btn small"
            onClick={checkDuplicates}
            disabled={dupState.checking || (form.title.trim().length < 3 && form.description.trim().length < 10)}
          >
            {dupState.checking ? 'Checking for duplicates…' : 'Check for duplicate incidents'}
          </button>
        </div>
        {dupState.error && <ErrorBox error={dupState.error} />}
        {dupState.result && (
          dupState.result.hasDuplicates ? (
            <div className="alert warn" role="status">
              <strong>Similar incidents already exist ({dupState.result.matches.length})</strong>
              <ul>
                {dupState.result.matches.map((m) => (
                  <li key={m._id}>
                    <span className="inc-id">{m.incidentId}</span> {m.title} ({m.score}% similar) <StatusBadge status={m.status} /> <SeverityBadge severity={m.severity} />
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="alert ok" role="status">No likely duplicate incidents found.</div>
          )
        )}
        <Field label="Error message or log excerpt (optional)" htmlFor="err">
          <textarea id="err" rows={4} value={form.errorMessage} onChange={set('errorMessage')} />
        </Field>
        <div className="actions">
          <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Searching incidents…' : 'Find similar incidents'}</button>
          <button type="button" className="btn" onClick={resetForm} disabled={busy}>Clear form</button>
        </div>
      </form>
    </>
  );
}
