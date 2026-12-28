"""Run from the repo root: python -m aerotwin.evaluate"""
import joblib
import numpy as np
import pandas as pd
import torch
from sklearn.linear_model import LinearRegression

from .data_loader import load_subset
from .features import make_features
from .metrics import mae, nasa_score, rmse
from .sequences import make_windows
from .train_lstm import LSTMModel
from .train_tcn import TCNModel


def main():
    prep = joblib.load("ml/artifacts/preprocessor.joblib")
    _, test, true_rul = load_subset("ml/data")
    scaled = prep.transform(test)
    last = np.flatnonzero(~scaled.unit.duplicated(keep="last"))  # last row per engine
    y = true_rul.loc[scaled.unit.iloc[last]].to_numpy()

    tr = pd.read_csv("ml/artifacts/train.csv")
    linear = LinearRegression().fit(make_features(tr), tr.rul)
    lgbm = joblib.load("ml/artifacts/lightgbm.joblib")
    X = make_features(scaled).iloc[last]
    preds = {"linear": linear.predict(X), "lightgbm": lgbm.predict(X)}

    windows = torch.from_numpy(make_windows(scaled)[last])
    for name, cls in [("lstm", LSTMModel), ("tcn", TCNModel)]:
        model = cls(len(prep.features))
        model.load_state_dict(torch.load(f"ml/artifacts/{name}.pt"))
        model.eval()
        with torch.no_grad():
            preds[name] = model(windows).numpy() * 125

    rows = []
    for name, p in preds.items():
        p = p.clip(0, 125)
        rows.append({"model": name, "MAE": mae(y, p), "RMSE": rmse(y, p),
                     "NASA_total": nasa_score(y, p)})
    table = pd.DataFrame(rows).round(2)
    print(table.to_string(index=False))
    table.to_csv("ml/artifacts/test_results.csv", index=False)


if __name__ == "__main__":
    main()