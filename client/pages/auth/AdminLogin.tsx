import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useFormik } from "formik";
import * as Yup from "yup";
import {
  ArrowLeft,
  ShieldCheck,
  Mail,
  Loader2,
  CheckCircle,
} from "lucide-react";
import PageMeta from "@/components/PageMeta";
import OtpInput from "@/components/OtpInput";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { requestOtp, verifyOtp } from "@/store/slices/adminAuthSlice";
import { formatApiError } from "@/lib/api";

const VIDEO_URL =
  "https://disruptinglabs.com/data/assets/videos/8055882-sd_960_540_24fps.mp4";

const RESEND_COOLDOWN_SEC = 45;

export default function AdminLogin() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const { requestingOtp, verifyingOtp, error, otpSentTo } = useAppSelector(
    (s) => s.adminAuth,
  );
  const displayError = error
    ? formatApiError(error, t("common.error"))
    : null;
  const [step, setStep] = useState<"email" | "code">("email");
  const [rememberDevice, setRememberDevice] = useState(true);
  const [resendIn, setResendIn] = useState(0);

  useEffect(() => {
    if (resendIn <= 0) return;
    const id = window.setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => window.clearTimeout(id);
  }, [resendIn]);

  const emailForm = useFormik({
    initialValues: { email: "" },
    validationSchema: Yup.object({
      email: Yup.string().email("Invalid email").required("Required"),
    }),
    onSubmit: async (values) => {
      const result = await dispatch(requestOtp({ email: values.email }));
      if (requestOtp.fulfilled.match(result)) {
        setStep("code");
        setResendIn(RESEND_COOLDOWN_SEC);
      }
    },
  });

  const codeForm = useFormik({
    initialValues: { code: "" },
    validationSchema: Yup.object({
      code: Yup.string()
        .matches(/^\d{6}$/, "6-digit code")
        .required("Required"),
    }),
    onSubmit: async (values) => {
      const email = otpSentTo || emailForm.values.email;
      const result = await dispatch(
        verifyOtp({
          email,
          code: values.code.replace(/\D/g, "").slice(0, 6),
          rememberDevice,
        }),
      );
      if (verifyOtp.fulfilled.match(result)) {
        const from = (
          location.state as {
            from?: { pathname?: string; search?: string; hash?: string };
          } | null
        )?.from;
        const target =
          from?.pathname && from.pathname.startsWith("/admin")
            ? `${from.pathname}${from.search || ""}${from.hash || ""}`
            : "/admin";
        navigate(target, { replace: true });
      }
    },
  });

  const submitCode = useCallback(
    async (code: string) => {
      if (verifyingOtp) return;
      const cleaned = code.replace(/\D/g, "").slice(0, 6);
      if (!/^\d{6}$/.test(cleaned)) return;
      const email = otpSentTo || emailForm.values.email;
      if (!email) return;
      void codeForm.setFieldValue("code", cleaned, false);
      const result = await dispatch(
        verifyOtp({ email, code: cleaned, rememberDevice }),
      );
      if (verifyOtp.fulfilled.match(result)) {
        const from = (
          location.state as {
            from?: { pathname?: string; search?: string; hash?: string };
          } | null
        )?.from;
        const target =
          from?.pathname && from.pathname.startsWith("/admin")
            ? `${from.pathname}${from.search || ""}${from.hash || ""}`
            : "/admin";
        navigate(target, { replace: true });
      }
    },
    [
      verifyingOtp,
      rememberDevice,
      otpSentTo,
      emailForm.values.email,
      dispatch,
      location.state,
      navigate,
      codeForm,
    ],
  );

  const handleResend = async () => {
    const email = otpSentTo || emailForm.values.email;
    if (!email || requestingOtp || resendIn > 0) return;
    const result = await dispatch(requestOtp({ email }));
    if (requestOtp.fulfilled.match(result)) {
      setResendIn(RESEND_COOLDOWN_SEC);
      void codeForm.setFieldValue("code", "");
    }
  };

  return (
    <div className="flex h-[100dvh] w-full max-w-[100vw] overflow-hidden">
      <PageMeta
        title="Admin login"
        description="Secure staff login for Gomez Framework."
        canonical="/admin/login"
        noIndex
      />

      <div className="flex max-w-full flex-1 flex-col overflow-y-auto bg-stone lg:max-w-[480px]">
        <header className="sticky top-0 z-20 shrink-0 border-b border-navy/10 bg-stone/90 backdrop-blur-md">
          <div className="flex h-16 items-center justify-between px-6">
            <Link
              to="/"
              className="flex items-center gap-2 transition-opacity hover:opacity-80"
            >
              <img
                src="/logo.png"
                alt="Gomez Framework"
                className="h-8 w-8 object-contain"
              />
              <span className="font-display text-[11px] font-bold uppercase tracking-[0.16em] text-navy">
                Gomez
              </span>
            </Link>
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-xs text-navy/50 transition-colors hover:text-navy"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {t("adminLogin.back")}
            </Link>
          </div>
        </header>

        <div className="flex flex-1 flex-col justify-center px-5 py-8 sm:px-8 sm:py-10">
          <div className="mx-auto w-full max-w-sm animate-rise">
            <div className="mb-8 flex flex-col items-center text-center">
              <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-navy to-[#163a66] shadow-lg shadow-navy/30">
                <ShieldCheck className="h-7 w-7 text-gold" />
              </div>
              <h1 className="mb-1.5 text-2xl font-bold leading-tight text-navy">
                {step === "email"
                  ? t("adminLogin.heading")
                  : t("adminLogin.checkEmail")}
              </h1>
              <p className="max-w-xs text-sm text-navy/55">
                {step === "email"
                  ? t("adminLogin.subheading")
                  : t("adminLogin.codeSentTo", {
                      email: otpSentTo || emailForm.values.email,
                    })}
              </p>
            </div>

            {step === "email" ? (
              <form onSubmit={emailForm.handleSubmit} className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-navy">
                    {t("adminLogin.emailLabel")}
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-navy/40" />
                    <input
                      type="email"
                      {...emailForm.getFieldProps("email")}
                      className="h-12 w-full border border-navy/15 bg-white pl-10 pr-4 text-navy placeholder:text-navy/35 transition-all hover:border-gold/40 focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/20"
                      placeholder={t("adminLogin.emailPlaceholder")}
                      autoComplete="email"
                      autoFocus
                    />
                  </div>
                  {emailForm.touched.email && emailForm.errors.email && (
                    <p className="mt-1.5 text-xs text-destructive">
                      {emailForm.errors.email}
                    </p>
                  )}
                </div>

                {displayError && (
                  <div className="rounded-xl border border-destructive/20 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                    {displayError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={requestingOtp}
                  className="flex h-12 w-full items-center justify-center gap-2 bg-navy text-[11px] font-bold uppercase tracking-[0.16em] text-gold transition hover:bg-[#122a4a] disabled:opacity-60"
                >
                  {requestingOtp ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {t("adminLogin.sendingCode")}
                    </>
                  ) : (
                    t("adminLogin.continue")
                  )}
                </button>
              </form>
            ) : (
              <form onSubmit={codeForm.handleSubmit} className="space-y-4">
                <div>
                  <label className="mb-3 block text-center text-sm font-medium text-navy">
                    {t("adminLogin.verificationCode")}
                  </label>
                  <OtpInput
                    value={codeForm.values.code}
                    onChange={(val) =>
                      void codeForm.setFieldValue("code", val)
                    }
                    onComplete={submitCode}
                    autoFocus
                    disabled={verifyingOtp}
                    hasError={
                      !!(
                        displayError ||
                        (codeForm.touched.code && codeForm.errors.code)
                      )
                    }
                  />
                  {codeForm.touched.code && codeForm.errors.code && (
                    <p className="mt-2 text-center text-xs text-destructive">
                      {codeForm.errors.code}
                    </p>
                  )}
                </div>

                <label className="flex cursor-pointer items-center gap-2.5 text-sm text-navy/70">
                  <input
                    type="checkbox"
                    checked={rememberDevice}
                    onChange={(e) => setRememberDevice(e.target.checked)}
                    className="h-4 w-4 accent-gold"
                  />
                  {t("adminLogin.rememberDevice")}
                </label>

                {displayError && (
                  <div className="rounded-xl border border-destructive/20 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                    {displayError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={verifyingOtp}
                  className="flex h-12 w-full items-center justify-center gap-2 bg-gold text-[11px] font-bold uppercase tracking-[0.16em] text-navy transition hover:bg-[#d4b05a] disabled:opacity-60"
                >
                  {verifyingOtp ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {t("adminLogin.verifying")}
                    </>
                  ) : (
                    t("adminLogin.verifySignIn")
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => void handleResend()}
                  disabled={requestingOtp || resendIn > 0}
                  className="w-full py-1 text-sm font-medium text-navy transition-colors hover:text-gold disabled:cursor-not-allowed disabled:text-navy/35"
                >
                  {requestingOtp
                    ? t("adminLogin.resendSending")
                    : resendIn > 0
                      ? t("adminLogin.resendIn", { seconds: resendIn })
                      : t("adminLogin.resendCode")}
                </button>

                <button
                  type="button"
                  onClick={() => setStep("email")}
                  className="w-full py-1 text-sm text-navy/50 transition-colors hover:text-navy"
                >
                  {t("adminLogin.useDifferentEmail")}
                </button>
              </form>
            )}
          </div>
        </div>

        <div className="shrink-0 px-5 pb-6 sm:px-8">
          <div className="mb-4 flex flex-wrap items-center justify-center gap-4 text-xs text-navy/45">
            <div className="flex items-center gap-1.5">
              <CheckCircle className="h-3.5 w-3.5 text-gold" />
              <span>{t("adminLogin.secureNote")}</span>
            </div>
          </div>
          <p className="text-center text-[11px] text-navy/35">
            © {new Date().getFullYear()} Gomez Framework · Internal use only
          </p>
        </div>
      </div>

      <div className="relative hidden flex-1 overflow-hidden lg:flex">
        <div
          className="absolute inset-0 bg-gradient-to-br from-[#0b1f3a] via-[#122a4a] to-[#051022]"
          style={{ zIndex: 0 }}
        />
        <video
          autoPlay
          muted
          loop
          playsInline
          className="absolute inset-0 h-full w-full object-cover"
          style={{ zIndex: 1, filter: "brightness(0.45)" }}
        >
          <source src={VIDEO_URL} type="video/mp4" />
        </video>
        <div
          className="absolute inset-0 bg-gradient-to-t from-navy/80 via-navy/30 to-navy/50"
          style={{ zIndex: 2 }}
        />
        <div
          className="absolute inset-0 bg-gradient-to-r from-navy/50 to-transparent"
          style={{ zIndex: 2 }}
        />
        <div className="relative z-10 flex h-full flex-col justify-between p-12 text-stone">
          <div>
            <img
              src="/logo.png"
              alt=""
              width={48}
              height={48}
              className="h-12 w-12 object-contain"
              aria-hidden
            />
          </div>
          <div className="max-w-lg space-y-4">
            <h2 className="font-display text-4xl font-bold leading-tight tracking-[-0.03em] text-stone drop-shadow-md xl:text-5xl">
              {t("adminLogin.brandTitle")}
            </h2>
            <p className="max-w-md text-base leading-relaxed text-stone/70">
              {t("adminLogin.brandBody")}
            </p>
            <div className="h-px w-16 bg-gold" />
          </div>
          <p className="text-[11px] text-stone/35">
            {t("adminLogin.secureNote")}
          </p>
        </div>
      </div>
    </div>
  );
}
