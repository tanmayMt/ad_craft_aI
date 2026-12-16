import { useEffect, useState } from 'react';
import {
  getApiKeys,
  createApiKey,
  updateApiKey,
  enableApiKey,
  disableApiKey,
  activateApiKey,
  deleteApiKey,
  testApiKey,
  revealApiKey,
} from '../../services/adminService';
import { SectionCard, Badge, PrimaryButton, SecondaryButton, providerLabel } from './adminUi';
import PasswordInput from '../PasswordInput';

function ActiveToggle({ checked, disabled, onChange }) {
  return (
    <label
      className={`inline-flex items-center gap-2 select-none ${
        disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
      }`}
    >
      <span className="text-xs font-medium text-[var(--muted)]">Set Active</span>
      <span className="relative inline-flex h-6 w-11 shrink-0 items-center">
        <input
          type="checkbox"
          className="peer sr-only"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange?.(e.target.checked)}
          aria-label="Set Active"
        />
        <span
          className={`absolute inset-0 rounded-full transition-colors ${
            checked ? 'bg-[var(--accent)]' : 'bg-black/15'
          }`}
        />
        <span
          className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </span>
      <span
        className={`text-xs font-semibold ${
          checked ? 'text-[var(--accent-deep)]' : 'text-[var(--muted)]'
        }`}
      >
        {checked ? 'Active' : 'Inactive'}
      </span>
    </label>
  );
}

function EyeIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <circle cx="12" cy="12" r="2.75" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

function EyeOffIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M3 3l18 18M10.5 6.3C11 6.2 11.5 6 12 6c6 0 9.5 6 9.5 6a16.6 16.6 0 0 1-3.2 3.4M6.3 6.3A16.3 16.3 0 0 0 2.5 12S6 18.5 12 18.5c1.4 0 2.7-.3 3.9-.8"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path
        d="M9.9 9.9A2.75 2.75 0 0 0 14 14"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

function formatDate(value) {
  if (!value) return '—';
  try {
    return new Date(value).toLocaleString(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  } catch {
    return '—';
  }
}

export default function ApiKeysTab({ busy, setBusy, onMessage, onError, onReload }) {
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);

  async function reloadKeys() {
    setLoading(true);
    try {
      const data = await getApiKeys();
      setDashboard(data);
    } catch (err) {
      onError?.(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    reloadKeys();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function afterChange(message) {
    await reloadKeys();
    await onReload?.();
    if (message) onMessage?.(message);
  }

  if (loading && !dashboard) {
    return <p className="text-sm text-[var(--muted)]">Loading API keys…</p>;
  }

  return (
    <div className="space-y-6">
      <SectionCard
        title="API Keys"
        description="Manage Replicate, fal.ai, Gemini, and Runware keys. Choose which key is active for new jobs. Existing jobs keep working with the key they started on."
      >
        <p className="text-xs text-[var(--muted)]">
          Keys are stored encrypted. Full values stay hidden until you confirm your Admin password.
          Keys are never rotated automatically.
        </p>
      </SectionCard>

      <ProviderKeysPanel
        provider="replicate"
        title="Replicate"
        keys={dashboard?.keys?.replicate || []}
        busy={busy}
        setBusy={setBusy}
        onMessage={onMessage}
        onError={onError}
        onChanged={afterChange}
      />

      <ProviderKeysPanel
        provider="fal"
        title="fal.ai"
        keys={dashboard?.keys?.fal || []}
        busy={busy}
        setBusy={setBusy}
        onMessage={onMessage}
        onError={onError}
        onChanged={afterChange}
      />
      <ProviderKeysPanel
        provider="gemini"
        title="Google Gemini"
        keys={dashboard?.keys?.gemini || []}
        busy={busy}
        setBusy={setBusy}
        onMessage={onMessage}
        onError={onError}
        onChanged={afterChange}
      />
      <ProviderKeysPanel
        provider="runware"
        title="Runware"
        keys={dashboard?.keys?.runware || []}
        busy={busy}
        setBusy={setBusy}
        onMessage={onMessage}
        onError={onError}
        onChanged={afterChange}
      />
    </div>
  );
}

function ProviderKeysPanel({
  provider,
  title,
  keys,
  busy,
  setBusy,
  onMessage,
  onError,
  onChanged,
}) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [value, setValue] = useState('');

  async function onAdd(e) {
    e.preventDefault();
    if (!name.trim() || !value.trim()) {
      onError?.('Enter a name and API key.');
      return;
    }
    setBusy(true);
    onError?.('');
    try {
      await createApiKey({ provider, name: name.trim(), value: value.trim() });
      setName('');
      setValue('');
      setAdding(false);
      await onChanged?.(`${title}: key added.`);
    } catch (err) {
      onError?.(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SectionCard
      title={title}
      description={`Active key is used for new ${providerLabel(provider)} jobs.`}
      actions={
        !adding ? (
          <PrimaryButton type="button" disabled={busy} onClick={() => setAdding(true)}>
            Add key
          </PrimaryButton>
        ) : null
      }
    >
      {adding && (
        <form
          onSubmit={onAdd}
          className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-3 mb-4"
        >
          <label className="block text-sm">
            <span className="font-medium">Name</span>
            <input
              className="mt-1 w-full rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3 py-2.5"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Production"
              maxLength={80}
              required
            />
          </label>
          <label className="block text-sm">
            <span className="font-medium">API key</span>
            <input
              type="password"
              autoComplete="off"
              className="mt-1 w-full rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3 py-2.5 font-mono text-sm"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder={
                provider === 'replicate'
                  ? 'r8_…'
                  : provider === 'fal'
                    ? 'Paste fal.ai key'
                    : provider === 'gemini'
                      ? 'Paste Gemini API key'
                      : 'Paste Runware API key'
              }
              required
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <PrimaryButton type="submit" disabled={busy}>
              Save key
            </PrimaryButton>
            <SecondaryButton
              type="button"
              disabled={busy}
              onClick={() => {
                setAdding(false);
                setName('');
                setValue('');
              }}
            >
              Cancel
            </SecondaryButton>
          </div>
        </form>
      )}

      {keys.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">No keys yet. Add one to get started.</p>
      ) : (
        <ul className="space-y-3">
          {keys.map((key) => (
            <ApiKeyCard
              key={key.id}
              item={key}
              busy={busy}
              setBusy={setBusy}
              onMessage={onMessage}
              onError={onError}
              onChanged={onChanged}
            />
          ))}
        </ul>
      )}
    </SectionCard>
  );
}

function ApiKeyCard({ item, busy, setBusy, onMessage, onError, onChanged }) {
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState(item.name);
  const [editValue, setEditValue] = useState('');
  const [revealed, setRevealed] = useState(null);
  const [showSecret, setShowSecret] = useState(false);
  const [reauthOpen, setReauthOpen] = useState(false);
  const [password, setPassword] = useState('');

  useEffect(() => {
    setEditName(item.name);
  }, [item.name]);

  async function run(action, successMessage) {
    setBusy(true);
    onError?.('');
    try {
      await action();
      await onChanged?.(successMessage);
    } catch (err) {
      onError?.(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function onSaveEdit(e) {
    e.preventDefault();
    await run(
      () =>
        updateApiKey(item.id, {
          name: editName.trim(),
          ...(editValue.trim() ? { value: editValue.trim() } : {}),
        }),
      'API key updated.'
    );
    setEditing(false);
    setEditValue('');
    setRevealed(null);
    setShowSecret(false);
  }

  async function onReveal(e) {
    e.preventDefault();
    setBusy(true);
    onError?.('');
    try {
      const data = await revealApiKey(item.id, password);
      setRevealed(data.value);
      setShowSecret(true);
      setReauthOpen(false);
      setPassword('');
      onMessage?.('Key revealed. Keep it private.');
    } catch (err) {
      onError?.(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function onCopy() {
    const text = revealed;
    if (!text) {
      setReauthOpen(true);
      onMessage?.('Confirm your password to reveal the key before copying.');
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      onMessage?.('API key copied.');
    } catch {
      onError?.('Could not copy to clipboard.');
    }
  }

  async function onTest() {
    setBusy(true);
    onError?.('');
    try {
      const result = await testApiKey(item.id);
      await onChanged?.(
        result.test?.ok
          ? `${item.name}: connected`
          : `${item.name}: ${result.test?.error || 'connection failed'}`
      );
    } catch (err) {
      onError?.(err.message);
    } finally {
      setBusy(false);
    }
  }

  const statusTone = item.lastTestOk === true ? 'ok' : item.lastTestOk === false ? 'danger' : 'neutral';
  const statusLabel =
    item.lastTestOk === true
      ? 'Connected'
      : item.lastTestOk === false
        ? 'Failed'
        : 'Not tested';

  async function onActiveToggle(next) {
    if (next === item.isActive) return;
    if (!next && item.isActive) {
      onMessage?.('Turn on Set Active on another key to switch. One key must stay active per provider.');
      return;
    }
    if (!item.enabled) {
      onError?.('Enable this key before setting it active.');
      return;
    }
    await run(
      () => activateApiKey(item.id),
      `${item.name} is now Active. Previous active key for this provider was deactivated. New jobs use this key immediately.`
    );
  }

  return (
    <li className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-medium text-base truncate">{item.name}</p>
            <Badge tone={item.isActive ? 'accent' : 'neutral'}>
              {item.isActive ? 'Active' : 'Inactive'}
            </Badge>
            {!item.enabled ? <Badge tone="warn">Disabled</Badge> : null}
            <Badge tone={statusTone}>{statusLabel}</Badge>
          </div>
          <p className="font-mono text-sm text-[var(--ink)]">
            {showSecret && revealed ? revealed : item.masked}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <ActiveToggle
            checked={Boolean(item.isActive)}
            disabled={busy || (!item.enabled && !item.isActive)}
            onChange={onActiveToggle}
          />
          <button
            type="button"
            className="inline-flex items-center justify-center rounded-full border border-[var(--line)] p-2 hover:bg-[var(--recessed)] disabled:opacity-60"
            disabled={busy}
            aria-label={showSecret ? 'Hide API key' : 'Show API key'}
            title={showSecret ? 'Hide API key' : 'Show API key'}
            onClick={() => {
              if (showSecret) {
                setShowSecret(false);
                return;
              }
              if (revealed) {
                setShowSecret(true);
                return;
              }
              setReauthOpen(true);
            }}
          >
            {showSecret ? <EyeOffIcon /> : <EyeIcon />}
          </button>
          <SecondaryButton disabled={busy} onClick={onCopy}>
            Copy
          </SecondaryButton>
        </div>
      </div>

      <dl className="grid sm:grid-cols-2 gap-2 text-xs text-[var(--muted)]">
        <div>
          <dt>Balance / usage</dt>
          <dd className="text-[var(--ink)] font-medium">{item.balance?.display || 'Unavailable via API'}</dd>
          {item.balance?.note ? <dd className="mt-0.5">{item.balance.note}</dd> : null}
        </div>
        <div>
          <dt>Connection</dt>
          <dd className="text-[var(--ink)] font-medium">
            {item.lastTestMessage || statusLabel}
            {item.lastTestedAt ? ` · ${formatDate(item.lastTestedAt)}` : ''}
          </dd>
        </div>
        <div>
          <dt>Last used</dt>
          <dd className="text-[var(--ink)]">{formatDate(item.lastUsedAt)}</dd>
        </div>
        <div>
          <dt>Created</dt>
          <dd className="text-[var(--ink)]">{formatDate(item.createdAt)}</dd>
        </div>
      </dl>

      {reauthOpen && (
        <form
          onSubmit={onReveal}
          className="rounded-xl border border-[var(--line)] bg-[var(--canvas)] p-3 space-y-2"
        >
          <p className="text-sm font-medium">Confirm Admin password to show this key</p>
          <PasswordInput
            autoComplete="current-password"
            inputClassName="w-full rounded-xl border border-[var(--line)] bg-[var(--canvas)] py-2 pl-3 pr-11 text-sm focus:outline-none focus:border-[var(--forest)]"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Admin password"
            required
          />
          <div className="flex flex-wrap gap-2">
            <PrimaryButton type="submit" disabled={busy}>
              Unlock
            </PrimaryButton>
            <SecondaryButton
              type="button"
              disabled={busy}
              onClick={() => {
                setReauthOpen(false);
                setPassword('');
              }}
            >
              Cancel
            </SecondaryButton>
          </div>
        </form>
      )}

      {editing ? (
        <form onSubmit={onSaveEdit} className="space-y-2 border-t border-[var(--line)] pt-3">
          <label className="block text-sm">
            Name
            <input
              className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              required
            />
          </label>
          <label className="block text-sm">
            New API key <span className="text-[var(--muted)]">(optional)</span>
            <input
              type="password"
              autoComplete="off"
              className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2 font-mono text-sm"
              value={editValue}
              onChange={(e) => setEditValue(e.target.value)}
              placeholder="Leave blank to keep current secret"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <PrimaryButton type="submit" disabled={busy}>
              Save changes
            </PrimaryButton>
            <SecondaryButton
              type="button"
              disabled={busy}
              onClick={() => {
                setEditing(false);
                setEditValue('');
              }}
            >
              Cancel
            </SecondaryButton>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2 border-t border-[var(--line)] pt-3">
          <SecondaryButton disabled={busy} onClick={onTest}>
            Test connection
          </SecondaryButton>
          <SecondaryButton disabled={busy} onClick={() => setEditing(true)}>
            Edit
          </SecondaryButton>
          {item.enabled ? (
            <SecondaryButton
              disabled={busy || item.isActive}
              onClick={() =>
                run(() => disableApiKey(item.id), `${item.name} disabled.`)
              }
            >
              Disable
            </SecondaryButton>
          ) : (
            <SecondaryButton
              disabled={busy}
              onClick={() => run(() => enableApiKey(item.id), `${item.name} enabled.`)}
            >
              Enable
            </SecondaryButton>
          )}
          <SecondaryButton
            danger
            disabled={busy}
            onClick={() => {
              if (!window.confirm(`Delete “${item.name}”? This cannot be undone.`)) return;
              run(() => deleteApiKey(item.id), 'API key deleted.');
            }}
          >
            Delete
          </SecondaryButton>
        </div>
      )}
    </li>
  );
}
