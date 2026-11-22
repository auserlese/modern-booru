export function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-2 py-16 text-center">
      <p className="text-base font-medium">{title}</p>
      <p className="text-muted-foreground">{body}</p>
    </div>
  );
}
