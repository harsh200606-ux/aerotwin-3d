import { useEffect, useState } from "react";

type Item = { name: string; effect: number };

const css = `
.shap-body { padding: 12px 16px 16px; font-size: 12px; }
.shap-note { margin: 0 0 12px; color: var(--text-secondary); }
.shap-row { display: grid; grid-template-columns: 48px 1fr 64px; gap: 10px;
  align-items: center; margin-top: 8px; }
.shap-track { position: relative; height: 12px; background: var(--bg-input); border-radius: 4px; }
.shap-zero { position: absolute; left: 50%; top: -3px; bottom: -3px; width: 1px;
  background: var(--border-strong); }
.shap-bar { position: absolute; top: 0; bottom: 0; }
.shap-value { text-align: right; }
`;

export default function ShapPanel({ unit, cycle }: { unit: number; cycle: number }) {
  const [items, setItems] = useState<Item[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      fetch(`/engines/${unit}/explain?cycle=${cycle}`, { signal: controller.signal })
        .then(r => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return r.json() as Promise<Item[]>;
        })
        .then(data => { setItems(data); setError(""); })
        .catch(() => {
          if (!controller.signal.aborted) setError("Could not load the SHAP explanation.");
        });
    }, 60);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [unit, cycle]);

  const max = Math.max(0.01, ...items.map(i => Math.abs(i.effect)));

  return (
    <section className="panel" aria-label="SHAP explanation">
      <style>{css}</style>
      <div className="panel-head">
        <span className="panel-kicker">Why this prediction (SHAP)</span>
        <span className="panel-meta mono">Engine {unit} · Cycle {cycle}</span>
      </div>
      <div className="shap-body">
        <p className="shap-note">
          Green raises the predicted RUL and red lowers it, in cycles. This shows
          what the model uses, not the physical cause.
        </p>
        {error && <p role="alert">{error}</p>}
        {!error && items.map(({ name, effect }) => {
          const up = effect >= 0;
          const color = up ? "var(--healthy)" : "var(--inspect)";
          return (
            <div className="shap-row" key={name}>
              <span className="mono">{name}</span>
              <div className="shap-track">
                <span className="shap-zero" />
                <div className="shap-bar" style={{
                  width: `${(Math.abs(effect) / max) * 50}%`,
                  background: color,
                  ...(up ? { left: "50%" } : { right: "50%" }),
                }} />
              </div>
              <span className="shap-value mono" style={{ color }}>
                {up ? "+" : ""}{effect.toFixed(2)}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}