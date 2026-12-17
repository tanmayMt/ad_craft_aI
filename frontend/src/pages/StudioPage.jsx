import { useEffect, useId, useMemo, useState } from 'react';
import {
  Film,
  Upload,
  AlertTriangle,
  CirclePlay,
  RefreshCw,
  ExternalLink,
} from 'lucide-react';
import {
  createGeneration,
  estimatePromoVideo,
  getProviderMeta,
  getUsage,
} from '../services/generationService';
import { useJobPolling } from '../hooks/useJobPolling';
import JobResult from '../components/JobResult';
import { useAuth } from '../context/AuthContext';
import { isAdminRole } from '../utils/adminRole';
import { listChatModels } from '../services/platformService';

const LEGACY_DURATIONS = [5, 10, 15, 20, 29];
const SEEDANCE_PRESETS = [4, 5, 8, 10, 15, 20, 25, 29, 30];

const PROMPT_PRESETS = [
  {
    label: 'Studio Reveal',
    value:
      'Hero product reveal, slow push-in, soft studio light, end on logo card with tagline',
  },
  {
    label: 'Macro Pan',
    value:
      'Macro tabletop pan across brushed aluminum texture, warm morning rim light',
  },
];

function shortModel(id) {
  if (!id) return '—';
  const parts = String(id).split('/');
  return parts[parts.length - 1] || id;
}

export default function StudioPage() {
  const { user } = useAuth();
  const admin = isAdminRole(user?.role);
  const fileInputId = useId();
  const [type, setType] = useState('video');
  const [prompt, setPrompt] = useState('');
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [activeJobId, setActiveJobId] = useState(null);
  const [providerMeta, setProviderMeta] = useState(null);
  const [usage, setUsage] = useState(null);

  const [durationSec, setDurationSec] = useState(10);
  const [videoSource, setVideoSource] = useState('image_to_video');
  const [enableAudio, setEnableAudio] = useState(true);
  const [enableMusic, setEnableMusic] = useState(false);
  const [enableVoiceover, setEnableVoiceover] = useState(false);
  const [voiceLanguage, setVoiceLanguage] = useState('en');
  const [voiceScript, setVoiceScript] = useState('');
  const [resolution, setResolution] = useState('720p');
  const [videoAspectRatio, setVideoAspectRatio] = useState('16:9');
  const [estimate, setEstimate] = useState(null);
  const [adminModels, setAdminModels] = useState([]);
  const [adminProvider, setAdminProvider] = useState('');
  const [adminModelId, setAdminModelId] = useState('');

  const { job, error: pollError } = useJobPolling(activeJobId);

  const seedance = Boolean(providerMeta?.video?.singleRequest);
  const durations = useMemo(() => {
    if (seedance) return providerMeta?.video?.allowedDurations || SEEDANCE_PRESETS;
    return LEGACY_DURATIONS;
  }, [seedance, providerMeta]);

  useEffect(() => {
    getProviderMeta().then(setProviderMeta).catch(() => {});
    getUsage().then(setUsage).catch(() => {});
  }, [job?.status]);

  useEffect(() => {
    if (!admin) return undefined;
    let cancelled = false;
    const capability = type === 'video'
      ? (videoSource === 'text_to_video' ? 'text_to_video' : 'image_to_video')
      : 'image_edit';
    listChatModels({ capability })
      .then((data) => {
        if (cancelled) return;
        const next = data.models || [];
        setAdminModels(next);
        setAdminModelId((current) => {
          if (current && next.some((m) => m.modelId === current)) return current;
          return data.modelId || next[0]?.modelId || '';
        });
        setAdminProvider((current) => current || next.find((m) => m.modelId === (data.modelId || next[0]?.modelId))?.provider || '');
      })
      .catch(() => {
        if (!cancelled) setAdminModels([]);
      });
    return () => {
      cancelled = true;
    };
  }, [admin, type, videoSource]);

  useEffect(() => {
    if (!file) {
      setPreview('');
      return undefined;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    if (type !== 'video') {
      setEstimate(null);
      return undefined;
    }
    let cancelled = false;
    estimatePromoVideo({
      durationSec,
      enableAudio,
      enableVoiceover: !seedance && enableAudio && enableVoiceover,
      enableMusic: !seedance && enableAudio && enableMusic,
      resolution,
      videoMode: seedance ? 'seedance' : 'promo',
    })
      .then((data) => {
        if (!cancelled) setEstimate(data.estimate);
      })
      .catch(() => {
        if (!cancelled) setEstimate(null);
      });
    return () => {
      cancelled = true;
    };
  }, [type, durationSec, enableAudio, enableVoiceover, enableMusic, resolution, seedance]);

  async function refreshMeta() {
    try {
      const [meta, u] = await Promise.all([getProviderMeta(), getUsage()]);
      setProviderMeta(meta);
      setUsage(u);
    } catch {
      /* ignore */
    }
  }

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    if (type === 'image' || videoSource === 'image_to_video') {
      if (!file) {
        setError('Upload a product image first.');
        return;
      }
    }
    if (!prompt.trim()) {
      setError('Enter a prompt describing the edit or motion.');
      return;
    }
    if (
      type === 'video' &&
      videoSource === 'text_to_video' &&
      providerMeta?.video?.textToVideo === false
    ) {
      setError(
        'The active video model does not support text-to-video. Switch to image-to-video or change models in Admin.'
      );
      return;
    }

    setBusy(true);
    try {
      const created = await createGeneration({
        type,
        prompt: prompt.trim(),
        file: file || undefined,
        clientRequestId: crypto.randomUUID(),
        ...(type === 'video'
          ? seedance
            ? {
                videoMode: 'seedance',
                durationSec,
                videoSource,
                enableAudio,
                resolution,
                videoAspectRatio:
                  videoSource === 'image_to_video' ? 'adaptive' : videoAspectRatio,
              }
            : {
                videoMode: 'promo',
                durationSec,
                videoSource,
                enableAudio,
                enableMusic,
                enableVoiceover,
                voiceLanguage,
                voiceScript: voiceScript.trim() || prompt.trim(),
              }
          : {}),
        ...(admin && adminModelId
          ? { provider: adminProvider || undefined, modelId: adminModelId }
          : {}),
      });
      setActiveJobId(created.id);
    } catch (err) {
      setError(err.message);
      await refreshMeta();
    } finally {
      setBusy(false);
    }
  }

  const durationChips = seedance
    ? SEEDANCE_PRESETS.filter((d) => durations.includes(d))
    : LEGACY_DURATIONS;

  const imagePct = usage
    ? Math.min(100, (usage.daily.images / Math.max(1, usage.daily.imageLimit)) * 100)
    : 0;
  const videoPct = usage
    ? Math.min(100, (usage.daily.videos / Math.max(1, usage.daily.videoLimit)) * 100)
    : 0;

  const paused = Boolean(usage?.features?.paused);
  const paidOn = Boolean(
    providerMeta?.paidGenerationAuthorized || providerMeta?.paidAuthorized
  );
  const activeProvider =
    type === 'video'
      ? providerMeta?.videoProvider || providerMeta?.activeProvider
      : providerMeta?.imageProvider || providerMeta?.activeProvider;

  const resultStatus = paused
    ? 'Paused'
    : job?.status === 'queued' || job?.status === 'processing'
      ? type === 'video'
        ? 'Generating video...'
        : 'Generating image...'
      : job?.status === 'succeeded'
        ? 'Ready'
        : job?.status === 'canceled'
          ? 'Stopped'
          : job?.status === 'failed'
            ? 'Failed'
            : 'Idle';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 lg:gap-7 xl:gap-8 items-start animate-fade-up w-full min-w-0">
      {/* Left column */}
      <div className="lg:col-span-7 flex flex-col gap-4 sm:gap-5 min-w-0">
        <section className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono-ui text-xs font-semibold uppercase tracking-widest text-[var(--forest)]">
              Studio
            </span>
            <span className="text-[var(--borderline)]">•</span>
            <span className="font-mono-ui text-xs text-[var(--muted)]">
              Multi-Model Creative Pipeline
            </span>
          </div>
          <h1 className="font-[family-name:var(--font-display)] text-3xl sm:text-4xl lg:text-5xl text-[var(--ink)] leading-tight tracking-tight text-balance">
            Product images &amp; videos, provider-agnostic
          </h1>
          <p className="text-sm text-[var(--muted)] leading-relaxed max-w-3xl">
            {seedance
              ? 'Upload a product shot or go text-to-video. Seedance generates up to 30s with native audio in one request.'
              : 'Upload a product shot, describe the creative, and generate. Promo videos support up to 29s with optional music and voiceover.'}
          </p>
        </section>

        {providerMeta && (
          <div className="bg-[var(--surface)] border border-[var(--borderline)] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
              <span className="inline-flex items-center gap-1.5 font-mono-ui font-semibold text-[var(--ink)]">
                <span className="w-2 h-2 rounded-full bg-[var(--forest)]" />
                {activeProvider || '—'}
              </span>
              <span className="text-[var(--borderline)]">|</span>
              <span className="font-mono-ui">
                Image:{' '}
                <strong className="font-semibold text-[var(--ink)]">
                  {shortModel(providerMeta.models?.image)}
                </strong>
              </span>
              <span className="text-[var(--borderline)]">•</span>
              <span className="font-mono-ui">
                Video:{' '}
                <strong className="font-semibold text-[var(--ink)]">
                  {shortModel(providerMeta.models?.video)}
                </strong>
              </span>
            </div>
            <span className="px-2 py-0.5 rounded bg-[var(--recessed)] text-[var(--muted)] font-mono-ui text-xs border border-[var(--borderline)]">
              {paidOn ? 'paid allowed' : 'free/trial only'}
            </span>
          </div>
        )}

        {paused && (
          <div
            role="alert"
            className="bg-[var(--amber-bg)] border border-[var(--amber-border)] rounded-xl p-4 flex items-start gap-3"
          >
            <AlertTriangle
              className="w-5 h-5 text-[var(--amber-ink)] shrink-0 mt-0.5"
              aria-hidden
            />
            <div className="flex-1 flex flex-col gap-2 min-w-0">
              <p className="text-xs text-[var(--amber-ink)] leading-relaxed">
                <strong className="font-semibold">New generations are paused:</strong>{' '}
                {usage?.features?.pauseReason ||
                  'Provider access must be restored by an administrator before new jobs can start.'}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href="https://replicate.com/account/billing"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[var(--amber-ink)] text-white text-xs font-semibold hover:opacity-90 transition-opacity"
                >
                  Top up provider billing
                  <ExternalLink className="w-3 h-3" aria-hidden />
                </a>
                <button
                  type="button"
                  onClick={refreshMeta}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-[var(--amber-border)] bg-[var(--recessed)] text-[var(--amber-ink)] text-xs font-semibold hover:bg-[var(--recessed)] transition-colors"
                >
                  <RefreshCw className="w-3 h-3" aria-hidden />
                  Retry connection
                </button>
              </div>
            </div>
          </div>
        )}

        {usage && (
          <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-3 sm:gap-4">
            <QuotaCard
              label="Images Today"
              value={`${usage.daily.images} / ${usage.daily.imageLimit.toLocaleString()}`}
              pct={imagePct}
            />
            <QuotaCard
              label="Videos Today"
              value={`${usage.daily.videos} / ${usage.daily.videoLimit.toLocaleString()}`}
              pct={videoPct}
            />
          </div>
        )}

        <form
          onSubmit={onSubmit}
          aria-label="Creative composer"
          className="bg-[var(--surface)] border border-[var(--borderline)] rounded-2xl p-4 sm:p-5 lg:p-6 flex flex-col gap-4 sm:gap-5 shadow-sm min-w-0"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4 pb-3 sm:pb-4 border-b border-[var(--borderline)]">
            <div
              className="inline-flex items-center p-1 rounded-full bg-[var(--recessed)] border border-[var(--borderline)] gap-1 max-w-full overflow-x-auto"
              role="tablist"
            >
              {[
                ['image', 'Image edit'],
                ['video', 'Promo video'],
              ].map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  role="tab"
                  aria-selected={type === val}
                  onClick={() => setType(val)}
                  className={`px-3 sm:px-4 py-1.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap ${
                    type === val
                      ? 'bg-[var(--ink)] text-white'
                      : 'text-[var(--muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <span className="font-mono-ui text-xs text-[var(--muted)]">
              {seedance ? 'Max 30s' : 'Max 29s'} • 16:9 / 9:16
            </span>
          </div>

          {admin ? (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="text-xs font-semibold text-[var(--muted)]">
                Provider
                <select
                  className="field-control mt-1"
                  value={adminProvider}
                  onChange={(e) => {
                    const next = e.target.value;
                    setAdminProvider(next);
                    const match = adminModels.find((m) => m.provider === next);
                    if (match) setAdminModelId(match.modelId);
                  }}
                >
                  <option value="">Routed provider</option>
                  {[...new Set(adminModels.map((m) => m.provider))].map((name) => (
                    <option key={name} value={name}>{name}</option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-semibold text-[var(--muted)]">
                Model
                <select
                  className="field-control mt-1"
                  value={adminModelId}
                  onChange={(e) => {
                    const match = adminModels.find((m) => m.modelId === e.target.value);
                    setAdminModelId(e.target.value);
                    if (match?.provider) setAdminProvider(match.provider);
                  }}
                >
                  {(adminProvider ? adminModels.filter((m) => m.provider === adminProvider) : adminModels).map((m) => (
                    <option key={`${m.provider}:${m.modelId}`} value={m.modelId}>
                      {m.provider} · {m.displayName}
                    </option>
                  ))}
                </select>
              </label>
              <p className="sm:col-span-2 text-xs text-[var(--muted)]">
                Admin studio skips the user credit wallet. Provider billing, paid generation authorization, and spending limits still apply.
              </p>
            </div>
          ) : null}

          <div className="flex flex-col gap-2">
            <label htmlFor={fileInputId} className="text-xs font-semibold text-[var(--ink)]">
              Source Product Asset
            </label>
            <label
              htmlFor={fileInputId}
              className="w-full cursor-pointer rounded-xl border border-dashed border-[color-mix(in_srgb,var(--muted)_40%,transparent)] bg-[color-mix(in_srgb,var(--recessed)_70%,transparent)] hover:bg-[var(--recessed)] px-4 sm:px-6 py-5 sm:py-7 flex flex-col items-center justify-center gap-2 transition-colors text-center min-w-0"
            >
              {preview ? (
                <img
                  src={preview}
                  alt="Product preview"
                  className="mx-auto max-h-44 rounded-xl border border-[var(--borderline)]"
                />
              ) : (
                <>
                  <div className="w-10 h-10 rounded-full bg-[var(--surface)] border border-[var(--borderline)] flex items-center justify-center text-[var(--ink)]">
                    <Upload className="w-5 h-5" aria-hidden />
                  </div>
                  <div className="text-sm font-medium text-[var(--ink)]">
                    {type === 'video' && videoSource === 'text_to_video'
                      ? 'Optional product image (text-to-video selected)'
                      : 'Drop or click to upload product image'}
                  </div>
                  <div className="text-xs font-mono-ui text-[var(--muted)]">
                    PNG, JPG, WEBP • Transparent or studio background recommended
                  </div>
                </>
              )}
              <input
                id={fileInputId}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
              />
            </label>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="creativePrompt"
                className="text-xs font-semibold text-[var(--ink)]"
              >
                Creative Prompt
              </label>
              <div className="flex items-center gap-1.5">
                {PROMPT_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => setPrompt(p.value)}
                    className="px-2.5 py-0.5 rounded-full bg-[var(--recessed)] hover:bg-[var(--borderline)] text-xs text-[var(--muted)] hover:text-[var(--ink)] transition-colors"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
            <textarea
              id="creativePrompt"
              rows={3}
              className="w-full rounded-xl border border-[var(--borderline)] bg-[color-mix(in_srgb,var(--canvas)_50%,transparent)] px-4 py-3 text-sm text-[var(--ink)] placeholder:text-[color-mix(in_srgb,var(--muted)_70%,transparent)] focus:outline-none focus:border-[var(--forest)] focus-visible:ring-2 focus-visible:ring-[var(--forest)]"
              placeholder={
                type === 'image'
                  ? 'Place the sneaker on a sunlit marble counter, soft shadows, magazine lighting'
                  : seedance
                    ? 'Hero product reveal, slow push-in, soft studio light. Character says: "Meet the new collection."'
                    : 'Hero product reveal, slow push-in, soft studio light, end on logo card with tagline'
              }
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              required
            />
          </div>

          {type === 'video' && (
            <div className="bg-[color-mix(in_srgb,var(--canvas)_60%,transparent)] border border-[var(--borderline)] rounded-xl p-3 sm:p-4 flex flex-col gap-4 min-w-0">
              <div className="flex flex-col lg:flex-row lg:flex-wrap lg:items-start justify-between gap-4">
                <div className="flex flex-col gap-1.5 min-w-0">
                  <span className="text-xs font-semibold text-[var(--ink)]">Duration</span>
                  <div
                    className="flex flex-wrap items-center gap-1.5"
                    role="radiogroup"
                    aria-label="Video duration"
                  >
                    {durationChips.map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setDurationSec(d)}
                        className={`px-3 py-1 rounded-full text-xs font-mono-ui font-medium transition-colors ${
                          durationSec === d
                            ? 'bg-[var(--ink)] text-white'
                            : 'border border-[var(--borderline)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)]'
                        }`}
                      >
                        {d}s
                      </button>
                    ))}
                  </div>
                  {seedance && (
                    <label className="mt-1 text-xs text-[var(--muted)]">
                      Custom (4–30)
                      <input
                        type="number"
                        min={4}
                        max={30}
                        value={durationSec}
                        onChange={(e) => setDurationSec(Number(e.target.value) || 5)}
                        className="ml-2 w-20 rounded-lg border border-[var(--borderline)] bg-[var(--surface)] px-2 py-1 text-[var(--ink)]"
                      />
                    </label>
                  )}
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-semibold text-[var(--ink)]">Pipeline</span>
                  <div className="flex items-center gap-1.5">
                    {[
                      ['image_to_video', 'Image → video'],
                      ['text_to_video', 'Text → video'],
                    ].map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setVideoSource(val)}
                        className={`px-3.5 py-1 rounded-full text-xs font-semibold transition-colors ${
                          videoSource === val
                            ? 'bg-[var(--forest)] text-white'
                            : 'border border-[var(--borderline)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {seedance && (
                <div className="grid sm:grid-cols-2 gap-3 pt-3 border-t border-[var(--borderline)]">
                  <label className="block text-xs font-semibold text-[var(--ink)]">
                    Resolution
                    <select
                      className="mt-1.5 w-full rounded-xl border border-[var(--borderline)] bg-[var(--surface)] px-3 py-2 text-sm font-normal"
                      value={resolution}
                      onChange={(e) => setResolution(e.target.value)}
                    >
                      {(providerMeta?.video?.resolutions || ['480p', '720p', '4k']).map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </label>
                  {videoSource === 'text_to_video' ? (
                    <label className="block text-xs font-semibold text-[var(--ink)]">
                      Aspect ratio
                      <select
                        className="mt-1.5 w-full rounded-xl border border-[var(--borderline)] bg-[var(--surface)] px-3 py-2 text-sm font-normal"
                        value={videoAspectRatio}
                        onChange={(e) => setVideoAspectRatio(e.target.value)}
                      >
                        {(providerMeta?.video?.aspectRatios || ['16:9']).map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <p className="text-xs text-[var(--muted)] self-end pb-2">
                      Image-to-video uses aspect ratio <strong>adaptive</strong>.
                    </p>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-5 pt-3 border-t border-[var(--borderline)]">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--ink)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={enableAudio}
                    onChange={(e) => setEnableAudio(e.target.checked)}
                    className="rounded border-[var(--borderline)] text-[var(--forest)] focus:ring-[var(--forest)]"
                  />
                  Enable Audio{seedance ? ' (native)' : ' track'}
                </label>
                {!seedance && (
                  <>
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--muted)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={enableMusic}
                        disabled={!enableAudio}
                        onChange={(e) => setEnableMusic(e.target.checked)}
                        className="rounded border-[var(--borderline)] text-[var(--forest)] focus:ring-[var(--forest)]"
                      />
                      Background music (AI)
                    </label>
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--muted)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={enableVoiceover}
                        disabled={!enableAudio}
                        onChange={(e) => setEnableVoiceover(e.target.checked)}
                        className="rounded border-[var(--borderline)] text-[var(--forest)] focus:ring-[var(--forest)]"
                      />
                      AI voiceover
                    </label>
                  </>
                )}
              </div>

              {!seedance && enableAudio && enableVoiceover && (
                <div className="grid sm:grid-cols-2 gap-3">
                  <label className="block text-xs font-semibold text-[var(--ink)]">
                    Voice language
                    <select
                      className="mt-1.5 w-full rounded-xl border border-[var(--borderline)] bg-[var(--surface)] px-3 py-2 text-sm font-normal"
                      value={voiceLanguage}
                      onChange={(e) => setVoiceLanguage(e.target.value)}
                    >
                      <option value="en">English</option>
                      <option value="bn">Bengali</option>
                      <option value="hi">Hindi</option>
                    </select>
                  </label>
                  <label className="block text-xs font-semibold text-[var(--ink)] sm:col-span-2">
                    Voiceover script (optional)
                    <textarea
                      className="mt-1.5 w-full min-h-16 rounded-xl border border-[var(--borderline)] bg-[var(--surface)] px-3 py-2 text-sm font-normal"
                      value={voiceScript}
                      onChange={(e) => setVoiceScript(e.target.value)}
                      placeholder="Defaults to your main prompt"
                    />
                  </label>
                </div>
              )}

              {estimate && (
                <div className="rounded-lg bg-[var(--surface)] border border-[var(--borderline)] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
                  <span className="font-mono-ui text-xs text-[var(--muted)]">
                    {estimate.engine === 'seedance' ? (
                      <>
                        Est. provider requests: <strong className="text-[var(--ink)]">1</strong> •
                        counts as <strong className="text-[var(--ink)]">1</strong> completed user
                        video
                      </>
                    ) : (
                      <>
                        Est. provider requests:{' '}
                        <strong className="text-[var(--ink)]">
                          {estimate.providerRequests} ({estimate.breakdown?.videoClips} clips
                          {estimate.breakdown?.voiceover ? ' + voiceover' : ''}
                          {estimate.breakdown?.music ? ' + music' : ''})
                        </strong>{' '}
                        • counts as <strong className="text-[var(--ink)]">1</strong> completed user
                        video
                      </>
                    )}
                  </span>
                  <span className="font-mono-ui text-xs font-semibold text-[var(--forest)] shrink-0">
                    ~${estimate.estimatedCostUsd} estimated
                  </span>
                </div>
              )}
            </div>
          )}

          {(error || pollError) && (
            <p className="text-sm text-[var(--danger)]">{error || pollError}</p>
          )}

          <button
            type="submit"
            disabled={busy || paused}
            className="w-full py-3 px-6 rounded-xl bg-[var(--forest)] hover:bg-[var(--forest-hover)] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)] disabled:opacity-60"
          >
            {type === 'video' ? (
              <Film className="w-4 h-4" aria-hidden />
            ) : (
              <Upload className="w-4 h-4" aria-hidden />
            )}
            <span>
              {busy
                ? type === 'video'
                  ? 'Generating video...'
                  : 'Generating image...'
                : type === 'video'
                  ? `Generate ${durationSec}s video`
                  : 'Generate image'}
            </span>
          </button>
        </form>
      </div>

      {/* Right column — Result */}
      <aside className="lg:col-span-5 flex flex-col gap-4 sm:gap-5 lg:sticky lg:top-4 min-w-0">
        <div className="bg-[var(--surface)] border border-[var(--borderline)] rounded-2xl p-4 sm:p-5 lg:p-6 flex flex-col gap-4 sm:gap-5 shadow-sm min-w-0">
          <header className="flex flex-wrap items-center justify-between pb-3 border-b border-[var(--borderline)] gap-3">
            <h2 className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl text-[var(--ink)] leading-none">
              Result
            </h2>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--recessed)] text-[var(--muted)] font-mono-ui text-xs border border-[var(--borderline)] capitalize">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  paused
                    ? 'bg-[var(--amber-ink)]'
                    : job?.status === 'succeeded'
                      ? 'bg-[var(--forest)]'
                      : job?.status === 'failed'
                        ? 'bg-[var(--danger)]'
                        : 'bg-[var(--muted)]'
                }`}
              />
              {resultStatus}
            </span>
          </header>

          {job ? (
            <JobResult job={job} />
          ) : (
            <>
              <div className="aspect-video w-full rounded-xl border border-dashed border-[color-mix(in_srgb,var(--muted)_35%,transparent)] bg-[var(--canvas)] flex flex-col items-center justify-center p-6 text-center gap-3">
                <div className="w-12 h-12 rounded-full bg-[var(--surface)] border border-[var(--borderline)] flex items-center justify-center text-[var(--muted)]">
                  <CirclePlay className="w-6 h-6" aria-hidden />
                </div>
                <div className="max-w-xs">
                  <p className="text-sm font-medium text-[var(--ink)]">No active render in queue</p>
                  <p className="text-xs text-[var(--muted)] mt-1 leading-relaxed">
                    Generations appear here with live status, preview, and download. No mock media.
                  </p>
                </div>
              </div>

              <div className="flex flex-col gap-2.5 pt-2">
                <div className="text-xs font-mono-ui uppercase tracking-wider text-[var(--muted)]">
                  Execution Stages
                </div>
                <div className="grid grid-cols-1 min-[380px]:grid-cols-3 gap-2">
                  {[
                    ['01', 'Asset Prep'],
                    ['02', 'Clip Synthesis'],
                    ['03', 'Audio Mux'],
                  ].map(([n, label]) => (
                    <div
                      key={n}
                      className="p-3 rounded-xl bg-[var(--canvas)] border border-[var(--borderline)] flex flex-col gap-1 min-w-0"
                    >
                      <span className="font-mono-ui text-xs text-[var(--muted)]">{n}</span>
                      <span className="text-xs font-semibold text-[var(--ink)]">{label}</span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}

function QuotaCard({ label, value, pct }) {
  return (
    <div className="bg-[var(--surface)] border border-[var(--borderline)] rounded-xl p-3.5 sm:p-4 flex flex-col gap-2 min-w-0">
      <div className="flex items-center justify-between gap-2 min-w-0">
        <span className="font-mono-ui text-xs uppercase text-[var(--muted)] truncate">{label}</span>
        <span className="font-mono-ui text-xs font-semibold text-[var(--ink)] tabular-nums shrink-0">
          {value}
        </span>
      </div>
      <div className="w-full h-1.5 rounded-full bg-[var(--recessed)] overflow-hidden">
        <div
          className="bg-[var(--forest)] h-full rounded-full transition-all"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
