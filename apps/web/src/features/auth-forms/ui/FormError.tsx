export function FormError({ message }: { message: string | undefined }) {
  return message ? (
    <p
      role="alert"
      className="rounded-lg border border-destructive bg-destructive/8 px-3 py-2.5 text-[13px] text-destructive"
    >
      {message}
    </p>
  ) : null;
}
