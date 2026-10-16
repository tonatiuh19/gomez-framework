# Software Dev Agency Pricing Models, Recurring Revenue Structures & Agency Economics (2024-2026)

Context: notes for a small Mexico-based dev agency (US + MX clients; custom CRMs, WhatsApp, AI) designing setup fees, monthly fees and retainers. Research date: Oct 2026. Source quality flags: **[SURVEY]** = benchmark/survey data; **[VENDOR]** = vendor/agency marketing or a tool vendor's blog; **[TEMPLATE/LEGAL]** = contract template or law-firm guide; **[SECONDARY]** = aggregator citing someone else.

## 1. Pricing models and when each is used

### Takeaway
Fixed price fits frozen, documented scope (with a 15-25% risk margin built in); T&M / dedicated team fits evolving scope; retainers and subscriptions turn delivery into recurring revenue. Survey data (Promethean, secondary) suggests value-based and specialized/productized agencies earn markedly higher net margins (~18% and ~30%) than hourly billers (~13%). "Custom software as a subscription" (no/low upfront, monthly fee) is an emerging, mostly vendor-marketed model at ~$1.5k-2.5k/month entry points.

### Cited Findings
**Fixed price vs T&M**
- Fixed price "fits when the need is frozen and documented: the provider commits to a price, adding a 15 to 25% risk margin" (2026 consultancy article) [VENDOR] — [Kolonell, T&M vs fixed price 2026](https://kolonell.com/en/blog/time-and-materials-vs-fixed-price-software-project-2026)
- A software development agreement template offers a hybrid payment option: base fee plus hourly rate for changes [TEMPLATE] — [Contracko software development agreement](https://contracko.com/contract-templates/software-development-agreement)

**Value-based / specialized / hourly — margin evidence**
- Net margin of value-based pricing firms ~18% vs hourly-billed agencies 13%; specialized (narrowed-service) agencies ~30% net margin [SURVEY via SECONDARY; years not stated] — [Agiled roundup citing Promethean Digital Agency Industry Report](https://agiled.app/statistics/agency-profitability-statistics) (original: [Promethean Research Digital Agency Industry Report](https://prometheanresearch.com/digital-agency-industry-report/))
- Promethean's own page lists "services reduced (focused)" firms at ~30% net margin, described as "directional" [SURVEY] — [Promethean, How Profitable are Digital Agencies?](https://prometheanresearch.com/how-profitable-are-digital-agencies/)
- TMetric 2025 benchmarks (quoted by Swydo): specialist agencies 25-40% margins vs generalists 15-20% [VENDOR/SECONDARY] — [Swydo agency profitability guide](https://www.swydo.com/?p=21674)
- Agency hourly-rate distribution (US-centric digital agencies): 36% charge $175-199/hr, 32% charge $200-249/hr; 28% of agencies raised prices 2024→2025 [SURVEY via SECONDARY] — [Agiled citing Promethean](https://agiled.app/statistics/agency-profitability-statistics)

**Dedicated team / staff augmentation**
- Staff aug is typically priced as pay rate × (1 + markup); markups for IT/software roles cluster 30-50% (general staffing 30-75%); another vendor cites 35-65% depending on volume, scarcity, contract length; a Robert Half public contract (H-GAC) shows 70% markup on IT pay rates [VENDOR] — [Full Scale, staff augmentation pricing model](https://fullscale.io/blog/staff-augmentation-pricing-model/); [Kore1, IT staff augmentation cost](https://www.kore1.com/blog/it-staff-augmentation-cost/); [Second Talent](https://www.secondtalent.com/resources/staff-augmentation/)
- For US engineers roughly ~20 points of the markup go to employer burden, leaving thinner real margin [VENDOR] — [Full Scale, staff augmentation cost](https://fullscale.io/blog/staff-augmentation-cost/)
- Nearshore bill rates 2026: LATAM senior $50-90/hr; nearshore developer $30-90/hr overall; LATAM $20-85/hr; US senior $150-250/hr [VENDOR] — [Hauerpower nearshore cost 2026](https://www.hauerpower.com/en/insights-posts/cost-of-nearshore-software-development-2026); [Empat nearshore cost 2026](https://www.empat.tech/blog/nearshore-software-development-cost-2026); [Trio nearshore rates](https://trio.dev/nearshore-software-development-rates/)
- Mexico: local nearshore rates ~$25-50/hr vs $80-150/hr US [VENDOR] — [1840 & Co Mexico guide 2026](https://www.1840andco.com/blog/nearshore-software-development-in-mexico); GoodFirms directory median for Mexican software firms ~$37/hr [DIRECTORY] — [GoodFirms Mexico](https://www.goodfirms.co/directory/country/top-software-development-companies/mx)
- Mexico employer costs run 36-44% above base salary once mandatory contributions are included; senior dev salaries ~$66k-90k/yr (vendor salary guide) [VENDOR] — [Trio Mexico salary guide](https://trio.dev/?p=12046)
- Contractor in Mexico for US company: ~$4,800-11,200/month by seniority (citing DistantJob 2025) [VENDOR] — [Omnivoo cost to hire developers Mexico 2026](https://omnivoo.com/blog/cost-to-hire-developers-mexico-2026)

**Custom software as a subscription (build + monthly, no/low upfront)**
- "The Agency" (Symph): monthly rate, no large upfront build fee, fast first version + monthly improvements; starts at $1,500/month; price driven by integrations, users, workflow complexity, desired monthly improvement [VENDOR] — [agency.symph.co](https://www.agency.symph.co/)
- Byteex: $2,500/month while building, then $29/month once complete (hosting, domain, SSL, uptime monitoring); usage-scaling third-party costs (AI tokens, paid APIs) billed at cost on top; client "never touch[es] the code" (agency hosts/owns ops); cancel/up/downgrade monthly [VENDOR] — [Byteex custom software subscription](https://byteex.co/services/custom-software)
- ELCA (Swiss): SME monthly subscription including hosting, maintenance, support; "often with no upfront investment"; lower monthly fee if client pays upfront; software is client-owned [VENDOR] — [ELCA agentic custom build for SMEs](https://www.elca.ch/agentic-custom-build-smes)
- South African market example: Codehesion (sponsored press) pitches businesses moving from R40,000 SaaS subscriptions to custom builds [VENDOR/ADVERTORIAL] — [BusinessTech](https://businesstech.co.za/news/industry-news/852034/south-african-businesses-are-ditching-r40000-software-subscriptions-heres-what-theyre-doing-instead/)

**AI-specific models**
- AI agencies commonly use one-time setup fee + recurring retainer for monitoring/maintenance; one calculator ties retainer to setup fee as annual %: ~5% (basic monitoring), ~12% (standard), ~20% (premium), justified by prompt drift, model deprecations, API changes [VENDOR tool] — [TestMu AI agency pricing calculator](https://www.testmuai.com/free-online-tools/ai-agency-pricing-calculator/)
- Outcome-based pricing shifts volume and cost risk entirely onto the agency; flat fees built on single-prompt assumptions lose margin because agentic workflows multiply model calls [VENDOR] — [ManoByte, how AI agents are priced](https://www.manobyte.com/growth-strategy/how-are-ai-agents-priced); [Digital Applied, Sept 2026](https://www.digitalapplied.com/blog/pricing-ai-retainer-model-costs-cents-per-task)

### Inferences
- For a small specialized shop (CRM + WhatsApp + AI), the margin evidence favors productized/value-anchored offers over hourly billing; specialization is the strongest margin lever in the Promethean data.
- Mexico cost base (~$25-50/hr local market, employer burden +36-44%) vs US agency rates ($175-249/hr) leaves room to price US clients at nearshore-premium rates ($50-90/hr equivalent) with healthy delivery margin; MX clients will anchor to the lower local band.
- Subscription model works best when the agency hosts/operates the system (Byteex-style) so the monthly fee is defensible and churn is costly; it requires explicit minimum terms or buyout clauses to recover build cost.

### Gaps
- No independent survey found on adoption share of each pricing model among dev agencies (fixed vs T&M vs retainer split). Accelerance, SoDA, Clutch pricing-model splits not found in accessible sources.
- No credible data on revenue-share/equity deals for agencies (frequency, typical %); only anecdotal mentions — not included.
- Subscription-model contract terms (minimum term, buyout price) not documented in sources found.

## 2. Setup / implementation / onboarding fees

### Takeaway
No standard; SaaS-world references put implementation at roughly 15-60% of first-year subscription value (30-45% typical mid-market), weakly sourced. For AI/automation agencies setup is priced by workflow complexity and integrations, with the retainer often derived from it.

### Cited Findings
- Implementation runs 15-60% of first-year subscription value depending on complexity/org size; mid-market enterprise SaaS averages 30-45%; complex vertical solutions 60-80% [VENDOR, unverified underlying studies] — [CloudNuro SaaS TCO](https://www.cloudnuro.ai/blog/saas-tco); [Omni Online Strategies, implementation fee comparison](https://omnionlinestrategies.com/blog/saas-implementation-fee-comparison)
- Enterprise implementations may require professional services of 50-200% of first-year software cost (outlier) [VENDOR] — [Monetizely procurement guide](https://www.getmonetizely.com/articles/procurement-guide-how-are-subscription-billing-amp-revenue-management-platforms-priced-for-enterprises)
- Gartner (as cited by Monetizely) says enterprise SMP implementations add 20-40% to first-year expenses [SECONDARY] — [Monetizely](https://www.getmonetizely.com/articles/how-are-saas-management-platforms-priced-for-enterprise-procurement)
- Amortization example: $30k implementation on 3-year deal = $10k/year effective [VENDOR] — [Omni Online Strategies, SaaS TCO](https://omnionlinestrategies.com/blog/saas-total-cost-of-ownership)
- AI setup fees depend on workflow complexity, number/weight of third-party integrations, and client type [VENDOR tool] — [TestMu AI agency pricing calculator](https://www.testmuai.com/free-online-tools/ai-agency-pricing-calculator/)

### Inferences
- A practical structure: setup fee ≈ 25-50% of first-year recurring value for SMB custom CRM/WhatsApp deployments, or waive/reduce it in exchange for a 12-24 month minimum term (subscription model). This is an inference, not a sourced benchmark.

### Gaps
- No survey data on setup fees specific to custom-software agencies or WhatsApp/CRM integrators. Figures above are SaaS-vendor context.

## 3. Ongoing maintenance & support, hosting markup, pass-through costs

### Takeaway
Annual maintenance commonly budgeted at 15-25% of initial build cost; a 2026 DACH sample shows median ~21-26%. Retainers by complexity: ~$1k-3k/mo simple, $3k-8k mid, $8k-20k+ complex. Pass-through markups cluster 15-30% (hosting 20-40%; AI tokens 30-50% in vendor guidance); WhatsApp moved to per-message billing on July 1, 2025.

### Cited Findings
**Maintenance as % of build**
- 15-20% of original development cost/year as long-standing rule of thumb ($200k build → $30-40k/yr) [VENDOR] — [CodeStringers](https://www.codestringers.com/articles/software-maintenance-costs-explained)
- 15-25% of initial development cost/year; adjust by criticality, tech stability, SLA; in one case a flat 20% had to be raised to 35% due to tech debt [VENDOR, Jan 2026] — [Edana](https://edana.ch/en/2026/01/03/estimating-software-maintenance-costs-the-forgotten-key-to-total-cost-of-ownership/); also 15-25% at [Axented](https://www.axented.com/blog-posts/software-maintenance-cost-what-to-budget-after-launch)
- 2026 benchmark of 24 DACH SaaS products: median annual maintenance 24% of build cost in year 1, 21% year 2, 26% year 3; quiet internal apps ~10-16%; regulated/fast-growing 35-60% (small directional sample) [SMALL SURVEY by VENDOR] — [Wavect DACH benchmark](https://wavect.io/blog/software-maintenance-cost-benchmark-dach-saas/)
- Older "maintenance = 67-90% of lifecycle cost" figures measure lifecycle share, not annual % of build — don't conflate [ACADEMIC/SECONDARY] — [CodeProject thread](https://www.codeproject.com/Messages/3553454/unit-tests)

**Monthly support retainer / SLA tiers**
- Monthly retainer ranges (citing Wednesday.is benchmark): simple apps $1,000-3,000/mo; mid-complexity enterprise apps $3,000-8,000/mo; complex multi-integration platforms $8,000-20,000+/mo (May 2026) [VENDOR] — [Essential Designs, support retainers vs project-based](https://www.essentialdesigns.net/news/software-support-retainers-vs-project-based-engagements-which-model-works-best)
- Managed IT tiers example: Bronze $250/mo, Silver $750/mo (adds 24/7 monitoring), Gold $1,850/mo (dedicated engineer) [VENDOR] — [Cari.net managed services](https://cari.net/services/managed/)
- Hours-bank tiers (government consultancy): Silver 20 h, Gold 40 h, Platinum 80 h/month; up to one month of unused hours may roll over [VENDOR price sheet, 2024] — [MPWMD board packet, Accela exhibit](https://mpwmd.net/asd/board/boardpacket/2024/06172024/13/Item-13-Exh-13-A.pdf)
- Website care-plan tiers: base routine maintenance $1,000/mo falling to $800/$750/$700 at higher tiers, with discounted bundled hours [VENDOR] — [Visceral](https://www.thisisvisceral.com/?p=797)
- Percentage-of-license maintenance tiers (Sage MAS90/200 consultant example): Bronze 18%, Silver 20%, Gold 25% of license value annually [VENDOR] — [S-Consult](https://s-consult.com/tag/maintenance-fees/)
- Higher tiers differentiate by response time, after-hours coverage, named engineer — e.g., Polarion Bronze has no phone support, Silver adds phone + 2nd contact [VENDOR TERMS] — [Siemens Polarion maintenance terms](https://www.plm.automation.siemens.com/media/global/de/Polarion-MNT-V1-0-English_tcm53-39191.pdf)
- Practitioner warning: fixed monthly hour allotments can misalign agency/client incentives; some move to outcome-based retainers [FORUM] — [UK Business Forums thread](https://www.ukbusinessforums.co.uk/threads/digital-agencies-how-do-you-calculate-ongoing-support-and-maintenance-fees.317630/)

**Hosting / DevOps markup**
- Typical agency hosting markup 20-40% above wholesale (e.g., $20 wholesale → $30-35) [VENDOR] — [Kinsta agency hosting revenue](https://kinsta.com/blog/agency-hosting-revenue/)
- Critique: agencies often price hosting at 2-3× reseller cost, which breaks once a senior dev spends an afternoon on an incident — price the support labor, not just the markup [VENDOR, Apr 2026] — [StackHarbor, pricing recurring hosting revenue](https://stackharbor.com/en/blog/2026-04-11-pricing-recurring-hosting-revenue/)

**Third-party pass-through**
- Pass-through expense markups typically 15-30%, covering the internal handling work [VENDOR/consultant] — [Parakeeto pass-through expenses](https://www.parakeeto.com/pass-through-expenses/)
- Generic cost-plus markup typically 20-30% [VENDOR] — [Elorus cost-plus pricing](https://www.elorus.com/blog/cost-plus-pricing-model/)
- AI tokens: per-token pass-through with "30-50% markup on API costs"; example of 10 clients at $2,000/mo with cloud API costs avg $800/client (range $200-3,000) → gross margin swinging 25-60% (Feb 2026, by a fine-tuning vendor — biased toward self-hosting) [VENDOR] — [Ertas AI agency pricing strategy](https://www.ertas.ai/blog/ai-agency-pricing-strategy)
- Markup must be disclosed or pass-through "reads as a hidden fee"; recommended for large volatile workloads; flat fees need price-adjustment clause + quarterly cost review; hard token caps per workflow; caching saves 50-90% on input [VENDOR] — [Digital Applied, Sept 2026](https://www.digitalapplied.com/blog/pricing-ai-retainer-model-costs-cents-per-task); [Blck Alpaca pricing models](https://blckalpaca.at/en/knowledge-base/ai-agents/ai-agents-for-marketing-agencies/pricing-modelle-agent-infrastruktur)
- Digiday: agencies grappling with economics of the AI token as a new cost line [PRESS] — [Digiday](https://digiday.com/marketing/agencies-grapple-with-economics-of-a-new-marketing-currency-the-ai-token/)
- WhatsApp: Meta switched from conversation-based to per-message (per delivered template) billing on July 1, 2025; service (customer-initiated window) messages free; rates by category (marketing/utility/authentication), recipient country and, for utility/auth, monthly volume tiers; Mexico marketing rates were lowered effective Oct 1, 2025 [PRIMARY] — [Meta WhatsApp pricing docs](https://developers.facebook.com/docs/whatsapp/pricing)
- Mexico per-message figures conflict across third-party sites: ~$0.0436 marketing / $0.0085 utility (undated); ~$0.05 / $0.015 (undated); a 2026 guide ~$0.011 / $0.002 — verify against Meta's current rate card [VENDOR, conflicting] — [Spur WhatsApp pricing guide 2026](https://www.spurnow.com/blogs/whatsapp-business-api-pricing-explained); [respond.io](https://respond.io/blog/whatsapp-pricing); [Sent.dm](https://docs.sent.dm/docs/guides/whatsapp-pricing)
- BSP markups: Meta's fee is identical across providers; some BSPs add ~20% per message, others a flat platform fee; WATI cited at ~10% markup tier [VENDOR] — [Whapi BSP hidden costs 2026](https://whapi.cloud/blog/whatsapp-bsp-pricing-hidden-costs-2026); [Telnyx](https://telnyx.com/resources/whatsapp-business-api-cost)
- Usage-scaling third-party costs (tokens, paid APIs) billed at cost on top of subscription [VENDOR] — [Byteex](https://byteex.co/services/custom-software)

### Inferences
- For a CRM/WhatsApp/AI stack: monthly fee = support/SLA tier (priced on expected hours + margin) + hosting (with 20-40% markup or bundled) + metered pass-through (WhatsApp messages, LLM tokens) at cost +15-30% disclosed, ideally with an included allowance and overage, plus a repricing clause because Meta and LLM vendors change rates (e.g., Meta's Oct 2025 Mexico change).
- Using 15-25% of build/yr for maintenance: a $30k CRM build implies ~$375-625/month baseline maintenance before SLA, hosting and pass-through.

### Gaps
- A widely repeated tier example (Bronze $1,200 / Silver $2,800 / Gold $5,500 per month for a custom-software agency) appeared in a search summary but its source could not be verified — excluded.
- No independent survey of SLA response-time norms for small dev agencies.
- No authoritative current Mexico WhatsApp per-message rate captured (Meta rate card is CSV/PDF; third-party figures conflict).

## 4. Agency economics: margins, utilization, blended rate, payment schedules, change orders, IP

### Takeaway
Digital agencies net ~13% after tax (2025; dev agencies ~11%), with small studios (<10 FTE) highest at ~19%. Project/delivery margin targets are ~35% actual average (Promethean) vs 50-60% target (Parakeeto). Billable utilization averages 66-69% (SPI) vs 70-80% optimum. Deposits of 30-50% with milestone payments and signed change orders are standard; full IP assignment carries a 0-15% premium vs license (one source).

### Cited Findings
**Margins**
- 2025 average after-tax net margin 13% (down from 14% in 2024); long-run avg ~15% since 2015; by size: studio (0-9 FTE) 19%, small (10-24) 12%, medium (25-49) 9%, large (50+) 8%; by type: design 18%, blended 13%, marketing 13%, development 11%; bands: <10% below avg, 10-15% normal, 15-20% strong, 20%+ excellent [SURVEY] — [Promethean, How Profitable are Digital Agencies?](https://prometheanresearch.com/how-profitable-are-digital-agencies/)
- Average project margin 35% (37% where engagement sizes grew, 30% where they shrank); only 59% of agencies track project margin; avg revenue $4.43M (dev agencies $9.11M, ~$1.0M profit) [SURVEY, 2026 State of Digital Services] — [Promethean](https://prometheanresearch.com/how-profitable-are-digital-agencies/); [Promethean 2026 State of Digital Services](https://prometheanresearch.com/2026-state-of-digital-services-digital-agency-industry-research/)
- Note: Agiled cites the 2026 survey as 119 agency leaders and small-agency (10-24 FTE) net margin ~15%, conflicting with Promethean's own page (12%) — prefer primary [SECONDARY conflict] — [Agiled](https://agiled.app/statistics/agency-profitability-statistics)
- Parakeeto (agency-profitability consultancy) targets: delivery margin 50-60%, overhead 20-30% of AGI, operating profit 20-30%; US agencies' delivery margins typically 40-60% [CONSULTANT framework, 2025] — [Parakeeto Ep. 162](https://www.parakeeto.com/blog/the-problem-with-benchmarking-and-what-to-do-instead-with-marcel-petitpas-ep-162/); [Predictable Profits](https://predictableprofits.com/11-metrics-to-improve-efficiency-in-agencies/)
- Gross margins often 40-60% range (general guide) [VENDOR] — [Swydo](https://www.swydo.com/?p=21674)
- Net margin of 20%+ generally healthy; below 10% fragile [VENDOR] — [Vendasta](https://www.vendasta.com/blog/marketing-agency-profit-margins)

**Utilization / blended rate / profit per project**
- SPI 2025 PS Maturity Benchmark (2024 data, 403 orgs): billable utilization 68.9% vs 75% benchmark; EBITDA 9.8% (down from 15.4%) [SURVEY] — [Workday summary](https://blog.workday.com/en-us/4-make-or-break-priorities-professional-service-firms-2025.html); [MarketScale](https://www.marketscale.com/industries/business-services/professional-services-ebitda-fell-to-a-five-year-low-of-98-in-2024-and-firms-are-still-closing-the-gap)
- SPI 2026 edition (2025 data, 509 firms): utilization 66.4% (lowest in survey history); top "Level 5" orgs >80%; EBITDA 9.9% vs 5-yr avg 13.8% [SURVEY] — [Deltek on SPI](https://www.deltek.com/resources/articles/professional-services-benchmarks/); [Diabsolut](https://diabsolut.com/spi-benchmark-2026/)
- SPI historically found 70-80% utilization maximizes profitability [SURVEY] — [SPI, Truth about billable utilization](https://spiresearch.com/the-truth-about-billable-utilization/)
- Utilization target for production teams ~72% (attributed to Promethean) [SECONDARY] — [Agiled](https://agiled.app/statistics/agency-profitability-statistics)
- Core agency profitability metrics: Average Billable Rate (ABR), Average Cost Per Hour (ACPH), Utilization (delivery hours ÷ capacity); Parakeeto argues absolute benchmarks are misleading [CONSULTANT] — [BugHerd x Parakeeto](https://bugherd.com/blog/how-to-fix-your-agencys-profitability-problems-in-2025); [Parakeeto Ep. 133](https://parakeeto.com/blog/mastering-utilization-and-capacity-planning-for-agency-profits-ep-133)
- Agencies apply 30-50% markup on labor cost before other items [VENDOR] — [Parakeeto agency fee calculator](https://parakeeto.com/blog/agency-fee-calculator)
- Revenue per employee ~$172k (2023, Promethean via secondary) [SECONDARY] — [Agiled](https://agiled.app/statistics/agency-profitability-statistics)

**Payment schedules**
- Deposit 20-50% recommended, with smaller/shorter projects taking larger % deposits [CONSULTANT] — [Sakas & Company](https://sakasandcompany.com/project-milestones-and-deposits/)
- Many agencies use 50% upfront / 50% on delivery for small projects (<$2,000) [VENDOR] — [Really Good Designs](https://reallygooddesigns.com/upfront-payment-charge/)
- Example web project schedule (2026): 40-50% at signature, 20% design approval, 20% after testing, 10-20% at go-live; agency never advances more than one stage unpaid [VENDOR] — [Kolonell, negotiating web agency contract 2026](https://kolonell.com/en/blog/negotiating-web-agency-client-contract-2026)
- UK legal guide: upfront % then stage payments tied to wireframes, prototype, beta, handover [LEGAL] — [Sprintlaw UK payment terms](https://sprintlaw.co.uk/articles/payment-terms-for-uk-app-development-agencies/)
- Risk of 50/50: owners report delays collecting the final 50%; milestone payments reduce this; make deposit clearance a precondition to start [CONSULTANT] — [Sakas & Company](https://sakasandcompany.com/project-milestones-and-deposits/)

**Change orders**
- Approved changes documented in Change Order signed by both parties, specifying description, added cost, timeline impact, updated milestones; template includes minor-change allowance [TEMPLATE] — [Contracko](https://contracko.com/contract-templates/software-development-agreement)
- Written scope (features, revisions, exclusions) makes out-of-scope work a priced change order [VENDOR] — [Kolonell](https://kolonell.com/en/blog/negotiating-web-agency-client-contract-2026)

**IP ownership & pricing**
- Full IP assignment "costs 0 to 15% more" than a license (French-law context, 2026) [VENDOR/LEGAL, single source] — [Kolonell, who owns the source code 2026](https://kolonell.com/en/blog/who-owns-the-source-code-ip-contract-2026)
- Common structure: client owns project-specific deliverables; agency retains pre-existing/background IP, tooling, pipelines, accelerators (licensed to client); SaaS-style hosted products may stay agency-owned with license only [LEGAL] — [Sprintlaw UK licensing](https://sprintlaw.co.uk/articles/licensing-agreements-for-uk-software-development-agencies/); [Sprintlaw NZ](https://sprintlaw.co.nz/articles/who-owns-code-designs-and-other-client-work-in-a-new-zealand-app-development-agency/)
- Vague "reusable components" clauses are risky; separate client materials, pre-existing agency IP, new project IP, third-party components [VENDOR] — [Wavect proposal teardown](https://wavect.io/blog/software-agency-proposal-teardown/)
- CRM dispute example: client couldn't migrate own customer data without agency permission; recommend client-accessible repos and defined handover [VENDOR] — [NewPath Web](https://www.newpathweb.com.au/?p=7279)

### Inferences
- At ~$9M avg revenue, Promethean's "development" bucket is much larger than a small Mexico shop; the studio (<10 FTE) 19% net figure is the more relevant comparator.
- Simple target model for the agency: price so delivery margin ≥50% (labor cost × ~2 = price), plan on ~65-75% utilization of billable staff, keep overhead ≤30% → 15-25% net.
- Retaining background IP (CRM/WhatsApp framework) and licensing it lets the agency both discount builds and justify recurring license/subscription fees; offer full assignment of client-specific code as standard, with buyout of the framework license at a premium.

### Gaps
- SoDA, Agency Management Institute, Productive.io, Accelerance and Clutch numeric benchmarks were not retrieved (paywalled or not surfaced). Promethean sample size not stated on its primary page.
- No Mexico-specific agency margin/utilization benchmarks found.

## 5. Risk pricing in fixed bids and scope creep

### Takeaway
Fixed bids commonly carry 10-30% contingency (15-25% most cited), sized to novelty/ambiguity, kept as a separate reserve line rather than padded into hours; undefined scope is the main cause of fixed-price losses.

### Cited Findings
- Fixed-price risk margin 15-25% [VENDOR, 2026] — [Kolonell](https://kolonell.com/en/blog/time-and-materials-vs-fixed-price-software-project-2026)
- Pricing calculator: pad hours 10-25% for uncertainty plus 15-25% cushion for out-of-scope requests/revisions [VENDOR tool] — [Agiled project pricing calculator](https://agiled.app/tools/project-pricing-calculator)
- Buffer 15-30%: tighter for familiar well-defined work, wider for ambiguous/new [VENDOR tool] — [Bushe project price calculator](https://bushe.co/tools/project-price-calculator/)
- Freelancers on Reddit: quantify major risks then add 10-20% depending on complexity [FORUM] — [Reddit snapshot](https://reddit.sentinel-team.org/posts/1rpvirn/snapshots/2026-03-11T09%3A56%3A36.675Z)
- QSM: fixed-price contracts need more management reserve than T&M; use Monte Carlo to pick a confidence level for the committed figure (2024) [ESTIMATION FIRM] — [QSM, quantifying software project risk](https://qsm.com/blog/2024/quantifying-and-managing-software-project-risk)
- Keep contingency as a separate line — added days get absorbed into "normal" budget [PRACTITIONER] — [Collected Notes, contingency explained](https://collectednotes.com/gwelr/contingency-explained-to-our-customers); [CMAP, contingency in quotes](https://www.cmap.io/blog/including-a-contingency-in-your-quote)
- Construction analogy: 5-10% simple/well-defined, 15-20%+ complex/unsettled [NON-SOFTWARE] — [Zigaflow glossary](https://zigaflow.com/resources/glossary/contingency)

### Inferences
- For WhatsApp/AI integrations (third-party API dependency, Meta template approval, LLM non-determinism) the upper band (20-30%) is defensible; for repeat CRM builds on own framework, 10-15%.
- Pair contingency with a paid discovery phase, written exclusions, a minor-change allowance and signed change orders billed at T&M rate.

### Gaps
- No survey data on actual fixed-bid overrun rates for small agencies or on how often contingency is disclosed vs hidden.
