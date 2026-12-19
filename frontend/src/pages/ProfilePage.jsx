import { useEffect, useState } from 'react';
import { getProfile, getWallet, updateProfile } from '../services/platformService';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

export default function ProfilePage() {
  const { user } = useAuth();
  const { preference, setPreference } = useTheme();
  const [name, setName] = useState(user?.name || '');
  const [profile, setProfile] = useState(null);
  const [wallet, setWallet] = useState(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    getProfile()
      .then((p) => {
        setProfile(p);
        setName(p.name || '');
      })
      .catch((err) => setError(err.message));
    getWallet().then((d) => setWallet(d.wallet)).catch(() => {});
  }, []);

  async function onSave(e) {
    e.preventDefault();
    try {
      const updated = await updateProfile(name);
      setProfile((p) => ({ ...p, ...updated }));
      setMessage('Profile saved.');
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="animate-fade-up space-y-5 max-w-xl">
      <p className="page-kicker">Account</p>
      <h1 className="font-[family-name:var(--font-display)] text-4xl">Profile & Settings</h1>
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      {message ? <p className="text-sm text-[var(--success)]">{message}</p> : null}
      <form onSubmit={onSave} className="rounded-2xl border border-[var(--borderline)] bg-[var(--surface)] p-5 space-y-3">
        <label className="block text-sm">
          Name
          <input className="mt-1 w-full rounded-xl border border-[var(--borderline)] px-3 py-2" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <p className="text-sm text-[var(--muted)]">{profile?.email}</p>
        <p className="text-sm">Current plan: {wallet?.plan?.name || 'Free'}</p>
        <p className="text-sm">Credits left: {wallet?.available ?? profile?.creditWallet?.balance ?? '—'}</p>
        <p className="text-sm text-[var(--muted)]">Credits used: {wallet?.lifetimeConsumed ?? '—'}</p>
        <label className="block text-sm">
          Appearance
          <select
            className="mt-1 w-full rounded-xl border border-[var(--borderline)] bg-[var(--canvas)] px-3 py-2"
            value={preference}
            onChange={(e) => setPreference(e.target.value)}
          >
            <option value="system">System</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </label>
        <button type="submit" className="rounded-full bg-[var(--forest)] text-white px-4 py-2 text-sm">Save</button>
      </form>
    </div>
  );
}
