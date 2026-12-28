"""Run from the repo root: python -m aerotwin.score_capped"""
import joblib
import numpy as np
import torch

from .data_loader import load_subset
from .features import make_features
from .metrics import mae, nasa_score, rmse
from .run_regimes import OUT, SUBSET
from .sequences import make_windows
from .train_lstm import LSTMModel
from .train_tcn import TCNModel


def main():
    prep = joblib.load(OUT / "preprocessor.joblib")
    _, test, true_rul = load_subset("ml/data", SUBSET)
    te = prep.transform(test)
    last = np.flatnonzero(~te.unit.duplicated(keep="last"))
    y = true_rul.loc[te.unit.iloc[last]].to_numpy()
    print(f"engines with true RUL above 125: {(y > 125).sum()} of {len(y)}")

    gbm = joblib.load(OUT / "lightgbm.joblib")
    preds = {"lightgbm": gbm.predict(make_features(te).iloc[last])}
    windows = torch.from_numpy(make_windows(te)[last])
    for name, cls in [("lstm", LSTMModel), ("tcn", TCNModel)]:
        model = cls(len(prep.features))
        model.load_state_dict(torch.load(OUT / f"{name}.pt"))
        model.eval()
        with torch.no_grad():
            preds[name] = model(windows).numpy() * 125

    for label, truth in [("uncapped", y), ("capped at 125", y.clip(max=125))]:
        print(f"\n{label}")
        for name, p in preds.items():
            p = p.clip(0, 125)
            print(f"{name:9s} MAE {mae(truth, p):6.2f}  RMSE {rmse(truth, p):6.2f}  "
                  f"NASA {nasa_score(truth, p):9.2f}")


if __name__ == "__main__":
    main()