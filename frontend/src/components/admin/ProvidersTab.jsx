import { useEffect, useMemo, useState } from 'react';
import { updateProviderRouting } from '../../services/adminService';
import {
  SectionCard,
  PrimaryButton,
  Badge,
  capabilitySummary,
  pricingLabel,
  providerLabel,
} from './adminUi';

export default function ProvidersTab({ data, busy, setBusy, onMessage, onError, onReload }) {
  const [imageProvider, setImageProvider] = useState('replicate');
  const [videoProvider, setVideoProvider] = useState('replicate');
  const [imageModelId, setImageModelId] = useState('');
  const [videoModelId, setVideoModelId] = useState('');
  const [replicatePaid, setReplicatePaid] = useState(false);
  const [falPaid, setFalPaid] = useState(false);
  const [freeOnly, setFreeOnly] = useState(false);

  useEffect(() => {
    if (!data) return;
    setImageProvider(data.routing.imageProvider);
    setVideoProvider(data.routing.videoProvider);
    setImageModelId(data.routing.imageModelId);
    setVideoModelId(data.routing.videoModelId);
    const rep = data.paid?.replicate;
    const fal = data.paid?.fal;
    setReplicatePaid(Boolean(rep?.adminEnabled ?? data.paid?.replicateAuthorized));
    setFalPaid(Boolean(fal?.adminEnabled ?? data.paid?.falAuthorized));
    setFreeOnly(Boolean(data.paid?.freeOnlyMode ?? data.effective?.freeOnlyMode));
  }, [data]);

  const imageModels = useMemo(
    () =>
      (data?.models || []).filter(
        (m) => m.provider === imageProvider && m.kind === 'image' && m.enabled
      ),
    [data, imageProvider]
  );
  const videoModels = useMemo(
    () =>
      (data?.models || []).filter(
        (m) => m.provider === videoProvider && m.kind === 'video' && m.enabled
      ),
    [data, videoProvider]
  );

  function modelForProvider(provider, kind) {
    const prefs = data?.routing?.providerModelPrefs?.[provider];
    const preferred = kind === 'image' ? prefs?.imageModelId : prefs?.videoModelId;
    const defaults = data?.routing?.defaults?.[provider];
    const fallback = kind === 'image' ? defaults?.image : defaults?.video;
    const list = (data?.models || []).filter(
      (m) => m.provider === provider && m.kind === kind && m.enabled
    );
    if (preferred && list.some((m) => m.modelId === preferred)) return preferred;
    if (fallback && list.some((m) => m.modelId === fallback)) return fallback;
    return list[0]?.modelId || '';
  }

  function onImageProviderChange(next) {
    setImageProvider(next);
    setImageModelId(modelForProvider(next, 'image'));
  }

  function onVideoProviderChange(next) {
    setVideoProvider(next);
    setVideoModelId(modelForProvider(next, 'video'));
  }

  useEffect(() => {
    if (!data) return;
    if (imageModelId && !imageModels.some((m) => m.modelId === imageModelId)) {
      setImageModelId(modelForProvider(imageProvider, 'image'));
    }
    if (videoModelId && !videoModels.some((m) => m.modelId === videoModelId)) {
      setVideoModelId(modelForProvider(videoProvider, 'video'));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageProvider, videoProvider, data, imageModels.length, videoModels.length]);

  const selectedImage =
    imageModels.find((m) => m.modelId === imageModelId) || data?.activeModels?.image;
  const selectedVideo =
    videoModels.find((m) => m.modelId === videoModelId) || data?.activeModels?.video;
  const imageCaps = capabilitySummary(selectedImage);
  const videoCaps = capabilitySummary(selectedVideo);

  const replicateOk = data?.connections?.replicate?.connected;
  const falConfigured = data?.connections?.fal?.configured;
  const repPaid = data?.paid?.replicate;
  const falPaidMeta = data?.paid?.fal;
  const effective = data?.effective || {};

  function confirmEnablePaid(providerLabelText) {
    return window.confirm(
      `Enable paid ${providerLabelText} usage?\n\n` +
        'This authorizes billed API calls for new generation jobs. ' +
        'Existing jobs are unchanged. Paid usage is never enabled automatically.'
    );
  }

  function onToggleReplicatePaid(next) {
    if (next && !replicatePaid && !confirmEnablePaid('Replicate')) return;
    setReplicatePaid(next);
  }

  function onToggleFalPaid(next) {
    if (next && !falPaid && !confirmEnablePaid('fal.ai')) return;
    setFalPaid(next);
  }

  async function save(e) {
    e.preventDefault();
    if (
      !window.confirm(
        'Apply these provider and model settings to new generation jobs? Existing jobs keep their original provider.'
      )
    ) {
      return;
    }
    setBusy(true);
    onError?.('');
    try {
      const safeImage = imageModels.some((m) => m.modelId === imageModelId)
        ? imageModelId
        : modelForProvider(imageProvider, 'image');
      const safeVideo = videoModels.some((m) => m.modelId === videoModelId)
        ? videoModelId
        : modelForProvider(videoProvider, 'video');
      await updateProviderRouting({
        imageProvider,
        videoProvider,
        activeImageModelId: safeImage,
        activeVideoModelId: safeVideo,
        replicatePaidAuthorized: replicatePaid,
        falPaidAuthorized: falPaid,
        freeOnlyMode: freeOnly,
      });
      await onReload?.();
      onMessage?.(
        'Provider settings saved. New generations use the updated configuration immediately.'
      );
    } catch (err) {
      onError?.(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (!data) {
    return <p className="text-sm text-[var(--muted)]">Loading providers…</p>;
  }

  return (
    <form onSubmit={save} className="space-y-6">
      <div className="rounded-2xl border border-[var(--line)] bg-white/40 px-4 py-3 text-sm space-y-2">
        <p className="font-medium">Effective configuration (used by new jobs now)</p>
        <p className="text-[var(--muted)]">
          Image: {providerLabel(effective.imageProvider || data.routing.imageProvider)} ·{' '}
          {effective.imageModelId || data.routing.imageModelId || '—'}
          <span className="mx-2">|</span>
          Video: {providerLabel(effective.videoProvider || data.routing.videoProvider)} ·{' '}
          {effective.videoModelId || data.routing.videoModelId || '—'}
        </p>
        <p className="text-xs text-[var(--muted)]">
          Paid Replicate:{' '}
          <strong className="text-[var(--ink)]">
            {effective.replicatePaidAuthorized || data.paid?.replicateAuthorized
              ? 'authorized'
              : 'blocked'}
          </strong>
          {' · '}
          Paid fal.ai:{' '}
          <strong className="text-[var(--ink)]">
            {effective.falPaidAuthorized || data.paid?.falAuthorized ? 'authorized' : 'blocked'}
          </strong>
          {' · '}
          Free Only Mode:{' '}
          <strong className="text-[var(--ink)]">
            {effective.freeOnlyMode || data.paid?.freeOnlyMode ? 'on' : 'off'}
          </strong>
        </p>
        <FreeCreditsSummary freeCredits={data.freeCredits} />
      </div>

      <div className="grid lg:grid-cols-2 gap-5">
        <SectionCard title="Image generation" description="Provider and model for new image jobs.">
          <label className="block text-sm">
            Provider
            <select
              className="mt-1 w-full rounded-xl border border-[var(--line)] bg-white/80 px-3 py-2.5"
              value={imageProvider}
              onChange={(e) => onImageProviderChange(e.target.value)}
            >
              <option value="replicate">Replicate</option>
              <option value="fal">fal.ai</option>
            </select>
          </label>
          <label className="block text-sm">
            Model
            <select
              className="mt-1 w-full rounded-xl border border-[var(--line)] bg-white/80 px-3 py-2.5"
              value={
                imageModels.some((m) => m.modelId === imageModelId)
                  ? imageModelId
                  : imageModels[0]?.modelId || ''
              }
              onChange={(e) => setImageModelId(e.target.value)}
            >
              {imageModels.map((m) => (
                <option key={m.modelId} value={m.modelId}>
                  {m.displayName}
                </option>
              ))}
            </select>
            <span className="mt-1 block text-xs text-[var(--muted)]">
              Only {providerLabel(imageProvider)} image models are listed
            </span>
          </label>
          <ModelMeta
            model={selectedImage}
            caps={imageCaps}
            connection={
              imageProvider === 'replicate'
                ? replicateOk
                  ? 'Connected'
                  : 'Check API Keys'
                : falConfigured
                  ? 'Key configured'
                  : 'Key missing'
            }
          />
        </SectionCard>

        <SectionCard title="Video generation" description="Provider and model for new video jobs.">
          <label className="block text-sm">
            Provider
            <select
              className="mt-1 w-full rounded-xl border border-[var(--line)] bg-white/80 px-3 py-2.5"
              value={videoProvider}
              onChange={(e) => onVideoProviderChange(e.target.value)}
            >
              <option value="replicate">Replicate</option>
              <option value="fal">fal.ai</option>
            </select>
          </label>
          <label className="block text-sm">
            Model
            <select
              className="mt-1 w-full rounded-xl border border-[var(--line)] bg-white/80 px-3 py-2.5"
              value={
                videoModels.some((m) => m.modelId === videoModelId)
                  ? videoModelId
                  : videoModels[0]?.modelId || ''
              }
              onChange={(e) => setVideoModelId(e.target.value)}
            >
              {videoModels.map((m) => (
                <option key={m.modelId} value={m.modelId}>
                  {m.displayName}
                </option>
              ))}
            </select>
            <span className="mt-1 block text-xs text-[var(--muted)]">
              Only {providerLabel(videoProvider)} video models are listed
            </span>
          </label>
          <ModelMeta
            model={selectedVideo}
            caps={videoCaps}
            connection={
              videoProvider === 'replicate'
                ? replicateOk
                  ? 'Connected'
                  : 'Check API Keys'
                : falConfigured
                  ? 'Key configured'
                  : 'Key missing'
            }
          />
        </SectionCard>
      </div>

      <SectionCard
        title="Paid usage authorization"
        description="Admin Dashboard is the source of truth. Enabling paid usage requires explicit confirmation. Credentials never turn paid flags on."
      >
        <label className="flex items-start gap-3 text-sm rounded-2xl border border-[var(--line)] bg-white/40 px-3 py-3 mb-3">
          <input
            type="checkbox"
            className="mt-1"
            checked={freeOnly}
            onChange={(e) => setFreeOnly(e.target.checked)}
          />
          <span>
            <span className="font-medium">Free Only Mode</span>
            <span className="block text-xs text-[var(--muted)] mt-0.5">
              Uses free/trial credits where possible. Replicate balances are not on the Account API —
              Free Only still allows attempts until Replicate rejects for billing. fal prepaid
              balances are never spent. Never invents credit numbers. Existing jobs and successful
              scenes are unchanged.
            </span>
          </span>
        </label>

        <div className="flex flex-col gap-3">
          <PaidToggle
            label="Allow paid Replicate usage"
            checked={replicatePaid}
            adminEnabled={repPaid?.adminEnabled}
            effective={repPaid?.effective ?? data.paid?.replicateAuthorized}
            freeOnly={freeOnly}
            onChange={onToggleReplicatePaid}
          />
          <PaidToggle
            label="Allow paid fal.ai usage"
            checked={falPaid}
            adminEnabled={falPaidMeta?.adminEnabled}
            effective={falPaidMeta?.effective ?? data.paid?.falAuthorized}
            freeOnly={freeOnly}
            onChange={onToggleFalPaid}
          />
        </div>
        <PrimaryButton type="submit" disabled={busy}>
          Save Changes
        </PrimaryButton>
      </SectionCard>
    </form>
  );
}

function FreeCreditsSummary({ freeCredits }) {
  if (!freeCredits) return null;
  const rep = freeCredits.replicate;
  const fal = freeCredits.fal;
  return (
    <div className="pt-1 space-y-1 text-xs text-[var(--muted)]">
      <p>
        Replicate free credits:{' '}
        <strong className="text-[var(--ink)]">{rep?.display || 'Unavailable via API'}</strong>
        {rep?.note ? <span className="block mt-0.5">{rep.note}</span> : null}
      </p>
      <p>
        fal.ai free credits:{' '}
        <strong className="text-[var(--ink)]">{fal?.display || 'Unavailable via API'}</strong>
        {fal?.prepaidBalanceUsd != null ? (
          <span className="block mt-0.5">
            Prepaid balance (not free trial): {fal.currency || 'USD'}{' '}
            {Number(fal.prepaidBalanceUsd).toFixed(2)} — never spent in Free Only Mode.
          </span>
        ) : null}
        {fal?.note ? <span className="block mt-0.5">{fal.note}</span> : null}
      </p>
      <p className="text-[10px]">{freeCredits.note}</p>
    </div>
  );
}

function PaidToggle({ label, checked, adminEnabled, effective, freeOnly, onChange }) {
  return (
    <div className="rounded-2xl border border-[var(--line)] bg-white/40 px-3 py-3 text-sm space-y-2">
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
        />
        {label}
      </label>
      <div className="flex flex-wrap gap-2 text-[10px]">
        <Badge tone={adminEnabled ? 'accent' : 'neutral'}>
          Admin: {adminEnabled ? 'on' : 'off'}
        </Badge>
        <Badge tone={effective ? 'ok' : 'warn'}>
          Effective: {effective ? 'authorized' : 'blocked'}
        </Badge>
        {freeOnly ? <Badge tone="danger">Free Only Mode</Badge> : null}
      </div>
    </div>
  );
}

function ModelMeta({ model, caps, connection }) {
  return (
    <div className="rounded-2xl border border-[var(--line)] bg-white/40 p-3 text-xs space-y-2">
      <div className="flex flex-wrap gap-2">
        {model?.verified ? <Badge tone="ok">Verified</Badge> : <Badge tone="warn">Custom</Badge>}
        <Badge>{connection}</Badge>
      </div>
      <p>
        <span className="text-[var(--muted)]">Capabilities:</span> duration {caps.duration} · audio{' '}
        {caps.audio}
        {caps.caps?.singleRequest && !caps.caps?.multiScenePromo
          ? ' · single-request clip'
          : caps.caps?.multiScenePromo
            ? ' · multi-scene promo supported'
            : ''}
      </p>
      <p>
        <span className="text-[var(--muted)]">Estimated pricing:</span> {pricingLabel(model?.pricing)}
      </p>
      {model?.docsUrl ? (
        <a href={model.docsUrl} target="_blank" rel="noreferrer" className="text-[var(--accent)]">
          Official documentation
        </a>
      ) : null}
    </div>
  );
}
