import { useMemo, useRef, useState, useEffect } from "react";
import { Activity } from "lucide-react";

const COLOR = {
  red:    "#ff3b5c",
  green:  "#00e676",
  yellow: "#ffc107",
  blue:   "#00aaff",
  muted:  "#4a5568",
  border: "#1e2a3a",
  card:   "#0d1117",
};

const LINES = [
  { key: "Auth Failures", color: COLOR.red,    width: 2   },
  { key: "Auth Success",  color: COLOR.green,  width: 1.5 },
  { key: "FW Blocks",     color: COLOR.yellow, width: 2   },
  { key: "FW Allows",     color: COLOR.blue,   width: 1   },
];

function collectRows(data, keyword) {
  const kw = keyword.toLowerCase();
  return Object.entries(data)
    .filter(([key]) => key.toLowerCase().includes(kw))
    .flatMap(([, rows]) => rows || []);
}

function bucketByMinute(rows, actionFilter) {
  const counts = {};
  rows.forEach((r) => {
    if (actionFilter) {
      const action = String(r.action || "").toLowerCase();
      if (!action.includes(actionFilter.toLowerCase())) return;
    }
    const ts = r.timestamp?.slice(0, 16);
    if (!ts) return;
    // Snap to nearest 5-minute bucket
    const [datePart, timePart] = ts.split("T");
    const [hh, mm] = timePart.split(":");
    const snapped = `${datePart}T${hh}:${String(Math.floor(parseInt(mm) / 5) * 5).padStart(2, "0")}`;
    counts[snapped] = (counts[snapped] || 0) + 1;
  });
  return counts;
}

function fmtTs(ts) {
  const d = new Date(ts);
  return `${String(d.getMonth()+1).padStart(2,"0")}/${String(d.getDate()).padStart(2,"0")} ${String(d.getHours()).padStart(2,"0")}:${String(d.getMinutes()).padStart(2,"0")}`;
}

export default function TimelineChart({ data }) {
  const containerRef = useRef(null);
  const [dims, setDims] = useState({ w: 800, h: 220 });
  const [tooltip, setTooltip] = useState(null);

  useEffect(() => {
    if (!containerRef.current) return;
    const ro = new ResizeObserver((entries) => {
      const { width } = entries[0].contentRect;
      if (width > 0) setDims({ w: width, h: 220 });
    });
    ro.observe(containerRef.current);
    return () => ro.disconnect();
  }, []);

  const chartData = useMemo(() => {
    const authRows     = collectRows(data, "auth");
    const firewallRows = collectRows(data, "firewall");

    const authFails   = bucketByMinute(authRows,     "failed");
    const authSuccess = bucketByMinute(authRows,     "success");
    const fwBlocks    = bucketByMinute(firewallRows, "block");
    const fwAllows    = bucketByMinute(firewallRows, "allow");

    const allTimes = new Set([
      ...Object.keys(authFails),
      ...Object.keys(authSuccess),
      ...Object.keys(fwBlocks),
      ...Object.keys(fwAllows),
    ]);

    if (allTimes.size === 0) return [];

    return [...allTimes].sort().map((ts) => ({
      time:            fmtTs(ts),
      "Auth Failures": authFails[ts]   || 0,
      "Auth Success":  authSuccess[ts] || 0,
      "FW Blocks":     fwBlocks[ts]    || 0,
      "FW Allows":     fwAllows[ts]    || 0,
    }));
  }, [data]);

  const fwAnomaly = useMemo(() => {
    if (!chartData.length) return null;
    const peak = [...chartData].sort((a, b) => b["FW Blocks"] - a["FW Blocks"])[0];
    return peak?.["FW Blocks"] >= 10 ? peak : null;
  }, [chartData]);

  const authAnomaly = useMemo(() => {
    if (!chartData.length) return null;
    const peak = [...chartData].sort((a, b) => b["Auth Failures"] - a["Auth Failures"])[0];
    return peak?.["Auth Failures"] >= 5 ? peak : null;
  }, [chartData]);

  const sourceInfo = useMemo(() => ({
    fwFiles:   Object.keys(data).filter((k) => k.toLowerCase().includes("firewall")).length,
    authFiles: Object.keys(data).filter((k) => k.toLowerCase().includes("auth")).length,
  }), [data]);

  // SVG layout
  const PAD = { top: 16, right: 16, bottom: 36, left: 44 };
  const W = dims.w;
  const H = dims.h;
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top  - PAD.bottom;

  const maxVal = useMemo(() => {
    if (!chartData.length) return 1;
    return Math.max(1, ...chartData.flatMap((d) => LINES.map((l) => d[l.key] || 0)));
  }, [chartData]);

  function xPos(i) {
    return PAD.left + (i / Math.max(chartData.length - 1, 1)) * innerW;
  }
  function yPos(val) {
    return PAD.top + innerH - (val / maxVal) * innerH;
  }

  function makePath(key) {
    if (!chartData.length) return "";
    return chartData.map((d, i) => `${i === 0 ? "M" : "L"}${xPos(i).toFixed(1)},${yPos(d[key]).toFixed(1)}`).join(" ");
  }

  // X-axis tick indices (show ~6 evenly spaced)
  const tickIndices = useMemo(() => {
    if (chartData.length <= 1) return [0];
    const count = Math.min(6, chartData.length);
    return Array.from({ length: count }, (_, i) =>
      Math.round(i * (chartData.length - 1) / (count - 1))
    );
  }, [chartData]);

  // Y-axis ticks
  const yTicks = useMemo(() => {
    const step = Math.ceil(maxVal / 4);
    return Array.from({ length: 5 }, (_, i) => i * step).filter((v) => v <= maxVal);
  }, [maxVal]);

  return (
    <div className="card col-span-2">
      <div className="card-title">
        <Activity size={14} />
        Event Timeline
        <span style={{ fontSize: "10px", color: COLOR.muted, marginLeft: "8px", fontFamily: "monospace" }}>
          {sourceInfo.fwFiles} firewall · {sourceInfo.authFiles} auth
        </span>
        {fwAnomaly && (
          <span className="badge badge-high" style={{ marginLeft: "auto" }}>
            FW spike: {fwAnomaly["FW Blocks"]} blocks @ {fwAnomaly.time}
          </span>
        )}
        {!fwAnomaly && authAnomaly && (
          <span className="badge badge-critical" style={{ marginLeft: "auto" }}>
            Auth spike: {authAnomaly["Auth Failures"]} failures @ {authAnomaly.time}
          </span>
        )}
      </div>

      {/* Legend */}
      <div style={{ display: "flex", gap: "16px", padding: "4px 0 8px 44px", flexWrap: "wrap" }}>
        {LINES.map((l) => (
          <div key={l.key} style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "11px", color: "#aab" }}>
            <div style={{ width: 24, height: 2, background: l.color, opacity: l.key === "FW Allows" ? 0.5 : 1 }} />
            {l.key}
          </div>
        ))}
      </div>

      {chartData.length === 0 ? (
        <div style={{ height: H, display: "flex", alignItems: "center", justifyContent: "center", color: COLOR.muted, fontSize: "13px" }}>
          No timestamped data loaded
        </div>
      ) : (
        <div ref={containerRef} style={{ width: "100%", position: "relative" }}>
          <svg width={W} height={H} style={{ display: "block", overflow: "visible" }}>
            {/* Grid lines */}
            {yTicks.map((v) => (
              <line key={v}
                x1={PAD.left} y1={yPos(v)}
                x2={PAD.left + innerW} y2={yPos(v)}
                stroke={COLOR.border} strokeWidth={1}
              />
            ))}

            {/* Y axis labels */}
            {yTicks.map((v) => (
              <text key={v} x={PAD.left - 6} y={yPos(v) + 4}
                textAnchor="end" fill={COLOR.muted} fontSize={10} fontFamily="monospace">
                {v}
              </text>
            ))}

            {/* X axis labels */}
            {tickIndices.map((i) => (
              <text key={i} x={xPos(i)} y={H - 6}
                textAnchor="middle" fill={COLOR.muted} fontSize={10} fontFamily="monospace">
                {chartData[i]?.time}
              </text>
            ))}

            {/* Anomaly reference lines */}
            {authAnomaly && (() => {
              const idx = chartData.findIndex((d) => d.time === authAnomaly.time);
              if (idx < 0) return null;
              const x = xPos(idx);
              return <line x1={x} y1={PAD.top} x2={x} y2={PAD.top + innerH} stroke={COLOR.red} strokeWidth={1} strokeDasharray="4 2" strokeOpacity={0.7} />;
            })()}
            {fwAnomaly && (() => {
              const idx = chartData.findIndex((d) => d.time === fwAnomaly.time);
              if (idx < 0) return null;
              const x = xPos(idx);
              return <line x1={x} y1={PAD.top} x2={x} y2={PAD.top + innerH} stroke={COLOR.yellow} strokeWidth={1} strokeDasharray="4 2" strokeOpacity={0.7} />;
            })()}

            {/* Data lines */}
            {LINES.map((l) => (
              <path key={l.key}
                d={makePath(l.key)}
                fill="none"
                stroke={l.color}
                strokeWidth={l.width}
                strokeOpacity={l.key === "FW Allows" ? 0.5 : 1}
              />
            ))}

            {/* Invisible hover zones per data point */}
            {chartData.map((d, i) => (
              <rect key={i}
                x={xPos(i) - (innerW / chartData.length / 2)}
                y={PAD.top}
                width={innerW / chartData.length}
                height={innerH}
                fill="transparent"
                onMouseEnter={(e) => setTooltip({ d, x: xPos(i), y: e.clientY, i })}
                onMouseLeave={() => setTooltip(null)}
              />
            ))}

            {/* Tooltip dot */}
            {tooltip && LINES.map((l) => (
              <circle key={l.key}
                cx={xPos(tooltip.i)} cy={yPos(tooltip.d[l.key])}
                r={4} fill={l.color} stroke={COLOR.card} strokeWidth={2}
              />
            ))}
          </svg>

          {/* Tooltip box */}
          {tooltip && (
            <div style={{
              position: "fixed",
              left: tooltip.x + 16,
              top: tooltip.y - 60,
              background: COLOR.card,
              border: `1px solid ${COLOR.blue}`,
              borderRadius: "4px",
              padding: "8px 12px",
              fontSize: "12px",
              fontFamily: "monospace",
              pointerEvents: "none",
              zIndex: 999,
              minWidth: 160,
            }}>
              <div style={{ color: "#8899aa", marginBottom: "4px" }}>{tooltip.d.time}</div>
              {LINES.map((l) => (
                <div key={l.key} style={{ color: l.color }}>
                  {l.key}: {tooltip.d[l.key]}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}