import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { AlertTriangle, Copy, KeyRound, Laptop, Network, Plus, RefreshCw, RotateCcw, XCircle } from "lucide-react";
import PageMeta from "@/components/PageMeta";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  cancelHubJob,
  clearRevealedSecret,
  createHubConsumer,
  createHubKey,
  createHubWatcherToken,
  fetchHubJobs,
  fetchHubOverview,
  retryHubJob,
  revokeHubKey,
  rotateHubWebhookSecret,
  updateHubConsumer,
} from "@/store/slices/hubSlice";
import type { HubConsumerDto } from "@shared/api";

const MCP_URL = "https://www.go-mez.com/api/mcp";
const WATCHER_INSTALL = "curl -fsSL https://www.go-mez.com/hub-watcher/install.sh -o /tmp/hub-install.sh && bash /tmp/hub-install.sh";
const DEFAULT_AGENT_ID = "cesar-mac";

function fmt(iso: string | null | undefined, locale: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString(locale, { dateStyle: "short", timeStyle: "short" });
}

const STATUS_STYLES: Record<string, string> = {
  queued: "bg-navy/10 text-navy",
  claimed: "bg-gold/20 text-navy",
  completed: "bg-emerald-100 text-emerald-800",
  failed: "bg-red-100 text-red-700",
  expired: "bg-orange-100 text-orange-800",
  cancelled: "bg-stone text-navy/50",
};

export default function AdminHub() {
  const { t, i18n } = useTranslation();
  const dispatch = useAppDispatch();
  const me = useAppSelector((s) => s.adminAuth.user);
  const { overview, jobs, loading, jobsLoading, mutating, error, revealed } = useAppSelector((s) => s.hub);
  const isOwner = me?.role === "platform_owner";

  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [webhookUrl, setWebhookUrl] = useState("");
  const [retentionDays, setRetentionDays] = useState("90");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOwner) return;
    void dispatch(fetchHubOverview());
  }, [dispatch, isOwner]);

  useEffect(() => {
    if (!isOwner) return;
    void dispatch(fetchHubJobs(statusFilter === "all" ? undefined : { status: statusFilter }));
  }, [dispatch, isOwner, statusFilter]);

  const refresh = () => {
    void dispatch(fetchHubOverview());
    void dispatch(fetchHubJobs(statusFilter === "all" ? undefined : { status: statusFilter }));
  };

  const submitCreate = async () => {
    const res = await dispatch(
      createHubConsumer({
        name: name.trim(),
        slug: slug.trim(),
        webhookUrl: webhookUrl.trim() || null,
        retentionDays: Number(retentionDays) || 90,
        allowedProviders: ["autocheck"],
      }),
    );
    if (createHubConsumer.fulfilled.match(res)) {
      setCreateOpen(false);
      setName("");
      setSlug("");
      setWebhookUrl("");
      setRetentionDays("90");
    }
  };

  const newKey = (c: HubConsumerDto, environment: "live" | "test") =>
    void dispatch(createHubKey({ consumerId: c.id, appName: c.name, body: { environment, label: environment } }));

  const copySecret = async () => {
    if (!revealed) return;
    try {
      await navigator.clipboard.writeText(revealed.value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  if (!isOwner) {
    return (
      <div className="border border-navy/10 bg-white p-6 text-sm text-navy/60">{t("hub.ownerOnly")}</div>
    );
  }

  return (
    <div>
      <PageMeta title={t("hub.title")} description={t("hub.description")} canonical="/admin/hub" noIndex />

      <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center border border-gold/40 bg-navy text-gold">
            <Network className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold uppercase tracking-[-0.03em] text-navy sm:text-3xl">
              {t("hub.title")}
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-navy/55">{t("hub.description")}</p>
          </div>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={refresh} disabled={loading || jobsLoading}>
            <RefreshCw className="h-4 w-4" />
            {t("hub.refresh")}
          </Button>
          <Button type="button" variant="navy" onClick={() => setCreateOpen(true)} disabled={!overview?.configured}>
            <Plus className="h-4 w-4" />
            {t("hub.newApp")}
          </Button>
        </div>
      </div>

      {error && (
        <div className="mb-4 border border-destructive/20 bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</div>
      )}
      {overview && !overview.configured && (
        <div className="mb-4 border border-gold/40 bg-gold/10 px-4 py-3 text-sm text-navy">{t("hub.notConfigured")}</div>
      )}

      {/* Health alerts */}
      {overview?.alerts?.length ? (
        <section className="mb-6 space-y-2" aria-label={t("hub.alerts.title")}>
          {overview.alerts.map((a) => (
            <div
              key={a.code + a.message}
              className={`flex items-start gap-3 border px-4 py-3 text-sm ${
                a.level === "critical" ? "border-red-200 bg-red-50 text-red-800" : "border-gold/40 bg-gold/10 text-navy"
              }`}
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{t(`hub.alerts.${a.code}`, { defaultValue: a.message })}</span>
            </div>
          ))}
        </section>
      ) : null}

      {/* Queue snapshot */}
      {overview?.queue && (
        <section className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { label: t("hub.queue.queued"), value: String(overview.queue.queued) },
            { label: t("hub.queue.running"), value: String(overview.queue.running) },
            { label: t("hub.queue.oldest"), value: fmt(overview.queue.oldestQueuedAt, i18n.language) },
            {
              label: t("hub.queue.avgPull"),
              value: overview.queue.avgPullSeconds ? `${Math.round(overview.queue.avgPullSeconds / 6) / 10} min` : "—",
            },
          ].map((k) => (
            <div key={k.label} className="border border-navy/10 bg-white p-4">
              <div className="text-xs font-bold uppercase tracking-wide text-navy/50">{k.label}</div>
              <div className="mt-1 text-lg font-semibold text-navy">{k.value}</div>
            </div>
          ))}
        </section>
      )}

      {/* Agent */}
      <section className="mb-6 border border-navy/10 bg-white p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-bold uppercase tracking-wide text-navy/60">{t("hub.agent.title")}</h2>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={mutating}
            onClick={() => void dispatch(createHubWatcherToken(overview?.agents[0]?.agentId ?? DEFAULT_AGENT_ID))}
          >
            <Laptop className="h-3.5 w-3.5" />
            {overview?.agents.some((a) => a.watcherTokenPrefix) ? t("hub.agent.rotateWatcher") : t("hub.agent.newWatcher")}
          </Button>
        </div>
        {overview?.agents.length ? (
          <ul className="space-y-2">
            {overview.agents.map((a) => (
              <li key={a.agentId} className="flex flex-wrap items-center gap-3 text-sm">
                <span className={`h-2.5 w-2.5 rounded-full ${a.online ? "bg-emerald-500" : "bg-navy/25"}`} aria-hidden />
                <span className="font-semibold text-navy">{a.agentId}</span>
                <span className="text-navy/50">{a.adminEmail ?? ""}</span>
                <span className="text-navy/50">
                  {t("hub.agent.lastSeen")}: {fmt(a.lastSeenAt, i18n.language)}
                </span>
                <span className="text-navy/50">
                  {t("hub.agent.watcherSeen")}: {fmt(a.watcherSeenAt, i18n.language)}
                  {a.watcherVersion ? ` · v${a.watcherVersion}` : ""}
                  {a.watcherTokenPrefix ? ` · ${a.watcherTokenPrefix}…` : ""}
                </span>
                {Object.entries(a.sessions).map(([provider, session]) => (
                  <span
                    key={provider}
                    className={`rounded px-2 py-0.5 text-xs font-semibold ${
                      session === "ok" ? "bg-emerald-100 text-emerald-800" : session === "login_required" ? "bg-red-100 text-red-700" : "bg-navy/10 text-navy/60"
                    }`}
                  >
                    {provider}: {t(`hub.agent.session.${session}`, { defaultValue: session })}
                  </span>
                ))}
              </li>
            ))}
          </ul>
        ) : (
          <div className="space-y-2 text-sm text-navy/60">
            <p>{t("hub.agent.none")}</p>
            <p>
              {t("hub.agent.connectorUrl")}: <code className="bg-stone px-1.5 py-0.5 text-navy">{MCP_URL}</code>
            </p>
          </div>
        )}
      </section>

      {/* Apps */}
      <section className="mb-6 border border-navy/10 bg-white p-5">
        <h2 className="mb-3 text-xs font-bold uppercase tracking-wide text-navy/60">{t("hub.apps.title")}</h2>
        {!overview?.consumers.length && <p className="text-sm text-navy/50">{t("hub.apps.empty")}</p>}
        <div className="space-y-5">
          {overview?.consumers.map((c) => (
            <div key={c.id} className="border border-navy/10 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-navy">{c.name}</span>
                    <code className="text-xs text-navy/50">{c.slug}</code>
                    <span className={`rounded px-2 py-0.5 text-xs font-semibold ${c.status === "active" ? "bg-emerald-100 text-emerald-800" : "bg-navy/10 text-navy/50"}`}>
                      {t(`hub.apps.status.${c.status}`)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-navy/55">
                    {t("hub.apps.providers")}: {c.allowedProviders.join(", ") || "—"} · {t("hub.apps.retention", { days: c.retentionDays })} ·{" "}
                    {t("hub.apps.rateLimit", { n: c.rateLimitPerHour })}
                  </p>
                  <p className="mt-0.5 text-xs text-navy/55">
                    {t("hub.apps.webhook")}: {c.webhookUrl ?? t("hub.apps.noWebhook")}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" variant="outline" disabled={mutating} onClick={() => newKey(c, "live")}>
                    <KeyRound className="h-3.5 w-3.5" />
                    {t("hub.apps.newLiveKey")}
                  </Button>
                  <Button type="button" size="sm" variant="outline" disabled={mutating} onClick={() => newKey(c, "test")}>
                    <KeyRound className="h-3.5 w-3.5" />
                    {t("hub.apps.newTestKey")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={mutating}
                    onClick={() => void dispatch(rotateHubWebhookSecret({ consumerId: c.id, appName: c.name }))}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    {t("hub.apps.rotateSecret")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={mutating}
                    onClick={() =>
                      void dispatch(updateHubConsumer({ id: c.id, patch: { status: c.status === "active" ? "disabled" : "active" } }))
                    }
                  >
                    {c.status === "active" ? t("hub.apps.disable") : t("hub.apps.enable")}
                  </Button>
                </div>
              </div>
              {c.keys.length > 0 && (
                <table className="mt-3 w-full text-left text-xs">
                  <thead className="text-navy/45">
                    <tr>
                      <th className="py-1 font-semibold">{t("hub.keys.prefix")}</th>
                      <th className="py-1 font-semibold">{t("hub.keys.environment")}</th>
                      <th className="py-1 font-semibold">{t("hub.keys.scopes")}</th>
                      <th className="py-1 font-semibold">{t("hub.keys.lastUsed")}</th>
                      <th className="py-1" />
                    </tr>
                  </thead>
                  <tbody>
                    {c.keys.map((k) => (
                      <tr key={k.id} className="border-t border-navy/5 text-navy/75">
                        <td className="py-1.5 font-mono">{k.prefix}…</td>
                        <td className="py-1.5">{k.environment}</td>
                        <td className="py-1.5">{k.scopes.join(", ")}</td>
                        <td className="py-1.5">{fmt(k.lastUsedAt, i18n.language)}</td>
                        <td className="py-1.5 text-right">
                          {k.revokedAt ? (
                            <span className="text-navy/40">{t("hub.keys.revoked")}</span>
                          ) : (
                            <Button type="button" size="sm" variant="ghost" disabled={mutating} onClick={() => void dispatch(revokeHubKey(k.id))}>
                              {t("hub.keys.revoke")}
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Jobs */}
      <section className="border border-navy/10 bg-white p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xs font-bold uppercase tracking-wide text-navy/60">{t("hub.jobs.title")}</h2>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="h-8 w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {["all", "queued", "claimed", "completed", "failed", "expired", "cancelled"].map((s) => (
                <SelectItem key={s} value={s}>
                  {t(`hub.jobs.status.${s}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {jobs.length === 0 ? (
          <p className="text-sm text-navy/50">{jobsLoading ? t("hub.loading") : t("hub.jobs.empty")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead className="text-navy/45">
                <tr>
                  <th className="py-1 font-semibold">{t("hub.jobs.requested")}</th>
                  <th className="py-1 font-semibold">{t("hub.jobs.app")}</th>
                  <th className="py-1 font-semibold">{t("hub.jobs.provider")}</th>
                  <th className="py-1 font-semibold">VIN</th>
                  <th className="py-1 font-semibold">{t("hub.jobs.statusCol")}</th>
                  <th className="py-1 font-semibold">{t("hub.jobs.attempts")}</th>
                  <th className="py-1 font-semibold">{t("hub.jobs.error")}</th>
                  <th className="py-1" />
                </tr>
              </thead>
              <tbody>
                {jobs.map((j) => (
                  <tr key={j.jobId} className="border-t border-navy/5 text-navy/80">
                    <td className="py-1.5">{fmt(j.requestedAt, i18n.language)}</td>
                    <td className="py-1.5">{j.consumer}</td>
                    <td className="py-1.5">{j.provider}{j.environment === "test" ? " (test)" : ""}</td>
                    <td className="py-1.5 font-mono">{j.vin ?? "—"}</td>
                    <td className="py-1.5">
                      <span className={`rounded px-2 py-0.5 font-semibold ${STATUS_STYLES[j.status] ?? ""}`}>
                        {t(`hub.jobs.status.${j.status}`)}
                      </span>
                    </td>
                    <td className="py-1.5">
                      {j.attempts}/{j.maxAttempts}
                    </td>
                    <td className="max-w-[220px] truncate py-1.5" title={j.errorMessage ?? ""}>
                      {j.errorCode ?? ""}
                    </td>
                    <td className="py-1.5 text-right">
                      {["failed", "expired", "cancelled"].includes(j.status) && (
                        <Button type="button" size="sm" variant="ghost" disabled={mutating} onClick={() => void dispatch(retryHubJob(j.jobId))}>
                          <RotateCcw className="h-3.5 w-3.5" />
                          {t("hub.jobs.retry")}
                        </Button>
                      )}
                      {["queued", "claimed"].includes(j.status) && (
                        <Button type="button" size="sm" variant="ghost" disabled={mutating} onClick={() => void dispatch(cancelHubJob(j.jobId))}>
                          <XCircle className="h-3.5 w-3.5" />
                          {t("hub.jobs.cancel")}
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Create app */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("hub.create.title")}</DialogTitle>
            <DialogDescription>{t("hub.create.description")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label htmlFor="hub-name">{t("hub.create.name")}</Label>
              <Input id="hub-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="StarKeeper" />
            </div>
            <div>
              <Label htmlFor="hub-slug">{t("hub.create.slug")}</Label>
              <Input
                id="hub-slug"
                value={slug}
                onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))}
                placeholder="starkeeper"
              />
            </div>
            <div>
              <Label htmlFor="hub-webhook">{t("hub.create.webhook")}</Label>
              <Input
                id="hub-webhook"
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                placeholder="https://app.example.com/api/webhooks/gomez-hub"
              />
            </div>
            <div>
              <Label htmlFor="hub-retention">{t("hub.create.retention")}</Label>
              <Input id="hub-retention" type="number" min={1} max={3650} value={retentionDays} onChange={(e) => setRetentionDays(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              {t("hub.cancel")}
            </Button>
            <Button type="button" variant="navy" disabled={mutating || name.trim().length < 2 || slug.length < 2} onClick={() => void submitCreate()}>
              {t("hub.create.submit")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* One-time secret */}
      <Dialog open={!!revealed} onOpenChange={(open) => !open && dispatch(clearRevealedSecret())}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {revealed?.kind === "apiKey"
                ? t("hub.secret.apiKeyTitle")
                : revealed?.kind === "watcherToken"
                  ? t("hub.secret.watcherTitle")
                  : t("hub.secret.webhookTitle")}
            </DialogTitle>
            <DialogDescription>
              {revealed?.kind === "watcherToken"
                ? t("hub.secret.watcherWarning", { label: revealed?.label ?? "" })
                : t("hub.secret.warning", { label: revealed?.label ?? "" })}
            </DialogDescription>
          </DialogHeader>
          <code className="block break-all border border-navy/10 bg-stone p-3 text-xs text-navy">{revealed?.value}</code>
          {revealed?.kind === "watcherToken" && (
            <div className="space-y-1 text-xs text-navy/60">
              <p>{t("hub.secret.watcherInstall")}</p>
              <code className="block break-all border border-navy/10 bg-stone p-2 text-navy">{WATCHER_INSTALL}</code>
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => void copySecret()}>
              <Copy className="h-4 w-4" />
              {copied ? t("hub.secret.copied") : t("hub.secret.copy")}
            </Button>
            <Button type="button" variant="navy" onClick={() => dispatch(clearRevealedSecret())}>
              {t("hub.secret.done")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
