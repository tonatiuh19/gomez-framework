import {
  useMemo,
  useState,
  type CSSProperties,
  type HTMLAttributes,
} from "react";
import { useTranslation } from "react-i18next";
import { motion, useReducedMotion } from "framer-motion";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { CrmTaskListItem, CrmWorkflow } from "@shared/api";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Status = CrmWorkflow["statuses"][number];

type PendingMove = {
  publicId: string;
  taskKey: string;
  title: string;
  fromStatusId: number;
  toStatusId: number;
};

function TaskCard({
  task,
  onOpen,
  dragAttributes,
  dragListeners,
  setNodeRef,
  style,
  isDragging,
}: {
  task: CrmTaskListItem;
  onOpen: (publicId: string) => void;
  dragAttributes?: HTMLAttributes<HTMLElement>;
  dragListeners?: HTMLAttributes<HTMLElement>;
  setNodeRef?: (node: HTMLElement | null) => void;
  style?: CSSProperties;
  isDragging?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div
      ref={setNodeRef}
      style={style}
      className={[
        "border border-navy/10 bg-stone/40 p-3 text-left transition-colors",
        isDragging
          ? "opacity-40"
          : "cursor-grab hover:border-gold/40 hover:bg-gold/5 active:cursor-grabbing",
      ].join(" ")}
      {...dragAttributes}
      {...dragListeners}
    >
      <button
        type="button"
        className="w-full text-left"
        onClick={(e) => {
          e.stopPropagation();
          onOpen(task.publicId);
        }}
      >
        <div className="text-[10px] font-bold uppercase tracking-wide text-gold">
          {task.taskKey}
        </div>
        <div className="mt-1 text-sm font-semibold text-navy">{task.title}</div>
        <div className="mt-2 flex items-center justify-between text-[11px] text-navy/50">
          <span>
            {t(`crm.tasks.priority.${task.priority}`, {
              defaultValue: task.priority,
            })}
          </span>
          <span>{task.assigneeName || "—"}</span>
        </div>
      </button>
    </div>
  );
}

function SortableTaskCard({
  task,
  onOpen,
}: {
  task: CrmTaskListItem;
  onOpen: (publicId: string) => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: task.publicId,
    data: { type: "task", task },
  });

  const style: CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <TaskCard
      task={task}
      onOpen={onOpen}
      dragAttributes={attributes}
      dragListeners={listeners}
      setNodeRef={setNodeRef}
      style={style}
      isDragging={isDragging}
    />
  );
}

function StatusColumn({
  status,
  tasks,
  onOpen,
}: {
  status: Status;
  tasks: CrmTaskListItem[];
  onOpen: (publicId: string) => void;
}) {
  const { t } = useTranslation();
  const { setNodeRef, isOver } = useDroppable({
    id: `status:${status.id}`,
    data: { type: "column", statusId: status.id },
  });

  return (
    <div
      className={[
        "flex w-[260px] shrink-0 flex-col border bg-white",
        isOver ? "border-gold/60 ring-2 ring-gold/25" : "border-navy/10",
      ].join(" ")}
    >
      <div className="flex items-center justify-between border-b border-navy/10 bg-navy px-3 py-2.5">
        <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-stone">
          {status.name}
        </span>
        <span className="text-[10px] font-semibold text-gold">{tasks.length}</span>
      </div>
      <div
        ref={setNodeRef}
        className="flex min-h-[120px] max-h-[min(520px,60vh)] flex-col gap-2 overflow-y-auto p-2"
      >
        <SortableContext
          items={tasks.map((task) => task.publicId)}
          strategy={verticalListSortingStrategy}
        >
          {tasks.map((task) => (
            <SortableTaskCard key={task.publicId} task={task} onOpen={onOpen} />
          ))}
        </SortableContext>
        {tasks.length === 0 && (
          <p className="px-2 py-6 text-center text-xs text-navy/40">
            {t("crm.tasks.emptyColumn")}
          </p>
        )}
      </div>
    </div>
  );
}

export default function TaskBoard({
  statuses,
  tasks,
  onOpen,
  onStatusChange,
}: {
  statuses: Status[];
  tasks: CrmTaskListItem[];
  onOpen: (publicId: string) => void;
  onStatusChange: (publicId: string, statusId: number) => void;
}) {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [pendingMove, setPendingMove] = useState<PendingMove | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
  );

  const tasksByStatus = useMemo(() => {
    const map = new Map<number, CrmTaskListItem[]>();
    for (const s of statuses) map.set(s.id, []);
    for (const task of tasks) {
      const list = map.get(task.statusId);
      if (list) list.push(task);
      else map.set(task.statusId, [task]);
    }
    return map;
  }, [statuses, tasks]);

  const statusName = (id: number) =>
    statuses.find((s) => s.id === id)?.name ?? `#${id}`;

  const activeTask = activeId
    ? (tasks.find((x) => x.publicId === activeId) ?? null)
    : null;

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(String(event.active.id));
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveId(null);
    const { active, over } = event;
    if (!over) return;
    const publicId = String(active.id);
    const task = tasks.find((x) => x.publicId === publicId);
    if (!task) return;

    let nextStatusId: number | null = null;
    const overId = String(over.id);
    if (overId.startsWith("status:")) {
      nextStatusId = Number(overId.slice("status:".length));
    } else {
      const overTask = tasks.find((x) => x.publicId === overId);
      if (overTask) nextStatusId = overTask.statusId;
    }
    if (!nextStatusId || nextStatusId === task.statusId) return;

    setPendingMove({
      publicId: task.publicId,
      taskKey: task.taskKey,
      title: task.title,
      fromStatusId: task.statusId,
      toStatusId: nextStatusId,
    });
  };

  const confirmMove = () => {
    if (!pendingMove) return;
    onStatusChange(pendingMove.publicId, pendingMove.toStatusId);
    setPendingMove(null);
  };

  if (statuses.length === 0) {
    return <p className="text-sm text-navy/50">{t("crm.tasks.noWorkflow")}</p>;
  }

  return (
    <div>
      <p className="mb-2 text-[11px] text-navy/45">
        {t("crm.tasks.boardDragHint")}
      </p>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragCancel={() => setActiveId(null)}
      >
        <div className="flex gap-3 overflow-x-auto pb-2">
          {statuses.map((status, idx) => (
            <motion.div
              key={status.id}
              initial={reduceMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: reduceMotion ? 0 : idx * 0.04 }}
            >
              <StatusColumn
                status={status}
                tasks={tasksByStatus.get(status.id) ?? []}
                onOpen={onOpen}
              />
            </motion.div>
          ))}
        </div>
        <DragOverlay>
          {activeTask ? (
            <div className="w-[236px] shadow-lg">
              <TaskCard task={activeTask} onOpen={() => undefined} />
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      <AlertDialog
        open={pendingMove != null}
        onOpenChange={(open) => {
          if (!open) setPendingMove(null);
        }}
      >
        <AlertDialogContent className="border-navy/15 bg-white text-navy sm:rounded-none">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display text-navy">
              {t("crm.tasks.confirmStatusTitle")}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-navy/65">
              {pendingMove
                ? t("crm.tasks.confirmStatusBody", {
                    key: pendingMove.taskKey,
                    title: pendingMove.title,
                    from: statusName(pendingMove.fromStatusId),
                    to: statusName(pendingMove.toStatusId),
                  })
                : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              className={cn(
                buttonVariants({ variant: "outline" }),
                "mt-0 border-navy/20",
              )}
            >
              {t("common.cancel")}
            </AlertDialogCancel>
            <AlertDialogAction
              className={cn(buttonVariants({ variant: "navy" }))}
              onClick={confirmMove}
            >
              {t("crm.tasks.confirmStatusAction")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
