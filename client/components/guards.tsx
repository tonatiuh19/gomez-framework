import { type ReactNode, useEffect } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { fetchMe } from "@/store/slices/adminAuthSlice";

function AuthSpinner() {
  return (
    <div className="flex h-[100dvh] items-center justify-center bg-navy">
      <div className="h-7 w-7 animate-spin rounded-full border-2 border-gold/30 border-t-gold" />
    </div>
  );
}

/**
 * Protect admin routes — redirect unauthenticated visitors to /admin/login.
 * Relies on cookie session via GET /auth/admin/me.
 */
export function RequireAdmin({ children }: { children: ReactNode }) {
  const dispatch = useAppDispatch();
  const { user, sessionChecked, loading } = useAppSelector((s) => s.adminAuth);
  const location = useLocation();

  useEffect(() => {
    if (!sessionChecked) {
      void dispatch(fetchMe());
    }
  }, [sessionChecked, dispatch]);

  if (!sessionChecked || loading) {
    return <AuthSpinner />;
  }

  if (!user) {
    return <Navigate to="/admin/login" state={{ from: location }} replace />;
  }

  return <>{children}</>;
}

/**
 * Guest-only for /admin/login — if already authenticated, go to /admin.
 */
export function GuestAdminOnly({ children }: { children: ReactNode }) {
  const dispatch = useAppDispatch();
  const { user, sessionChecked, loading } = useAppSelector((s) => s.adminAuth);

  useEffect(() => {
    if (!sessionChecked) {
      void dispatch(fetchMe());
    }
  }, [sessionChecked, dispatch]);

  if (!sessionChecked || loading) {
    return <AuthSpinner />;
  }

  if (user) {
    return <Navigate to="/admin" replace />;
  }

  return <>{children}</>;
}
