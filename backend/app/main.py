import joblib
import pandas as pd
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field
from aerotwin.faults import SensorChecker, inject
from aerotwin.data_loader import load_subset
from aerotwin.features import make_features
from aerotwin.uncertainty import from_validation
app = FastAPI(title="AeroTwin-3D API")
prep = joblib.load("ml/artifacts/preprocessor.joblib")
model = joblib.load("ml/artifacts/lightgbm.joblib")
_, test, true_rul = load_subset("ml/data")
checker = SensorChecker().fit(pd.read_csv("ml/artifacts/train.csv"),
                              pd.read_csv("ml/artifacts/val.csv"), prep.features)
ranges = from_validation(model)

class Reading(BaseModel):
    cycle: int = Field(ge=1)
    sensors: dict[str, float]


class History(BaseModel):
    readings: list[Reading] = Field(min_length=1)


@app.post("/predict")
def predict(history: History):
    rows = []
    for r in sorted(history.readings, key=lambda r: r.cycle):
        missing = [s for s in prep.features if s not in r.sensors]
        if missing:
            raise HTTPException(422, f"cycle {r.cycle} is missing {missing}")
        rows.append({"unit": 1, "cycle": r.cycle, **r.sensors})
    X = make_features(prep.transform(pd.DataFrame(rows)))
    rul = float(model.predict(X.tail(1))[0])
    return {"cycle": rows[-1]["cycle"], "rul": round(min(max(rul, 0), 125), 1)}


@app.get("/engines")
def engines():
    return [{"id": int(i), "final_rul": int(r)} for i, r in true_rul.items()]


@app.get("/engines/{unit}/replay")
def replay(unit: int):
    df = test[test.unit == unit]
    if df.empty:
        raise HTTPException(404, "unknown engine")
    pred = model.predict(make_features(prep.transform(df))).clip(0, 125)
    last = int(df.cycle.max())
    return [{"cycle": int(c), "predicted": round(float(p), 1),
             "actual": int(true_rul[unit]) + last - int(c)}
            for c, p in zip(df.cycle, pred)]


@app.get("/engines/{unit}/explain")
def explain(unit: int, cycle: int):
    df = test[(test.unit == unit) & (test.cycle <= cycle)]
    if df.empty:
        raise HTTPException(404, "no data for that engine and cycle")
    X = make_features(prep.transform(df)).tail(1)
    values = model.predict(X, pred_contrib=True)[0][:-1]  # last value is the baseline
    totals = {}
    for column, value in zip(X.columns, values):
        name = column.split("_")[0]
        totals[name] = totals.get(name, 0.0) + float(value)
    top = sorted(totals.items(), key=lambda t: abs(t[1]), reverse=True)[:8]
    return [{"name": n, "effect": round(v, 2)} for n, v in top]


@app.get("/engines/{unit}/fault")
def fault(unit: int, cycle: int, sensor: str, kind: str, size: float = 3):
    df = test[(test.unit == unit) & (test.cycle <= cycle)]
    if df.empty or sensor not in prep.features:
        raise HTTPException(404, "unknown engine, cycle or sensor")
    if kind not in ("bias", "drift", "noise", "dropout"):
        raise HTTPException(422, "unknown fault type")

    def run(data):
        scaled = prep.transform(data)
        rul = float(model.predict(make_features(scaled).tail(1))[0])
        return round(min(max(rul, 0), 125), 1), checker.check(scaled)

    std = prep.scaler.scale_[prep.features.index(sensor)]
    clean_rul, _ = run(df)
    faulty_rul, suspect = run(inject(df, sensor, kind, size, std))
    return {"clean": clean_rul, "faulty": faulty_rul, "suspect": suspect}

@app.get("/engines/{unit}/replay")
def replay(unit: int):
    df = test[test.unit == unit]
    if df.empty:
        raise HTTPException(404, "unknown engine")
    pred = model.predict(make_features(prep.transform(df))).clip(0, 125)
    low, high = ranges.predict(pred)
    last = int(df.cycle.max())
    return [{"cycle": int(c), "predicted": round(float(p), 1),
             "low": round(float(lo), 1), "high": round(float(hi), 1),
             "actual": int(true_rul[unit]) + last - int(c)}
            for c, p, lo, hi in zip(df.cycle, pred, low, high)]


from pathlib import Path
from fastapi.staticfiles import StaticFiles

dist = Path("frontend/dist")
if dist.exists():
    app.mount("/", StaticFiles(directory=dist, html=True), name="web")