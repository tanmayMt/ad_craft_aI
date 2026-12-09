import { updateAdminSettings, updateUserLimits } from '../../services/adminService';
import {
  SectionCard,
  NumField,
  ToggleField,
  PrimaryButton,
  StatCard,
  providerLabel,
} from './adminUi';

export default function UsageLimitsTab({
  dash,
  providers,
  users,
  form,
  setForm,
  busy,
  setBusy,
  onMessage,
  onError,
  onReload,
}) {
  const today = dash?.localStats?.globalToday;
  const spend = dash?.localStats?.providerSpend;
  const paid = providers?.paid;

  async function saveControls(e) {
    e.preventDefault();
    if (form.generationsPaused && !window.confirm('Pause all new image and video generations?')) {
      return;
    }
    setBusy(true);
    onError?.('');
    try {
      await updateAdminSettings({
        dailyImageLimit: Number(form.dailyImageLimit),
        dailyVideoLimit: Number(form.dailyVideoLimit),
        globalDailyImageLimit: Number(form.globalDailyImageLimit),
        globalDailyVideoLimit: Number(form.globalDailyVideoLimit),
        usageTimezone: form.usageTimezone,
        imageGenerationEnabled: form.imageGenerationEnabled,
        videoGenerationEnabled: form.videoGenerationEnabled,
        generationsPaused: form.generationsPaused,
        pauseReason: form.generationsPaused
          ? dash?.settings?.pauseReason || 'Paused by administrator'
          : null,
      });
      await onReload?.();
      onMessage?.('Usage and limit settings saved. History and usage records preserved.');
    } catch (err) {
      onError?.(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function saveUserLimit(u, field, value) {
    setBusy(true);
    onError?.('');
    try {
      await updateUserLimits(u.id, {
        [field]: value === '' || value === null ? null : Number(value),
      });
      await onReload?.();
      onMessage?.(`Updated individual override for ${u.email}`);
    } catch (err) {
      onError?.(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (!form) {
    return <p className="text-sm text-[var(--muted)]">Loading limits…</p>;
  }

  return (
    <div className="space-y-6">
      <SectionCard
        title="Application quota vs provider credits"
        description={today?.dateRangeLabel || 'Today’s app quota window'}
      >
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <StatCard
            label="App images remaining (global)"
            value={`${today?.imagesRemaining ?? '—'} left`}
            hint={`${today?.images ?? 0} / ${today?.imageLimit ?? '—'} used today`}
          />
          <StatCard
            label="App videos remaining (global)"
            value={`${today?.videosRemaining ?? '—'} left`}
            hint={`${today?.videos ?? 0} / ${today?.videoLimit ?? '—'} used today`}
          />
          <StatCard
            label="Final videos completed"
            value={spend?.finalVideosSucceeded ?? '—'}
            hint="Counts toward video limits"
          />
          <StatCard
            label="Provider scene/API requests"
            value={spend?.providerRequestsTotal ?? '—'}
            hint="Separate from final video quota"
          />
        </div>
      </SectionCard>

      <form onSubmit={saveControls} className="space-y-6">
        <SectionCard
          title="Default daily limits per user"
          description="Applied when a user has no individual override. Resets at midnight in the usage timezone."
        >
          <div className="grid sm:grid-cols-2 gap-4">
            <NumField
              label="Default images per user / day"
              hint="Standard allowance for each account"
              value={form.dailyImageLimit}
              onChange={(v) => setForm({ ...form, dailyImageLimit: v })}
            />
            <NumField
              label="Default videos per user / day"
              hint="Final completed videos, not scene requests"
              value={form.dailyVideoLimit}
              onChange={(v) => setForm({ ...form, dailyVideoLimit: v })}
            />
          </div>
          <label className="block text-sm">
            <span className="font-medium">Usage timezone</span>
            <span className="block text-xs text-[var(--muted)] mt-0.5">
              Daily counters reset at midnight in this timezone
            </span>
            <input
              className="mt-1.5 w-full rounded-xl border border-[var(--line)] bg-white/80 px-3 py-2.5"
              value={form.usageTimezone}
              onChange={(e) => setForm({ ...form, usageTimezone: e.target.value })}
            />
          </label>
        </SectionCard>

        <SectionCard
          title="Global daily limits"
          description="Hard caps across the whole application, separate from per-user defaults."
        >
          <div className="grid sm:grid-cols-2 gap-4">
            <NumField
              label="Global images / day"
              value={form.globalDailyImageLimit}
              onChange={(v) => setForm({ ...form, globalDailyImageLimit: v })}
            />
            <NumField
              label="Global videos / day"
              value={form.globalDailyVideoLimit}
              onChange={(v) => setForm({ ...form, globalDailyVideoLimit: v })}
            />
          </div>
        </SectionCard>

        <SectionCard
          title="Generation controls"
          description="Turn image or video creation on/off without changing limits."
        >
          <div className="grid sm:grid-cols-2 gap-3">
            <ToggleField
              label="Image generation enabled"
              description="Allow new image jobs"
              checked={form.imageGenerationEnabled}
              onChange={(v) => setForm({ ...form, imageGenerationEnabled: v })}
            />
            <ToggleField
              label="Video generation enabled"
              description="Allow new video jobs"
              checked={form.videoGenerationEnabled}
              onChange={(v) => setForm({ ...form, videoGenerationEnabled: v })}
            />
          </div>
        </SectionCard>

        <SectionCard
          title="Provider spending controls"
          description="Paid authorization is managed on the AI Providers tab. Shown here for clarity."
        >
          <div className="grid sm:grid-cols-2 gap-3 text-sm">
            <StatCard
              label="Replicate paid (effective)"
              value={
                paid?.replicate?.effective || paid?.replicateAuthorized
                  ? 'Authorized'
                  : 'Blocked'
              }
              hint={
                paid?.freeOnlyMode
                  ? 'Free Only Mode on'
                  : `Admin preference: ${paid?.replicate?.adminEnabled ? 'on' : 'off'}`
              }
            />
            <StatCard
              label="fal.ai paid (effective)"
              value={paid?.fal?.effective || paid?.falAuthorized ? 'Authorized' : 'Blocked'}
              hint={
                paid?.freeOnlyMode
                  ? 'Free Only Mode on'
                  : `Admin preference: ${paid?.fal?.adminEnabled ? 'on' : 'off'}`
              }
            />
            <StatCard
              label="Free Only Mode"
              value={paid?.freeOnlyMode ? 'On — free/trial only' : 'Off'}
              hint={
                paid?.freeOnlyMode
                  ? 'Paid balances never charged; unverifiable free credits block requests'
                  : undefined
              }
            />
            <StatCard
              label="Active image stack"
              value={`${providerLabel(providers?.effective?.imageProvider || providers?.routing?.imageProvider)} · ${providers?.effective?.imageModelId || providers?.routing?.imageModelId || '—'}`}
            />
            <StatCard
              label="Active video stack"
              value={`${providerLabel(providers?.effective?.videoProvider || providers?.routing?.videoProvider)} · ${providers?.effective?.videoModelId || providers?.routing?.videoModelId || '—'}`}
            />
          </div>
          <p className="text-xs text-[var(--muted)]">
            Paid authorization is controlled only in Admin. Auto-switch and free-account rotation
            stay disabled.
          </p>
        </SectionCard>

        <SectionCard
          title="Emergency pause"
          description="Blocks all new generations immediately. Existing jobs continue with their sticky provider."
        >
          <ToggleField
            label="Pause all new generations"
            description={
              dash?.settings?.pauseReason
                ? `Current reason: ${dash.settings.pauseReason}`
                : 'Use when provider credits fail or you need a hard stop'
            }
            checked={form.generationsPaused}
            onChange={(v) => setForm({ ...form, generationsPaused: v })}
          />
          <PrimaryButton type="submit" disabled={busy}>
            Save usage & limits
          </PrimaryButton>
        </SectionCard>
      </form>

      <SectionCard
        title="Individual user overrides"
        description="Leave blank to use the default daily limits above. These are not global caps."
      >
        <div className="space-y-3">
          {users.map((u) => (
            <div
              key={u.id}
              className="flex flex-wrap items-end gap-3 border-t border-[var(--line)] pt-3 text-sm"
            >
              <div className="min-w-[180px]">
                <div className="font-medium">{u.email}</div>
                <div className="text-xs text-[var(--muted)]">
                  {u.role} · {u._count.generationJobs} jobs
                </div>
              </div>
              <label className="text-xs">
                Image override (blank = default {form.dailyImageLimit})
                <input
                  type="number"
                  min={0}
                  className="mt-1 block w-28 rounded-lg border border-[var(--line)] px-2 py-1.5"
                  defaultValue={u.dailyImageLimitOverride ?? ''}
                  placeholder="default"
                  onBlur={(e) => saveUserLimit(u, 'dailyImageLimitOverride', e.target.value)}
                />
              </label>
              <label className="text-xs">
                Video override (blank = default {form.dailyVideoLimit})
                <input
                  type="number"
                  min={0}
                  className="mt-1 block w-28 rounded-lg border border-[var(--line)] px-2 py-1.5"
                  defaultValue={u.dailyVideoLimitOverride ?? ''}
                  placeholder="default"
                  onBlur={(e) => saveUserLimit(u, 'dailyVideoLimitOverride', e.target.value)}
                />
              </label>
            </div>
          ))}
          {!users.length && (
            <p className="text-sm text-[var(--muted)]">No users found.</p>
          )}
        </div>
      </SectionCard>

      <SectionCard
        title="Usage by user (today)"
        description={today?.dateRangeLabel || 'Today in the configured timezone'}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-[var(--muted)]">
              <tr>
                <th className="py-2 pr-3">User</th>
                <th className="py-2 pr-3">Images used</th>
                <th className="py-2 pr-3">Videos used</th>
                <th className="py-2 pr-3">Image limit</th>
                <th className="py-2">Video limit</th>
              </tr>
            </thead>
            <tbody>
              {(dash?.localStats?.usageByUser || []).map((row) => (
                <tr key={row.userId} className="border-t border-[var(--line)]">
                  <td className="py-2 pr-3">{row.email}</td>
                  <td className="py-2 pr-3">
                    {row.images}
                    {row.imageReserved ? ` (+${row.imageReserved} reserved)` : ''}
                  </td>
                  <td className="py-2 pr-3">
                    {row.videos}
                    {row.videoReserved ? ` (+${row.videoReserved} reserved)` : ''}
                  </td>
                  <td className="py-2 pr-3">{row.imageLimit}</td>
                  <td className="py-2">{row.videoLimit}</td>
                </tr>
              ))}
              {!dash?.localStats?.usageByUser?.length && (
                <tr>
                  <td colSpan={5} className="py-3 text-[var(--muted)]">
                    No usage recorded for today yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
}
