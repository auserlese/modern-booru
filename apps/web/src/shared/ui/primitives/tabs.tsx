import { Tabs as TabsPrimitive } from "@base-ui/react/tabs";

import { cn } from "@/shared/lib/cn";

const Tabs = TabsPrimitive.Root;
const TabsPanel = TabsPrimitive.Panel;

function TabsList({ className, ...props }: TabsPrimitive.List.Props) {
  return (
    <TabsPrimitive.List
      className={cn("flex gap-1 border-b", className)}
      {...props}
    />
  );
}

function Tab({ className, ...props }: TabsPrimitive.Tab.Props) {
  return (
    <TabsPrimitive.Tab
      className={cn(
        "-mb-px border-b-2 border-transparent px-3 py-2 text-sm text-muted-foreground outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 data-[active]:border-primary data-[active]:text-foreground data-[disabled]:opacity-45",
        className
      )}
      {...props}
    />
  );
}

export { Tab, Tabs, TabsList, TabsPanel };
