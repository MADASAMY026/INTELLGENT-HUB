const BASE = import.meta.env.VITE_API_URL || '/api';

export class ApiError extends Error {
  constructor(message, status, details = []) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

async function request(path, options = {}) {
  const token = localStorage.getItem('srd-token');
  let response;
  try {
    response = await fetch(`${BASE}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers || {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiError('Cannot reach the server. Check that the backend is running.', 0);
  }
  let payload = null;
  try { payload = await response.json(); } catch { /* non-JSON response */ }
  if (!response.ok || payload?.success === false) {
    throw new ApiError(payload?.error?.message || `Request failed (${response.status}).`, response.status, payload?.error?.details || []);
  }
  return payload;
}

const qs = (params) => {
  const p = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => { if (v !== '' && v !== undefined && v !== null) p.set(k, v); });
  const s = p.toString();
  return s ? `?${s}` : '';
};

export const api = {
  register: (body) => request('/auth/register', { method: 'POST', body }),
  login: (body) => request('/auth/login', { method: 'POST', body }),
  me: () => request('/auth/me'),
  listUsers: () => request('/auth/users'),
  updateUserRole: (id, body) => request(`/auth/users/${id}/role`, { method: 'PATCH', body }),
  stats: () => request('/dashboard/stats'),
  listIncidents: (params = {}) => request(`/incidents${qs(params)}`),
  getIncident: (id) => request(`/incidents/${id}`),
  createIncident: (body) => request('/incidents', { method: 'POST', body }),
  updateIncident: (id, body) => request(`/incidents/${id}`, { method: 'PUT', body }),
  deleteIncident: (id) => request(`/incidents/${id}`, { method: 'DELETE' }),
  checkDuplicates: (body) => request('/incidents/check-duplicates', { method: 'POST', body }),
  analyze: (body) => request('/incidents/analyze', { method: 'POST', body }),
  listInvestigations: (params = {}) => request(`/investigations${qs(params)}`),
  getInvestigation: (id) => request(`/investigations/${id}`),
  listFeedback: (id) => request(`/investigations/${id}/feedback`),
  submitFeedback: (id, body) => request(`/investigations/${id}/feedback`, { method: 'POST', body }),
  downloadInvestigationPdf: async (id, filename) => {
    const token = localStorage.getItem('srd-token');
    let response;
    try {
      response = await fetch(`${BASE}/investigations/${id}/pdf`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
    } catch {
      throw new ApiError('Cannot reach the server. Check that the backend is running.', 0);
    }
    if (!response.ok) {
      let msg = `Download failed (${response.status}).`;
      try { const p = await response.json(); msg = p?.error?.message || msg; } catch { /* ignore */ }
      throw new ApiError(msg, response.status);
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename || `investigation-${id}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
};
