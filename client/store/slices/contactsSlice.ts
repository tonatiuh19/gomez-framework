import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import axios from "axios";
import type {
  CrmContact,
  CrmContactWritePayload,
  CrmContactsListResponse,
} from "@shared/api";
import { api, formatAxiosError } from "@/lib/api";

export type ContactsDuplicateReject = {
  duplicate: true;
  message: string;
};

interface ContactsState {
  contacts: CrmContact[];
  pagination: CrmContactsListResponse["pagination"] | null;
  panelContact: CrmContact | null;
  listLoading: boolean;
  panelLoading: boolean;
  mutating: boolean;
  error: string | null;
  lastQuery: { q?: string; page?: number; limit?: number };
}

const initialState: ContactsState = {
  contacts: [],
  pagination: null,
  panelContact: null,
  listLoading: false,
  panelLoading: false,
  mutating: false,
  error: null,
  lastQuery: {},
};

export const fetchAdminContacts = createAsyncThunk<
  CrmContactsListResponse,
  { q?: string; page?: number; limit?: number },
  { rejectValue: string }
>("contacts/fetchAdminContacts", async (params, { rejectWithValue }) => {
  try {
    const { data } = await api.get<CrmContactsListResponse>("/admin/contacts", {
      params,
    });
    return data;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not load contacts"));
  }
});

export const fetchPanelContact = createAsyncThunk<
  CrmContact,
  number,
  { rejectValue: string }
>("contacts/fetchPanelContact", async (id, { rejectWithValue }) => {
  try {
    const { data } = await api.get<{ contact: CrmContact }>(
      `/admin/contacts/${id}`,
    );
    return data.contact;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not load contact"));
  }
});

export const createAdminContact = createAsyncThunk<
  CrmContact,
  CrmContactWritePayload,
  { rejectValue: string | ContactsDuplicateReject }
>("contacts/createAdminContact", async (body, { rejectWithValue }) => {
  try {
    const { data } = await api.post<{ contact: CrmContact }>(
      "/admin/contacts",
      body,
    );
    return data.contact;
  } catch (e) {
    if (axios.isAxiosError(e) && e.response?.status === 409) {
      return rejectWithValue({
        duplicate: true,
        message: formatAxiosError(e, "A contact with this phone or email already exists."),
      });
    }
    return rejectWithValue(formatAxiosError(e, "Could not create contact"));
  }
});

export const updateAdminContact = createAsyncThunk<
  CrmContact,
  { id: number } & Partial<CrmContactWritePayload>,
  { rejectValue: string | ContactsDuplicateReject }
>("contacts/updateAdminContact", async ({ id, ...body }, { rejectWithValue }) => {
  try {
    const { data } = await api.put<{ contact: CrmContact }>(
      `/admin/contacts/${id}`,
      body,
    );
    return data.contact;
  } catch (e) {
    if (axios.isAxiosError(e) && e.response?.status === 409) {
      return rejectWithValue({
        duplicate: true,
        message: formatAxiosError(e, "A contact with this phone or email already exists."),
      });
    }
    return rejectWithValue(formatAxiosError(e, "Could not update contact"));
  }
});

export const deleteAdminContact = createAsyncThunk<
  number,
  number,
  { rejectValue: string }
>("contacts/deleteAdminContact", async (id, { rejectWithValue }) => {
  try {
    await api.delete(`/admin/contacts/${id}`);
    return id;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not delete contact"));
  }
});

const contactsSlice = createSlice({
  name: "contacts",
  initialState,
  reducers: {
    clearContactsError(state) {
      state.error = null;
    },
    clearPanelContact(state) {
      state.panelContact = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchAdminContacts.pending, (state, action) => {
        state.listLoading = true;
        state.error = null;
        state.lastQuery = action.meta.arg;
      })
      .addCase(fetchAdminContacts.fulfilled, (state, action) => {
        state.listLoading = false;
        state.contacts = action.payload.contacts ?? [];
        state.pagination = action.payload.pagination;
      })
      .addCase(fetchAdminContacts.rejected, (state, action) => {
        state.listLoading = false;
        state.error =
          typeof action.payload === "string" ? action.payload : "Failed";
      })
      .addCase(fetchPanelContact.pending, (state) => {
        state.panelLoading = true;
        state.error = null;
      })
      .addCase(fetchPanelContact.fulfilled, (state, action) => {
        state.panelLoading = false;
        state.panelContact = action.payload;
      })
      .addCase(fetchPanelContact.rejected, (state, action) => {
        state.panelLoading = false;
        state.error =
          typeof action.payload === "string" ? action.payload : "Failed";
      })
      .addCase(createAdminContact.pending, (state) => {
        state.mutating = true;
        state.error = null;
      })
      .addCase(createAdminContact.fulfilled, (state, action) => {
        state.mutating = false;
        state.contacts = [action.payload, ...state.contacts];
      })
      .addCase(createAdminContact.rejected, (state, action) => {
        state.mutating = false;
        if (typeof action.payload === "string") state.error = action.payload;
      })
      .addCase(updateAdminContact.pending, (state) => {
        state.mutating = true;
        state.error = null;
      })
      .addCase(updateAdminContact.fulfilled, (state, action) => {
        state.mutating = false;
        const idx = state.contacts.findIndex((c) => c.id === action.payload.id);
        if (idx >= 0) state.contacts[idx] = action.payload;
        if (state.panelContact?.id === action.payload.id) {
          state.panelContact = action.payload;
        }
      })
      .addCase(updateAdminContact.rejected, (state, action) => {
        state.mutating = false;
        if (typeof action.payload === "string") state.error = action.payload;
      })
      .addCase(deleteAdminContact.pending, (state) => {
        state.mutating = true;
        state.error = null;
      })
      .addCase(deleteAdminContact.fulfilled, (state, action) => {
        state.mutating = false;
        state.contacts = state.contacts.filter((c) => c.id !== action.payload);
        if (state.panelContact?.id === action.payload) state.panelContact = null;
      })
      .addCase(deleteAdminContact.rejected, (state, action) => {
        state.mutating = false;
        state.error = action.payload || "Failed";
      });
  },
});

export const { clearContactsError, clearPanelContact } = contactsSlice.actions;
export default contactsSlice.reducer;
