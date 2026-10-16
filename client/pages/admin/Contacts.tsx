import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { BookUser, MessageCircle, Pencil, Plus, Trash2 } from "lucide-react";
import { AgGridReact } from "ag-grid-react";
import {
  AllCommunityModule,
  ModuleRegistry,
  themeQuartz,
  type ColDef,
  type ICellRendererParams,
} from "ag-grid-community";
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
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  createAdminContact,
  deleteAdminContact,
  fetchAdminContacts,
  updateAdminContact,
  type ContactsDuplicateReject,
} from "@/store/slices/contactsSlice";
import type { CrmContact } from "@shared/api";
import { formatApiError } from "@/lib/api";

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

type FormState = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  company: string;
  preferredLanguage: "en" | "es";
  adminNotes: string;
};

const emptyForm = (): FormState => ({
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  company: "",
  preferredLanguage: "en",
  adminNotes: "",
});

function isDuplicateReject(v: unknown): v is ContactsDuplicateReject {
  return (
    typeof v === "object" &&
    v != null &&
    "duplicate" in v &&
    (v as ContactsDuplicateReject).duplicate === true
  );
}

export default function AdminContacts() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const { contacts, listLoading, mutating, pagination, error } = useAppSelector(
    (s) => s.contacts,
  );

  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<CrmContact | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm());
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [duplicateOpen, setDuplicateOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const reload = useCallback(
    (nextQ = search) => {
      void dispatch(fetchAdminContacts({ q: nextQ || undefined, page: 1, limit: 50 }));
    },
    [dispatch, search],
  );

  useEffect(() => {
    reload("");
  }, [reload]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm());
    setFormError(null);
    setDialogOpen(true);
  };

  const openEdit = (c: CrmContact) => {
    setEditing(c);
    setForm({
      firstName: c.firstName,
      lastName: c.lastName,
      email: c.email ?? "",
      phone: c.phone ?? "",
      company: c.company ?? "",
      preferredLanguage: c.preferredLanguage,
      adminNotes: c.adminNotes ?? "",
    });
    setFormError(null);
    setDialogOpen(true);
  };

  const saveContact = async (confirmDuplicate = false) => {
    setFormError(null);
    const payload = {
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      email: form.email.trim() || null,
      phone: form.phone.trim() || null,
      company: form.company.trim() || null,
      preferredLanguage: form.preferredLanguage,
      adminNotes: form.adminNotes.trim() || null,
      confirmDuplicate: confirmDuplicate || undefined,
    };
    if (!payload.firstName || !payload.lastName) {
      setFormError(t("adminContacts.validationName"));
      return;
    }
    const action = editing
      ? await dispatch(updateAdminContact({ id: editing.id, ...payload }))
      : await dispatch(createAdminContact(payload));
    if (action.meta.requestStatus === "fulfilled") {
      setDialogOpen(false);
      setDuplicateOpen(false);
      reload();
      return;
    }
    if (isDuplicateReject(action.payload)) {
      setDuplicateOpen(true);
      return;
    }
    setFormError(formatApiError(action.payload, t("common.error")));
  };

  const columnDefs = useMemo<ColDef<CrmContact>[]>(
    () => [
      {
        headerName: t("adminContacts.columns.name"),
        flex: 1.2,
        minWidth: 160,
        valueGetter: (p) =>
          `${p.data?.firstName ?? ""} ${p.data?.lastName ?? ""}`.trim(),
      },
      {
        field: "phone",
        headerName: t("adminContacts.columns.phone"),
        flex: 1,
        minWidth: 130,
      },
      {
        field: "email",
        headerName: t("adminContacts.columns.email"),
        flex: 1.2,
        minWidth: 180,
      },
      {
        field: "company",
        headerName: t("adminContacts.columns.company"),
        flex: 1,
        minWidth: 120,
      },
      {
        headerName: t("adminContacts.columns.actions"),
        flex: 0.9,
        minWidth: 140,
        sortable: false,
        cellRenderer: (p: ICellRendererParams<CrmContact>) => {
          const row = p.data;
          if (!row) return null;
          return (
            <div className="flex h-full items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-navy/60 hover:text-gold"
                title={t("adminContacts.message")}
                asChild
              >
                <Link
                  to={`/admin/conversations?kind=contact&id=${row.id}`}
                >
                  <MessageCircle className="h-4 w-4" />
                </Link>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-navy/60 hover:text-navy"
                onClick={() => openEdit(row)}
              >
                <Pencil className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-destructive/70 hover:text-destructive"
                onClick={() => setDeleteId(row.id)}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          );
        },
      },
    ],
    [t],
  );

  return (
    <>
      <PageMeta
        title={t("adminContacts.title")}
        description={t("adminContacts.subtitle")}
      />
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="flex items-center gap-2 text-gold">
              <BookUser className="h-5 w-5" />
              <span className="text-xs font-bold uppercase tracking-widest">
                {t("adminContacts.eyebrow")}
              </span>
            </div>
            <h1 className="mt-1 font-display text-2xl font-bold text-navy">
              {t("adminContacts.title")}
            </h1>
            <p className="mt-1 text-sm text-navy/55">
              {t("adminContacts.subtitle")}
            </p>
          </div>
          <Button
            type="button"
            className="bg-navy text-stone hover:bg-navy/90"
            onClick={openCreate}
          >
            <Plus className="mr-2 h-4 w-4" />
            {t("adminContacts.addContact")}
          </Button>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("adminContacts.searchPlaceholder")}
            className="max-w-md border-navy/15 bg-white"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                setSearch(q);
                reload(q);
              }
            }}
          />
          <Button
            type="button"
            variant="outline"
            className="border-navy/20"
            onClick={() => {
              setSearch(q);
              reload(q);
            }}
          >
            {t("adminContacts.search")}
          </Button>
        </div>

        {error && (
          <p className="text-sm text-destructive">{error}</p>
        )}

        <div className="overflow-hidden rounded-xl border border-navy/10 bg-white shadow-sm">
          <AgGridReact<CrmContact>
            theme={gridTheme}
            rowData={contacts}
            columnDefs={columnDefs}
            domLayout="autoHeight"
            loading={listLoading}
            suppressCellFocus
            getRowId={(p) => String(p.data.id)}
          />
        </div>

        {pagination && pagination.totalPages > 1 && (
          <p className="text-xs text-navy/45">
            {t("adminContacts.pagination", {
              page: pagination.page,
              totalPages: pagination.totalPages,
              total: pagination.total,
            })}
          </p>
        )}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg border-navy/15">
          <DialogHeader>
            <DialogTitle className="text-navy">
              {editing
                ? t("adminContacts.editContact")
                : t("adminContacts.newContact")}
            </DialogTitle>
          </DialogHeader>
          <div className="grid gap-3 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>{t("adminContacts.firstName")}</Label>
                <Input
                  value={form.firstName}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, firstName: e.target.value }))
                  }
                />
              </div>
              <div>
                <Label>{t("adminContacts.lastName")}</Label>
                <Input
                  value={form.lastName}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, lastName: e.target.value }))
                  }
                />
              </div>
            </div>
            <div>
              <Label>{t("adminContacts.phone")}</Label>
              <Input
                value={form.phone}
                onChange={(e) =>
                  setForm((f) => ({ ...f, phone: e.target.value }))
                }
              />
            </div>
            <div>
              <Label>{t("adminContacts.email")}</Label>
              <Input
                type="email"
                value={form.email}
                onChange={(e) =>
                  setForm((f) => ({ ...f, email: e.target.value }))
                }
              />
            </div>
            <div>
              <Label>{t("adminContacts.company")}</Label>
              <Input
                value={form.company}
                onChange={(e) =>
                  setForm((f) => ({ ...f, company: e.target.value }))
                }
              />
            </div>
            <div>
              <Label>{t("adminContacts.language")}</Label>
              <Select
                value={form.preferredLanguage}
                onValueChange={(v) =>
                  setForm((f) => ({
                    ...f,
                    preferredLanguage: v as "en" | "es",
                  }))
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="en">English</SelectItem>
                  <SelectItem value="es">Español</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>{t("adminContacts.notes")}</Label>
              <Textarea
                value={form.adminNotes}
                rows={3}
                onChange={(e) =>
                  setForm((f) => ({ ...f, adminNotes: e.target.value }))
                }
              />
            </div>
            {formError && (
              <p className="text-sm text-destructive">{formError}</p>
            )}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDialogOpen(false)}
            >
              {t("common.cancel")}
            </Button>
            <Button
              type="button"
              disabled={mutating}
              className="bg-navy text-stone hover:bg-navy/90"
              onClick={() => void saveContact(false)}
            >
              {t("common.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={duplicateOpen} onOpenChange={setDuplicateOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("adminContacts.duplicateTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("adminContacts.duplicateBody")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => void saveContact(true)}
              disabled={mutating}
            >
              {t("adminContacts.duplicateConfirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={deleteId != null}
        onOpenChange={(o) => !o && setDeleteId(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("adminContacts.deleteTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("adminContacts.deleteBody")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (deleteId != null) {
                  void dispatch(deleteAdminContact(deleteId)).then(() => reload());
                }
                setDeleteId(null);
              }}
            >
              {t("adminContacts.deleteConfirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
