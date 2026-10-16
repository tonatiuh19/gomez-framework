import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { api, formatAxiosError } from "@/lib/api";

export interface McpToolInfo {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  readOnly: boolean;
  requiresConfirm: boolean;
}

export interface McpAuditEntry {
  id: number;
  adminId: number;
  adminName: string | null;
  toolName: string;
  confirm: boolean;
  request: Record<string, unknown>;
  result: unknown;
  error: string | null;
  createdAt: string;
}

interface McpState {
  tools: McpToolInfo[];
  audit: McpAuditEntry[];
  loading: boolean;
  calling: boolean;
  consentBusy: boolean;
  error: string | null;
  lastCallResult: unknown;
}

const initialState: McpState = {
  tools: [],
  audit: [],
  loading: false,
  calling: false,
  consentBusy: false,
  error: null,
  lastCallResult: null,
};

export const fetchMcpTools = createAsyncThunk<
  McpToolInfo[],
  void,
  { rejectValue: string }
>("mcp/fetchTools", async (_, { rejectWithValue }) => {
  try {
    const { data } = await api.get<{ tools: McpToolInfo[] }>("/mcp/tools");
    return data.tools ?? [];
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not load MCP tools"));
  }
});

export const fetchMcpAudit = createAsyncThunk<
  McpAuditEntry[],
  void,
  { rejectValue: string }
>("mcp/fetchAudit", async (_, { rejectWithValue }) => {
  try {
    const { data } = await api.get<{ entries: McpAuditEntry[] }>(
      "/admin/mcp/audit",
    );
    return data.entries ?? [];
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not load MCP audit"));
  }
});

export const callMcpTool = createAsyncThunk<
  unknown,
  {
    name: string;
    arguments?: Record<string, unknown>;
    confirm?: boolean;
  },
  { rejectValue: string }
>("mcp/callTool", async (body, { rejectWithValue }) => {
  try {
    const { data } = await api.post("/mcp/tools/call", {
      name: body.name,
      arguments: {
        ...(body.arguments || {}),
        ...(body.confirm ? { confirm_phrase: "CONFIRM" } : {}),
      },
      confirm: Boolean(body.confirm),
    });
    return data;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "MCP tool call failed"));
  }
});

export const approveMcpConsent = createAsyncThunk<
  string,
  {
    client_id: string;
    redirect_uri: string;
    code_challenge: string;
    code_challenge_method?: string;
    scope?: string;
    resource?: string;
    state?: string;
    approve: boolean;
  },
  { rejectValue: string }
>("mcp/approveConsent", async (body, { rejectWithValue }) => {
  try {
    const { data } = await api.post<{ redirect_to: string }>(
      "/mcp/oauth/approve",
      body,
    );
    if (!data.redirect_to) {
      return rejectWithValue("Missing redirect");
    }
    return data.redirect_to;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not complete MCP consent"));
  }
});

const mcpSlice = createSlice({
  name: "mcp",
  initialState,
  reducers: {
    clearMcpError(state) {
      state.error = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchMcpTools.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchMcpTools.fulfilled, (state, action) => {
        state.loading = false;
        state.tools = action.payload;
      })
      .addCase(fetchMcpTools.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload || "Failed";
      })
      .addCase(fetchMcpAudit.fulfilled, (state, action) => {
        state.audit = action.payload;
      })
      .addCase(callMcpTool.pending, (state) => {
        state.calling = true;
        state.error = null;
      })
      .addCase(callMcpTool.fulfilled, (state, action) => {
        state.calling = false;
        state.lastCallResult = action.payload;
      })
      .addCase(callMcpTool.rejected, (state, action) => {
        state.calling = false;
        state.error = action.payload || "Failed";
      })
      .addCase(approveMcpConsent.pending, (state) => {
        state.consentBusy = true;
        state.error = null;
      })
      .addCase(approveMcpConsent.fulfilled, (state) => {
        state.consentBusy = false;
      })
      .addCase(approveMcpConsent.rejected, (state, action) => {
        state.consentBusy = false;
        state.error = action.payload || "Failed";
      });
  },
});

export const { clearMcpError } = mcpSlice.actions;
export default mcpSlice.reducer;
