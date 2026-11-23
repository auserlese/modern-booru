import { useLocation, useNavigate, useParams } from "react-router";

import { useBrowseParams } from "@/shared/lib/browse-params";
import { isOverlayState, poolsHref } from "@/shared/lib/routes";
import { PoolReader } from "@/widgets/pool-reader";

/** Closing is Back when the reader was opened from the list, and a move to the list when it came from a link. */
export function PoolReaderPage() {
  const { poolId = "" } = useParams();
  const { source } = useBrowseParams();
  const navigate = useNavigate();
  const location = useLocation();
  const fromList = isOverlayState(location.state);

  return (
    <PoolReader
      key={poolId}
      poolId={poolId}
      onClose={() => {
        if (fromList) {
          void navigate(-1);
        } else {
          void navigate(poolsHref(source), { replace: true });
        }
      }}
    />
  );
}
