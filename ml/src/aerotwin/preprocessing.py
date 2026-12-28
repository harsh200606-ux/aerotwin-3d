"""Preprocessing shared by training and serving (single operating condition)."""
import numpy as np
import pandas as pd
from sklearn.preprocessing import StandardScaler

from .data_loader import SENSORS


def add_rul(df: pd.DataFrame, cap: int = 125) -> pd.DataFrame:
    """Label run-to-failure data. Do not use on the truncated test set."""
    last = df.groupby("unit")["cycle"].transform("max")
    return df.assign(rul=(last - df["cycle"]).clip(upper=cap))


def split_by_engine(df: pd.DataFrame, val_fraction=0.2, seed=42):
    units = np.random.default_rng(seed).permutation(df["unit"].unique())
    n_val = max(1, round(len(units) * val_fraction))
    is_val = df["unit"].isin(units[:n_val])
    return df[~is_val].copy(), df[is_val].copy()


class Preprocessor:
    """Fit on training engines only, then reuse everywhere (save with joblib).

    FD002 and FD004 need per-regime scaling, which is not handled here.
    """

    def fit(self, df: pd.DataFrame):
        self.features = [s for s in SENSORS if df[s].nunique() > 2 and df[s].std() > 1e-6]
        self.scaler = StandardScaler().fit(df[self.features])
        return self

    def transform(self, df: pd.DataFrame) -> pd.DataFrame:
        out = df.copy()
        out[self.features] = self.scaler.transform(df[self.features])
        keep = ["unit", "cycle", *self.features]
        if "rul" in df:
            keep.append("rul")
        return out[keep]