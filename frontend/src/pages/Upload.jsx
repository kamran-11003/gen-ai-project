import { useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { submitReport } from "../api/client";

const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_MB = 10;

export default function Upload() {
  const navigate = useNavigate();
  const [dragOver, setDragOver] = useState(false);
  const [imageFile, setImageFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [address, setAddress] = useState("");
  const [coords, setCoords] = useState(null);
  const [gpsStatus, setGpsStatus] = useState("idle"); // idle | loading | ok | error
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleFile = (file) => {
    setError("");
    if (!file) return;
    if (!ACCEPTED_TYPES.includes(file.type)) {
      setError("Only JPEG, PNG, or WebP images are accepted.");
      return;
    }
    if (file.size > MAX_MB * 1024 * 1024) {
      setError(`Image must be smaller than ${MAX_MB} MB.`);
      return;
    }
    setImageFile(file);
    setPreview(URL.createObjectURL(file));
  };

  const onDrop = useCallback((e) => {
    e.preventDefault();
    setDragOver(false);
    handleFile(e.dataTransfer.files[0]);
  }, []);

  const detectGPS = () => {
    if (!navigator.geolocation) {
      setGpsStatus("error");
      return;
    }
    setGpsStatus("loading");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
        setGpsStatus("ok");
      },
      () => setGpsStatus("error"),
      { timeout: 10000 }
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!imageFile) { setError("Please select an image."); return; }
    if (!coords && !address.trim()) { setError("Please provide GPS location or enter an address."); return; }
    setSubmitting(true);
    setError("");
    try {
      const data = await submitReport({
        imageFile,
        latitude: coords?.latitude,
        longitude: coords?.longitude,
        address: address.trim() || undefined,
      });
      navigate(`/result/${data.report_id}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col items-center py-12 px-4">
      <div className="w-full max-w-lg">
        <h1 className="text-3xl font-bold text-gray-800 mb-1">Report Road Damage</h1>
        <p className="text-gray-500 mb-8">Upload a photo and we'll analyse it automatically.</p>

        <form onSubmit={handleSubmit} className="bg-white rounded-2xl shadow p-6 space-y-6">

          {/* Drop Zone */}
          <div
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={onDrop}
            onClick={() => document.getElementById("fileInput").click()}
            className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-colors
              ${dragOver ? "border-blue-500 bg-blue-50" : "border-gray-300 hover:border-blue-400 hover:bg-gray-50"}`}
          >
            {preview ? (
              <img src={preview} alt="preview" className="mx-auto max-h-52 rounded-lg object-cover" />
            ) : (
              <>
                <svg className="mx-auto mb-3 w-12 h-12 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                    d="M3 16l4-4a3 3 0 014 0l4 4m-4-4v8m7-12a2 2 0 012 2v10a2 2 0 01-2 2H4a2 2 0 01-2-2V8a2 2 0 012-2h3l2-3h4l2 3h3z" />
                </svg>
                <p className="text-gray-500">Drag & drop or <span className="text-blue-600 font-medium">browse</span></p>
                <p className="text-xs text-gray-400 mt-1">JPEG, PNG, WebP — max 10 MB</p>
              </>
            )}
          </div>
          <input id="fileInput" type="file" accept="image/jpeg,image/png,image/webp"
            className="hidden" onChange={(e) => handleFile(e.target.files[0])} />

          {/* GPS */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Location</label>
            <button type="button" onClick={detectGPS}
              className="w-full flex items-center justify-center gap-2 border border-gray-300 rounded-lg py-2 px-4 text-sm hover:bg-gray-50 transition-colors">
              {gpsStatus === "loading" && <span className="animate-spin">⏳</span>}
              {gpsStatus === "ok" && <span className="text-green-600">✓</span>}
              {gpsStatus === "error" && <span className="text-red-500">✗</span>}
              {gpsStatus === "idle" && <span>📍</span>}
              {gpsStatus === "loading" ? "Detecting GPS…" :
               gpsStatus === "ok" ? `GPS: ${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}` :
               gpsStatus === "error" ? "GPS unavailable — enter address below" :
               "Detect my location (GPS)"}
            </button>
            <p className="text-center text-xs text-gray-400 my-2">or enter address manually</p>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="e.g. Street 15, F-7/2, Islamabad"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
            />
          </div>

          {error && <p className="text-red-600 text-sm bg-red-50 p-3 rounded-lg">{error}</p>}

          <button type="submit" disabled={submitting}
            className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white font-semibold
              py-3 rounded-xl transition-colors">
            {submitting ? "Analysing…" : "Submit Report"}
          </button>
        </form>
      </div>
    </div>
  );
}
