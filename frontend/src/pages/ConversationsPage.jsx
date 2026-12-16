import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { listConversations } from '../services/platformService';

export default function ConversationsPage() {
  const [rows, setRows] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    listConversations().then(setRows).catch((err) => setError(err.message));
  }, []);

  return (
    <div className="animate-fade-up space-y-5">
      <p className="page-kicker">Library</p>
      <h1 className="font-[family-name:var(--font-display)] text-4xl">Conversation History</h1>
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      <ul className="rounded-2xl border border-[var(--borderline)] bg-[var(--surface)] divide-y">
        {rows.map((c) => (
          <li key={c.id}>
            <Link to={`/?c=${c.id}`} className="block px-4 py-3 hover:bg-[var(--recessed)]">
              <div className="font-medium">{c.title}</div>
              <div className="text-xs text-[var(--muted)]">{new Date(c.updatedAt).toLocaleString()}</div>
            </Link>
          </li>
        ))}
      </ul>
      {!rows.length && !error ? <p className="text-sm text-[var(--muted)]">No conversations yet.</p> : null}
    </div>
  );
}
