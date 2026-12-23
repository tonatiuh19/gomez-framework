import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  CheckSquare,
  CalendarDays,
  FileText,
  Zap,
  Users,
  LogOut,
  Menu,
  X,
  ChevronLeft,
  ChevronRight,
  Bell,
  Plug,
  BookUser,
  MessageCircle,
  Lock,
  Megaphone,
  Network,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { logout } from "@/store/slices/adminAuthSlice";
import {
  fetchNotifications,
  markNotificationsRead,
} from "@/store/slices/notificationsSlice";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Button } from "@/components/ui/button";

const NAV_ITEMS = [
  { to: "/admin", end: true, labelKey: "adminNav.dashboard", icon: LayoutDashboard },
  { to: "/admin/tasks", labelKey: "adminNav.tasks", icon: CheckSquare },
  { to: "/admin/calendar", labelKey: "adminNav.calendar", icon: CalendarDays },
  { to: "/admin/documents", labelKey: "adminNav.documents", icon: FileText },
  {
    to: "/admin/reminder-flows",
    labelKey: "adminNav.reminderFlows",
    icon: Zap,
  },
  { to: "/admin/team", labelKey: "adminNav.team", icon: Users },
  { to: "/admin/contacts", labelKey: "adminNav.contacts", icon: BookUser },
  {
    to: "/admin/conversations",
    labelKey: "adminNav.conversations",
    icon: MessageCircle,
    lockWhen: "conversations" as const,
  },
  { to: "/admin/mcp-consent", labelKey: "adminNav.mcp", icon: Plug },
  { to: "/admin/social", labelKey: "adminNav.social", icon: Megaphone },
  { to: "/admin/hub", labelKey: "adminNav.hub", icon: Network },
] as const;

export default function AdminLayout() {
  const { t, i18n } = useTranslation();
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const { user } = useAppSelector((s) => s.adminAuth);
  const { notifications, unreadCount, loading: notifLoading } = useAppSelector(
    (s) => s.notifications,
  );
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  useEffect(() => {
    // One-shot on portal load/refresh — no background polling.
    void dispatch(fetchNotifications());
  }, [dispatch]);

  useEffect(() => {
    if (!mobileOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [mobileOpen]);

  const handleLogout = async () => {
    await dispatch(logout());
    navigate("/admin/login", { replace: true });
  };

  const initials =
    `${user?.firstName?.[0] ?? ""}${user?.lastName?.[0] ?? ""}`.toUpperCase() ||
    "A";
  const fullName =
    `${user?.firstName ?? ""} ${user?.lastName ?? ""}`.trim() ||
    user?.email ||
    "Admin";

  const unread = notifications.filter((n) => !n.readAt);

  const NotificationBell = ({ className = "" }: { className?: string }) => (
    <Popover open={notifOpen} onOpenChange={setNotifOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={`relative rounded-lg p-2 text-stone/70 transition-colors hover:bg-white/[0.08] hover:text-stone ${className}`}
          aria-label={t("crm.notifications.title")}
        >
          <Bell className="h-4 w-4" />
          {unreadCount > 0 && (
            <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-gold px-1 text-[9px] font-bold text-navy">
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-80 border-navy/15 p-0 shadow-lg"
      >
        <div className="flex items-center justify-between border-b border-navy/10 px-3 py-2.5">
          <span className="text-xs font-bold uppercase tracking-wide text-navy">
            {t("crm.notifications.title")}
          </span>
          {unreadCount > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 text-xs text-gold hover:text-navy"
              onClick={() => {
                void dispatch(markNotificationsRead({ all: true }));
              }}
            >
              {t("crm.notifications.markAllRead")}
            </Button>
          )}
        </div>
        <div className="max-h-72 overflow-y-auto">
          {notifLoading && notifications.length === 0 ? (
            <p className="px-3 py-6 text-center text-xs text-navy/45">
              {t("common.loading")}
            </p>
          ) : unread.length === 0 && notifications.length === 0 ? (
            <p className="px-3 py-6 text-center text-xs text-navy/45">
              {t("crm.notifications.empty")}
            </p>
          ) : (
            (unread.length > 0 ? unread : notifications.slice(0, 8)).map(
              (n) => (
                <button
                  key={n.id}
                  type="button"
                  className={`block w-full border-b border-navy/5 px-3 py-2.5 text-left transition-colors hover:bg-gold/5 ${
                    n.readAt ? "opacity-60" : ""
                  }`}
                  onClick={() => {
                    if (!n.readAt) {
                      void dispatch(markNotificationsRead({ ids: [n.id] }));
                    }
                    if (n.href) {
                      setNotifOpen(false);
                      navigate(n.href);
                    }
                  }}
                >
                  <div className="text-sm font-semibold text-navy">
                    {n.title}
                  </div>
                  {n.body && (
                    <p className="mt-0.5 line-clamp-2 text-xs text-navy/55">
                      {n.body}
                    </p>
                  )}
                  <p className="mt-1 text-[10px] text-navy/40">
                    {new Date(n.createdAt).toLocaleString(i18n.language, {
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </p>
                </button>
              ),
            )
          )}
        </div>
      </PopoverContent>
    </Popover>
  );

  return (
    <div className="flex h-[100dvh] w-full max-w-[100vw] overflow-hidden bg-stone text-navy">
      {mobileOpen && (
        <div
          className="fixed inset-0 z-20 bg-navy/70 backdrop-blur-sm md:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden
        />
      )}

      <aside
        className={[
          "fixed left-0 top-0 z-30 flex h-full shrink-0 flex-col overflow-hidden",
          "border-r border-white/[0.08] bg-[#0b1f3a]",
          "transition-[width,transform] duration-300 ease-in-out md:relative",
          mobileOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0",
          "w-72",
          collapsed ? "md:w-[68px]" : "md:w-[220px]",
        ].join(" ")}
      >
        <div
          className={`flex h-[60px] shrink-0 items-center border-b border-white/[0.08] transition-all duration-300 ${
            collapsed ? "justify-center px-0" : "px-4"
          }`}
        >
          <Link
            to="/admin"
            className="group flex min-w-0 flex-1 items-center gap-2.5"
            onClick={() => setMobileOpen(false)}
          >
            <img
              src="/logo.png"
              alt=""
              width={28}
              height={28}
              className="h-7 w-7 shrink-0 object-contain"
              aria-hidden
            />
            {!collapsed && (
              <span className="truncate font-display text-[11px] font-bold uppercase tracking-[0.14em] text-stone">
                Gomez{" "}
                <span className="font-normal text-gold">
                  {t("adminNav.console")}
                </span>
              </span>
            )}
          </Link>
          <button
            type="button"
            onClick={() => setCollapsed(!collapsed)}
            title={
              collapsed
                ? t("adminNav.expandSidebar")
                : t("adminNav.collapseSidebar")
            }
            className="hidden h-6 w-6 shrink-0 items-center justify-center rounded-md text-stone/40 transition-colors hover:bg-white/[0.08] hover:text-stone md:flex"
          >
            {collapsed ? (
              <ChevronRight className="h-3.5 w-3.5" />
            ) : (
              <ChevronLeft className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        <nav className="flex-1 space-y-0.5 overflow-y-auto overflow-x-hidden px-2 py-3">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={"end" in item ? item.end : undefined}
              title={collapsed ? t(item.labelKey) : undefined}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                [
                  "group relative flex items-center rounded-lg text-[13px] font-medium transition-all duration-150",
                  collapsed
                    ? "w-full justify-center px-0 py-2.5"
                    : "gap-2.5 px-2.5 py-2",
                  isActive
                    ? "border border-gold/30 bg-gold/15 text-stone shadow-sm shadow-gold/10"
                    : "border border-transparent text-stone/55 hover:bg-white/[0.06] hover:text-stone",
                ].join(" ")
              }
            >
              {({ isActive }) => (
                <>
                  <item.icon
                    className={`h-4 w-4 shrink-0 transition-colors ${
                      isActive
                        ? "text-gold"
                        : "text-stone/40 group-hover:text-stone/70"
                    }`}
                  />
                  {!collapsed && (
                    <span className="flex min-w-0 flex-1 items-center gap-1.5 truncate">
                      <span className="truncate">{t(item.labelKey)}</span>
                      {"lockWhen" in item &&
                        item.lockWhen === "conversations" &&
                        !user?.conversationsEnabled && (
                          <Lock
                            className="h-3 w-3 shrink-0 text-stone/35"
                            aria-hidden
                          />
                        )}
                    </span>
                  )}
                  {isActive && collapsed && (
                    <span className="absolute left-0 top-1/2 h-5 w-0.5 -translate-y-1/2 rounded-r-full bg-gold" />
                  )}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="shrink-0 border-t border-white/[0.08] p-2">
          {!collapsed ? (
            <div className="overflow-hidden rounded-xl border border-white/[0.10] bg-white/[0.06]">
              <div className="flex items-center gap-2.5 px-3 py-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-gold/50 bg-gradient-to-br from-gold to-[#a8842f] text-[11px] font-bold text-navy shadow-md shadow-gold/20">
                  {initials}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12px] font-semibold leading-tight text-stone">
                    {fullName}
                  </div>
                  <div className="mt-0.5 text-[10px] font-semibold tracking-wide text-stone/45">
                    {t(`adminNav.roles.${user?.role ?? "admin"}`, {
                      defaultValue: user?.role ?? "admin",
                    })}
                  </div>
                </div>
                <NotificationBell />
              </div>
              <div className="mx-3 h-px bg-white/[0.07]" />
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="flex w-full items-center gap-2.5 px-3 py-2 text-[12px] font-medium text-stone/50 transition-colors hover:bg-red-400/[0.08] hover:text-red-300"
              >
                <LogOut className="h-3.5 w-3.5 shrink-0" />
                {t("adminNav.signOut")}
              </button>
            </div>
          ) : (
            <div className="flex w-full flex-col items-center gap-1.5">
              <NotificationBell />
              <div
                title={fullName}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-gold/50 bg-gradient-to-br from-gold to-[#a8842f] text-[11px] font-bold text-navy shadow-md shadow-gold/20"
              >
                {initials}
              </div>
              <button
                type="button"
                onClick={() => void handleLogout()}
                title={t("adminNav.signOut")}
                className="flex w-full items-center justify-center rounded-lg py-1.5 text-stone/40 transition-colors hover:bg-red-400/[0.08] hover:text-red-300"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="z-20 flex h-14 shrink-0 items-center justify-between border-b border-white/[0.08] bg-[#0b1f3a] px-4 md:hidden">
          <Link to="/admin" className="flex items-center gap-2">
            <img
              src="/logo.png"
              alt=""
              width={28}
              height={28}
              className="h-7 w-7 object-contain"
              aria-hidden
            />
            <span className="font-display text-sm font-bold tracking-tight text-stone">
              Gomez Admin
            </span>
          </Link>
          <div className="flex items-center gap-1">
            <NotificationBell />
            <button
              type="button"
              onClick={() => setMobileOpen(!mobileOpen)}
              className="rounded-lg p-2 text-stone/70 transition-colors hover:bg-white/[0.08]"
              aria-label="Toggle menu"
            >
              {mobileOpen ? (
                <X className="h-5 w-5" />
              ) : (
                <Menu className="h-5 w-5" />
              )}
            </button>
          </div>
        </header>

        <main className="min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-y-contain bg-stone">
          <div className="px-4 py-5 sm:px-6 sm:py-6 lg:px-10 md:py-8">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
