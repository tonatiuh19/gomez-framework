import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import type {
  ReminderFlow,
  ReminderFlowListResponse,
} from "@shared/api";
import { api, formatAxiosError } from "@/lib/api";

export interface ReminderFlowStepInput {
  stepOrder?: number;
  stepType: "send_email" | "internal_alert";
  delayMinutes: number;
  label?: string | null;
  subject?: string | null;
  body?: string | null;
}

export interface CreateReminderFlowPayload {
  name: string;
  description?: string;
  triggerEvent: string;
  audience?: "staff" | "external" | "both";
  steps?: ReminderFlowStepInput[];
}

export interface PatchReminderFlowPayload {
  publicId: string;
  name?: string;
  description?: string | null;
  triggerEvent?: string;
  audience?: "staff" | "external" | "both";
  isActive?: boolean;
  steps?: ReminderFlowStepInput[];
}

interface ReminderFlowsState {
  flows: ReminderFlow[];
  loading: boolean;
  mutating: boolean;
  error: string | null;
}

const initialState: ReminderFlowsState = {
  flows: [],
  loading: false,
  mutating: false,
  error: null,
};

export const fetchReminderFlows = createAsyncThunk<
  ReminderFlowListResponse,
  void,
  { rejectValue: string }
>("reminderFlows/fetch", async (_, { rejectWithValue }) => {
  try {
    const { data } =
      await api.get<ReminderFlowListResponse>("/admin/reminder-flows");
    return data;
  } catch (e) {
    return rejectWithValue(
      formatAxiosError(e, "Could not load reminder flows"),
    );
  }
});

export const createReminderFlow = createAsyncThunk<
  ReminderFlow,
  CreateReminderFlowPayload,
  { rejectValue: string }
>("reminderFlows/create", async (body, { rejectWithValue }) => {
  try {
    const { data } = await api.post<{ flow: ReminderFlow }>(
      "/admin/reminder-flows",
      body,
    );
    return data.flow;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not create flow"));
  }
});

export const patchReminderFlow = createAsyncThunk<
  ReminderFlow,
  PatchReminderFlowPayload,
  { rejectValue: string }
>(
  "reminderFlows/patch",
  async ({ publicId, ...body }, { rejectWithValue }) => {
    try {
      const { data } = await api.patch<{ flow: ReminderFlow }>(
        `/admin/reminder-flows/${publicId}`,
        body,
      );
      return data.flow;
    } catch (e) {
      return rejectWithValue(formatAxiosError(e, "Could not update flow"));
    }
  },
);

export const addReminderFlowStep = createAsyncThunk<
  ReminderFlow,
  { publicId: string; step: ReminderFlowStepInput },
  { rejectValue: string }
>(
  "reminderFlows/addStep",
  async ({ publicId, step }, { rejectWithValue }) => {
    try {
      const { data } = await api.post<{ flow: ReminderFlow }>(
        `/admin/reminder-flows/${publicId}/steps`,
        step,
      );
      return data.flow;
    } catch (e) {
      return rejectWithValue(formatAxiosError(e, "Could not add step"));
    }
  },
);

export const deleteReminderFlow = createAsyncThunk<
  string,
  string,
  { rejectValue: string }
>("reminderFlows/delete", async (publicId, { rejectWithValue }) => {
  try {
    await api.delete(`/admin/reminder-flows/${publicId}`);
    return publicId;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not delete flow"));
  }
});

const reminderFlowsSlice = createSlice({
  name: "reminderFlows",
  initialState,
  reducers: {
    clearReminderFlowsError(state) {
      state.error = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchReminderFlows.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchReminderFlows.fulfilled, (state, action) => {
        state.loading = false;
        state.flows = action.payload.flows ?? [];
      })
      .addCase(fetchReminderFlows.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload || "Failed";
      })
      .addCase(createReminderFlow.pending, (state) => {
        state.mutating = true;
        state.error = null;
      })
      .addCase(createReminderFlow.fulfilled, (state, action) => {
        state.mutating = false;
        state.flows.unshift(action.payload);
      })
      .addCase(createReminderFlow.rejected, (state, action) => {
        state.mutating = false;
        state.error = action.payload || "Failed";
      })
      .addCase(patchReminderFlow.pending, (state) => {
        state.mutating = true;
        state.error = null;
      })
      .addCase(patchReminderFlow.fulfilled, (state, action) => {
        state.mutating = false;
        const idx = state.flows.findIndex(
          (f) => f.publicId === action.payload.publicId,
        );
        if (idx >= 0) state.flows[idx] = action.payload;
      })
      .addCase(patchReminderFlow.rejected, (state, action) => {
        state.mutating = false;
        state.error = action.payload || "Failed";
      })
      .addCase(addReminderFlowStep.fulfilled, (state, action) => {
        const idx = state.flows.findIndex(
          (f) => f.publicId === action.payload.publicId,
        );
        if (idx >= 0) state.flows[idx] = action.payload;
      })
      .addCase(addReminderFlowStep.rejected, (state, action) => {
        state.error = action.payload || "Failed";
      })
      .addCase(deleteReminderFlow.fulfilled, (state, action) => {
        state.flows = state.flows.filter((f) => f.publicId !== action.payload);
      })
      .addCase(deleteReminderFlow.rejected, (state, action) => {
        state.error = action.payload || "Failed";
      });
  },
});

export const { clearReminderFlowsError } = reminderFlowsSlice.actions;
export default reminderFlowsSlice.reducer;
