import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import type {
  CrmCalendarEvent,
  CrmCalendarResponse,
  CrmCalendarTaskChip,
} from "@shared/api";
import { api, formatAxiosError } from "@/lib/api";

export interface CalendarRangeParams {
  from: string;
  to: string;
  mineOnly?: boolean;
}

export interface CreateCalendarEventPayload {
  title: string;
  description?: string;
  eventType: "staff" | "meeting" | "deadline" | "other";
  startsAt: string;
  endsAt?: string | null;
  allDay?: boolean;
  rrule?: string | null;
  taskId?: number | null;
  attendeeAdminIds?: number[];
}

export interface PatchCalendarEventPayload {
  publicId: string;
  title?: string;
  description?: string | null;
  eventType?: "staff" | "meeting" | "deadline" | "other";
  startsAt?: string;
  endsAt?: string | null;
  allDay?: boolean;
  rrule?: string | null;
  taskId?: number | null;
  attendeeAdminIds?: number[];
}

interface CalendarState {
  events: CrmCalendarEvent[];
  tasks: CrmCalendarTaskChip[];
  from: string | null;
  to: string | null;
  loading: boolean;
  mutating: boolean;
  error: string | null;
}

const initialState: CalendarState = {
  events: [],
  tasks: [],
  from: null,
  to: null,
  loading: false,
  mutating: false,
  error: null,
};

export const fetchCalendar = createAsyncThunk<
  CrmCalendarResponse,
  CalendarRangeParams,
  { rejectValue: string }
>("calendar/fetchCalendar", async (params, { rejectWithValue }) => {
  try {
    const { data } = await api.get<CrmCalendarResponse>("/admin/calendar", {
      params: {
        from: params.from,
        to: params.to,
        mineOnly: params.mineOnly ? "1" : undefined,
      },
    });
    return data;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not load calendar"));
  }
});

export const createCalendarEvent = createAsyncThunk<
  CrmCalendarEvent,
  CreateCalendarEventPayload,
  { rejectValue: string }
>("calendar/createEvent", async (body, { rejectWithValue }) => {
  try {
    const { data } = await api.post<{ event: CrmCalendarEvent }>(
      "/admin/calendar/events",
      body,
    );
    return data.event;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not create event"));
  }
});

export const patchCalendarEvent = createAsyncThunk<
  CrmCalendarEvent,
  PatchCalendarEventPayload,
  { rejectValue: string }
>(
  "calendar/patchEvent",
  async ({ publicId, ...body }, { rejectWithValue }) => {
    try {
      const { data } = await api.patch<{ event: CrmCalendarEvent }>(
        `/admin/calendar/events/${publicId}`,
        body,
      );
      return data.event;
    } catch (e) {
      return rejectWithValue(formatAxiosError(e, "Could not update event"));
    }
  },
);

export const deleteCalendarEvent = createAsyncThunk<
  string,
  string,
  { rejectValue: string }
>("calendar/deleteEvent", async (publicId, { rejectWithValue }) => {
  try {
    await api.delete(`/admin/calendar/events/${publicId}`);
    return publicId;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not delete event"));
  }
});

const calendarSlice = createSlice({
  name: "calendar",
  initialState,
  reducers: {
    clearCalendarError(state) {
      state.error = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchCalendar.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchCalendar.fulfilled, (state, action) => {
        state.loading = false;
        state.events = action.payload.events ?? [];
        state.tasks = action.payload.tasks ?? [];
        state.from = action.payload.from;
        state.to = action.payload.to;
      })
      .addCase(fetchCalendar.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload || "Failed";
      })
      .addCase(createCalendarEvent.pending, (state) => {
        state.mutating = true;
        state.error = null;
      })
      .addCase(createCalendarEvent.fulfilled, (state, action) => {
        state.mutating = false;
        state.events.push(action.payload);
      })
      .addCase(createCalendarEvent.rejected, (state, action) => {
        state.mutating = false;
        state.error = action.payload || "Failed";
      })
      .addCase(patchCalendarEvent.pending, (state) => {
        state.mutating = true;
        state.error = null;
      })
      .addCase(patchCalendarEvent.fulfilled, (state, action) => {
        state.mutating = false;
        const idx = state.events.findIndex(
          (e) => e.publicId === action.payload.publicId,
        );
        if (idx >= 0) state.events[idx] = action.payload;
      })
      .addCase(patchCalendarEvent.rejected, (state, action) => {
        state.mutating = false;
        state.error = action.payload || "Failed";
      })
      .addCase(deleteCalendarEvent.fulfilled, (state, action) => {
        state.events = state.events.filter((e) => e.publicId !== action.payload);
      })
      .addCase(deleteCalendarEvent.rejected, (state, action) => {
        state.error = action.payload || "Failed";
      });
  },
});

export const { clearCalendarError } = calendarSlice.actions;
export default calendarSlice.reducer;
