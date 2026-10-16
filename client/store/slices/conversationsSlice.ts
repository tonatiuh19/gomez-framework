import { createAsyncThunk, createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type {
  ConversationChannel,
  ConversationHubItem,
  ConversationHubKind,
  ConversationMessage,
  ConversationSendResponse,
  ConversationTemplate,
  ConversationTimelineResponse,
  ConversationsAccessResponse,
  ConversationsListResponse,
} from "@shared/api";
import { api, formatAxiosError } from "@/lib/api";

interface ConversationsState {
  access: ConversationsAccessResponse | null;
  hub: ConversationHubItem[];
  hubPagination: ConversationsListResponse["pagination"] | null;
  hubLoading: boolean;
  timeline: ConversationMessage[];
  timelineContact: ConversationHubItem | null;
  timelineKind: ConversationHubKind | null;
  timelineLoading: boolean;
  templates: ConversationTemplate[];
  templatesLoading: boolean;
  sending: boolean;
  uploading: boolean;
  mutating: boolean;
  error: string | null;
  selectedKey: string | null;
}

const initialState: ConversationsState = {
  access: null,
  hub: [],
  hubPagination: null,
  hubLoading: false,
  timeline: [],
  timelineContact: null,
  timelineKind: null,
  timelineLoading: false,
  templates: [],
  templatesLoading: false,
  sending: false,
  uploading: false,
  mutating: false,
  error: null,
  selectedKey: null,
};

export function hubSelectionKey(kind: ConversationHubKind, id: number): string {
  return `${kind}:${id}`;
}

export const fetchAccess = createAsyncThunk<
  ConversationsAccessResponse,
  void,
  { rejectValue: string }
>("conversations/fetchAccess", async (_, { rejectWithValue }) => {
  try {
    const { data } = await api.get<ConversationsAccessResponse>(
      "/admin/conversations/access",
    );
    return data;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not load access"));
  }
});

export const fetchHub = createAsyncThunk<
  ConversationsListResponse,
  { view?: string; q?: string; page?: number; limit?: number },
  { rejectValue: string }
>("conversations/fetchHub", async (params, { rejectWithValue }) => {
  try {
    const { data } = await api.get<ConversationsListResponse>(
      "/admin/conversations",
      { params },
    );
    return data;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not load conversations"));
  }
});

export const fetchTimeline = createAsyncThunk<
  ConversationTimelineResponse,
  { kind: ConversationHubKind; id: number },
  { rejectValue: string }
>("conversations/fetchTimeline", async ({ kind, id }, { rejectWithValue }) => {
  try {
    const { data } = await api.get<ConversationTimelineResponse>(
      `/admin/conversations/contact/${kind}/${id}/timeline`,
    );
    return data;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not load timeline"));
  }
});

export interface SendMessagePayload {
  kind: ConversationHubKind;
  id: number;
  channel: ConversationChannel;
  body?: string;
  templateName?: string;
  templateLanguage?: string;
  mediaUrl?: string;
  mediaContentType?: string;
  mediaFilename?: string;
  mediaType?: "image" | "document" | "audio" | "video";
}

export const sendMessage = createAsyncThunk<
  ConversationSendResponse,
  SendMessagePayload,
  { rejectValue: string }
>("conversations/sendMessage", async (body, { rejectWithValue }) => {
  try {
    const { data } = await api.post<ConversationSendResponse>(
      "/admin/conversations/send",
      body,
    );
    return data;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not send message"));
  }
});

export const startConversation = createAsyncThunk<
  { kind: ConversationHubKind; contact: ConversationHubItem },
  { phone: string; channel?: ConversationChannel; displayName?: string },
  { rejectValue: string }
>("conversations/startConversation", async (body, { rejectWithValue }) => {
  try {
    const { data } = await api.post<{
      kind: ConversationHubKind;
      contact: ConversationHubItem;
    }>("/admin/conversations/start", body);
    return data;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not start conversation"));
  }
});

export const fetchTemplates = createAsyncThunk<
  ConversationTemplate[],
  { activeOnly?: boolean } | void,
  { rejectValue: string }
>("conversations/fetchTemplates", async (arg, { rejectWithValue }) => {
  try {
    const activeOnly = arg && "activeOnly" in arg ? arg.activeOnly : true;
    const { data } = await api.get<{ templates: ConversationTemplate[] }>(
      "/admin/conversation-templates",
      { params: activeOnly ? { active: "1" } : undefined },
    );
    return data.templates ?? [];
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not load templates"));
  }
});

export const uploadMedia = createAsyncThunk<
  { url: string; contentType: string; filename: string },
  File,
  { rejectValue: string }
>("conversations/uploadMedia", async (file, { rejectWithValue }) => {
  try {
    const form = new FormData();
    form.append("file", file);
    const { data } = await api.post<{
      url: string;
      contentType: string;
      filename: string;
    }>("/admin/conversations/media/upload", form, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return data;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not upload file"));
  }
});

export const linkUnknown = createAsyncThunk<
  ConversationHubItem,
  { unknownId: number; contactId: number },
  { rejectValue: string }
>("conversations/linkUnknown", async ({ unknownId, contactId }, { rejectWithValue }) => {
  try {
    const { data } = await api.post<{ ok: boolean; contact: ConversationHubItem }>(
      `/admin/conversations/unknown/${unknownId}/link`,
      { contactId },
    );
    return data.contact;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not link contact"));
  }
});

export const dismissUnknown = createAsyncThunk<
  number,
  number,
  { rejectValue: string }
>("conversations/dismissUnknown", async (unknownId, { rejectWithValue }) => {
  try {
    await api.post(`/admin/conversations/unknown/${unknownId}/dismiss`);
    return unknownId;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not dismiss"));
  }
});

export const patchHub = createAsyncThunk<
  ConversationHubItem,
  {
    kind: ConversationHubKind;
    id: number;
    status?: ConversationHubItem["status"];
    assignedAdminId?: number | null;
  },
  { rejectValue: string }
>("conversations/patchHub", async ({ kind, id, ...body }, { rejectWithValue }) => {
  try {
    const { data } = await api.patch<{ contact: ConversationHubItem }>(
      `/admin/conversations/hub/${kind}/${id}`,
      body,
    );
    return data.contact;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not update conversation"));
  }
});

function upsertHubItem(state: ConversationsState, item: ConversationHubItem) {
  const key = hubSelectionKey(item.kind, item.contactId);
  const idx = state.hub.findIndex(
    (h) => hubSelectionKey(h.kind, h.contactId) === key,
  );
  if (idx >= 0) state.hub[idx] = item;
  else state.hub.unshift(item);
  state.hub.sort((a, b) => {
    const ta = a.lastMessageAt ? new Date(a.lastMessageAt).getTime() : 0;
    const tb = b.lastMessageAt ? new Date(b.lastMessageAt).getTime() : 0;
    return tb - ta;
  });
}

const conversationsSlice = createSlice({
  name: "conversations",
  initialState,
  reducers: {
    clearConversationsError(state) {
      state.error = null;
    },
    setSelectedConversation(
      state,
      action: PayloadAction<{ kind: ConversationHubKind; id: number } | null>,
    ) {
      if (!action.payload) {
        state.selectedKey = null;
        return;
      }
      state.selectedKey = hubSelectionKey(
        action.payload.kind,
        action.payload.id,
      );
    },
    applyRealtimeInbound(
      state,
      action: PayloadAction<{
        kind: ConversationHubKind;
        entityId: number;
        preview?: string;
      }>,
    ) {
      const { kind, entityId, preview } = action.payload;
      const key = hubSelectionKey(kind, entityId);
      const idx = state.hub.findIndex(
        (h) => hubSelectionKey(h.kind, h.contactId) === key,
      );
      const isSelected = state.selectedKey === key;
      if (idx >= 0) {
        const item = state.hub[idx];
        item.lastMessageAt = new Date().toISOString();
        if (preview) item.lastMessagePreview = preview;
        if (!isSelected) item.unreadCount = (item.unreadCount || 0) + 1;
      }
    },
    applyRealtimeMessage(
      state,
      action: PayloadAction<{
        kind: ConversationHubKind;
        entityId: number;
        messageId: number;
        conversationId: number;
        direction?: string;
        channel?: ConversationChannel;
      }>,
    ) {
      const { kind, entityId, messageId, conversationId, direction, channel } =
        action.payload;
      const key = hubSelectionKey(kind, entityId);
      const idx = state.hub.findIndex(
        (h) => hubSelectionKey(h.kind, h.contactId) === key,
      );
      if (idx >= 0) {
        state.hub[idx].lastMessageAt = new Date().toISOString();
      }
      if (state.selectedKey !== key) return;
      if (state.timeline.some((m) => m.id === messageId)) return;
      state.timeline.push({
        id: messageId,
        conversationId,
        direction: (direction as ConversationMessage["direction"]) || "outbound",
        channel: channel || "whatsapp",
        body: null,
        createdAt: new Date().toISOString(),
      });
    },
    applyRealtimeMessageStatus(
      state,
      action: PayloadAction<{ providerMessageId: string; status: string }>,
    ) {
      const { providerMessageId, status } = action.payload;
      for (const m of state.timeline) {
        if (m.providerMessageId === providerMessageId) {
          m.providerStatus = status;
        }
      }
    },
    applyRealtimeHubStatus(
      state,
      action: PayloadAction<{
        kind: ConversationHubKind;
        entityId?: number;
        unknownContactId?: number;
        linkedContactId?: number;
        dismissed?: boolean;
        status?: ConversationHubItem["status"];
      }>,
    ) {
      const p = action.payload;
      if (p.dismissed && p.unknownContactId != null) {
        state.hub = state.hub.filter(
          (h) =>
            !(
              h.kind === "unknown" &&
              h.contactId === Number(p.unknownContactId)
            ),
        );
        if (
          state.timelineKind === "unknown" &&
          state.timelineContact?.contactId === p.unknownContactId
        ) {
          state.timeline = [];
          state.timelineContact = null;
          state.selectedKey = null;
        }
        return;
      }
      if (p.linkedContactId != null && p.unknownContactId != null) {
        state.hub = state.hub.filter(
          (h) =>
            !(
              h.kind === "unknown" &&
              h.contactId === Number(p.unknownContactId)
            ),
        );
        return;
      }
      const entityId = p.entityId ?? p.unknownContactId;
      const kind = p.kind ?? (p.unknownContactId != null ? "unknown" : "contact");
      if (entityId == null || !kind) return;
      const key = hubSelectionKey(kind, Number(entityId));
      const idx = state.hub.findIndex(
        (h) => hubSelectionKey(h.kind, h.contactId) === key,
      );
      if (idx >= 0 && p.status) state.hub[idx].status = p.status;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchAccess.fulfilled, (state, action) => {
        state.access = action.payload;
      })
      .addCase(fetchHub.pending, (state) => {
        state.hubLoading = true;
        state.error = null;
      })
      .addCase(fetchHub.fulfilled, (state, action) => {
        state.hubLoading = false;
        state.hub = action.payload.contacts ?? [];
        state.hubPagination = action.payload.pagination;
      })
      .addCase(fetchHub.rejected, (state, action) => {
        state.hubLoading = false;
        state.error = action.payload || "Failed";
      })
      .addCase(fetchTimeline.pending, (state) => {
        state.timelineLoading = true;
        state.error = null;
      })
      .addCase(fetchTimeline.fulfilled, (state, action) => {
        state.timelineLoading = false;
        state.timeline = action.payload.messages ?? [];
        state.timelineContact = action.payload.contact;
        state.timelineKind = action.payload.kind;
        state.selectedKey = hubSelectionKey(
          action.payload.kind,
          action.payload.contact.contactId,
        );
        const key = state.selectedKey;
        const idx = state.hub.findIndex(
          (h) => hubSelectionKey(h.kind, h.contactId) === key,
        );
        if (idx >= 0) {
          state.hub[idx] = { ...state.hub[idx], ...action.payload.contact };
        }
      })
      .addCase(fetchTimeline.rejected, (state, action) => {
        state.timelineLoading = false;
        state.error = action.payload || "Failed";
      })
      .addCase(sendMessage.pending, (state) => {
        state.sending = true;
      })
      .addCase(sendMessage.fulfilled, (state) => {
        state.sending = false;
      })
      .addCase(sendMessage.rejected, (state, action) => {
        state.sending = false;
        state.error = action.payload || "Failed";
      })
      .addCase(startConversation.fulfilled, (state, action) => {
        upsertHubItem(state, action.payload.contact);
        state.selectedKey = hubSelectionKey(
          action.payload.kind,
          action.payload.contact.contactId,
        );
      })
      .addCase(fetchTemplates.pending, (state) => {
        state.templatesLoading = true;
      })
      .addCase(fetchTemplates.fulfilled, (state, action) => {
        state.templatesLoading = false;
        state.templates = action.payload;
      })
      .addCase(fetchTemplates.rejected, (state) => {
        state.templatesLoading = false;
      })
      .addCase(uploadMedia.pending, (state) => {
        state.uploading = true;
      })
      .addCase(uploadMedia.fulfilled, (state) => {
        state.uploading = false;
      })
      .addCase(uploadMedia.rejected, (state, action) => {
        state.uploading = false;
        state.error = action.payload || "Failed";
      })
      .addCase(linkUnknown.pending, (state) => {
        state.mutating = true;
      })
      .addCase(linkUnknown.fulfilled, (state, action) => {
        state.mutating = false;
        upsertHubItem(state, action.payload);
        state.selectedKey = hubSelectionKey("contact", action.payload.contactId);
      })
      .addCase(linkUnknown.rejected, (state, action) => {
        state.mutating = false;
        state.error = action.payload || "Failed";
      })
      .addCase(dismissUnknown.fulfilled, (state, action) => {
        state.mutating = false;
        state.hub = state.hub.filter(
          (h) => !(h.kind === "unknown" && h.contactId === action.payload),
        );
      })
      .addCase(patchHub.fulfilled, (state, action) => {
        state.mutating = false;
        upsertHubItem(state, action.payload);
        if (
          state.timelineContact &&
          hubSelectionKey(state.timelineKind!, state.timelineContact.contactId) ===
            hubSelectionKey(action.payload.kind, action.payload.contactId)
        ) {
          state.timelineContact = action.payload;
        }
      })
      .addCase(patchHub.pending, (state) => {
        state.mutating = true;
      })
      .addCase(patchHub.rejected, (state, action) => {
        state.mutating = false;
        state.error = action.payload || "Failed";
      });
  },
});

export const {
  clearConversationsError,
  setSelectedConversation,
  applyRealtimeInbound,
  applyRealtimeMessage,
  applyRealtimeMessageStatus,
  applyRealtimeHubStatus,
} = conversationsSlice.actions;

export default conversationsSlice.reducer;
