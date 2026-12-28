import numpy as np
from sklearn.linear_model import LinearRegression


def inject(df, sensor, kind, size, std, length=30):
    """Corrupt the last `length` cycles. `size` is in training standard deviations."""
    out = df.copy()
    n = min(length, len(out))
    values = out[sensor].to_numpy(float).copy()
    if kind == "bias":
        values[-n:] += size * std
    elif kind == "drift":
        values[-n:] += np.linspace(0, size * std, n)
    elif kind == "noise":
        values[-n:] += np.random.default_rng(42).normal(0, size * std, n)
    elif kind == "dropout":
        values[-n:] = 0
    out[sensor] = values
    return out


class SensorChecker:
    """Flags a sensor that disagrees with what the other sensors suggest."""

    def fit(self, train, val, features):
        self.features = features
        self.models, self.std, self.limit = {}, {}, {}
        for s in features:
            others = [f for f in features if f != s]
            m = LinearRegression().fit(train[others], train[s])
            self.models[s] = m
            self.std[s] = (train[s] - m.predict(train[others])).std()
            scores = [self._score(e, s) for _, e in val.groupby("unit")]
            self.limit[s] = float(np.quantile(np.concatenate(scores), 0.999))
        return self

    def _score(self, df, s):
        others = [f for f in self.features if f != s]
        z = (df[s] - self.models[s].predict(df[others])) / self.std[s]
        return np.sqrt((z ** 2).rolling(10, min_periods=10).mean()).dropna().to_numpy()

    def check(self, df):
        """Return the most suspicious sensor, or None."""
        ratios = {}
        for s in self.features:
            score = self._score(df, s)
            if len(score):
                ratios[s] = score[-1] / self.limit[s]
        worst = max(ratios, key=ratios.get, default=None)
        return worst if worst and ratios[worst] > 1 else None