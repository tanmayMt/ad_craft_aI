import { useEffect, useId, useState } from 'react';
import {
  createGeneration,
  getProviderMeta,
  getUsage,
} from '../services/generationService';
import { useJobPolling } from '../hooks/useJobPolling';
import JobResult from '../components/JobResult';

export default function StudioPage() {
  const fileInputId = useId();
  const [type, setType] = useState('image');
  const [prompt, setPrompt] = useState('');
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [activeJobId, setActiveJobId] = useState(null);
  const [providerMeta, setProviderMeta] = useState(null);
  const [usage, setUsage] = useState(null);

  const { job, error: pollError } = useJobPolling(activeJobId);

  useEffect(() => {
    getProviderMeta().then(setProviderMeta).catch(() => {});
    getUsage().then(setUsage).catch(() => {});
  }, [job?.status]);

  useEffect(() => {
    if (!file) {
      setPreview('');
      return undefined;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    if (!file) {
      setError('Upload a product image first.');
      return;
    }
    if (!prompt.trim()) {
      setError('Enter a prompt describing the edit or motion.');
      return;
    }

    setBusy(true);
    try {
      const created = await createGeneration({
        type,
        prompt: prompt.trim(),
        file,
        clientRequestId: crypto.randomUUID(),
      });
      setActiveJobId(created.id);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid lg:grid-cols-[1.05fr_0.95fr] gap-8 items-start">
      <section className="animate-fade-up">
        <p className="text-sm uppercase tracking-[0.18em] text-[var(--accent)] mb-2">Studio</p>
        <h1 className="display text-5xl leading-none mb-3">
          Product images &amp; videos, provider-agnostic
        </h1>
        <p className="text-[var(--muted)] max-w-xl mb-6">
          Upload a product shot, describe the creative, and generate. The UI never talks to
          Replicate or fal.ai directly — the backend chooses the active provider.
        </p>

        {providerMeta && (
          <div className="mb-6 rounded-2xl border border-[var(--line)] bg-white/40 px-4 py-3 text-sm text-[var(--muted)]">
            Active provider:{' '}
            <strong className="text-[var(--ink)]">{providerMeta.activeProvider}</strong>
            <span className="mx-2">·</span>
            Image: {providerMeta.models.image}
            <span className="mx-2">·</span>
            Video: {providerMeta.models.video}
          </div>
        )}

        {usage && (
          <div className="mb-6 grid grid-cols-2 gap-3 text-sm">
            <UsageChip
              label="Images today"
              value={`${usage.daily.images}/${usage.daily.imageLimit}`}
            />
            <UsageChip
              label="Videos today"
              value={`${usage.daily.videos}/${usage.daily.videoLimit}`}
            />
          </div>
        )}

        <form onSubmit={onSubmit} className="space-y-5 rounded-3xl border border-[var(--line)] bg-white/50 p-6">
          <div className="flex gap-2">
            {['image', 'video'].map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setType(t)}
                className={`rounded-full px-4 py-2 text-sm font-medium border ${
                  type === t
                    ? 'bg-[var(--ink)] text-white border-[var(--ink)]'
                    : 'border-[var(--line)] text-[var(--muted)] hover:bg-white/70'
                }`}
              >
                {t === 'image' ? 'Image edit' : 'Video'}
              </button>
            ))}
          </div>

          <label
            htmlFor={fileInputId}
            className="block cursor-pointer rounded-2xl border border-dashed border-[var(--line)] bg-[var(--paper-deep)]/40 p-6 text-center hover:bg-[var(--paper-deep)]/70 transition"
          >
            {preview ? (
              <img src={preview} alt="Product preview" className="mx-auto max-h-48 rounded-xl" />
            ) : (
              <span className="text-[var(--muted)]">Drop or click to upload product image</span>
            )}
            <input
              id={fileInputId}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
            />
          </label>

          <label className="block text-sm">
            Prompt
            <textarea
              className="mt-1 w-full min-h-28 rounded-2xl border border-[var(--line)] bg-white/80 px-3 py-2.5"
              placeholder={
                type === 'image'
                  ? 'Place the sneaker on a sunlit marble counter, soft shadows, magazine lighting'
                  : 'Slow camera push-in, subtle product rotation, cinematic lighting'
              }
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              required
            />
          </label>

          {(error || pollError) && (
            <p className="text-sm text-[var(--danger)]">{error || pollError}</p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-full bg-[var(--accent)] hover:bg-[var(--accent-deep)] text-white py-3 font-medium disabled:opacity-60"
          >
            {busy ? 'Submitting…' : `Generate ${type}`}
          </button>
        </form>
      </section>

      <section>
        <h2 className="display text-3xl mb-4">Result</h2>
        {job ? (
          <JobResult job={job} />
        ) : (
          <div className="rounded-3xl border border-dashed border-[var(--line)] bg-white/30 p-10 text-[var(--muted)] text-sm">
            Generations appear here with live status. No placeholder or fake media is ever shown —
            only real provider outputs stored in Cloudinary when available.
          </div>
        )}
      </section>
    </div>
  );
}

function UsageChip({ label, value }) {
  return (
    <div className="rounded-2xl border border-[var(--line)] bg-white/40 px-3 py-2">
      <div className="text-[var(--muted)] text-xs uppercase tracking-wide">{label}</div>
      <div className="font-semibold">{value}</div>
    </div>
  );
}
