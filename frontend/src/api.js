const configuredApiUrl = import.meta.env.VITE_API_URL?.trim();
const API = configuredApiUrl
  ? configuredApiUrl.replace(/\/+$/, "")
  : (import.meta.env.DEV ? "http://localhost:5000/api" : "/api");
export async function request(path, options = {}) {
  const isFormData = options.body instanceof FormData;
  let response;
  try {
    response = await fetch(`${API}${path}`, {
      ...options,
      credentials: "include",
      headers: { ...(isFormData ? {} : { "Content-Type": "application/json" }), ...(options.headers || {}) }
    });
  } catch {
    throw new Error("Unable to reach the server. Please try again.");
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || "Request failed.");
    error.status = response.status;
    throw error;
  }
  return data;
}
export function mediaUrl(url) {
  if (!url || !url.startsWith("/uploads/")) return url;
  return `${new URL(API, window.location.origin).origin}${url}`;
}
