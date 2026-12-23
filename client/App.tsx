import "./i18n";
import "./global.css";

import { Toaster } from "@/components/ui/toaster";
import { createRoot } from "react-dom/client";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { HelmetProvider } from "react-helmet-async";
import { Provider } from "react-redux";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { store } from "./store";
import { RequireAdmin, GuestAdminOnly } from "@/components/guards";
import AdminLayout from "@/components/layouts/AdminLayout";
import Index from "./pages/Index";
import GetStarted from "./pages/GetStarted";
import NotFound from "./pages/NotFound";
import AdminLogin from "./pages/auth/AdminLogin";
import AdminDashboard from "./pages/admin/Dashboard";
import AdminTasks from "./pages/admin/Tasks";
import AdminCalendar from "./pages/admin/Calendar";
import AdminDocuments from "./pages/admin/Documents";
import AdminReminderFlows from "./pages/admin/ReminderFlows";
import AdminTeam from "./pages/admin/Team";
import AdminHub from "./pages/admin/Hub";
import AdminSocial from "./pages/admin/Social";
import AdminMcpConsent from "./pages/admin/McpConsent";
import AdminContacts from "./pages/admin/Contacts";
import AdminConversations from "./pages/admin/Conversations";

const queryClient = new QueryClient();

const App = () => (
  <Provider store={store}>
    <HelmetProvider>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <Toaster />
          <Sonner />
          <BrowserRouter>
            <Routes>
              <Route path="/" element={<Index />} />
              <Route path="/get-started" element={<GetStarted />} />

              <Route
                path="/admin/login"
                element={
                  <GuestAdminOnly>
                    <AdminLogin />
                  </GuestAdminOnly>
                }
              />

              <Route
                path="/admin"
                element={
                  <RequireAdmin>
                    <AdminLayout />
                  </RequireAdmin>
                }
              >
                <Route index element={<AdminDashboard />} />
                <Route path="tasks" element={<AdminTasks />} />
                <Route path="calendar" element={<AdminCalendar />} />
                <Route path="documents" element={<AdminDocuments />} />
                <Route
                  path="reminder-flows"
                  element={<AdminReminderFlows />}
                />
                <Route path="team" element={<AdminTeam />} />
                <Route path="contacts" element={<AdminContacts />} />
                <Route path="conversations" element={<AdminConversations />} />
                <Route path="mcp-consent" element={<AdminMcpConsent />} />
                <Route path="hub" element={<AdminHub />} />
                <Route path="social" element={<AdminSocial />} />
              </Route>

              {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
              <Route path="*" element={<NotFound />} />
            </Routes>
          </BrowserRouter>
        </TooltipProvider>
      </QueryClientProvider>
    </HelmetProvider>
  </Provider>
);

createRoot(document.getElementById("root")!).render(<App />);
