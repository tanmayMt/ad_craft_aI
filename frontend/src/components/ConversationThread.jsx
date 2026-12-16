import { useEffect, useRef, useState } from 'react';
import {
  Copy,
  Download,
  MoreHorizontal,
  Pencil,
  RefreshCw,
  ThumbsDown,
  ThumbsUp,
  Video,
} from 'lucide-react';

function mediaFromMessage(msg) {
  const attachments = msg.metadata?.attachments || [];
  return attachments.filter((item) => item.url);
}

function jobMedia(job) {
  const url = job?.cloudinaryUrls?.[0] || job?.outputUrls?.[0] || '';
  if (!url) return null;
  return { kind: job.type === 'video' ? 'video' : job.type === 'audio' ? 'audio' : 'image', url };
}

function visibleText(msg) {
  const text = String(msg.content || '').trim();
  const media = mediaFromMessage(msg);
  if (msg.metadata?.jobStatus === 'failed' || msg.metadata?.jobStatus === 'canceled') {
    return msg.metadata.jobError || text;
  }
  if (!media.length && /^Generation started/i.test(text)) {
    if (msg.metadata?.jobStatus === 'processing' || msg.metadata?.jobStatus === 'queued') {
      return msg.metadata?.jobProgress?.message || 'Creating your result…';
    }
    return 'Creating your result…';
  }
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

export default function ConversationThread({
  messages,
  activeJob,
  busy,
  statusText,
  onEditImage,
  onConvertImage,
  onRegenerate,
}) {
  const endRef = useRef(null);
  const [feedback, setFeedback] = useState({});
  const [menuFor, setMenuFor] = useState('');
  const [copiedId, setCopiedId] = useState('');

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [messages.length, activeJob?.status, busy, statusText]);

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

  return (
    <section className="thread" aria-label="Conversation">
      {messages.map((msg, index) => {
        const media = mediaFromMessage(msg);
        const liveJob =
          activeJob && msg.generationJobId && activeJob.id === msg.generationJobId ? activeJob : null;
        const liveMedia = !media.length && liveJob?.status === 'succeeded' ? jobMedia(liveJob) : null;
        const shownMedia = liveMedia ? [liveMedia] : media;
        const image = shownMedia.find((item) => item.kind === 'image');
        const text = visibleText({
          ...msg,
          metadata: {
            ...(msg.metadata || {}),
            attachments: shownMedia,
            jobStatus: liveJob?.status || msg.metadata?.jobStatus,
            jobError: liveJob?.error || msg.metadata?.jobError,
            jobProgress: liveJob?.progress || msg.metadata?.jobProgress,
          },
        });
        const userMsg = previousUser(index);
        const rating = feedback[msg.id] || '';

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
            {shownMedia.map((item) =>
              item.kind === 'video' ? (
                <div key={item.url} className="media-frame">
                  <video src={item.url} controls playsInline />
                </div>
              ) : item.kind === 'audio' ? (
                <audio key={item.url} src={item.url} controls className="msg-audio" />
              ) : (
                <div key={item.url} className="media-frame">
                  <img src={item.url} alt="Generated result" />
                  <button
                    type="button"
                    className="media-edit"
                    onClick={() => onEditImage(item.url)}
                  >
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
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => downloadUrl(item.url, 'adcraft-image.png')}
                        >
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
            )}

            {liveJob && ['queued', 'processing'].includes(liveJob.status) ? (
              <p className="msg-status" role="status">
                {liveJob.progress?.message || statusText || 'Creating your result…'}
              </p>
            ) : null}

            <MessageBody text={text} />

            <div className="msg-actions">
              <button
                type="button"
                className="icon-btn"
                aria-label="Regenerate"
                disabled={busy || !userMsg}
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
          </article>
        );
      })}

      {busy && !messages.some((msg) => msg.role === 'assistant' && msg.metadata?.jobStatus && ['queued', 'processing'].includes(msg.metadata.jobStatus)) ? (
        <p className="msg-status" role="status" aria-live="polite">
          {statusText || 'Working on your request…'}
        </p>
      ) : null}
      <div ref={endRef} />
    </section>
  );
}
