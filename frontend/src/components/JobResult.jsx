export default function JobResult({ job }) {
  if (!job) return null;

  const mediaUrl = job.cloudinaryUrls?.[0] || job.outputUrls?.[0] || null;
  const filename = `adcraft-${job.type}-${job.id}.${job.type === 'video' ? 'mp4' : 'png'}`;

  async function downloadAsset() {
    if (!mediaUrl) return;
    try {
      const res = await fetch(mediaUrl);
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
      // Fallback: open in new tab if CORS blocks blob download
      window.open(mediaUrl, '_blank', 'noopener,noreferrer');
    }
  }

  return (
    <div className="rounded-3xl border border-[var(--line)] bg-white/50 p-5 animate-fade-up">
      <div className="flex flex-wrap items-center gap-2 text-sm mb-3">
        <StatusPill status={job.status} />
        <span className="text-[var(--muted)]">
          via <strong className="text-[var(--ink)]">{job.provider}</strong>
        </span>
        <span className="text-[var(--muted)] truncate max-w-full">{job.model}</span>
      </div>

      <p className="text-sm text-[var(--muted)] mb-4">{job.prompt}</p>

      {job.status === 'failed' && (
        <p className="text-sm text-[var(--danger)] mb-3">{job.error || 'Generation failed'}</p>
      )}

      {(job.status === 'queued' || job.status === 'processing') && (
        <p className="text-sm text-[var(--muted)] animate-pulse-soft mb-3">
          Generating… status updates automatically. Real provider output only — no placeholders.
        </p>
      )}

      {mediaUrl && job.type === 'image' && (
        <img
          src={mediaUrl}
          alt="Generated product"
          className="w-full rounded-2xl border border-[var(--line)] object-cover max-h-[480px]"
        />
      )}

      {mediaUrl && job.type === 'video' && (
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
            Download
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
