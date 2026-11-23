import { z } from "zod";

import { SOURCE_IDS } from "../api/source-ids";
import { createJsonStore } from "./json-store";

/** The Source the visitor last chose, so the plain address opens on it. A Source id is not a secret. */
export const lastSource = createJsonStore("nocturne:source", z.enum(SOURCE_IDS));
