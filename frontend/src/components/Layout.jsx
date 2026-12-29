import { NavLink, Outlet, Link } from 'react-router-dom';
import { LayoutDashboard, SearchCheck, Database, History, Users as UsersIcon, LogIn, LogOut } from 'lucide-react';
import { useAuth } from '../services/auth.jsx';

const links = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/investigate', label: 'Investigate Incident', icon: SearchCheck },
  { to: '/incidents', label: 'Incident Repository', icon: Database },
  { to: '/investigations', label: 'Investigation History', icon: History },
];

export default function Layout() {
  const { user, isAdmin, logout } = useAuth();

  return (
    <div className="shell">
      <a className="skip" href="#main">Skip to content</a>
      <header className="side">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          <span>Smart Root Discovery</span>
        </div>
        <nav aria-label="Main">
          {links.map((l) => {
            const Icon = l.icon;
            return (
              <NavLink key={l.to} to={l.to} end={l.end} className={({ isActive }) => (isActive ? 'nav active' : 'nav')}>
                <Icon size={17} strokeWidth={1.9} aria-hidden="true" />
                <span>{l.label}</span>
              </NavLink>
            );
          })}
          {isAdmin && (
            <NavLink to="/users" className={({ isActive }) => (isActive ? 'nav active' : 'nav')}>
              <UsersIcon size={17} strokeWidth={1.9} aria-hidden="true" />
              <span>User Management</span>
            </NavLink>
          )}
        </nav>

        <div className="side-footer">
          {user ? (
            <>
              <div className="user-pill">
                <div className="user-name">{user.name}</div>
                <span className={`badge ${user.role === 'Admin' ? 'ai' : 'tpl'}`} style={{ marginLeft: 0 }}>
                  {user.role}
                </span>
              </div>
              <button type="button" className="btn small" onClick={logout} style={{ width: '100%' }}>
                <LogOut size={14} style={{ verticalAlign: '-2px', marginRight: 5 }} aria-hidden="true" />
                Sign out
              </button>
            </>
          ) : (
            <Link to="/login" className="btn small primary" style={{ width: '100%', textAlign: 'center' }}>
              <LogIn size={14} style={{ verticalAlign: '-2px', marginRight: 5 }} aria-hidden="true" />
              Sign in
            </Link>
          )}
        </div>
      </header>
      <main id="main" className="main">
        <Outlet />
      </main>
    </div>
  );
}
