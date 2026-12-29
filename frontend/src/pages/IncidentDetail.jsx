import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../services/api';
import useAsync from '../services/useAsync';
import { useAuth } from '../services/auth.jsx';
import { Loading, ErrorBox, StatusBadge, SeverityBadge, PriorityBadge, fmtDate } from '../components/ui.jsx';

export default function IncidentDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { isAdmin } = useAuth();
  const { data, error, loading, reload } = useAsync(() => api.getIncident(id), [id]);
  const [confirming, setConfirming] = useState(false);
  const [deleteError, setDeleteError] = useState(null);

  if (loading) return <Loading />;
  if (error) return <ErrorBox error={error} onRetry={error.status === 404 ? undefined : reload} />;
  const i = data.data;

  const remove = async () => {
    try { await api.deleteIncident(id); navigate('/incidents'); } catch (e) { setDeleteError(e); }
  };

  return (
    <>
      <p><Link to="/incidents">Back to repository</Link></p>
      <div className="page-head">
        <h1><span className="inc-id big">{i.incidentId}</span> {i.title}</h1>
        <div className="actions">
          <Link to={`/incidents/${id}/edit`} className="btn">Edit</Link>
          {isAdmin && !confirming && <button type="button" className="btn danger" onClick={() => setConfirming(true)}>Delete</button>}
        </div>
      </div>
      {confirming && (
        <div className="alert warn" role="alertdialog" aria-label="Confirm delete">
          <strong>Delete {i.incidentId}? This cannot be undone.</strong>
          <div className="actions">
            <button type="button" className="btn danger" onClick={remove}>Delete incident</button>
            <button type="button" className="btn" onClick={() => setConfirming(false)}>Keep incident</button>
          </div>
          {deleteError && <p>{deleteError.message}</p>}
        </div>
      )}
      <p className="meta">
        <StatusBadge status={i.status} />
        <SeverityBadge severity={i.severity} />
        <PriorityBadge priority={i.priority} />
        {' '}{i.category} · {i.technologies.join(', ') || 'No technologies listed'}
        {i.isSample && <span className="badge tpl">Demonstration data</span>}
      </p>
      <h2>Description</h2><p>{i.description}</p>
      {i.errorMessage && <><h2>Error message</h2><pre className="code">{i.errorMessage}</pre></>}
      <h2>Root cause</h2><p>{i.rootCause || <span className="muted">Not recorded yet.</span>}</p>
      <h2>Corrective measures</h2>
      {i.correctiveMeasures.length ? <ul>{i.correctiveMeasures.map((m) => <li key={m}>{m}</li>)}</ul> : <p className="muted">None recorded.</p>}
      <h2>Resolution</h2><p>{i.resolution || <span className="muted">Not recorded yet.</span>}</p>
      <p className="muted small">Created {fmtDate(i.createdAt)}. Updated {fmtDate(i.updatedAt)}.</p>
    </>
  );
}
