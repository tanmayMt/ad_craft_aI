import { cancelGeneration, retryPromoScenes } from '../services/generationService';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import ResponseLoader from './ResponseLoader';
import { loadingLabel } from '../utils/responseStatus';

export default function JobResult({ job, adminView = false, onCanceled }) {
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState('');
  const [canceling, setCanceling] = useState(false);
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
    !adminView &&
    view.videoMode === 'promo' &&
    (view.canRetryFailedScenes ||
      (view.status === 'failed' && incompleteScenes.length > 0) ||
      failedScenes.length > 0);
  const owner = view.user;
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

  async function onCancel() {
    setCanceling(true);
    setRetryError('');
    try {
      const next = await cancelGeneration(view.id);
      setLocalJob(next);
      onCanceled?.(next);
    } catch (err) {
      setRetryError(err.message || 'Cancel failed');
    } finally {
      setCanceling(false);
    }
  }

  return (
    <div className="flex flex-col gap-4 animate-fade-up">
      {adminView && owner ? (
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--borderline)]">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-[var(--ink)] truncate">
              {owner.name || 'User'}
            </div>
            <div className="font-mono-ui text-[11px] text-[var(--muted)] truncate">
              {owner.email}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="px-2 py-0.5 rounded-full bg-[var(--recessed)] border border-[var(--borderline)] font-mono-ui text-[10px] uppercase text-[var(--muted)]">
              {view.type}
            </span>
            {view.createdAt ? (
              <span className="font-mono-ui text-[10px] text-[var(--muted)]">
                {new Date(view.createdAt).toLocaleString()}
              </span>
            ) : null}
          </div>
        </div>
      ) : null}

      {adminView ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <StatusPill status={view.status} />
          <span className="text-[var(--muted)] font-mono-ui text-xs">
            via <strong className="text-[var(--ink)] font-semibold">{view.provider}</strong>
          </span>
          {view.durationSec ? (
            <span className="text-[var(--muted)] font-mono-ui text-xs">{view.durationSec}s</span>
          ) : null}
          <span className="text-[var(--muted)] font-mono-ui text-xs truncate max-w-full">
            {view.model}
          </span>
        </div>
      ) : (
        <StatusPill
          status={view.status}
          label={
            view.status === 'queued' || view.status === 'processing'
              ? 'Generating'
              : view.status === 'succeeded'
                ? 'Ready'
                : view.status === 'canceled'
                  ? 'Stopped'
                  : view.status === 'failed'
                    ? 'Failed'
                    : view.status
          }
        />
      )}

      <p className="text-sm text-[var(--muted)] leading-relaxed">{view.prompt}</p>

      {!adminView && (view.status === 'queued' || view.status === 'processing') ? (
        <ResponseLoader
          label={loadingLabel('', view.type)}
          skeleton={view.type === 'video' ? 'video' : view.type === 'audio' ? 'audio' : 'image'}
        />
      ) : null}

      {adminView && progress && (
        <div className="rounded-xl border border-[var(--borderline)] bg-[var(--canvas)] px-3.5 py-3 text-sm">
          <div className="flex justify-between gap-2 mb-1.5">
            <span className="font-medium capitalize text-[var(--ink)]">
              {String(progress.stage || '').replace(/_/g, ' ')}
            </span>
            <span className="font-mono-ui text-xs text-[var(--muted)]">
              {progress.percent ?? 0}%
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-[var(--recessed)] overflow-hidden">
            <div
              className="h-full bg-[var(--forest)] transition-all"
              style={{ width: `${Math.min(100, progress.percent || 0)}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-[var(--muted)]">{progress.message}</p>
          {typeof view.providerRequestCount === 'number' && (
            <p className="mt-1 text-xs text-[var(--muted)] font-mono-ui">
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
        <div className="space-y-3">
          <p className="text-xs font-mono-ui uppercase tracking-wider text-[var(--muted)]">
            Scenes
          </p>
          <ul className="space-y-3">
            {scenes.map((s) => {
              const url = s.outputUrl;
              const ok = s.status === 'succeeded' && url;
              return (
                <li
                  key={s.index}
                  className="rounded-xl border border-[var(--borderline)] bg-[var(--canvas)] p-3 text-sm"
                >
                  <div className="flex flex-wrap items-center gap-2 mb-2">
                    <span className="font-medium text-[var(--ink)]">Scene {s.index + 1}</span>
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
                        className="w-full max-h-48 rounded-xl border border-[var(--borderline)] bg-black"
                      />
                      <div className="flex flex-wrap gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() =>
                            downloadUrl(url, `adcraft-scene-${view.id}-${s.index + 1}.mp4`)
                          }
                          className="ink-btn rounded-full px-3 py-1.5 font-semibold hover:opacity-90"
                        >
                          Download scene
                        </button>
                        <a
                          href={url}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded-full border border-[var(--borderline)] px-3 py-1.5 text-[var(--forest)] hover:bg-[var(--surface)]"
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
        <div className="alert-banner" role="alert">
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

      {!adminView && (view.status === 'queued' || view.status === 'processing') ? (
        <button
          type="button"
          disabled={canceling}
          onClick={onCancel}
          className="rounded-full border border-[var(--borderline)] bg-[var(--surface)] px-4 py-2 text-sm font-semibold hover:bg-[var(--recessed)] disabled:opacity-60"
        >
          {canceling ? 'Stopping…' : 'Stop generation'}
        </button>
      ) : null}

      {!adminView && view.prompt ? (
        <div className="flex flex-wrap gap-2 text-sm">
          <Link
            to={`/?prompt=${encodeURIComponent(view.prompt)}&capability=${view.type === 'video' ? 'text_to_video' : 'image_generation'}`}
            className="rounded-full border border-[var(--borderline)] px-3 py-1.5 text-[var(--forest)] hover:bg-[var(--recessed)]"
          >
            Regenerate
          </Link>
          {view.type === 'image' && mediaUrl ? (
            <>
              <Link
                to={`/?capability=image_edit&prompt=${encodeURIComponent('Edit this image')}&image=${encodeURIComponent(mediaUrl)}`}
                className="rounded-full border border-[var(--borderline)] px-3 py-1.5 text-[var(--forest)] hover:bg-[var(--recessed)]"
              >
                Edit
              </Link>
              <Link
                to={`/?capability=image_to_video&prompt=${encodeURIComponent('Convert this image into a video')}&image=${encodeURIComponent(mediaUrl)}`}
                className="rounded-full border border-[var(--borderline)] px-3 py-1.5 text-[var(--forest)] hover:bg-[var(--recessed)]"
              >
                Convert Image to Video
              </Link>
            </>
          ) : null}
        </div>
      ) : null}

      {showRetry && (
        <div>
          <button
            type="button"
            disabled={retrying}
            onClick={onRetryScenes}
            className="rounded-full border border-[var(--borderline)] bg-[var(--surface)] px-4 py-2 text-sm font-semibold hover:bg-[var(--recessed)] disabled:opacity-60"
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

      {adminView && (view.status === 'queued' || view.status === 'processing') && !progress && (
        <p className="text-sm text-[var(--muted)] animate-pulse-soft">
          Generating…
        </p>
      )}

      {mediaUrl && view.type === 'image' && (
        <img
          src={mediaUrl}
          alt="Generated product"
          className="w-full rounded-xl border border-[var(--borderline)] object-cover max-h-[480px]"
        />
      )}

      {mediaUrl && view.type === 'video' && (
        <video
          src={mediaUrl}
          controls
          playsInline
          className="w-full rounded-xl border border-[var(--borderline)] bg-black max-h-[480px]"
        />
      )}

      {mediaUrl && (
        <div className="flex flex-wrap gap-3 text-sm">
          <button
            type="button"
            onClick={downloadAsset}
            className="ink-btn rounded-full px-4 py-2 font-semibold hover:opacity-90"
          >
            {view.type === 'video' ? 'Download MP4' : 'Download image'}
          </button>
          <a
            href={mediaUrl}
            target="_blank"
            rel="noreferrer"
            className="rounded-full border border-[var(--borderline)] px-4 py-2 text-[var(--forest)] hover:bg-[var(--recessed)]"
          >
            Open preview
          </a>
        </div>
      )}
    </div>
  );
}

function StatusPill({ status, label }) {
  const tone = ['queued', 'pending', 'processing', 'succeeded', 'failed', 'canceled'].includes(status)
    ? status
    : 'queued';
  return <span className={`status-pill is-${tone}`}>{label || status}</span>;
}
