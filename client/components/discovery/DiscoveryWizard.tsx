import { useEffect, useMemo, useRef } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, ArrowRight, Check, Loader2, Sparkles } from "lucide-react";
import type { FormikHelpers } from "formik";
import type { DiscoveryChapterDataMap, DiscoveryChapterKey } from "@shared/api";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  CHAPTER_ORDER,
  goBackChapter,
  saveChapter,
  submitDiscovery,
} from "@/store/slices/discoverySlice";
import { chapterIndex, getChapterMeta } from "./chapterConfig";
import ChapterForm from "./ChapterForm";
import { RichLabel } from "./TermLegend";

const FORM_ID = "discovery-chapter-form";

const EASE = [0.22, 1, 0.36, 1] as const;

export default function DiscoveryWizard() {
  const dispatch = useAppDispatch();
  const reduceMotion = useReducedMotion();
  const {
    currentChapter,
    data,
    saving,
    submitting,
    lastSavedAt,
    saveError,
    error,
  } = useAppSelector((s) => s.discovery);

  const meta = useMemo(() => getChapterMeta(currentChapter), [currentChapter]);
  const progressPct = (meta.index / CHAPTER_ORDER.length) * 100;
  const isFirst = currentChapter === CHAPTER_ORDER[0];
  const isLast = currentChapter === CHAPTER_ORDER[CHAPTER_ORDER.length - 1];

  const directionRef = useRef(1);
  const prevIndexRef = useRef(meta.index);
  const didMountScroll = useRef(false);

  // Resolve slide direction before paint so enter/exit use the correct axis
  if (meta.index !== prevIndexRef.current) {
    directionRef.current = meta.index > prevIndexRef.current ? 1 : -1;
    prevIndexRef.current = meta.index;
  }

  useEffect(() => {
    if (didMountScroll.current) {
      window.scrollTo({
        top: 0,
        behavior: reduceMotion ? "auto" : "smooth",
      });
    } else {
      didMountScroll.current = true;
    }
  }, [currentChapter, reduceMotion]);

  const handleSubmit = async (
    values: DiscoveryChapterDataMap[DiscoveryChapterKey],
    helpers: FormikHelpers<DiscoveryChapterDataMap[DiscoveryChapterKey]>,
  ) => {
    try {
      if (isLast) {
        const saveResult = await dispatch(
          saveChapter({
            chapterKey: currentChapter,
            data: values,
            advance: false,
          }),
        );
        if (saveChapter.rejected.match(saveResult)) return;
        await dispatch(submitDiscovery());
        return;
      }

      await dispatch(
        saveChapter({
          chapterKey: currentChapter,
          data: values,
          advance: true,
        }),
      );
    } finally {
      helpers.setSubmitting(false);
    }
  };

  const saveStatus = saving
    ? "Saving…"
    : lastSavedAt
      ? `Saved ${formatRelative(lastSavedAt)}`
      : "Draft — incomplete is OK";

  const stepOffset = reduceMotion ? 0 : 48;
  const stepVariants = {
    enter: (dir: number) => ({
      opacity: 0,
      x: dir * stepOffset,
      filter: reduceMotion ? "none" : "blur(4px)",
    }),
    center: {
      opacity: 1,
      x: 0,
      filter: "blur(0px)",
      transition: { duration: reduceMotion ? 0.15 : 0.42, ease: EASE },
    },
    exit: (dir: number) => ({
      opacity: 0,
      x: dir * -stepOffset * 0.65,
      filter: reduceMotion ? "none" : "blur(3px)",
      transition: { duration: reduceMotion ? 0.12 : 0.28, ease: EASE },
    }),
  };

  return (
    <motion.div
      className="flex min-h-[100svh] flex-col bg-navy text-stone"
      initial={reduceMotion ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.35, ease: EASE }}
    >
      {/* Top bar */}
      <motion.header
        className="shrink-0 border-b border-white/10"
        initial={reduceMotion ? false : { opacity: 0, y: -12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: EASE, delay: 0.04 }}
      >
        <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-10">
          <a
            href="/"
            className="flex items-center gap-3 transition hover:opacity-90"
            aria-label="Gomez Framework home"
          >
            <img
              src="/logo.png"
              alt=""
              width={32}
              height={32}
              className="h-8 w-8 object-contain"
              aria-hidden="true"
            />
            <span className="font-display text-[12px] font-bold uppercase tracking-[0.18em] text-stone">
              Gomez{" "}
              <span className="font-normal tracking-[0.12em] opacity-70">
                Framework
              </span>
            </span>
          </a>
          <div className="text-right">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-gold">
              Chapter {meta.index} of {CHAPTER_ORDER.length}
            </p>
            <p className="mt-1 text-[10px] uppercase tracking-[0.14em] text-stone/40">
              {saveStatus}
            </p>
          </div>
        </div>
        <div className="h-0.5 w-full overflow-hidden bg-white/10">
          <motion.div
            className="h-full origin-left bg-gold"
            initial={false}
            animate={{ width: `${progressPct}%` }}
            transition={{ duration: reduceMotion ? 0.2 : 0.55, ease: EASE }}
          />
        </div>
      </motion.header>

      <div className="mx-auto grid w-full max-w-[1200px] flex-1 gap-0 lg:grid-cols-[1fr_320px]">
        {/* Coach — mobile above form */}
        <motion.aside
          className="order-1 border-b border-white/10 bg-[#0d2748] px-4 py-6 sm:px-6 lg:order-2 lg:border-b-0 lg:border-l lg:px-8 lg:py-10"
          initial={reduceMotion ? false : { opacity: 0, x: 24 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.5, ease: EASE, delay: 0.12 }}
        >
          <div className="lg:sticky lg:top-10">
            <div className="flex items-center gap-2 text-gold">
              <Sparkles size={16} strokeWidth={1.5} />
              <p className="text-[10px] font-bold uppercase tracking-[0.22em]">
                Your guide
              </p>
            </div>

            <AnimatePresence mode="wait" custom={directionRef.current}>
              <motion.div
                key={`coach-${currentChapter}`}
                custom={directionRef.current}
                variants={stepVariants}
                initial="enter"
                animate="center"
                exit="exit"
              >
                <h2 className="mt-4 font-display text-xl font-bold uppercase leading-tight tracking-[-0.03em] text-stone sm:text-2xl">
                  {meta.coachTitle}
                </h2>
                <p className="mt-4 text-sm leading-relaxed text-stone/65">
                  <RichLabel text={meta.coachBody} />
                </p>
              </motion.div>
            </AnimatePresence>

            <div className="mt-8 hidden border-t border-white/10 pt-6 lg:block">
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-stone/40">
                Chapters
              </p>
              <ol className="mt-4 space-y-2">
                {CHAPTER_ORDER.map((key, i) => {
                  const m = getChapterMeta(key);
                  const active = key === currentChapter;
                  const done = chapterIndex(key) < meta.index;
                  return (
                    <motion.li
                      key={key}
                      layout
                      initial={reduceMotion ? false : { opacity: 0, x: 10 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{
                        duration: 0.35,
                        ease: EASE,
                        delay: 0.18 + i * 0.035,
                      }}
                      className={`relative flex items-center gap-2 text-[11px] uppercase tracking-[0.12em] ${
                        active
                          ? "text-gold"
                          : done
                            ? "text-stone/55"
                            : "text-stone/30"
                      }`}
                    >
                      {active ? (
                        <motion.span
                          layoutId="chapter-active-bar"
                          className="absolute -left-3 top-1/2 h-4 w-0.5 -translate-y-1/2 bg-gold"
                          transition={{ type: "spring", stiffness: 380, damping: 32 }}
                        />
                      ) : null}
                      <span
                        className={`flex h-5 w-5 items-center justify-center border text-[9px] transition-colors duration-300 ${
                          active
                            ? "border-gold bg-gold/15"
                            : "border-current"
                        }`}
                      >
                        {done ? <Check size={10} /> : m.index}
                      </span>
                      {m.title}
                    </motion.li>
                  );
                })}
              </ol>
            </div>
          </div>
        </motion.aside>

        {/* Form area */}
        <motion.section
          className="order-2 flex flex-col px-4 py-8 sm:px-6 lg:order-1 lg:px-10 lg:py-10"
          initial={reduceMotion ? false : { opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: EASE, delay: 0.1 }}
        >
          <AnimatePresence mode="wait" custom={directionRef.current}>
            <motion.div
              key={currentChapter}
              custom={directionRef.current}
              variants={stepVariants}
              initial="enter"
              animate="center"
              exit="exit"
              className="flex flex-1 flex-col"
            >
              <div className="mb-8 max-w-[640px]">
                <p className="eyebrow text-gold">Discovery</p>
                <h1 className="mt-4 font-display text-3xl font-bold uppercase leading-[.95] tracking-[-0.04em] sm:text-4xl">
                  {meta.title}
                </h1>
                <p className="mt-4 max-w-[520px] text-sm leading-relaxed text-stone/60">
                  {meta.subtitle}
                </p>
              </div>

              <div className="max-w-[640px] flex-1 pb-28">
                <ChapterForm
                  key={currentChapter}
                  chapter={currentChapter}
                  initialValues={data[currentChapter]}
                  formId={FORM_ID}
                  onSubmit={handleSubmit}
                />

                {(saveError || error) && (
                  <p
                    className="mt-6 border border-red-400/40 bg-red-400/10 px-4 py-3 text-sm text-red-300"
                    role="alert"
                  >
                    {saveError || error}
                  </p>
                )}
              </div>
            </motion.div>
          </AnimatePresence>
        </motion.section>
      </div>

      {/* Footer actions */}
      <motion.footer
        className="sticky bottom-0 shrink-0 border-t border-white/10 bg-navy/95 backdrop-blur-md"
        initial={reduceMotion ? false : { opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: EASE, delay: 0.2 }}
      >
        <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-10">
          <button
            type="button"
            disabled={isFirst || saving || submitting}
            onClick={() => dispatch(goBackChapter())}
            className="group flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.18em] text-stone/60 transition hover:text-gold disabled:cursor-not-allowed disabled:opacity-30"
          >
            <ArrowLeft
              size={14}
              className="transition group-hover:-translate-x-0.5"
            />
            Back
          </button>

          <button
            type="submit"
            form={FORM_ID}
            disabled={saving || submitting}
            className="group flex items-center gap-3 bg-gold px-5 py-3.5 text-[10px] font-bold uppercase tracking-[0.18em] text-navy transition hover:bg-stone disabled:cursor-not-allowed disabled:opacity-60 sm:px-7 sm:text-[11px]"
          >
            {saving || submitting ? (
              <>
                <Loader2 size={14} className="animate-spin" />
                {isLast ? "Submitting…" : "Saving…"}
              </>
            ) : isLast ? (
              <>
                Submit discovery
                <Check size={14} />
              </>
            ) : (
              <>
                Continue
                <ArrowRight
                  size={14}
                  className="transition group-hover:translate-x-0.5"
                />
              </>
            )}
          </button>
        </div>
      </motion.footer>
    </motion.div>
  );
}

function formatRelative(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  if (diff < 15_000) return "just now";
  if (diff < 60_000) return `${Math.floor(diff / 1000)}s ago`;
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  return new Date(iso).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
}
