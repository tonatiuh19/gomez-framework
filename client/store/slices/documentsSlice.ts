import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import type {
  AdminIntegrationsResponse,
  CrmDocument,
  CrmDocumentListResponse,
} from "@shared/api";
import { api, formatAxiosError } from "@/lib/api";

export interface DocumentsListParams {
  page?: number;
  limit?: number;
  q?: string;
  folder?: string;
}

export interface UploadDocumentPayload {
  file: File;
  title?: string;
  folder?: string;
  tags?: string;
  entityType?: string;
  entityId?: string;
}

interface DocumentsState {
  documents: CrmDocument[];
  page: number;
  limit: number;
  total: number;
  filters: DocumentsListParams;
  loading: boolean;
  uploading: boolean;
  error: string | null;
  integrations: AdminIntegrationsResponse | null;
  integrationsLoading: boolean;
}

const initialState: DocumentsState = {
  documents: [],
  page: 1,
  limit: 50,
  total: 0,
  filters: { page: 1, limit: 50 },
  loading: false,
  uploading: false,
  error: null,
  integrations: null,
  integrationsLoading: false,
};

export const fetchDocuments = createAsyncThunk<
  CrmDocumentListResponse,
  DocumentsListParams | undefined,
  { rejectValue: string }
>("documents/fetchDocuments", async (params, { rejectWithValue }) => {
  try {
    const { data } = await api.get<CrmDocumentListResponse>(
      "/admin/documents",
      {
        params: {
          page: params?.page ?? 1,
          limit: params?.limit ?? 50,
          q: params?.q || undefined,
          folder: params?.folder || undefined,
        },
      },
    );
    return data;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not load documents"));
  }
});

export const fetchIntegrations = createAsyncThunk<
  AdminIntegrationsResponse,
  void,
  { rejectValue: string }
>("documents/fetchIntegrations", async (_, { rejectWithValue }) => {
  try {
    const { data } = await api.get<AdminIntegrationsResponse>(
      "/admin/integrations",
    );
    return data;
  } catch (e) {
    return rejectWithValue(
      formatAxiosError(e, "Could not load integration status"),
    );
  }
});

export const uploadDocument = createAsyncThunk<
  CrmDocument,
  UploadDocumentPayload,
  { rejectValue: string }
>("documents/uploadDocument", async (payload, { rejectWithValue }) => {
  try {
    const form = new FormData();
    form.append("file", payload.file);
    if (payload.title) form.append("title", payload.title);
    if (payload.folder) form.append("folder", payload.folder);
    if (payload.tags) form.append("tags", payload.tags);
    if (payload.entityType) form.append("entityType", payload.entityType);
    if (payload.entityId) form.append("entityId", payload.entityId);

    const { data } = await api.post<{ document: CrmDocument }>(
      "/admin/documents/upload",
      form,
      {
        // Let the browser set multipart boundary (instance default is JSON).
        headers: { "Content-Type": undefined },
      },
    );
    return data.document;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not upload document"));
  }
});

export const deleteDocument = createAsyncThunk<
  string,
  string,
  { rejectValue: string }
>("documents/deleteDocument", async (publicId, { rejectWithValue }) => {
  try {
    await api.delete(`/admin/documents/${publicId}`);
    return publicId;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not delete document"));
  }
});

export const linkDocument = createAsyncThunk<
  void,
  { publicId: string; entityType: string; entityId: string },
  { rejectValue: string }
>(
  "documents/linkDocument",
  async ({ publicId, entityType, entityId }, { rejectWithValue }) => {
    try {
      await api.post(`/admin/documents/${publicId}/link`, {
        entityType,
        entityId,
      });
    } catch (e) {
      return rejectWithValue(formatAxiosError(e, "Could not link document"));
    }
  },
);

const documentsSlice = createSlice({
  name: "documents",
  initialState,
  reducers: {
    clearDocumentsError(state) {
      state.error = null;
    },
    setDocumentsFilters(state, action: { payload: DocumentsListParams }) {
      state.filters = { ...state.filters, ...action.payload };
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchDocuments.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchDocuments.fulfilled, (state, action) => {
        state.loading = false;
        state.documents = action.payload.documents ?? [];
        state.page = action.payload.page;
        state.limit = action.payload.limit;
        state.total = action.payload.total;
      })
      .addCase(fetchDocuments.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload || "Failed";
      })
      .addCase(uploadDocument.pending, (state) => {
        state.uploading = true;
        state.error = null;
      })
      .addCase(uploadDocument.fulfilled, (state, action) => {
        state.uploading = false;
        state.documents.unshift(action.payload);
        state.total += 1;
      })
      .addCase(uploadDocument.rejected, (state, action) => {
        state.uploading = false;
        state.error = action.payload || "Failed";
      })
      .addCase(deleteDocument.fulfilled, (state, action) => {
        state.documents = state.documents.filter(
          (d) => d.publicId !== action.payload,
        );
        state.total = Math.max(0, state.total - 1);
      })
      .addCase(deleteDocument.rejected, (state, action) => {
        state.error = action.payload || "Failed";
      })
      .addCase(linkDocument.rejected, (state, action) => {
        state.error = action.payload || "Failed";
      })
      .addCase(fetchIntegrations.pending, (state) => {
        state.integrationsLoading = true;
      })
      .addCase(fetchIntegrations.fulfilled, (state, action) => {
        state.integrationsLoading = false;
        state.integrations = action.payload;
      })
      .addCase(fetchIntegrations.rejected, (state) => {
        state.integrationsLoading = false;
      });
  },
});

export const { clearDocumentsError, setDocumentsFilters } =
  documentsSlice.actions;
export default documentsSlice.reducer;
