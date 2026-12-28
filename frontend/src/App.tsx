import { useCallback, useEffect, useMemo, useState } from "react";
import ShapPanel from "./ShapPanel"; 
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import TurbofanTwin, { type SectionId } from "./TurbofanTwin";
import FaultPanel from "./FaultPanel";
type Info = { id: number; final_rul: number };
type Point = { cycle: number; predicted: number; actual: number; low: number; high: number };

type StatusInfo = {
  label: "Healthy" | "Monitor" | "Inspect";
  color: string;
  level: "healthy" | "monitor" | "inspect";
};

const RUL_CAP = 125;

const SECTION_LABELS: Record<string, string> = {
  fan: "Fan Assembly",
  lpc: "Low-Pressure Compressor",
  hpc: "High-Pressure Compressor",
  combustor: "Combustor",
  hpt: "High-Pressure Turbine",
  lpt: "Low-Pressure Turbine",
  nozzle: "Exhaust Nozzle",
};

function getStatus(rul: number): StatusInfo {
  if (rul > 80) return { label: "Healthy", color: "#22c55e", level: "healthy" };
  if (rul > 30) return { label: "Monitor", color: "#f59e0b", level: "monitor" };
  return { label: "Inspect", color: "#ef4444", level: "inspect" };
}

function formatNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function formatSection(id: SectionId): string {
  return SECTION_LABELS[String(id).toLowerCase()] ?? String(id);
}

export default function App() {
  const [engines, setEngines] = useState<Info[]>([]);
  const [unit, setUnit] = useState<number>(1);
  const [data, setData] = useState<Point[]>([]);
  const [index, setIndex] = useState<number>(0);

  const [loadingEngines, setLoadingEngines] = useState<boolean>(true);
  const [loadingReplay, setLoadingReplay] = useState<boolean>(true);
  const [enginesError, setEnginesError] = useState<string>("");
  const [replayError, setReplayError] = useState<string>("");
  const [reloadKey, setReloadKey] = useState<number>(0);

  const [playing, setPlaying] = useState<boolean>(false);
  const [selected, setSelected] = useState<SectionId | null>(null);
  const [explode, setExplode] = useState<number>(0);
  const [cutaway, setCutaway] = useState<boolean>(true);

  useEffect(() => {
    let active = true;
    setLoadingEngines(true);
    setEnginesError("");

    fetch("/engines")
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<Info[]>;
      })
      .then((list) => {
        if (!active) return;
        setEngines(list);
        if (list.length > 0 && !list.some((e) => e.id === unit)) {
          setUnit(list[0].id);
        }
      })
      .catch(() => {
        if (!active) return;
        setEnginesError("Cannot reach the API. Confirm uvicorn is running and try again.");
      })
      .finally(() => {
        if (active) setLoadingEngines(false);
      });

    return () => {
      active = false;
    };
  }, [reloadKey]);

  useEffect(() => {
    let active = true;
    setPlaying(false);
    setLoadingReplay(true);
    setReplayError("");
    setData([]);
    setIndex(0);

    fetch(`/engines/${unit}/replay`)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<Point[]>;
      })
      .then((points) => {
        if (!active) return;
        setData(points);
        setIndex(points.length > 0 ? points.length - 1 : 0);
      })
      .catch(() => {
        if (!active) return;
        setReplayError(`Failed to load replay for Engine ${unit}. Confirm uvicorn is running.`);
      })
      .finally(() => {
        if (active) setLoadingReplay(false);
      });

    return () => {
      active = false;
    };
  }, [unit, reloadKey]);

  useEffect(() => {
    if (!playing || data.length === 0) return;
    if (index >= data.length - 1) {
      setPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setIndex((prev) => Math.min(prev + 1, data.length - 1));
    }, 90);
    return () => window.clearTimeout(timer);
  }, [playing, index, data.length]);

  const now = data[index];
  const lastCycle = data.length > 0 ? data[data.length - 1].cycle : null;
  const rul = now?.predicted ?? RUL_CAP;
  const hpcHealth = Math.min(1, Math.max(0, rul / RUL_CAP));
  const status = getStatus(rul);
  const currentEngine = useMemo(
    () => engines.find((e) => e.id === unit),
    [engines, unit]
  );

  const error = enginesError || replayError;
  const isInitialLoading = (loadingEngines && engines.length === 0) || (loadingReplay && data.length === 0);

  const handleTogglePlay = useCallback(() => {
    if (data.length === 0) return;
    if (!playing && index >= data.length - 1) {
      setIndex(0);
    }
    setPlaying((p) => !p);
  }, [data.length, index, playing]);

  const handleRetry = useCallback(() => {
    setReloadKey((k) => k + 1);
  }, []);

  const isHpcSelected = selected !== null && String(selected).toLowerCase() === "hpc";
  const diff = now ? now.predicted - now.actual : null;
  const healthPct = Math.round(hpcHealth * 100);

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <circle cx="12" cy="12" r="9" opacity="0.45" />
              <circle cx="12" cy="12" r="2.2" />
              <path d="M12 3v6.8M19.8 16.5l-5.9-3.4M4.2 16.5l5.9-3.4" />
            </svg>
          </div>
          <div>
            <h1 className="brand-title">AeroTwin-3D</h1>
            <p className="brand-subtitle">Turbofan RUL Monitoring Console</p>
          </div>
        </div>

        <div className="topbar-controls">
          <div className="status-chip" data-level={status.level}>
            <span className="status-dot" style={{ backgroundColor: now ? status.color : "#64748b" }} />
            <span>{now ? status.label : loadingReplay ? "Syncing" : "Standby"}</span>
          </div>

          <label className="selector-wrap" htmlFor="engine-select">
            <span className="selector-label">Engine Unit</span>
            <select
              id="engine-select"
              className="engine-select"
              value={unit}
              disabled={loadingEngines || engines.length === 0}
              onChange={(e) => setUnit(Number(e.target.value))}
            >
              {engines.length === 0 ? (
                <option value={unit}>Engine {unit}</option>
              ) : (
                engines.map((e) => (
                  <option key={e.id} value={e.id}>
                    Engine {e.id} · True end RUL {formatNumber(e.final_rul)}
                  </option>
                ))
              )}
            </select>
          </label>
        </div>
      </header>

      {error && (
        <div className="alert-banner" role="alert">
          <div className="alert-text">
            <strong>Connection Error:</strong> {error}
          </div>
          <button type="button" className="btn-secondary" onClick={handleRetry}>
            Retry
          </button>
        </div>
      )}

      <main className="workspace">
        <section className="hero-grid">
          {/* Main 3D Viewport + Control Dock */}
          <div className="panel viewport-panel">
            <div className="panel-head">
              <div className="panel-title-group">
                <span className="panel-kicker">3D Digital Twin</span>
                <span className="panel-meta">
                  Engine {unit}
                  {now ? ` · Cycle ${now.cycle}` : ""}
                </span>
              </div>

              <span className="panel-meta">HPC tints amber, then red, as predicted RUL falls</span>
            </div>

            <div className="viewport-stage">
              <TurbofanTwin
                healthMap={{ hpc: hpcHealth }}
                selectedSection={selected}
                onSelectSection={setSelected}
                explode={explode}
                cutaway={cutaway}
              />

              <div className="corner corner-tl" aria-hidden="true" />
              <div className="corner corner-tr" aria-hidden="true" />
              <div className="corner corner-bl" aria-hidden="true" />
              <div className="corner corner-br" aria-hidden="true" />

              {loadingReplay && (
                <div className="viewport-overlay" role="status">
                  <div className="spinner" />
                  <span>Loading Engine {unit} telemetry…</span>
                </div>
              )}

              {selected && (
                <div className="selection-pill">
                  <span className="selection-name">{formatSection(selected)}</span>
                  <span className="selection-tag">
                    {isHpcSelected ? `Interpreted ${healthPct}%` : "Not assessed"}
                  </span>
                </div>
              )}
            </div>

            <div className="control-dock">
              <div className="replay-row">
                <button
                  type="button"
                  className="btn-play"
                  onClick={handleTogglePlay}
                  disabled={data.length === 0 || loadingReplay}
                  aria-label={playing ? "Pause cycle replay" : "Play cycle replay"}
                  aria-pressed={playing}
                >
                  {playing ? (
                    <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                      <rect x="3" y="2.5" width="3.5" height="11" rx="0.8" />
                      <rect x="9.5" y="2.5" width="3.5" height="11" rx="0.8" />
                    </svg>
                  ) : (
                    <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                      <path d="M4 2.6a.6.6 0 0 1 .92-.5l8.4 5.4a.6.6 0 0 1 0 1l-8.4 5.4a.6.6 0 0 1-.92-.5V2.6Z" />
                    </svg>
                  )}
                  <span>{playing ? "Pause" : index >= data.length - 1 && data.length > 0 ? "Replay" : "Play"}</span>
                </button>

                <div className="slider-group slider-grow">
                  <div className="slider-header">
                    <label htmlFor="cycle-slider">Cycle Scrubber</label>
                    <span className="mono">
                      {now ? `${now.cycle}${lastCycle !== null ? ` / ${lastCycle}` : ""}` : "—"}
                    </span>
                  </div>
                  <input
                    id="cycle-slider"
                    className="range-input"
                    type="range"
                    min={0}
                    max={Math.max(0, data.length - 1)}
                    value={index}
                    disabled={data.length === 0}
                    onChange={(e) => {
                      setPlaying(false);
                      setIndex(Number(e.target.value));
                    }}
                    style={{ accentColor: status.color }}
                  />
                </div>
              </div>

              <div className="twin-controls-row">
                <div className="slider-group slider-grow">
                  <div className="slider-header">
                    <label htmlFor="explode-slider">Exploded View</label>
                    <span className="mono">{Math.round(explode * 100)}%</span>
                  </div>
                  <input
                    id="explode-slider"
                    className="range-input"
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={explode}
                    onChange={(e) => setExplode(Number(e.target.value))}
                  />
                </div>

                <label className="toggle-control" htmlFor="cutaway-toggle">
                  <input
                    id="cutaway-toggle"
                    type="checkbox"
                    checked={cutaway}
                    onChange={(e) => setCutaway(e.target.checked)}
                  />
                  <span className="toggle-track" aria-hidden="true">
                    <span className="toggle-thumb" />
                  </span>
                  <span className="toggle-label">Cutaway</span>
                </label>
              </div>
            </div>
          </div>

          {/* Side Telemetry Panel */}
          <aside className="panel side-panel" aria-label="Engine health telemetry">
            <div className="panel-head">
              <span className="panel-kicker">Health Telemetry</span>
              {currentEngine && (
                <span className="panel-meta mono">
                  True end RUL {formatNumber(currentEngine.final_rul)}
                </span>
              )}
            </div>

            {isInitialLoading && !error ? (
              <div className="side-empty" role="status">
                <div className="spinner" />
                <span>Waiting for replay data…</span>
              </div>
            ) : !now ? (
              <div className="side-empty">
                <span>No replay data loaded for Engine {unit}.</span>
              </div>
            ) : (
              <>
                <div className="status-hero" data-level={status.level}>
                  <div className="status-hero-top">
                    <span className="status-label">Engine Status</span>
                    <span className="status-badge" style={{ color: status.color, borderColor: `${status.color}55`, background: `${status.color}18` }}>
                      {status.label}
                    </span>
                  </div>

                  <div className="rul-readout">
                    <span className="rul-value mono" style={{ color: status.color }}>
                      {formatNumber(now.predicted)}
                    </span>
                    <span className="rul-unit">predicted cycles left</span>
                  </div>
                  <div className="panel-meta">
                      Likely range: {formatNumber(now.low)} to {formatNumber(now.high)} cycles
                  </div>

                  <div className="rul-gauge" aria-label={`Predicted RUL ${formatNumber(now.predicted)} of ${RUL_CAP}`}>
                    <div className="rul-gauge-fill" style={{ width: `${healthPct}%`, background: status.color }} />
                    <span className="rul-marker" style={{ left: `${(30 / RUL_CAP) * 100}%` }} title="Inspect threshold (30)" />
                    <span className="rul-marker" style={{ left: `${(80 / RUL_CAP) * 100}%` }} title="Monitor threshold (80)" />
                  </div>
                  <div className="rul-gauge-scale mono">
                    <span>0</span>
                    <span>30</span>
                    <span>80</span>
                    <span>{RUL_CAP}+</span>
                  </div>
                </div>

                <div className="kpi-grid">
                  <div className="kpi-card">
                    <span className="kpi-label">Current Cycle</span>
                    <span className="kpi-value mono">{now.cycle}</span>
                    {lastCycle !== null && (
                      <span className="kpi-sub mono">of {lastCycle}</span>
                    )}
                  </div>

                  <div className="kpi-card">
                    <span className="kpi-label">Actual RUL</span>
                    <span className="kpi-value mono">{formatNumber(now.actual)}</span>
                    <span className="kpi-sub">cycles remaining</span>
                  </div>

                  <div className="kpi-card">
                    <span className="kpi-label">Pred − Actual</span>
                    <span className="kpi-value mono">
                      {diff !== null ? `${diff > 0 ? "+" : ""}${formatNumber(diff)}` : "—"}
                    </span>
                    <span className="kpi-sub">cycle delta</span>
                  </div>

                  <div className="kpi-card">
                    <span className="kpi-label">HPC Color Index</span>
                    <span className="kpi-value mono" style={{ color: status.color }}>
                      {healthPct}%
                    </span>
                    <span className="kpi-sub">interpreted</span>
                  </div>
                </div>

                <div className="inspector-box">
                  <div className="inspector-head">
                    <span className="kpi-label">Selected Section</span>
                    {selected && (
                      <button
                        type="button"
                        className="btn-link"
                        onClick={() => setSelected(null)}
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  {selected ? (
                    <div className="inspector-body">
                      <span className="inspector-name">{formatSection(selected)}</span>
                      <span className="inspector-state">
                        {isHpcSelected
                          ? `Mapped to predicted RUL (${formatNumber(now.predicted)} cycles)`
                          : "Not assessed by this model"}
                      </span>
                    </div>
                  ) : (
                    <p className="inspector-hint">
                      Click any engine section in the 3D view to inspect it.
                    </p>
                  )}
                </div>
              </>
            )}

            <div className="disclaimer-box">
              <span className="disclaimer-title">Interpretation Note</span>
              <p>
                HPC colouring is an interpretation based on FD001&apos;s fault mode, not a
                diagnosis. Other sections are not assessed.
              </p>
            </div>
          </aside>
        </section>

        {/* RUL Chart */}
        <section className="panel chart-panel" aria-label="Remaining useful life chart">
          <div className="panel-head">
            <div className="panel-title-group">
              <span className="panel-kicker">RUL Trajectory</span>
              <span className="panel-meta">Predicted vs Actual · Engine {unit}</span>
            </div>
            <div className="chart-thresholds mono">
              <span><i style={{ background: "#22c55e" }} /> Healthy &gt; 80</span>
              <span><i style={{ background: "#f59e0b" }} /> Monitor &gt; 30</span>
              <span><i style={{ background: "#ef4444" }} /> Inspect ≤ 30</span>
            </div>
          </div>

          <div className="chart-wrap">
            {loadingReplay && data.length === 0 ? (
              <div className="chart-empty" role="status">
                <div className="spinner" />
                <span>Loading RUL chart…</span>
              </div>
            ) : data.length === 0 ? (
              <div className="chart-empty">
                <span>No replay data available to plot.</span>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={280}>
                <LineChart data={data} margin={{ top: 12, right: 20, left: 0, bottom: 4 }}>
                  <CartesianGrid stroke="#1e2d44" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="cycle"
                    stroke="#64748b"
                    tick={{ fill: "#94a3b8", fontSize: 12 }}
                    tickLine={false}
                    axisLine={{ stroke: "#1e2d44" }}
                    label={{
                      value: "Cycle",
                      position: "insideBottomRight",
                      offset: -2,
                      fill: "#64748b",
                      fontSize: 11,
                    }}
                  />
                  <YAxis
                    stroke="#64748b"
                    tick={{ fill: "#94a3b8", fontSize: 12 }}
                    tickLine={false}
                    axisLine={false}
                    width={42}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "rgba(6, 11, 20, 0.96)",
                      border: "1px solid #263852",
                      borderRadius: "8px",
                      fontSize: "12px",
                      color: "#e2e8f0",
                      boxShadow: "0 12px 28px rgba(0, 0, 0, 0.45)",
                    }}
                    labelStyle={{ color: "#94a3b8", marginBottom: 4, fontWeight: 600 }}
                    labelFormatter={(label) => `Cycle ${label}`}
                    formatter={(value, name) => {
                      const num = typeof value === "number" ? formatNumber(value) : String(value ?? "");
                      const label = name === "predicted" ? "Predicted RUL" : "Actual RUL";
                      return [num, label];
                    }}
                  />
                  <Legend
                    wrapperStyle={{ fontSize: "12px", paddingTop: "8px" }}
                    formatter={(value) => (value === "predicted" ? "Predicted RUL" : "Actual RUL")}
                  />
                  <ReferenceLine y={80} stroke="#22c55e" strokeOpacity={0.35} strokeDasharray="4 4" />
                  <ReferenceLine y={30} stroke="#ef4444" strokeOpacity={0.35} strokeDasharray="4 4" />
                  <Line
                    type="monotone"
                    dataKey="actual"
                    stroke="#94a3b8"
                    strokeWidth={2}
                    strokeDasharray="5 4"
                    dot={false}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="predicted"
                    stroke="#38bdf8"
                    strokeWidth={2.5}
                    dot={false}
                    isAnimationActive={false}
                  />
                  {now && (
                    <ReferenceLine
                      x={now.cycle}
                      stroke={status.color}
                      strokeWidth={2}
                    />
                  )}
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>
        {now && <ShapPanel unit={unit} cycle={now.cycle} />} 
        {now && <FaultPanel unit={unit} cycle={now.cycle} />}
      </main>
    </div>
  );
}