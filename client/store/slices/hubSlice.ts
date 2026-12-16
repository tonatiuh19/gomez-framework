import { createAsyncThunk, createSlice, isFulfilled } from "@reduxjs/toolkit";
import { api, formatAxiosError } from "@/lib/api";
import type {
  HubAdminJob,
  HubAdminJobsResponse,
  HubAdminOverviewResponse,
  HubCreateConsumerRequest,
  HubCreateConsumerResponse,
  HubCreateKeyRequest,
  HubCreateKeyResponse,
  HubAgentTokenResponse,
} from "@shared/api";

/** A secret the server shows exactly once (API key or webhook secret). */
export interface HubRevealedSecret {
  kind: "apiKey" | "webhookSecret" | "watcherToken";
  label: string;
  value: string;
}

interface HubState {
  overview: HubAdminOverviewResponse | null;
  jobs: HubAdminJob[];
  loading: boolean;
  jobsLoading: boolean;
  mutating: boolean;
  error: string | null;
  revealed: HubRevealedSecret | null;
}

const initialState: HubState = {
  overview: null,
  jobs: [],
  loading: false,
  jobsLoading: false,
  mutating: false,
  error: null,
  revealed: null,
};

export const fetchHubOverview = createAsyncThunk<HubAdminOverviewResponse, void, { rejectValue: string }>(
  "hub/fetchOverview",
  async (_, { rejectWithValue }) => {
    try {
      const { data } = await api.get<HubAdminOverviewResponse>("/admin/hub/overview");
      return data;
    } catch (e) {
      return rejectWithValue(formatAxiosError(e, "Could not load the report hub"));
    }
  },
);

export const fetchHubJobs = createAsyncThunk<HubAdminJob[], { status?: string; vin?: string } | void, { rejectValue: string }>(
  "hub/fetchJobs",
  async (filters, { rejectWithValue }) => {
    try {
      const { data } = await api.get<HubAdminJobsResponse>("/admin/hub/jobs", {
        params: { limit: 100, ...(filters || {}) },
      });
      return data.jobs ?? [];
    } catch (e) {
      return rejectWithValue(formatAxiosError(e, "Could not load jobs"));
    }
  },
);

export const createHubConsumer = createAsyncThunk<HubCreateConsumerResponse, HubCreateConsumerRequest, { rejectValue: string }>(
  "hub/createConsumer",
  async (body, { rejectWithValue, dispatch }) => {
    try {
      const { data } = await api.post<HubCreateConsumerResponse>("/admin/hub/consumers", body);
      void dispatch(fetchHubOverview());
      return data;
    } catch (e) {
      return rejectWithValue(formatAxiosError(e, "Could not create the app"));
    }
  },
);

export const updateHubConsumer = createAsyncThunk<
  void,
  { id: string; patch: Partial<HubCreateConsumerRequest> & { status?: "active" | "disabled" } },
  { rejectValue: string }
>("hub/updateConsumer", async ({ id, patch }, { rejectWithValue, dispatch }) => {
  try {
    await api.patch(`/admin/hub/consumers/${encodeURIComponent(id)}`, patch);
    void dispatch(fetchHubOverview());
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not update the app"));
  }
});

export const createHubKey = createAsyncThunk<
  HubCreateKeyResponse & { appName: string },
  { consumerId: string; appName: string; body: HubCreateKeyRequest },
  { rejectValue: string }
>("hub/createKey", async ({ consumerId, appName, body }, { rejectWithValue, dispatch }) => {
  try {
    const { data } = await api.post<HubCreateKeyResponse>(`/admin/hub/consumers/${encodeURIComponent(consumerId)}/keys`, body);
    void dispatch(fetchHubOverview());
    return { ...data, appName };
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not create the key"));
  }
});

export const revokeHubKey = createAsyncThunk<void, string, { rejectValue: string }>(
  "hub/revokeKey",
  async (keyId, { rejectWithValue, dispatch }) => {
    try {
      await api.delete(`/admin/hub/keys/${encodeURIComponent(keyId)}`);
      void dispatch(fetchHubOverview());
    } catch (e) {
      return rejectWithValue(formatAxiosError(e, "Could not revoke the key"));
    }
  },
);

export const rotateHubWebhookSecret = createAsyncThunk<{ webhookSecret: string; appName: string }, { consumerId: string; appName: string }, { rejectValue: string }>(
  "hub/rotateWebhookSecret",
  async ({ consumerId, appName }, { rejectWithValue }) => {
    try {
      const { data } = await api.post<{ webhookSecret: string }>(`/admin/hub/consumers/${encodeURIComponent(consumerId)}/webhook-secret`);
      return { webhookSecret: data.webhookSecret, appName };
    } catch (e) {
      return rejectWithValue(formatAxiosError(e, "Could not rotate the webhook secret"));
    }
  },
);

/** Issue / rotate the Mac watcher token (shown once; the previous one stops working). */
export const createHubWatcherToken = createAsyncThunk<HubAgentTokenResponse, string, { rejectValue: string }>(
  "hub/createWatcherToken",
  async (agentId, { rejectWithValue, dispatch }) => {
    try {
      const { data } = await api.post<HubAgentTokenResponse>(`/admin/hub/agents/${encodeURIComponent(agentId)}/watcher-token`);
      void dispatch(fetchHubOverview());
      return data;
    } catch (e) {
      return rejectWithValue(formatAxiosError(e, "Could not create the watcher token"));
    }
  },
);

export const retryHubJob = createAsyncThunk<void, string, { rejectValue: string }>(
  "hub/retryJob",
  async (jobId, { rejectWithValue, dispatch }) => {
    try {
      await api.post(`/admin/hub/jobs/${encodeURIComponent(jobId)}/retry`);
      void dispatch(fetchHubJobs());
    } catch (e) {
      return rejectWithValue(formatAxiosError(e, "Could not retry the job"));
    }
  },
);

export const cancelHubJob = createAsyncThunk<void, string, { rejectValue: string }>(
  "hub/cancelJob",
  async (jobId, { rejectWithValue, dispatch }) => {
    try {
      await api.post(`/admin/hub/jobs/${encodeURIComponent(jobId)}/cancel`);
      void dispatch(fetchHubJobs());
    } catch (e) {
      return rejectWithValue(formatAxiosError(e, "Could not cancel the job"));
    }
  },
);

const hubSlice = createSlice({
  name: "hub",
  initialState,
  reducers: {
    clearRevealedSecret(state) {
      state.revealed = null;
    },
    clearHubError(state) {
      state.error = null;
    },
  },
  extraReducers: (b) => {
    b.addCase(fetchHubOverview.pending, (s) => {
      s.loading = true;
      s.error = null;
    })
      .addCase(fetchHubOverview.fulfilled, (s, a) => {
        s.loading = false;
        s.overview = a.payload;
      })
      .addCase(fetchHubOverview.rejected, (s, a) => {
        s.loading = false;
        s.error = a.payload ?? "Could not load the report hub";
      })
      .addCase(fetchHubJobs.pending, (s) => {
        s.jobsLoading = true;
      })
      .addCase(fetchHubJobs.fulfilled, (s, a) => {
        s.jobsLoading = false;
        s.jobs = a.payload;
      })
      .addCase(fetchHubJobs.rejected, (s, a) => {
        s.jobsLoading = false;
        s.error = a.payload ?? "Could not load jobs";
      })
      .addCase(createHubConsumer.fulfilled, (s, a) => {
        s.revealed = { kind: "webhookSecret", label: a.payload.consumer.name, value: a.payload.webhookSecret };
      })
      .addCase(createHubKey.fulfilled, (s, a) => {
        s.revealed = { kind: "apiKey", label: `${a.payload.appName} · ${a.payload.environment}`, value: a.payload.key };
      })
      .addCase(rotateHubWebhookSecret.fulfilled, (s, a) => {
        s.revealed = { kind: "webhookSecret", label: a.payload.appName, value: a.payload.webhookSecret };
      })
      .addCase(createHubWatcherToken.fulfilled, (s, a) => {
        s.revealed = { kind: "watcherToken", label: a.payload.agentId, value: a.payload.token };
      });
    const mutations = [
      createHubConsumer,
      updateHubConsumer,
      createHubKey,
      revokeHubKey,
      rotateHubWebhookSecret,
      createHubWatcherToken,
      retryHubJob,
      cancelHubJob,
    ] as const;
    for (const thunk of mutations) {
      b.addCase(thunk.pending, (s) => {
        s.mutating = true;
        s.error = null;
      }).addCase(thunk.rejected, (s, a) => {
        s.mutating = false;
        s.error = (a.payload as string | undefined) ?? "Request failed";
      });
    }
    // Matchers run after the specific fulfilled cases above (no duplicate addCase).
    b.addMatcher(isFulfilled(...mutations), (s) => {
      s.mutating = false;
    });
  },
});

export const { clearRevealedSecret, clearHubError } = hubSlice.actions;
export default hubSlice.reducer;
