import numpy as np


def make_windows(df, window=30):
    """One past-only window per row. Early cycles are padded with the first reading."""
    features = [c for c in df.columns if c.startswith("s")]
    X = []
    for _, engine in df.groupby("unit", sort=False):
        values = engine[features].to_numpy(np.float32)
        padded = np.vstack([np.repeat(values[:1], window - 1, axis=0), values])
        X.extend(padded[i:i + window] for i in range(len(values)))
    return np.stack(X)