import { useMutation } from "@tanstack/react-query";

import { markForYouSeen } from "../api/taste-queries";

/** Reports served Posts the reader looked at. Losing a report only loses a signal, so nothing retries. */
export const useMarkForYouSeen = () => useMutation({ mutationFn: markForYouSeen });
