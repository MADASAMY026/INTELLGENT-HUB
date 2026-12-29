import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../services/api';
import useAsync from '../services/useAsync';
import { CATEGORIES } from '../services/constants';
import { Loading, ErrorBox, Empty, ModeBadge, SeverityBadge, PriorityBadge, Pagination, fmtDate } from '../components/ui.jsx';

export default function History() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') || '';
  const category = params.get('category') || '';
  const reportMode = params.get('reportMode') || '';
  const page = Number(params.get('page')) || 1;
  const [text, setText] = useState(q);

  const update = (changes) => {
    const next = new URLSearchParams(params);
    Object.entries({ page: 1, ...changes }).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    setParams(next);
  };

  useEffect(() => {
    if (text === q) return undefined;
    const t = setTimeout(() => update({ q: text }), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  const { data, error, loading, reload } = useAsync(
    () => api.listInvestigations({ q, category, reportMode, page, limit: 10 }),
    [q, category, reportMode, page]
  );

  return (
    <>
      <div className="page-head">
        <h1>Investigation history</h1>
        <Link to="/investigate" className="btn primary">New investigation</Link>
      </div>

      <div className="filters">
        <div className="field grow">
          <label htmlFor="inv-q">Search</label>
          <input id="inv-q" type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Problem title, description, or investigation ID" />
        </div>
        <div className="field">
          <label htmlFor="inv-cat">Category</label>
          <select id="inv-cat" value={category} onChange={(e) => update({ category: e.target.value })}>
            <option value="">All</option>
            {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="inv-mode">Report mode</label>
          <select id="inv-mode" value={reportMode} onChange={(e) => update({ reportMode: e.target.value })}>
            <option value="">All</option>
            <option value="AI">AI</option>
            <option value="Template">Template</option>
          </select>
        </div>
      </div>

      {loading && <Loading />}
      {error && <ErrorBox error={error} onRetry={reload} />}
      {data && data.data.length === 0 && <Empty title="No saved investigations">Start one or adjust your filters.</Empty>}
      {data && data.data.length > 0 && (
        <>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Problem</th><th>Category</th><th>Severity / Priority</th><th>Top match</th><th>Report</th><th>Date</th></tr></thead>
              <tbody>
                {data.data.map((i) => {
                  const top = i.matchedIncidents?.[0];
                  return (
                    <tr key={i._id}>
                      <td><Link to={`/investigations/${i._id}`}>{i.title}</Link><div className="muted small"><span className="inc-id">{i.investigationId}</span></div></td>
                      <td>{i.category}</td>
                      <td><SeverityBadge severity={i.severity} /><PriorityBadge priority={i.priority} /></td>
                      <td>{top ? <><span className="inc-id">{top.incidentId}</span> {top.score}</> : <span className="muted">No match</span>}</td>
                      <td><ModeBadge mode={i.reportMode} /></td>
                      <td>{fmtDate(i.createdAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination meta={data.meta} onPage={(p) => update({ page: p })} />
        </>
      )}
    </>
  );
}
