import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { motion, useReducedMotion } from "framer-motion";
import { ChevronDown, Plus, Trash2, Zap } from "lucide-react";
import PageMeta from "@/components/PageMeta";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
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
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  addReminderFlowStep,
  createReminderFlow,
  deleteReminderFlow,
  fetchReminderFlows,
  patchReminderFlow,
  type ReminderFlowStepInput,
} from "@/store/slices/reminderFlowsSlice";
import type { ReminderFlow } from "@shared/api";

export default function AdminReminderFlows() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const reduceMotion = useReducedMotion();
  const { flows, loading, mutating, error } = useAppSelector(
    (s) => s.reminderFlows,
  );

  const [openIds, setOpenIds] = useState<Record<string, boolean>>({});
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [triggerEvent, setTriggerEvent] = useState("task.overdue");
  const [audience, setAudience] = useState<"staff" | "external" | "both">(
    "staff",
  );

  const [stepDrafts, setStepDrafts] = useState<
    Record<string, ReminderFlowStepInput>
  >({});

  useEffect(() => {
    void dispatch(fetchReminderFlows());
  }, [dispatch]);

  const getStepDraft = (publicId: string): ReminderFlowStepInput =>
    stepDrafts[publicId] ?? {
      stepType: "internal_alert",
      delayMinutes: 60,
      label: "",
      subject: "",
      body: "",
    };

  const handleCreate = async () => {
    if (!name.trim() || !triggerEvent.trim()) return;
    const result = await dispatch(
      createReminderFlow({
        name: name.trim(),
        description: description.trim() || undefined,
        triggerEvent: triggerEvent.trim(),
        audience,
        steps: [],
      }),
    );
    if (createReminderFlow.fulfilled.match(result)) {
      setCreateOpen(false);
      setName("");
      setDescription("");
      setOpenIds((prev) => ({ ...prev, [result.payload.publicId]: true }));
    }
  };

  const renderFlow = (flow: ReminderFlow, idx: number) => {
    const open = openIds[flow.publicId] ?? false;
    const draft = getStepDraft(flow.publicId);
    return (
      <motion.div
        key={flow.publicId}
        initial={reduceMotion ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: reduceMotion ? 0 : idx * 0.04 }}
        className="border border-navy/10 bg-white"
      >
        <Collapsible
          open={open}
          onOpenChange={(v) =>
            setOpenIds((prev) => ({ ...prev, [flow.publicId]: v }))
          }
        >
          <div className="flex items-center gap-2 px-4 py-3">
            <CollapsibleTrigger asChild>
              <button
                type="button"
                className="flex min-w-0 flex-1 items-center gap-2 text-left"
              >
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-gold transition-transform ${
                    open ? "rotate-0" : "-rotate-90"
                  }`}
                />
                <div className="min-w-0">
                  <div className="truncate font-semibold text-navy">
                    {flow.name}
                  </div>
                  <div className="truncate text-xs text-navy/45">
                    {flow.triggerEvent} ·{" "}
                    {t(`crm.reminderFlows.audience.${flow.audience}`)} ·{" "}
                    {flow.steps.length} {t("crm.reminderFlows.steps")}
                  </div>
                </div>
              </button>
            </CollapsibleTrigger>
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-2 text-xs text-navy/60">
                <Switch
                  checked={flow.isActive}
                  onCheckedChange={(checked) => {
                    void dispatch(
                      patchReminderFlow({
                        publicId: flow.publicId,
                        isActive: checked,
                      }),
                    );
                  }}
                />
                {t("crm.reminderFlows.active")}
              </label>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="text-navy/40 hover:text-destructive"
                onClick={() => {
                  void dispatch(deleteReminderFlow(flow.publicId));
                }}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          </div>

          <CollapsibleContent>
            <div className="space-y-4 border-t border-navy/10 bg-stone/20 px-4 py-4">
              {flow.description && (
                <p className="text-sm text-navy/60">{flow.description}</p>
              )}
              <ol className="space-y-2">
                {flow.steps
                  .slice()
                  .sort((a, b) => a.stepOrder - b.stepOrder)
                  .map((step) => (
                    <li
                      key={step.id}
                      className="border border-navy/10 bg-white px-3 py-2 text-sm"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-navy">
                          #{step.stepOrder}{" "}
                          {step.label ||
                            t(`crm.reminderFlows.stepType.${step.stepType}`)}
                        </span>
                        <span className="text-xs text-navy/45">
                          +{step.delayMinutes}m
                        </span>
                      </div>
                      {step.subject && (
                        <p className="mt-1 text-xs text-navy/55">
                          {step.subject}
                        </p>
                      )}
                    </li>
                  ))}
                {flow.steps.length === 0 && (
                  <p className="text-xs text-navy/45">
                    {t("crm.reminderFlows.noSteps")}
                  </p>
                )}
              </ol>

              <div className="border border-dashed border-navy/20 bg-white p-3">
                <p className="mb-2 text-[10px] font-bold uppercase tracking-wide text-gold">
                  {t("crm.reminderFlows.addStep")}
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <div>
                    <Label className="text-xs">
                      {t("crm.reminderFlows.fields.stepType")}
                    </Label>
                    <Select
                      value={draft.stepType}
                      onValueChange={(v) =>
                        setStepDrafts((prev) => ({
                          ...prev,
                          [flow.publicId]: {
                            ...draft,
                            stepType: v as ReminderFlowStepInput["stepType"],
                          },
                        }))
                      }
                    >
                      <SelectTrigger className="mt-1">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="send_email">
                          {t("crm.reminderFlows.stepType.send_email")}
                        </SelectItem>
                        <SelectItem value="internal_alert">
                          {t("crm.reminderFlows.stepType.internal_alert")}
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-xs">
                      {t("crm.reminderFlows.fields.delayMinutes")}
                    </Label>
                    <Input
                      type="number"
                      min={0}
                      value={draft.delayMinutes}
                      onChange={(e) =>
                        setStepDrafts((prev) => ({
                          ...prev,
                          [flow.publicId]: {
                            ...draft,
                            delayMinutes: Number(e.target.value) || 0,
                          },
                        }))
                      }
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <Label className="text-xs">
                      {t("crm.reminderFlows.fields.label")}
                    </Label>
                    <Input
                      value={draft.label ?? ""}
                      onChange={(e) =>
                        setStepDrafts((prev) => ({
                          ...prev,
                          [flow.publicId]: {
                            ...draft,
                            label: e.target.value,
                          },
                        }))
                      }
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <Label className="text-xs">
                      {t("crm.reminderFlows.fields.subject")}
                    </Label>
                    <Input
                      value={draft.subject ?? ""}
                      onChange={(e) =>
                        setStepDrafts((prev) => ({
                          ...prev,
                          [flow.publicId]: {
                            ...draft,
                            subject: e.target.value,
                          },
                        }))
                      }
                      className="mt-1"
                    />
                  </div>
                </div>
                <div className="mt-2">
                  <Label className="text-xs">
                    {t("crm.reminderFlows.fields.body")}
                  </Label>
                  <Textarea
                    value={draft.body ?? ""}
                    onChange={(e) =>
                      setStepDrafts((prev) => ({
                        ...prev,
                        [flow.publicId]: {
                          ...draft,
                          body: e.target.value,
                        },
                      }))
                    }
                    className="mt-1"
                    rows={2}
                  />
                </div>
                <Button
                  type="button"
                  variant="navy" className="mt-3"
                  onClick={() => {
                    void dispatch(
                      addReminderFlowStep({
                        publicId: flow.publicId,
                        step: {
                          ...draft,
                          stepOrder: flow.steps.length + 1,
                          label: draft.label || null,
                          subject: draft.subject || null,
                          body: draft.body || null,
                        },
                      }),
                    );
                  }}
                >
                  <Plus className="h-4 w-4" />
                  {t("crm.reminderFlows.addStep")}
                </Button>
              </div>
            </div>
          </CollapsibleContent>
        </Collapsible>
      </motion.div>
    );
  };

  return (
    <div>
      <PageMeta
        title={t("crm.reminderFlows.title")}
        description={t("crm.reminderFlows.description")}
        canonical="/admin/reminder-flows"
        noIndex
      />

      <div className="mb-6 flex flex-col gap-4 sm:mb-8 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center border border-gold/40 bg-navy text-gold">
            <Zap className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold uppercase tracking-[-0.03em] text-navy sm:text-3xl">
              {t("crm.reminderFlows.title")}
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-navy/55">
              {t("crm.reminderFlows.description")}
            </p>
          </div>
        </div>
        <Button
          type="button"
          onClick={() => setCreateOpen(true)}
          variant="navy"
        >
          <Plus className="h-4 w-4" />
          {t("crm.reminderFlows.create")}
        </Button>
      </div>

      {error && (
        <div className="mb-4 border border-destructive/20 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      )}

      {loading && flows.length === 0 ? (
        <p className="text-sm text-navy/50">{t("common.loading")}</p>
      ) : flows.length === 0 ? (
        <div className="border border-navy/10 bg-white px-6 py-12 text-center text-sm text-navy/50">
          {t("crm.reminderFlows.empty")}
        </div>
      ) : (
        <div className="space-y-3">{flows.map(renderFlow)}</div>
      )}

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="border-navy/10 sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-display text-navy">
              {t("crm.reminderFlows.create")}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>{t("crm.reminderFlows.fields.name")}</Label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1"
              />
            </div>
            <div>
              <Label>{t("crm.reminderFlows.fields.description")}</Label>
              <Textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="mt-1"
                rows={2}
              />
            </div>
            <div>
              <Label>{t("crm.reminderFlows.fields.triggerEvent")}</Label>
              <Input
                value={triggerEvent}
                onChange={(e) => setTriggerEvent(e.target.value)}
                className="mt-1"
              />
            </div>
            <div>
              <Label>{t("crm.reminderFlows.fields.audience")}</Label>
              <Select
                value={audience}
                onValueChange={(v) =>
                  setAudience(v as "staff" | "external" | "both")
                }
              >
                <SelectTrigger className="mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="staff">
                    {t("crm.reminderFlows.audience.staff")}
                  </SelectItem>
                  <SelectItem value="external">
                    {t("crm.reminderFlows.audience.external")}
                  </SelectItem>
                  <SelectItem value="both">
                    {t("crm.reminderFlows.audience.both")}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              onClick={() => void handleCreate()}
              disabled={mutating || !name.trim()}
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
