// Backend / service base URLs. Override at build time with REACT_APP_API_URL
// and REACT_APP_SEGMENTATION_URL (e.g. via .env or Docker build args); the
// defaults match a plain local setup.
export const API_BASE = (process.env.REACT_APP_API_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");

export const SEGMENTATION_URL = (process.env.REACT_APP_SEGMENTATION_URL || "http://localhost:8001").replace(/\/+$/, "");
