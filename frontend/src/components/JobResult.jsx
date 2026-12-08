import { retryPromoScenes } from '../services/generationService';
import { useState } from 'react';

export default function JobResult({ job }) {
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState('');
  const [localJob, setLocalJob] = useState(null);
  const view = localJob || job;
  if (!view) return null;

  const mediaUrl = view.cloudinaryUrls?.[0] || view.outputUrls?.[0] || null;
  const progress = view.progress;
  const scenes = view.scenes || [];
  const failedScenes = scenes.filter((s) => s.status === 'failed');
  const succeededScenes = scenes.filter(
    (s) => s.status === 'succeeded' && s.outputUrl
  );
  const incompleteScenes = scenes.filter(
    (s) => s.status !== 'succeeded' || !s.outputUrl
  );
  const showRetry =
    view.videoMode === 'promo' &&
    (view.canRetryFailedScenes ||
      (view.status === 'failed' && incompleteScenes.length > 0) ||
      failedScenes.length > 0);
  const isCreditFailure =
    progress?.errorCode === 'INSUFFICIENT_CREDITS' ||
    progress?.stage === 'insufficient_credits' ||
    /insufficient.*credit/i.test(view.error || '');

  async function downloadUrl(url, filename) {
    if (!url) return;
    try {
      const res = await fetch(url);
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objectUrl);
    } catch {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  }

  async function downloadAsset() {
    await downloadUrl(
      mediaUrl,
      view.type === 'video' ? `adcraft-video-${view.id}.mp4` : `adcraft-image-${view.id}.png`
    );
  }

  async function onRetryScenes() {
    setRetrying(true);
    setRetryError('');
    try {
      const next = await retryPromoScenes(view.id);
      setLocalJob(next);
    } catch (err) {
      setRetryError(err.message || 'Retry failed');
    } finally {
      setRetrying(false);
    }
  }

  return (
    <div className="rounded-3xl border border-[var(--line)] bg-white/50 p-5 animate-fade-up">
      <div className="flex flex-wrap items-center gap-2 text-sm mb-3">
        <StatusPill status={view.status} />
        <span className="text-[var(--muted)]">
          via <strong className="text-[var(--ink)]">{view.provider}</strong>
        </span>
        {view.durationSec ? (
          <span className="text-[var(--muted)]">{view.durationSec}s promo</span>
        ) : null}
        <span className="text-[var(--muted)] truncate max-w-full">{view.model}</span>
      </div>

      <p className="text-sm text-[var(--muted)] mb-4">{view.prompt}</p>

      {progress && (
        <div className="mb-4 rounded-2xl border border-[var(--line)] bg-white/60 px-3 py-2 text-sm">
          <div className="flex justify-between gap-2 mb-1">
            <span className="font-medium capitalize">
              {String(progress.stage || '').replace(/_/g, ' ')}
            </span>
            <span>{progress.percent ?? 0}%</span>
          </div>
          <div className="h-2 rounded-full bg-[var(--paper-deep)] overflow-hidden">
            <div
              className="h-full bg-[var(--accent)] transition-all"
              style={{ width: `${Math.min(100, progress.percent || 0)}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-[var(--muted)]">{progress.message}</p>
          {typeof view.providerRequestCount === 'number' && (
            <p className="mt-1 text-xs text-[var(--muted)]">
              Provider requests: {view.providerRequestCount}
              {view.estimatedCostUsd != null ? ` · est. $${view.estimatedCostUsd}` : ''}
            </p>
          )}
          {progress.summary && (
            <p className="mt-1 text-xs text-[var(--muted)]">
              Scenes: {progress.summary.succeeded} ready · {progress.summary.failed} failed
              {progress.summary.pending ? ` · ${progress.summary.pending} pending` : ''}
            </p>
          )}
        </div>
      )}

      {scenes.length > 0 && (
        <div className="mb-4 space-y-3">
          <p className="text-sm font-medium text-[var(--ink)]">Scenes</p>
          <ul className="space-y-3">
            {scenes.map((s) => {
              const url = s.outputUrl;
              const ok = s.status === 'succeeded' && url;
              return (
                <li
                  key={s.index}
                  className="rounded-2xl border border-[var(--line)] bg-white/60 p-3 text-sm"
                >
                  <div className="flex flex-wrap items-center gap-2 mb-2">
                    <span className="font-medium">Scene {s.index + 1}</span>
                    <StatusPill status={s.status} />
                  </div>
                  {s.error ? (
                    <p className="text-xs text-[var(--danger)] mb-2">{s.error}</p>
                  ) : null}
                  {ok ? (
                    <div className="space-y-2">
                      <video
                        src={url}
                        controls
                        playsInline
                        className="w-full max-h-48 rounded-xl border border-[var(--line)] bg-black"
                      />
                      <div className="flex flex-wrap gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() =>
                            downloadUrl(url, `adcraft-scene-${view.id}-${s.index + 1}.mp4`)
                          }
                          className="rounded-full bg-[var(--ink)] text-white px-3 py-1.5 font-medium hover:opacity-90"
                        >
                          Download scene
                        </button>
                        <a
                          href={url}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded-full border border-[var(--line)] px-3 py-1.5 text-[var(--accent)] hover:bg-white/70"
                        >
                          Preview
                        </a>
                      </div>
                    </div>
                  ) : s.status === 'failed' ? (
                    <p className="text-xs text-[var(--muted)]">
                      This scene failed and can be retried without regenerating successful scenes.
                    </p>
                  ) : (
                    <p className="text-xs text-[var(--muted)]">Waiting for generation…</p>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {view.status === 'failed' && (
        <div className="mb-3 rounded-2xl border border-red-200 bg-red-50/80 px-3 py-2 text-sm text-[var(--danger)]">
          <p>{view.error || 'Generation failed'}</p>
          {isCreditFailure && (
            <p className="mt-1 text-xs">
              Provider credits are exhausted. Successful scenes above are preserved. An admin has
              been notified and new generations are paused until access is restored. No provider
              auto-switch or paid usage was enabled.
            </p>
          )}
          {succeededScenes.length > 0 && incompleteScenes.length > 0 && (
            <p className="mt-1 text-xs text-[var(--muted)]">
              {succeededScenes.length} scene(s) ready to preview/download ·{' '}
              {incompleteScenes.length} still need generation.
            </p>
          )}
        </div>
      )}

      {showRetry && (
        <div className="mb-3">
          <button
            type="button"
            disabled={retrying}
            onClick={onRetryScenes}
            className="rounded-full border border-[var(--line)] px-4 py-2 text-sm font-medium hover:bg-white/70 disabled:opacity-60"
          >
            {retrying ? 'Retrying…' : 'Retry Failed Scenes Only'}
          </button>
          {retryError ? (
            <p className="mt-2 text-xs text-[var(--danger)]">{retryError}</p>
          ) : (
            <p className="mt-2 text-xs text-[var(--muted)]">
              Successful scenes are kept. Final MP4 rendering resumes after every scene succeeds.
            </p>
          )}
        </div>
      )}

      {(view.status === 'queued' || view.status === 'processing') && !progress && (
        <p className="text-sm text-[var(--muted)] animate-pulse-soft mb-3">
          Generating… status updates automatically.
        </p>
      )}

      {mediaUrl && view.type === 'image' && (
        <img
          src={mediaUrl}
          alt="Generated product"
          className="w-full rounded-2xl border border-[var(--line)] object-cover max-h-[480px]"
        />
      )}

      {mediaUrl && view.type === 'video' && (
        <video
          src={mediaUrl}
          controls
          playsInline
          className="w-full rounded-2xl border border-[var(--line)] bg-black max-h-[480px]"
        />
      )}

      {mediaUrl && (
        <div className="mt-4 flex flex-wrap gap-3 text-sm">
          <button
            type="button"
            onClick={downloadAsset}
            className="rounded-full bg-[var(--ink)] text-white px-4 py-2 font-medium hover:opacity-90"
          >
            Download MP4
          </button>
          <a
            href={mediaUrl}
            target="_blank"
            rel="noreferrer"
            className="rounded-full border border-[var(--line)] px-4 py-2 text-[var(--accent)] hover:bg-white/70"
          >
            Open preview
          </a>
        </div>
      )}
    </div>
  );
}

function StatusPill({ status }) {
  const colors = {
    queued: 'bg-amber-100 text-amber-900',
    pending: 'bg-amber-100 text-amber-900',
    processing: 'bg-sky-100 text-sky-900',
    succeeded: 'bg-emerald-100 text-emerald-900',
    failed: 'bg-red-100 text-red-900',
    canceled: 'bg-zinc-100 text-zinc-700',
  };
  return (
    <span
      className={`rounded-full px-2.5 py-1 text-xs font-semibold uppercase tracking-wide ${
        colors[status] || colors.queued
      }`}
    >
      {status}
    </span>
  );
}
