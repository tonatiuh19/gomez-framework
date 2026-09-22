import {
  useEffect,
  useRef,
  type KeyboardEvent,
  type ClipboardEvent,
  type ChangeEvent,
} from "react";

interface OtpInputProps {
  value: string;
  onChange: (value: string) => void;
  /** Fired once when the value becomes a full 6-digit code (type or paste). */
  onComplete?: (code: string) => void;
  autoFocus?: boolean;
  hasError?: boolean;
  disabled?: boolean;
}

export default function OtpInput({
  value,
  onChange,
  onComplete,
  autoFocus = false,
  hasError = false,
  disabled = false,
}: OtpInputProps) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const lastCompleted = useRef<string>("");
  const digits = Array.from({ length: 6 }, (_, i) => value[i] ?? "");

  useEffect(() => {
    if (value.length === 6 && /^\d{6}$/.test(value) && value !== lastCompleted.current) {
      lastCompleted.current = value;
      onComplete?.(value);
    }
    if (value.length < 6) lastCompleted.current = "";
  }, [value, onComplete]);

  const focus = (i: number) => refs.current[i]?.focus();

  const applyCode = (code: string) => {
    const next = code.replace(/\D/g, "").slice(0, 6);
    onChange(next);
    if (next.length === 6) focus(5);
    else if (next.length > 0) focus(Math.min(next.length, 5));
  };

  const handleChange = (e: ChangeEvent<HTMLInputElement>, i: number) => {
    const raw = e.target.value.replace(/\D/g, "");
    if (!raw) {
      const next = digits.slice();
      next[i] = "";
      onChange(next.join(""));
      return;
    }
    // Autofill / paste into a single box can deliver multiple digits.
    if (raw.length > 1) {
      applyCode(raw);
      return;
    }
    const next = digits.slice();
    next[i] = raw;
    const joined = next.join("");
    onChange(joined);
    if (i < 5) focus(i + 1);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>, i: number) => {
    if (e.key === "Backspace") {
      e.preventDefault();
      if (digits[i]) {
        const next = digits.slice();
        next[i] = "";
        onChange(next.join(""));
      } else if (i > 0) {
        const next = digits.slice();
        next[i - 1] = "";
        onChange(next.join(""));
        focus(i - 1);
      }
    } else if (e.key === "ArrowLeft" && i > 0) {
      focus(i - 1);
    } else if (e.key === "ArrowRight" && i < 5) {
      focus(i + 1);
    }
  };

  const handlePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!pasted) return;
    applyCode(pasted);
  };

  return (
    <div className="flex justify-center gap-2.5">
      {digits.map((digit, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="text"
          inputMode="numeric"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          maxLength={i === 0 ? 6 : 1}
          value={digit}
          disabled={disabled}
          autoFocus={autoFocus && i === 0}
          onFocus={(e) => e.target.select()}
          onChange={(e) => handleChange(e, i)}
          onKeyDown={(e) => handleKeyDown(e, i)}
          onPaste={handlePaste}
          aria-label={`Digit ${i + 1}`}
          className={[
            "h-14 w-full max-w-[52px] border text-center font-mono text-xl font-bold",
            "bg-stone text-navy outline-none transition-all duration-150",
            "focus:scale-105 focus:shadow-md",
            digit
              ? "border-gold/70 bg-gold/10 text-navy shadow-sm shadow-gold/10"
              : "border-navy/20 text-navy/40",
            hasError
              ? "border-destructive/60 bg-destructive/5"
              : "hover:border-gold/50 focus:border-gold focus:ring-2 focus:ring-gold/25",
            disabled ? "opacity-60" : "",
          ].join(" ")}
        />
      ))}
    </div>
  );
}
