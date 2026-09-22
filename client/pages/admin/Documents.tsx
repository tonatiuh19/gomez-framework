import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { FileText, Trash2, Upload } from "lucide-react";
import { AgGridReact } from "ag-grid-react";
import {
  AllCommunityModule,
  ModuleRegistry,
  themeQuartz,
  type ColDef,
  type ICellRendererParams,
  type ValueFormatterParams,
} from "ag-grid-community";
import PageMeta from "@/components/PageMeta";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  deleteDocument,
  fetchDocuments,
  fetchIntegrations,
  setDocumentsFilters,
  uploadDocument,
} from "@/store/slices/documentsSlice";
import type { CrmDocument } from "@shared/api";

ModuleRegistry.registerModules([AllCommunityModule]);

const gridTheme = themeQuartz.withParams({
  accentColor: "#C9A24B",
  backgroundColor: "#ffffff",
  borderColor: "rgba(11, 31, 58, 0.12)",
  headerBackgroundColor: "#0b1f3a",
  headerTextColor: "#F5F5F5",
  foregroundColor: "#0b1f3a",
  rowHoverColor: "rgba(201, 162, 75, 0.08)",
  fontFamily: "Inter, sans-serif",
  fontSize: 13,
  headerFontSize: 11,
  headerFontWeight: 700,
});

function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export default function AdminDocuments() {
  const { t, i18n } = useTranslation();
  const dispatch = useAppDispatch();
  const fileRef = useRef<HTMLInputElement>(null);
  const { documents, total, loading, uploading, error, filters, integrations } =
    useAppSelector((s) => s.documents);

  const [q, setQ] = useState(filters.q ?? "");
  const [folder, setFolder] = useState(filters.folder ?? "");
  const [title, setTitle] = useState("");
  const [tags, setTags] = useState("");
  const [linkTaskId, setLinkTaskId] = useState("");
  const [dragOver, setDragOver] = useState(false);

  const folders = useMemo(() => {
    const set = new Set<string>();
    for (const d of documents) {
      if (d.folder) set.add(d.folder);
    }
    return Array.from(set).sort();
  }, [documents]);

  const reload = useCallback(
    (next?: { q?: string; folder?: string }) => {
      const nextQ = next?.q ?? q;
      const nextFolder = next?.folder ?? folder;
      dispatch(setDocumentsFilters({ q: nextQ, folder: nextFolder || undefined }));
      void dispatch(
        fetchDocuments({
          page: 1,
          limit: 100,
          q: nextQ || undefined,
          folder: nextFolder || undefined,
        }),
      );
    },
    [dispatch, folder, q],
  );

  useEffect(() => {
    reload();
    void dispatch(fetchIntegrations());
    // eslint-disable-next-line react-hooks/exhaustive-deps -- initial
  }, [dispatch]);

  const handleFiles = async (files: FileList | File[] | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    await dispatch(
      uploadDocument({
        file,
        title: title.trim() || file.name,
        folder: folder || undefined,
        tags: tags.trim() || undefined,
        entityType: linkTaskId.trim() ? "task" : undefined,
        entityId: linkTaskId.trim() || undefined,
      }),
    );
    setTitle("");
    setTags("");
    setLinkTaskId("");
    reload();
  };

  const columnDefs = useMemo<ColDef<CrmDocument>[]>(
    () => [
      {
        field: "title",
        headerName: t("crm.documents.columns.title"),
        flex: 1.4,
        minWidth: 160,
      },
      {
        field: "filename",
        headerName: t("crm.documents.columns.filename"),
        flex: 1.2,
        minWidth: 140,
      },
      {
        field: "folder",
        headerName: t("crm.documents.columns.folder"),
        flex: 0.8,
        minWidth: 100,
        valueFormatter: (p) => p.value || "—",
      },
      {
        field: "sizeBytes",
        headerName: t("crm.documents.columns.size"),
        flex: 0.7,
        minWidth: 90,
        valueFormatter: (p: ValueFormatterParams<CrmDocument>) =>
          formatBytes(Number(p.value ?? 0)),
      },
      {
        field: "createdAt",
        headerName: t("crm.documents.columns.created"),
        flex: 1,
        minWidth: 130,
        valueFormatter: (p: ValueFormatterParams<CrmDocument>) => {
          if (!p.value) return "—";
          return new Date(String(p.value)).toLocaleString(i18n.language, {
            month: "short",
            day: "numeric",
            year: "numeric",
          });
        },
      },
      {
        headerName: "",
        width: 70,
        sortable: false,
        filter: false,
        cellRenderer: (p: ICellRendererParams<CrmDocument>) => {
          if (!p.data) return null;
          return (
            <button
              type="button"
              className="inline-flex h-8 w-8 items-center justify-center text-navy/40 hover:text-destructive"
              title={t("crm.documents.delete")}
              onClick={(e) => {
                e.stopPropagation();
                void dispatch(deleteDocument(p.data!.publicId));
              }}
            >
              <Trash2 className="h-4 w-4" />
            </button>
          );
        },
      },
    ],
    [t, i18n.language, dispatch],
  );

  return (
    <div>
      <PageMeta
        title={t("crm.documents.title")}
        description={t("crm.documents.description")}
        canonical="/admin/documents"
        noIndex
      />

      <div className="mb-6 flex items-start gap-4 sm:mb-8">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center border border-gold/40 bg-navy text-gold">
          <FileText className="h-5 w-5" />
        </div>
        <div>
          <h1 className="font-display text-2xl font-bold uppercase tracking-[-0.03em] text-navy sm:text-3xl">
            {t("crm.documents.title")}
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-navy/55">
            {t("crm.documents.description")}
          </p>
        </div>
      </div>

      {integrations && !integrations.blob.configured && (
        <div className="mb-4 border border-amber-500/30 bg-amber-50 px-4 py-3 text-sm text-navy/80">
          {t("crm.documents.blobRequired")}
        </div>
      )}

      {error && (
        <div className="mb-4 border border-destructive/20 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      )}

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          void handleFiles(e.dataTransfer.files);
        }}
        className={[
          "mb-4 border border-dashed px-4 py-8 text-center transition-colors",
          dragOver
            ? "border-gold bg-gold/10"
            : "border-navy/20 bg-white hover:border-gold/50",
        ].join(" ")}
      >
        <Upload className="mx-auto h-6 w-6 text-gold" />
        <p className="mt-2 text-sm font-medium text-navy">
          {uploading
            ? t("crm.documents.uploading")
            : t("crm.documents.dropzone")}
        </p>
        <p className="mt-1 text-xs text-navy/45">
          {t("crm.documents.dropzoneHint")}
        </p>
        <div className="mx-auto mt-4 grid max-w-xl gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="text-left">
            <Label className="text-xs">{t("crm.documents.fields.title")}</Label>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1"
            />
          </div>
          <div className="text-left">
            <Label className="text-xs">{t("crm.documents.fields.folder")}</Label>
            <Input
              value={folder}
              onChange={(e) => setFolder(e.target.value)}
              className="mt-1"
              placeholder={t("crm.documents.folderPlaceholder")}
            />
          </div>
          <div className="text-left">
            <Label className="text-xs">{t("crm.documents.fields.tags")}</Label>
            <Input
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              className="mt-1"
              placeholder="ops, legal"
            />
          </div>
          <div className="text-left">
            <Label className="text-xs">{t("crm.documents.fields.linkTask")}</Label>
            <Input
              value={linkTaskId}
              onChange={(e) => setLinkTaskId(e.target.value)}
              className="mt-1"
              placeholder={t("crm.documents.linkTaskPlaceholder")}
            />
          </div>
        </div>
        <input
          ref={fileRef}
          type="file"
          className="hidden"
          onChange={(e) => {
            void handleFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <Button
          type="button"
          variant="navy" className="mt-4"
          disabled={uploading}
          onClick={() => fileRef.current?.click()}
        >
          {t("crm.documents.browse")}
        </Button>
      </div>

      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center">
        <form
          className="flex flex-1 gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            reload({ q, folder });
          }}
        >
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("crm.documents.searchPlaceholder")}
            className="border-navy/15 bg-white"
          />
          <Button type="submit" variant="outline" className="border-navy/20">
            {t("crm.common.search")}
          </Button>
        </form>
        <Select
          value={folder || "all"}
          onValueChange={(v) => {
            const next = v === "all" ? "" : v;
            setFolder(next);
            reload({ folder: next });
          }}
        >
          <SelectTrigger className="w-full border-navy/15 bg-white sm:w-48">
            <SelectValue placeholder={t("crm.documents.allFolders")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("crm.documents.allFolders")}</SelectItem>
            {folders.map((f) => (
              <SelectItem key={f} value={f}>
                {f}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <p className="mb-3 text-xs font-medium text-navy/45">
        {t("crm.documents.total", { count: total })}
      </p>

      <div className="border border-navy/10 bg-white">
        <div className="h-[min(520px,65vh)] w-full">
          <AgGridReact<CrmDocument>
            theme={gridTheme}
            rowData={documents}
            columnDefs={columnDefs}
            loading={loading}
            getRowId={(p) => p.data.publicId}
            defaultColDef={{ sortable: true, filter: true, resizable: true }}
            animateRows
            overlayNoRowsTemplate={`<span class="text-sm text-navy/50">${t("crm.documents.empty")}</span>`}
          />
        </div>
      </div>
    </div>
  );
}
