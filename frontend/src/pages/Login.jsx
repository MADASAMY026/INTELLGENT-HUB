import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../services/api';
import { useAuth } from '../services/auth.jsx';
import { ErrorBox, Field } from '../components/ui.jsx';

export default function Login() {
  const navigate = useNavigate();
  const { saveSession } = useAuth();
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [apiError, setApiError] = useState(null);
  const [busy, setBusy] = useState(false);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    const found = {};
    if (mode === 'register' && form.name.trim().length < 2) found.name = 'Enter your name (at least 2 characters).';
    if (!form.email.trim()) found.email = 'Enter your email address.';
    if (form.password.length < 6) found.password = 'Password must be at least 6 characters.';
    setErrors(found);
    if (Object.keys(found).length) return;

    setBusy(true);
    setApiError(null);
    try {
      const res = mode === 'login'
        ? await api.login({ email: form.email, password: form.password })
        : await api.register({ name: form.name, email: form.email, password: form.password });
      saveSession(res.data);
      navigate('/');
    } catch (err) {
      setApiError(err);
      setBusy(false);
    }
  };

  return (
    <div className="auth-wrap">
      <div className="chart-card auth-card">
        <div className="actions" style={{ marginBottom: '1rem' }}>
          <button
            type="button"
            className={`btn small ${mode === 'login' ? 'primary' : ''}`}
            onClick={() => { setMode('login'); setErrors({}); setApiError(null); }}
          >
            Sign in
          </button>
          <button
            type="button"
            className={`btn small ${mode === 'register' ? 'primary' : ''}`}
            onClick={() => { setMode('register'); setErrors({}); setApiError(null); }}
          >
            Create Developer account
          </button>
        </div>

        <h1>{mode === 'login' ? 'Sign in to Smart Root Discovery' : 'Register Developer account'}</h1>
        <p className="muted small">
          {mode === 'login'
            ? 'Sign in with your Developer or Admin account.'
            : 'New accounts are created with the Developer role. Admins can promote roles in User Management.'}
        </p>

        <form onSubmit={submit} noValidate className="form">
          {apiError && <ErrorBox error={apiError} />}
          {mode === 'register' && (
            <Field label="Full name" htmlFor="auth-name" error={errors.name}>
              <input id="auth-name" value={form.name} onChange={set('name')} placeholder="Alex Rivera" />
            </Field>
          )}
          <Field label="Email" htmlFor="auth-email" error={errors.email}>
            <input id="auth-email" type="email" value={form.email} onChange={set('email')} placeholder="alex@example.com" />
          </Field>
          <Field label="Password" htmlFor="auth-pass" error={errors.password}>
            <input id="auth-pass" type="password" value={form.password} onChange={set('password')} />
          </Field>
          <button type="submit" className="btn primary" disabled={busy}>
            {busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
          </button>
        </form>
      </div>
    </div>
  );
}
