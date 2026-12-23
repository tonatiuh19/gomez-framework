import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  ImagePlus,
  Link2,
  Loader2,
  Megaphone,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import PageMeta from "@/components/PageMeta";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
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
  clearSocialError,
  createSocialWorkspace,
  deleteSocialPost,
  disconnectSocialAccount,
  fetchMetaConnectUrl,
  fetchSocialAccounts,
  fetchSocialPosts,
  fetchSocialStatus,
  fetchSocialWorkspaces,
  saveSocialPost,
  setActiveWorkspace,
  socialPostAction,
  updateSocialWorkspace,
  uploadSocialMedia,
} from "@/store/slices/socialSlice";
import type { SocialMediaItem, SocialPost, SocialPostStatus, SocialPostType } from "@shared/api";

const POST_TYPES: SocialPostType[] = ["post", "carousel", "reel", "story"];

const STATUS_STYLE: Record<SocialPostStatus, string> = {
  draft: "border-navy/15 bg-navy/5 text-navy/70",
  pending_approval: "border-gold/50 bg-gold/15 text-navy",
  scheduled: "border-sky-200 bg-sky-50 text-sky-800",
  publishing: "border-indigo-200 bg-indigo-50 text-indigo-800",
  published: "border-emerald-200 bg-emerald-50 text-emerald-800",
  partially_failed: "border-orange-200 bg-orange-50 text-orange-800",
  failed: "border-red-200 bg-red-50 text-red-800",
  canceled: "border-navy/10 bg-white text-navy/40",
};

function Facebook({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M24 12.07C24 5.4 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.1 10.13 24v-8.44H7.08v-3.49h3.05V9.41c0-3.02 1.79-4.7 4.53-4.7 1.31 0 2.68.24 2.68.24v2.97h-1.51c-1.49 0-1.96.93-1.96 1.89v2.26h3.33l-.53 3.49h-2.8V24C19.61 23.1 24 18.1 24 12.07z" />
    </svg>
  );
}

function Instagram({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className} aria-hidden="true">
      <rect x="2" y="2" width="20" height="20" rx="5" />
      <circle cx="12" cy="12" r="4.5" />
      <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

function NetworkIcon({ network, className = "h-4 w-4" }: { network: string; className?: string }) {
  return network === "instagram" ? <Instagram className={className} /> : <Facebook className={className} />;
}

/** "2026-12-22T10:30" in the browser's local time for <input type="datetime-local">. */
function toLocalInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fmt(iso: string | null, lang: string): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString(lang === "es" ? "es-MX" : "en-US", { dateStyle: "medium", timeStyle: "short" });
}

interface ComposerState {
  postId?: string;
  postType: SocialPostType;
  caption: string;
  linkUrl: string;
  media: SocialMediaItem[];
  accountIds: string[];
  when: string;
}

const emptyComposer = (accountIds: string[]): ComposerState => ({
  postType: "post",
  caption: "",
  linkUrl: "",
  media: [],
  accountIds,
  when: toLocalInput(new Date(Date.now() + 60 * 60 * 1000)),
});

export default function AdminSocial() {
  const { t, i18n } = useTranslation();
  const dispatch = useAppDispatch();
  const [params, setParams] = useSearchParams();
  const { status, workspaces, activeWorkspaceId, accounts, posts, loading, saving, uploading, error } = useAppSelector((s) => s.social);
  const ws = workspaces.find((w) => w.id === activeWorkspaceId) || null;
  const isOwner = ws?.myRole === "owner";
  const canEdit = ws?.myRole === "owner" || ws?.myRole === "editor";
  const activeAccounts = accounts.filter((a) => a.status === "active");

  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [newWsOpen, setNewWsOpen] = useState(false);
  const [newWsName, setNewWsName] = useState("");
  const [composer, setComposer] = useState<ComposerState | null>(null);
  const [connecting, setConnecting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Initial load + result of the Meta redirect (?ws=…&connected=N | ?connectError=…).
  useEffect(() => {
    dispatch(fetchSocialStatus());
    dispatch(fetchSocialWorkspaces());
    const wsParam = params.get("ws");
    if (wsParam) dispatch(setActiveWorkspace(wsParam));
    const connected = params.get("connected");
    const connectError = params.get("connectError");
    if (connected !== null) {
      setNotice(
        Number(connected) > 0
          ? { kind: "ok", text: t("social.connect.success", { count: Number(connected) }) }
          : { kind: "error", text: t("social.connect.none") },
      );
    } else if (connectError) {
      setNotice({ kind: "error", text: connectError });
    }
    if (wsParam || connected !== null || connectError) setParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!activeWorkspaceId) return;
    dispatch(fetchSocialAccounts(activeWorkspaceId));
    dispatch(fetchSocialPosts(activeWorkspaceId));
  }, [activeWorkspaceId, dispatch]);

  // While something is publishing, refresh every 15 s so statuses update on their own.
  const anyPublishing = posts.some((p) => p.status === "publishing");
  useEffect(() => {
    if (!anyPublishing || !activeWorkspaceId) return;
    const id = window.setInterval(() => dispatch(fetchSocialPosts(activeWorkspaceId)), 15_000);
    return () => window.clearInterval(id);
  }, [anyPublishing, activeWorkspaceId, dispatch]);

  const notConfigured = status && (!status.metaConfigured || !status.encryptionConfigured || !status.blobConfigured);

  async function connectMeta() {
    if (!ws) return;
    setConnecting(true);
    const r = await dispatch(fetchMetaConnectUrl(ws.id));
    if (fetchMetaConnectUrl.fulfilled.match(r)) window.location.href = r.payload;
    else setConnecting(false);
  }

  async function createWs() {
    const name = newWsName.trim();
    if (!name) return;
    const r = await dispatch(createSocialWorkspace({ name, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }));
    if (createSocialWorkspace.fulfilled.match(r)) {
      setNewWsOpen(false);
      setNewWsName("");
    }
  }

  function openEdit(p: SocialPost) {
    setComposer({
      postId: p.id,
      postType: p.postType,
      caption: p.caption,
      linkUrl: p.linkUrl || "",
      media: p.media,
      accountIds: p.targets.map((x) => x.accountId),
      when: toLocalInput(p.scheduledAt ? new Date(p.scheduledAt) : new Date(Date.now() + 60 * 60 * 1000)),
    });
  }

  async function onFiles(files: FileList | null) {
    if (!files || !ws || !composer) return;
    for (const file of Array.from(files)) {
      const r = await dispatch(uploadSocialMedia({ ws: ws.id, file }));
      if (uploadSocialMedia.fulfilled.match(r)) {
        setComposer((c) => (c ? { ...c, media: [...c.media, r.payload].slice(0, 10) } : c));
      }
    }
    if (fileRef.current) fileRef.current.value = "";
  }

  async function submit(mode: "draft" | "schedule" | "now") {
    if (!ws || !composer) return;
    const r = await dispatch(
      saveSocialPost({
        ws: ws.id,
        postId: composer.postId,
        body: {
          postType: composer.postType,
          caption: composer.caption,
          linkUrl: composer.linkUrl.trim() || null,
          media: composer.media,
          accountIds: composer.accountIds,
          scheduledAt: mode === "schedule" && composer.when ? new Date(composer.when).toISOString() : null,
          publishNow: mode === "now",
          saveAsDraft: mode === "draft",
        },
      }),
    );
    if (saveSocialPost.fulfilled.match(r)) {
      setComposer(null);
      const st = r.payload.status;
      setNotice({ kind: st === "failed" ? "error" : "ok", text: t(`social.saved.${st}`, { defaultValue: t("social.saved.default") }) });
    }
  }

  const selectedNetworks = useMemo(() => {
    if (!composer) return new Set<string>();
    return new Set(accounts.filter((a) => composer.accountIds.includes(a.id)).map((a) => a.network));
  }, [composer, accounts]);

  const captionMax = selectedNetworks.has("instagram") ? 2200 : 63206;

  return (
    <div>
      <PageMeta title={t("social.title")} description={t("social.description")} canonical="/admin/social" noIndex />

      <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center border border-gold/40 bg-navy text-gold">
            <Megaphone className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold uppercase tracking-[-0.03em] text-navy sm:text-3xl">{t("social.title")}</h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-navy/55">{t("social.description")}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {workspaces.length > 0 && (
            <Select value={activeWorkspaceId || undefined} onValueChange={(v) => dispatch(setActiveWorkspace(v))}>
              <SelectTrigger className="w-56 bg-white" aria-label={t("social.workspace.label")}>
                <SelectValue placeholder={t("social.workspace.label")} />
              </SelectTrigger>
              <SelectContent>
                {workspaces.map((w) => (
                  <SelectItem key={w.id} value={w.id}>
                    {w.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Button type="button" variant="outline" onClick={() => setNewWsOpen(true)}>
            <Plus className="h-4 w-4" />
            {t("social.workspace.new")}
          </Button>
          {ws && canEdit && (
            <Button type="button" variant="navy" onClick={() => setComposer(emptyComposer(activeAccounts.map((a) => a.id)))} disabled={!activeAccounts.length}>
              <Pencil className="h-4 w-4" />
              {t("social.newPost")}
            </Button>
          )}
        </div>
      </div>

      {notice && (
        <div
          className={`mb-4 flex items-start justify-between gap-3 border px-4 py-3 text-sm ${
            notice.kind === "ok" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label={t("social.dismiss")}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      {error && (
        <div className="mb-4 flex items-start justify-between gap-3 border border-destructive/20 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <span>{error}</span>
          <button type="button" onClick={() => dispatch(clearSocialError())} aria-label={t("social.dismiss")}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      {notConfigured && (
        <div className="mb-4 border border-gold/40 bg-gold/10 px-4 py-3 text-sm text-navy">
          <div className="font-semibold">{t("social.notConfigured.title")}</div>
          <ul className="mt-1 list-disc pl-5 text-navy/70">
            {!status.metaConfigured && <li>{t("social.notConfigured.meta")}</li>}
            {!status.encryptionConfigured && <li>{t("social.notConfigured.keys")}</li>}
            {!status.blobConfigured && <li>{t("social.notConfigured.blob")}</li>}
          </ul>
        </div>
      )}

      {!loading && workspaces.length === 0 && (
        <div className="border border-navy/10 bg-white p-8 text-center">
          <p className="text-sm text-navy/60">{t("social.workspace.empty")}</p>
          <Button type="button" variant="navy" className="mt-4" onClick={() => setNewWsOpen(true)}>
            <Plus className="h-4 w-4" />
            {t("social.workspace.new")}
          </Button>
        </div>
      )}

      {ws && (
        <>
          {/* Accounts */}
          <section className="mb-6 border border-navy/10 bg-white p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold uppercase tracking-wide text-navy">{t("social.accounts.title")}</h2>
                <p className="mt-1 text-xs text-navy/50">{t("social.accounts.hint")}</p>
              </div>
              <div className="flex flex-wrap items-center gap-4">
                {isOwner && (
                  <label className="flex items-center gap-2 text-sm text-navy/70">
                    <Switch
                      checked={ws.requireApproval}
                      onCheckedChange={(v) => dispatch(updateSocialWorkspace({ id: ws.id, changes: { requireApproval: v } }))}
                    />
                    {t("social.workspace.requireApproval")}
                  </label>
                )}
                {isOwner && (
                  <Button
                    type="button"
                    className="bg-[#1877F2] text-white hover:bg-[#1877F2]/90"
                    onClick={connectMeta}
                    disabled={connecting || !status?.metaConfigured || !status?.encryptionConfigured}
                  >
                    {connecting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Facebook className="h-4 w-4" />}
                    {accounts.length ? t("social.connect.again") : t("social.connect.button")}
                  </Button>
                )}
              </div>
            </div>
            {accounts.length === 0 ? (
              <p className="text-sm text-navy/50">{isOwner ? t("social.accounts.emptyOwner") : t("social.accounts.empty")}</p>
            ) : (
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {accounts.map((a) => (
                  <li key={a.id} className="flex items-center gap-3 border border-navy/10 p-3">
                    {a.pictureUrl ? (
                      <img src={a.pictureUrl} alt="" className="h-10 w-10 rounded-full object-cover" />
                    ) : (
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-navy/5 text-navy/50">
                        <NetworkIcon network={a.network} />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 text-sm font-semibold text-navy">
                        <NetworkIcon network={a.network} className="h-3.5 w-3.5 shrink-0 text-navy/50" />
                        <span className="truncate">{a.username ? `@${a.username}` : a.name}</span>
                      </div>
                      {a.status === "active" ? (
                        <div className="text-xs text-emerald-700">{t("social.accounts.active")}</div>
                      ) : (
                        <div className="text-xs text-red-700" title={a.lastError || undefined}>
                          {t("social.accounts.reconnect")}
                        </div>
                      )}
                    </div>
                    {isOwner && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={t("social.accounts.disconnect")}
                        title={t("social.accounts.disconnect")}
                        onClick={() => {
                          if (window.confirm(t("social.accounts.disconnectConfirm", { name: a.username || a.name }))) {
                            dispatch(disconnectSocialAccount({ ws: ws.id, accountId: a.id }));
                          }
                        }}
                      >
                        <XCircle className="h-4 w-4" />
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Posts */}
          <section className="border border-navy/10 bg-white p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-bold uppercase tracking-wide text-navy">{t("social.posts.title")}</h2>
              <Button type="button" variant="outline" size="sm" onClick={() => dispatch(fetchSocialPosts(ws.id))} disabled={loading}>
                <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
                {t("social.refresh")}
              </Button>
            </div>
            {posts.length === 0 ? (
              <p className="text-sm text-navy/50">{t("social.posts.empty")}</p>
            ) : (
              <ul className="divide-y divide-navy/10">
                {posts.map((p) => (
                  <li key={p.id} className="flex flex-wrap gap-4 py-4">
                    <div className="flex w-24 shrink-0 gap-1">
                      {p.media.slice(0, 2).map((m) =>
                        m.kind === "image" ? (
                          <img key={m.url} src={m.url} alt="" className="h-12 w-12 border border-navy/10 object-cover" />
                        ) : (
                          <video key={m.url} src={m.url} className="h-12 w-12 border border-navy/10 object-cover" muted />
                        ),
                      )}
                      {!p.media.length && <div className="flex h-12 w-12 items-center justify-center border border-navy/10 text-navy/30"><Link2 className="h-4 w-4" /></div>}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`border px-2 py-0.5 text-xs font-semibold ${STATUS_STYLE[p.status]}`}>{t(`social.status.${p.status}`)}</span>
                        <span className="text-xs font-semibold uppercase text-navy/50">{t(`social.types.${p.postType}`)}</span>
                        <span className="flex items-center gap-1 text-xs text-navy/50">
                          <Clock className="h-3 w-3" />
                          {fmt(p.scheduledAt, i18n.language)}
                        </span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-sm text-navy/80">{p.caption || p.linkUrl || "—"}</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {p.targets.map((x) => (
                          <span
                            key={x.accountId}
                            className="flex items-center gap-1 border border-navy/10 px-2 py-0.5 text-xs text-navy/70"
                            title={x.lastError || undefined}
                          >
                            <NetworkIcon network={x.network} className="h-3 w-3" />
                            {x.accountName}
                            {x.status === "published" && <CheckCircle2 className="h-3 w-3 text-emerald-600" />}
                            {x.status === "failed" && <XCircle className="h-3 w-3 text-red-600" />}
                            {x.status === "processing" && <Loader2 className="h-3 w-3 animate-spin text-indigo-600" />}
                            {x.permalink && (
                              <a href={x.permalink} target="_blank" rel="noreferrer" aria-label={t("social.posts.view")}>
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                          </span>
                        ))}
                      </div>
                      {p.targets.some((x) => x.status === "failed" && x.lastError) && (
                        <p className="mt-2 text-xs text-red-700">{p.targets.find((x) => x.status === "failed")?.lastError}</p>
                      )}
                    </div>
                    <div className="flex shrink-0 flex-wrap items-start gap-1">
                      {isOwner && p.status === "pending_approval" && (
                        <>
                          <Button type="button" size="sm" variant="navy" disabled={saving} onClick={() => dispatch(socialPostAction({ ws: ws.id, postId: p.id, action: "approve" }))}>
                            <CheckCircle2 className="h-4 w-4" />
                            {t("social.posts.approve")}
                          </Button>
                          <Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => dispatch(socialPostAction({ ws: ws.id, postId: p.id, action: "reject" }))}>
                            {t("social.posts.reject")}
                          </Button>
                        </>
                      )}
                      {canEdit && (p.status === "failed" || p.status === "partially_failed") && (
                        <Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => dispatch(socialPostAction({ ws: ws.id, postId: p.id, action: "retry" }))}>
                          <RotateCcw className="h-4 w-4" />
                          {t("social.posts.retry")}
                        </Button>
                      )}
                      {canEdit && ["draft", "pending_approval", "scheduled", "failed"].includes(p.status) && (
                        <Button type="button" size="icon" variant="ghost" aria-label={t("social.posts.edit")} onClick={() => openEdit(p)}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                      )}
                      {canEdit && p.status !== "publishing" && p.status !== "published" && (
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          aria-label={t("social.posts.delete")}
                          onClick={() => {
                            if (window.confirm(t("social.posts.deleteConfirm"))) dispatch(deleteSocialPost({ ws: ws.id, postId: p.id }));
                          }}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      {/* New workspace */}
      <Dialog open={newWsOpen} onOpenChange={setNewWsOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("social.workspace.new")}</DialogTitle>
            <DialogDescription>{t("social.workspace.newHint")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="social-ws-name">{t("social.workspace.name")}</Label>
            <Input id="social-ws-name" value={newWsName} maxLength={120} onChange={(e) => setNewWsName(e.target.value)} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setNewWsOpen(false)}>
              {t("social.cancel")}
            </Button>
            <Button type="button" variant="navy" onClick={createWs} disabled={saving || !newWsName.trim()}>
              {t("social.create")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Composer */}
      <Dialog open={!!composer} onOpenChange={(o) => !o && setComposer(null)}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{composer?.postId ? t("social.composer.editTitle") : t("social.composer.title")}</DialogTitle>
            <DialogDescription>
              {ws?.requireApproval && !isOwner ? t("social.composer.needsApproval") : t("social.composer.hint")}
            </DialogDescription>
          </DialogHeader>
          {composer && (
            <div className="space-y-5">
              <div>
                <Label>{t("social.composer.type")}</Label>
                <div className="mt-2 grid grid-cols-4 gap-2">
                  {POST_TYPES.map((pt) => (
                    <button
                      key={pt}
                      type="button"
                      onClick={() => setComposer({ ...composer, postType: pt })}
                      className={`border px-3 py-2 text-sm font-semibold ${
                        composer.postType === pt ? "border-navy bg-navy text-stone" : "border-navy/15 bg-white text-navy hover:bg-navy/5"
                      }`}
                    >
                      {t(`social.types.${pt}`)}
                    </button>
                  ))}
                </div>
                <p className="mt-1 text-xs text-navy/50">{t(`social.typeHints.${composer.postType}`)}</p>
              </div>

              <div>
                <Label>{t("social.composer.accounts")}</Label>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {activeAccounts.map((a) => (
                    <label key={a.id} className="flex items-center gap-2 border border-navy/10 px-3 py-2 text-sm text-navy">
                      <Checkbox
                        checked={composer.accountIds.includes(a.id)}
                        onCheckedChange={(v) =>
                          setComposer({
                            ...composer,
                            accountIds: v ? [...composer.accountIds, a.id] : composer.accountIds.filter((x) => x !== a.id),
                          })
                        }
                      />
                      <NetworkIcon network={a.network} className="h-3.5 w-3.5 text-navy/50" />
                      <span className="truncate">{a.username ? `@${a.username}` : a.name}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <Label>{t("social.composer.media")}</Label>
                <div className="mt-2 flex flex-wrap gap-2">
                  {composer.media.map((m, i) => (
                    <div key={m.url} className="relative">
                      {m.kind === "image" ? (
                        <img src={m.url} alt="" className="h-20 w-20 border border-navy/10 object-cover" />
                      ) : (
                        <video src={m.url} className="h-20 w-20 border border-navy/10 object-cover" muted />
                      )}
                      <span className="absolute left-1 top-1 bg-navy/80 px-1 text-[10px] text-stone">{i + 1}</span>
                      <button
                        type="button"
                        className="absolute right-1 top-1 rounded-full bg-white/90 p-0.5 text-navy"
                        aria-label={t("social.composer.removeMedia")}
                        onClick={() => setComposer({ ...composer, media: composer.media.filter((_, j) => j !== i) })}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                  {composer.media.length < 10 && (
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      disabled={uploading > 0}
                      className="flex h-20 w-20 flex-col items-center justify-center gap-1 border border-dashed border-navy/25 text-xs text-navy/60 hover:bg-navy/5"
                    >
                      {uploading > 0 ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImagePlus className="h-5 w-5" />}
                      {uploading > 0 ? t("social.composer.uploading") : t("social.composer.add")}
                    </button>
                  )}
                  <input
                    ref={fileRef}
                    type="file"
                    className="hidden"
                    accept="image/jpeg,image/png,video/mp4,video/quicktime"
                    multiple={composer.postType === "carousel"}
                    onChange={(e) => onFiles(e.target.files)}
                  />
                </div>
                {selectedNetworks.has("instagram") && <p className="mt-1 text-xs text-navy/50">{t("social.composer.igJpeg")}</p>}
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <Label htmlFor="social-caption">{t("social.composer.caption")}</Label>
                  <span className={`text-xs ${composer.caption.length > captionMax ? "text-red-600" : "text-navy/40"}`}>
                    {composer.caption.length}/{captionMax}
                  </span>
                </div>
                <Textarea
                  id="social-caption"
                  rows={5}
                  className="mt-2"
                  value={composer.caption}
                  onChange={(e) => setComposer({ ...composer, caption: e.target.value })}
                />
              </div>

              {composer.postType === "post" && !composer.media.length && !selectedNetworks.has("instagram") && (
                <div>
                  <Label htmlFor="social-link">{t("social.composer.link")}</Label>
                  <Input
                    id="social-link"
                    className="mt-2"
                    placeholder="https://"
                    value={composer.linkUrl}
                    onChange={(e) => setComposer({ ...composer, linkUrl: e.target.value })}
                  />
                </div>
              )}

              <div>
                <Label htmlFor="social-when">{t("social.composer.when")}</Label>
                <Input
                  id="social-when"
                  type="datetime-local"
                  className="mt-2 w-64"
                  value={composer.when}
                  onChange={(e) => setComposer({ ...composer, when: e.target.value })}
                />
              </div>
            </div>
          )}
          <DialogFooter className="flex-wrap gap-2">
            <Button type="button" variant="outline" disabled={saving || uploading > 0} onClick={() => submit("draft")}>
              {t("social.composer.saveDraft")}
            </Button>
            <Button type="button" variant="outline" disabled={saving || uploading > 0 || !composer?.accountIds.length} onClick={() => submit("now")}>
              <Send className="h-4 w-4" />
              {t("social.composer.publishNow")}
            </Button>
            <Button type="button" variant="navy" disabled={saving || uploading > 0 || !composer?.accountIds.length || !composer?.when} onClick={() => submit("schedule")}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Clock className="h-4 w-4" />}
              {ws?.requireApproval && !isOwner ? t("social.composer.submitApproval") : t("social.composer.schedule")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
