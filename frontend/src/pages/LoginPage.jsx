import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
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
      await login({ email, password });
      navigate('/');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen grid place-items-center px-[var(--page-gutter)] py-8 bg-[var(--canvas)]">
      <form
        onSubmit={onSubmit}
        className="w-full max-w-md animate-fade-up rounded-2xl border border-[var(--borderline)] bg-[var(--surface)] p-6 sm:p-8 shadow-sm"
      >
        <div className="flex items-center gap-2.5 mb-5">
          <div className="w-8 h-8 rounded-lg bg-[var(--forest)] text-white flex items-center justify-center">
            <Sparkles className="w-4 h-4" aria-hidden />
          </div>
          <span className="font-[family-name:var(--font-display)] text-2xl tracking-tight leading-none">
            AdCraft AI
          </span>
        </div>
        <h1 className="font-[family-name:var(--font-display)] text-4xl mb-2 text-[var(--ink)]">
          Welcome back
        </h1>
        <p className="text-sm text-[var(--muted)] mb-6">
          Sign in to generate product images and videos.
        </p>
        {error && (
          <p className="mb-4 rounded-xl bg-red-50 text-[var(--danger)] px-3 py-2 text-sm">{error}</p>
        )}
        <label className="block text-xs font-semibold text-[var(--ink)] mb-4">
          Email
          <input
            className="mt-1.5 w-full rounded-xl border border-[var(--borderline)] bg-[var(--canvas)] px-3 py-2.5 text-sm font-normal focus:outline-none focus:border-[var(--forest)]"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </label>
        <label className="block text-xs font-semibold text-[var(--ink)] mb-6">
          Password
          <input
            className="mt-1.5 w-full rounded-xl border border-[var(--borderline)] bg-[var(--canvas)] px-3 py-2.5 text-sm font-normal focus:outline-none focus:border-[var(--forest)]"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </label>
        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-xl bg-[var(--forest)] hover:bg-[var(--forest-hover)] text-white py-3 text-sm font-semibold disabled:opacity-60 transition-colors"
        >
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
        <p className="mt-4 text-sm text-[var(--muted)] text-center">
          New here?{' '}
          <Link className="text-[var(--forest)] font-semibold" to="/register">
            Create an account
          </Link>
        </p>
      </form>
    </div>
  );
}
