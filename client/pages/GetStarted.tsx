import { useEffect, useState, type ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Formik, Form, Field } from "formik";
import * as Yup from "yup";
import confetti from "canvas-confetti";
import { Check, Loader2, Mail } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import PageMeta, {
  SITE_NAME,
  breadcrumbSchema,
  webPageSchema,
} from "@/components/PageMeta";
import DiscoveryWizard from "@/components/discovery/DiscoveryWizard";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  loadDiscovery,
  markHydrated,
  readStoredSession,
  requestResumeLink,
  resetDiscovery,
} from "@/store/slices/discoverySlice";

const PAGE_DESCRIPTION =
  "Answer a guided discovery so Gomez Framework can scope Phase 1 — modules, timeline, and cost — around how you actually work.";

const GOLD_CONFETTI = ["#C9A24B", "#E3C873", "#A6852F", "#F0D78C", "#8B7028"];
const EASE = [0.22, 1, 0.36, 1] as const;

function fireGoldConfetti() {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduced) return;

  const defaults = {
    colors: GOLD_CONFETTI,
    disableForReducedMotion: true,
    zIndex: 80,
  };

  // Opening burst from the checkmark area
  confetti({
    ...defaults,
    particleCount: 70,
    spread: 68,
    startVelocity: 38,
    origin: { x: 0.5, y: 0.38 },
    scalar: 1.05,
  });

  // Soft side streams
  window.setTimeout(() => {
    confetti({
      ...defaults,
      particleCount: 45,
      angle: 60,
      spread: 55,
      origin: { x: 0.12, y: 0.55 },
    });
    confetti({
      ...defaults,
      particleCount: 45,
      angle: 120,
      spread: 55,
      origin: { x: 0.88, y: 0.55 },
    });
  }, 220);

  // Light gold rain
  window.setTimeout(() => {
    confetti({
      ...defaults,
      particleCount: 55,
      spread: 100,
      startVelocity: 22,
      gravity: 0.85,
      ticks: 220,
      origin: { x: 0.5, y: 0.2 },
      scalar: 0.9,
    });
  }, 480);
}

export default function GetStarted() {
  const dispatch = useAppDispatch();
  const [searchParams] = useSearchParams();
  const {
    submitted,
    loading,
    hydrated,
    error,
    data,
    resumeSending,
  } = useAppSelector((s) => s.discovery);
  const [resumeSent, setResumeSent] = useState(false);

  useEffect(() => {
    const token = searchParams.get("token");
    const publicId =
      searchParams.get("id") ||
      searchParams.get("publicId") ||
      readStoredSession()?.publicId ||
      null;
    const stored = readStoredSession();

    if (token && publicId) {
      void dispatch(loadDiscovery({ publicId, token }));
      return;
    }

    if (!token && stored?.publicId && stored.resumeToken) {
      void dispatch(
        loadDiscovery({
          publicId: stored.publicId,
          token: stored.resumeToken,
        }),
      );
      return;
    }

    dispatch(markHydrated());
  }, [dispatch, searchParams]);

  if (submitted) {
    return (
      <ThankYou
        email={data.contact.contact_email}
        onStartOver={() => dispatch(resetDiscovery())}
      />
    );
  }

  if (!hydrated || loading) {
    return (
      <Shell>
        <PageMeta
          title="Get started"
          description={PAGE_DESCRIPTION}
          canonical="/get-started"
          noIndex
        />
        <div className="flex min-h-[100svh] flex-col items-center justify-center gap-4 bg-navy text-stone">
          <Loader2 className="h-8 w-8 animate-spin text-gold" />
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-stone/50">
            Loading your discovery…
          </p>
        </div>
      </Shell>
    );
  }

  if (error && searchParams.get("token")) {
    return (
      <Shell>
        <PageMeta
          title="Resume discovery"
          description={PAGE_DESCRIPTION}
          canonical="/get-started"
          noIndex
        />
        <div className="flex min-h-[100svh] flex-col items-center justify-center bg-navy px-6 text-center text-stone">
          <p className="eyebrow text-gold">Resume link</p>
          <h1 className="mt-5 max-w-md font-display text-3xl font-bold uppercase tracking-[-0.04em]">
            We could not open that link
          </h1>
          <p className="mt-4 max-w-sm text-sm text-stone/60">{error}</p>
          <p className="mt-8 text-sm text-stone/55">
            Request a fresh magic link to your email.
          </p>
          <ResumeForm
            sending={resumeSending}
            sent={resumeSent}
            onSent={() => setResumeSent(true)}
          />
          <Link
            to="/get-started"
            onClick={() => dispatch(resetDiscovery())}
            className="mt-8 text-[10px] font-bold uppercase tracking-[0.18em] text-gold hover:text-stone"
          >
            Start a new discovery
          </Link>
        </div>
      </Shell>
    );
  }

  return (
    <Shell>
      <PageMeta
        title="Get started"
        description={PAGE_DESCRIPTION}
        canonical="/get-started"
        keywords={["discovery", "intake", "platform requirements", "get started"]}
        jsonLd={[
          webPageSchema({
            name: "Get started",
            description: PAGE_DESCRIPTION,
            path: "/get-started",
          }),
          breadcrumbSchema([
            { name: SITE_NAME, path: "/" },
            { name: "Get started", path: "/get-started" },
          ]),
        ]}
      />
      <DiscoveryWizard />
    </Shell>
  );
}

function Shell({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

function ThankYou({
  email,
  onStartOver,
}: {
  email: string;
  onStartOver: () => void;
}) {
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    fireGoldConfetti();
  }, []);

  return (
    <motion.div
      className="relative flex min-h-[100svh] flex-col overflow-hidden bg-navy text-stone"
      initial={reduceMotion ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.4, ease: EASE }}
    >
      <PageMeta
        title="Discovery received"
        description="Thanks — we received your discovery answers and will follow up with a scoped proposal."
        canonical="/get-started"
        noIndex
      />
      <motion.header
        className="relative z-10 border-b border-white/10 px-6 py-5 lg:px-10"
        initial={reduceMotion ? false : { opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: EASE, delay: 0.05 }}
      >
        <Link to="/" className="inline-flex items-center gap-3">
          <img
            src="/logo.png"
            alt=""
            width={32}
            height={32}
            className="h-8 w-8 object-contain"
            aria-hidden="true"
          />
          <span className="font-display text-[12px] font-bold uppercase tracking-[0.18em]">
            Gomez Framework
          </span>
        </Link>
      </motion.header>
      <div className="relative z-10 mx-auto flex w-full max-w-[640px] flex-1 flex-col justify-center px-6 py-16">
        <motion.div
          className="flex h-12 w-12 items-center justify-center border border-gold text-gold shadow-[0_0_40px_rgba(201,162,75,.25)]"
          initial={
            reduceMotion ? false : { opacity: 0, scale: 0.7, rotate: -8 }
          }
          animate={{ opacity: 1, scale: 1, rotate: 0 }}
          transition={{ duration: 0.5, ease: EASE, delay: 0.1 }}
        >
          <Check size={22} />
        </motion.div>
        <motion.p
          className="eyebrow mt-8 text-gold"
          initial={reduceMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: EASE, delay: 0.18 }}
        >
          Thank you
        </motion.p>
        <motion.h1
          className="mt-5 font-display text-4xl font-bold uppercase leading-[.95] tracking-[-0.045em] sm:text-5xl"
          initial={reduceMotion ? false : { opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: EASE, delay: 0.24 }}
        >
          We have your discovery.
        </motion.h1>
        <motion.p
          className="mt-6 text-base leading-relaxed text-stone/65"
          initial={reduceMotion ? false : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: EASE, delay: 0.32 }}
        >
          You will get a confirmation email
          {email ? (
            <>
              {" "}
              at <span className="text-stone">{email}</span>
            </>
          ) : null}
          . Next we prepare a scoped Phase 1 proposal — modules, timeline, and
          cost — then schedule a follow-up call to confirm.
        </motion.p>
        <motion.p
          className="mt-4 text-sm text-stone/45"
          initial={reduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.4, ease: EASE, delay: 0.4 }}
        >
          Incomplete answers are fine. We will fill gaps on the call.
        </motion.p>
        <motion.div
          className="mt-10 flex flex-col gap-4 sm:flex-row sm:items-center"
          initial={reduceMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: EASE, delay: 0.48 }}
        >
          <Link
            to="/"
            className="inline-flex items-center justify-center bg-gold px-7 py-4 text-[11px] font-bold uppercase tracking-[0.18em] text-navy transition hover:bg-stone"
          >
            Back to home
          </Link>
          <button
            type="button"
            onClick={onStartOver}
            className="text-[10px] font-bold uppercase tracking-[0.18em] text-stone/50 transition hover:text-gold"
          >
            Start another discovery
          </button>
        </motion.div>
      </div>
    </motion.div>
  );
}

function ResumeForm({
  sending,
  sent,
  onSent,
}: {
  sending: boolean;
  sent: boolean;
  onSent: () => void;
}) {
  const dispatch = useAppDispatch();

  if (sent) {
    return (
      <p className="mt-6 flex items-center gap-2 text-sm text-gold">
        <Mail size={16} /> Check your inbox for a fresh link.
      </p>
    );
  }

  return (
    <Formik
      initialValues={{ email: "" }}
      validationSchema={Yup.object({
        email: Yup.string().email("Valid email required").required("Email required"),
      })}
      onSubmit={async (values, helpers) => {
        const result = await dispatch(requestResumeLink(values.email.trim()));
        helpers.setSubmitting(false);
        if (requestResumeLink.fulfilled.match(result)) onSent();
      }}
    >
      {({ isSubmitting, errors, touched }) => (
        <Form className="mt-6 flex w-full max-w-sm flex-col gap-3 sm:flex-row">
          <div className="flex-1">
            <Field
              name="email"
              type="email"
              placeholder="you@company.com"
              className="w-full border border-white/20 bg-navy/40 px-4 py-3 text-sm text-stone outline-none focus:border-gold"
            />
            {touched.email && errors.email ? (
              <p className="mt-1 text-left text-xs text-red-400">{errors.email}</p>
            ) : null}
          </div>
          <button
            type="submit"
            disabled={isSubmitting || sending}
            className="bg-gold px-5 py-3 text-[10px] font-bold uppercase tracking-[0.18em] text-navy disabled:opacity-60"
          >
            {sending || isSubmitting ? "Sending…" : "Email me a link"}
          </button>
        </Form>
      )}
    </Formik>
  );
}
