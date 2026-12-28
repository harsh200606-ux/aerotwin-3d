"""Run from the repo root: python -m aerotwin.run_regimes"""
from pathlib import Path
import sys
import joblib
import lightgbm as lgb
import numpy as np
import pandas as pd
import torch
from torch import nn
from torch.utils.data import DataLoader, TensorDataset

from .data_loader import load_subset
from .features import make_features
from .metrics import mae, nasa_score, rmse
from .preprocessing import add_rul, split_by_engine
from .regimes import RegimePreprocessor
from .sequences import make_windows
from .train_lstm import LSTMModel
from .train_tcn import TCNModel

SUBSET = "FD002"
OUT = Path("ml/artifacts") / SUBSET
SUBSET = sys.argv[1] if len(sys.argv) > 1 else "FD002"

def train_net(model, tr, val, name):
    X = torch.from_numpy(make_windows(tr))
    X_val = torch.from_numpy(make_windows(val))
    y = torch.tensor(tr.rul.values / 125, dtype=torch.float32)
    loader = DataLoader(TensorDataset(X, y), batch_size=256, shuffle=True)
    opt = torch.optim.Adam(model.parameters(), lr=1e-3)
    best, waited = float("inf"), 0
    for epoch in range(1, 61):
        model.train()
        for xb, yb in loader:
            opt.zero_grad()
            nn.functional.mse_loss(model(xb), yb).backward()
            nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            opt.step()
        model.eval()
        with torch.no_grad():
            score = rmse(val.rul, (model(X_val).numpy() * 125).clip(0, 125))
        print(f"{name} epoch {epoch:2d}  val RMSE {score:.2f}")
        if score < best:
            best, waited = score, 0
            torch.save(model.state_dict(), OUT / f"{name}.pt")
        else:
            waited += 1
            if waited == 8:
                break
    model.load_state_dict(torch.load(OUT / f"{name}.pt"))
    model.eval()
    return model


def main():
    torch.manual_seed(42)
    OUT.mkdir(parents=True, exist_ok=True)
    train, test, true_rul = load_subset("ml/data", SUBSET)
    tr, val = split_by_engine(add_rul(train))
    prep = RegimePreprocessor().fit(tr)
    joblib.dump(prep, OUT / "preprocessor.joblib")
    tr, val, te = prep.transform(tr), prep.transform(val), prep.transform(test)
    print("sensors kept:", prep.features)

    gbm = lgb.LGBMRegressor(n_estimators=2000, learning_rate=0.02, num_leaves=31,
                            min_child_samples=50, subsample=0.8, subsample_freq=1,
                            colsample_bytree=0.8, random_state=42, verbose=-1)
    gbm.fit(make_features(tr), tr.rul, eval_set=[(make_features(val), val.rul)],
            callbacks=[lgb.early_stopping(100, verbose=False)])
    joblib.dump(gbm, OUT / "lightgbm.joblib")

    last = np.flatnonzero(~te.unit.duplicated(keep="last"))
    y = true_rul.loc[te.unit.iloc[last]].to_numpy()
    preds = {"lightgbm": gbm.predict(make_features(te).iloc[last])}
    windows = torch.from_numpy(make_windows(te)[last])
    for name, cls in [("lstm", LSTMModel), ("tcn", TCNModel)]:
        model = train_net(cls(len(prep.features)), tr, val, name)
        with torch.no_grad():
            preds[name] = model(windows).numpy() * 125

    rows = []
    for name, p in preds.items():
        p = p.clip(0, 125)
        rows.append({"model": name, "MAE": mae(y, p), "RMSE": rmse(y, p),
                     "NASA_total": nasa_score(y, p)})
    table = pd.DataFrame(rows).round(2)
    print(table.to_string(index=False))
    table.to_csv(OUT / "test_results.csv", index=False)


if __name__ == "__main__":
    main()