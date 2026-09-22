import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import type { AdminUser, TeamListResponse } from "@shared/api";
import { api, formatAxiosError } from "@/lib/api";

interface TeamState {
  members: AdminUser[];
  loading: boolean;
  mutating: boolean;
  error: string | null;
}

const initialState: TeamState = {
  members: [],
  loading: false,
  mutating: false,
  error: null,
};

export interface InviteTeamMemberPayload {
  email: string;
  firstName: string;
  lastName: string;
  role?: "platform_owner" | "admin";
  preferredLanguage?: "en" | "es";
}

export const fetchTeam = createAsyncThunk<
  TeamListResponse,
  void,
  { rejectValue: string }
>("team/fetchTeam", async (_, { rejectWithValue }) => {
  try {
    const { data } = await api.get<TeamListResponse>("/admin/team");
    return data;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not load team"));
  }
});

export const inviteTeamMember = createAsyncThunk<
  AdminUser,
  InviteTeamMemberPayload,
  { rejectValue: string }
>("team/inviteTeamMember", async (body, { rejectWithValue }) => {
  try {
    const { data } = await api.post<{ member: AdminUser }>("/admin/team", body);
    return data.member;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not invite teammate"));
  }
});

export const patchTeamMember = createAsyncThunk<
  AdminUser,
  {
    id: number;
    status?: "active" | "inactive" | "suspended";
    role?: "platform_owner" | "admin";
    firstName?: string;
    lastName?: string;
  },
  { rejectValue: string }
>("team/patchTeamMember", async ({ id, ...body }, { rejectWithValue }) => {
  try {
    const { data } = await api.patch<{ member: AdminUser }>(
      `/admin/team/${id}`,
      body,
    );
    return data.member;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not update teammate"));
  }
});

const teamSlice = createSlice({
  name: "team",
  initialState,
  reducers: {
    clearTeamError(state) {
      state.error = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchTeam.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchTeam.fulfilled, (state, action) => {
        state.loading = false;
        state.members = action.payload.members ?? [];
      })
      .addCase(fetchTeam.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload || "Failed";
      })
      .addCase(inviteTeamMember.pending, (state) => {
        state.mutating = true;
        state.error = null;
      })
      .addCase(inviteTeamMember.fulfilled, (state, action) => {
        state.mutating = false;
        const idx = state.members.findIndex((m) => m.id === action.payload.id);
        if (idx >= 0) state.members[idx] = action.payload;
        else state.members.unshift(action.payload);
      })
      .addCase(inviteTeamMember.rejected, (state, action) => {
        state.mutating = false;
        state.error = action.payload || "Failed";
      })
      .addCase(patchTeamMember.pending, (state) => {
        state.mutating = true;
        state.error = null;
      })
      .addCase(patchTeamMember.fulfilled, (state, action) => {
        state.mutating = false;
        const idx = state.members.findIndex((m) => m.id === action.payload.id);
        if (idx >= 0) state.members[idx] = action.payload;
      })
      .addCase(patchTeamMember.rejected, (state, action) => {
        state.mutating = false;
        state.error = action.payload || "Failed";
      });
  },
});

export const { clearTeamError } = teamSlice.actions;
export default teamSlice.reducer;
