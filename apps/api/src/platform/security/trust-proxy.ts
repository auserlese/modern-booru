/** Fastify's own forms: true, false, the addresses whose forwarding headers are believed, or a test per hop (0 is the socket peer). */
export type TrustProxy = boolean | string[] | ((address: string, hop: number) => boolean);

/** `TRUST_PROXY` as Fastify wants it: a boolean, the hop count of proxies in front, or the list of proxy addresses (CIDR) to believe. */
export function parseTrustProxy(value: string): TrustProxy {
  const text = value.trim().toLowerCase();

  if (text === "" || text === "false") {
    return false;
  }

  if (text === "true") {
    return true;
  }

  if (/^\d+$/.test(text)) {
    const hops = Number(text);

    return (_address, hop) => hop < hops;
  }

  return value.split(",").map((item) => item.trim()).filter(Boolean);
}
