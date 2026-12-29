import { useState } from 'react';
import { api } from '../services/api';
import useAsync from '../services/useAsync';
import { useAuth } from '../services/auth.jsx';
import { Loading, ErrorBox, Empty, fmtDate } from '../components/ui.jsx';

export default function Users() {
  const { user: currentUser, isAdmin } = useAuth();
  const { data, error, loading, reload } = useAsync(() => api.listUsers(), []);
  const [busyId, setBusyId] = useState(null);
  const [actionError, setActionError] = useState(null);

  if (!isAdmin) {
    return <Empty title="Admin access required">Sign in with an Admin account to manage users and roles.</Empty>;
  }

  const update = async (id, patch) => {
    setBusyId(id);
    setActionError(null);
    try {
      await api.updateUserRole(id, patch);
      reload();
    } catch (err) {
      setActionError(err);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>User & Role Management</h1>
          <p className="muted small">Manage Developer and Admin access for Smart Root Discovery.</p>
        </div>
      </div>

      {actionError && <ErrorBox error={actionError} />}
      {loading && <Loading label="Loading users…" />}
      {error && <ErrorBox error={error} onRetry={reload} />}
      {data && data.data.length === 0 && <Empty title="No users found" />}
      {data && data.data.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Status</th>
                <th>Joined</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.data.map((u) => {
                const isSelf = currentUser?._id === u._id;
                return (
                  <tr key={u._id}>
                    <td>{u.name} {isSelf && <span className="badge tpl">You</span>}</td>
                    <td>{u.email}</td>
                    <td><span className={`badge ${u.role === 'Admin' ? 'ai' : 'open'}`}>{u.role}</span></td>
                    <td><span className={`badge ${u.isActive ? 'ok' : 'danger'}`}>{u.isActive ? 'Active' : 'Disabled'}</span></td>
                    <td>{fmtDate(u.createdAt)}</td>
                    <td>
                      <div className="actions">
                        <button
                          type="button"
                          className="btn small"
                          disabled={busyId === u._id || isSelf}
                          onClick={() => update(u._id, { role: u.role === 'Admin' ? 'Developer' : 'Admin' })}
                        >
                          Make {u.role === 'Admin' ? 'Developer' : 'Admin'}
                        </button>
                        <button
                          type="button"
                          className={`btn small ${u.isActive ? 'danger' : ''}`}
                          disabled={busyId === u._id || isSelf}
                          onClick={() => update(u._id, { isActive: !u.isActive })}
                        >
                          {u.isActive ? 'Disable' : 'Enable'}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
