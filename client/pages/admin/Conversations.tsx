import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Lock,
  MessageCircle,
  Paperclip,
  Phone,
  Send,
  UserPlus,
  X,
} from "lucide-react";
import PageMeta from "@/components/PageMeta";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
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
import { ScrollArea } from "@/components/ui/scroll-area";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  applyRealtimeHubStatus,
  applyRealtimeInbound,
  applyRealtimeMessage,
  applyRealtimeMessageStatus,
  dismissUnknown,
  fetchAccess,
  fetchHub,
  fetchTemplates,
  fetchTimeline,
  linkUnknown,
  sendMessage,
  startConversation,
  uploadMedia,
  hubSelectionKey,
} from "@/store/slices/conversationsSlice";
import { fetchAdminContacts } from "@/store/slices/contactsSlice";
import { subscribeAdminConversations } from "@/lib/ably-client";
import type {
  ConversationChannel,
  ConversationHubItem,
  ConversationHubKind,
} from "@shared/api";
import { cn } from "@/lib/utils";

const POLL_MS = 30_000;

function parseSelection(params: URLSearchParams): {
  kind: ConversationHubKind;
  id: number;
} | null {
  const contactLegacy = params.get("contact");
  if (contactLegacy) {
    const id = Number(contactLegacy);
    if (id > 0) return { kind: "contact", id };
  }
  const kind = params.get("kind") as ConversationHubKind | null;
  const id = Number(params.get("id"));
  if (kind && (kind === "contact" || kind === "unknown") && id > 0) {
    return { kind, id };
  }
  return null;
}

export default function AdminConversations() {
  const { t, i18n } = useTranslation();
  const dispatch = useAppDispatch();
  const [searchParams, setSearchParams] = useSearchParams();
  const user = useAppSelector((s) => s.adminAuth.user);
  const enabled = !!user?.conversationsEnabled;

  const {
    access,
    hub,
    hubLoading,
    timeline,
    timelineContact,
    timelineKind,
    timelineLoading,
    templates,
    sending,
    uploading,
    mutating,
    error,
    selectedKey,
  } = useAppSelector((s) => s.conversations);
  const { contacts } = useAppSelector((s) => s.contacts);

  const [hubQ, setHubQ] = useState("");
  const [channel, setChannel] = useState<ConversationChannel>("whatsapp");
  const [body, setBody] = useState("");
  const [templateId, setTemplateId] = useState<string>("");
  const [media, setMedia] = useState<{
    url: string;
    contentType: string;
    filename: string;
    mediaType: "image" | "document" | "audio" | "video";
  } | null>(null);
  const [startOpen, setStartOpen] = useState(false);
  const [startPhone, setStartPhone] = useState("");
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkContactId, setLinkContactId] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const ablyOkRef = useRef(false);

  const refreshHub = useCallback(() => {
    if (!enabled) return;
    void dispatch(fetchHub({ q: hubQ || undefined, page: 1, limit: 50 }));
  }, [dispatch, enabled, hubQ]);

  const refreshTimeline = useCallback(() => {
    const sel = parseSelection(searchParams);
    if (!enabled || !sel) return;
    void dispatch(fetchTimeline(sel));
  }, [dispatch, enabled, searchParams]);

  useEffect(() => {
    void dispatch(fetchAccess());
  }, [dispatch]);

  useEffect(() => {
    if (!enabled) return;
    refreshHub();
    void dispatch(fetchTemplates({ activeOnly: true }));
  }, [enabled, refreshHub, dispatch]);

  useEffect(() => {
    const sel = parseSelection(searchParams);
    if (!enabled || !sel) return;
    void dispatch(fetchTimeline(sel));
  }, [enabled, searchParams, dispatch]);

  useEffect(() => {
    if (!enabled || !user?.id) return;
    const unsub = subscribeAdminConversations(user.id, (eventName, data) => {
      ablyOkRef.current = true;
      const p = (data ?? {}) as Record<string, unknown>;
      if (eventName === "inbound" || eventName === "inbound_unknown") {
        const kind = eventName === "inbound" ? "contact" : "unknown";
        const entityId = Number(
          kind === "contact" ? p.contactId : p.unknownContactId,
        );
        dispatch(
          applyRealtimeInbound({
            kind,
            entityId,
            preview: typeof p.preview === "string" ? p.preview : undefined,
          }),
        );
        if (
          selectedKey === hubSelectionKey(kind, entityId) ||
          parseSelection(searchParams)?.id === entityId
        ) {
          void dispatch(fetchTimeline({ kind, id: entityId }));
        }
      } else if (eventName === "message") {
        dispatch(
          applyRealtimeMessage({
            kind: p.kind as ConversationHubKind,
            entityId: Number(p.entityId),
            messageId: Number(p.messageId),
            conversationId: Number(p.conversationId),
            direction: String(p.direction ?? ""),
            channel: p.channel as ConversationChannel,
          }),
        );
        refreshTimeline();
      } else if (eventName === "message_status") {
        dispatch(
          applyRealtimeMessageStatus({
            providerMessageId: String(p.providerMessageId ?? ""),
            status: String(p.status ?? ""),
          }),
        );
      } else if (eventName === "status" || eventName === "assign") {
        dispatch(
          applyRealtimeHubStatus({
            kind: p.kind as ConversationHubKind | undefined,
            entityId: p.entityId != null ? Number(p.entityId) : undefined,
            unknownContactId:
              p.unknownContactId != null ? Number(p.unknownContactId) : undefined,
            linkedContactId:
              p.linkedContactId != null ? Number(p.linkedContactId) : undefined,
            dismissed: p.dismissed === true,
            status: p.status as ConversationHubItem["status"] | undefined,
          }),
        );
        refreshHub();
      }
    });
    return unsub;
  }, [
    dispatch,
    enabled,
    user?.id,
    refreshHub,
    refreshTimeline,
    selectedKey,
    searchParams,
  ]);

  useEffect(() => {
    if (!enabled) return;
    const id = window.setInterval(() => {
      if (ablyOkRef.current) return;
      refreshHub();
      refreshTimeline();
    }, POLL_MS);
    return () => window.clearInterval(id);
  }, [enabled, refreshHub, refreshTimeline]);

  const selectedTemplate = useMemo(
    () => templates.find((tpl) => String(tpl.id) === templateId),
    [templates, templateId],
  );

  const selectThread = (kind: ConversationHubKind, id: number) => {
    setSearchParams({ kind, id: String(id) });
  };

  const handleSend = async () => {
    const sel = parseSelection(searchParams);
    if (!sel) return;
    const tpl = selectedTemplate;
    const payload = {
      kind: sel.kind,
      id: sel.id,
      channel,
      body: body.trim() || undefined,
      templateName: tpl?.hsmName ?? tpl?.name,
      templateLanguage: tpl?.hsmLanguage ?? undefined,
      mediaUrl: media?.url,
      mediaContentType: media?.contentType,
      mediaFilename: media?.filename,
      mediaType: media?.mediaType,
    };
    if (!payload.body && !payload.templateName && !payload.mediaUrl) return;
    const result = await dispatch(sendMessage(payload));
    if (result.meta.requestStatus === "fulfilled") {
      setBody("");
      setMedia(null);
      setTemplateId("");
      refreshTimeline();
      refreshHub();
    }
  };

  const handleFile = async (file: File | null) => {
    if (!file) return;
    const result = await dispatch(uploadMedia(file));
    if (result.meta.requestStatus !== "fulfilled") return;
    const d = result.payload as {
      url: string;
      contentType: string;
      filename: string;
    };
    let mediaType: "image" | "document" | "audio" | "video" = "document";
    if (d.contentType.startsWith("image/")) mediaType = "image";
    else if (d.contentType.startsWith("audio/")) mediaType = "audio";
    else if (d.contentType.startsWith("video/")) mediaType = "video";
    setMedia({ ...d, mediaType });
  };

  const handleStart = async () => {
    const phone = startPhone.trim();
    if (!phone) return;
    const result = await dispatch(startConversation({ phone, channel: "whatsapp" }));
    if (result.meta.requestStatus === "fulfilled") {
      const p = result.payload as { kind: ConversationHubKind; contact: { contactId: number } };
      setStartOpen(false);
      setStartPhone("");
      selectThread(p.kind, p.contact.contactId);
      refreshHub();
    }
  };

  const openLink = () => {
    void dispatch(fetchAdminContacts({ limit: 100 }));
    setLinkOpen(true);
  };

  const handleLink = async () => {
    const sel = parseSelection(searchParams);
    const contactId = Number(linkContactId);
    if (!sel || sel.kind !== "unknown" || !contactId) return;
    const result = await dispatch(
      linkUnknown({ unknownId: sel.id, contactId }),
    );
    if (result.meta.requestStatus === "fulfilled") {
      setLinkOpen(false);
      setLinkContactId("");
      selectThread("contact", contactId);
      refreshHub();
    }
  };

  if (!enabled) {
    return (
      <>
        <PageMeta
          title={t("adminConversations.title")}
          description={t("adminConversations.lockedBody")}
          noIndex
        />
        <div className="mx-auto flex max-w-lg flex-col items-center py-16 text-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-navy/15 bg-white">
            <Lock className="h-7 w-7 text-navy/40" />
          </div>
          <h1 className="font-display text-xl font-bold text-navy">
            {t("adminConversations.lockedTitle")}
          </h1>
          <p className="mt-2 text-sm text-navy/55">
            {t("adminConversations.lockedBody")}
          </p>
        </div>
      </>
    );
  }

  return (
    <>
      <PageMeta
        title={t("adminConversations.title")}
        description={t("adminConversations.selectThread")}
        noIndex
      />
      <div className="mx-auto flex h-[calc(100dvh-8rem)] max-w-6xl flex-col gap-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="flex items-center gap-2 text-gold">
              <MessageCircle className="h-5 w-5" />
              <span className="text-xs font-bold uppercase tracking-widest">
                {t("adminConversations.eyebrow")}
              </span>
            </div>
            <h1 className="mt-1 font-display text-2xl font-bold text-navy">
              {t("adminConversations.title")}
            </h1>
            {access?.businessE164 && (
              <p className="mt-1 text-xs text-navy/45">
                {t("adminConversations.businessLine", {
                  phone: access.businessE164,
                })}
              </p>
            )}
          </div>
          <Button
            type="button"
            variant="outline"
            className="border-navy/20"
            onClick={() => setStartOpen(true)}
          >
            <Phone className="mr-2 h-4 w-4" />
            {t("adminConversations.startByPhone")}
          </Button>
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}

        <div className="flex min-h-0 flex-1 overflow-hidden rounded-xl border border-navy/10 bg-white shadow-sm">
          <aside className="flex w-full max-w-xs shrink-0 flex-col border-r border-navy/10">
            <div className="border-b border-navy/10 p-3">
              <Input
                value={hubQ}
                onChange={(e) => setHubQ(e.target.value)}
                placeholder={t("adminConversations.searchHub")}
                className="border-navy/15"
                onKeyDown={(e) => e.key === "Enter" && refreshHub()}
              />
            </div>
            <ScrollArea className="flex-1">
              {hubLoading && hub.length === 0 ? (
                <p className="p-4 text-center text-xs text-navy/45">
                  {t("common.loading")}
                </p>
              ) : hub.length === 0 ? (
                <p className="p-4 text-center text-xs text-navy/45">
                  {t("adminConversations.emptyHub")}
                </p>
              ) : (
                <ul className="divide-y divide-navy/5">
                  {hub.map((item) => {
                    const key = hubSelectionKey(item.kind, item.contactId);
                    const active = selectedKey === key;
                    return (
                      <li key={key}>
                        <button
                          type="button"
                          className={cn(
                            "w-full px-3 py-3 text-left transition-colors hover:bg-gold/5",
                            active && "bg-gold/10",
                          )}
                          onClick={() =>
                            selectThread(item.kind, item.contactId)
                          }
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-sm font-semibold text-navy">
                              {item.displayName}
                            </span>
                            {item.unreadCount > 0 && (
                              <span className="rounded-full bg-gold px-1.5 py-0.5 text-[10px] font-bold text-navy">
                                {item.unreadCount}
                              </span>
                            )}
                          </div>
                          {item.kind === "unknown" && (
                            <span className="text-[10px] font-medium uppercase text-gold">
                              {t("adminConversations.unknownBadge")}
                            </span>
                          )}
                          {item.lastMessagePreview && (
                            <p className="mt-1 line-clamp-2 text-xs text-navy/50">
                              {item.lastMessagePreview}
                            </p>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </ScrollArea>
          </aside>

          <section className="flex min-w-0 flex-1 flex-col">
            {!timelineContact ? (
              <div className="flex flex-1 items-center justify-center p-8 text-sm text-navy/45">
                {t("adminConversations.selectThread")}
              </div>
            ) : (
              <>
                <header className="flex flex-wrap items-center justify-between gap-2 border-b border-navy/10 px-4 py-3">
                  <div>
                    <h2 className="font-semibold text-navy">
                      {timelineContact.displayName}
                    </h2>
                    {timelineContact.phone && (
                      <p className="text-xs text-navy/45">
                        {timelineContact.phone}
                      </p>
                    )}
                  </div>
                  {timelineKind === "unknown" && (
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={openLink}
                        disabled={mutating}
                      >
                        <UserPlus className="mr-1 h-3.5 w-3.5" />
                        {t("adminConversations.linkContact")}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="text-destructive"
                        disabled={mutating}
                        onClick={() => {
                          void dispatch(
                            dismissUnknown(timelineContact.contactId),
                          ).then(() => {
                            setSearchParams({});
                            refreshHub();
                          });
                        }}
                      >
                        {t("adminConversations.dismiss")}
                      </Button>
                    </div>
                  )}
                </header>

                <ScrollArea className="flex-1 px-4 py-3">
                  {timelineLoading ? (
                    <p className="text-center text-xs text-navy/45">
                      {t("common.loading")}
                    </p>
                  ) : (
                    <ul className="space-y-3">
                      {timeline.map((m) => {
                        const outbound =
                          m.direction === "outbound" ||
                          m.direction === "internal";
                        return (
                          <li
                            key={m.id}
                            className={cn(
                              "flex",
                              outbound ? "justify-end" : "justify-start",
                            )}
                          >
                            <div
                              className={cn(
                                "max-w-[85%] rounded-xl px-3 py-2 text-sm",
                                outbound
                                  ? "bg-navy text-stone"
                                  : "border border-navy/10 bg-stone text-navy",
                              )}
                            >
                              {m.body && (
                                <p className="whitespace-pre-wrap">{m.body}</p>
                              )}
                              {m.mediaUrl && (
                                <a
                                  href={m.mediaUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-xs underline opacity-90"
                                >
                                  {m.mediaFilename || t("adminConversations.attachment")}
                                </a>
                              )}
                              <p className="mt-1 text-[10px] opacity-60">
                                {new Date(m.createdAt).toLocaleString(
                                  i18n.language,
                                  {
                                    month: "short",
                                    day: "numeric",
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  },
                                )}
                                {m.providerStatus
                                  ? ` · ${m.providerStatus}`
                                  : ""}
                              </p>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </ScrollArea>

                <footer className="space-y-2 border-t border-navy/10 p-3">
                  <div className="flex flex-wrap gap-2">
                    <Select
                      value={channel}
                      onValueChange={(v) =>
                        setChannel(v as ConversationChannel)
                      }
                    >
                      <SelectTrigger className="w-[140px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="whatsapp">WhatsApp</SelectItem>
                        <SelectItem value="internal">
                          {t("adminConversations.channelInternal")}
                        </SelectItem>
                      </SelectContent>
                    </Select>
                    {channel === "whatsapp" && templates.length > 0 && (
                      <Select value={templateId} onValueChange={setTemplateId}>
                        <SelectTrigger className="min-w-[160px] flex-1">
                          <SelectValue
                            placeholder={t("adminConversations.templatePlaceholder")}
                          />
                        </SelectTrigger>
                        <SelectContent>
                          {templates.map((tpl) => (
                            <SelectItem key={tpl.id} value={String(tpl.id)}>
                              {tpl.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                    <input
                      ref={fileRef}
                      type="file"
                      className="hidden"
                      onChange={(e) =>
                        void handleFile(e.target.files?.[0] ?? null)
                      }
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      disabled={uploading}
                      onClick={() => fileRef.current?.click()}
                    >
                      <Paperclip className="h-4 w-4" />
                    </Button>
                  </div>
                  {media && (
                    <div className="flex items-center gap-2 rounded-lg border border-navy/10 bg-stone/50 px-2 py-1 text-xs">
                      <span className="truncate">{media.filename}</span>
                      <button
                        type="button"
                        onClick={() => setMedia(null)}
                        className="text-navy/50 hover:text-navy"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                  <div className="flex gap-2">
                    <Textarea
                      value={body}
                      onChange={(e) => setBody(e.target.value)}
                      placeholder={t("adminConversations.composePlaceholder")}
                      rows={2}
                      className="min-h-0 flex-1 resize-none border-navy/15"
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          void handleSend();
                        }
                      }}
                    />
                    <Button
                      type="button"
                      className="shrink-0 bg-navy text-stone hover:bg-navy/90"
                      disabled={sending}
                      onClick={() => void handleSend()}
                    >
                      <Send className="h-4 w-4" />
                    </Button>
                  </div>
                </footer>
              </>
            )}
          </section>
        </div>
      </div>

      <Dialog open={startOpen} onOpenChange={setStartOpen}>
        <DialogContent className="max-w-sm border-navy/15">
          <DialogHeader>
            <DialogTitle>{t("adminConversations.startByPhone")}</DialogTitle>
          </DialogHeader>
          <div>
            <Label>{t("adminContacts.phone")}</Label>
            <Input
              value={startPhone}
              onChange={(e) => setStartPhone(e.target.value)}
              placeholder="+1…"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setStartOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              className="bg-navy text-stone"
              onClick={() => void handleStart()}
            >
              {t("adminConversations.start")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={linkOpen} onOpenChange={setLinkOpen}>
        <DialogContent className="max-w-sm border-navy/15">
          <DialogHeader>
            <DialogTitle>{t("adminConversations.linkContact")}</DialogTitle>
          </DialogHeader>
          <Select value={linkContactId} onValueChange={setLinkContactId}>
            <SelectTrigger>
              <SelectValue placeholder={t("adminConversations.pickContact")} />
            </SelectTrigger>
            <SelectContent>
              {contacts.map((c) => (
                <SelectItem key={c.id} value={String(c.id)}>
                  {c.firstName} {c.lastName}
                  {c.phone ? ` · ${c.phone}` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <DialogFooter>
            <Button variant="outline" onClick={() => setLinkOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              className="bg-navy text-stone"
              disabled={!linkContactId || mutating}
              onClick={() => void handleLink()}
            >
              {t("adminConversations.linkConfirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
