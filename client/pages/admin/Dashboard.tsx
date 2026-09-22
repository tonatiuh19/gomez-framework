import { useEffect, useMemo } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { motion, useReducedMotion } from "framer-motion";
import {
  LayoutDashboard,
  CheckSquare,
  CalendarDays,
  FileText,
  Zap,
  Users,
  Bell,
  ArrowRight,
} from "lucide-react";
import PageMeta from "@/components/PageMeta";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { fetchTasks } from "@/store/slices/tasksSlice";
import { fetchDocuments } from "@/store/slices/documentsSlice";
import { fetchReminderFlows } from "@/store/slices/reminderFlowsSlice";
import { fetchTeam } from "@/store/slices/teamSlice";
import { fetchCalendar } from "@/store/slices/calendarSlice";

export default function AdminDashboard() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const reduceMotion = useReducedMotion();

  const tasksTotal = useAppSelector((s) => s.tasks.total);
  const documentsTotal = useAppSelector((s) => s.documents.total);
  const flowsCount = useAppSelector((s) => s.reminderFlows.flows.length);
  const teamCount = useAppSelector((s) => s.team.members.length);
  const unreadCount = useAppSelector((s) => s.notifications.unreadCount);
  const calendarEvents = useAppSelector((s) => s.calendar.events.length);
  const calendarTasks = useAppSelector((s) => s.calendar.tasks.length);

  useEffect(() => {
    const now = new Date();
    const from = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
    const to = new Date(
      now.getFullYear(),
      now.getMonth() + 1,
      0,
      23,
      59,
      59,
    ).toISOString();
    void dispatch(fetchTasks({ page: 1, limit: 1, view: "list" }));
    void dispatch(fetchDocuments({ page: 1, limit: 1 }));
    void dispatch(fetchReminderFlows());
    void dispatch(fetchTeam());
    void dispatch(fetchCalendar({ from, to }));
  }, [dispatch]);

  const cards = useMemo(
    () => [
      {
        key: "tasks",
        to: "/admin/tasks",
        icon: CheckSquare,
        count: tasksTotal,
      },
      {
        key: "calendar",
        to: "/admin/calendar",
        icon: CalendarDays,
        count: calendarEvents + calendarTasks,
      },
      {
        key: "documents",
        to: "/admin/documents",
        icon: FileText,
        count: documentsTotal,
      },
      {
        key: "reminderFlows",
        to: "/admin/reminder-flows",
        icon: Zap,
        count: flowsCount,
      },
      {
        key: "team",
        to: "/admin/team",
        icon: Users,
        count: teamCount,
      },
      {
        key: "notifications",
        to: "/admin/tasks",
        icon: Bell,
        count: unreadCount,
      },
    ],
    [
      tasksTotal,
      calendarEvents,
      calendarTasks,
      documentsTotal,
      flowsCount,
      teamCount,
      unreadCount,
    ],
  );

  return (
    <div>
      <PageMeta
        title={t("crm.dashboard.title")}
        description={t("crm.dashboard.description")}
        canonical="/admin"
        noIndex
      />

      <div className="mb-8 flex items-start gap-4">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center border border-gold/40 bg-navy text-gold">
          <LayoutDashboard className="h-5 w-5" />
        </div>
        <div>
          <h1 className="font-display text-2xl font-bold uppercase tracking-[-0.03em] text-navy sm:text-3xl">
            {t("crm.dashboard.title")}
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-navy/55">
            {t("crm.dashboard.description")}
          </p>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {cards.map((card, idx) => (
          <motion.div
            key={card.key}
            initial={reduceMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: reduceMotion ? 0 : idx * 0.05 }}
          >
            <Link
              to={card.to}
              className="group flex h-full flex-col border border-navy/10 bg-white p-5 transition-colors hover:border-gold/50 hover:bg-gold/[0.04]"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex h-9 w-9 items-center justify-center border border-gold/30 bg-navy text-gold">
                  <card.icon className="h-4 w-4" />
                </div>
                <ArrowRight className="h-4 w-4 text-navy/25 transition-colors group-hover:text-gold" />
              </div>
              <div className="mt-4 font-display text-3xl font-bold text-navy">
                {card.count}
              </div>
              <div className="mt-1 text-sm font-semibold text-navy/80">
                {t(`crm.dashboard.cards.${card.key}.title`)}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-navy/45">
                {t(`crm.dashboard.cards.${card.key}.hint`)}
              </p>
            </Link>
          </motion.div>
        ))}
      </div>
    </div>
  );
}
