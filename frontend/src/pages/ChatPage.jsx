import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AudioLines,
  Eraser,
  FileText,
  Image,
  LayoutTemplate,
  Maximize2,
  Mic,
  Music,
  Paperclip,
  Pencil,
  Plus,
  Send,
  Sparkles,
  Video,
  Code2,
  MessageSquare,
  X,
} from 'lucide-react';
import {
  getCapabilities,
  getConversation,
  getWallet,
  listChatModels,
  sendChatMessage,
  subscribeJobEvents,
} from '../services/platformService';
import { getGeneration } from '../services/generationService';
import ConversationThread from '../components/ConversationThread';

const CAPABILITIES = [
  { id: '', label: 'Auto detect' },
  { id: 'chat', label: 'AI Chat' },
  { id: 'reasoning', label: 'Reasoning' },
  { id: 'code', label: 'Code' },
  { id: 'document', label: 'Documents' },
  { id: 'image_understanding', label: 'Image understanding' },
  { id: 'image_generation', label: 'Image' },
  { id: 'image_edit', label: 'Edit image' },
  { id: 'text_to_video', label: 'Video' },
  { id: 'image_to_video', label: 'Image to video' },
  { id: 'video_audio', label: 'Video with audio' },
  { id: 'voice', label: 'Voice' },
  { id: 'music', label: 'Music' },
  { id: 'background_removal', label: 'Background removal' },
  { id: 'upscale', label: 'Upscale' },
];

const PRIMARY_ACTION_COUNT = 4;

const QUICK_ACTIONS = [
  { id: 'chat', label: 'AI Chat', icon: MessageSquare, prompt: '' },
  { id: 'image_generation', label: 'Create Image', icon: Image, prompt: 'Create a realistic cat image.' },
  { id: 'text_to_video', label: 'Create Video', icon: Video, prompt: 'Generate a cinematic video of a cat walking.' },
  { id: 'image_edit', label: 'Edit Image', icon: Pencil, prompt: 'Edit my uploaded image.' },
  { id: 'voice', label: 'Generate Voice', icon: AudioLines, prompt: 'Generate a Bengali voiceover.' },
  { id: 'music', label: 'Generate Music', icon: Music, prompt: 'Generate upbeat background music.' },
  { id: 'code', label: 'Write Code', icon: Code2, prompt: 'Write JavaScript code.' },
  { id: 'document', label: 'Analyze Document', icon: FileText, prompt: 'Explain this PDF.' },
];

const ATTACH_MENU = [
  { id: 'files', label: 'Add photos & files', hint: 'Upload images, PDFs, or text files', icon: Paperclip },
  { id: 'image', label: 'Add image', hint: 'Upload a photo to edit or understand', icon: Image },
  { id: 'document-file', label: 'Add document', hint: 'Upload a PDF or text file', icon: FileText },
  { id: 'image_generation', label: 'Create image', hint: 'Generate a new image from a prompt', icon: Sparkles, capability: 'image_generation' },
  { id: 'text_to_video', label: 'Create video', hint: 'Generate a video from a prompt', icon: Video, capability: 'text_to_video' },
  { id: 'image_edit', label: 'Edit image', hint: 'Upload an image and describe the edit', icon: Pencil, capability: 'image_edit', upload: 'image' },
  { id: 'background_removal', label: 'Remove background', hint: 'Upload an image and remove its background', icon: Eraser, capability: 'background_removal', upload: 'image' },
  { id: 'upscale', label: 'Upscale image', hint: 'Upload an image to increase its size', icon: Maximize2, capability: 'upscale', upload: 'image' },
  { id: 'voice', label: 'Generate voice', hint: 'Create a voiceover from text', icon: AudioLines, capability: 'voice' },
  { id: 'music', label: 'Generate music', hint: 'Create background music', icon: Music, capability: 'music' },
  { id: 'code', label: 'Write code', hint: 'Generate or explain code', icon: Code2, capability: 'code' },
  { id: 'document', label: 'Analyze document', hint: 'Upload a PDF and ask about it', icon: FileText, capability: 'document', upload: 'document' },
  { id: 'templates', label: 'Templates', hint: 'Start from a ready prompt', icon: LayoutTemplate },
];

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

function isAllowedUpload(file) {
  const type = String(file?.type || '');
  return type.startsWith('image/') || type === 'application/pdf' || type.startsWith('text/');
}

const DEFAULT_CREDIT_COSTS = {
  chat: 1,
  reasoning: 2,
  code: 1,
  document: 2,
  image_understanding: 1,
  image_generation: 2,
  image_edit: 3,
  text_to_video: 12,
  image_to_video: 12,
  video_audio: 18,
  voice: 2,
  music: 4,
  background_removal: 2,
  upscale: 2,
};

function mediaFromMessage(msg) {
  const attachments = msg.metadata?.attachments || [];
  return attachments.filter((a) => a.url);
}

function speechSupported() {
  return typeof window !== 'undefined' && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export default function ChatPage() {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const conversationId = params.get('c') || '';
  const routeCapability =
    location.pathname === '/images'
      ? 'image_generation'
      : location.pathname === '/videos'
        ? 'text_to_video'
        : location.pathname === '/edit'
          ? 'image_edit'
          : location.pathname === '/audio'
            ? 'voice'
            : location.pathname === '/documents'
              ? 'document'
              : '';
  const preset = params.get('capability') || routeCapability;
  const presetPrompt = params.get('prompt') || '';
  const presetImage = params.get('image') || '';
  const [prompt, setPrompt] = useState(presetPrompt);
  const [capability, setCapability] = useState(preset);
  const [files, setFiles] = useState([]);
  const [messages, setMessages] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [wallet, setWallet] = useState(null);
  const [caps, setCaps] = useState([]);
  const [models, setModels] = useState([]);
  const [modelId, setModelId] = useState('');
  const [modelsLoading, setModelsLoading] = useState(true);
  const [quality, setQuality] = useState('professional');
  const [aspect, setAspect] = useState('16:9');
  const [durationSec, setDurationSec] = useState(8);
  const [enableAudio, setEnableAudio] = useState(true);
  const [voiceLanguage, setVoiceLanguage] = useState('en');
  const [activeJob, setActiveJob] = useState(null);
  const [inputImageUrl, setInputImageUrl] = useState(presetImage);
  const [lastPrompt, setLastPrompt] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [attachOpen, setAttachOpen] = useState(false);
  const [attachPlacement, setAttachPlacement] = useState('up');
  const [attachMaxHeight, setAttachMaxHeight] = useState(384);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [statusText, setStatusText] = useState('');
  const imageInputRef = useRef(null);
  const docInputRef = useRef(null);
  const anyInputRef = useRef(null);
  const promptRef = useRef(null);
  const attachWrapRef = useRef(null);
  const recognitionRef = useRef(null);

  useEffect(() => {
    getWallet().then((d) => setWallet(d.wallet)).catch(() => {});
    getCapabilities().then((d) => setCaps(d.capabilities || [])).catch(() => {});
  }, []);

  useEffect(() => {
    setCapability(preset);
    if (presetPrompt) setPrompt(presetPrompt);
    if (presetImage) setInputImageUrl(presetImage);
  }, [preset, presetPrompt, presetImage]);

  useEffect(() => {
    if (!conversationId) {
      setMessages([]);
      return;
    }
    getConversation(conversationId)
      .then((c) => setMessages(c.messages || []))
      .catch((err) => setError(err.message));
  }, [conversationId]);

  const selectedCapability = capability || 'chat';

  useEffect(() => {
    let cancelled = false;
    setModelsLoading(true);
    setModels([]);
    setModelId('');
    const applyModels = (d) => {
      const next = d.models || [];
      setModels(next);
      setModelId((current) => {
        if (current && next.some((m) => m.modelId === current)) return current;
        if (d.modelId && next.some((m) => m.modelId === d.modelId)) return d.modelId;
        return next[0]?.modelId || d.modelId || '';
      });
    };
    listChatModels({ capability: selectedCapability, quality })
      .then((d) => {
        if (cancelled) return;
        applyModels(d);
        setModelsLoading(false);
      })
      .catch(async () => {
        await new Promise((resolve) => setTimeout(resolve, 700));
        if (cancelled) return;
        try {
          const d = await listChatModels({ capability: selectedCapability, quality });
          if (!cancelled) applyModels(d);
        } catch {
          if (cancelled) return;
          setModels([]);
          setModelId('');
        } finally {
          if (!cancelled) setModelsLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [selectedCapability, quality]);

  const readyNote = useMemo(() => {
    const notReady = caps.filter((c) => !c.ready).map((c) => c.label);
    if (!notReady.length) return '';
    return `Not ready: ${notReady.slice(0, 4).join(', ')}${notReady.length > 4 ? '…' : ''}`;
  }, [caps]);

  const routed = caps.find((c) => c.capability === selectedCapability);
  const selectedModel = models.find((m) => m.modelId === modelId);
  const estimatedCredits = modelsLoading
    ? DEFAULT_CREDIT_COSTS[selectedCapability] ?? 1
    : selectedModel?.creditCost ?? DEFAULT_CREDIT_COSTS[selectedCapability] ?? 1;
  const insufficient = wallet && estimatedCredits > wallet.available;
  const emptyHome = !messages.length && !conversationId;
  const modelLabel = modelsLoading
    ? 'Loading models…'
    : !capability
      ? 'Auto Model'
      : selectedModel?.displayName || CAPABILITIES.find((c) => c.id === capability)?.label || 'Auto Model';

  useEffect(() => {
    if (!modelMenuOpen && !attachOpen) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      setModelMenuOpen(false);
      setAttachOpen(false);
    };
    const onPointer = (e) => {
      if (!attachOpen) return;
      if (attachWrapRef.current && !attachWrapRef.current.contains(e.target)) setAttachOpen(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onPointer);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onPointer);
    };
  }, [modelMenuOpen, attachOpen]);

  function addFiles(list) {
    const incoming = Array.from(list || []);
    const allowed = incoming.filter((file) => isAllowedUpload(file) && file.size <= MAX_UPLOAD_BYTES);
    if (incoming.length && allowed.length < incoming.length) {
      setError('Only images, PDFs, and text files up to 15 MB can be attached.');
    }
    if (!allowed.length) return;
    setFiles((current) => [...current, ...allowed].slice(0, 4));
  }

  function openFilePicker(ref) {
    setAttachOpen(false);
    setError('');
    window.setTimeout(() => ref.current?.click(), 0);
  }

  function chooseAttachItem(item) {
    if (item.id === 'files') {
      openFilePicker(anyInputRef);
      return;
    }
    if (item.id === 'image') {
      openFilePicker(imageInputRef);
      return;
    }
    if (item.id === 'document-file') {
      setCapability('document');
      openFilePicker(docInputRef);
      return;
    }
    if (item.id === 'templates') {
      setAttachOpen(false);
      navigate('/templates');
      return;
    }
    const action = QUICK_ACTIONS.find((entry) => entry.id === item.capability);
    setCapability(item.capability);
    if (action?.prompt) setPrompt(action.prompt);
    else if (item.capability === 'background_removal') setPrompt('Remove the background from my uploaded image.');
    else if (item.capability === 'upscale') setPrompt('Upscale my uploaded image.');
    setError('');
    setAttachOpen(false);
    if (item.upload === 'image') openFilePicker(imageInputRef);
    else if (item.upload === 'document') openFilePicker(docInputRef);
    else promptRef.current?.focus();
  }

  function applyQuickAction(action) {
    setCapability(action.id);
    if (action.prompt) setPrompt(action.prompt);
    setError('');
    const index = QUICK_ACTIONS.findIndex((item) => item.id === action.id);
    if (index >= PRIMARY_ACTION_COUNT) setActionsOpen(true);
    promptRef.current?.focus();
  }

  function toggleVoice() {
    if (!speechSupported()) {
      setError('Voice input is not supported in this browser.');
      return;
    }
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const recognition = new Recognition();
    recognition.lang = voiceLanguage === 'bn' ? 'bn-IN' : voiceLanguage === 'hi' ? 'hi-IN' : 'en-IN';
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript) setPrompt((current) => `${current}${current ? ' ' : ''}${transcript}`.trim());
    };
    recognition.onerror = () => {
      setListening(false);
      setError('Voice input stopped. Try again or type the prompt.');
    };
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    setListening(true);
    recognition.start();
  }

  async function submitPrompt(nextPrompt, extras = {}) {
    if (!nextPrompt.trim() || busy || modelsLoading) return;
    setBusy(true);
    setError('');
    setStatusText('Detecting capability and reserving credits…');
    try {
      const data = await sendChatMessage({
        prompt: nextPrompt.trim(),
        conversationId: conversationId || undefined,
        capability: extras.capability || capability || undefined,
        files: extras.files || files,
        durationSec,
        enableAudio,
        resolution: '720p',
        videoAspectRatio: aspect,
        voiceLanguage,
        quality,
        modelId: extras.modelId || modelId || undefined,
        inputImageUrl: extras.inputImageUrl || inputImageUrl || undefined,
        clientRequestId: `chat-${Date.now()}`,
      });
      setWallet(data.wallet);
      window.dispatchEvent(new Event('adcraft:wallet'));
      setModelMenuOpen(false);
      setLastPrompt(nextPrompt.trim());
      setPrompt('');
      setFiles([]);
      if (data.conversationId && data.conversationId !== conversationId) {
        setParams({ c: data.conversationId });
      }
      const conv = await getConversation(data.conversationId);
      setMessages(conv.messages || []);
      if (data.result?.failed) {
        setError(data.result.error || 'The request could not be completed.');
        setStatusText('');
      } else if (data.result?.jobId) {
        setStatusText('Generation started. Waiting for provider progress…');
        setActiveJob({ id: data.result.jobId });
        subscribeJobEvents(data.result.jobId, async (evt) => {
          setStatusText(
            evt.progress?.message ||
              (evt.status ? `Generation ${evt.status}` : 'Generation in progress')
          );
          if (['succeeded', 'failed', 'canceled'].includes(evt.status)) {
            const job = await getGeneration(data.result.jobId, { refresh: true });
            setActiveJob(job);
            const fresh = await getConversation(data.conversationId);
            setMessages(fresh.messages || []);
            setStatusText(evt.status === 'succeeded' ? 'Generation complete.' : `Generation ${evt.status}.`);
          } else {
            setActiveJob((j) => ({ ...(j || {}), ...evt }));
          }
        });
      } else {
        setStatusText('Response ready.');
      }
    } catch (err) {
      setError(err.message);
      setStatusText('');
    } finally {
      setBusy(false);
    }
  }

  async function onSubmit(e) {
    e.preventDefault();
    await submitPrompt(prompt);
  }

  function lastImageUrl() {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const att = mediaFromMessage(messages[i]).find((a) => a.kind === 'image');
      if (att?.url) return att.url;
    }
    return inputImageUrl || '';
  }

  return (
    <div className={`home-stage animate-fade-up ${emptyHome ? '' : 'is-thread'}`}>
      {emptyHome ? (
        <section className="flex flex-col items-center gap-2 px-2 pt-6 text-center sm:pt-10">
          <h1 className="text-[1.85rem] font-semibold tracking-tight text-[var(--ink)] sm:text-4xl">
            Create Anything with AI
          </h1>
          <p className="text-sm text-[var(--muted)] sm:text-[15px]">
            One Platform. Multiple AI Models. Endless Possibilities.
          </p>
        </section>
      ) : (
        <h1 className="sr-only">Conversation</h1>
      )}

      {readyNote && emptyHome ? <p className="px-1 text-xs text-[var(--warn)]">{readyNote}</p> : null}

      {!emptyHome ? (
        <ConversationThread
          messages={messages}
          activeJob={activeJob}
          busy={busy}
          statusText={statusText}
          onEditImage={(url) => {
            setCapability('image_edit');
            setInputImageUrl(url);
            setPrompt('Edit this image');
            promptRef.current?.focus();
          }}
          onConvertImage={(url) => {
            setCapability('image_to_video');
            setInputImageUrl(url);
            setPrompt('Convert this image into a video');
            promptRef.current?.focus();
          }}
          onRegenerate={(userMsg) =>
            submitPrompt(userMsg.content, {
              capability: userMsg.metadata?.capability,
              inputImageUrl: mediaFromMessage(userMsg).find((item) => item.kind === 'image')?.url,
            })
          }
        />
      ) : null}

      {busy || (activeJob && ['queued', 'processing'].includes(activeJob.status)) ? (
        <div className="status-banner" role="status" aria-live="polite">
          {busy ? 'Working on your request… ' : ''}
          {statusText || 'Preparing generation status…'}
        </div>
      ) : null}

      {error && messages[messages.length - 1]?.content !== error ? (
        <p className="alert-banner" role="alert">
          {error}
        </p>
      ) : null}

      <form
        onSubmit={onSubmit}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          addFiles(e.dataTransfer.files);
        }}
        className={`composer-card rounded-2xl p-3 sm:p-4 ${emptyHome ? '' : 'is-docked'} ${dragOver ? 'ring-2 ring-[var(--forest)]' : ''}`}
      >
        <label className="sr-only" htmlFor="create-prompt">
          Prompt
        </label>
        <textarea
          id="create-prompt"
          ref={promptRef}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              submitPrompt(prompt);
            }
          }}
          rows={emptyHome ? 2 : 2}
          placeholder={emptyHome ? 'What would you like to create today?' : 'Ask anything'}
          className="w-full resize-none border-0 bg-transparent px-1 py-1 text-[15px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
        />

        {files.length || inputImageUrl ? (
          <div className="flex flex-wrap gap-2 px-1 pb-2">
            {inputImageUrl ? (
              <span className="inline-flex items-center gap-2 rounded-full bg-[var(--recessed)] px-3 py-1 text-xs">
                Source image attached
                <button type="button" aria-label="Remove source image" onClick={() => setInputImageUrl('')}>
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            ) : null}
            {files.map((file, index) => (
              <span key={`${file.name}-${index}`} className="inline-flex items-center gap-2 rounded-full bg-[var(--recessed)] px-3 py-1 text-xs">
                {file.name}
                <button
                  type="button"
                  aria-label={`Remove ${file.name}`}
                  onClick={() => setFiles(files.filter((_, i) => i !== index))}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            ))}
          </div>
        ) : null}

        <div className="flex items-center gap-2">
          <div className="attach-wrap" ref={attachWrapRef}>
            <button
              type="button"
              className={`icon-btn attach-btn ${attachOpen ? 'is-active' : ''}`}
              aria-label="Add files and tools"
              aria-expanded={attachOpen}
              aria-haspopup="menu"
              onClick={() => {
                setModelMenuOpen(false);
                setAttachOpen((open) => {
                  if (open) return false;
                  const wrap = attachWrapRef.current;
                  const main = wrap?.closest('main');
                  const rect = wrap?.getBoundingClientRect();
                  const bounds = main?.getBoundingClientRect();
                  const spaceAbove = rect && bounds ? rect.top - bounds.top - 8 : 240;
                  const spaceBelow = rect && bounds ? bounds.bottom - rect.bottom - 8 : 240;
                  const placeUp = spaceAbove >= spaceBelow;
                  setAttachPlacement(placeUp ? 'up' : 'down');
                  setAttachMaxHeight(Math.max(168, Math.min(384, placeUp ? spaceAbove : spaceBelow)));
                  return true;
                });
              }}
            >
              <Plus className="h-5 w-5" aria-hidden />
            </button>
            {attachOpen ? (
              <div
                className={`attach-menu ${attachPlacement === 'down' ? 'is-down' : ''}`}
                role="menu"
                aria-label="Add files and tools"
                style={{ maxHeight: attachMaxHeight }}
              >
                {ATTACH_MENU.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="menuitem"
                      className="attach-item"
                      onClick={() => chooseAttachItem(item)}
                    >
                      <Icon className="h-4 w-4" aria-hidden />
                      <span>
                        <strong>{item.label}</strong>
                        <small>{item.hint}</small>
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>
          <button
            type="button"
            className="inline-flex min-w-0 items-center gap-1.5 rounded-full px-2 py-1.5 text-sm text-[var(--ink)] hover:bg-[var(--recessed)]"
            aria-expanded={modelMenuOpen}
            aria-haspopup="dialog"
            onClick={() => {
              setAttachOpen(false);
              setModelMenuOpen((v) => !v);
            }}
          >
            <span className="truncate">{modelLabel}</span>
            <span aria-hidden className="text-[var(--muted)]">▾</span>
          </button>
          <div className="ml-auto flex items-center gap-1">
            <input
              ref={imageInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                addFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <input
              ref={docInputRef}
              type="file"
              accept="application/pdf,text/plain"
              multiple
              className="hidden"
              onChange={(e) => {
                addFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <input
              ref={anyInputRef}
              type="file"
              accept="image/*,application/pdf,text/plain"
              multiple
              className="hidden"
              onChange={(e) => {
                addFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              className={`icon-btn ${listening ? 'is-active' : ''}`}
              onClick={toggleVoice}
              aria-pressed={listening}
              aria-label={listening ? 'Stop voice input' : 'Voice input'}
              title={speechSupported() ? 'Voice input' : 'Voice input is not supported in this browser'}
            >
              <Mic className="h-4 w-4" aria-hidden />
            </button>
            <button
              type="submit"
              disabled={busy || !prompt.trim() || modelsLoading}
              className="send-btn"
              aria-label={busy ? 'Sending' : 'Send'}
            >
              {busy ? <Sparkles className="h-4 w-4 animate-pulse-soft" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />}
            </button>
          </div>
        </div>

        {modelMenuOpen ? (
          <div className="model-menu mt-3 space-y-3" role="dialog" aria-label="Model and generation settings">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="text-xs font-semibold text-[var(--muted)]">
                Capability
                <select className="field-control mt-1" value={capability} onChange={(e) => setCapability(e.target.value)}>
                  {CAPABILITIES.map((c) => (
                    <option key={c.id || 'auto'} value={c.id}>{c.label}</option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-semibold text-[var(--muted)]">
                AI model
                <select
                  className="field-control mt-1"
                  value={modelsLoading ? '' : modelId}
                  onChange={(e) => setModelId(e.target.value)}
                  disabled={modelsLoading}
                  aria-busy={modelsLoading}
                >
                  {modelsLoading ? (
                    <option value="">Loading models…</option>
                  ) : models.length ? (
                    models.map((m) => (
                      <option key={m.id || m.modelId} value={m.modelId}>
                        {m.displayName} · {m.creditCost ?? 1} credits
                      </option>
                    ))
                  ) : (
                    <option value={modelId}>{modelId || 'No models available'}</option>
                  )}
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
              <div className="flex items-end">
                <button
                  type="button"
                  onClick={() => setSettingsOpen((v) => !v)}
                  className="field-control text-left"
                  aria-expanded={settingsOpen}
                >
                  Generation settings
                </button>
              </div>
            </div>

            {settingsOpen ? (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className="text-xs font-semibold text-[var(--muted)]">
                  Aspect ratio
                  <select className="field-control mt-1" value={aspect} onChange={(e) => setAspect(e.target.value)}>
                    <option value="16:9">16:9</option>
                    <option value="9:16">9:16</option>
                    <option value="1:1">1:1</option>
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
                <label className="flex items-center gap-2 self-end text-sm">
                  <input type="checkbox" checked={enableAudio} onChange={(e) => setEnableAudio(e.target.checked)} />
                  Native audio
                </label>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="rounded-full border border-[var(--borderline)] px-3 py-1.5 text-xs" onClick={() => imageInputRef.current?.click()}>
                Add image
              </button>
              <button type="button" className="rounded-full border border-[var(--borderline)] px-3 py-1.5 text-xs" onClick={() => docInputRef.current?.click()}>
                Add document
              </button>
              <button type="button" className="rounded-full border border-[var(--borderline)] px-3 py-1.5 text-xs" onClick={() => anyInputRef.current?.click()}>
                Attach file
              </button>
              {lastPrompt ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => submitPrompt(lastPrompt, { inputImageUrl: lastImageUrl() })}
                  className="rounded-full border border-[var(--borderline)] px-3 py-1.5 text-xs disabled:opacity-50"
                >
                  Regenerate
                </button>
              ) : null}
            </div>
            <p className={`text-xs ${insufficient ? 'text-[var(--danger)]' : 'text-[var(--muted)]'}`}>
              Estimated {estimatedCredits} credit{estimatedCredits === 1 ? '' : 's'}
              {wallet ? ` · ${wallet.available} available` : ''}
              {routed ? ` · ${routed.provider}` : ''}
            </p>
          </div>
        ) : null}
      </form>

      {emptyHome ? (
        <section className="action-row" aria-label="Quick actions">
          {(actionsOpen ? QUICK_ACTIONS : QUICK_ACTIONS.slice(0, PRIMARY_ACTION_COUNT)).map((action) => {
            const Icon = action.icon;
            const active = capability === action.id;
            return (
              <button
                key={action.id}
                type="button"
                className={`action-chip ${active ? 'is-active' : ''}`}
                onClick={() => applyQuickAction(action)}
                aria-pressed={active}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden />
                <span>{action.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            className="action-chip"
            aria-expanded={actionsOpen}
            onClick={() => setActionsOpen((open) => !open)}
          >
            {actionsOpen ? 'Show less' : 'More'}
          </button>
        </section>
      ) : null}

      {emptyHome ? (
        <section className="upgrade-banner">
          <div>
            <p className="text-sm font-semibold">Unlock more possibilities</p>
            <p className="mt-1 text-xs text-[var(--muted)]">Affordable credit packs starting at ₹49</p>
          </div>
          <Link to="/pricing" className="btn-primary">
            Upgrade Plan
          </Link>
        </section>
      ) : null}
    </div>
  );
}
