import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function RegisterPage() {
  const { user, register } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/" replace />;

  async function onSubmit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await register({ name, email, password });
      navigate('/');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen grid place-items-center px-4">
      <form
        onSubmit={onSubmit}
        className="w-full max-w-md animate-fade-up rounded-3xl border border-[var(--line)] bg-white/55 p-8 shadow-[0_30px_80px_rgba(20,32,27,0.08)]"
      >
        <p className="text-sm uppercase tracking-[0.2em] text-[var(--accent)] mb-2">AdCraft AI</p>
        <h1 className="display text-4xl mb-2">Create account</h1>
        <p className="text-[var(--muted)] mb-6">Start crafting product creatives with AI.</p>
        {error && (
          <p className="mb-4 rounded-xl bg-red-50 text-[var(--danger)] px-3 py-2 text-sm">{error}</p>
        )}
        <label className="block text-sm mb-4">
          Name
          <input
            className="mt-1 w-full rounded-xl border border-[var(--line)] bg-white/80 px-3 py-2.5"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label className="block text-sm mb-4">
          Email
          <input
            className="mt-1 w-full rounded-xl border border-[var(--line)] bg-white/80 px-3 py-2.5"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </label>
        <label className="block text-sm mb-6">
          Password
          <input
            className="mt-1 w-full rounded-xl border border-[var(--line)] bg-white/80 px-3 py-2.5"
            type="password"
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </label>
        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-full bg-[var(--accent)] hover:bg-[var(--accent-deep)] text-white py-3 font-medium disabled:opacity-60"
        >
          {busy ? 'Creating…' : 'Create account'}
        </button>
        <p className="mt-4 text-sm text-[var(--muted)] text-center">
          Already have an account? <Link className="text-[var(--accent)]" to="/login">Sign in</Link>
        </p>
      </form>
    </div>
  );
}
