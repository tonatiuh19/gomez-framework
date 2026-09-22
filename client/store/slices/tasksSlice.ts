import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import type {
  CrmTaskDetail,
  CrmTaskListItem,
  CrmTaskListResponse,
  CrmTaskPriority,
  CrmWorkflow,
  CrmWorkflowsResponse,
} from "@shared/api";
import { api, formatAxiosError } from "@/lib/api";

export type TasksView = "board" | "list";

export interface TasksListParams {
  page?: number;
  limit?: number;
  q?: string;
  statusKey?: string;
  assigneeAdminId?: number | null;
  view?: TasksView;
}

export interface CreateTaskPayload {
  title: string;
  description?: string;
  priority?: CrmTaskPriority;
  assigneeAdminId?: number | null;
  dueAt?: string | null;
  startAt?: string | null;
  statusId?: number;
  watcherAdminIds?: number[];
}

export interface PatchTaskPayload {
  publicId: string;
  expectedVersion: number;
  title?: string;
  description?: string | null;
  extraNotes?: string | null;
  priority?: CrmTaskPriority;
  assigneeAdminId?: number | null;
  dueAt?: string | null;
  startAt?: string | null;
  watcherAdminIds?: number[];
  estimateMinutes?: number | null;
}

interface TasksState {
  workflows: CrmWorkflow[];
  tasks: CrmTaskListItem[];
  page: number;
  limit: number;
  total: number;
  filters: TasksListParams;
  selectedTask: CrmTaskDetail | null;
  workflowsLoading: boolean;
  listLoading: boolean;
  detailLoading: boolean;
  mutating: boolean;
  error: string | null;
}

const initialState: TasksState = {
  workflows: [],
  tasks: [],
  page: 1,
  limit: 50,
  total: 0,
  filters: { view: "board", page: 1, limit: 50 },
  selectedTask: null,
  workflowsLoading: false,
  listLoading: false,
  detailLoading: false,
  mutating: false,
  error: null,
};

export const fetchWorkflows = createAsyncThunk<
  CrmWorkflowsResponse,
  void,
  { rejectValue: string }
>("tasks/fetchWorkflows", async (_, { rejectWithValue }) => {
  try {
    const { data } = await api.get<CrmWorkflowsResponse>("/admin/workflows");
    return data;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not load workflows"));
  }
});

export const fetchTasks = createAsyncThunk<
  CrmTaskListResponse,
  TasksListParams | undefined,
  { rejectValue: string }
>("tasks/fetchTasks", async (params, { rejectWithValue }) => {
  try {
    const { data } = await api.get<CrmTaskListResponse>("/admin/tasks", {
      params: {
        page: params?.page ?? 1,
        limit: params?.limit ?? 50,
        q: params?.q || undefined,
        statusKey: params?.statusKey || undefined,
        assigneeAdminId: params?.assigneeAdminId ?? undefined,
        view: params?.view ?? "list",
      },
    });
    return data;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not load tasks"));
  }
});

export const fetchTaskDetail = createAsyncThunk<
  CrmTaskDetail,
  string,
  { rejectValue: string }
>("tasks/fetchTaskDetail", async (publicId, { rejectWithValue }) => {
  try {
    const { data } = await api.get<{ task: CrmTaskDetail }>(
      `/admin/tasks/${publicId}`,
    );
    return data.task;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not load task"));
  }
});

export const createTask = createAsyncThunk<
  CrmTaskDetail,
  CreateTaskPayload,
  { rejectValue: string }
>("tasks/createTask", async (body, { rejectWithValue }) => {
  try {
    const { data } = await api.post<{ task: CrmTaskDetail }>(
      "/admin/tasks",
      body,
    );
    return data.task;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not create task"));
  }
});

export const patchTask = createAsyncThunk<
  CrmTaskDetail,
  PatchTaskPayload,
  { rejectValue: string }
>("tasks/patchTask", async ({ publicId, ...body }, { rejectWithValue }) => {
  try {
    const { data } = await api.patch<{ task: CrmTaskDetail }>(
      `/admin/tasks/${publicId}`,
      body,
    );
    return data.task;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not update task"));
  }
});

export const changeTaskStatus = createAsyncThunk<
  CrmTaskDetail,
  { publicId: string; statusId: number },
  { rejectValue: string }
>(
  "tasks/changeTaskStatus",
  async ({ publicId, statusId }, { rejectWithValue }) => {
    try {
      const { data } = await api.post<{ task: CrmTaskDetail }>(
        `/admin/tasks/${publicId}/status`,
        { statusId },
      );
      return data.task;
    } catch (e) {
      return rejectWithValue(formatAxiosError(e, "Could not change status"));
    }
  },
);

export const setTaskWatchers = createAsyncThunk<
  CrmTaskDetail,
  { publicId: string; adminIds: number[] },
  { rejectValue: string }
>(
  "tasks/setTaskWatchers",
  async ({ publicId, adminIds }, { rejectWithValue }) => {
    try {
      const { data } = await api.put<{ task: CrmTaskDetail }>(
        `/admin/tasks/${publicId}/watchers`,
        { adminIds },
      );
      return data.task;
    } catch (e) {
      return rejectWithValue(formatAxiosError(e, "Could not update watchers"));
    }
  },
);

export const addTaskComment = createAsyncThunk<
  CrmTaskDetail,
  { publicId: string; body: string },
  { rejectValue: string }
>("tasks/addTaskComment", async ({ publicId, body }, { rejectWithValue }) => {
  try {
    const { data } = await api.post<{ task: CrmTaskDetail }>(
      `/admin/tasks/${publicId}/comments`,
      { body },
    );
    return data.task;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not add comment"));
  }
});

export const addChecklistItem = createAsyncThunk<
  CrmTaskDetail,
  { publicId: string; title: string; required?: boolean },
  { rejectValue: string }
>(
  "tasks/addChecklistItem",
  async ({ publicId, title, required }, { rejectWithValue }) => {
    try {
      await api.post(`/admin/tasks/${publicId}/checklist`, { title, required });
      const { data } = await api.get<{ task: CrmTaskDetail }>(
        `/admin/tasks/${publicId}`,
      );
      return data.task;
    } catch (e) {
      return rejectWithValue(
        formatAxiosError(e, "Could not add checklist item"),
      );
    }
  },
);

export const toggleChecklistItem = createAsyncThunk<
  CrmTaskDetail,
  { publicId: string; itemId: number; isDone: boolean },
  { rejectValue: string }
>(
  "tasks/toggleChecklistItem",
  async ({ publicId, itemId, isDone }, { rejectWithValue }) => {
    try {
      await api.patch(`/admin/tasks/${publicId}/checklist/${itemId}`, {
        isDone,
      });
      const { data } = await api.get<{ task: CrmTaskDetail }>(
        `/admin/tasks/${publicId}`,
      );
      return data.task;
    } catch (e) {
      return rejectWithValue(
        formatAxiosError(e, "Could not update checklist item"),
      );
    }
  },
);

export const addTimeEntry = createAsyncThunk<
  CrmTaskDetail,
  {
    publicId: string;
    minutes: number;
    note?: string;
    workedOn?: string;
  },
  { rejectValue: string }
>(
  "tasks/addTimeEntry",
  async ({ publicId, minutes, note, workedOn }, { rejectWithValue }) => {
    try {
      await api.post(`/admin/tasks/${publicId}/time`, {
        minutes,
        note,
        workedOn,
      });
      const { data } = await api.get<{ task: CrmTaskDetail }>(
        `/admin/tasks/${publicId}`,
      );
      return data.task;
    } catch (e) {
      return rejectWithValue(formatAxiosError(e, "Could not log time"));
    }
  },
);

export const addDependency = createAsyncThunk<
  CrmTaskDetail,
  {
    publicId: string;
    dependsOnTaskId: number;
    depType: "blocks" | "blocked_by" | "relates";
  },
  { rejectValue: string }
>(
  "tasks/addDependency",
  async ({ publicId, dependsOnTaskId, depType }, { rejectWithValue }) => {
    try {
      await api.post(`/admin/tasks/${publicId}/dependencies`, {
        dependsOnTaskId,
        depType,
      });
      const { data } = await api.get<{ task: CrmTaskDetail }>(
        `/admin/tasks/${publicId}`,
      );
      return data.task;
    } catch (e) {
      return rejectWithValue(formatAxiosError(e, "Could not add dependency"));
    }
  },
);

export const deleteTask = createAsyncThunk<
  string,
  string,
  { rejectValue: string }
>("tasks/deleteTask", async (publicId, { rejectWithValue }) => {
  try {
    await api.delete(`/admin/tasks/${publicId}`);
    return publicId;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not delete task"));
  }
});

function upsertListItem(tasks: CrmTaskListItem[], detail: CrmTaskDetail) {
  const item: CrmTaskListItem = {
    id: detail.id,
    publicId: detail.publicId,
    taskKey: detail.taskKey,
    title: detail.title,
    priority: detail.priority,
    statusId: detail.statusId,
    statusKey: detail.statusKey,
    statusName: detail.statusName,
    statusColor: detail.statusColor,
    assigneeAdminId: detail.assigneeAdminId,
    assigneeName: detail.assigneeName,
    dueAt: detail.dueAt,
    startAt: detail.startAt,
    updatedAt: detail.updatedAt,
  };
  const idx = tasks.findIndex((t) => t.publicId === item.publicId);
  if (idx >= 0) tasks[idx] = item;
  else tasks.unshift(item);
}

const tasksSlice = createSlice({
  name: "tasks",
  initialState,
  reducers: {
    clearTasksError(state) {
      state.error = null;
    },
    clearSelectedTask(state) {
      state.selectedTask = null;
    },
    setTasksFilters(state, action: { payload: TasksListParams }) {
      state.filters = { ...state.filters, ...action.payload };
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchWorkflows.pending, (state) => {
        state.workflowsLoading = true;
        state.error = null;
      })
      .addCase(fetchWorkflows.fulfilled, (state, action) => {
        state.workflowsLoading = false;
        state.workflows = action.payload.workflows ?? [];
      })
      .addCase(fetchWorkflows.rejected, (state, action) => {
        state.workflowsLoading = false;
        state.error = action.payload || "Failed";
      })
      .addCase(fetchTasks.pending, (state) => {
        state.listLoading = true;
        state.error = null;
      })
      .addCase(fetchTasks.fulfilled, (state, action) => {
        state.listLoading = false;
        state.tasks = action.payload.tasks ?? [];
        state.page = action.payload.page;
        state.limit = action.payload.limit;
        state.total = action.payload.total;
      })
      .addCase(fetchTasks.rejected, (state, action) => {
        state.listLoading = false;
        state.error = action.payload || "Failed";
      })
      .addCase(fetchTaskDetail.pending, (state) => {
        state.detailLoading = true;
        state.error = null;
      })
      .addCase(fetchTaskDetail.fulfilled, (state, action) => {
        state.detailLoading = false;
        state.selectedTask = action.payload;
      })
      .addCase(fetchTaskDetail.rejected, (state, action) => {
        state.detailLoading = false;
        state.error = action.payload || "Failed";
      })
      .addCase(createTask.pending, (state) => {
        state.mutating = true;
        state.error = null;
      })
      .addCase(createTask.fulfilled, (state, action) => {
        state.mutating = false;
        state.selectedTask = action.payload;
        upsertListItem(state.tasks, action.payload);
        state.total += 1;
      })
      .addCase(createTask.rejected, (state, action) => {
        state.mutating = false;
        state.error = action.payload || "Failed";
      })
      .addCase(patchTask.pending, (state) => {
        state.mutating = true;
        state.error = null;
      })
      .addCase(patchTask.fulfilled, (state, action) => {
        state.mutating = false;
        state.selectedTask = action.payload;
        upsertListItem(state.tasks, action.payload);
      })
      .addCase(patchTask.rejected, (state, action) => {
        state.mutating = false;
        state.error = action.payload || "Failed";
      })
      .addCase(setTaskWatchers.pending, (state) => {
        state.mutating = true;
        state.error = null;
      })
      .addCase(setTaskWatchers.fulfilled, (state, action) => {
        state.mutating = false;
        state.selectedTask = action.payload;
      })
      .addCase(setTaskWatchers.rejected, (state, action) => {
        state.mutating = false;
        state.error = action.payload || "Failed";
      })
      .addCase(changeTaskStatus.pending, (state) => {
        state.mutating = true;
        state.error = null;
      })
      .addCase(changeTaskStatus.fulfilled, (state, action) => {
        state.mutating = false;
        state.selectedTask = action.payload;
        upsertListItem(state.tasks, action.payload);
      })
      .addCase(changeTaskStatus.rejected, (state, action) => {
        state.mutating = false;
        state.error = action.payload || "Failed";
      })
      .addCase(addTaskComment.fulfilled, (state, action) => {
        state.selectedTask = action.payload;
      })
      .addCase(addTaskComment.rejected, (state, action) => {
        state.error = action.payload || "Failed";
      })
      .addCase(addChecklistItem.fulfilled, (state, action) => {
        state.selectedTask = action.payload;
      })
      .addCase(addChecklistItem.rejected, (state, action) => {
        state.error = action.payload || "Failed";
      })
      .addCase(toggleChecklistItem.fulfilled, (state, action) => {
        state.selectedTask = action.payload;
      })
      .addCase(toggleChecklistItem.rejected, (state, action) => {
        state.error = action.payload || "Failed";
      })
      .addCase(addTimeEntry.fulfilled, (state, action) => {
        state.selectedTask = action.payload;
      })
      .addCase(addTimeEntry.rejected, (state, action) => {
        state.error = action.payload || "Failed";
      })
      .addCase(addDependency.fulfilled, (state, action) => {
        state.selectedTask = action.payload;
      })
      .addCase(addDependency.rejected, (state, action) => {
        state.error = action.payload || "Failed";
      })
      .addCase(deleteTask.fulfilled, (state, action) => {
        state.tasks = state.tasks.filter((t) => t.publicId !== action.payload);
        if (state.selectedTask?.publicId === action.payload) {
          state.selectedTask = null;
        }
        state.total = Math.max(0, state.total - 1);
      })
      .addCase(deleteTask.rejected, (state, action) => {
        state.error = action.payload || "Failed";
      });
  },
});

export const { clearTasksError, clearSelectedTask, setTasksFilters } =
  tasksSlice.actions;
export default tasksSlice.reducer;
