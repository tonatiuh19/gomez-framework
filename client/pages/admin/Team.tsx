import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { UserPlus, Users } from "lucide-react";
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
  fetchTeam,
  inviteTeamMember,
  patchTeamMember,
} from "@/store/slices/teamSlice";
import type { AdminUser } from "@shared/api";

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

export default function AdminTeam() {
  const { t, i18n } = useTranslation();
  const dispatch = useAppDispatch();
  const { members, loading, mutating, error } = useAppSelector((s) => s.team);
  const me = useAppSelector((s) => s.adminAuth.user);
  const isOwner = me?.role === "platform_owner";

  const [inviteOpen, setInviteOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [role, setRole] = useState<"admin" | "platform_owner">("admin");

  useEffect(() => {
    void dispatch(fetchTeam());
  }, [dispatch]);

  const columnDefs = useMemo<ColDef<AdminUser>[]>(
    () => [
      {
        headerName: t("team.columns.name"),
        flex: 1.2,
        minWidth: 160,
        valueGetter: (p) =>
          `${p.data?.firstName ?? ""} ${p.data?.lastName ?? ""}`.trim(),
      },
      {
        field: "email",
        headerName: t("team.columns.email"),
        flex: 1.4,
        minWidth: 200,
      },
      {
        field: "role",
        headerName: t("team.columns.role"),
        flex: 1,
        minWidth: 140,
        valueFormatter: (p: ValueFormatterParams<AdminUser>) =>
          t(`adminNav.roles.${p.value}`, { defaultValue: String(p.value ?? "") }),
      },
      {
        field: "status",
        headerName: t("team.columns.status"),
        flex: 0.8,
        minWidth: 110,
        valueFormatter: (p) =>
          t(`team.status.${p.value}`, { defaultValue: String(p.value ?? "") }),
      },
      {
        field: "preferredLanguage",
        headerName: t("team.columns.language"),
        flex: 0.7,
        minWidth: 100,
        valueFormatter: (p) =>
          String(p.value ?? "").toUpperCase() || "—",
      },
      {
        field: "lastLoginAt",
        headerName: t("team.columns.lastLogin"),
        flex: 1,
        minWidth: 140,
        valueFormatter: (p: ValueFormatterParams<AdminUser>) => {
          if (!p.value) return t("team.never");
          return new Date(String(p.value)).toLocaleString(i18n.language, {
            month: "short",
            day: "numeric",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          });
        },
      },
      ...(isOwner
        ? [
            {
              headerName: t("team.columns.actions"),
              flex: 1,
              minWidth: 160,
              sortable: false,
              filter: false,
              cellRenderer: (p: ICellRendererParams<AdminUser>) => {
                const row = p.data;
                if (!row || row.id === me?.id) return null;
                const active = row.status === "active";
                return (
                  <button
                    type="button"
                    className="text-xs font-semibold text-navy underline-offset-2 hover:underline"
                    onClick={() => {
                      void dispatch(
                        patchTeamMember({
                          id: row.id,
                          status: active ? "inactive" : "active",
                        }),
                      );
                    }}
                  >
                    {active ? t("team.deactivate") : t("team.reactivate")}
                  </button>
                );
              },
            } satisfies ColDef<AdminUser>,
          ]
        : []),
    ],
    [t, i18n.language, isOwner, me?.id, dispatch],
  );

  const handleInvite = async () => {
    const result = await dispatch(
      inviteTeamMember({
        email: email.trim(),
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        role,
      }),
    );
    if (inviteTeamMember.fulfilled.match(result)) {
      setInviteOpen(false);
      setEmail("");
      setFirstName("");
      setLastName("");
      setRole("admin");
    }
  };

  return (
    <div>
      <PageMeta
        title={t("team.title")}
        description={t("team.description")}
        canonical="/admin/team"
        noIndex
      />
      <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center border border-gold/40 bg-navy text-gold">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold uppercase tracking-[-0.03em] text-navy sm:text-3xl">
              {t("team.title")}
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-navy/55">
              {t("team.description")}
            </p>
          </div>
        </div>
        {isOwner && (
          <Button
            type="button"
            onClick={() => setInviteOpen(true)}
            variant="navy"
          >
            <UserPlus className="h-4 w-4" />
            {t("team.invite")}
          </Button>
        )}
      </div>

      {error && (
        <div className="mb-4 border border-destructive/20 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error || t("team.loadError")}
        </div>
      )}

      <div className="border border-navy/10 bg-white">
        <div className="h-[min(560px,70vh)] w-full">
          <AgGridReact<AdminUser>
            theme={gridTheme}
            rowData={members}
            columnDefs={columnDefs}
            loading={loading || mutating}
            getRowId={(p) => String(p.data.id)}
            defaultColDef={{
              sortable: true,
              filter: true,
              resizable: true,
            }}
            animateRows
            overlayNoRowsTemplate={`<span class="text-sm text-navy/50">${t("team.empty")}</span>`}
          />
        </div>
      </div>

      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("team.inviteTitle")}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label htmlFor="invite-email">{t("team.fields.email")}</Label>
              <Input
                id="invite-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="invite-first">{t("team.fields.firstName")}</Label>
                <Input
                  id="invite-first"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="invite-last">{t("team.fields.lastName")}</Label>
                <Input
                  id="invite-last"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="mt-1"
                />
              </div>
            </div>
            <div>
              <Label>{t("team.fields.role")}</Label>
              <Select
                value={role}
                onValueChange={(v) =>
                  setRole(v === "platform_owner" ? "platform_owner" : "admin")
                }
              >
                <SelectTrigger className="mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="admin">
                    {t("adminNav.roles.admin")}
                  </SelectItem>
                  <SelectItem value="platform_owner">
                    {t("adminNav.roles.platform_owner")}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setInviteOpen(false)}
            >
              {t("common.cancel")}
            </Button>
            <Button
              type="button"
              disabled={mutating || !email || !firstName || !lastName}
              onClick={() => void handleInvite()}
              variant="navy"
            >
              {t("team.sendInvite")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
