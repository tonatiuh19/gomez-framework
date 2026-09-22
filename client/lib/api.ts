import axios, { type AxiosError } from "axios";

/**
 * Shared axios instance.
 * Cookie sessions: withCredentials so HttpOnly admin cookies are sent.
 */
export const api = axios.create({
  baseURL: "/api",
  withCredentials: true,
  headers: { "Content-Type": "application/json" },
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err?.response?.status === 401 && typeof window !== "undefined") {
      const path = window.location.pathname;
      if (path.startsWith("/admin") && !path.startsWith("/admin/login")) {
        window.location.href = "/admin/login";
      }
    }
    return Promise.reject(err);
  },
);

/** Friendly message from an Axios failure (never raw stack traces). */
export function formatAxiosError(
  error: unknown,
  fallback = "Something went wrong",
): string {
  if (axios.isAxiosError(error)) {
    const ax = error as AxiosError<{ error?: string; message?: string }>;
    const data = ax.response?.data;
    if (data && typeof data === "object") {
      if (typeof data.error === "string" && data.error.trim()) return data.error;
      if (typeof data.message === "string" && data.message.trim())
        return data.message;
    }
    if (ax.message) return ax.message;
  }
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

/** Normalize API/axios errors to a user-visible string. */
export function formatApiError(
  err: unknown,
  fallback = "Something went wrong",
): string {
  if (err == null) return fallback;
  if (typeof err === "string") return err || fallback;
  if (typeof err === "object") {
    const o = err as Record<string, unknown>;
    if (typeof o.error === "string") return o.error;
    if (typeof o.message === "string" && o.message.trim()) return o.message;
  }
  return fallback;
}

export default api;
