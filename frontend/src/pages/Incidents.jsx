import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../services/api';
import useAsync from '../services/useAsync';
import { CATEGORIES, STATUSES, SEVERITIES, PRIORITIES } from '../services/constants';
import { Loading, ErrorBox, Empty, StatusBadge, SeverityBadge, PriorityBadge, Pagination } from '../components/ui.jsx';

export default function Incidents() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') || '';
  const category = params.get('category') || '';
  const status = params.get('status') || '';
  const severity = params.get('severity') || '';
  const priority = params.get('priority') || '';
  const technology = params.get('technology') || '';
  const dateFrom = params.get('dateFrom') || '';
  const dateTo = params.get('dateTo') || '';
  const sortBy = params.get('sortBy') || 'newest';
  const page = Number(params.get('page')) || 1;
  const [text, setText] = useState(q);
  const [techText, setTechText] = useState(technology);

  const update = (changes) => {
    const next = new URLSearchParams(params);
    Object.entries({ page: 1, ...changes }).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    setParams(next);
  };

  const clearAll = () => {
    setText('');
    setTechText('');
    setParams({});
  };

  // Wait briefly after typing before searching.
  useEffect(() => {
    if (text === q) return undefined;
    const t = setTimeout(() => update({ q: text }), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  useEffect(() => {
    if (techText === technology) return undefined;
    const t = setTimeout(() => update({ technology: techText }), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [techText]);

  const { data, error, loading, reload } = useAsync(
    () => api.listIncidents({ q, category, status, severity, priority, technology, dateFrom, dateTo, sortBy, page, limit: 10 }),
    [q, category, status, severity, priority, technology, dateFrom, dateTo, sortBy, page]
  );

  const hasFilters = Boolean(q || category || status || severity || priority || technology || dateFrom || dateTo || sortBy !== 'newest');

  return (
    <>
      <div className="page-head">
        <h1>Incident repository</h1>
        <Link to="/incidents/new" className="btn primary">Add incident</Link>
      </div>

      <div className="filters">
        <div className="field grow">
          <label htmlFor="q">Search</label>
          <input id="q" type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Title, description, technology, root cause, or ID" />
        </div>
        <div className="field">
          <label htmlFor="cat">Category</label>
          <select id="cat" value={category} onChange={(e) => update({ category: e.target.value })}>
            <option value="">All</option>
            {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="st">Status</label>
          <select id="st" value={status} onChange={(e) => update({ status: e.target.value })}>
            <option value="">All</option>
            {STATUSES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="sev">Severity</label>
          <select id="sev" value={severity} onChange={(e) => update({ severity: e.target.value })}>
            <option value="">All</option>
            {SEVERITIES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="pri">Priority</label>
          <select id="pri" value={priority} onChange={(e) => update({ priority: e.target.value })}>
            <option value="">All</option>
            {PRIORITIES.map((p) => <option key={p}>{p}</option>)}
          </select>
        </div>
      </div>

      <div className="filters" style={{ marginTop: 0 }}>
        <div className="field">
          <label htmlFor="tech-filter">Technology</label>
          <input id="tech-filter" type="search" value={techText} onChange={(e) => setTechText(e.target.value)} placeholder="e.g. MongoDB" />
        </div>
        <div className="field">
          <label htmlFor="from-date">From date</label>
          <input id="from-date" type="date" value={dateFrom} onChange={(e) => update({ dateFrom: e.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="to-date">To date</label>
          <input id="to-date" type="date" value={dateTo} onChange={(e) => update({ dateTo: e.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="sort-by">Sort by</label>
          <select id="sort-by" value={sortBy} onChange={(e) => update({ sortBy: e.target.value })}>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="severity">Severity</option>
            <option value="status">Status</option>
            <option value="title">Title (A–Z)</option>
          </select>
        </div>
        {hasFilters && (
          <div className="field" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn small" onClick={clearAll}>Clear filters</button>
          </div>
        )}
      </div>

      {loading && <Loading />}
      {error && <ErrorBox error={error} onRetry={reload} />}
      {data && data.data.length === 0 && (
        <Empty title="No incidents match these filters">Clear a filter or add a new incident.</Empty>
      )}
      {data && data.data.length > 0 && (
        <>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Title</th>
                  <th>Category</th>
                  <th>Severity / Priority</th>
                  <th>Technologies</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {data.data.map((i) => (
                  <tr key={i._id}>
                    <td><span className="inc-id">{i.incidentId}</span></td>
                    <td><Link to={`/incidents/${i._id}`}>{i.title}</Link></td>
                    <td>{i.category}</td>
                    <td><SeverityBadge severity={i.severity} /><PriorityBadge priority={i.priority} /></td>
                    <td>{i.technologies.join(', ')}</td>
                    <td><StatusBadge status={i.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination meta={data.meta} onPage={(p) => update({ page: p })} />
        </>
      )}
    </>
  );
}
