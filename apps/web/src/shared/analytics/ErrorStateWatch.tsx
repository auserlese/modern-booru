import { useErrorStateView } from "./use-error-tracking";

/** Renders nothing: while mounted beside an error that is not an `ErrorState` (the next-page retry row), it reports that error once. */
export function ErrorStateWatch({
  error,
  isNextPage = false,
}: {
  error: unknown;
  isNextPage?: boolean;
}) {
  useErrorStateView(error, isNextPage);

  return null;
}
