import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Bell, Plus, Sun, Moon } from 'lucide-react';
import { ResponsiveContainer, PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, Tooltip } from 'recharts';
import { api } from '../services/api';
import useAsync from '../services/useAsync';
import { Loading, ErrorBox, Empty, StatusBadge, ModeBadge, ScoreRuler, IncidentLink, fmtDate } from '../components/ui.jsx';

export default function Dashboard() {
  const [theme, setTheme] = useState(() => localStorage.getItem('srd-theme') || 'dark');
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('srd-theme', theme);
  }, [theme]);

  const { data, error, loading, reload } = useAsync(() => api.stats(), []);
  if (loading) return <Loading label="Loading dashboard…" />;
  if (error) return <ErrorBox error={error} onRetry={reload} />;

  const s = data.data;
  const a = s.analytics || {};
  const latest = s.latestInvestigation;
  const figures = [
    ['Historical incidents', s.incidents.total],
    ['Resolved', s.incidents.resolved],
    ['Open or in progress', s.incidents.openOrInProgress],
    ['Investigations', s.investigations.total],
  ];

  const statusData = [
    { name: 'Resolved', value: s.incidents.resolved, color: '#10B981' },
    { name: 'Open / In Progress', value: s.incidents.openOrInProgress, color: '#F59E0B' },
  ];
  const summaryBars = [
    { name: 'Incidents', count: s.incidents.total, color: '#8B5CF6' },
    { name: 'Resolved', count: s.incidents.resolved, color: '#10B981' },
    { name: 'Investigations', count: s.investigations.total, color: '#06B6D4' },
  ];
  const categoryBars = a.byCategory || [];
  const techBars = a.topTechnologies || [];
  const severityBars = a.bySeverity || [];
  const fbSummary = a.feedbackSummary || { total: 0, helpfulRate: 0, avgRating: 0 };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Welcome to Smart Root Discovery</h1>
          <p className="muted small">AI-powered technical incident investigation platform</p>
        </div>
        <div className="dash-header-actions">
          <button
            type="button"
            className="icon-btn"
            aria-label="Toggle light or dark mode"
            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          >
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>
          <button type="button" className="icon-btn" aria-label="Notifications" title="Notifications">
            <Bell size={17} />
          </button>
          <span className="avatar" title="Engineer">SR</span>
          <Link to="/investigate" className="btn primary">
            <Plus size={15} style={{ verticalAlign: '-2px', marginRight: 5 }} />
            New Investigation
          </Link>
        </div>
      </div>

      <dl className="figures">
        {figures.map(([label, value]) => (
          <div key={label}><dd>{value}</dd><dt>{label}</dt></div>
        ))}
      </dl>

      <div className="charts-grid">
        <div className="chart-card">
          <h2>Incident Status Distribution</h2>
          <div style={{ width: '100%', height: 210 }}>
            <ResponsiveContainer>
              <PieChart>
                <Pie data={statusData} dataKey="value" nameKey="name" innerRadius={52} outerRadius={78} paddingAngle={3} label={({ name, value }) => `${name}: ${value}`}>
                  {statusData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ background: '#111827', border: '1px solid #273449', borderRadius: 8, color: '#F8FAFC' }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="chart-card">
          <h2>Repository & Investigation Overview</h2>
          <div style={{ width: '100%', height: 210 }}>
            <ResponsiveContainer>
              <BarChart data={summaryBars}>
                <XAxis dataKey="name" stroke="#94A3B8" fontSize={12} />
                <YAxis stroke="#94A3B8" fontSize={12} allowDecimals={false} />
                <Tooltip contentStyle={{ background: '#111827', border: '1px solid #273449', borderRadius: 8, color: '#F8FAFC' }} />
                <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                  {summaryBars.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
      <div className="charts-grid">
        <div className="chart-card">
          <h2>Incidents by Category</h2>
          <div style={{ width: '100%', height: 220 }}>
            <ResponsiveContainer>
              <BarChart data={categoryBars}>
                <XAxis dataKey="category" stroke="#94A3B8" fontSize={11} />
                <YAxis stroke="#94A3B8" fontSize={12} allowDecimals={false} />
                <Tooltip contentStyle={{ background: '#111827', border: '1px solid #273449', borderRadius: 8, color: '#F8FAFC' }} />
                <Bar dataKey="count" fill="#8B5CF6" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="chart-card">
          <h2>Top Technologies</h2>
          <div style={{ width: '100%', height: 220 }}>
            <ResponsiveContainer>
              <BarChart data={techBars}>
                <XAxis dataKey="technology" stroke="#94A3B8" fontSize={11} />
                <YAxis stroke="#94A3B8" fontSize={12} allowDecimals={false} />
                <Tooltip contentStyle={{ background: '#111827', border: '1px solid #273449', borderRadius: 8, color: '#F8FAFC' }} />
                <Bar dataKey="count" fill="#06B6D4" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="analytics-strip">
        <div className="chart-card">
          <h2>Severity Breakdown</h2>
          <div style={{ width: '100%', height: 200 }}>
            <ResponsiveContainer>
              <BarChart data={severityBars}>
                <XAxis dataKey="severity" stroke="#94A3B8" fontSize={12} />
                <YAxis stroke="#94A3B8" fontSize={12} allowDecimals={false} />
                <Tooltip contentStyle={{ background: '#111827', border: '1px solid #273449', borderRadius: 8, color: '#F8FAFC' }} />
                <Bar dataKey="count" fill="#F59E0B" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="chart-card">
          <h2>Quality & Resolution Metrics</h2>
          <dl className="mini-metrics">
            <div><dt>Resolution Rate</dt><dd>{a.resolutionRate ?? 0}%</dd></div>
            <div><dt>Feedback Helpful Rate</dt><dd>{fbSummary.helpfulRate}%</dd></div>
            <div><dt>Avg Report Rating</dt><dd>{fbSummary.avgRating || '—'}{fbSummary.avgRating ? ' / 5' : ''}</dd></div>
            <div><dt>Total Feedback</dt><dd>{fbSummary.total}</dd></div>
          </dl>
        </div>
      </div>

      {s.incidents.sample > 0 && (
        <p className="note">{s.incidents.sample} of {s.incidents.total} incidents are demonstration data created by the seed script.</p>
      )}

      <section aria-labelledby="latest">
        <h2 id="latest">Latest investigation: related incidents and their resolutions</h2>
        {!latest ? (
          <Empty title="No investigations yet">Describe a problem and the system will look for similar resolved incidents.</Empty>
        ) : (
          <>
            <p className="lead">
              <Link to={`/investigations/${latest._id}`}>{latest.title}</Link>
              <span className="muted"> {latest.investigationId}, {fmtDate(latest.createdAt)} </span>
              <ModeBadge mode={latest.reportMode} />
            </p>
            {latest.matchedIncidents.length === 0 ? (
              <Empty title="No related incidents">The repository did not provide enough evidence for this problem.</Empty>
            ) : (
              <ul className="rows">
                {latest.matchedIncidents.map((m) => (
                  <li key={m.incidentId}>
                    <div className="row-top">
                      <IncidentLink id={m.incidentId} to={m.incident ? `/incidents/${m.incident}` : undefined} />
                      <span>{m.title}</span>
                    </div>
                    <ScoreRuler score={m.score} />
                    <p className="small"><strong>Resolution:</strong> {m.resolution}</p>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </section>

      <div className="two-col">
        <section aria-labelledby="recent-inc">
          <h2 id="recent-inc">Recent incidents</h2>
          {s.recentIncidents.length === 0 ? <Empty title="No incidents yet">Add one in the repository.</Empty> : (
            <ul className="plain">
              {s.recentIncidents.map((i) => (
                <li key={i._id}>
                  <Link to={`/incidents/${i._id}`}><span className="inc-id">{i.incidentId}</span> {i.title}</Link>
                  <StatusBadge status={i.status} />
                </li>
              ))}
            </ul>
          )}
        </section>
        <section aria-labelledby="recent-inv">
          <h2 id="recent-inv">Recent investigations</h2>
          {s.recentInvestigations.length === 0 ? <Empty title="Nothing investigated yet" /> : (
            <ul className="plain">
              {s.recentInvestigations.map((i) => (
                <li key={i._id}>
                  <Link to={`/investigations/${i._id}`}>{i.title}</Link>
                  <span className="muted small">{fmtDate(i.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
