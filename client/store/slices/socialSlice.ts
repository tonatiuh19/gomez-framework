import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { api, formatAxiosError } from "@/lib/api";
import type {
  SocialAccount,
  SocialAccountsResponse,
  SocialConnectUrlResponse,
  SocialCreateWorkspaceRequest,
  SocialMediaItem,
  SocialMediaTokenResponse,
  SocialPost,
  SocialPostResponse,
  SocialPostsResponse,
  SocialStatusResponse,
  SocialUpdateWorkspaceRequest,
  SocialUpsertPostRequest,
  SocialWorkspace,
  SocialWorkspacesResponse,
} from "@shared/api";

interface SocialState {
  status: SocialStatusResponse | null;
  workspaces: SocialWorkspace[];
  activeWorkspaceId: string | null;
  accounts: SocialAccount[];
  posts: SocialPost[];
  loading: boolean;
  saving: boolean;
  uploading: number;
  error: string | null;
}

const initialState: SocialState = {
  status: null,
  workspaces: [],
  activeWorkspaceId: null,
  accounts: [],
  posts: [],
  loading: false,
  saving: false,
  uploading: 0,
  error: null,
};

type Rej = { rejectValue: string };

export const fetchSocialStatus = createAsyncThunk<SocialStatusResponse, void, Rej>("social/status", async (_, { rejectWithValue }) => {
  try {
    return (await api.get<SocialStatusResponse>("/admin/social/status")).data;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not load social settings"));
  }
});

export const fetchSocialWorkspaces = createAsyncThunk<SocialWorkspace[], void, Rej>("social/workspaces", async (_, { rejectWithValue }) => {
  try {
    return (await api.get<SocialWorkspacesResponse>("/admin/social/workspaces")).data.workspaces;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not load workspaces"));
  }
});

export const createSocialWorkspace = createAsyncThunk<SocialWorkspace, SocialCreateWorkspaceRequest, Rej>(
  "social/createWorkspace",
  async (body, { rejectWithValue }) => {
    try {
      return (await api.post<SocialWorkspace>("/admin/social/workspaces", body)).data;
    } catch (e) {
      return rejectWithValue(formatAxiosError(e, "Could not create the workspace"));
    }
  },
);

export const updateSocialWorkspace = createAsyncThunk<
  { id: string; changes: SocialUpdateWorkspaceRequest },
  { id: string; changes: SocialUpdateWorkspaceRequest },
  Rej
>("social/updateWorkspace", async ({ id, changes }, { rejectWithValue }) => {
  try {
    await api.patch(`/admin/social/workspaces/${id}`, changes);
    return { id, changes };
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not update the workspace"));
  }
});

export const fetchSocialAccounts = createAsyncThunk<SocialAccount[], string, Rej>("social/accounts", async (ws, { rejectWithValue }) => {
  try {
    return (await api.get<SocialAccountsResponse>(`/admin/social/workspaces/${ws}/accounts`)).data.accounts;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not load accounts"));
  }
});

export const disconnectSocialAccount = createAsyncThunk<string, { ws: string; accountId: string }, Rej>(
  "social/disconnect",
  async ({ ws, accountId }, { rejectWithValue }) => {
    try {
      await api.delete(`/admin/social/workspaces/${ws}/accounts/${accountId}`);
      return accountId;
    } catch (e) {
      return rejectWithValue(formatAxiosError(e, "Could not disconnect the account"));
    }
  },
);

/** Gets the Facebook Login URL; the page then navigates the browser to it. */
export const fetchMetaConnectUrl = createAsyncThunk<string, string, Rej>("social/connectUrl", async (ws, { rejectWithValue }) => {
  try {
    return (await api.get<SocialConnectUrlResponse>(`/admin/social/workspaces/${ws}/meta/connect-url`)).data.url;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not start the Meta connection"));
  }
});

export const fetchSocialPosts = createAsyncThunk<SocialPost[], string, Rej>("social/posts", async (ws, { rejectWithValue }) => {
  try {
    return (await api.get<SocialPostsResponse>(`/admin/social/workspaces/${ws}/posts`)).data.posts;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not load posts"));
  }
});

/** Uploads a file straight from the browser to Vercel Blob with a server-issued client token. */
export const uploadSocialMedia = createAsyncThunk<SocialMediaItem, { ws: string; file: File }, Rej>(
  "social/upload",
  async ({ ws, file }, { rejectWithValue }) => {
    try {
      const { data } = await api.post<SocialMediaTokenResponse>(`/admin/social/workspaces/${ws}/media/token`, {
        filename: file.name,
        contentType: file.type,
        size: file.size,
      });
      const { put } = await import("@vercel/blob/client");
      const blob = await put(data.pathname, file, {
        access: "public",
        token: data.token,
        contentType: file.type,
        multipart: file.size > 20 * 1024 * 1024,
      });
      return { kind: data.kind, url: blob.url, mimeType: file.type };
    } catch (e) {
      return rejectWithValue(formatAxiosError(e, "Upload failed"));
    }
  },
);

export const saveSocialPost = createAsyncThunk<SocialPost, { ws: string; postId?: string; body: SocialUpsertPostRequest }, Rej>(
  "social/savePost",
  async ({ ws, postId, body }, { rejectWithValue }) => {
    try {
      const url = `/admin/social/workspaces/${ws}/posts${postId ? `/${postId}` : ""}`;
      const { data } = postId ? await api.put<SocialPostResponse>(url, body) : await api.post<SocialPostResponse>(url, body);
      return data.post;
    } catch (e) {
      return rejectWithValue(formatAxiosError(e, "Could not save the post"));
    }
  },
);

export const socialPostAction = createAsyncThunk<
  SocialPost,
  { ws: string; postId: string; action: "approve" | "reject" | "retry" },
  Rej
>("social/postAction", async ({ ws, postId, action }, { rejectWithValue }) => {
  try {
    return (await api.post<SocialPostResponse>(`/admin/social/workspaces/${ws}/posts/${postId}/${action}`)).data.post;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not update the post"));
  }
});

export const deleteSocialPost = createAsyncThunk<{ postId: string; archived: boolean }, { ws: string; postId: string }, Rej>(
  "social/deletePost",
  async ({ ws, postId }, { rejectWithValue }) => {
    try {
      const { data } = await api.delete<{ ok: boolean; archived?: boolean }>(`/admin/social/workspaces/${ws}/posts/${postId}`);
      return { postId, archived: !!data.archived };
    } catch (e) {
      return rejectWithValue(formatAxiosError(e, "Could not delete the post"));
    }
  },
);

function upsertPost(list: SocialPost[], post: SocialPost): SocialPost[] {
  const i = list.findIndex((p) => p.id === post.id);
  if (i === -1) return [post, ...list];
  const next = list.slice();
  next[i] = post;
  return next;
}

const socialSlice = createSlice({
  name: "social",
  initialState,
  reducers: {
    setActiveWorkspace(state, action: { payload: string | null }) {
      state.activeWorkspaceId = action.payload;
      state.accounts = [];
      state.posts = [];
    },
    clearSocialError(state) {
      state.error = null;
    },
  },
  extraReducers: (b) => {
    const fail = (state: SocialState, action: { payload?: string; error: { message?: string } }) => {
      state.loading = false;
      state.saving = false;
      state.error = action.payload || action.error.message || "Something went wrong";
    };
    b.addCase(fetchSocialStatus.fulfilled, (s, a) => {
      s.status = a.payload;
    })
      .addCase(fetchSocialWorkspaces.pending, (s) => {
        s.loading = true;
      })
      .addCase(fetchSocialWorkspaces.fulfilled, (s, a) => {
        s.loading = false;
        s.workspaces = a.payload;
        if (!s.activeWorkspaceId || !a.payload.some((w) => w.id === s.activeWorkspaceId)) {
          s.activeWorkspaceId = a.payload[0]?.id ?? null;
        }
      })
      .addCase(fetchSocialWorkspaces.rejected, fail)
      .addCase(createSocialWorkspace.pending, (s) => {
        s.saving = true;
      })
      .addCase(createSocialWorkspace.fulfilled, (s, a) => {
        s.saving = false;
        s.workspaces = [...s.workspaces, a.payload].sort((x, y) => x.name.localeCompare(y.name));
        s.activeWorkspaceId = a.payload.id;
        s.accounts = [];
        s.posts = [];
      })
      .addCase(createSocialWorkspace.rejected, fail)
      .addCase(updateSocialWorkspace.fulfilled, (s, a) => {
        const w = s.workspaces.find((x) => x.id === a.payload.id);
        if (w) Object.assign(w, a.payload.changes);
      })
      .addCase(updateSocialWorkspace.rejected, fail)
      .addCase(fetchSocialAccounts.fulfilled, (s, a) => {
        s.accounts = a.payload;
      })
      .addCase(fetchSocialAccounts.rejected, fail)
      .addCase(disconnectSocialAccount.fulfilled, (s, a) => {
        s.accounts = s.accounts.filter((x) => x.id !== a.payload);
      })
      .addCase(disconnectSocialAccount.rejected, fail)
      .addCase(fetchMetaConnectUrl.rejected, fail)
      .addCase(fetchSocialPosts.pending, (s) => {
        s.loading = true;
      })
      .addCase(fetchSocialPosts.fulfilled, (s, a) => {
        s.loading = false;
        s.posts = a.payload;
      })
      .addCase(fetchSocialPosts.rejected, fail)
      .addCase(uploadSocialMedia.pending, (s) => {
        s.uploading += 1;
      })
      .addCase(uploadSocialMedia.fulfilled, (s) => {
        s.uploading = Math.max(0, s.uploading - 1);
      })
      .addCase(uploadSocialMedia.rejected, (s, a) => {
        s.uploading = Math.max(0, s.uploading - 1);
        s.error = a.payload || "Upload failed";
      })
      .addCase(saveSocialPost.pending, (s) => {
        s.saving = true;
        s.error = null;
      })
      .addCase(saveSocialPost.fulfilled, (s, a) => {
        s.saving = false;
        s.posts = upsertPost(s.posts, a.payload);
      })
      .addCase(saveSocialPost.rejected, fail)
      .addCase(socialPostAction.pending, (s) => {
        s.saving = true;
      })
      .addCase(socialPostAction.fulfilled, (s, a) => {
        s.saving = false;
        s.posts = upsertPost(s.posts, a.payload);
      })
      .addCase(socialPostAction.rejected, fail)
      .addCase(deleteSocialPost.fulfilled, (s, a) => {
        if (!a.payload.archived) s.posts = s.posts.filter((p) => p.id !== a.payload.postId);
      })
      .addCase(deleteSocialPost.rejected, fail);
  },
});

export const { setActiveWorkspace, clearSocialError } = socialSlice.actions;
export default socialSlice.reducer;
