import { useEffect, useState } from "react";

const SENSORS = [
  "s2", "s3", "s4", "s7", "s8", "s9", "s11",
  "s12", "s13", "s14", "s15", "s17", "s20", "s21",
] as const;

const FAULT_KINDS = ["bias", "drift", "noise", "dropout"] as const;
type FaultKind = (typeof FAULT_KINDS)[number];

type Result = {
  clean: number;
  faulty: number;
  suspect: string | null;
};

const RUL_CAP = 125;

function formatRul(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function capitalize(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

export default function FaultPanel({ unit, cycle }: { unit: number; cycle: number }) {
  const [sensor, setSensor] = useState<string>("s11");
  const [kind, setKind] = useState<FaultKind>("bias");
  const [size, setSize] = useState<number>(3);
  const [result, setResult] = useState<Result | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>("");

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    const timer = window.setTimeout(() => {
      setLoading(true);
      setError("");

      const params = new URLSearchParams({
        cycle: String(cycle),
        sensor,
        kind,
        size: String(size),
      });

      fetch(`/engines/${unit}/fault?${params.toString()}`, {
        signal: controller.signal,
      })
        .then((r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return r.json() as Promise<Result>;
        })
        .then((data) => {
          if (!active) return;
          setResult(data);
        })
        .catch((err: unknown) => {
          if (!active || (err instanceof DOMException && err.name === "AbortError")) return;
          setResult(null);
          setError("Could not run fault simulation for this cycle.");
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 120);

    return () => {
      active = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [unit, cycle, sensor, kind, size]);

  const delta = result ? result.faulty - result.clean : null;
  const cleanPct = result ? Math.min(100, Math.max(0, (result.clean / RUL_CAP) * 100)) : 0;
  const faultyPct = result ? Math.min(100, Math.max(0, (result.faulty / RUL_CAP) * 100)) : 0;
  const isDropout = kind === "dropout";

  return (
    <section className="panel fault-panel" aria-label="Fault injection simulation">
      <div className="panel-head">
        <div className="panel-title-group">
          <span className="panel-kicker">Fault Injection (Simulation)</span>
          <span className="panel-meta mono">
            Engine {unit} · Cycle {cycle}
          </span>
        </div>

        <span className="fault-sim-badge">Stress Test</span>
      </div>

      <p className="fault-note">
        Injects a synthetic sensor fault to test model sensitivity and suspect-sensor
        detection. This is a simulation, not an actual engine fault.
      </p>

      <div className="fault-controls">
        <label className="fault-field" htmlFor="fault-sensor">
          <span className="fault-field-label">Sensor</span>
          <select
            id="fault-sensor"
            className="engine-select"
            value={sensor}
            onChange={(e) => setSensor(e.target.value)}
          >
            {SENSORS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>

        <label className="fault-field" htmlFor="fault-kind">
          <span className="fault-field-label">Fault Type</span>
          <select
            id="fault-kind"
            className="engine-select"
            value={kind}
            onChange={(e) => setKind(e.target.value as FaultKind)}
          >
            {FAULT_KINDS.map((k) => (
              <option key={k} value={k}>
                {capitalize(k)}
              </option>
            ))}
          </select>
        </label>

        <div className="slider-group fault-size">
          <div className="slider-header">
            <label htmlFor="fault-size-slider">Magnitude</label>
            <span className="mono">{isDropout ? "N/A (dropout)" : `${size}σ`}</span>
          </div>
          <input
            id="fault-size-slider"
            className="range-input"
            type="range"
            min={1}
            max={8}
            step={1}
            value={size}
            disabled={isDropout}
            onChange={(e) => setSize(Number(e.target.value))}
          />
        </div>
      </div>

      {error ? (
        <div className="fault-state fault-error" role="alert">
          {error}
        </div>
      ) : loading && !result ? (
        <div className="fault-state" role="status">
          <div className="spinner" />
          <span>Running fault simulation…</span>
        </div>
      ) : result ? (
        <div className={`fault-results${loading ? " fault-refreshing" : ""}`}>
          <div className="fault-kpi-row">
            <div className="fault-kpi">
              <span className="kpi-label">Without Fault</span>
              <span className="fault-kpi-val mono">{formatRul(result.clean)}</span>
              <span className="kpi-sub">cycles</span>
            </div>

            <div className="fault-kpi">
              <span className="kpi-label">With Fault</span>
              <span
                className="fault-kpi-val mono"
                style={{ color: result.suspect ? "var(--monitor)" : "var(--accent)" }}
              >
                {formatRul(result.faulty)}
              </span>
              <span className="kpi-sub">cycles</span>
            </div>

            <div className="fault-kpi">
              <span className="kpi-label">Shift (Δ)</span>
              <span
                className="fault-kpi-val mono"
                style={{
                  color:
                    delta !== null && Math.abs(delta) >= 10
                      ? "var(--inspect)"
                      : "var(--text-primary)",
                }}
              >
                {delta !== null ? `${delta > 0 ? "+" : ""}${formatRul(delta)}` : "—"}
              </span>
              <span className="kpi-sub">cycles</span>
            </div>
          </div>

          <div className="fault-bars" aria-label="Clean vs faulty RUL comparison">
            <div className="fault-bar-row">
              <span className="fault-bar-label">Clean</span>
              <div className="fault-bar-track">
                <div
                  className="fault-bar-fill"
                  style={{ width: `${cleanPct}%`, background: "#94a3b8" }}
                />
              </div>
              <span className="fault-bar-num mono">{formatRul(result.clean)}</span>
            </div>
            <div className="fault-bar-row">
              <span className="fault-bar-label">Faulty</span>
              <div className="fault-bar-track">
                <div
                  className="fault-bar-fill"
                  style={{
                    width: `${faultyPct}%`,
                    background: result.suspect ? "var(--monitor)" : "var(--accent)",
                  }}
                />
              </div>
              <span className="fault-bar-num mono">{formatRul(result.faulty)}</span>
            </div>
          </div>

          <div
            className={`fault-suspect ${result.suspect ? "is-alert" : "is-clear"}`}
            role={result.suspect ? "alert" : "status"}
          >
            <span className="fault-suspect-dot" aria-hidden="true" />
            <span>
              {result.suspect
                ? `Suspect sensor: ${result.suspect}. Do not trust this prediction.`
                : "No suspect sensor detected."}
            </span>
          </div>
        </div>
      ) : null}
    </section>
  );
}