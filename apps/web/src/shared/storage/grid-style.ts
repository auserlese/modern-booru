import { z } from "zod";

import { createJsonStore } from "./json-store";

export const GRID_STYLES = ["uniform", "masonry", "feature"] as const;
export type GridStyle = (typeof GRID_STYLES)[number];

/** How the grid lays its tiles out, kept in this browser: a way of looking, not a Preference of the Account. */
export const gridStyle = createJsonStore("nocturne:grid-style", z.enum(GRID_STYLES));
