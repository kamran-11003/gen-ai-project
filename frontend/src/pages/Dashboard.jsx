import { useEffect, useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { MapContainer, TileLayer, Marker, Popup } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { fetchAllReports, updateReportStatus } from "../api/client";

// Fix Leaflet default icon paths broken by Vite
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
});

const SEVERITY_COLOURS = { severe: "#ef4444", moderate: "#f97316", low: "#22c55e" };

const SEVERITY_ICON = (severity) =>
  L.divIcon({
    className: "",
    html: `<div style="width:16px;height:16px;border-radius:50%;background:${SEVERITY_COLOURS[severity] || "#6b7280"};border:2px solid white;box-shadow:0 1px 4px rgba(0,0,0,0.4)"></div>`,
    iconSize: [16, 16],
    iconAnchor: [8, 8],
  });

const STATUS_OPTIONS = ["pending", "in_progress", "fixed"];
const STATUS_LABEL = { pending: "Pending", in_progress: "In Progress", fixed: "Fixed" };

const SEVERITY_BADGE = {
  severe:   "bg-red-100 text-red-700",
  moderate: "bg-orange-100 text-orange-700",
  low:      "bg-green-100 text-green-700",
};

export default function Dashboard() {
  const navigate = useNavigate();
  const token = sessionStorage.getItem("auth_token");

  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [severityFilter, setSeverityFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [selected, setSelected] = useState(null);
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    if (!token) { navigate("/authority/login"); return; }
    loadReports();
  }, [severityFilter, statusFilter]);

  const loadReports = async () => {
    setLoading(true);
    try {
      const data = await fetchAllReports(token, { severity: severityFilter, status: statusFilter });
      setReports(data);
    } catch (e) {
      if (e.message.includes("401")) { navigate("/authority/login"); return; }
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const handleStatusChange = async (reportId, newStatus) => {
    setUpdating(true);
    try {
      await updateReportStatus(token, reportId, newStatus);
      setReports((prev) =>
        prev.map((r) => (r.id === reportId ? { ...r, status: newStatus } : r))
      );
      if (selected?.id === reportId) setSelected((s) => ({ ...s, status: newStatus }));
    } catch (e) {
      alert(e.message);
    } finally {
      setUpdating(false);
    }
  };

  const logout = () => { sessionStorage.removeItem("auth_token"); navigate("/authority/login"); };

  const mapReports = reports.filter((r) => r.location?.coordinates);

  return (
    <div className="min-h-screen bg-gray-100">
      {/* Header */}
      <header className="bg-white shadow px-6 py-4 flex items-center justify-between">
        <h1 className="text-xl font-bold text-gray-800">RoadWatch — Authority Dashboard</h1>
        <button onClick={logout} className="text-sm text-gray-500 hover:text-red-600 transition-colors">
          Sign out
        </button>
      </header>

      <div className="flex h-[calc(100vh-64px)]">
        {/* Sidebar */}
        <aside className="w-96 bg-white shadow-lg flex flex-col overflow-hidden">
          {/* Filters */}
          <div className="p-4 border-b space-y-3">
            <div className="flex gap-2">
              <select value={severityFilter} onChange={(e) => setSeverityFilter(e.target.value)}
                className="flex-1 border border-gray-300 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400">
                <option value="">All Severities</option>
                <option value="severe">Severe</option>
                <option value="moderate">Moderate</option>
                <option value="low">Low</option>
              </select>
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}
                className="flex-1 border border-gray-300 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400">
                <option value="">All Statuses</option>
                <option value="pending">Pending</option>
                <option value="in_progress">In Progress</option>
                <option value="fixed">Fixed</option>
              </select>
            </div>
            <p className="text-xs text-gray-400">{reports.length} report{reports.length !== 1 ? "s" : ""}</p>
          </div>

          {/* Reports List */}
          <div className="flex-1 overflow-y-auto divide-y divide-gray-100">
            {loading && <p className="p-4 text-gray-400 text-sm">Loading…</p>}
            {error && <p className="p-4 text-red-500 text-sm">{error}</p>}
            {!loading && reports.length === 0 && (
              <p className="p-4 text-gray-400 text-sm">No reports found.</p>
            )}
            {reports.map((r) => (
              <div key={r.id} onClick={() => setSelected(r)}
                className={`p-4 cursor-pointer hover:bg-gray-50 transition-colors ${selected?.id === r.id ? "bg-blue-50" : ""}`}>
                <div className="flex items-start justify-between gap-2 mb-1">
                  <span className={`text-xs font-semibold px-2 py-0.5 rounded-full capitalize ${SEVERITY_BADGE[r.severity] || "bg-gray-100 text-gray-600"}`}>
                    {r.severity || "—"}
                  </span>
                  <span className="text-xs text-gray-400 flex-shrink-0">
                    {r.created_at ? new Date(r.created_at).toLocaleDateString() : "—"}
                  </span>
                </div>
                <p className="text-sm text-gray-700 truncate">{r.address || "No address"}</p>
                <p className="text-xs text-gray-400 capitalize mt-0.5">{STATUS_LABEL[r.status] || r.status}</p>
              </div>
            ))}
          </div>
        </aside>

        {/* Main content: map + detail panel */}
        <main className="flex-1 flex flex-col">
          {/* Map */}
          <div className="flex-1">
            <MapContainer
              center={[33.6844, 73.0479]}  // Islamabad
              zoom={12}
              className="w-full h-full"
            >
              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />
              {mapReports.map((r) => {
                const [lng, lat] = r.location.coordinates;
                return (
                  <Marker key={r.id} position={[lat, lng]} icon={SEVERITY_ICON(r.severity)}
                    eventHandlers={{ click: () => setSelected(r) }}>
                    <Popup>
                      <div className="text-sm space-y-1">
                        <p className="font-semibold capitalize">{r.severity || "Unknown"} severity</p>
                        <p className="text-gray-600">{r.address || "No address"}</p>
                        <p className="text-gray-500 capitalize">{STATUS_LABEL[r.status]}</p>
                      </div>
                    </Popup>
                  </Marker>
                );
              })}
            </MapContainer>
          </div>

          {/* Detail panel */}
          {selected && (
            <div className="h-64 bg-white border-t shadow-lg p-4 overflow-y-auto flex gap-6">
              {/* Overlay image */}
              {selected.segmentation_overlay_path && (
                <img
                  src={`${import.meta.env.VITE_API_URL || "http://localhost:8000"}/static/${selected.segmentation_overlay_path}`}
                  alt="overlay"
                  className="h-full rounded-xl object-cover flex-shrink-0"
                />
              )}
              <div className="flex-1 space-y-2 min-w-0">
                <div className="flex items-center gap-3 flex-wrap">
                  <span className={`text-sm font-semibold px-2 py-0.5 rounded-full capitalize ${SEVERITY_BADGE[selected.severity] || "bg-gray-100 text-gray-600"}`}>
                    {selected.severity || "—"}
                  </span>
                  <span className="text-sm text-gray-500">{selected.address || "No address"}</span>
                </div>
                {selected.generated_description && (
                  <p className="text-sm text-gray-600 leading-relaxed">{selected.generated_description}</p>
                )}
                <div className="flex items-center gap-2 mt-2">
                  <label className="text-sm font-medium text-gray-700">Status:</label>
                  <select
                    value={selected.status}
                    onChange={(e) => handleStatusChange(selected.id, e.target.value)}
                    disabled={updating}
                    className="border border-gray-300 rounded-lg px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400">
                    {STATUS_OPTIONS.map((s) => (
                      <option key={s} value={s}>{STATUS_LABEL[s]}</option>
                    ))}
                  </select>
                  {updating && <span className="text-xs text-gray-400 animate-pulse">Saving…</span>}
                </div>
              </div>
              <button onClick={() => setSelected(null)} className="text-gray-400 hover:text-gray-600 flex-shrink-0 self-start">✕</button>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
