# Prompt — Gompilot.com: landing page + pricing model

> Paste everything below the line into the new project's Claude session. Put
> `docs/social-module-port.md` in the new repo first; this prompt refers to it.

---

You are building the public marketing site for **Gompilot** (gompilot.com). This first milestone is the
**landing page and the pricing model/page**. The product app itself, a social module already built
elsewhere and documented in `docs/social-module-port.md`, will be ported later. Read that file first so the
landing promises only what the product does or will do on the stated roadmap.

## 1. What Gompilot is

**Gompilot is the AI copilot for social media.** One place to connect a brand's Facebook and Instagram, create
scroll-stopping content with AI (images, carousels, Reels, Stories, captions), plan it on a calendar, get approval,
and publish automatically.

- **Who it's for:** small businesses, creators, marketing agencies managing many clients, and franchise/multi-location brands.
- **Primary languages:** English and Spanish (Mexico/LatAm and the US Hispanic market are a core audience). Every string is bilingual from day one.
- **Pitch in one line:** "Your brand's content team, on autopilot." Spanish: "Tu equipo de contenido, en piloto automático."
- **Pillars** (use these for sections):
  1. **Connect.** One click to connect Facebook Pages and Instagram. Each client's accounts stay separate.
  2. **Create.** AI Studio: a canvas editor plus image, video and caption generation with the best models (Flux, Ideogram, Recraft, Veo, Kling) and Claude for copy.
  3. **Plan.** A visual calendar for posts, carousels, Reels and Stories; drag to reschedule; phone previews.
  4. **Approve.** Optional approval flow per client, so agencies stay in control.
  5. **Publish.** Automatic publishing at the right time, with retries; alerts if an account needs reconnecting.
  6. **Grow.** Insights, best time to post, a unified comment inbox with AI replies, and monthly AI content plans.
- **Status labels:** mark features as "Live" or "Coming soon" honestly.
  - Live in phase 1: connect, publish, schedule, approval.
  - Coming soon: calendar, Studio, AI video, insights, inbox.
  - Fine for a waitlist launch, but never fake numbers, logos or testimonials. Use clearly marked placeholders I'll replace.

## 2. Design direction: better than fal.ai

Study the *feel* of https://fal.ai: dark, confident, dense with real generated media, a model-gallery energy,
crisp typography, fast. **Do not copy** its layout, copy, colors, illustrations or assets. Gompilot must be
**more emotional, more creative and more social**: fal.ai sells to developers; we sell to brand owners who want to
look amazing online.

### Concept: "Mission control for your brand"

A copilot cockpit meets a living social feed.

**Visual language**
- Deep-space dark base (near-black with a subtle blue tint) plus one electric signature gradient, for example violet → magenta → warm orange, evoking Instagram energy without copying it.
- Glassy panels, fine 1px borders and soft glows. Use noise/grain to avoid flat gradients.
- Typography: a bold, characterful display font for headlines (e.g. "Clash Display", "Cabinet Grotesk" or "Satoshi" via Fontshare or similar free licenses) plus a clean UI sans. Use huge, tight headlines.
- Generous motion that always has a purpose. Respect `prefers-reduced-motion`.

**Signature moments (make these unforgettable)**
1. **Hero: "the living feed".**
   - Headline left, and on the right a 3D-tilted stack of phone mockups, each showing an Instagram-style post, Reel or Story that "generates" in front of you: prompt text types → image resolves from blur/noise → caption writes itself → a "Scheduled · Tue 7:30 PM" chip snaps in → "Published ✓".
   - Loop through 3–4 brands: a taquería, a gym, a real estate agent, a skincare brand.
   - CTA: "Start free". Secondary: "See it in action" (scrolls to the demo).
2. **Infinite content wall.** A masonry marquee of AI-generated posts, Reels and Stories, in two rows moving in opposite directions. Pause on hover; each tile shows the model used ("Flux", "Veo") as a small chip. This is our answer to fal.ai's gallery, but social-native.
3. **Interactive mini-Studio demo.**
   - The visitor picks a business type and a vibe, clicks "Generate", and sees a pre-rendered (no live API cost) carousel plus caption appear with a satisfying animation.
   - Then a "Drag it to the calendar" interaction drops it onto a mini week calendar.
4. **Copilot timeline section.** A horizontal scroll-pinned story of a week on autopilot: Monday the plan is generated, Tuesday the client approves from their phone, Wednesday a Reel goes live, Friday the insights. Use scroll-linked animation.
5. **Agency section.** A multi-client switcher UI mock (workspaces with avatars, approval badges) showing "manage 50 clients like 5".
6. **Model marketplace strip.** Logos and names of the AI models we use, with what each is best for. Be truthful; use names only, not trademarks we lack rights to.
7. **Final CTA.** A huge gradient headline, an email/waitlist field and a confetti burst of tiny posts on submit.

**Quality bar**
- Lighthouse ≥ 95 on Performance, Accessibility, Best Practices and SEO, on mobile.
- LCP < 2.0 s. No layout shift.
- Videos: lazy-loaded, muted, `playsinline`, poster frames, AV1/WebM with MP4 fallback.
- Mobile-first. The hero must be stunning on a phone (stacked, single phone mockup).
- WCAG AA contrast, keyboard navigation, visible focus, semantic landmarks, alt text.
- SEO:
  - per-page meta and Open Graph/Twitter cards (generate an OG image);
  - `hreflang` en/es, sitemap.xml and robots.txt;
  - JSON-LD (`Organization`, `SoftwareApplication` with `offers`, `FAQPage`).
- Analytics-ready: a single `track(event)` helper; no vendor lock-in yet.

## 3. Pages and sections

- **`/` (Landing):**
  - Nav: logo, Product, Studio, Agencies, Pricing, Log in, Start free.
  - Hero.
  - Social proof bar (placeholder).
  - Content wall.
  - The 6 pillars as a bento grid with micro-animations.
  - Interactive mini-Studio.
  - Copilot timeline.
  - Agencies.
  - Model strip.
  - Pricing teaser.
  - FAQ.
  - Final CTA.
  - Footer: product, company, legal, language switch, socials.
- **`/pricing`:** see section 4.
- **`/es/...`:** full Spanish versions (or i18n with locale prefix). Spanish copy must be natural Mexican Spanish, not a literal translation.
- **Legal stubs** (needed for Meta App Review later): `/privacy`, `/terms` and `/data-deletion`. Include clear instructions for how a user deletes their data and disconnects Meta.
- **Waitlist/lead capture:**
  - API endpoint storing email, name, business type, number of brands, language and UTM parameters;
  - honeypot and rate limit;
  - confirmation email via Resend.

## 4. Pricing model (design it, then build the page)

**The model is subscription plus AI credits.**
- Plans limit **workspaces (brands)**, **connected social accounts**, **team seats** and **monthly AI credits**.
- Publishing and scheduling are unlimited on every paid plan, because they are cheap for us and that is where the value is felt.
- AI generation consumes credits because fal.ai and Claude cost us real money.

**Starting proposal** (USD; MXN pricing shown on `/es` with local rounding). Validate the margins in a table before finalizing:

| Plan | Price/mo (yearly −20%) | Brands | Social accounts | Seats | AI credits/mo | Key features |
|---|---|---|---|---|---|---|
| **Free** | $0 | 1 | 2 | 1 | 50 | Scheduling, 10 scheduled posts/mo, Gompilot watermark on AI images |
| **Creator** | $19 | 1 | 4 | 1 | 600 | Unlimited scheduling, Studio, AI captions, best-time suggestions |
| **Pro** | $49 | 3 | 12 | 3 | 2,000 | AI video (Reels), content plans, approval flow, insights |
| **Agency** | $149 | 15 | 60 | 10 | 7,000 | Client workspaces, client approval links, white-label PDF reports, priority publishing |
| **Enterprise** | Custom | Unlimited | Unlimited | Unlimited | Custom | SSO, SLA, dedicated support, custom models |

**Credit costs** (show these as a transparent table on the page):
- caption or hashtags: 1
- image (Flux/Ideogram): 4
- upscale or background removal: 2
- 5-second AI video clip: 60
- monthly AI content plan: 20

**Credit packs:**
- 1,000 credits for $10;
- 5,000 for $40.

Credits reset monthly; pack credits roll over for 12 months.

**Before building, deliver a short pricing rationale:**
- estimated cost per credit, using current fal.ai and Claude prices (look them up, don't guess);
- gross margin per plan at 100% credit usage, with a target of at least 70%;
- the competitor landscape (Buffer, Later, Hootsuite, Metricool, Canva) and where we undercut or out-feature them.

Adjust the numbers if the margins don't hold, and tell me what you changed and why.

**Pricing page UX**
- Monthly/yearly toggle with an animated price change.
- Plan cards, with Pro highlighted as "Most popular".
- A full comparison table with sticky header and grouped rows.
- A **credit calculator**: sliders for posts, images and Reels per month → recommended plan.
- Agency ROI blurb.
- Pricing FAQ.
- "Start free" CTAs.
- Prices come from one typed config (`shared/pricing.ts`) used by both the page and, later, Stripe product sync. Never hard-code prices in components.

## 5. Tech and engineering rules

- **Stack:** React + Vite + TypeScript + Tailwind + shadcn/ui, Express API on Vercel serverless (all API logic inline in `api/index.ts`), MySQL/TiDB, Redux Toolkit with `createAsyncThunk` for all data fetching. Components never call axios/fetch directly. Use npm only. These are the same conventions as `docs/social-module-port.md`.
- **Animation:** Framer Motion (or Motion One) for UI, plus GSAP ScrollTrigger only for the pinned timeline. Keep the JS budget for `/` under ~180 KB gzipped (code-split the demo and the timeline).
- **Media:**
  - optimized images (AVIF/WebP, `srcset`);
  - a `/public/showcase` folder with a manifest file describing each tile (type, brand, model, src, poster).
  - Generate placeholder showcase media yourself with tasteful gradients or noise, or leave clear TODO slots. Never ship stock images with unknown licenses.
- **Organization:**
  - Components: `client/components/landing/*`.
  - Copy lives in i18n files (`client/locales/{en,es}`), not in JSX.
  - Theme tokens live in `global.css` / the Tailwind config: one signature gradient token, glow and glass utilities.
- **Tests:** unit tests for the pricing config (plan limits, yearly math, credit calculator recommendation) and an API test for the waitlist endpoint (validation, honeypot, rate limit).
- **Deliver incrementally**, in this order:
  1. design tokens plus a static hero, so I can approve the look early;
  2. the remaining landing sections;
  3. pricing rationale plus page;
  4. i18n Spanish;
  5. SEO, legal pages and waitlist.

## 6. Before you start

Ask me only the questions that change the build. Give answer options for each and mark your recommendation:
- brand colors and logo (or should you design a wordmark?);
- waitlist vs. open sign-up at launch;
- show MXN pricing on `/es` or USD everywhere.

Then propose the section-by-section wireframe in text and the design tokens, and start with the hero.
