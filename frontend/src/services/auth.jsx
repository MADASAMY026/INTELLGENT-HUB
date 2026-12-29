import { createContext, useContext, useEffect, useState } from 'react';
import { api } from './api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('srd-user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(() => Boolean(localStorage.getItem('srd-token')));

  useEffect(() => {
    const token = localStorage.getItem('srd-token');
    if (!token) {
      setLoading(false);
      return;
    }
    api.me()
      .then((res) => {
        setUser(res.data);
        localStorage.setItem('srd-user', JSON.stringify(res.data));
      })
      .catch(() => {
        localStorage.removeItem('srd-token');
        localStorage.removeItem('srd-user');
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const saveSession = ({ user: u, token }) => {
    localStorage.setItem('srd-token', token);
    localStorage.setItem('srd-user', JSON.stringify(u));
    setUser(u);
  };

  const logout = () => {
    localStorage.removeItem('srd-token');
    localStorage.removeItem('srd-user');
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, saveSession, logout, isAdmin: user?.role === 'Admin' }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
