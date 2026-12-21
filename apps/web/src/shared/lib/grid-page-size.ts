/**
 * Posts a grid asks for per request. Browse, For You, Following, Pools and Collections share it, so one is never
 * choppier than another and a long scroll costs fewer requests upstream. Every Source (Danbooru 200, e621 320,
 * the rest 100) and the API (100) allow it; the server-rendered first screen is `SERVER_TILES`, apart from this.
 */
export const GRID_PAGE_SIZE = 50;
