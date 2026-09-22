import {
  ArrowUpRight,
  BarChart3,
  Bot,
  Check,
  ChevronRight,
  CircleGauge,
  Database,
  Menu,
  Network,
  Play,
  Settings2,
  Shield,
  Sparkles,
  TrendingUp,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import PageMeta, {
  SITE_DESCRIPTION,
  SITE_TAGLINE,
  organizationSchema,
  webPageSchema,
  websiteSchema,
} from "@/components/PageMeta";

type Icon = typeof Bot;

const HERO_FALLBACK_IMAGE =
  "https://images.pexels.com/photos/37897933/pexels-photo-37897933.jpeg";
const HERO_VIDEO_SRC =
  "https://disruptinglabs.com/data/assets/videos/8055882-sd_960_540_24fps.mp4";

function HeroBackground() {
  const videoRef = useRef<HTMLVideoElement>(null);
  // Start on navy only — never flash the still image before the video.
  const [mode, setMode] = useState<"loading" | "video" | "image">("loading");

  useEffect(() => {
    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const connection = (
      navigator as Navigator & {
        connection?: { saveData?: boolean; effectiveType?: string };
      }
    ).connection;
    const slowNetwork =
      connection?.saveData ||
      connection?.effectiveType === "slow-2g" ||
      connection?.effectiveType === "2g";

    if (reducedMotion || slowNetwork) {
      setMode("image");
      return;
    }

    const video = videoRef.current;
    if (!video) {
      setMode("image");
      return;
    }

    let cancelled = false;
    const showVideo = () => {
      if (!cancelled) setMode("video");
    };
    const showImage = () => {
      if (!cancelled) setMode("image");
    };

    video.addEventListener("playing", showVideo);
    video.addEventListener("error", showImage);

    const stallTimer = window.setTimeout(() => {
      if (!cancelled && video.paused && video.readyState < 3) showImage();
    }, 8000);

    video.load();
    const playAttempt = video.play();
    if (playAttempt) playAttempt.catch(showImage);

    return () => {
      cancelled = true;
      window.clearTimeout(stallTimer);
      video.removeEventListener("playing", showVideo);
      video.removeEventListener("error", showImage);
    };
  }, []);

  return (
    <div
      className="pointer-events-none absolute inset-0 overflow-hidden bg-navy"
      aria-hidden="true"
    >
      {/* Fallback image only when video cannot run — never as a preload flash */}
      {mode === "image" ? (
        <img
          src={HERO_FALLBACK_IMAGE}
          alt=""
          className="hero-media absolute inset-0 h-full w-full object-cover opacity-80"
        />
      ) : null}

      {/* Keep video mounted while loading so it can buffer; reveal only when playing */}
      {mode !== "image" ? (
        <video
          ref={videoRef}
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-700 ${
            mode === "video" ? "opacity-100" : "opacity-0"
          }`}
          muted
          loop
          playsInline
          preload="auto"
          autoPlay
        >
          <source src={HERO_VIDEO_SRC} type="video/mp4" />
        </video>
      ) : null}

      {/* Lighter scrims — keep text readable on the left, video visible on the right */}
      <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(11,31,58,.88)_0%,rgba(11,31,58,.55)_38%,rgba(11,31,58,.22)_68%,rgba(11,31,58,.12)_100%)]" />
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(11,31,58,.2)_0%,rgba(11,31,58,.15)_55%,rgba(11,31,58,.45)_100%)]" />
    </div>
  );
}

const pillars: { number: string; title: string; description: string; icon: Icon }[] = [
  {
    number: "01",
    title: "Build",
    description: "We turn your operating knowledge into intelligent systems that work the way your business works.",
    icon: Settings2,
  },
  {
    number: "02",
    title: "Automate",
    description: "Remove the repetitive work and give your team back the time to focus on what matters most.",
    icon: Bot,
  },
  {
    number: "03",
    title: "Integrate",
    description: "Connect your tools, teams, and data into one clear view of your entire operation.",
    icon: Network,
  },
  {
    number: "04",
    title: "Scale",
    description: "Build an operating advantage that compounds as you grow, without adding unnecessary complexity.",
    icon: TrendingUp,
  },
];

const navItems = ["Build", "Automate", "Integrate", "Scale"];

function Logo({ light = false }: { light?: boolean }) {
  return (
    <div className="flex items-center gap-3" aria-label="Gomez Framework home">
      <img
        src="/logo.png"
        alt=""
        width={36}
        height={36}
        className="h-9 w-9 shrink-0 object-contain"
        aria-hidden="true"
      />
      <span className={`font-display text-[13px] font-bold uppercase tracking-[0.18em] ${light ? "text-stone" : "text-navy"}`}>
        Gomez <span className="font-normal tracking-[0.12em] opacity-70">Framework</span>
      </span>
    </div>
  );
}

function scrollToSection(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
}

export default function Index() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const navigate = useNavigate();
  const { t } = useTranslation();

  return (
    <main className="min-h-screen overflow-hidden bg-navy text-stone selection:bg-gold selection:text-navy">
      <PageMeta
        title={SITE_TAGLINE}
        description={SITE_DESCRIPTION}
        canonical="/"
        ogType="website"
        image="/logo.png"
        imageAlt="Gomez Framework gold geometric G logo"
        keywords={[
          "intelligent operating layer",
          "business automation",
          "AI for operators",
        ]}
        jsonLd={[
          organizationSchema(),
          websiteSchema(),
          webPageSchema({
            name: SITE_TAGLINE,
            description: SITE_DESCRIPTION,
            path: "/",
          }),
        ]}
      />
      <section className="hero-shell relative min-h-[100svh] border-b border-white/10 bg-navy">
        <HeroBackground />
        <div className="hero-grid absolute inset-0 opacity-30 [background-image:linear-gradient(rgba(201,162,75,.12)_1px,transparent_1px),linear-gradient(90deg,rgba(201,162,75,.12)_1px,transparent_1px)] [background-size:80px_80px] [mask-image:linear-gradient(to_bottom,black,transparent_90%)]" />
        <div className="relative mx-auto flex min-h-[100svh] w-full max-w-[1280px] flex-col px-4 sm:px-6 lg:px-10">
          <header className="hero-header flex items-center justify-between border-b border-white/15 py-5 sm:py-7">
            <Logo light />
            <nav className="hidden items-center gap-8 md:flex" aria-label="Primary navigation">
              {navItems.map((item) => (
                <button key={item} onClick={() => scrollToSection(item.toLowerCase())} className="text-[11px] font-semibold uppercase tracking-[0.18em] text-stone/70 transition hover:text-gold">
                  {item}
                </button>
              ))}
            </nav>
            <div className="flex items-center gap-3 sm:gap-4">
              <Link
                to="/admin/login"
                className="flex h-9 w-9 items-center justify-center text-stone/50 transition hover:text-gold"
                aria-label={t("common.teamLogin")}
                title={t("common.teamLogin")}
              >
                <Shield size={18} strokeWidth={1.6} />
              </Link>
              <button onClick={() => navigate("/get-started")} className="hidden items-center gap-2 border border-gold bg-navy/65 px-5 py-3 text-[10px] font-bold uppercase tracking-[0.2em] text-gold shadow-[0_8px_30px_rgba(0,0,0,.2)] backdrop-blur-md transition hover:bg-gold hover:text-navy hover:shadow-[0_8px_30px_rgba(201,162,75,.25)] sm:flex">
                Get started <ArrowUpRight size={14} />
              </button>
              <button className="text-gold md:hidden" onClick={() => setMobileOpen(!mobileOpen)} aria-label="Toggle menu">
                {mobileOpen ? <X size={23} /> : <Menu size={23} />}
              </button>
            </div>
          </header>
          {mobileOpen && (
            <nav className="absolute left-6 right-6 top-[88px] z-20 flex flex-col gap-4 border border-white/15 bg-navy p-6 md:hidden">
              {navItems.map((item) => (
                <button key={item} onClick={() => { scrollToSection(item.toLowerCase()); setMobileOpen(false); }} className="text-left text-xs font-semibold uppercase tracking-[0.18em] text-stone/80">
                  {item}
                </button>
              ))}
              <button onClick={() => { setMobileOpen(false); navigate("/get-started"); }} className="mt-2 bg-gold px-4 py-3 text-left text-xs font-bold uppercase tracking-[0.18em] text-navy">Get started</button>
            </nav>
          )}
          <div className="flex flex-1 items-center py-[clamp(4rem,12vh,9rem)]">
            <div className="w-full max-w-[710px] animate-rise">
              <div className="hero-eyebrow mb-8 flex items-center gap-3 text-[10px] font-bold uppercase tracking-[0.26em] text-gold"><span className="h-px w-10 bg-gold" /> Intelligence, built in.</div>
              <h1 className="hero-title font-display text-[clamp(2.15rem,8vw,7.25rem)] font-bold uppercase leading-[.9] tracking-[-0.055em] text-stone"><span className="block whitespace-nowrap">MORE BUSINESSES.</span><span className="block whitespace-nowrap">MORE FREEDOM.</span><span className="animate-leverage block whitespace-nowrap text-gold">LEVERAGE.</span></h1>
              <div className="hero-actions mt-[clamp(2rem,5vh,2.5rem)] flex flex-col items-start gap-6 sm:flex-row sm:items-center sm:gap-8">
                <button onClick={() => scrollToSection("contact")} className="group flex items-center gap-3 bg-gold px-5 py-4 text-[10px] font-bold uppercase tracking-[0.16em] text-navy transition hover:bg-stone sm:gap-4 sm:px-7 sm:text-[11px] sm:tracking-[0.18em]">Explore the framework <ArrowUpRight size={16} className="transition group-hover:translate-x-1 group-hover:-translate-y-1" /></button>
                <button onClick={() => scrollToSection("approach")} className="group flex items-center gap-3 text-[11px] font-bold uppercase tracking-[0.18em] text-stone/80 transition hover:text-gold"><span className="flex h-9 w-9 items-center justify-center rounded-full border border-stone/30 transition group-hover:border-gold"><Play size={11} fill="currentColor" /></span> How it works</button>
              </div>
            </div>
          </div>
          <div className="hero-meta flex items-end justify-between border-t border-white/15 py-5 sm:py-6">
            <p className="max-w-[250px] text-[11px] uppercase leading-relaxed tracking-[0.16em] text-stone/50">Real businesses.<br />Real results.</p>
            <div className="hidden text-right sm:block"><p className="text-[10px] uppercase tracking-[0.2em] text-stone/40">Scroll to explore</p><div className="mx-auto mt-3 h-10 w-px bg-gradient-to-b from-gold to-transparent" /></div>
          </div>
        </div>
      </section>

      <section id="approach" className="section-reveal bg-stone py-24 text-navy lg:py-36">
        <div className="mx-auto grid max-w-[1280px] gap-16 px-6 lg:grid-cols-[.8fr_1.2fr] lg:gap-24 lg:px-10">
          <div><p className="eyebrow text-taupe">The opportunity</p><div className="mt-10 h-px w-20 bg-gold" /><div className="group relative mt-16 aspect-video max-w-[460px] overflow-hidden bg-navy"><video className="h-full w-full object-cover opacity-75 grayscale transition duration-700 group-hover:scale-105 group-hover:opacity-90 group-hover:grayscale-0" autoPlay muted loop playsInline poster="https://images.pexels.com/photos/37897933/pexels-photo-37897933.jpeg" aria-label="Aerial view of modern city architecture"><source src="https://videos.pexels.com/video-files/39376096/16763468_640_360_30fps.mp4" type="video/mp4" /></video><div className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-navy/70 via-transparent to-gold/10" /><div className="pointer-events-none absolute bottom-4 left-4 flex items-center gap-2 text-[9px] font-bold uppercase tracking-[0.2em] text-stone"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-gold" /> Built around your operation</div></div></div>
          <div><h2 className="font-display text-4xl font-bold uppercase leading-[.98] tracking-[-.04em] sm:text-6xl">Most people are prompting AI. <span className="text-taupe">We build it into your business.</span></h2><p className="mt-10 max-w-[580px] text-lg leading-relaxed text-slate">Gomez Framework gives your business an intelligent operating layer — designed around your people, your processes, and the way you actually work.</p></div>
        </div>
      </section>

      <section className="section-reveal bg-navy py-24 lg:py-32" aria-labelledby="pillars-heading">
        <div className="mx-auto max-w-[1280px] px-6 lg:px-10"><div className="mb-14 flex flex-col justify-between gap-6 sm:flex-row sm:items-end"><div><p className="eyebrow text-gold">One framework. Four advantages.</p><h2 id="pillars-heading" className="mt-5 font-display text-4xl font-bold uppercase tracking-[-.04em] sm:text-5xl">Built for momentum.</h2></div><p className="max-w-[280px] text-sm leading-relaxed text-stone/55">From first workflow to full-scale operations, we create the infrastructure for your next chapter.</p></div>
          <div className="grid gap-px bg-white/15 sm:grid-cols-2 lg:grid-cols-4">{pillars.map(({ number, title, description, icon: Icon }) => <article id={title.toLowerCase()} key={title} className="group bg-navy p-7 transition hover:bg-[#112b4e] lg:p-8"><div className="flex items-start justify-between"><span className="font-mono text-xs text-gold">{number}</span><Icon size={27} strokeWidth={1.2} className="text-gold transition group-hover:scale-110" /></div><h3 className="mt-20 font-display text-2xl font-bold uppercase tracking-[-.03em]">{title}</h3><p className="mt-4 text-sm leading-relaxed text-stone/55">{description}</p><div className="mt-8 h-px w-8 bg-gold transition-all group-hover:w-full" /></article>)}</div>
        </div>
      </section>

      <section className="section-reveal bg-[#0d2748] py-24 lg:py-32">
        <div className="mx-auto max-w-[1280px] px-6 lg:px-10"><div className="grid gap-14 lg:grid-cols-[.72fr_1.28fr] lg:gap-24"><div><p className="eyebrow text-gold">The operating layer</p><h2 className="mt-6 font-display text-4xl font-bold uppercase leading-[.98] tracking-[-.04em] sm:text-5xl">Your business,<br /><span className="text-gold">in focus.</span></h2><p className="mt-8 max-w-[340px] text-sm leading-relaxed text-stone/60">A single connected view of the work that moves your business forward.</p><button className="mt-10 flex items-center gap-3 text-xs font-bold uppercase tracking-[.18em] text-gold hover:text-stone" onClick={() => scrollToSection("contact")}>See what is possible <ChevronRight size={16} /></button></div>
          <div className="dashboard-card relative border border-white/15 bg-navy p-4 shadow-2xl shadow-navy/30 sm:p-6"><div className="flex items-center justify-between border-b border-white/10 pb-5"><div className="flex items-center gap-2">
                        <img src="/logo.png" alt="" width={18} height={18} className="h-[18px] w-[18px] object-contain" aria-hidden="true" />
                        <span className="text-[10px] font-bold uppercase tracking-[.18em] text-stone/70">Gomez / command center</span>
                      </div><span className="text-[10px] text-stone/35">LIVE · 09:41:28</span></div><div className="grid gap-4 py-6 sm:grid-cols-[1.3fr_1fr] sm:gap-6"><div className="border border-white/10 p-5"><div className="flex justify-between"><span className="text-[10px] uppercase tracking-[.15em] text-stone/45">Operational health</span><CircleGauge size={17} className="text-gold" /></div><div className="mt-8 flex items-end gap-3"><span className="font-display text-5xl font-bold">94</span><span className="mb-2 text-xs text-gold">+12.4%</span></div><div className="mt-6 flex h-16 items-end gap-1">{[25,38,30,48,42,58,50,73,68,85,75,94].map((height, i) => <span key={i} className="flex-1 bg-gold/30 transition hover:bg-gold" style={{ height: `${height}%` }} />)}</div></div><div className="border border-white/10 p-5"><span className="text-[10px] uppercase tracking-[.15em] text-stone/45">Active systems</span><div className="mt-6 space-y-4">{[[Database, "Client intelligence"], [Sparkles, "AI automations"], [BarChart3, "Growth analytics"]].map(([Icon, label]) => { const Component = Icon as Icon; return <div className="flex items-center gap-3" key={label as string}><span className="flex h-8 w-8 items-center justify-center bg-gold/10 text-gold"><Component size={15} /></span><span className="text-xs text-stone/75">{label as string}</span><Check size={13} className="ml-auto text-gold" /></div>; })}</div></div></div><div className="grid grid-cols-3 gap-3 border-t border-white/10 pt-5">{[["24", "workflows live"], ["38h", "returned weekly"], ["3.4x", "operating leverage"]].map(([value, label]) => <div key={label}><div className="font-display text-2xl font-bold text-gold">{value}</div><div className="mt-1 text-[9px] uppercase tracking-[.12em] text-stone/40">{label}</div></div>)}</div></div>
        </div></div>
      </section>

      <section className="section-reveal relative overflow-hidden py-28 lg:py-40"><img src="https://images.pexels.com/photos/161853/golden-gate-bridge-san-francisco-bridge-architecture-9547.jpeg" alt="Architectural bridge at golden hour" className="absolute inset-0 h-full w-full object-cover opacity-20 grayscale" /><div className="absolute inset-0 bg-[linear-gradient(90deg,#0b1f3a_0%,rgba(11,31,58,.78)_52%,#0b1f3a_100%)]" /><div className="relative mx-auto max-w-[1280px] px-6 lg:px-10"><p className="eyebrow text-gold">Brand in action</p><h2 className="mt-7 max-w-[780px] font-display text-5xl font-bold uppercase leading-[.94] tracking-[-.05em] sm:text-7xl">More businesses.<br /><span className="text-gold">More freedom.</span><br />Leverage.</h2><div className="mt-12 flex max-w-[530px] items-start gap-5 border-l border-gold pl-5"><span className="mt-1 text-2xl text-gold">“</span><p className="text-lg leading-relaxed text-stone/75">The right system doesn’t replace the operator. It gives them room to operate at their highest level.</p></div></div></section>

      <section id="contact" className="section-reveal bg-gold py-20 text-navy lg:py-28"><div className="mx-auto flex max-w-[1280px] flex-col justify-between gap-10 px-6 lg:flex-row lg:items-end lg:px-10"><div><p className="eyebrow text-navy/60">Ready when you are</p><h2 className="mt-5 max-w-[700px] font-display text-4xl font-bold uppercase leading-[.95] tracking-[-.045em] sm:text-6xl">Build what your business is capable of.</h2></div><Link to="/get-started" className="group flex shrink-0 items-center gap-4 border border-navy px-7 py-4 text-[11px] font-bold uppercase tracking-[.18em] transition hover:bg-navy hover:text-gold">Get started <ArrowUpRight size={16} className="transition group-hover:translate-x-1 group-hover:-translate-y-1" /></Link></div></section>

      <footer className="bg-navy py-12"><div className="mx-auto max-w-[1280px] px-6 lg:px-10"><div className="flex flex-col justify-between gap-10 border-b border-white/10 pb-10 md:flex-row md:items-start"><div><Logo light /><p className="mt-5 max-w-[230px] text-xs leading-relaxed text-stone/45">Same operator. Greater possibilities.</p></div><nav className="grid grid-cols-2 gap-x-12 gap-y-4 sm:flex sm:gap-8">{navItems.map(item => <button key={item} onClick={() => scrollToSection(item.toLowerCase())} className="text-left text-[10px] font-bold uppercase tracking-[.18em] text-stone/60 transition hover:text-gold">{item}</button>)}<Link to="/admin/login" className="text-left text-[10px] font-bold uppercase tracking-[.18em] text-stone/60 transition hover:text-gold">{t("common.teamLogin")}</Link></nav></div><div className="flex flex-col justify-between gap-3 pt-7 text-[10px] uppercase tracking-[.14em] text-stone/30 sm:flex-row"><span>© {new Date().getFullYear()} Gomez Framework</span><span>Real businesses. Real results.</span></div></div></footer>
    </main>
  );
}
