"""Scaling per operating condition, for FD002 and FD004."""
import pandas as pd

from .data_loader import SENSORS


def regime(df):
    return df["setting_1"].round().astype(int)  # FD002 has six distinct values


class RegimePreprocessor:
    def fit(self, df):
        grouped = df.groupby(regime(df))
        # keep sensors that still vary within an operating condition
        counts = grouped[SENSORS].nunique().median()
        self.features = [s for s in SENSORS if counts[s] > 2]
        self.mean = grouped[self.features].mean()
        self.std = grouped[self.features].std().replace(0, 1)
        return self

    def transform(self, df):
        keys = regime(df)
        unknown = set(keys) - set(self.mean.index)
        if unknown:
            raise ValueError(f"unknown operating conditions: {unknown}")
        values = ((df[self.features].to_numpy() - self.mean.loc[keys].to_numpy())
                  / self.std.loc[keys].to_numpy())
        out = pd.DataFrame(values, columns=self.features, index=df.index)
        keep = df[[c for c in ("unit", "cycle", "rul") if c in df]]
        return pd.concat([keep, out], axis=1)