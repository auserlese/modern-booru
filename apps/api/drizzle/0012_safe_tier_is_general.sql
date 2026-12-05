UPDATE "collection_items" SET "snapshot" = jsonb_set("snapshot", '{rating}', '"g"') WHERE "snapshot"->>'rating' = 's' AND "snapshot"->>'source' IN ('e621', 'yandere', 'konachan');--> statement-breakpoint
UPDATE "feed_items" SET "snapshot" = jsonb_set("snapshot", '{rating}', '"g"') WHERE "snapshot"->>'rating' = 's' AND "snapshot"->>'source' IN ('e621', 'yandere', 'konachan');
