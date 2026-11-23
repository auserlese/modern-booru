import { zListSourcesResponse } from "@nocturne/api-client";

/** Every Source id the API knows, in the order the API lists them. */
export const SOURCE_IDS = zListSourcesResponse.shape.items.element.shape.id.options;
