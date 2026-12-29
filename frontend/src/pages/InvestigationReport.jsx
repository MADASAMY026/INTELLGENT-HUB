import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Download, ThumbsUp, ThumbsDown, Star } from 'lucide-react';
import { api } from '../services/api';
import useAsync from '../services/useAsync';
import { Loading, ErrorBox, Empty, ModeBadge, ScoreRuler, IncidentLink, fmtDate } from '../components/ui.jsx';

const ACCURACY_LABELS = {
  accurate: 'Accurate',
  partially_accurate: 'Partially accurate',
  inaccurate: 'Inaccurate',
};

export default function InvestigationReport() {
  const { id } = useParams();
  const { data, error, loading, reload } = useAsync(() => api.getInvestigation(id), [id]);
  const feedbackState = useAsync(() => api.listFeedback(id), [id]);
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [pdfError, setPdfError] = useState(null);

  const [helpful, setHelpful] = useState(true);
  const [rating, setRating] = useState(5);
  const [accuracy, setAccuracy] = useState('accurate');
  const [selectedRootCause, setSelectedRootCause] = useState('');
  const [comment, setComment] = useState('');
  const [fbBusy, setFbBusy] = useState(false);
  const [fbError, setFbError] = useState(null);
  const [fbSaved, setFbSaved] = useState(false);

  // Reset local UI state whenever navigating between different investigation IDs.
  useEffect(() => {
    setCopied(false);
    setPdfError(null);
    setHelpful(true);
    setRating(5);
    setAccuracy('accurate');
    setSelectedRootCause('');
    setComment('');
    setFbError(null);
    setFbSaved(false);
  }, [id]);

  if (loading) return <Loading label="Loading report…" />;
  if (error) return <ErrorBox error={error} onRetry={error.status === 404 ? undefined : reload} />;
  const inv = data.data;
  const r = inv.reportData;

  // Link incident IDs to their record when the incident still exists.
  const refFor = Object.fromEntries(inv.matchedIncidents.map((m) => [m.incidentId, m.incident]));
  const ids = (list) => list.map((x) => <span key={x}> <IncidentLink id={x} to={refFor[x] ? `/incidents/${refFor[x]}` : undefined} /></span>);

  const copy = async () => {
    try { await navigator.clipboard.writeText(inv.generatedReport); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* clipboard unavailable */ }
  };

  const downloadPdf = async () => {
    setDownloading(true);
    setPdfError(null);
    try {
      await api.downloadInvestigationPdf(id, `investigation-${inv.investigationId}.pdf`);
    } catch (err) {
      setPdfError(err);
    } finally {
      setDownloading(false);
    }
  };

  const submitFeedback = async (e) => {
    e.preventDefault();
    setFbBusy(true);
    setFbError(null);
    setFbSaved(false);
    try {
      await api.submitFeedback(id, { helpful, rating, accuracy, selectedRootCause, comment });
      setComment('');
      setFbSaved(true);
      feedbackState.reload();
    } catch (err) {
      setFbError(err);
    } finally {
      setFbBusy(false);
    }
  };

  const fbData = feedbackState.data?.data || [];
  const fbSummary = feedbackState.data?.summary || { total: 0, helpfulRate: 0, avgRating: 0 };

  return (
    <>
      <p><Link to="/investigations">Back to history</Link></p>
      <div className="page-head">
        <h1>Investigation report</h1>
        <div className="actions">
          <button type="button" className="btn" onClick={copy}>{copied ? 'Copied' : 'Copy report text'}</button>
          <button type="button" className="btn primary" onClick={downloadPdf} disabled={downloading}>
            <Download size={15} style={{ verticalAlign: '-2px', marginRight: 6 }} aria-hidden="true" />
            {downloading ? 'Generating PDF…' : 'Download PDF'}
          </button>
        </div>
      </div>
      {pdfError && <ErrorBox error={pdfError} />}
      <p className="meta"><span className="inc-id">{inv.investigationId}</span> {fmtDate(inv.createdAt)} <ModeBadge mode={inv.reportMode} /></p>
      {inv.reportNote && <p className="note">{inv.reportNote}</p>}
      <p className="submitted"><strong>Submitted problem:</strong> {inv.title}</p>

      {!r ? <pre className="code wrap">{inv.generatedReport}</pre> : (
        <>
          <section><h2>Problem summary</h2><p>{r.problemSummary}</p></section>

          {r.actualSymptoms?.length > 0 && (
            <section>
              <h2>Actual symptoms (confirmed from submission)</h2>
              <ul>{r.actualSymptoms.map((s) => <li key={s}>{s}</li>)}</ul>
            </section>
          )}

          {r.errorAnalysis && (
            <section>
              <h2>Error analysis</h2>
              <p>{r.errorAnalysis.summary}</p>
              {r.errorAnalysis.errorMessage && <pre className="code">{r.errorAnalysis.errorMessage}</pre>}
            </section>
          )}

          {r.confidenceAssessment && (
            <section>
              <h2>Confidence &amp; evidence assessment</h2>
              <p>
                <span className={`badge ${r.confidenceAssessment.level === 'High' ? 'ok' : r.confidenceAssessment.level === 'Medium' ? 'warn' : 'open'}`} style={{ marginLeft: 0, marginRight: 8 }}>
                  {r.confidenceAssessment.level} confidence
                </span>
                {r.confidenceAssessment.summary}
              </p>
            </section>
          )}

          <section><h2>Matching summary</h2><p>{r.matchingSummary}</p></section>

          <section>
            <h2>Related historical incidents</h2>
            {r.relatedIncidents.length === 0 ? (
              <Empty title="Insufficient historical evidence">The repository did not provide enough matching evidence. Investigate manually and add the outcome as a new incident.</Empty>
            ) : (
              <ul className="rows">
                {r.relatedIncidents.map((m) => (
                  <li key={m.incidentId}>
                    <div className="row-top">
                      <IncidentLink id={m.incidentId} to={refFor[m.incidentId] ? `/incidents/${refFor[m.incidentId]}` : undefined} />
                      <span>{m.title}</span>
                      {m.relevance && (
                        <span className={`badge ${m.relevance === 'High' ? 'ok' : m.relevance === 'Medium' ? 'warn' : 'open'}`}>
                          {m.relevance} relevance
                        </span>
                      )}
                    </div>
                    <ScoreRuler score={m.score} />
                    <p className="small"><strong>Resolution:</strong> {m.resolution}</p>
                    {m.matchedTerms?.length > 0 && <p className="small muted">Shared keywords: {m.matchedTerms.join(', ')}</p>}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section>
            <h2>Evidence-based possible root causes</h2>
            <p className="small muted">Taken from historical records. None of these is confirmed.</p>
            {r.possibleRootCauses.length === 0 ? <p className="muted">No cause is suggested because there is insufficient supporting evidence.</p> : (
              <ul className="rows">
                {r.possibleRootCauses.map((c) => (
                  <li key={c.cause}>
                    <p>{c.cause}</p>
                    <p className="small muted">Evidence from:{ids(c.supportingIncidentIds)}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section>
            <h2>Previously successful solutions</h2>
            {r.correctiveMeasures.length === 0 ? <p className="muted">None recorded for the matched incidents.</p> : (
              <ul>{r.correctiveMeasures.map((m) => <li key={m.text}>{m.text} <span className="muted small">{ids(m.incidentIds)}</span></li>)}</ul>
            )}
          </section>

          <section>
            <h2>Recommended investigation steps</h2>
            <p className="small muted">Prioritized verification checks — recommendations, not confirmed findings.</p>
            <ul>
              {r.recommendedChecks.map((c) => (
                <li key={c.text}>
                  {c.text}{' '}
                  <span className={`badge ${c.basis === 'historical' ? 'tpl' : c.basis === 'error_signal' ? 'ai' : 'open'}`}>
                    {c.basis === 'historical' ? 'From history' : c.basis === 'error_signal' ? 'From error' : 'General practice'}
                  </span>
                  {c.incidentIds?.length > 0 && <span className="muted small">{ids(c.incidentIds)}</span>}
                </li>
              ))}
            </ul>
          </section>

          <section className="limits">
            <h2>Limitations</h2>
            <ul>{r.limitations.map((l) => <li key={l}>{l}</li>)}</ul>
          </section>
        </>
      )}

      <section className="feedback-section" aria-labelledby="feedback-heading">
        <div className="page-head">
          <div>
            <h2 id="feedback-heading" style={{ marginTop: 0 }}>Investigation feedback</h2>
            <p className="small muted">
              {fbSummary.total > 0
                ? `${fbSummary.total} review${fbSummary.total === 1 ? '' : 's'} · ${fbSummary.helpfulRate}% helpful · Average rating ${fbSummary.avgRating}/5`
                : 'Rate whether this investigation helped identify the root cause.'}
            </p>
          </div>
        </div>

        <form onSubmit={submitFeedback} className="chart-card form" style={{ maxWidth: '100%', marginTop: '.75rem' }}>
          {fbError && <ErrorBox error={fbError} />}
          {fbSaved && <div className="alert ok" role="status">Thank you! Your feedback has been recorded.</div>}
          <div className="grid-2">
            <div className="field">
              <label>Was this report helpful?</label>
              <div className="actions">
                <button
                  type="button"
                  className={`btn small ${helpful ? 'primary' : ''}`}
                  onClick={() => setHelpful(true)}
                >
                  <ThumbsUp size={14} style={{ verticalAlign: '-2px', marginRight: 5 }} /> Helpful
                </button>
                <button
                  type="button"
                  className={`btn small ${!helpful ? 'danger' : ''}`}
                  onClick={() => setHelpful(false)}
                >
                  <ThumbsDown size={14} style={{ verticalAlign: '-2px', marginRight: 5 }} /> Not helpful
                </button>
              </div>
            </div>
            <div className="field">
              <label>Rating (1 to 5)</label>
              <div className="actions" role="radiogroup" aria-label="Rating">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={`btn small ${rating === n ? 'primary' : ''}`}
                    onClick={() => setRating(n)}
                    aria-pressed={rating === n}
                  >
                    <Star size={13} style={{ verticalAlign: '-2px', marginRight: 3 }} />{n}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid-2">
            <div className="field">
              <label htmlFor="fb-accuracy">Root cause accuracy</label>
              <select id="fb-accuracy" value={accuracy} onChange={(e) => setAccuracy(e.target.value)}>
                <option value="accurate">Accurate</option>
                <option value="partially_accurate">Partially accurate</option>
                <option value="inaccurate">Inaccurate</option>
              </select>
            </div>
            {r?.possibleRootCauses?.length > 0 && (
              <div className="field">
                <label htmlFor="fb-cause">Confirmed root cause (optional)</label>
                <select id="fb-cause" value={selectedRootCause} onChange={(e) => setSelectedRootCause(e.target.value)}>
                  <option value="">Select if one matched…</option>
                  {r.possibleRootCauses.map((c) => (
                    <option key={c.cause} value={c.cause.slice(0, 500)}>{c.cause.slice(0, 90)}</option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="field">
            <label htmlFor="fb-comment">Notes for the team (optional)</label>
            <textarea
              id="fb-comment"
              rows={2}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="What worked, what was missing, or what actually fixed it?"
            />
          </div>

          <div>
            <button type="submit" className="btn primary" disabled={fbBusy}>{fbBusy ? 'Submitting…' : 'Submit feedback'}</button>
          </div>
        </form>

        {fbData.length > 0 && (
          <ul className="rows" style={{ marginTop: '1rem' }}>
            {fbData.map((f) => (
              <li key={f._id}>
                <div className="row-top">
                  <span>{f.submittedByName || 'Engineer'}</span>
                  <span className={`badge ${f.helpful ? 'ok' : 'warn'}`}>{f.helpful ? 'Helpful' : 'Not helpful'}</span>
                  <span className="badge tpl">{f.rating}/5</span>
                  <span className="badge open">{ACCURACY_LABELS[f.accuracy] || f.accuracy}</span>
                  <span className="muted small">{fmtDate(f.createdAt)}</span>
                </div>
                {f.selectedRootCause && <p className="small"><strong>Matched cause:</strong> {f.selectedRootCause}</p>}
                {f.comment && <p className="small">{f.comment}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
