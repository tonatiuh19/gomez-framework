import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { Loader2, Shield, ShieldCheck } from "lucide-react";
import PageMeta from "@/components/PageMeta";
import { Button } from "@/components/ui/button";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  approveMcpConsent,
  callMcpTool,
  fetchMcpAudit,
  fetchMcpTools,
} from "@/store/slices/mcpSlice";

export default function AdminMcpConsent() {
  const { t, i18n } = useTranslation();
  const dispatch = useAppDispatch();
  const [params] = useSearchParams();
  const user = useAppSelector((s) => s.adminAuth.user);
  const { tools, audit, loading, calling, consentBusy, error, lastCallResult } =
    useAppSelector((s) => s.mcp);
  const [selected, setSelected] = useState<string>("");

  const oauth = useMemo(
    () => ({
      client_id: params.get("client_id") || "",
      redirect_uri: params.get("redirect_uri") || "",
      code_challenge: params.get("code_challenge") || "",
      code_challenge_method: params.get("code_challenge_method") || "S256",
      scope: params.get("scope") || "mcp",
      resource: params.get("resource") || "",
      state: params.get("state") || "",
    }),
    [params],
  );

  const isOauthConsent =
    !!oauth.client_id && !!oauth.redirect_uri && !!oauth.code_challenge;

  useEffect(() => {
    if (isOauthConsent) return;
    void dispatch(fetchMcpTools());
    void dispatch(fetchMcpAudit());
  }, [dispatch, isOauthConsent]);

  useEffect(() => {
    if (isOauthConsent) return;
    if (!selected && tools.length) {
      const write = tools.find((x) => x.requiresConfirm);
      setSelected(write?.name || tools[0].name);
    }
  }, [tools, selected, isOauthConsent]);

  const selectedTool = tools.find((x) => x.name === selected);

  const submitConsent = (approve: boolean) => {
    void dispatch(approveMcpConsent({ ...oauth, approve }))
      .unwrap()
      .then((redirectTo) => {
        window.location.href = redirectTo;
      })
      .catch(() => undefined);
  };

  if (isOauthConsent) {
    return (
      <div>
        <PageMeta
          title={t("crm.mcpConsent.oauthTitle")}
          description={t("crm.mcpConsent.oauthSubtitle")}
          canonical="/admin/mcp-consent"
          noIndex
        />
        <div className="mx-auto max-w-lg border border-navy/10 bg-white">
          <div className="flex items-start gap-3 border-b border-navy/10 bg-navy px-5 py-4 text-stone">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-gold" />
            <div>
              <h1 className="font-display text-lg font-bold uppercase tracking-[-0.02em]">
                {t("crm.mcpConsent.oauthTitle")}
              </h1>
              <p className="mt-1 text-sm text-stone/70">
                {t("crm.mcpConsent.oauthSubtitle")}
              </p>
            </div>
          </div>
          <div className="space-y-4 px-5 py-5 text-sm text-navy/70">
            <p>
              {t("crm.mcpConsent.oauthAs", {
                name:
                  user
                    ? `${user.firstName} ${user.lastName}`.trim()
                    : t("crm.mcpConsent.you"),
                email: user?.email || "",
              })}
            </p>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>{t("crm.mcpConsent.permTasks")}</li>
              <li>{t("crm.mcpConsent.permTeam")}</li>
              <li>{t("crm.mcpConsent.permCalendar")}</li>
              <li>{t("crm.mcpConsent.permDocs")}</li>
              <li>{t("crm.mcpConsent.permEmail")}</li>
            </ul>
            <p className="text-xs text-navy/45">{t("crm.mcpConsent.oauthNote")}</p>
            {error && (
              <div className="border border-destructive/20 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {error}
              </div>
            )}
          </div>
          <div className="flex flex-col-reverse gap-2 border-t border-navy/10 px-5 py-4 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="outline"
              disabled={consentBusy}
              onClick={() => submitConsent(false)}
            >
              {t("crm.mcpConsent.deny")}
            </Button>
            <Button
              type="button"
              variant="navy"
              disabled={consentBusy}
              onClick={() => submitConsent(true)}
              className="gap-2"
            >
              {consentBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {t("crm.mcpConsent.allow")}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageMeta
        title={t("crm.mcpConsent.title")}
        description={t("crm.mcpConsent.description")}
        canonical="/admin/mcp-consent"
        noIndex
      />
      <div className="mb-8 flex items-start gap-4">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center border border-gold/40 bg-navy text-gold">
          <Shield className="h-5 w-5" />
        </div>
        <div>
          <h1 className="font-display text-2xl font-bold uppercase tracking-[-0.03em] text-navy sm:text-3xl">
            {t("crm.mcpConsent.title")}
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-navy/55">
            {t("crm.mcpConsent.description")}
          </p>
        </div>
      </div>

      {error && (
        <div className="mb-4 border border-destructive/20 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      )}

      <div className="mb-6 border border-navy/10 bg-white p-5">
        <p className="text-sm leading-relaxed text-navy/65">
          {t("crm.mcpConsent.body")}
        </p>
        <p className="mt-3 text-xs text-navy/45">{t("crm.mcpConsent.confirmHint")}</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="border border-navy/10 bg-white p-5">
          <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-gold">
            {t("crm.mcpConsent.tools")}
          </h2>
          {loading ? (
            <p className="mt-4 text-sm text-navy/50">{t("common.loading")}</p>
          ) : (
            <ul className="mt-4 space-y-2">
              {tools.map((tool) => (
                <li key={tool.name}>
                  <button
                    type="button"
                    onClick={() => setSelected(tool.name)}
                    className={`w-full border px-3 py-2 text-left text-sm transition ${
                      selected === tool.name
                        ? "border-gold bg-gold/10 text-navy"
                        : "border-navy/10 text-navy/70 hover:border-navy/25"
                    }`}
                  >
                    <span className="font-semibold">{tool.name}</span>
                    <span className="mt-0.5 block text-xs text-navy/45">
                      {tool.description}
                      {tool.requiresConfirm
                        ? ` · ${t("crm.mcpConsent.requiresConfirm")}`
                        : ""}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {selectedTool?.requiresConfirm && (
            <div className="mt-4 flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={calling}
                onClick={() =>
                  void dispatch(
                    callMcpTool({
                      name: selectedTool.name,
                      arguments:
                        selectedTool.name === "tasks_create"
                          ? { title: "MCP confirmed task" }
                          : selectedTool.name === "documents_upload"
                            ? {
                                filename: "mcp-hello.txt",
                                contentBase64: btoa("hello from MCP"),
                                mimeType: "text/plain",
                                title: "MCP hello",
                                folder: "mcp",
                              }
                            : selectedTool.name === "send_email"
                              ? {
                                  to: "ops@example.com",
                                  subject: "MCP dry-run preview",
                                  body: "Hello from MCP consent dry-run.",
                                }
                              : {},
                      confirm: false,
                    }),
                  ).then(() => dispatch(fetchMcpAudit()))
                }
              >
                {t("crm.mcpConsent.dryRun")}
              </Button>
              <Button
                type="button"
                disabled={calling}
                variant="navy"
                onClick={() =>
                  void dispatch(
                    callMcpTool({
                      name: selectedTool.name,
                      arguments:
                        selectedTool.name === "tasks_create"
                          ? { title: "MCP confirmed task" }
                          : selectedTool.name === "documents_upload"
                            ? {
                                filename: "mcp-hello.txt",
                                contentBase64: btoa("hello from MCP"),
                                mimeType: "text/plain",
                                title: "MCP hello",
                                folder: "mcp",
                              }
                            : selectedTool.name === "send_email"
                              ? {
                                  to: "ops@example.com",
                                  subject: "MCP confirmed email",
                                  body: "Hello from MCP consent confirm.",
                                }
                              : {},
                      confirm: true,
                    }),
                  ).then(() => dispatch(fetchMcpAudit()))
                }
              >
                {t("crm.mcpConsent.confirmExecute")}
              </Button>
            </div>
          )}

          {lastCallResult != null && (
            <pre className="mt-4 max-h-48 overflow-auto border border-navy/10 bg-stone/40 p-3 text-[11px] text-navy/70">
              {JSON.stringify(lastCallResult, null, 2)}
            </pre>
          )}
        </section>

        <section className="border border-navy/10 bg-white p-5">
          <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-gold">
            {t("crm.mcpConsent.audit")}
          </h2>
          <ul className="mt-4 max-h-[480px] space-y-3 overflow-auto">
            {audit.length === 0 ? (
              <li className="text-sm text-navy/45">{t("crm.mcpConsent.auditEmpty")}</li>
            ) : (
              audit.map((entry) => (
                <li
                  key={entry.id}
                  className="border border-navy/10 px-3 py-2 text-sm"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-semibold text-navy">{entry.toolName}</span>
                    <span className="text-[11px] text-navy/40">
                      {new Date(entry.createdAt).toLocaleString(i18n.language)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-navy/55">
                    {entry.adminName || `#${entry.adminId}`}
                    {entry.confirm
                      ? ` · ${t("crm.mcpConsent.confirmed")}`
                      : ` · ${t("crm.mcpConsent.preview")}`}
                    {entry.error ? ` · ${entry.error}` : ""}
                  </p>
                </li>
              ))
            )}
          </ul>
        </section>
      </div>
    </div>
  );
}
