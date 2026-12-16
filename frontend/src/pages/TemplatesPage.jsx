import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { listTemplates } from '../services/platformService';

export default function TemplatesPage() {
  const [templates, setTemplates] = useState([]);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    listTemplates().then(setTemplates).catch((err) => setError(err.message));
  }, []);

  return (
    <div className="animate-fade-up space-y-5">
      <p className="page-kicker">Create</p>
      <h1 className="font-[family-name:var(--font-display)] text-4xl">Templates</h1>
      <p className="text-sm text-[var(--muted)]">Each template opens the unified chat with a real prompt and the configured capability.</p>
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
        {templates.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() =>
              navigate(`/?capability=${encodeURIComponent(t.capability)}&prompt=${encodeURIComponent(t.prompt)}`)
            }
            className="text-left rounded-2xl border border-[var(--borderline)] bg-[var(--surface)] p-5 space-y-2 hover:bg-[var(--recessed)]"
          >
            <div className="font-semibold">{t.title}</div>
            <div className="text-xs font-mono-ui text-[var(--muted)]">{t.capability}</div>
            <p className="text-sm text-[var(--muted)]">{t.prompt}</p>
          </button>
        ))}
      </div>
    </div>
  );
}
