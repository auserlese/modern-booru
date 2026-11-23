import { env } from "@/shared/config/env";

/** Where the browser streams a video Post from: our API, which answers Range requests. Never the Source's CDN. */
export function videoSrc(postId: string): string {
  return `${env.API_BASE_URL}/media/video/${encodeURIComponent(postId)}`;
}
