import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { fetchReport } from "../api/client";

const SEVERITY_STYLES = {
  severe:   "bg-red-100 text-red-700 border border-red-300",
  moderate: "bg-orange-100 text-orange-700 border border-orange-300",
  low:      "bg-green-100 text-green-700 border border-green-300",
};

const CLASS_LABEL = {
  longitudinal_crack: "Longitudinal Crack",
  transverse_crack:   "Transverse Crack",
  alligator_crack:    "Alligator Crack",
  pothole:            "Pothole",
};

export default function Result() {
  const { reportId } = useParams();
  const [report, setReport] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let timer;
    const poll = async () => {
      try {
        const data = await fetchReport(reportId);
        setReport(data);
        if (data.processing_status === "pending" || data.processing_status === "processing") {
          timer = setTimeout(poll, 3000);
        }
      } catch (e) {
        setError(e.message);
      }
    };
    poll();
    return () => clearTimeout(timer);
  }, [reportId]);

  if (error) return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="text-center">
        <p className="text-red-600 font-medium mb-4">{error}</p>
        <Link to="/" className="text-blue-600 hover:underline">← Submit another report</Link>
      </div>
    </div>
  );

  if (!report) return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="text-center space-y-3">
        <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
        <p className="text-gray-500">Loading…</p>
      </div>
    </div>
  );

  const isProcessing = report.processing_status === "pending" || report.processing_status === "processing";

  return (
    <div className="min-h-screen bg-gray-50 py-12 px-4">
      <div className="max-w-lg mx-auto space-y-6">

        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold text-gray-800">Report Result</h1>
          <span className="text-xs text-gray-400 font-mono">{reportId.slice(0, 8)}…</span>
        </div>

        {/* Processing state */}
        {isProcessing && (
          <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex items-center gap-3">
            <div className="w-5 h-5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin flex-shrink-0" />
            <p className="text-blue-700 text-sm">AI is analysing your image… This takes about 10–30 seconds.</p>
          </div>
        )}

        {/* Failed state */}
        {report.processing_status === "failed" && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4">
            <p className="text-red-700 text-sm">Analysis failed. Please try submitting again.</p>
          </div>
        )}

        {/* Results */}
        {report.processing_status === "done" && (
          <>
            {/* Severity Badge */}
            <div className="bg-white rounded-2xl shadow p-5">
              <p className="text-sm text-gray-500 mb-2">Severity</p>
              <span className={`inline-block px-4 py-1.5 rounded-full text-sm font-semibold capitalize ${SEVERITY_STYLES[report.severity] || ""}`}>
                {report.severity || "—"}
              </span>
            </div>

            {/* Damage Types */}
            {report.damage_types?.length > 0 && (
              <div className="bg-white rounded-2xl shadow p-5">
                <p className="text-sm text-gray-500 mb-3">Detected Damage</p>
                <div className="flex flex-wrap gap-2">
                  {report.damage_types.map((t) => (
                    <span key={t} className="bg-gray-100 text-gray-700 text-sm px-3 py-1 rounded-full">
                      {CLASS_LABEL[t] || t}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Segmentation Overlay */}
            {report.segmentation_overlay_path && (
              <div className="bg-white rounded-2xl shadow p-5">
                <p className="text-sm text-gray-500 mb-3">Damage Overlay</p>
                <img
                  src={`${import.meta.env.VITE_API_URL || "http://localhost:8000"}/static/${report.segmentation_overlay_path}`}
                  alt="segmentation overlay"
                  className="rounded-xl w-full object-cover"
                />
              </div>
            )}

            {/* LLM Description */}
            {report.generated_description && (
              <div className="bg-white rounded-2xl shadow p-5">
                <p className="text-sm text-gray-500 mb-2">AI-Generated Report</p>
                <p className="text-gray-700 text-sm leading-relaxed">{report.generated_description}</p>
              </div>
            )}

            {/* Confirmation */}
            <div className="bg-green-50 border border-green-200 rounded-xl p-4 text-green-700 text-sm">
              ✓ Your report has been submitted to the city authority. Thank you for helping improve road safety.
            </div>
          </>
        )}

        <Link to="/" className="block text-center text-blue-600 hover:underline text-sm">
          ← Submit another report
        </Link>
      </div>
    </div>
  );
}
