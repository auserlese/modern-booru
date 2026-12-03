import { Switch as SwitchPrimitive } from "@base-ui/react/switch";

import { cn } from "~/shared/lib/cn";

function Switch({ className, ...props }: SwitchPrimitive.Root.Props) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        "relative inline-flex h-5 w-9 shrink-0 after:absolute after:-inset-x-1 after:-inset-y-3 after:content-[''] items-center rounded-full border border-transparent bg-secondary p-0.5 transition-colors duration-200 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 data-[checked]:bg-primary data-[disabled]:opacity-50",
        className
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb className="block size-4 rounded-full bg-foreground transition-[translate,background-color] duration-200 ease-out-expo motion-reduce:duration-0 data-[checked]:translate-x-4 data-[checked]:bg-primary-foreground" />
    </SwitchPrimitive.Root>
  );
}

export { Switch };
