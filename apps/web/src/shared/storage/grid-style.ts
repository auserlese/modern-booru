import { z } from "zod";

import { createJsonStore } from "./json-store";

export const GRID_STYLES = ["uniform", "masonry"] as const;
export type GridStyle = (typeof GRID_STYLES)[number];

/** The grid style for a browser that has not chosen one. */
export const DEFAULT_GRID_STYLE: GridStyle = "masonry";

/** How the grid lays its tiles out, kept in this browser: a way of looking, not a Preference of the Account. */
export const GRID_STYLE_KEY = "unibooru:grid-style";
export const gridStyle = createJsonStore(GRID_STYLE_KEY, z.enum(GRID_STYLES));
