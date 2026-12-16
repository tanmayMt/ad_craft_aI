import { useMemo, useState } from 'react';
import { upsertAdminModel } from '../../services/adminService';
import { PrimaryButton, SecondaryButton, Badge, pricingLabel } from './adminUi';

const EXAMPLES = {
  replicate: {
    image: 'black-forest-labs/flux-kontext-pro',
    video: 'bytedance/seedance-2.5',
  },
  fal: {
    image: 'fal-ai/nano-banana/edit',
    video: 'fal-ai/kling-video/v2.5-turbo/pro/image-to-video',
  },
};

export default function AddModelModal({ open, onClose, verifiedCatalog, busy, setBusy, onMessage, onError, onSaved }) {
  const [step, setStep] = useState(1);
  const [form, setForm] = useState({
    provider: 'replicate',
    kind: 'image',
    displayName: '',
    modelId: '',
    docsUrl: '',
  });
  const [matched, setMatched] = useState(null);

  const example = EXAMPLES[form.provider]?.[form.kind] || '';

  const catalogMatch = useMemo(() => {
    const id = form.modelId.trim();
    if (!id) return null;
    return (verifiedCatalog || []).find(
      (m) => m.provider === form.provider && m.modelId === id && m.kind === form.kind
    );
  }, [verifiedCatalog, form.provider, form.modelId, form.kind]);

  if (!open) return null;

  function reset() {
    setStep(1);
    setForm({
      provider: 'replicate',
      kind: 'image',
      displayName: '',
      modelId: '',
      docsUrl: '',
    });
    setMatched(null);
  }

  function close() {
    reset();
    onClose?.();
  }

  function validateFormat() {
    const id = form.modelId.trim();
    if (form.provider === 'replicate' && !/^[a-z0-9._-]+\/[a-z0-9._-]+$/i.test(id)) {
      onError?.('Replicate model IDs look like owner/name (example: black-forest-labs/flux-kontext-pro).');
      return false;
    }
    if (form.provider === 'fal' && !/^fal-ai\/[a-z0-9._\-/]+$/i.test(id)) {
      onError?.('fal.ai model IDs must start with fal-ai/ (example: fal-ai/nano-banana/edit).');
      return false;
    }
    if (form.provider === 'replicate' && id.startsWith('fal-ai/')) {
      onError?.('Do not use fal.ai model IDs with Replicate.');
      return false;
    }
    if (form.provider === 'fal' && !id.startsWith('fal-ai/')) {
      onError?.('Do not use Replicate model IDs with fal.ai.');
      return false;
    }
    if (form.provider === 'gemini' && (id.includes('/') || id.includes(':'))) {
      onError?.('Gemini model IDs look like gemini-3.5-flash-lite.');
      return false;
    }
    if (form.provider === 'runware' && !id.includes(':')) {
      onError?.('Runware model IDs look like bfl:flux@3-image-klein.');
      return false;
    }
    return true;
  }

  function onValidate() {
    onError?.('');
    if (!form.displayName.trim()) {
      onError?.('Enter a display name first.');
      return;
    }
    if (!form.modelId.trim()) {
      onError?.('Enter the official model ID.');
      return;
    }
    if (!validateFormat()) return;
    const hit = catalogMatch;
    setMatched(
      hit || {
        verified: false,
        capabilities: {
          audio: false,
          nativeAudio: false,
          maxDurationSec: null,
          singleRequest: true,
          multiScenePromo: false,
        },
        pricing: { paid: true, note: 'Unverified — do not assume free, audio, or long duration.' },
        warning:
          'This ID is not in the verified catalog. Capabilities are unverified until you document them carefully.',
      }
    );
    if (hit && !form.docsUrl) {
      setForm((f) => ({ ...f, docsUrl: hit.docsUrl || f.docsUrl, displayName: f.displayName || hit.displayName }));
    }
    setStep(7);
    onMessage?.(hit ? 'Matched a verified catalog model.' : 'Format OK — capabilities remain unverified.');
  }

  async function onSave() {
    if (!window.confirm('Save this model to the catalog? Unverified capabilities stay marked as such.')) {
      return;
    }
    setBusy(true);
    onError?.('');
    try {
      const body = {
        provider: form.provider,
        kind: form.kind,
        modelId: form.modelId.trim(),
        displayName: form.displayName.trim(),
        docsUrl: form.docsUrl.trim() || undefined,
        notes: matched?.verified
          ? undefined
          : 'Custom/unverified entry — free, audio, and long-duration support must not be assumed.',
        capabilities: matched?.verified ? matched.capabilities : {
          audio: false,
          nativeAudio: false,
          singleRequest: true,
          multiScenePromo: false,
          inputTypes: form.kind === 'video' ? ['image'] : ['image', 'text'],
        },
        pricing: matched?.verified
          ? matched.pricing
          : { paid: true, note: 'Unverified estimate — not confirmed billing.' },
      };
      await upsertAdminModel(body);
      await onSaved?.();
      onMessage?.('Model saved to catalog.');
      close();
    } catch (err) {
      onError?.(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <button type="button" className="absolute inset-0 bg-black/35" aria-label="Close" onClick={close} />
      <div className="relative w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-[var(--line)] bg-[var(--paper)] shadow-xl p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="display text-3xl">Add New Model</h3>
            <p className="text-sm text-[var(--muted)] mt-1">Step {Math.min(step, 7)} of 7</p>
          </div>
          <SecondaryButton onClick={close}>Close</SecondaryButton>
        </div>

        {step === 1 && (
          <Step
            title="Select AI Provider"
            hint="Choose where this model runs. Model IDs are never shared across providers."
          >
            <select
              className="w-full rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3 py-2.5"
              value={form.provider}
              onChange={(e) => setForm({ ...form, provider: e.target.value, modelId: '' })}
            >
              <option value="replicate">Replicate</option>
              <option value="fal">fal.ai</option>
              <option value="gemini">Google Gemini</option>
              <option value="runware">Runware</option>
            </select>
            <PrimaryButton onClick={() => setStep(2)}>Continue</PrimaryButton>
          </Step>
        )}

        {step === 2 && (
          <Step title="Select Model Type" hint="Image editing or video generation.">
            <select
              className="w-full rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3 py-2.5"
              value={form.kind}
              onChange={(e) => setForm({ ...form, kind: e.target.value, modelId: '' })}
            >
              <option value="image">Image</option>
              <option value="video">Video</option>
              <option value="chat">Chat</option>
              <option value="audio">Audio</option>
            </select>
            <div className="flex gap-2">
              <SecondaryButton onClick={() => setStep(1)}>Back</SecondaryButton>
              <PrimaryButton onClick={() => setStep(3)}>Continue</PrimaryButton>
            </div>
          </Step>
        )}

        {step === 3 && (
          <Step title="Display Name" hint="Friendly name shown to administrators.">
            <input
              className="w-full rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3 py-2.5"
              value={form.displayName}
              onChange={(e) => setForm({ ...form, displayName: e.target.value })}
              placeholder="e.g. Seedance 2.5"
            />
            <div className="flex gap-2">
              <SecondaryButton onClick={() => setStep(2)}>Back</SecondaryButton>
              <PrimaryButton
                onClick={() => {
                  if (!form.displayName.trim()) return onError?.('Enter a display name.');
                  onError?.('');
                  setStep(4);
                }}
              >
                Continue
              </PrimaryButton>
            </div>
          </Step>
        )}

        {step === 4 && (
          <Step
            title="Official Model ID"
            hint={`Example for ${form.provider === 'fal' ? 'fal.ai' : 'Replicate'} ${form.kind}: ${example}`}
          >
            <input
              className="w-full rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3 py-2.5 font-mono text-sm"
              value={form.modelId}
              onChange={(e) => setForm({ ...form, modelId: e.target.value })}
              placeholder={example}
            />
            <div className="flex gap-2">
              <SecondaryButton onClick={() => setStep(3)}>Back</SecondaryButton>
              <PrimaryButton
                onClick={() => {
                  if (!form.modelId.trim()) return onError?.('Enter the official model ID.');
                  if (!validateFormat()) return;
                  onError?.('');
                  setStep(5);
                }}
              >
                Continue
              </PrimaryButton>
            </div>
          </Step>
        )}

        {step === 5 && (
          <Step
            title="Documentation URL"
            hint="Link to the official provider model page. Required for custom models."
          >
            <input
              className="w-full rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3 py-2.5"
              value={form.docsUrl}
              onChange={(e) => setForm({ ...form, docsUrl: e.target.value })}
              placeholder={
                form.provider === 'fal'
                  ? 'https://fal.ai/models/...'
                  : 'https://replicate.com/owner/name'
              }
            />
            <div className="flex gap-2">
              <SecondaryButton onClick={() => setStep(4)}>Back</SecondaryButton>
              <PrimaryButton onClick={() => setStep(6)}>Continue</PrimaryButton>
            </div>
          </Step>
        )}

        {step === 6 && (
          <Step
            title="Validate Model"
            hint="We match against the verified catalog when possible. Free usage, native audio, and 29s support are never assumed."
          >
            <p className="text-sm text-[var(--muted)]">
              Provider: <strong className="text-[var(--ink)]">{form.provider}</strong>
              <br />
              Type: <strong className="text-[var(--ink)]">{form.kind}</strong>
              <br />
              ID: <strong className="text-[var(--ink)] font-mono text-xs">{form.modelId}</strong>
            </p>
            <div className="flex gap-2">
              <SecondaryButton onClick={() => setStep(5)}>Back</SecondaryButton>
              <PrimaryButton onClick={onValidate}>Validate Model</PrimaryButton>
            </div>
          </Step>
        )}

        {step === 7 && matched && (
          <Step title="Review & Save" hint="Confirm capabilities before activation.">
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3 text-sm space-y-2">
              <div className="flex flex-wrap gap-2">
                {matched.verified || catalogMatch ? (
                  <Badge tone="ok">Verified capabilities</Badge>
                ) : (
                  <Badge tone="warn">Unverified</Badge>
                )}
                {(matched.pricing?.paid !== false) && <Badge tone="accent">Paid (assumed)</Badge>}
              </div>
              {matched.warning ? (
                <p className="text-xs text-amber-200">{matched.warning}</p>
              ) : null}
              <ul className="text-xs text-[var(--muted)] space-y-1">
                <li>
                  Audio:{' '}
                  {matched.capabilities?.audio || matched.capabilities?.nativeAudio
                    ? 'Yes (documented)'
                    : 'No / not verified'}
                </li>
                <li>
                  Duration: {matched.capabilities?.minDurationSec ?? '—'}–
                  {matched.capabilities?.maxDurationSec ?? '—'}s
                </li>
                <li>
                  Single-request long promo:{' '}
                  {matched.capabilities?.singleRequest && !matched.capabilities?.multiScenePromo
                    ? 'Native single request (if duration allows)'
                    : matched.capabilities?.multiScenePromo
                      ? 'Uses multi-scene stitching when longer than native clip'
                      : 'Not verified'}
                </li>
                <li>Pricing: {pricingLabel(matched.pricing)}</li>
              </ul>
            </div>
            <div className="flex gap-2">
              <SecondaryButton onClick={() => setStep(6)}>Back</SecondaryButton>
              <PrimaryButton disabled={busy} onClick={onSave}>
                Save model
              </PrimaryButton>
            </div>
          </Step>
        )}
      </div>
    </div>
  );
}

function Step({ title, hint, children }) {
  return (
    <div className="space-y-3">
      <div>
        <p className="font-medium">{title}</p>
        {hint ? <p className="text-xs text-[var(--muted)] mt-1">{hint}</p> : null}
      </div>
      {children}
    </div>
  );
}
