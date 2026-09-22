import { createAsyncThunk, createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type {
  DiscoveryChapterDataMap,
  DiscoveryChapterKey,
  DiscoveryContactData,
  DiscoveryCreateResponse,
  DiscoveryMessagingPortalsData,
  DiscoveryOpsData,
  DiscoveryOutcomeData,
  DiscoveryPipelineCrmData,
  DiscoveryResumeResponse,
  DiscoveryStrategyData,
  DiscoverySubmissionPayload,
  DiscoverySubmitResponse,
  DiscoveryUsersData,
  DiscoveryWrapData,
} from "@shared/api";
import { api, formatAxiosError } from "@/lib/api";

const STORAGE_KEY = "gf_discovery_session";

export const CHAPTER_ORDER: DiscoveryChapterKey[] = [
  "contact",
  "outcome",
  "users",
  "pipeline_crm",
  "messaging_portals",
  "ops",
  "strategy",
  "wrap",
];

export function emptyContact(): DiscoveryContactData {
  return {
    company_name: "",
    contact_name: "",
    contact_email: "",
    contact_phone: "",
    industry: "",
    prepared_for: "",
    target_go_live: "",
  };
}

export function emptyOutcome(): DiscoveryOutcomeData {
  return {
    primary_pains: [],
    secondary_pains: [],
    other_pain: "",
    success_90_days: "",
    day_to_day_owner: "",
  };
}

export function emptyUsers(): DiscoveryUsersData {
  return {
    staff_logins: "",
    client_logins: "",
    partner_logins: "",
    roles: [],
    other_role: "",
    role_visibility_notes: "",
    mobile_needs: [],
    languages: [],
    other_language: "",
  };
}

export function emptyPipelineCrm(): DiscoveryPipelineCrmData {
  return {
    stages: ["", "", "", "", "", "", "", "", ""],
    all_stages_required: "",
    optional_stages_note: "",
    stage_change_actions: [],
    other_stage_action: "",
    people_kinds: [],
    other_people_kind: "",
    pipeline_separate: "",
    duplicate_rules: [],
    source_of_truth: [],
    source_of_truth_detail: "",
    replace_source: "",
  };
}

export function emptyMessagingPortals(): DiscoveryMessagingPortalsData {
  return {
    channels: [],
    other_channel: "",
    message_audiences: [],
    logging_requirement: "",
    staff_lines_count: "",
    shared_line_ok: "",
    need_templates: "",
    portal_types: [],
    login_preference: "",
    portal_features: [],
    other_portal_feature: "",
  };
}

export function emptyOps(): DiscoveryOpsData {
  return {
    payment_needs: [],
    processor_preference: "",
    other_processor: "",
    collections_workflow: "",
    document_types: "",
    upload_constraints: "",
    approvals: [],
    existing_storage: [],
    other_storage: "",
    scheduling_needs: [],
    reminder_audience: "",
    preferred_timing: "",
    client_ready_meaning: "",
    field_needs: [],
    cities_vendors: "",
    integration_style: [],
  };
}

export function emptyStrategy(): DiscoveryStrategyData {
  return {
    integrations: [],
    other_integration: "",
    credit_vendor_apis: "",
    must_keep_tools: "",
    dashboard_items: ["", "", "", "", ""],
    manual_reports: "",
    ai_interest: [],
    brand_model: [],
    white_label_industry: "",
    public_website: "",
    data_sensitivity: [],
    regulated_detail: "",
    audit_needs: [],
    access_model: "",
    phase1_outcome_1: "",
    phase1_outcome_2: "",
    phase2_can_wait: "",
    budget_ballpark: "",
    hard_deadline: "",
    decision_maker: "",
  };
}

export function emptyWrap(): DiscoveryWrapData {
  return {
    planned_attachments: [],
    notes: "",
  };
}

export function emptyChapterData(): DiscoveryChapterDataMap {
  return {
    contact: emptyContact(),
    outcome: emptyOutcome(),
    users: emptyUsers(),
    pipeline_crm: emptyPipelineCrm(),
    messaging_portals: emptyMessagingPortals(),
    ops: emptyOps(),
    strategy: emptyStrategy(),
    wrap: emptyWrap(),
  };
}

function mergeChapterData(
  base: DiscoveryChapterDataMap,
  submission?: Partial<DiscoverySubmissionPayload> | null,
): DiscoveryChapterDataMap {
  if (!submission) return base;
  return {
    contact: { ...base.contact, ...(submission.contact || {}) },
    outcome: { ...base.outcome, ...(submission.outcome || {}) },
    users: { ...base.users, ...(submission.users || {}) },
    pipeline_crm: {
      ...base.pipeline_crm,
      ...(submission.pipeline_crm || {}),
      stages: padArray(submission.pipeline_crm?.stages, 9),
    },
    messaging_portals: {
      ...base.messaging_portals,
      ...(submission.messaging_portals || {}),
    },
    ops: { ...base.ops, ...(submission.ops || {}) },
    strategy: {
      ...base.strategy,
      ...(submission.strategy || {}),
      dashboard_items: padArray(submission.strategy?.dashboard_items, 5),
    },
    wrap: { ...base.wrap, ...(submission.wrap || {}) },
  };
}

function padArray(values: string[] | undefined, length: number): string[] {
  const next = [...(values || [])];
  while (next.length < length) next.push("");
  return next.slice(0, length);
}

function assignChapterData<K extends DiscoveryChapterKey>(
  map: DiscoveryChapterDataMap,
  key: K,
  value: DiscoveryChapterDataMap[K],
): void {
  map[key] = value;
}

function mergePartialChapter<K extends DiscoveryChapterKey>(
  map: DiscoveryChapterDataMap,
  key: K,
  partial: Partial<DiscoveryChapterDataMap[K]>,
): void {
  map[key] = { ...map[key], ...partial };
}

function persistSession(publicId: string, resumeToken: string) {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ publicId, resumeToken }),
    );
  } catch {
    /* ignore quota / private mode */
  }
}

export function readStoredSession(): {
  publicId: string;
  resumeToken: string;
} | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      publicId?: string;
      resumeToken?: string;
    };
    if (parsed.publicId && parsed.resumeToken) {
      return { publicId: parsed.publicId, resumeToken: parsed.resumeToken };
    }
  } catch {
    /* ignore */
  }
  return null;
}

function clearStoredSession() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

export interface DiscoveryState {
  publicId: string | null;
  resumeToken: string | null;
  currentChapter: DiscoveryChapterKey;
  status: "draft" | "submitted";
  data: DiscoveryChapterDataMap;
  loading: boolean;
  saving: boolean;
  submitting: boolean;
  resumeSending: boolean;
  error: string | null;
  saveError: string | null;
  lastSavedAt: string | null;
  submitted: boolean;
  hydrated: boolean;
}

const initialState: DiscoveryState = {
  publicId: null,
  resumeToken: null,
  currentChapter: "contact",
  status: "draft",
  data: emptyChapterData(),
  loading: false,
  saving: false,
  submitting: false,
  resumeSending: false,
  error: null,
  saveError: null,
  lastSavedAt: null,
  submitted: false,
  hydrated: false,
};

/** Create a new discovery submission (contact chapter). */
export const createDiscovery = createAsyncThunk(
  "discovery/create",
  async (data: DiscoveryContactData, { rejectWithValue }) => {
    try {
      const { data: res } = await api.post<DiscoveryCreateResponse>(
        "/discovery",
        data,
      );
      return res;
    } catch (err) {
      return rejectWithValue(formatAxiosError(err, "Could not start discovery"));
    }
  },
);

/** Load an existing submission by publicId + resume token. */
export const loadDiscovery = createAsyncThunk(
  "discovery/load",
  async (
    args: { publicId: string; token: string },
    { rejectWithValue },
  ) => {
    try {
      const { data: res } = await api.get<DiscoverySubmissionPayload>(
        `/discovery/${encodeURIComponent(args.publicId)}`,
        { params: { token: args.token } },
      );
      return { submission: res, resumeToken: args.token };
    } catch (err) {
      return rejectWithValue(
        formatAxiosError(err, "Could not resume your discovery"),
      );
    }
  },
);

/** Autosave / continue: PUT chapter data. */
export const saveChapter = createAsyncThunk(
  "discovery/saveChapter",
  async (
    args: {
      chapterKey: DiscoveryChapterKey;
      data: DiscoveryChapterDataMap[DiscoveryChapterKey];
      advance?: boolean;
    },
    { getState, dispatch, rejectWithValue },
  ) => {
    const state = getState() as { discovery: DiscoveryState };
    const { publicId, resumeToken, currentChapter } = state.discovery;

    // First chapter with no session yet → create
    if (!publicId || !resumeToken) {
      if (args.chapterKey !== "contact") {
        return rejectWithValue("Start with your contact details first.");
      }
      const createResult = await dispatch(
        createDiscovery(args.data as DiscoveryContactData),
      );
      if (createDiscovery.rejected.match(createResult)) {
        return rejectWithValue(
          (createResult.payload as string) || "Could not start discovery",
        );
      }
      const created = createResult.payload as DiscoveryCreateResponse;
      return {
        chapterKey: args.chapterKey,
        data: args.data,
        publicId: created.publicId,
        resumeToken: created.resumeToken,
        currentChapter: args.advance
          ? nextChapter(args.chapterKey)
          : created.currentChapter || currentChapter,
        advance: Boolean(args.advance),
      };
    }

    try {
      await api.put(
        `/discovery/${encodeURIComponent(publicId)}/chapter/${encodeURIComponent(args.chapterKey)}`,
        { token: resumeToken, data: args.data },
      );
      return {
        chapterKey: args.chapterKey,
        data: args.data,
        publicId,
        resumeToken,
        currentChapter: args.advance
          ? nextChapter(args.chapterKey)
          : currentChapter,
        advance: Boolean(args.advance),
      };
    } catch (err) {
      return rejectWithValue(formatAxiosError(err, "Could not save chapter"));
    }
  },
);

/** Final submit. */
export const submitDiscovery = createAsyncThunk(
  "discovery/submit",
  async (_, { getState, rejectWithValue }) => {
    const state = getState() as { discovery: DiscoveryState };
    const { publicId, resumeToken } = state.discovery;
    if (!publicId || !resumeToken) {
      return rejectWithValue("Missing session — save contact details first.");
    }
    try {
      const { data: res } = await api.post<DiscoverySubmitResponse>(
        `/discovery/${encodeURIComponent(publicId)}/submit`,
        { token: resumeToken },
      );
      return res;
    } catch (err) {
      return rejectWithValue(formatAxiosError(err, "Could not submit discovery"));
    }
  },
);

/** Request a resume magic-link email. */
export const requestResumeLink = createAsyncThunk(
  "discovery/requestResume",
  async (email: string, { rejectWithValue }) => {
    try {
      const { data: res } = await api.post<DiscoveryResumeResponse>(
        "/discovery/resume",
        { email },
      );
      return res;
    } catch (err) {
      return rejectWithValue(
        formatAxiosError(err, "Could not send resume link"),
      );
    }
  },
);

function nextChapter(key: DiscoveryChapterKey): DiscoveryChapterKey {
  const idx = CHAPTER_ORDER.indexOf(key);
  if (idx < 0 || idx >= CHAPTER_ORDER.length - 1) return key;
  return CHAPTER_ORDER[idx + 1];
}

export function previousChapter(key: DiscoveryChapterKey): DiscoveryChapterKey {
  const idx = CHAPTER_ORDER.indexOf(key);
  if (idx <= 0) return key;
  return CHAPTER_ORDER[idx - 1];
}

const discoverySlice = createSlice({
  name: "discovery",
  initialState,
  reducers: {
    setCurrentChapter(state, action: PayloadAction<DiscoveryChapterKey>) {
      state.currentChapter = action.payload;
    },
    goBackChapter(state) {
      state.currentChapter = previousChapter(state.currentChapter);
      state.error = null;
      state.saveError = null;
    },
    patchChapterData(
      state,
      action: PayloadAction<{
        chapter: DiscoveryChapterKey;
        data: Partial<DiscoveryChapterDataMap[DiscoveryChapterKey]>;
      }>,
    ) {
      mergePartialChapter(
        state.data,
        action.payload.chapter,
        action.payload.data as Partial<
          DiscoveryChapterDataMap[typeof action.payload.chapter]
        >,
      );
    },
    clearDiscoveryError(state) {
      state.error = null;
      state.saveError = null;
    },
    resetDiscovery() {
      clearStoredSession();
      return { ...initialState, data: emptyChapterData(), hydrated: true };
    },
    markHydrated(state) {
      state.hydrated = true;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(createDiscovery.pending, (state) => {
        state.saving = true;
        state.saveError = null;
      })
      .addCase(createDiscovery.fulfilled, (state, action) => {
        state.saving = false;
        state.publicId = action.payload.publicId;
        state.resumeToken = action.payload.resumeToken;
        state.currentChapter = action.payload.currentChapter || "contact";
        state.data = mergeChapterData(
          state.data,
          action.payload.submission,
        );
        state.lastSavedAt = new Date().toISOString();
        persistSession(action.payload.publicId, action.payload.resumeToken);
      })
      .addCase(createDiscovery.rejected, (state, action) => {
        state.saving = false;
        state.saveError = (action.payload as string) || "Could not start discovery";
      })
      .addCase(loadDiscovery.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(loadDiscovery.fulfilled, (state, action) => {
        state.loading = false;
        state.hydrated = true;
        const sub = action.payload.submission;
        state.publicId = sub.publicId;
        state.resumeToken = action.payload.resumeToken;
        state.currentChapter = sub.currentChapter || "contact";
        state.status = sub.status;
        state.submitted = sub.status === "submitted";
        state.data = mergeChapterData(emptyChapterData(), sub);
        persistSession(sub.publicId, action.payload.resumeToken);
      })
      .addCase(loadDiscovery.rejected, (state, action) => {
        state.loading = false;
        state.hydrated = true;
        state.error = (action.payload as string) || "Could not resume discovery";
      })
      .addCase(saveChapter.pending, (state) => {
        state.saving = true;
        state.saveError = null;
      })
      .addCase(saveChapter.fulfilled, (state, action) => {
        state.saving = false;
        const { chapterKey, data, publicId, resumeToken, currentChapter } =
          action.payload;
        state.publicId = publicId;
        state.resumeToken = resumeToken;
        assignChapterData(state.data, chapterKey, {
          ...state.data[chapterKey],
          ...data,
        } as DiscoveryChapterDataMap[typeof chapterKey]);
        state.currentChapter = currentChapter;
        state.lastSavedAt = new Date().toISOString();
        persistSession(publicId, resumeToken);
      })
      .addCase(saveChapter.rejected, (state, action) => {
        state.saving = false;
        state.saveError = (action.payload as string) || "Could not save";
      })
      .addCase(submitDiscovery.pending, (state) => {
        state.submitting = true;
        state.error = null;
      })
      .addCase(submitDiscovery.fulfilled, (state) => {
        state.submitting = false;
        state.submitted = true;
        state.status = "submitted";
      })
      .addCase(submitDiscovery.rejected, (state, action) => {
        state.submitting = false;
        state.error = (action.payload as string) || "Could not submit";
      })
      .addCase(requestResumeLink.pending, (state) => {
        state.resumeSending = true;
        state.error = null;
      })
      .addCase(requestResumeLink.fulfilled, (state) => {
        state.resumeSending = false;
      })
      .addCase(requestResumeLink.rejected, (state, action) => {
        state.resumeSending = false;
        state.error = (action.payload as string) || "Could not send link";
      });
  },
});

export const {
  setCurrentChapter,
  goBackChapter,
  patchChapterData,
  clearDiscoveryError,
  resetDiscovery,
  markHydrated,
} = discoverySlice.actions;

export default discoverySlice.reducer;
