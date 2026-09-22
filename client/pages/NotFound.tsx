import { useLocation } from "react-router-dom";
import { useEffect } from "react";
import PageMeta from "@/components/PageMeta";

const NotFound = () => {
  const location = useLocation();

  useEffect(() => {
    console.error(
      "404 Error: User attempted to access non-existent route:",
      location.pathname,
    );
  }, [location.pathname]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-navy text-stone">
      <PageMeta
        title="Page not found"
        description="The page you requested does not exist on Gomez Framework."
        canonical={location.pathname}
        noIndex
      />
      <div className="text-center">
        <h1 className="mb-4 font-display text-4xl font-bold text-gold">404</h1>
        <p className="mb-4 text-xl text-stone/70">Oops! Page not found</p>
        <a
          href="/"
          className="text-sm font-bold uppercase tracking-[0.16em] text-gold underline underline-offset-4 hover:text-stone"
        >
          Return to Home
        </a>
      </div>
    </div>
  );
};

export default NotFound;
