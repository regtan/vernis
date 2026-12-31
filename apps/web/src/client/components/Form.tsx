import { useMutation } from "@tanstack/react-query";
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { z } from "zod";
import { fieldErrors } from "../messages";
import { Button } from "./Button";
import { ErrorNotice } from "./Status";

type Errors = Record<string, string>;

/** 検証、送信、項目ごとの理由の表示をまとめる */
export function Form<Schema extends z.ZodType>({
  schema,
  submit,
  onSuccess,
  toFieldErrors = fieldErrors,
  submitLabel,
  pendingLabel,
  mutationKey,
  disabled = false,
  className = "space-y-5",
  children,
}: {
  schema: Schema;
  submit: (input: z.output<Schema>) => Promise<unknown>;
  onSuccess?: (form: HTMLFormElement) => unknown;
  /** サーバーの失敗を、該当する項目の理由に変える */
  toFieldErrors?: (error: unknown) => Errors;
  submitLabel: string;
  pendingLabel: string;
  /** 同じ対象への操作をまとめて数えるときに使う */
  mutationKey?: string[];
  disabled?: boolean;
  className?: string;
  children: (errors: Errors, pending: boolean) => ReactNode;
}) {
  const form = useRef<HTMLFormElement>(null);
  const sending = useRef(false);
  const [errors, setErrors] = useState<Errors>({});
  const mutation = useMutation({
    mutationKey,
    mutationFn: submit,
    onSuccess: () => form.current && onSuccess?.(form.current),
    onError: (error) => setErrors(toFieldErrors(error)),
    onSettled: () => {
      sending.current = false;
    },
  });
  useEffect(() => {
    if (Object.keys(errors).length > 0)
      form.current
        ?.querySelector<HTMLElement>('[aria-invalid="true"]')
        ?.focus();
  }, [errors]);
  const unexplained =
    mutation.isError && Object.keys(toFieldErrors(mutation.error)).length === 0;
  return (
    <form
      ref={form}
      noValidate
      className={className}
      onSubmit={(event) => {
        event.preventDefault();
        if (sending.current || disabled) return;
        const result = schema.safeParse(
          Object.fromEntries(new FormData(event.currentTarget)),
        );
        mutation.reset();
        if (!result.success) {
          const next: Errors = {};
          for (const { path, message } of result.error.issues)
            next[path.join(".")] ??= message;
          setErrors(next);
          return;
        }
        setErrors({});
        sending.current = true;
        mutation.mutate(result.data);
      }}
    >
      {unexplained && <ErrorNotice error={mutation.error} />}
      {children(errors, mutation.isPending)}
      <Button type="submit" disabled={mutation.isPending || disabled}>
        {mutation.isPending ? pendingLabel : submitLabel}
      </Button>
    </form>
  );
}
