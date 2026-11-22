# Credentials: saved encrypted, ephemeral in Redis

Security first. Saved Credentials: AES-GCM with a master key from the environment, decrypted in memory only when a request needs them, never returned by the API or logged. Ephemeral Credentials (anonymous users, or logged-in users who choose not to save): the key goes to Redis under a random id with a short sliding TTL; the browser holds only that id in an httpOnly, Secure, SameSite=Strict cookie scoped to the API. A Source that requires a key and has no server-level key or Credential gets the "needs an API key" empty state.
