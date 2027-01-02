import React, { useState } from 'react';
import '../styles/AdminLogin.css';
import { OFFLINE } from '../utils/messages';
import { API_URL } from '../config';

function AdminLogin({ onAdminLogin, notice }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      const response = await fetch(`${API_URL}/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });

      const data = await response.json();

      if (response.ok) {
        onAdminLogin({
          token: data.token,
          adminId: data.adminId,
          email: data.email,
          role: data.role,
          restaurantId: data.restaurantId,
        });
      } else {
        setError(data.error || 'Login failed');
      }
    } catch (err) {
      setError(OFFLINE);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="admin-login-container">
      <div className="admin-login-card">
        <div className="admin-badge">Restaurant Admin</div>
        <h2>Admin Portal</h2>
        <p className="subtitle">Manage your restaurant's wine menu</p>

        {notice && !error && <div className="admin-login-notice" role="alert">{notice}</div>}
        {error && <div className="error-message">{error}</div>}

        <form onSubmit={handleLogin}>
          <input
            type="email"
            placeholder="Email address"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <input
            type="password"
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <button type="submit" disabled={loading}>
            {loading ? 'Logging in...' : 'Log In'}
          </button>
        </form>
      </div>
    </div>
  );
}

export default AdminLogin;
