import { useState } from 'react';
import {
  testProviderCredential,
  saveProviderCredential,
  restoreCredentialEnv,
  removeDatabaseCredential,
} from '../../services/adminService';
import { SecondaryButton } from './adminUi';

/**
 * Replicate / fal credential card — never shows full secrets.
 */
export default function CredentialCard({
  title,
  provider,
  masked,
  source,
  encryptedAtRest,
  busy,
  setBusy,
  onMessage,
  onError,
  onSaved,
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const [lastTest, setLastTest] = useState(null);

  async function onTest() {
    setBusy(true);
    onError?.('');
    try {
      const result = await testProviderCredential(provider, value.trim() || undefined);
      setLastTest(result);
      onMessage?.(
        result.ok
          ? `${title}: connection OK${value.trim() ? ' (not saved yet)' : ''}`
          : `${title}: failed — ${result.error || 'unknown'}`
      );
    } catch (err) {
      onError?.(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function onSave() {
    if (!value.trim()) {
      onError?.('Enter a full API credential before saving.');
      return;
    }
    if (!window.confirm(`Save a new ${title}? Previous working credentials stay until this validates.`)) {
      return;
    }
    setBusy(true);
    onError?.('');
    try {
      const test = await testProviderCredential(provider, value.trim());
      setLastTest(test);
      if (!test.ok) {
        onError?.(test.error || 'Credential validation failed. Previous credentials kept.');
        return;
      }
      await saveProviderCredential(provider, value.trim());
      setValue('');
      setEditing(false);
      await onSaved?.();
      onMessage?.(
        `${title} saved${encryptedAtRest ? ' (encrypted at rest)' : ''}. Applied to new jobs immediately.`
      );
    } catch (err) {
      onError?.(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function onRestoreEnv() {
    if (!window.confirm(`Restore environment default for ${title}?`)) return;
    setBusy(true);
    onError?.('');
    try {
      await restoreCredentialEnv(provider);
      setEditing(false);
      setValue('');
      await onSaved?.();
      onMessage?.(`${title}: restored environment default.`);
    } catch (err) {
      onError?.(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function onRemoveDb() {
    if (!window.confirm(`Remove Admin-stored ${title}? Environment default will be used if set.`)) {
      return;
    }
    setBusy(true);
    try {
      await removeDatabaseCredential(provider);
      setEditing(false);
      setValue('');
      await onSaved?.();
      onMessage?.(`${title}: Admin database credential removed.`);
    } catch (err) {
      onError?.(err.message);
    } finally {
      setBusy(false);
    }
  }

  const sourceLabel =
    source === 'admin' || source === 'database'
      ? 'Admin Configuration'
      : source === 'environment'
        ? 'Environment Default'
        : 'Not set';

  return (
    <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5 space-y-3 text-sm">
      <div>
        <p className="font-medium text-base">{title}</p>
        <dl className="mt-3 grid gap-2 text-xs text-[var(--muted)]">
          <div className="flex flex-wrap gap-x-2">
            <dt>Masked key</dt>
            <dd className="font-medium text-[var(--ink)]">{masked || 'not set'}</dd>
          </div>
          <div className="flex flex-wrap gap-x-2">
            <dt>Source</dt>
            <dd className="text-[var(--ink)]">{sourceLabel}</dd>
          </div>
          <div className="flex flex-wrap gap-x-2">
            <dt>Storage</dt>
            <dd className="text-[var(--ink)]">
              {encryptedAtRest
                ? 'Encrypted at rest (AES-256-GCM) when stored in Admin'
                : 'Uses environment variable (not Admin-encrypted storage)'}
            </dd>
          </div>
        </dl>
      </div>

      {!editing ? (
        <SecondaryButton disabled={busy} onClick={() => setEditing(true)}>
          Update API Key
        </SecondaryButton>
      ) : (
        <div className="space-y-2">
          <input
            type="password"
            autoComplete="off"
            className="w-full rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3 py-2 text-sm"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="Paste full credential (never shown again)"
          />
          <div className="flex flex-wrap gap-2">
            <SecondaryButton disabled={busy} onClick={onTest}>
              Test Connection
            </SecondaryButton>
            <button
              type="button"
              disabled={busy || !value.trim()}
              onClick={onSave}
              className="rounded-full bg-[var(--ink)] text-white px-4 py-2 text-sm disabled:opacity-60"
            >
              Save
            </button>
            <SecondaryButton
              disabled={busy}
              onClick={() => {
                setEditing(false);
                setValue('');
              }}
            >
              Cancel
            </SecondaryButton>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {!editing ? (
          <SecondaryButton disabled={busy} onClick={onTest}>
            Test Connection
          </SecondaryButton>
        ) : null}
        <SecondaryButton disabled={busy} onClick={onRestoreEnv}>
          Restore Environment Default
        </SecondaryButton>
        {source === 'admin' || source === 'database' ? (
          <SecondaryButton disabled={busy} danger onClick={onRemoveDb}>
            Remove Admin credential
          </SecondaryButton>
        ) : null}
      </div>

      {lastTest && (
        <p className="text-xs text-[var(--muted)]">
          Connection status: {lastTest.ok ? 'Connected' : 'Failed'}
          {lastTest.error ? ` — ${lastTest.error}` : ''}
          {lastTest.account?.username ? ` · @${lastTest.account.username}` : ''}
        </p>
      )}
    </div>
  );
}
