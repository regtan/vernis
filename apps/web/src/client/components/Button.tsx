import type { ButtonHTMLAttributes } from "react";

const variants = {
  primary: "bg-lacquer text-white hover:bg-lacquer-deep",
  secondary: "border border-field bg-white text-ink hover:bg-surface",
  danger: "border border-danger bg-white text-danger hover:bg-surface",
};
type Variant = keyof typeof variants;

/** リンクをボタンの見た目にするときにも使う */
export function buttonClass(variant: Variant = "primary") {
  return `inline-flex min-h-11 items-center justify-center rounded-md px-5 py-2 text-base font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${variants[variant]}`;
}

export function Button({
  variant,
  className = "",
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      {...props}
      type={type}
      className={`${buttonClass(variant)} ${className}`}
    />
  );
}
