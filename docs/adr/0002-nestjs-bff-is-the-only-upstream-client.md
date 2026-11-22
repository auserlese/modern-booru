# The NestJS API is the only client of the Sources

The browser never calls a Source. NestJS (Fastify, `nestjs-zod`, OpenAPI) owns every upstream call, normalizes Posts and Tags, caches, rate-limits, and does upstream writes. Endpoints are shaped for screens (BFF): ISO dates, numbers as numbers, the frontend formats. The frontend generates its client from the OpenAPI spec (hey-api + zod via wretch). Pagination is by opaque cursors each adapter encodes.
