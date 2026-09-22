import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { motion, useReducedMotion } from "framer-motion";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Plus,
} from "lucide-react";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  createCalendarEvent,
  deleteCalendarEvent,
  fetchCalendar,
} from "@/store/slices/calendarSlice";

type CalView = "month" | "week";

function startOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function addDays(d: Date, n: number) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

function startOfWeek(d: Date) {
  const x = startOfDay(d);
  const day = x.getDay();
  return addDays(x, -day);
}

function startOfMonth(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

function endOfMonth(d: Date) {
  return new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999);
}

function sameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function toDatetimeLocal(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function AdminCalendar() {
  const { t, i18n } = useTranslation();
  const dispatch = useAppDispatch();
  const reduceMotion = useReducedMotion();
  const { events, tasks, loading, mutating, error } = useAppSelector(
    (s) => s.calendar,
  );

  const [view, setView] = useState<CalView>("month");
  const [anchor, setAnchor] = useState(() => startOfDay(new Date()));
  const [selectedDay, setSelectedDay] = useState(() => startOfDay(new Date()));
  const [mineOnly, setMineOnly] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [eventType, setEventType] = useState<
    "staff" | "meeting" | "deadline" | "other"
  >("meeting");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [allDay, setAllDay] = useState(false);
  const [rrule, setRrule] = useState("");

  const range = useMemo(() => {
    if (view === "week") {
      const from = startOfWeek(anchor);
      const to = addDays(from, 7);
      return { from, to, days: Array.from({ length: 7 }, (_, i) => addDays(from, i)) };
    }
    const monthStart = startOfMonth(anchor);
    const monthEnd = endOfMonth(anchor);
    const gridStart = startOfWeek(monthStart);
    const days: Date[] = [];
    for (let d = gridStart; d <= monthEnd || days.length % 7 !== 0; d = addDays(d, 1)) {
      days.push(d);
      if (days.length >= 42) break;
    }
    while (days.length % 7 !== 0) days.push(addDays(days[days.length - 1], 1));
    return { from: gridStart, to: addDays(days[days.length - 1], 1), days };
  }, [anchor, view]);

  const load = useCallback(() => {
    void dispatch(
      fetchCalendar({
        from: range.from.toISOString(),
        to: range.to.toISOString(),
        mineOnly,
      }),
    );
  }, [dispatch, range.from, range.to, mineOnly]);

  useEffect(() => {
    load();
  }, [load]);

  const itemsForDay = useCallback(
    (day: Date) => {
      const dayEvents = events.filter((e) => {
        const start = new Date(e.startsAt);
        return sameDay(start, day);
      });
      const dayTasks = tasks.filter((task) => {
        const due = new Date(task.dueAt);
        return sameDay(due, day);
      });
      return { dayEvents, dayTasks };
    },
    [events, tasks],
  );

  const selected = itemsForDay(selectedDay);

  const handleCreate = async () => {
    if (!title.trim() || !startsAt) return;
    const result = await dispatch(
      createCalendarEvent({
        title: title.trim(),
        description: description.trim() || undefined,
        eventType,
        startsAt: new Date(startsAt).toISOString(),
        endsAt: endsAt ? new Date(endsAt).toISOString() : null,
        allDay,
        rrule: rrule.trim() || null,
      }),
    );
    if (createCalendarEvent.fulfilled.match(result)) {
      setCreateOpen(false);
      setTitle("");
      setDescription("");
      setRrule("");
      setEndsAt("");
      setAllDay(false);
      load();
    }
  };

  const openCreateForDay = (day: Date) => {
    setSelectedDay(day);
    const start = new Date(day);
    start.setHours(9, 0, 0, 0);
    setStartsAt(toDatetimeLocal(start));
    setCreateOpen(true);
  };

  const monthLabel = anchor.toLocaleDateString(i18n.language, {
    month: "long",
    year: "numeric",
  });

  return (
    <div>
      <PageMeta
        title={t("crm.calendar.title")}
        description={t("crm.calendar.description")}
        canonical="/admin/calendar"
        noIndex
      />

      <div className="mb-6 flex flex-col gap-4 sm:mb-8 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center border border-gold/40 bg-navy text-gold">
            <CalendarDays className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold uppercase tracking-[-0.03em] text-navy sm:text-3xl">
              {t("crm.calendar.title")}
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-navy/55">
              {t("crm.calendar.description")}
            </p>
          </div>
        </div>
        <Button
          type="button"
          onClick={() => openCreateForDay(selectedDay)}
          variant="navy"
        >
          <Plus className="h-4 w-4" />
          {t("crm.calendar.createEvent")}
        </Button>
      </div>

      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 border border-navy/10 bg-white p-1">
            <button
              type="button"
              onClick={() => setView("month")}
              className={`px-3 py-1.5 text-xs font-semibold uppercase tracking-wide ${
                view === "month"
                  ? "bg-navy text-gold"
                  : "text-navy/55 hover:bg-navy/5"
              }`}
            >
              {t("crm.calendar.month")}
            </button>
            <button
              type="button"
              onClick={() => setView("week")}
              className={`px-3 py-1.5 text-xs font-semibold uppercase tracking-wide ${
                view === "week"
                  ? "bg-navy text-gold"
                  : "text-navy/55 hover:bg-navy/5"
              }`}
            >
              {t("crm.calendar.week")}
            </button>
          </div>
          <label className="ml-1 flex items-center gap-2 text-xs text-navy/60">
            <Checkbox
              checked={mineOnly}
              onCheckedChange={(c) => setMineOnly(Boolean(c))}
            />
            {t("crm.calendar.mineOnly")}
          </label>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="border-navy/20"
            onClick={() =>
              setAnchor(
                view === "month"
                  ? new Date(anchor.getFullYear(), anchor.getMonth() - 1, 1)
                  : addDays(anchor, -7),
              )
            }
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="min-w-[140px] text-center text-sm font-semibold text-navy">
            {monthLabel}
          </span>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="border-navy/20"
            onClick={() =>
              setAnchor(
                view === "month"
                  ? new Date(anchor.getFullYear(), anchor.getMonth() + 1, 1)
                  : addDays(anchor, 7),
              )
            }
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {error && (
        <div className="mb-4 border border-destructive/20 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
        <div className="border border-navy/10 bg-white">
          {loading && (
            <p className="border-b border-navy/10 px-4 py-2 text-xs text-navy/45">
              {t("common.loading")}
            </p>
          )}
          <div className="grid grid-cols-7 border-b border-navy/10 bg-navy">
            {Array.from({ length: 7 }).map((_, i) => {
              const label = addDays(startOfWeek(new Date()), i).toLocaleDateString(
                i18n.language,
                { weekday: "short" },
              );
              return (
                <div
                  key={label}
                  className="px-1 py-2 text-center text-[10px] font-bold uppercase tracking-wide text-gold"
                >
                  {label}
                </div>
              );
            })}
          </div>
          <div className="grid grid-cols-7">
            {range.days.map((day) => {
              const { dayEvents, dayTasks } = itemsForDay(day);
              const inMonth =
                view === "week" || day.getMonth() === anchor.getMonth();
              const isSelected = sameDay(day, selectedDay);
              const isToday = sameDay(day, new Date());
              return (
                <button
                  key={day.toISOString()}
                  type="button"
                  onClick={() => setSelectedDay(day)}
                  onDoubleClick={() => openCreateForDay(day)}
                  className={[
                    "min-h-[88px] border-b border-r border-navy/10 p-1.5 text-left transition-colors",
                    inMonth ? "bg-white" : "bg-stone/40",
                    isSelected ? "ring-2 ring-inset ring-gold/60" : "",
                    "hover:bg-gold/5",
                  ].join(" ")}
                >
                  <div
                    className={[
                      "mb-1 text-[11px] font-semibold",
                      isToday ? "text-gold" : "text-navy/70",
                    ].join(" ")}
                  >
                    {day.getDate()}
                  </div>
                  <div className="space-y-0.5">
                    {dayEvents.slice(0, 2).map((e) => (
                      <div
                        key={e.publicId}
                        className="truncate bg-navy/90 px-1 py-0.5 text-[9px] font-medium text-stone"
                      >
                        {e.title}
                      </div>
                    ))}
                    {dayTasks.slice(0, 2).map((task) => (
                      <div
                        key={task.publicId}
                        className="truncate border border-gold/40 bg-gold/15 px-1 py-0.5 text-[9px] font-medium text-navy"
                      >
                        {task.taskKey}
                      </div>
                    ))}
                    {dayEvents.length + dayTasks.length > 4 && (
                      <div className="text-[9px] text-navy/40">
                        +{dayEvents.length + dayTasks.length - 4}
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <aside className="border border-navy/10 bg-white p-4">
          <h2 className="font-display text-sm font-bold uppercase tracking-wide text-navy">
            {selectedDay.toLocaleDateString(i18n.language, {
              weekday: "long",
              month: "short",
              day: "numeric",
            })}
          </h2>
          <div className="mt-4 space-y-3">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-gold">
                {t("crm.calendar.events")}
              </p>
              {selected.dayEvents.length === 0 ? (
                <p className="mt-2 text-xs text-navy/45">
                  {t("crm.calendar.noEvents")}
                </p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {selected.dayEvents.map((e, idx) => (
                    <motion.li
                      key={e.publicId}
                      initial={reduceMotion ? false : { opacity: 0, x: 6 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: reduceMotion ? 0 : idx * 0.04 }}
                      className="border border-navy/10 bg-stone/30 px-3 py-2"
                    >
                      <div className="text-sm font-semibold text-navy">
                        {e.title}
                      </div>
                      <div className="mt-0.5 text-[11px] text-navy/50">
                        {t(`crm.calendar.eventType.${e.eventType}`)}
                        {!e.allDay &&
                          ` · ${new Date(e.startsAt).toLocaleTimeString(i18n.language, {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}`}
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="mt-1 h-7 px-2 text-xs text-destructive"
                        onClick={() => {
                          void dispatch(deleteCalendarEvent(e.publicId)).then(
                            () => load(),
                          );
                        }}
                      >
                        {t("crm.calendar.deleteEvent")}
                      </Button>
                    </motion.li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-gold">
                {t("crm.calendar.taskDue")}
              </p>
              {selected.dayTasks.length === 0 ? (
                <p className="mt-2 text-xs text-navy/45">
                  {t("crm.calendar.noTasks")}
                </p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {selected.dayTasks.map((task) => (
                    <li
                      key={task.publicId}
                      className="border border-gold/30 bg-gold/10 px-3 py-2"
                    >
                      <div className="text-[10px] font-bold uppercase text-gold">
                        {task.taskKey}
                      </div>
                      <div className="text-sm font-semibold text-navy">
                        {task.title}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </aside>
      </div>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="border-navy/10 sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-display text-navy">
              {t("crm.calendar.createEvent")}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>{t("crm.calendar.fields.title")}</Label>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="mt-1"
              />
            </div>
            <div>
              <Label>{t("crm.calendar.fields.description")}</Label>
              <Textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="mt-1"
                rows={2}
              />
            </div>
            <div>
              <Label>{t("crm.calendar.fields.type")}</Label>
              <Select
                value={eventType}
                onValueChange={(v) =>
                  setEventType(v as typeof eventType)
                }
              >
                <SelectTrigger className="mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(["staff", "meeting", "deadline", "other"] as const).map(
                    (type) => (
                      <SelectItem key={type} value={type}>
                        {t(`crm.calendar.eventType.${type}`)}
                      </SelectItem>
                    ),
                  )}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label>{t("crm.calendar.fields.starts")}</Label>
                <Input
                  type="datetime-local"
                  value={startsAt}
                  onChange={(e) => setStartsAt(e.target.value)}
                  className="mt-1"
                />
              </div>
              <div>
                <Label>{t("crm.calendar.fields.ends")}</Label>
                <Input
                  type="datetime-local"
                  value={endsAt}
                  onChange={(e) => setEndsAt(e.target.value)}
                  className="mt-1"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm text-navy/70">
              <Checkbox
                checked={allDay}
                onCheckedChange={(c) => setAllDay(Boolean(c))}
              />
              {t("crm.calendar.fields.allDay")}
            </label>
            <div>
              <Label>{t("crm.calendar.fields.rrule")}</Label>
              <Input
                value={rrule}
                onChange={(e) => setRrule(e.target.value)}
                placeholder="FREQ=WEEKLY;BYDAY=MO"
                className="mt-1"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              onClick={() => void handleCreate()}
              disabled={mutating || !title.trim() || !startsAt}
              variant="navy"
            >
              {t("common.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
