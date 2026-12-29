import { Routes, Route } from 'react-router-dom';
import { AuthProvider } from './services/auth.jsx';
import Layout from './components/Layout.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Incidents from './pages/Incidents.jsx';
import IncidentDetail from './pages/IncidentDetail.jsx';
import IncidentForm from './pages/IncidentForm.jsx';
import Investigate from './pages/Investigate.jsx';
import InvestigationReport from './pages/InvestigationReport.jsx';
import History from './pages/History.jsx';
import Login from './pages/Login.jsx';
import Users from './pages/Users.jsx';

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="incidents" element={<Incidents />} />
          <Route path="incidents/new" element={<IncidentForm />} />
          <Route path="incidents/:id" element={<IncidentDetail />} />
          <Route path="incidents/:id/edit" element={<IncidentForm />} />
          <Route path="investigate" element={<Investigate />} />
          <Route path="investigations" element={<History />} />
          <Route path="investigations/:id" element={<InvestigationReport />} />
          <Route path="users" element={<Users />} />
          <Route path="login" element={<Login />} />
          <Route path="*" element={<p className="empty">This page does not exist.</p>} />
        </Route>
      </Routes>
    </AuthProvider>
  );
}
