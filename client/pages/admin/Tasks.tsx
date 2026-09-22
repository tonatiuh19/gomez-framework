import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import {
  CheckSquare,
  LayoutGrid,
  List,
  Plus,
  Trash2,
  MessageSquare,
  Clock,
  Link2,
  ListChecks,
  FileText,
  Paperclip,
} from "lucide-react";
import { AgGridReact } from "ag-grid-react";
import {
  AllCommunityModule,
  ModuleRegistry,
  themeQuartz,
  type ColDef,
  type ValueFormatterParams,
} from "ag-grid-community";
import PageMeta from "@/components/PageMeta";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { fetchTeam } from "@/store/slices/teamSlice";
import { uploadDocument } from "@/store/slices/documentsSlice";
import {
  addChecklistItem,
  addDependency,
  addTaskComment,
  addTimeEntry,
  changeTaskStatus,
  createTask,
  deleteTask,
  fetchTaskDetail,
  fetchTasks,
  fetchWorkflows,
  patchTask,
  setTaskWatchers,
  setTasksFilters,
  toggleChecklistItem,
  clearSelectedTask,
  type TasksView,
} from "@/store/slices/tasksSlice";
import type { CrmTaskListItem, CrmTaskPriority } from "@shared/api";
import TaskBoard from "./TaskBoard";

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

const PRIORITIES: CrmTaskPriority[] = [
  "none",
  "low",
  "medium",
  "high",
  "urgent",
];

function toDatetimeLocal(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fromDatetimeLocal(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function mentionTokenForMember(m: {
  firstName: string;
  lastName: string;
}): string {
  const full = `${m.firstName} ${m.lastName}`.trim();
  return full.includes(" ") ? `@"${full}"` : `@${full}`;
}

function renderCommentBody(body: string): ReactNode[] {
  const parts: React.ReactNode[] = [];
  const re =
    /@(?:"([^"]+)"|id:\d+\b|[^\s@]+@[^\s@]+\.[^\s@]+|[A-Za-z][A-Za-z0-9._-]*)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let key = 0;
  while ((m = re.exec(body)) !== null) {
    if (m.index > last) {
      parts.push(body.slice(last, m.index));
    }
    parts.push(
      <span key={`m-${key++}`} className="font-semibold text-gold">
        {m[0]}
      </span>,
    );
    last = m.index + m[0].length;
  }
  if (last < body.length) parts.push(body.slice(last));
  return parts;
}

export default function AdminTasks() {
  const { t, i18n } = useTranslation();
  const dispatch = useAppDispatch();
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    workflows,
    tasks,
    total,
    filters,
    selectedTask,
    listLoading,
    detailLoading,
    mutating,
    error,
  } = useAppSelector((s) => s.tasks);
  const { members } = useAppSelector((s) => s.team);
  const { uploading } = useAppSelector((s) => s.documents);

  const [view, setView] = useState<TasksView>(filters.view ?? "board");
  const [q, setQ] = useState(filters.q ?? "");
  const [createOpen, setCreateOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);

  const [createTitle, setCreateTitle] = useState("");
  const [createDescription, setCreateDescription] = useState("");
  const [createPriority, setCreatePriority] =
    useState<CrmTaskPriority>("medium");
  const [createAssignee, setCreateAssignee] = useState<string>("");
  const [createDue, setCreateDue] = useState("");
  const [createFiles, setCreateFiles] = useState<File[]>([]);

  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editPriority, setEditPriority] = useState<CrmTaskPriority>("none");
  const [editAssignee, setEditAssignee] = useState<string>("");
  const [editDue, setEditDue] = useState("");
  const [editWatchers, setEditWatchers] = useState<number[]>([]);
  const [commentBody, setCommentBody] = useState("");
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [checklistTitle, setChecklistTitle] = useState("");
  const [timeMinutes, setTimeMinutes] = useState("");
  const [timeNote, setTimeNote] = useState("");
  const [depTaskId, setDepTaskId] = useState("");
  const [depType, setDepType] = useState<"blocks" | "blocked_by" | "relates">(
    "blocks",
  );
  const commentRef = useRef<HTMLTextAreaElement>(null);
  const detailAttachRef = useRef<HTMLInputElement>(null);
  const createAttachRef = useRef<HTMLInputElement>(null);

  const defaultWorkflow = useMemo(
    () => workflows.find((w) => w.isDefault) ?? workflows[0],
    [workflows],
  );
  const statuses = defaultWorkflow?.statuses ?? [];

  const reload = useCallback(
    (next?: { view?: TasksView; q?: string }) => {
      const nextView = next?.view ?? view;
      const nextQ = next?.q ?? q;
      dispatch(setTasksFilters({ view: nextView, q: nextQ }));
      void dispatch(
        fetchTasks({
          view: nextView,
          q: nextQ || undefined,
          page: 1,
          limit: 100,
        }),
      );
    },
    [dispatch, q, view],
  );

  useEffect(() => {
    void dispatch(fetchWorkflows());
    void dispatch(fetchTeam());
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- initial load only
  }, [dispatch]);

  useEffect(() => {
    const openId = searchParams.get("open");
    if (!openId) return;
    setDetailOpen(true);
    void dispatch(fetchTaskDetail(openId));
    const next = new URLSearchParams(searchParams);
    next.delete("open");
    setSearchParams(next, { replace: true });
  }, [dispatch, searchParams, setSearchParams]);

  useEffect(() => {
    if (!selectedTask) return;
    setEditTitle(selectedTask.title);
    setEditDescription(selectedTask.description ?? "");
    setEditNotes(selectedTask.extraNotes ?? "");
    setEditPriority(selectedTask.priority);
    setEditAssignee(
      selectedTask.assigneeAdminId != null
        ? String(selectedTask.assigneeAdminId)
        : "",
    );
    setEditDue(toDatetimeLocal(selectedTask.dueAt));
    setEditWatchers(selectedTask.watchers ?? []);
  }, [selectedTask]);

  const mentionSuggestions = useMemo(() => {
    if (mentionQuery == null) return [];
    const qLower = mentionQuery.toLowerCase();
    return members
      .filter((m) => {
        const full = `${m.firstName} ${m.lastName}`.toLowerCase();
        return (
          full.includes(qLower)
          || m.email.toLowerCase().includes(qLower)
          || m.firstName.toLowerCase().startsWith(qLower)
        );
      })
      .slice(0, 6);
  }, [mentionQuery, members]);

  const updateCommentBody = (value: string) => {
    setCommentBody(value);
    const at = value.lastIndexOf("@");
    if (at < 0) {
      setMentionQuery(null);
      return;
    }
    const after = value.slice(at + 1);
    if (after.includes("\n") || (after.includes(" ") && !after.startsWith('"'))) {
      setMentionQuery(null);
      return;
    }
    setMentionQuery(after.replace(/^"/, ""));
  };

  const insertMention = (member: {
    firstName: string;
    lastName: string;
  }) => {
    const at = commentBody.lastIndexOf("@");
    if (at < 0) return;
    const token = mentionTokenForMember(member);
    const next = `${commentBody.slice(0, at)}${token} `;
    setCommentBody(next);
    setMentionQuery(null);
    commentRef.current?.focus();
  };

  const openDetail = (publicId: string) => {
    setDetailOpen(true);
    void dispatch(fetchTaskDetail(publicId));
  };

  const attachFilesToTask = async (publicId: string, files: File[]) => {
    let ok = 0;
    for (const file of files) {
      const result = await dispatch(
        uploadDocument({
          file,
          entityType: "task",
          entityId: publicId,
        }),
      );
      if (uploadDocument.fulfilled.match(result)) ok += 1;
    }
    return ok;
  };

  const handleCreate = async () => {
    if (!createTitle.trim()) return;
    const result = await dispatch(
      createTask({
        title: createTitle.trim(),
        description: createDescription.trim() || undefined,
        priority: createPriority,
        assigneeAdminId: createAssignee ? Number(createAssignee) : null,
        dueAt: fromDatetimeLocal(createDue),
      }),
    );
    if (createTask.fulfilled.match(result)) {
      const publicId = result.payload.publicId;
      if (createFiles.length) {
        await attachFilesToTask(publicId, createFiles);
      }
      setCreateOpen(false);
      setCreateTitle("");
      setCreateDescription("");
      setCreatePriority("medium");
      setCreateAssignee("");
      setCreateDue("");
      setCreateFiles([]);
      reload();
      openDetail(publicId);
    }
  };

  const handleDetailAttach = async (files: FileList | null) => {
    if (!selectedTask || !files?.length) return;
    const ok = await attachFilesToTask(
      selectedTask.publicId,
      Array.from(files),
    );
    if (ok > 0) {
      void dispatch(fetchTaskDetail(selectedTask.publicId));
    }
    if (detailAttachRef.current) detailAttachRef.current.value = "";
  };

  const columnDefs = useMemo<ColDef<CrmTaskListItem>[]>(
    () => [
      {
        field: "taskKey",
        headerName: t("crm.tasks.columns.key"),
        flex: 0.7,
        minWidth: 100,
      },
      {
        field: "title",
        headerName: t("crm.tasks.columns.title"),
        flex: 1.6,
        minWidth: 180,
      },
      {
        field: "statusName",
        headerName: t("crm.tasks.columns.status"),
        flex: 1,
        minWidth: 120,
      },
      {
        field: "priority",
        headerName: t("crm.tasks.columns.priority"),
        flex: 0.8,
        minWidth: 100,
        valueFormatter: (p: ValueFormatterParams<CrmTaskListItem>) =>
          t(`crm.tasks.priority.${p.value}`, {
            defaultValue: String(p.value ?? ""),
          }),
      },
      {
        field: "assigneeName",
        headerName: t("crm.tasks.columns.assignee"),
        flex: 1,
        minWidth: 120,
        valueFormatter: (p) => p.value || "—",
      },
      {
        field: "dueAt",
        headerName: t("crm.tasks.columns.due"),
        flex: 1,
        minWidth: 130,
        valueFormatter: (p: ValueFormatterParams<CrmTaskListItem>) => {
          if (!p.value) return "—";
          return new Date(String(p.value)).toLocaleString(i18n.language, {
            month: "short",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          });
        },
      },
    ],
    [t, i18n.language],
  );

  const handleSaveDetail = async () => {
    if (!selectedTask) return;
    await dispatch(
      patchTask({
        publicId: selectedTask.publicId,
        expectedVersion: selectedTask.version,
        title: editTitle.trim(),
        description: editDescription.trim() || null,
        extraNotes: editNotes.trim() || null,
        priority: editPriority,
        assigneeAdminId: editAssignee ? Number(editAssignee) : null,
        dueAt: fromDatetimeLocal(editDue),
      }),
    );
    reload();
  };

  return (
    <div>
      <PageMeta
        title={t("crm.tasks.title")}
        description={t("crm.tasks.description")}
        canonical="/admin/tasks"
        noIndex
      />

      <div className="mb-6 flex flex-col gap-4 sm:mb-8 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center border border-gold/40 bg-navy text-gold">
            <CheckSquare className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold uppercase tracking-[-0.03em] text-navy sm:text-3xl">
              {t("crm.tasks.title")}
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-navy/55">
              {t("crm.tasks.description")}
            </p>
          </div>
        </div>
        <Button
          type="button"
          onClick={() => setCreateOpen(true)}
          variant="navy"
        >
          <Plus className="h-4 w-4" />
          {t("crm.tasks.create")}
        </Button>
      </div>

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-1 border border-navy/10 bg-white p-1">
          <button
            type="button"
            onClick={() => {
              setView("board");
              reload({ view: "board" });
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide ${
              view === "board"
                ? "bg-navy text-gold"
                : "text-navy/55 hover:bg-navy/5"
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            {t("crm.tasks.viewBoard")}
          </button>
          <button
            type="button"
            onClick={() => {
              setView("list");
              reload({ view: "list" });
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide ${
              view === "list"
                ? "bg-navy text-gold"
                : "text-navy/55 hover:bg-navy/5"
            }`}
          >
            <List className="h-3.5 w-3.5" />
            {t("crm.tasks.viewList")}
          </button>
        </div>
        <form
          className="flex w-full max-w-md gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            reload({ q });
          }}
        >
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("crm.tasks.searchPlaceholder")}
            className="border-navy/15 bg-white"
          />
          <Button type="submit" variant="outline" className="border-navy/20">
            {t("crm.common.search")}
          </Button>
        </form>
      </div>

      <p className="mb-3 text-xs font-medium text-navy/45">
        {t("crm.tasks.total", { count: total })}
      </p>

      {error && (
        <div className="mb-4 border border-destructive/20 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      )}

      {view === "list" ? (
        <div className="border border-navy/10 bg-white">
          <div className="h-[min(560px,70vh)] w-full">
            <AgGridReact<CrmTaskListItem>
              theme={gridTheme}
              rowData={tasks}
              columnDefs={columnDefs}
              loading={listLoading}
              getRowId={(p) => p.data.publicId}
              onRowClicked={(e) => {
                if (e.data?.publicId) openDetail(e.data.publicId);
              }}
              defaultColDef={{ sortable: true, filter: true, resizable: true }}
              animateRows
              overlayNoRowsTemplate={`<span class="text-sm text-navy/50">${t("crm.tasks.empty")}</span>`}
            />
          </div>
        </div>
      ) : (
        <TaskBoard
          statuses={statuses}
          tasks={tasks}
          onOpen={openDetail}
          onStatusChange={(publicId, statusId) => {
            void dispatch(changeTaskStatus({ publicId, statusId })).then(() =>
              reload(),
            );
          }}
        />
      )}

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-display">
              {t("crm.tasks.create")}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>{t("crm.tasks.fields.title")}</Label>
              <Input
                value={createTitle}
                onChange={(e) => setCreateTitle(e.target.value)}
                className="mt-1"
              />
            </div>
            <div>
              <Label>{t("crm.tasks.fields.description")}</Label>
              <Textarea
                value={createDescription}
                onChange={(e) => setCreateDescription(e.target.value)}
                className="mt-1"
                rows={3}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label>{t("crm.tasks.fields.priority")}</Label>
                <Select
                  value={createPriority}
                  onValueChange={(v) =>
                    setCreatePriority(v as CrmTaskPriority)
                  }
                >
                  <SelectTrigger className="mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PRIORITIES.map((p) => (
                      <SelectItem key={p} value={p}>
                        {t(`crm.tasks.priority.${p}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>{t("crm.tasks.fields.assignee")}</Label>
                <Select
                  value={createAssignee || "none"}
                  onValueChange={(v) =>
                    setCreateAssignee(v === "none" ? "" : v)
                  }
                >
                  <SelectTrigger className="mt-1">
                    <SelectValue placeholder={t("crm.tasks.unassigned")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">
                      {t("crm.tasks.unassigned")}
                    </SelectItem>
                    {members.map((m) => (
                      <SelectItem key={m.id} value={String(m.id)}>
                        {m.firstName} {m.lastName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label>{t("crm.tasks.fields.due")}</Label>
              <Input
                type="datetime-local"
                value={createDue}
                onChange={(e) => setCreateDue(e.target.value)}
                className="mt-1"
              />
            </div>
            <div>
              <Label>{t("crm.tasks.fields.attachments")}</Label>
              <input
                ref={createAttachRef}
                type="file"
                multiple
                className="mt-1 block w-full text-sm text-navy file:mr-3 file:border-0 file:bg-navy file:px-3 file:py-2 file:text-xs file:font-semibold file:uppercase file:tracking-wide file:text-stone"
                onChange={(e) =>
                  setCreateFiles(e.target.files ? Array.from(e.target.files) : [])
                }
              />
              {createFiles.length > 0 && (
                <p className="mt-1 text-xs text-navy/55">
                  {t("crm.tasks.attachCount", { count: createFiles.length })}
                </p>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              onClick={() => void handleCreate()}
              disabled={mutating || !createTitle.trim()}
              variant="navy"
            >
              {t("common.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Sheet
        open={detailOpen}
        onOpenChange={(open) => {
          setDetailOpen(open);
          if (!open) dispatch(clearSelectedTask());
        }}
      >
        <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
          <SheetHeader>
            <SheetTitle className="font-display">
              {selectedTask?.taskKey ?? t("crm.tasks.detail")}
            </SheetTitle>
          </SheetHeader>

          {detailLoading && !selectedTask ? (
            <p className="mt-6 text-sm text-navy/50">{t("common.loading")}</p>
          ) : selectedTask ? (
            <div className="mt-6 space-y-5">
              <div>
                <Label>{t("crm.tasks.fields.title")}</Label>
                <Input
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="mt-1"
                />
              </div>
              <div>
                <Label>{t("crm.tasks.fields.description")}</Label>
                <Textarea
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  className="mt-1"
                  rows={3}
                />
              </div>
              <div>
                <Label>{t("crm.tasks.fields.notes")}</Label>
                <Textarea
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="mt-1"
                  rows={2}
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label>{t("crm.tasks.fields.priority")}</Label>
                  <Select
                    value={editPriority}
                    onValueChange={(v) =>
                      setEditPriority(v as CrmTaskPriority)
                    }
                  >
                    <SelectTrigger className="mt-1">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PRIORITIES.map((p) => (
                        <SelectItem key={p} value={p}>
                          {t(`crm.tasks.priority.${p}`)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>{t("crm.tasks.fields.status")}</Label>
                  <Select
                    value={String(selectedTask.statusId)}
                    onValueChange={(v) => {
                      void dispatch(
                        changeTaskStatus({
                          publicId: selectedTask.publicId,
                          statusId: Number(v),
                        }),
                      ).then(() => reload());
                    }}
                  >
                    <SelectTrigger className="mt-1">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {statuses.map((s) => (
                        <SelectItem key={s.id} value={String(s.id)}>
                          {s.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>{t("crm.tasks.fields.assignee")}</Label>
                  <Select
                    value={editAssignee || "none"}
                    onValueChange={(v) =>
                      setEditAssignee(v === "none" ? "" : v)
                    }
                  >
                    <SelectTrigger className="mt-1">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">
                        {t("crm.tasks.unassigned")}
                      </SelectItem>
                      {members.map((m) => (
                        <SelectItem key={m.id} value={String(m.id)}>
                          {m.firstName} {m.lastName}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>{t("crm.tasks.fields.due")}</Label>
                  <Input
                    type="datetime-local"
                    value={editDue}
                    onChange={(e) => setEditDue(e.target.value)}
                    className="mt-1"
                  />
                </div>
              </div>

              <div>
                <Label>{t("crm.tasks.fields.watchers")}</Label>
                <div className="mt-2 max-h-36 space-y-2 overflow-auto border border-navy/10 p-2">
                  {members.map((m) => {
                    const checked = editWatchers.includes(m.id);
                    return (
                      <label
                        key={m.id}
                        className="flex items-center gap-2 text-sm text-navy/75"
                      >
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(v) => {
                            setEditWatchers((prev) =>
                              v
                                ? [...new Set([...prev, m.id])]
                                : prev.filter((id) => id !== m.id),
                            );
                          }}
                        />
                        <span>
                          {m.firstName} {m.lastName}
                        </span>
                      </label>
                    );
                  })}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-2"
                  disabled={mutating}
                  onClick={() => {
                    if (!selectedTask) return;
                    void dispatch(
                      setTaskWatchers({
                        publicId: selectedTask.publicId,
                        adminIds: editWatchers,
                      }),
                    );
                  }}
                >
                  {t("crm.tasks.saveWatchers")}
                </Button>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  onClick={() => void handleSaveDetail()}
                  disabled={mutating}
                  variant="navy"
                >
                  {t("common.save")}
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  onClick={() => {
                    void dispatch(deleteTask(selectedTask.publicId)).then(
                      () => {
                        setDetailOpen(false);
                        reload();
                      },
                    );
                  }}
                >
                  <Trash2 className="h-4 w-4" />
                  {t("crm.tasks.delete")}
                </Button>
              </div>

              <section className="border-t border-navy/10 pt-4">
                <h3 className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-navy">
                  <ListChecks className="h-3.5 w-3.5 text-gold" />
                  {t("crm.tasks.checklist")}
                </h3>
                <ul className="space-y-2">
                  {selectedTask.checklist.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center gap-2 text-sm"
                    >
                      <Checkbox
                        checked={item.isDone}
                        onCheckedChange={(checked) => {
                          void dispatch(
                            toggleChecklistItem({
                              publicId: selectedTask.publicId,
                              itemId: item.id,
                              isDone: Boolean(checked),
                            }),
                          );
                        }}
                      />
                      <span
                        className={
                          item.isDone ? "text-navy/40 line-through" : "text-navy"
                        }
                      >
                        {item.title}
                        {item.required ? " *" : ""}
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="mt-2 flex gap-2">
                  <Input
                    value={checklistTitle}
                    onChange={(e) => setChecklistTitle(e.target.value)}
                    placeholder={t("crm.tasks.checklistPlaceholder")}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!checklistTitle.trim()}
                    onClick={() => {
                      void dispatch(
                        addChecklistItem({
                          publicId: selectedTask.publicId,
                          title: checklistTitle.trim(),
                        }),
                      ).then(() => setChecklistTitle(""));
                    }}
                  >
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
              </section>

              <section className="border-t border-navy/10 pt-4">
                <h3 className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-navy">
                  <MessageSquare className="h-3.5 w-3.5 text-gold" />
                  {t("crm.tasks.comments")}
                </h3>
                <p className="mb-3 text-xs text-navy/45">
                  {t("crm.tasks.commentHint")}
                </p>
                <ul className="mb-3 max-h-72 space-y-3 overflow-y-auto pr-1">
                  {selectedTask.comments.length === 0 ? (
                    <li className="text-sm text-navy/45">
                      {t("crm.tasks.commentsEmpty")}
                    </li>
                  ) : (
                    selectedTask.comments.map((c) => (
                      <li
                        key={c.id}
                        className="border border-navy/10 bg-stone/40 px-3 py-2.5 text-sm"
                      >
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <span className="text-xs font-bold text-navy">
                            {c.authorName}
                          </span>
                          <span className="text-[10px] font-medium uppercase tracking-wide text-navy/40">
                            {new Date(c.createdAt).toLocaleString(i18n.language)}
                          </span>
                        </div>
                        <p className="mt-1.5 whitespace-pre-wrap leading-relaxed text-navy/85">
                          {renderCommentBody(c.body)}
                        </p>
                      </li>
                    ))
                  )}
                </ul>
                <div className="relative space-y-2">
                  <Textarea
                    ref={commentRef}
                    value={commentBody}
                    onChange={(e) => updateCommentBody(e.target.value)}
                    placeholder={t("crm.tasks.commentPlaceholder")}
                    rows={3}
                  />
                  {mentionSuggestions.length > 0 && (
                    <ul className="absolute bottom-full left-0 z-20 mb-1 max-h-40 w-full overflow-y-auto border border-navy/15 bg-white shadow-md">
                      {mentionSuggestions.map((m) => (
                        <li key={m.id}>
                          <button
                            type="button"
                            className="flex w-full items-center justify-between px-3 py-2 text-left text-sm text-navy hover:bg-navy/5"
                            onClick={() => insertMention(m)}
                          >
                            <span className="font-medium">
                              {m.firstName} {m.lastName}
                            </span>
                            <span className="text-xs text-navy/45">{m.email}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="flex justify-end">
                    <Button
                      type="button"
                      variant="navy"
                      disabled={!commentBody.trim() || mutating}
                      onClick={() => {
                        void dispatch(
                          addTaskComment({
                            publicId: selectedTask.publicId,
                            body: commentBody.trim(),
                          }),
                        ).then(() => {
                          setCommentBody("");
                          setMentionQuery(null);
                        });
                      }}
                    >
                      {t("crm.tasks.addComment")}
                    </Button>
                  </div>
                </div>
              </section>

              <section className="border-t border-navy/10 pt-4">
                <h3 className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-navy">
                  <Clock className="h-3.5 w-3.5 text-gold" />
                  {t("crm.tasks.timeLog")}
                </h3>
                <ul className="mb-2 space-y-1 text-sm text-navy/70">
                  {selectedTask.timeEntries.map((te) => (
                    <li key={te.id}>
                      {te.minutes}m
                      {te.note ? ` — ${te.note}` : ""}
                    </li>
                  ))}
                </ul>
                <div className="flex flex-wrap gap-2">
                  <Input
                    type="number"
                    min={1}
                    value={timeMinutes}
                    onChange={(e) => setTimeMinutes(e.target.value)}
                    placeholder={t("crm.tasks.minutes")}
                    className="w-24"
                  />
                  <Input
                    value={timeNote}
                    onChange={(e) => setTimeNote(e.target.value)}
                    placeholder={t("crm.tasks.timeNote")}
                    className="min-w-[140px] flex-1"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!timeMinutes || Number(timeMinutes) <= 0}
                    onClick={() => {
                      void dispatch(
                        addTimeEntry({
                          publicId: selectedTask.publicId,
                          minutes: Number(timeMinutes),
                          note: timeNote.trim() || undefined,
                        }),
                      ).then(() => {
                        setTimeMinutes("");
                        setTimeNote("");
                      });
                    }}
                  >
                    {t("crm.tasks.logTime")}
                  </Button>
                </div>
              </section>

              <section className="border-t border-navy/10 pt-4">
                <h3 className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-navy">
                  <Link2 className="h-3.5 w-3.5 text-gold" />
                  {t("crm.tasks.dependencies")}
                </h3>
                <ul className="mb-2 space-y-1 text-sm text-navy/70">
                  {selectedTask.dependencies.map((d) => (
                    <li key={d.id}>
                      {t(`crm.tasks.depType.${d.depType}`)} →{" "}
                      {d.dependsOnTaskKey}
                    </li>
                  ))}
                </ul>
                <div className="flex flex-wrap gap-2">
                  <Input
                    value={depTaskId}
                    onChange={(e) => setDepTaskId(e.target.value)}
                    placeholder={t("crm.tasks.depTaskId")}
                    className="w-32"
                  />
                  <Select
                    value={depType}
                    onValueChange={(v) =>
                      setDepType(v as "blocks" | "blocked_by" | "relates")
                    }
                  >
                    <SelectTrigger className="w-36">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="blocks">
                        {t("crm.tasks.depType.blocks")}
                      </SelectItem>
                      <SelectItem value="blocked_by">
                        {t("crm.tasks.depType.blocked_by")}
                      </SelectItem>
                      <SelectItem value="relates">
                        {t("crm.tasks.depType.relates")}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!depTaskId || Number(depTaskId) <= 0}
                    onClick={() => {
                      void dispatch(
                        addDependency({
                          publicId: selectedTask.publicId,
                          dependsOnTaskId: Number(depTaskId),
                          depType,
                        }),
                      ).then(() => setDepTaskId(""));
                    }}
                  >
                    {t("crm.tasks.addDep")}
                  </Button>
                </div>
              </section>

              <section className="border-t border-navy/10 pt-4 pb-8">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-navy">
                    <FileText className="h-3.5 w-3.5 text-gold" />
                    {t("crm.tasks.documents")}
                  </h3>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={uploading || detailLoading}
                    onClick={() => detailAttachRef.current?.click()}
                  >
                    <Paperclip className="h-3.5 w-3.5" />
                    {t("crm.tasks.attach")}
                  </Button>
                  <input
                    ref={detailAttachRef}
                    type="file"
                    multiple
                    className="hidden"
                    onChange={(e) => void handleDetailAttach(e.target.files)}
                  />
                </div>
                {selectedTask.documents?.length ? (
                  <ul className="space-y-2">
                    {selectedTask.documents.map((doc) => (
                      <li key={doc.publicId} className="text-sm text-navy/75">
                        {doc.blobUrl ? (
                          <a
                            href={doc.blobUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="font-medium text-navy underline-offset-2 hover:underline"
                          >
                            {doc.title || doc.filename}
                          </a>
                        ) : (
                          <span className="font-medium">
                            {doc.title || doc.filename}
                          </span>
                        )}
                        <span className="ml-2 text-xs text-navy/40">
                          {doc.filename}
                          {doc.linkRole ? ` · ${doc.linkRole}` : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-navy/45">
                    {t("crm.tasks.documentsEmpty")}
                  </p>
                )}
              </section>
            </div>
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}
