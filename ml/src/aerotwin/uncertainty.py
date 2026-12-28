"""Check coverage from the repo root: python -m aerotwin.uncertainty"""
import joblib
import numpy as np
import pandas as pd

from .data_loader import load_subset
from .features import make_features

EDGES = [30, 80]  # separate error margins for low, middle and high predictions


class RulRange:
    def fit(self, truth, pred):
        error = np.asarray(truth) - pred
        group = np.digitize(pred, EDGES)
        self.q = np.array([np.quantile(error[group == g], [0.1, 0.9]) for g in range(3)])
        return self

    def predict(self, pred):
        q = self.q[np.digitize(pred, EDGES)]
        low = np.clip(pred + np.minimum(q[:, 0], 0), 0, 125)
        high = np.clip(pred + np.maximum(q[:, 1], 0), 0, 125)
        return low, high


def from_validation(model):
    val = pd.read_csv("ml/artifacts/val.csv")
    return RulRange().fit(val.rul, model.predict(make_features(val)).clip(0, 125))


def main():
    model = joblib.load("ml/artifacts/lightgbm.joblib")
    prep = joblib.load("ml/artifacts/preprocessor.joblib")
    _, test, true_rul = load_subset("ml/data")
    scaled = prep.transform(test)
    last = np.flatnonzero(~scaled.unit.duplicated(keep="last"))
    pred = model.predict(make_features(scaled).iloc[last]).clip(0, 125)
    truth = true_rul.loc[scaled.unit.iloc[last]].to_numpy().clip(max=125)
    low, high = from_validation(model).predict(pred)
    print(f"coverage: {np.mean((truth >= low) & (truth <= high)):.0%}")
    print(f"average width: {np.mean(high - low):.1f} cycles")


if __name__ == "__main__":
    main()