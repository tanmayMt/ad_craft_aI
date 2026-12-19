import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { listTemplates } from '../services/platformService';

const CATEGORIES = [
  { id: 'all', label: 'All' },
  { id: 'product-ads', label: 'Product advertisements' },
  { id: 'social', label: 'Social media' },
  { id: 'restaurants', label: 'Restaurants' },
  { id: 'fashion', label: 'Fashion' },
  { id: 'real-estate', label: 'Real estate' },
];

export default function TemplatesPage() {
  const [templates, setTemplates] = useState([]);
  const [category, setCategory] = useState('all');
  const [error, setError] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    listTemplates().then(setTemplates).catch((err) => setError(err.message));
  }, []);

  const visible = useMemo(
    () => (category === 'all' ? templates : templates.filter((t) => t.category === category)),
    [templates, category]
  );

  return (
    <div className="animate-fade-up space-y-5">
      <p className="page-kicker">Create</p>
      <h1 className="font-[family-name:var(--font-display)] text-4xl">Ready-made templates</h1>
      <p className="text-sm text-[var(--muted)] max-w-2xl">
        Choose a business template. It opens the create screen with a ready prompt. You only describe your product or offer.
      </p>
      <div className="flex flex-wrap gap-2">
        {CATEGORIES.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`action-chip ${category === item.id ? 'is-active' : ''}`}
            onClick={() => setCategory(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
        {visible.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() =>
              navigate(`/?capability=${encodeURIComponent(t.capability)}&prompt=${encodeURIComponent(t.prompt)}`)
            }
            className="text-left rounded-2xl border border-[var(--borderline)] bg-[var(--surface)] p-5 space-y-2 hover:bg-[var(--recessed)]"
          >
            <div className="text-xs font-semibold uppercase tracking-wide text-[var(--forest)]">
              {CATEGORIES.find((c) => c.id === t.category)?.label || 'Template'}
            </div>
            <div className="font-semibold">{t.title}</div>
            <p className="text-sm text-[var(--muted)]">{t.prompt}</p>
          </button>
        ))}
      </div>
    </div>
  );
}
