import { useId, useState, type ReactNode } from "react";
import { CircleHelp } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

/** Hard / technical terms shown with a ? legend on hover. */
export const DISCOVERY_GLOSSARY: Record<
  string,
  { term: string; body: string }
> = {
  "magic-link": {
    term: "Magic link",
    body: "A one-tap login link sent by email or SMS. No password to remember — open the link and you are signed in.",
  },
  "magic link": {
    term: "Magic link",
    body: "A one-tap login link sent by email or SMS. No password to remember — open the link and you are signed in.",
  },
  "soft-warn": {
    term: "Soft-warn",
    body: "The system says “this phone or email already exists” but still lets you save. Useful when duplicates are sometimes intentional.",
  },
  "hard-block": {
    term: "Hard-block",
    body: "The system refuses to create a second record with the same phone or email. Strictest way to prevent duplicates.",
  },
  "merge fields": {
    term: "Merge fields",
    body: "Blanks in a saved message template that fill automatically — like {{first_name}} or a portal link — so every send is personalized.",
  },
  "white-label": {
    term: "White-label",
    body: "Reselling a version of this software under your own brand to other companies. Usually a later-phase goal, not required to launch.",
  },
  softphone: {
    term: "Softphone",
    body: "Make and take business calls from your laptop or browser. The call still logs on the person’s record in the CRM.",
  },
  otp: {
    term: "OTP",
    body: "One-time passcode — a short code sent by SMS or email that you enter to sign in. Safer than remembering another password.",
  },
  crm: {
    term: "CRM",
    body: "Your shared list of people and history — who they are, notes, messages, and status. Not a personal phone or private spreadsheet.",
  },
  pipeline: {
    term: "Pipeline",
    body: "The steps a job, deal, or case moves through — like columns on a board: Lead → In progress → Done.",
  },
  portal: {
    term: "Portal",
    body: "A private web login for clients or partners to upload docs, see status, or pay — without emailing files around.",
  },
  "phase 1": {
    term: "Phase 1",
    body: "The first release we build together — must-haves only. Everything else can wait for Phase 2.",
  },
  "phase 2": {
    term: "Phase 2",
    body: "Later upgrades after the first release is live — nice-to-haves that should not block your launch.",
  },
  installments: {
    term: "Installments",
    body: "Split a total into scheduled payments (for example 3 monthly payments) instead of charging everything at once.",
  },
  subscription: {
    term: "Subscription",
    body: "A charge that repeats on a schedule — usually monthly — until cancelled.",
  },
  subscriptions: {
    term: "Subscriptions",
    body: "Charges that repeat on a schedule — usually monthly — until cancelled.",
  },
  api: {
    term: "API",
    body: "A technical connection so two systems can talk automatically. If you only check a website by hand, say “portal login” or “manual.”",
  },
  hipaa: {
    term: "HIPAA",
    body: "US health-privacy rules. If you store medical data, we lock files and access more carefully.",
  },
  sms: {
    term: "SMS",
    body: "Text messages sent from a business number and (when required) logged on the person’s CRM record.",
  },
  mms: {
    term: "MMS",
    body: "Texts that can include images or files — useful for field photos and document snippets.",
  },
  logins: {
    term: "Logins",
    body: "How many people need their own username to sign in. Partners are outside people (affiliates, realtors) — not your employees.",
  },
  "source of truth": {
    term: "Source of truth",
    body: "The place you trust when two lists disagree — spreadsheet vs phone vs website. We need to know which one wins today.",
  },
  "audit log": {
    term: "Audit log",
    body: "A history of who did what — sent an SMS, downloaded a file, or logged in — so your team has accountability.",
  },
  "payment link": {
    term: "Payment link",
    body: "A secure URL the client opens to pay. No card numbers shared over text or email.",
  },
  "payment links": {
    term: "Payment links",
    body: "Secure URLs the client opens to pay. No card numbers shared over text or email.",
  },
  "card on file": {
    term: "Card on file",
    body: "Save a payment method securely with the processor so you can charge later installments without asking again.",
  },
  prospects: {
    term: "Prospects",
    body: "People who are interested but not paying customers yet — also called leads.",
  },
  affiliates: {
    term: "Affiliates",
    body: "Outside partners who send you referrals — often realtors, brokers, or other businesses — not your employees.",
  },
};

const TERM_KEYS = Object.keys(DISCOVERY_GLOSSARY).sort(
  (a, b) => b.length - a.length,
);

const TERM_PATTERN = new RegExp(
  `(${TERM_KEYS.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`,
  "gi",
);

export function TermLegend({
  term,
  body,
  className = "",
}: {
  term: string;
  body: string;
  className?: string;
}) {
  const tipId = useId();
  const [open, setOpen] = useState(false);

  return (
    <TooltipProvider delayDuration={120}>
      <Tooltip open={open} onOpenChange={setOpen}>
        <TooltipTrigger asChild>
          <button
            type="button"
            id={tipId}
            aria-label={`What does ${term} mean?`}
            className={`ml-1 inline-flex h-4 w-4 shrink-0 translate-y-[-1px] items-center justify-center border border-gold/50 text-gold transition hover:border-gold hover:bg-gold/15 focus-visible:outline focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-gold ${className}`}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setOpen((v) => !v);
            }}
            onMouseDown={(e) => {
              // Keep parent <label> from toggling checkbox/radio
              e.preventDefault();
              e.stopPropagation();
            }}
          >
            <CircleHelp size={11} strokeWidth={2} aria-hidden="true" />
          </button>
        </TooltipTrigger>
        <TooltipContent
          side="top"
          align="start"
          sideOffset={8}
          className="max-w-[280px] rounded-none border border-gold/40 bg-[#0d2748] px-0 py-0 text-stone shadow-[0_16px_40px_rgba(0,0,0,.45)]"
        >
          <div className="border-b border-gold/25 px-3.5 py-2.5">
            <p className="text-[9px] font-bold uppercase tracking-[0.22em] text-gold">
              Legend
            </p>
            <p className="mt-1 font-display text-sm font-bold uppercase tracking-[-0.02em] text-stone">
              {term}
            </p>
          </div>
          <p className="px-3.5 py-3 text-xs leading-relaxed text-stone/75">
            {body}
          </p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

/**
 * Renders copy with ? legends after hard terms.
 * If `fallbackHint` is set and no glossary term matches, one trailing legend is shown.
 */
export function RichLabel({
  text,
  fallbackHint,
  className = "",
}: {
  text: string;
  fallbackHint?: string;
  className?: string;
}) {
  const parts: ReactNode[] = [];
  let lastIndex = 0;
  let matchCount = 0;
  const re = new RegExp(TERM_PATTERN.source, "gi");
  let match: RegExpExecArray | null;

  while ((match = re.exec(text)) !== null) {
    const raw = match[0];
    const key = raw.toLowerCase();
    const entry = DISCOVERY_GLOSSARY[key];
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    parts.push(
      <span key={`${match.index}-${key}`} className="inline">
        {raw}
        {entry ? <TermLegend term={entry.term} body={entry.body} /> : null}
      </span>,
    );
    matchCount += 1;
    lastIndex = match.index + raw.length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  if (matchCount === 0 && fallbackHint) {
    return (
      <span className={className}>
        {text}
        <TermLegend term="What this means" body={fallbackHint} />
      </span>
    );
  }

  return <span className={className}>{parts.length ? parts : text}</span>;
}

/** Help icon for a whole field label (non-glossary explanatory hint). */
export function FieldHelp({
  title = "Why we ask",
  body,
}: {
  title?: string;
  body: string;
}) {
  return <TermLegend term={title} body={body} />;
}
