import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../services/api';
import { CATEGORIES, STATUSES, SEVERITIES, PRIORITIES } from '../services/constants';
import { Loading, ErrorBox, Field, StatusBadge, SeverityBadge } from '../components/ui.jsx';

const empty = {
  title: '', description: '', category: 'Database', severity: 'Medium', priority: 'P3',
  technologies: '', errorMessage: '', status: 'Open', rootCause: '', correctiveMeasures: '', resolution: '',
};

function validate(f) {
  const e = {};
  if (f.title.trim().length < 5) e.title = 'Enter a title of at least 5 characters.';
  if (f.description.trim().length < 20) e.description = 'Describe the problem in at least 20 characters.';
  if (f.status === 'Resolved') {
    if (!f.rootCause.trim()) e.rootCause = 'A resolved incident needs a root cause.';
    if (!f.resolution.trim()) e.resolution = 'A resolved incident needs a resolution.';
  }
  return e;
}

export default function IncidentForm() {
  const { id } = useParams();
  const editing = Boolean(id);
  const navigate = useNavigate();
  const [form, setForm] = useState(empty);
  const [loading, setLoading] = useState(editing);
  const [loadError, setLoadError] = useState(null);
  const [errors, setErrors] = useState({});
  const [saveError, setSaveError] = useState(null);
  const [saving, setSaving] = useState(false);

  const [dupState, setDupState] = useState({ checking: false, result: null, error: null });

  useEffect(() => {
    if (!editing) return;
    api.getIncident(id)
      .then(({ data: i }) => setForm({ ...empty, ...i, technologies: i.technologies.join(', '), correctiveMeasures: i.correctiveMeasures.join('\n') }))
      .catch(setLoadError)
      .finally(() => setLoading(false));
  }, [id, editing]);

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
        excludeId: id,
      });
      setDupState({ checking: false, result: res.data, error: null });
    } catch (err) {
      setDupState({ checking: false, result: null, error: err });
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    const found = validate(form);
    setErrors(found);
    if (Object.keys(found).length) return;
    setSaving(true); setSaveError(null);
    const body = { ...form, technologies: form.technologies, correctiveMeasures: form.correctiveMeasures.split('\n') };
    try {
      const res = editing ? await api.updateIncident(id, body) : await api.createIncident(body);
      navigate(`/incidents/${res.data._id}`);
    } catch (err) { setSaveError(err); setSaving(false); }
  };

  if (loading) return <Loading />;
  if (loadError) return <ErrorBox error={loadError} />;

  return (
    <>
      <p><Link to={editing ? `/incidents/${id}` : '/incidents'}>Cancel</Link></p>
      <h1>{editing ? 'Edit incident' : 'Add incident'}</h1>
      <form onSubmit={submit} noValidate className="form">
        {saveError && <ErrorBox error={saveError} />}
        <Field label="Title" htmlFor="title" error={errors.title}>
          <input id="title" value={form.title} onChange={set('title')} maxLength={200} />
        </Field>
        <Field label="Description" htmlFor="description" error={errors.description}>
          <textarea id="description" rows={5} value={form.description} onChange={set('description')} />
        </Field>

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
              <strong>Potential duplicate incidents found ({dupState.result.matches.length})</strong>
              <ul>
                {dupState.result.matches.map((m) => (
                  <li key={m._id}>
                    <Link to={`/incidents/${m._id}`} target="_blank" rel="noreferrer">
                      <span className="inc-id">{m.incidentId}</span> {m.title}
                    </Link>
                    {' '}({m.score}% similar) <StatusBadge status={m.status} /> <SeverityBadge severity={m.severity} />
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="alert ok" role="status">No likely duplicate incidents found in the repository.</div>
          )
        )}

        <div className="grid-2">
          <Field label="Category" htmlFor="category">
            <select id="category" value={form.category} onChange={set('category')}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
          </Field>
          <Field label="Status" htmlFor="status">
            <select id="status" value={form.status} onChange={set('status')}>{STATUSES.map((c) => <option key={c}>{c}</option>)}</select>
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
        <Field label="Technologies" htmlFor="tech" hint="Separate with commas, for example MongoDB, Node.js">
          <input id="tech" value={form.technologies} onChange={set('technologies')} />
        </Field>
        <Field label="Error message or log excerpt (optional)" htmlFor="err">
          <textarea id="err" rows={3} value={form.errorMessage} onChange={set('errorMessage')} />
        </Field>
        <Field label="Root cause" htmlFor="rc" hint="Required when the status is Resolved" error={errors.rootCause}>
          <textarea id="rc" rows={3} value={form.rootCause} onChange={set('rootCause')} />
        </Field>
        <Field label="Corrective measures" htmlFor="cm" hint="One per line">
          <textarea id="cm" rows={4} value={form.correctiveMeasures} onChange={set('correctiveMeasures')} />
        </Field>
        <Field label="Resolution" htmlFor="res" hint="Required when the status is Resolved" error={errors.resolution}>
          <textarea id="res" rows={3} value={form.resolution} onChange={set('resolution')} />
        </Field>
        <button type="submit" className="btn primary" disabled={saving}>{saving ? 'Saving…' : editing ? 'Save changes' : 'Add incident'}</button>
      </form>
    </>
  );
}
