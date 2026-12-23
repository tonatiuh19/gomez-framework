import { configureStore } from "@reduxjs/toolkit";
import discoveryReducer from "./slices/discoverySlice";
import adminAuthReducer from "./slices/adminAuthSlice";
import teamReducer from "./slices/teamSlice";
import tasksReducer from "./slices/tasksSlice";
import calendarReducer from "./slices/calendarSlice";
import documentsReducer from "./slices/documentsSlice";
import reminderFlowsReducer from "./slices/reminderFlowsSlice";
import notificationsReducer from "./slices/notificationsSlice";
import mcpReducer from "./slices/mcpSlice";
import contactsReducer from "./slices/contactsSlice";
import conversationsReducer from "./slices/conversationsSlice";
import hubReducer from "./slices/hubSlice";
import socialReducer from "./slices/socialSlice";

export const store = configureStore({
  reducer: {
    discovery: discoveryReducer,
    adminAuth: adminAuthReducer,
    team: teamReducer,
    tasks: tasksReducer,
    calendar: calendarReducer,
    documents: documentsReducer,
    reminderFlows: reminderFlowsReducer,
    notifications: notificationsReducer,
    mcp: mcpReducer,
    contacts: contactsReducer,
    conversations: conversationsReducer,
    hub: hubReducer,
    social: socialReducer,
  },
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
