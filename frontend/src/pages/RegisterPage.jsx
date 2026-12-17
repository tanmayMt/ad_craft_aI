import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import PasswordInput from '../components/PasswordInput';
import ThemeToggle from '../components/ThemeToggle';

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
    <div className="min-h-screen grid place-items-center px-[var(--page-gutter)] py-8 bg-[var(--canvas)]">
      <form
        onSubmit={onSubmit}
        className="w-full max-w-md animate-fade-up rounded-2xl border border-[var(--borderline)] bg-[var(--surface)] p-6 sm:p-8 shadow-sm"
      >
        <div className="flex items-center justify-between gap-2.5 mb-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--borderline)] bg-[var(--recessed)]">
              <Sparkles className="w-4 h-4" aria-hidden />
            </div>
            <span className="text-sm font-semibold tracking-tight">AdCraft AI</span>
          </div>
          <ThemeToggle />
        </div>
        <h1 className="text-3xl font-semibold tracking-tight mb-2 text-[var(--ink)]">
          Create account
        </h1>
        <p className="text-sm text-[var(--muted)] mb-6">
          Start crafting product creatives with AI.
        </p>
        {error && (
          <p className="alert-banner mb-4" role="alert">{error}</p>
        )}
        <label className="block text-xs font-semibold text-[var(--ink)] mb-4">
          Name
          <input
            className="mt-1.5 w-full rounded-xl border border-[var(--borderline)] bg-[var(--canvas)] px-3 py-2.5 text-sm font-normal focus:outline-none focus:border-[var(--forest)]"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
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
        <PasswordInput
          className="mb-6"
          label="Password"
          autoComplete="new-password"
          minLength={8}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-xl bg-[var(--forest)] hover:bg-[var(--forest-hover)] text-white py-3 text-sm font-semibold disabled:opacity-60 transition-colors"
        >
          {busy ? 'Creating…' : 'Create account'}
        </button>
        <p className="mt-4 text-sm text-[var(--muted)] text-center">
          Already have an account?{' '}
          <Link className="text-[var(--forest)] font-semibold" to="/login">
            Sign in
          </Link>
        </p>
      </form>
    </div>
  );
}
