export const apiOrigin = new URL(
  import.meta.env.VITE_API_BASE_URL || `http://${location.hostname}:4004`,
).origin;
