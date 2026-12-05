export const apiOrigin = new URL(
  import.meta.env.VITE_API_BASE_URL ||
    (import.meta.env.PROD ? location.origin : `http://${location.hostname}:4004`),
  location.origin,
).origin;
