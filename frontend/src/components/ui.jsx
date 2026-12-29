import { Link } from 'react-router-dom';

export const fmtDate = (d) => (d ? new Date(d).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '');

export function Loading({ label = 'Loading…' }) {
  return <p className="state" role="status">{label}</p>;
}

export function ErrorBox({ error, onRetry }) {
  return (
    <div className="alert error" role="alert">
      <strong>{error?.message || 'Something went wrong.'}</strong>
      {error?.details?.length > 0 && <ul>{error.details.map((d) => <li key={d}>{d}</li>)}</ul>}
      {onRetry && <button type="button" className="btn small" onClick={onRetry}>Try again</button>}
    </div>
  );
}

export function Empty({ title, children }) {
  return (
    <div className="empty">
      <strong>{title}</strong>
      {children && <p>{children}</p>}
    </div>
  );
}

export function StatusBadge({ status }) {
  const tone = status === 'Resolved' ? 'ok' : status === 'In Progress' ? 'warn' : 'open';
  return <span className={`badge ${tone}`}>{status}</span>;
}

export function SeverityBadge({ severity = 'Medium' }) {
  const tone = severity === 'Critical' ? 'danger' : severity === 'High' ? 'warn' : severity === 'Medium' ? 'ai' : 'open';
  return <span className={`badge ${tone}`}>{severity}</span>;
}

export function PriorityBadge({ priority = 'P3' }) {
  const tone = priority === 'P1' ? 'danger' : priority === 'P2' ? 'warn' : 'tpl';
  return <span className={`badge ${tone}`}>{priority}</span>;
}

export function ModeBadge({ mode }) {
  return <span className={`badge ${mode === 'AI' ? 'ai' : 'tpl'}`}>{mode === 'AI' ? 'AI-generated report' : 'Template report'}</span>;
}

export function IncidentLink({ id, to }) {
  const content = <span className="inc-id">{id}</span>;
  return to ? <Link to={to} className="inc-link">{content}</Link> : content;
}

/** Score as a ruler: the bar length is the 0-100 text-similarity estimate. */
export function ScoreRuler({ score }) {
  return (
    <div className="ruler" role="img" aria-label={`Text similarity estimate ${score} out of 100`}>
      <div className="ruler-track">
        <div className="ruler-fill" style={{ width: `${Math.min(Math.max(score, 0), 100)}%` }} />
      </div>
      <span className="ruler-value">{score}</span>
    </div>
  );
}

export function Pagination({ meta, onPage }) {
  if (!meta || meta.totalPages <= 1) return null;
  return (
    <div className="pager">
      <button type="button" className="btn small" disabled={meta.page <= 1} onClick={() => onPage(meta.page - 1)}>Previous</button>
      <span>Page {meta.page} of {meta.totalPages} ({meta.total} total)</span>
      <button type="button" className="btn small" disabled={meta.page >= meta.totalPages} onClick={() => onPage(meta.page + 1)}>Next</button>
    </div>
  );
}

export function Field({ label, hint, error, children, htmlFor }) {
  return (
    <div className={`field${error ? ' has-error' : ''}`}>
      <label htmlFor={htmlFor}>{label}</label>
      {hint && <span className="hint">{hint}</span>}
      {children}
      {error && <span className="field-error" role="alert">{error}</span>}
    </div>
  );
}
