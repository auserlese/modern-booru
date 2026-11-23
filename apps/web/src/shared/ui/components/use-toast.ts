import { Toast } from "@base-ui/react/toast";

/** `toast("Something failed")` from any component under the provider. */
export function useToast(): (message: string) => void {
  const manager = Toast.useToastManager();

  return (message) => {
    manager.add({ title: message, type: "error" });
  };
}
