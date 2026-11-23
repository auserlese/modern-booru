import { Toast } from "@base-ui/react/toast";

import { m } from "@/shared/i18n";

function Toasts() {
  const { toasts } = Toast.useToastManager();

  return (
    <Toast.Portal>
      <Toast.Viewport className="fixed right-4 bottom-4 z-[70] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2 outline-none">
        {toasts.map((toast) => (
          <Toast.Root
            key={toast.id}
            toast={toast}
            className="flex items-start gap-3 rounded-lg border bg-card p-3 text-sm text-card-foreground shadow-lg transition-[opacity,transform] data-[ending-style]:translate-y-2 data-[ending-style]:opacity-0 data-[starting-style]:translate-y-2 data-[starting-style]:opacity-0 motion-reduce:transition-none"
          >
            <Toast.Title className="min-w-0 flex-1" />
            <Toast.Close
              aria-label={m.toast_dismiss()}
              className="rounded-md px-1.5 text-muted-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span aria-hidden>{"×"}</span>
            </Toast.Close>
          </Toast.Root>
        ))}
      </Toast.Viewport>
    </Toast.Portal>
  );
}

const TOAST_MS = 5000;

/** Mount once at the root. A message appears bottom right, is announced politely, and leaves on its own. */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  return (
    <Toast.Provider timeout={TOAST_MS}>
      {children}
      <Toasts />
    </Toast.Provider>
  );
}
