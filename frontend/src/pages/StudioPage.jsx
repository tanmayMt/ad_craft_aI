import { useEffect, useId, useMemo, useState } from 'react';
import {
  createGeneration,
  estimatePromoVideo,
  getProviderMeta,
  getUsage,
} from '../services/generationService';
import { useJobPolling } from '../hooks/useJobPolling';
import JobResult from '../components/JobResult';

const LEGACY_DURATIONS = [5, 10, 15, 20, 29];
const SEEDANCE_PRESETS = [4, 5, 8, 10, 15, 20, 25, 29, 30];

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
    if (type === 'video' && providerMeta && !providerMeta.freeOnlyMode) {
      const paidOk =
        providerMeta.videoProvider === 'fal'
          ? providerMeta.paid?.fal
          : providerMeta.paid?.replicate ?? providerMeta.paidAuthorized;
      if (paidOk === false) {
        setError(
          'Paid generation is not authorized. An admin must enable paid usage for the active provider in Admin → AI Providers (or turn on Free Only Mode for verified free/trial credits).'
        );
        return;
      }
    }
    if (
      type === 'video' &&
      videoSource === 'text_to_video' &&
      providerMeta?.video?.textToVideo === false
    ) {
      setError('The active video model does not support text-to-video. Switch to image-to-video or change models in Admin.');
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
      });
      setActiveJobId(created.id);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const durationChips = seedance
    ? SEEDANCE_PRESETS.filter((d) => durations.includes(d))
    : LEGACY_DURATIONS;

  return (
    <div className="grid lg:grid-cols-[1.05fr_0.95fr] gap-8 items-start">
      <section className="animate-fade-up">
        <p className="text-sm uppercase tracking-[0.18em] text-[var(--accent)] mb-2">Studio</p>
        <h1 className="display text-5xl leading-none mb-3">
          Product images &amp; videos, provider-agnostic
        </h1>
        <p className="text-[var(--muted)] max-w-xl mb-6">
          {seedance
            ? 'Upload a product shot or go text-to-video. Seedance 2.5 generates up to 30s with native audio in one request.'
            : 'Upload a product shot, describe the creative, and generate. Promo videos support up to 29s with optional music and voiceover.'}
        </p>

        {providerMeta && (
          <div className="mb-6 rounded-2xl border border-[var(--line)] bg-white/40 px-4 py-3 text-sm text-[var(--muted)] space-y-2">
            <p>
              Active provider:{' '}
              <strong className="text-[var(--ink)]">{providerMeta.activeProvider}</strong>
              <span className="mx-2">·</span>
              Image: {providerMeta.models.image}
              <span className="mx-2">·</span>
              Video: {providerMeta.models.video}
              {providerMeta.freeOnlyMode ? (
                <span className="ml-2 text-[var(--accent)]">· Free Only Mode</span>
              ) : (providerMeta.videoProvider === 'fal'
                  ? providerMeta.paid?.fal === false
                  : providerMeta.paid?.replicate === false ||
                    providerMeta.paidAuthorized === false) ? (
                <span className="ml-2 text-[var(--danger)]">· paid not authorized</span>
              ) : null}
            </p>
            {providerMeta.freeOnlyMode && (
              <p className="text-xs">
                Free Only Mode is on — prepaid fal balances are never spent; Replicate balance is not
                exposed by API so generation is attempted until the provider rejects for billing.
                {(() => {
                  const p =
                    providerMeta.videoProvider === 'fal'
                      ? providerMeta.freeCredits?.fal
                      : providerMeta.freeCredits?.replicate;
                  if (!p) return null;
                  return (
                    <>
                      {' '}
                      Status: <strong className="text-[var(--ink)]">{p.display}</strong>
                    </>
                  );
                })()}
              </p>
            )}
          </div>
        )}

        {usage?.features?.paused && (
          <div className="mb-6 rounded-2xl border border-amber-300 bg-amber-50/80 px-4 py-3 text-sm text-amber-950">
            New generations are paused
            {usage.features.pauseReason ? `: ${usage.features.pauseReason}` : '.'} An administrator
            must restore provider access before new jobs can start.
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
                {t === 'image' ? 'Image edit' : 'Promo video'}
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
              <span className="text-[var(--muted)]">
                {type === 'video' && videoSource === 'text_to_video'
                  ? 'Optional product image (text-to-video selected)'
                  : 'Drop or click to upload product image'}
              </span>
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
                  : seedance
                    ? 'Hero product reveal, slow push-in, soft studio light. Character says: "Meet the new collection." Add soft whoosh SFX and light BGM.'
                    : 'Hero product reveal, slow push-in, soft studio light, end on logo card with tagline'
              }
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              required
            />
          </label>

          {type === 'video' && (
            <div className="space-y-4 rounded-2xl border border-[var(--line)] bg-white/40 p-4">
              <div className="text-sm font-medium">Duration</div>
              <div className="flex flex-wrap gap-2">
                {durationChips.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDurationSec(d)}
                    className={`rounded-full px-3 py-1.5 text-sm border ${
                      durationSec === d
                        ? 'bg-[var(--ink)] text-white border-[var(--ink)]'
                        : 'border-[var(--line)] text-[var(--muted)]'
                    }`}
                  >
                    {d}s
                  </button>
                ))}
              </div>
              {seedance && (
                <label className="block text-sm text-[var(--muted)]">
                  Custom (4–30)
                  <input
                    type="number"
                    min={4}
                    max={30}
                    value={durationSec}
                    onChange={(e) => setDurationSec(Number(e.target.value) || 5)}
                    className="mt-1 w-28 rounded-xl border border-[var(--line)] bg-white/80 px-3 py-2 text-[var(--ink)]"
                  />
                </label>
              )}

              <div className="flex flex-wrap gap-2 text-sm">
                {[
                  ['image_to_video', 'Image → video'],
                  ['text_to_video', 'Text → video'],
                ].map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setVideoSource(val)}
                    className={`rounded-full px-3 py-1.5 border ${
                      videoSource === val
                        ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                        : 'border-[var(--line)] text-[var(--muted)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {seedance && (
                <>
                  <label className="block text-sm">
                    Resolution
                    <select
                      className="mt-1 w-full rounded-xl border border-[var(--line)] bg-white/80 px-3 py-2"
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
                  {videoSource === 'text_to_video' && (
                    <label className="block text-sm">
                      Aspect ratio
                      <select
                        className="mt-1 w-full rounded-xl border border-[var(--line)] bg-white/80 px-3 py-2"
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
                  )}
                  {videoSource === 'image_to_video' && (
                    <p className="text-xs text-[var(--muted)]">
                      Image-to-video uses aspect ratio <strong>adaptive</strong> (Seedance API
                      requirement).
                    </p>
                  )}
                </>
              )}

              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={enableAudio}
                  onChange={(e) => setEnableAudio(e.target.checked)}
                />
                Enable Audio
                {seedance ? ' (native dialogue, SFX & music via prompt)' : ' track'}
              </label>

              {!seedance && (
                <>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={enableMusic}
                      disabled={!enableAudio}
                      onChange={(e) => setEnableMusic(e.target.checked)}
                    />
                    Background music (AI)
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={enableVoiceover}
                      disabled={!enableAudio}
                      onChange={(e) => setEnableVoiceover(e.target.checked)}
                    />
                    AI voiceover
                  </label>
                  {enableAudio && enableVoiceover && (
                    <>
                      <label className="block text-sm">
                        Voice language
                        <select
                          className="mt-1 w-full rounded-xl border border-[var(--line)] bg-white/80 px-3 py-2"
                          value={voiceLanguage}
                          onChange={(e) => setVoiceLanguage(e.target.value)}
                        >
                          <option value="en">English</option>
                          <option value="bn">Bengali</option>
                          <option value="hi">Hindi</option>
                        </select>
                      </label>
                      <label className="block text-sm">
                        Voiceover script (optional)
                        <textarea
                          className="mt-1 w-full min-h-20 rounded-xl border border-[var(--line)] bg-white/80 px-3 py-2"
                          value={voiceScript}
                          onChange={(e) => setVoiceScript(e.target.value)}
                          placeholder="Defaults to your main prompt"
                        />
                      </label>
                    </>
                  )}
                </>
              )}

              {estimate && (
                <div className="text-xs text-[var(--muted)] rounded-xl border border-[var(--line)] px-3 py-2">
                  {estimate.engine === 'seedance' ? (
                    <>
                      Est. <strong>1</strong> provider request · counts as <strong>1</strong>{' '}
                      completed user video · ~${estimate.estimatedCostUsd} estimated (
                      {resolution}, ${estimate.usdPerSecond}/s × {durationSec}s)
                      {estimate.enableAudio ? ' · native audio on' : ' · silent'}
                    </>
                  ) : (
                    <>
                      Est. provider requests: <strong>{estimate.providerRequests}</strong> (
                      {estimate.breakdown?.videoClips} clips
                      {estimate.breakdown?.voiceover ? ' + voiceover' : ''}
                      {estimate.breakdown?.music ? ' + music' : ''}) · counts as{' '}
                      <strong>1</strong> completed user video · ~${estimate.estimatedCostUsd}{' '}
                      estimated
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          {(error || pollError) && (
            <p className="text-sm text-[var(--danger)]">{error || pollError}</p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-full bg-[var(--accent)] hover:bg-[var(--accent-deep)] text-white py-3 font-medium disabled:opacity-60"
          >
            {busy
              ? 'Submitting…'
              : type === 'video'
                ? `Generate ${durationSec}s video`
                : 'Generate image'}
          </button>
        </form>
      </section>

      <section>
        <h2 className="display text-3xl mb-4">Result</h2>
        {job ? (
          <JobResult job={job} />
        ) : (
          <div className="rounded-3xl border border-dashed border-[var(--line)] bg-white/30 p-10 text-[var(--muted)] text-sm">
            Generations appear here with live status, preview, and download. No mock media.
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
