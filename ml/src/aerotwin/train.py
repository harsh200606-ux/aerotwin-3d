"""Run from the repo root: python -m aerotwin.train"""
import joblib
import lightgbm as lgb
import pandas as pd
from sklearn.linear_model import LinearRegression

from .features import make_features
from .metrics import mae, nasa_score, rmse


def report(name, y, p):
    p = p.clip(0, 125)
    print(f"{name:10s} MAE {mae(y, p):6.2f}  RMSE {rmse(y, p):6.2f}  "
          f"NASA/row {nasa_score(y, p) / len(y):6.2f}")


def main():
    tr = pd.read_csv("ml/artifacts/train.csv")
    val = pd.read_csv("ml/artifacts/val.csv")
    X_tr, X_val = make_features(tr), make_features(val)

    base = LinearRegression().fit(X_tr, tr.rul)
    report("linear", val.rul, base.predict(X_val))

    model = lgb.LGBMRegressor(n_estimators=2000, learning_rate=0.02,
                              num_leaves=31, min_child_samples=50,
                              subsample=0.8, subsample_freq=1,
                              colsample_bytree=0.8, random_state=42, verbose=-1)
    model.fit(X_tr, tr.rul, eval_set=[(X_val, val.rul)],
              callbacks=[lgb.early_stopping(100, verbose=False)])
    report("lightgbm", val.rul, model.predict(X_val))
    joblib.dump(model, "ml/artifacts/lightgbm.joblib")


if __name__ == "__main__":
    main()