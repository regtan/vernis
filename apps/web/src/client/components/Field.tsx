import {
  type InputHTMLAttributes,
  type TextareaHTMLAttributes,
  useId,
} from "react";

export const inputClass =
  "w-full rounded-md border border-field bg-white px-3 py-2.5 text-base text-ink aria-invalid:border-danger";

export function Field({
  label,
  hint,
  error,
  multiline,
  compact = false,
  ...props
}: (
  | (InputHTMLAttributes<HTMLInputElement> & { multiline?: false })
  | (TextareaHTMLAttributes<HTMLTextAreaElement> & { multiline: true })
) & {
  compact?: boolean;
  label: string;
  hint?: string;
  error?: string;
}) {
  const id = useId();
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`]
    .filter(Boolean)
    .join(" ");
  const common = {
    id,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": describedBy || undefined,
    className: compact ? `${inputClass} block min-h-11 py-2!` : inputClass,
  };
  const description = hint && (
    <p
      id={`${id}-hint`}
      className={
        compact ? "text-xs text-muted wrap-anywhere" : "text-sm text-muted"
      }
    >
      {hint}
    </p>
  );
  return (
    <div className={compact ? "space-y-1" : "space-y-1.5"}>
      <label
        htmlFor={id}
        className={
          compact ? "block text-xs font-semibold" : "block font-semibold"
        }
      >
        {label}
      </label>
      {!compact && description}
      {multiline ? (
        <textarea
          {...(props as TextareaHTMLAttributes<HTMLTextAreaElement>)}
          {...common}
        />
      ) : (
        <input
          {...(props as InputHTMLAttributes<HTMLInputElement>)}
          {...common}
        />
      )}
      {compact && description}
      {error && (
        <p id={`${id}-error`} className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
