import { useEffect, useRef, useState } from 'react';
import {
  Copy,
  Download,
  MoreHorizontal,
  Pencil,
  RefreshCw,
  Square,
  ThumbsDown,
  ThumbsUp,
  Video,
} from 'lucide-react';
import ResponseLoader from './ResponseLoader';
import { loadingLabel, mediaSkeletonKind } from '../utils/responseStatus';

function mediaFromMessage(msg) {
  const attachments = msg.metadata?.attachments || [];
  return attachments.filter((item) => item.url);
}

function jobMedia(job) {
  const url = job?.cloudinaryUrls?.[0] || job?.outputUrls?.[0] || '';
  if (!url) return null;
  return { kind: job.type === 'video' ? 'video' : job.type === 'audio' ? 'audio' : 'image', url };
}

function jobStatusOf(msg, liveJob) {
  return liveJob?.status || msg.metadata?.jobStatus || '';
}

function isPendingMessage(msg, liveJob) {
  if (msg.role !== 'assistant') return false;
  if (msg.metadata?.pending) return true;
  const status = jobStatusOf(msg, liveJob);
  return ['queued', 'processing'].includes(status) && !mediaFromMessage(msg).length && !(liveJob && jobMedia(liveJob));
}

function visibleText(msg) {
  const text = String(msg.content || '').trim();
  const media = mediaFromMessage(msg);
  if (msg.metadata?.pending || msg.metadata?.stopped) return text;
  if (msg.metadata?.jobStatus === 'canceled') return 'Stopped.';
  if (msg.metadata?.jobStatus === 'failed') return msg.metadata.jobError || text;
  if (!media.length && /^Generation started/i.test(text)) return '';
  if (!media.length) return text;
  if (/^Generated (image|video|audio):/i.test(text) || /^Here is your (image|video)\.?$/i.test(text)) return '';
  return media.reduce((current, item) => current.replace(item.url, ''), text).trim();
}

function MessageBody({ text }) {
  const parts = String(text || '').split('```');
  if (!parts.some((part) => part.trim())) return null;
  return (
    <div className="msg-copy">
      {parts.map((part, index) => {
        if (index % 2 === 1) {
          const code = part.replace(/^[a-z0-9_+-]+\n/i, '');
          return (
            <pre key={index} className="msg-code">
              <code>{code.replace(/\n$/, '')}</code>
            </pre>
          );
        }
        const prose = part.trim();
        if (!prose) return null;
        return (
          <div key={index} className="msg-prose">
            {prose.split('\n').map((line, lineIndex) => {
              const heading = line.match(/^#{1,3}\s+(.*)$/);
              if (heading) {
                return (
                  <p key={lineIndex} className="msg-heading">
                    {heading[1]}
                  </p>
                );
              }
              const chunks = line.split(/(`[^`]+`)/g);
              return (
                <p key={lineIndex} className="whitespace-pre-wrap">
                  {chunks.map((chunk, chunkIndex) =>
                    chunk.startsWith('`') && chunk.endsWith('`') ? (
                      <code key={chunkIndex}>{chunk.slice(1, -1)}</code>
                    ) : (
                      <span key={chunkIndex}>{chunk}</span>
                    )
                  )}
                </p>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

async function downloadUrl(url, filename) {
  try {
    const res = await fetch(url);
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(objectUrl);
  } catch {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

function markLoaded(event) {
  event.currentTarget.classList.add('is-loaded');
}

export default function ConversationThread({
  messages,
  activeJob,
  busy,
  generating,
  loadingCapability,
  onStop,
  onEditImage,
  onConvertImage,
  onRegenerate,
}) {
  const endRef = useRef(null);
  const [feedback, setFeedback] = useState({});
  const [menuFor, setMenuFor] = useState('');
  const [copiedId, setCopiedId] = useState('');

  const pendingAssistant = messages.some((msg) => {
    const liveJob = activeJob && msg.generationJobId && activeJob.id === msg.generationJobId ? activeJob : null;
    return isPendingMessage(msg, liveJob);
  });
  const showFallbackLoader = Boolean(generating && !pendingAssistant);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [messages.length, activeJob?.status, busy, generating, pendingAssistant]);

  useEffect(() => {
    if (!menuFor) return undefined;
    const close = () => setMenuFor('');
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [menuFor]);

  function previousUser(index) {
    for (let i = index - 1; i >= 0; i -= 1) {
      if (messages[i].role === 'user') return messages[i];
    }
    return null;
  }

  async function copyText(id, text) {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((current) => (current === id ? '' : current)), 1400);
    } catch {
      setCopiedId('');
    }
  }

  const fallbackLabel = loadingLabel(loadingCapability, activeJob?.type);
  const fallbackSkeleton = mediaSkeletonKind(loadingCapability, activeJob?.type);

  return (
    <section className="thread" aria-label="Conversation">
      {messages.map((msg, index) => {
        const media = mediaFromMessage(msg);
        const liveJob =
          activeJob && msg.generationJobId && activeJob.id === msg.generationJobId ? activeJob : null;
        const liveMedia = !media.length && liveJob?.status === 'succeeded' ? jobMedia(liveJob) : null;
        const shownMedia = liveMedia ? [liveMedia] : media;
        const pending = isPendingMessage(
          {
            ...msg,
            metadata: {
              ...(msg.metadata || {}),
              attachments: shownMedia,
              jobStatus: jobStatusOf(msg, liveJob),
            },
          },
          liveJob
        );
        const image = shownMedia.find((item) => item.kind === 'image');
        const text = visibleText({
          ...msg,
          metadata: {
            ...(msg.metadata || {}),
            attachments: shownMedia,
            jobStatus: jobStatusOf(msg, liveJob),
            jobError: liveJob?.error || msg.metadata?.jobError,
          },
        });
        const userMsg = previousUser(index);
        const rating = feedback[msg.id] || '';
        const capability = msg.metadata?.capability || loadingCapability;
        const label = loadingLabel(capability, liveJob?.type || activeJob?.type);
        const skeleton = mediaSkeletonKind(capability, liveJob?.type || activeJob?.type);

        if (msg.role === 'user') {
          return (
            <article key={msg.id} className="msg-user-wrap">
              {media.map((item) =>
                item.kind === 'image' ? (
                  <img key={item.url} src={item.url} alt={item.name || 'Uploaded image'} className="msg-user-image" />
                ) : (
                  <span key={item.url || item.name} className="msg-file">
                    {item.name || 'Attached file'}
                  </span>
                )
              )}
              <div className="msg-user">
                <p>{msg.content}</p>
              </div>
            </article>
          );
        }

        return (
          <article key={msg.id} className="msg-assistant">
            {pending ? <ResponseLoader label={label} skeleton={skeleton} /> : null}

            {!pending
              ? shownMedia.map((item) =>
                  item.kind === 'video' ? (
                    <div key={item.url} className="media-frame">
                      <video src={item.url} controls playsInline onLoadedData={markLoaded} />
                    </div>
                  ) : item.kind === 'audio' ? (
                    <audio key={item.url} src={item.url} controls className="msg-audio" />
                  ) : (
                    <div key={item.url} className="media-frame">
                      <img src={item.url} alt="Generated result" onLoad={markLoaded} />
                      <button type="button" className="media-edit" onClick={() => onEditImage(item.url)}>
                        <Pencil className="h-3.5 w-3.5" aria-hidden />
                        Edit
                      </button>
                      <div className="media-more-wrap">
                        <button
                          type="button"
                          className="media-more"
                          aria-label="More image actions"
                          aria-expanded={menuFor === msg.id}
                          onMouseDown={(event) => event.stopPropagation()}
                          onClick={() => setMenuFor((current) => (current === msg.id ? '' : msg.id))}
                        >
                          <MoreHorizontal className="h-4 w-4" aria-hidden />
                        </button>
                        {menuFor === msg.id ? (
                          <div className="media-menu" role="menu" onMouseDown={(event) => event.stopPropagation()}>
                            <button type="button" role="menuitem" onClick={() => onEditImage(item.url)}>
                              Edit image
                            </button>
                            <button type="button" role="menuitem" onClick={() => onConvertImage(item.url)}>
                              Convert to video
                            </button>
                            <button type="button" role="menuitem" onClick={() => downloadUrl(item.url, 'adcraft-image.png')}>
                              Download
                            </button>
                            <a href={item.url} target="_blank" rel="noreferrer" role="menuitem">
                              Open
                            </a>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  )
                )
              : null}

            {pending && generating ? (
              <button type="button" className="stop-inline" onClick={onStop}>
                <Square className="h-3 w-3" aria-hidden />
                Stop generation
              </button>
            ) : null}

            {!pending ? <MessageBody text={text} /> : null}

            {!pending ? (
              <div className="msg-actions">
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Regenerate"
                  disabled={busy || generating || !userMsg}
                  onClick={() => userMsg && onRegenerate(userMsg)}
                >
                  <RefreshCw className="h-4 w-4" aria-hidden />
                </button>
                <button
                  type="button"
                  className={`icon-btn ${rating === 'down' ? 'is-active' : ''}`}
                  aria-label="Bad response"
                  aria-pressed={rating === 'down'}
                  onClick={() => setFeedback((current) => ({ ...current, [msg.id]: current[msg.id] === 'down' ? '' : 'down' }))}
                >
                  <ThumbsDown className="h-4 w-4" aria-hidden />
                </button>
                <button
                  type="button"
                  className={`icon-btn ${rating === 'up' ? 'is-active' : ''}`}
                  aria-label="Good response"
                  aria-pressed={rating === 'up'}
                  onClick={() => setFeedback((current) => ({ ...current, [msg.id]: current[msg.id] === 'up' ? '' : 'up' }))}
                >
                  <ThumbsUp className="h-4 w-4" aria-hidden />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={copiedId === msg.id ? 'Copied' : 'Copy response'}
                  onClick={() => copyText(msg.id, text || msg.content)}
                >
                  <Copy className="h-4 w-4" aria-hidden />
                </button>
                {shownMedia[0]?.url ? (
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label="Download"
                    onClick={() =>
                      downloadUrl(
                        shownMedia[0].url,
                        shownMedia[0].kind === 'video' ? 'adcraft-video.mp4' : 'adcraft-result'
                      )
                    }
                  >
                    <Download className="h-4 w-4" aria-hidden />
                  </button>
                ) : null}
                {image ? (
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label="Convert image to video"
                    onClick={() => onConvertImage(image.url)}
                  >
                    <Video className="h-4 w-4" aria-hidden />
                  </button>
                ) : null}
              </div>
            ) : null}
          </article>
        );
      })}

      {showFallbackLoader ? (
        <article className="msg-assistant">
          <ResponseLoader label={fallbackLabel} skeleton={fallbackSkeleton} />
          <button type="button" className="stop-inline" onClick={onStop}>
            <Square className="h-3 w-3" aria-hidden />
            Stop generation
          </button>
        </article>
      ) : null}
      <div ref={endRef} className="thread-end" />
    </section>
  );
}
