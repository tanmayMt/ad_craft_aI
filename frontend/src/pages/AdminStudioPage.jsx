import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { isAdminRole } from '../utils/adminRole';
import {
  getCapabilities,
  getWallet,
  listChatModels,
  sendChatMessage,
} from '../services/platformService';
import { listGenerations } from '../services/generationService';
import { useJobPolling } from '../hooks/useJobPolling';
import JobResult from '../components/JobResult';
import ResponseLoader from '../components/ResponseLoader';

const CAPABILITIES = [
  { id: 'chat', label: 'AI Chat' },
  { id: 'reasoning', label: 'Advanced Reasoning' },
  { id: 'code', label: 'Code' },
  { id: 'document', label: 'Document Analysis' },
  { id: 'image_understanding', label: 'Image Understanding' },
  { id: 'image_generation', label: 'Image Generation' },
  { id: 'image_edit', label: 'Image Edit' },
  { id: 'text_to_video', label: 'Text to Video' },
  { id: 'image_to_video', label: 'Image to Video' },
  { id: 'video_audio', label: 'Video with Audio' },
  { id: 'voice', label: 'Voice' },
  { id: 'music', label: 'Music' },
  { id: 'background_removal', label: 'Background Removal' },
  { id: 'upscale', label: 'Upscale' },
];

const PROVIDERS = ['replicate', 'fal', 'gemini', 'runware'];

export default function AdminStudioPage() {
  const { user } = useAuth();
  const [caps, setCaps] = useState([]);
  const [capability, setCapability] = useState('image_generation');
  const [provider, setProvider] = useState('');
  const [models, setModels] = useState([]);
  const [modelId, setModelId] = useState('');
  const [quality, setQuality] = useState('professional');
  const [prompt, setPrompt] = useState('');
  const [file, setFile] = useState(null);
  const [durationSec, setDurationSec] = useState(8);
  const [enableAudio, setEnableAudio] = useState(true);
  const [voiceLanguage, setVoiceLanguage] = useState('en');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [jobId, setJobId] = useState(null);
  const [history, setHistory] = useState([]);
  const [wallet, setWallet] = useState(null);
  const { job, error: pollError } = useJobPolling(jobId);

  const visibleModels = useMemo(
    () => (provider ? models.filter((m) => m.provider === provider) : models),
    [models, provider]
  );
  const selected = visibleModels.find((m) => m.modelId === modelId) || visibleModels[0] || null;
  const routed = caps.find((c) => c.capability === capability);

  useEffect(() => {
    if (!isAdminRole(user?.role)) return;
    getCapabilities().then((d) => setCaps(d.capabilities || [])).catch(() => {});
    getWallet().then((d) => setWallet(d.wallet)).catch(() => {});
    listGenerations({ limit: 12 }).then(setHistory).catch(() => setHistory([]));
  }, [user]);

  useEffect(() => {
    if (!isAdminRole(user?.role)) return undefined;
    let cancelled = false;
    listChatModels({ capability, quality })
      .then((d) => {
        if (cancelled) return;
        const next = d.models || [];
        setModels(next);
        setModelId((current) => (current && next.some((m) => m.modelId === current) ? current : next[0]?.modelId || d.modelId || ''));
        setProvider((current) => current || next.find((m) => m.modelId === (d.modelId || next[0]?.modelId))?.provider || d.provider || '');
      })
      .catch((err) => {
        if (!cancelled) {
          setModels([]);
          setError(err.message || 'Could not load models.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [user, capability, quality]);

  useEffect(() => {
    if (!job) return;
    setHistory((rows) => {
      const rest = rows.filter((row) => row.id !== job.id);
      return [job, ...rest].slice(0, 12);
    });
  }, [job]);

  if (!isAdminRole(user?.role)) return <Navigate to="/" replace />;

  async function onSubmit(e) {
    e.preventDefault();
    if (!prompt.trim() || busy) return;
    setBusy(true);
    setError('');
    setResult(null);
    setJobId(null);
    try {
      const data = await sendChatMessage({
        prompt: prompt.trim(),
        capability,
        quality,
        provider: selected?.provider || provider || undefined,
        modelId: selected?.modelId || modelId || undefined,
        files: file ? [file] : [],
        durationSec,
        enableAudio,
        voiceLanguage,
        resolution: '720p',
        videoAspectRatio: '16:9',
        clientRequestId: `admin-${Date.now()}`,
      });
      if (data.result?.failed) {
        setError(data.result.error || 'Generation failed.');
      } else {
        setResult(data.result || null);
        if (data.result?.jobId) setJobId(data.result.jobId);
      }
      if (data.wallet) setWallet(data.wallet);
      const jobs = await listGenerations({ limit: 12 }).catch(() => null);
      if (jobs) setHistory(jobs);
    } catch (err) {
      setError(err.message || 'Generation failed.');
    } finally {
      setBusy(false);
    }
  }

  const mediaUrl = result?.url || job?.cloudinaryUrls?.[0] || job?.outputUrls?.[0] || '';
  const running = busy || job?.status === 'queued' || job?.status === 'processing';

  return (
    <div className="animate-fade-up space-y-5 sm:space-y-6 w-full min-w-0">
      <section className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <span className="font-mono-ui text-xs font-semibold uppercase tracking-widest text-[var(--forest)]">Admin</span>
          <span className="text-[var(--borderline)]">•</span>
          <span className="font-mono-ui text-xs text-[var(--muted)]">AI Studio</span>
        </div>
        <h1 className="font-[family-name:var(--font-display)] text-3xl sm:text-4xl text-[var(--ink)] leading-tight tracking-tight">
          Admin AI Studio
        </h1>
        <p className="text-sm text-[var(--muted)] max-w-3xl leading-relaxed">
          Generate with every enabled capability. User credits and plans do not apply. Provider billing,
          Allow Paid Generation, spending limits, and rate limits still apply. Failed provider calls are shown as-is.
        </p>
        <div className="flex flex-wrap gap-2 text-sm">
          <Link className="underline" to="/">Open main studio</Link>
          <Link className="underline" to="/admin/history">Generation history</Link>
        </div>
      </section>

      {error || pollError ? (
        <p className="alert-banner" role="alert">{error || pollError}</p>
      ) : null}

      <form onSubmit={onSubmit} className="rounded-2xl border border-[var(--borderline)] bg-[var(--surface)] p-4 sm:p-5 space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="text-xs font-semibold text-[var(--muted)]">
            Capability
            <select className="field-control mt-1" value={capability} onChange={(e) => setCapability(e.target.value)}>
              {CAPABILITIES.map((c) => (
                <option key={c.id} value={c.id}>{c.label}</option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold text-[var(--muted)]">
            Provider
            <select
              className="field-control mt-1"
              value={provider}
              onChange={(e) => {
                setProvider(e.target.value);
                setModelId('');
              }}
            >
              <option value="">All configured providers</option>
              {PROVIDERS.map((name) => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold text-[var(--muted)]">
            Model
            <select
              className="field-control mt-1"
              value={selected ? `${selected.provider}::${selected.modelId}` : ''}
              onChange={(e) => {
                const [nextProvider, nextModel] = e.target.value.split('::');
                setProvider(nextProvider || '');
                setModelId(nextModel || '');
              }}
            >
              {visibleModels.map((m) => (
                <option key={`${m.provider}:${m.modelId}`} value={`${m.provider}::${m.modelId}`}>
                  {m.provider} · {m.displayName}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold text-[var(--muted)]">
            Quality
            <select className="field-control mt-1" value={quality} onChange={(e) => setQuality(e.target.value)}>
              <option value="economy">Economy</option>
              <option value="professional">Professional</option>
              <option value="premium">Premium</option>
            </select>
          </label>
          <label className="text-xs font-semibold text-[var(--muted)]">
            Duration
            <select className="field-control mt-1" value={durationSec} onChange={(e) => setDurationSec(Number(e.target.value))}>
              {[5, 8, 10, 15].map((d) => (
                <option key={d} value={d}>{d}s</option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold text-[var(--muted)]">
            Voice language
            <select className="field-control mt-1" value={voiceLanguage} onChange={(e) => setVoiceLanguage(e.target.value)}>
              <option value="en">English</option>
              <option value="bn">Bengali</option>
              <option value="hi">Hindi</option>
            </select>
          </label>
        </div>

        <label className="flex items-center gap-2 text-sm text-[var(--ink)]">
          <input type="checkbox" checked={enableAudio} onChange={(e) => setEnableAudio(e.target.checked)} />
          Native audio
        </label>

        <label className="block text-xs font-semibold text-[var(--muted)]">
          Prompt
          <textarea
            className="field-control mt-1 min-h-28"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Describe what to generate"
          />
        </label>

        <label className="block text-xs font-semibold text-[var(--muted)]">
          Upload
          <input
            className="mt-1 block w-full text-sm"
            type="file"
            accept="image/*,application/pdf,text/plain"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
          />
        </label>

        <p className="text-xs text-[var(--muted)]">
          {routed ? `Default route: ${routed.provider} / ${routed.modelId}.` : ''}
          {selected ? ` Selected: ${selected.provider} / ${selected.modelId}.` : ' No enabled model is listed for this capability.'}
          {wallet?.adminExempt ? ' Wallet credits are not charged.' : ''}
        </p>

        <button type="submit" disabled={!prompt.trim() || busy} className="send-btn px-4 py-2">
          {busy ? 'Generating…' : 'Generate'}
        </button>
      </form>

      <section className="rounded-2xl border border-[var(--borderline)] bg-[var(--surface)] p-4 sm:p-5 space-y-3">
        <h2 className="text-base font-semibold text-[var(--ink)]">Preview</h2>
        {running ? <ResponseLoader capability={capability} /> : null}
        {result?.text ? <pre className="whitespace-pre-wrap text-sm text-[var(--ink)]">{result.text}</pre> : null}
        {mediaUrl && result?.type === 'image' ? <img src={mediaUrl} alt="Generated result" className="max-h-[28rem] rounded-xl" /> : null}
        {mediaUrl && result?.type === 'video' ? <video src={mediaUrl} controls className="max-h-[28rem] rounded-xl" /> : null}
        {mediaUrl && result?.type === 'audio' ? <audio src={mediaUrl} controls className="w-full" /> : null}
        {job ? <JobResult job={job} adminView /> : null}
        {mediaUrl ? (
          <a className="text-sm underline" href={mediaUrl} download>
            Download
          </a>
        ) : null}
        {!running && !result && !job ? (
          <p className="text-sm text-[var(--muted)]">Results from a real provider appear here. No placeholder media is substituted.</p>
        ) : null}
      </section>

      <section className="rounded-2xl border border-[var(--borderline)] bg-[var(--surface)] p-4 sm:p-5 space-y-3">
        <h2 className="text-base font-semibold text-[var(--ink)]">Your generation history and API cost</h2>
        {!history.length ? (
          <p className="text-sm text-[var(--muted)]">No generation jobs yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-[var(--muted)]">
                <tr>
                  <th className="py-2 pr-3">When</th>
                  <th className="py-2 pr-3">Type</th>
                  <th className="py-2 pr-3">Provider</th>
                  <th className="py-2 pr-3">Model</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2">Est. API cost</th>
                </tr>
              </thead>
              <tbody>
                {history.map((row) => (
                  <tr key={row.id} className="border-t border-[var(--borderline)]">
                    <td className="py-2 pr-3 whitespace-nowrap">{row.createdAt ? new Date(row.createdAt).toLocaleString() : '—'}</td>
                    <td className="py-2 pr-3">{row.type}</td>
                    <td className="py-2 pr-3">{row.provider}</td>
                    <td className="py-2 pr-3">{row.model}</td>
                    <td className="py-2 pr-3">{row.status}</td>
                    <td className="py-2">{row.estimatedCostUsd != null ? `$${Number(row.estimatedCostUsd).toFixed(4)}` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
