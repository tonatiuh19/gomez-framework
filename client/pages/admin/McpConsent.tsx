import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Shield } from "lucide-react";
import PageMeta from "@/components/PageMeta";
import { Button } from "@/components/ui/button";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  callMcpTool,
  fetchMcpAudit,
  fetchMcpTools,
} from "@/store/slices/mcpSlice";

export default function AdminMcpConsent() {
  const { t, i18n } = useTranslation();
  const dispatch = useAppDispatch();
  const { tools, audit, loading, calling, error, lastCallResult } =
    useAppSelector((s) => s.mcp);
  const [selected, setSelected] = useState<string>("");

  useEffect(() => {
    void dispatch(fetchMcpTools());
    void dispatch(fetchMcpAudit());
  }, [dispatch]);

  useEffect(() => {
    if (!selected && tools.length) {
      const write = tools.find((x) => x.requiresConfirm);
      setSelected(write?.name || tools[0].name);
    }
  }, [tools, selected]);

  const selectedTool = tools.find((x) => x.name === selected);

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
