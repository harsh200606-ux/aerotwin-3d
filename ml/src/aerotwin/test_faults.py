"""Run from the repo root: python -m aerotwin.test_faults"""
import joblib
import pandas as pd

from .data_loader import load_subset
from .faults import SensorChecker, inject

FAULTS = [("bias", 1), ("bias", 3), ("bias", -3), ("bias", 6),
          ("drift", 3), ("noise", 3), ("dropout", 0)]


def main():
    prep = joblib.load("ml/artifacts/preprocessor.joblib")
    checker = SensorChecker().fit(pd.read_csv("ml/artifacts/train.csv"),
                                  pd.read_csv("ml/artifacts/val.csv"), prep.features)
    _, test, _ = load_subset("ml/data")
    engines = [e for _, e in test.groupby("unit")]

    healthy = [e for e in engines if checker.check(prep.transform(e)) is None]
    alarms = len(engines) - len(healthy)
    print(f"false alarms: {alarms} of {len(engines)} engines")

    rows = []
    for kind, size in FAULTS:
        flagged = correct = total = 0
        for i, sensor in enumerate(prep.features):
            std = prep.scaler.scale_[i]
            for engine in healthy:
                found = checker.check(prep.transform(inject(engine, sensor, kind, size, std)))
                flagged += found is not None
                correct += found == sensor
                total += 1
        rows.append({"fault": kind, "size": size,
                     "flagged_%": round(100 * flagged / total, 1),
                     "right_sensor_%": round(100 * correct / total, 1)})
        print(rows[-1])

    pd.DataFrame(rows).to_csv("ml/artifacts/fault_results.csv", index=False)


if __name__ == "__main__":
    main()