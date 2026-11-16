const apiOrigin = import.meta.env.VITE_API_URL || `http://${window.location.hostname}:5000`;

export const API_BASE = `${apiOrigin.replace(/\/+$/, '')}/api`;
