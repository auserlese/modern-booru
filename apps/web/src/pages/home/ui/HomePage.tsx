import { HealthPanel } from "@/entities/health";
import { m } from "@/shared/i18n";

export function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-6 px-4 py-10">
      <header className="space-y-2">
        <p className="font-mono text-xs tracking-widest text-primary uppercase">{m.app_name()}</p>
        <h1 className="text-2xl font-semibold">{m.home_title()}</h1>
        <p className="text-muted-foreground">{m.home_lead()}</p>
      </header>
      <HealthPanel />
    </main>
  );
}
