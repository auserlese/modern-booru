// `pnpm e2e:stop`: stops the processes an `E2E_KEEP=1 pnpm e2e` run (or a crashed one) left behind. It only signals
// processes recorded in .e2e-pids.json that are still the very process that was recorded.
import { restoreDevImagor, stopRecorded } from "./e2e-stack.mjs";

const stopped = await stopRecorded();

process.stdout.write(stopped ? `e2e: stopped ${stopped} process group(s)\n` : "e2e: nothing left running\n");

if (!restoreDevImagor()) {
  process.stderr.write("e2e: could not put imagor back as .env configures it; run `docker compose up -d imagor`\n");
}
