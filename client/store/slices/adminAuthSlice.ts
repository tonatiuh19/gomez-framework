import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import type { AdminUser, AuthMeResponse, AuthVerifyOtpResponse } from "@shared/api";
import { api, formatAxiosError } from "@/lib/api";

interface AdminAuthState {
  user: AdminUser | null;
  /** Optional in-memory token; sessions primarily rely on HttpOnly cookies. */
  token: string | null;
  sessionChecked: boolean;
  loading: boolean;
  requestingOtp: boolean;
  verifyingOtp: boolean;
  error: string | null;
  otpSentTo: string | null;
}

const initialState: AdminAuthState = {
  user: null,
  token: null,
  sessionChecked: false,
  loading: false,
  requestingOtp: false,
  verifyingOtp: false,
  error: null,
  otpSentTo: null,
};

export const requestOtp = createAsyncThunk<
  { email: string },
  { email: string },
  { rejectValue: string }
>("adminAuth/requestOtp", async ({ email }, { rejectWithValue }) => {
  try {
    await api.post("/auth/admin/request-otp", { email });
    return { email };
  } catch (e) {
    return rejectWithValue(
      formatAxiosError(e, "Could not send your code. Try again."),
    );
  }
});

export const verifyOtp = createAsyncThunk<
  AuthVerifyOtpResponse & { token?: string },
  { email: string; code: string; rememberDevice?: boolean },
  { rejectValue: string }
>(
  "adminAuth/verifyOtp",
  async ({ email, code, rememberDevice }, { rejectWithValue }) => {
    try {
      const { data } = await api.post<AuthVerifyOtpResponse & { token?: string }>(
        "/auth/admin/verify-otp",
        { email, code, rememberDevice },
      );
      return data;
    } catch (e) {
      return rejectWithValue(formatAxiosError(e, "Invalid code"));
    }
  },
);

export const fetchMe = createAsyncThunk<
  AuthMeResponse,
  void,
  { rejectValue: string }
>("adminAuth/fetchMe", async (_, { rejectWithValue }) => {
  try {
    const { data } = await api.get<AuthMeResponse>("/auth/admin/me");
    return data;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Not authenticated"));
  }
});

export const logout = createAsyncThunk("adminAuth/logout", async () => {
  try {
    await api.post("/auth/logout");
  } catch {
    /* ignore — clear local session anyway */
  }
});

const adminAuthSlice = createSlice({
  name: "adminAuth",
  initialState,
  reducers: {
    clearAdminError(state) {
      state.error = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(requestOtp.pending, (state) => {
        state.requestingOtp = true;
        state.error = null;
      })
      .addCase(requestOtp.fulfilled, (state, action) => {
        state.requestingOtp = false;
        state.otpSentTo = action.payload.email;
      })
      .addCase(requestOtp.rejected, (state, action) => {
        state.requestingOtp = false;
        state.error = action.payload || "Failed";
      })
      .addCase(verifyOtp.pending, (state) => {
        state.verifyingOtp = true;
        state.error = null;
      })
      .addCase(verifyOtp.fulfilled, (state, action) => {
        state.verifyingOtp = false;
        state.user = action.payload.user;
        state.token = action.payload.token ?? null;
        state.sessionChecked = true;
      })
      .addCase(verifyOtp.rejected, (state, action) => {
        state.verifyingOtp = false;
        state.error = action.payload || "Failed";
      })
      .addCase(fetchMe.pending, (state) => {
        state.loading = true;
      })
      .addCase(fetchMe.fulfilled, (state, action) => {
        state.loading = false;
        state.user = action.payload.user;
        state.sessionChecked = true;
      })
      .addCase(fetchMe.rejected, (state) => {
        state.loading = false;
        state.user = null;
        state.token = null;
        state.sessionChecked = true;
      })
      .addCase(logout.fulfilled, (state) => {
        state.user = null;
        state.token = null;
        state.otpSentTo = null;
        state.sessionChecked = true;
      });
  },
});

export const { clearAdminError } = adminAuthSlice.actions;
export default adminAuthSlice.reducer;
