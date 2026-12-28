import pandas as pd


def make_features(df: pd.DataFrame, window: int = 20) -> pd.DataFrame:
    """Past-only rolling features. Expects rows sorted by unit and cycle."""
    sensors = [c for c in df.columns if c.startswith("s")]
    roll = df.groupby("unit")[sensors].rolling(window, min_periods=1)
    mean = roll.mean().reset_index(level=0, drop=True).add_suffix("_mean")
    std = roll.std().reset_index(level=0, drop=True).fillna(0).add_suffix("_std")
    trend = df.groupby("unit")[sensors].diff(window).fillna(0).add_suffix("_diff")
    return pd.concat([df[["cycle", *sensors]], mean, std, trend], axis=1)