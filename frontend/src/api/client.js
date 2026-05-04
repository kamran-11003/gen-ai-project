const BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

export async function submitReport({ imageFile, latitude, longitude, address }) {
  const form = new FormData();
  form.append("image", imageFile);
  if (latitude != null) form.append("latitude", latitude);
  if (longitude != null) form.append("longitude", longitude);
  if (address) form.append("address", address);

  const res = await fetch(`${BASE_URL}/reports`, { method: "POST", body: form });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Upload failed.");
  }
  return res.json(); // { report_id, status }
}

export async function fetchReport(reportId) {
  const res = await fetch(`${BASE_URL}/reports/${reportId}`);
  if (!res.ok) throw new Error("Report not found.");
  return res.json();
}

export async function fetchAllReports(token, { severity, status, skip = 0, limit = 50 } = {}) {
  const params = new URLSearchParams({ skip, limit });
  if (severity) params.append("severity", severity);
  if (status) params.append("status_filter", status);
  const res = await fetch(`${BASE_URL}/reports?${params}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error("Failed to fetch reports.");
  return res.json();
}

export async function updateReportStatus(token, reportId, status) {
  const res = await fetch(`${BASE_URL}/reports/${reportId}/status`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ status }),
  });
  if (!res.ok) throw new Error("Failed to update status.");
  return res.json();
}

export async function login(email, password) {
  const form = new URLSearchParams();
  form.append("username", email);
  form.append("password", password);
  const res = await fetch(`${BASE_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: form,
  });
  if (!res.ok) throw new Error("Invalid credentials.");
  return res.json(); // { access_token, token_type }
}

export function getImageUrl(path) {
  if (!path) return null;
  return `${BASE_URL.replace("/api", "")}/minio-proxy/${path}`;
}
