import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import type {
  AdminNotification,
  AdminNotificationListResponse,
} from "@shared/api";
import { api, formatAxiosError } from "@/lib/api";

interface NotificationsState {
  notifications: AdminNotification[];
  unreadCount: number;
  loading: boolean;
  marking: boolean;
  error: string | null;
}

const initialState: NotificationsState = {
  notifications: [],
  unreadCount: 0,
  loading: false,
  marking: false,
  error: null,
};

export const fetchNotifications = createAsyncThunk<
  AdminNotificationListResponse,
  void,
  { rejectValue: string }
>("notifications/fetch", async (_, { rejectWithValue }) => {
  try {
    const { data } = await api.get<AdminNotificationListResponse>(
      "/admin/notifications",
    );
    return data;
  } catch (e) {
    return rejectWithValue(
      formatAxiosError(e, "Could not load notifications"),
    );
  }
});

export const markNotificationsRead = createAsyncThunk<
  AdminNotificationListResponse,
  { ids?: number[]; all?: boolean },
  { rejectValue: string }
>("notifications/markRead", async (body, { rejectWithValue }) => {
  try {
    await api.post("/admin/notifications/read", body);
    const { data } = await api.get<AdminNotificationListResponse>(
      "/admin/notifications",
    );
    return data;
  } catch (e) {
    return rejectWithValue(
      formatAxiosError(e, "Could not mark notifications read"),
    );
  }
});

const notificationsSlice = createSlice({
  name: "notifications",
  initialState,
  reducers: {
    clearNotificationsError(state) {
      state.error = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchNotifications.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchNotifications.fulfilled, (state, action) => {
        state.loading = false;
        state.notifications = action.payload.notifications ?? [];
        state.unreadCount = action.payload.unreadCount ?? 0;
      })
      .addCase(fetchNotifications.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload || "Failed";
      })
      .addCase(markNotificationsRead.pending, (state) => {
        state.marking = true;
        state.error = null;
      })
      .addCase(markNotificationsRead.fulfilled, (state, action) => {
        state.marking = false;
        state.notifications = action.payload.notifications ?? [];
        state.unreadCount = action.payload.unreadCount ?? 0;
      })
      .addCase(markNotificationsRead.rejected, (state, action) => {
        state.marking = false;
        state.error = action.payload || "Failed";
      });
  },
});

export const { clearNotificationsError } = notificationsSlice.actions;
export default notificationsSlice.reducer;
