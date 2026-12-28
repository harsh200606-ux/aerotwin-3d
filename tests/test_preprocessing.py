import numpy as np
import pandas as pd

from aerotwin.data_loader import COLUMNS, load_subset
from aerotwin.preprocessing import Preprocessor, add_rul, split_by_engine


def fake(n_units=5, cycles=200):
    rng = np.random.default_rng(0)
    rows = []
    for u in range(1, n_units + 1):
        for c in range(1, cycles + 1):
            rows.append([u, c, *rng.random(3), 5.0, *rng.random(20)])
    return pd.DataFrame(rows, columns=COLUMNS)


def test_rul_capped_and_ends_at_zero():
    df = add_rul(fake(), cap=125)
    assert df.rul.max() == 125
    assert (df.groupby("unit").rul.last() == 0).all()


def test_no_engine_leakage():
    tr, val = split_by_engine(fake())
    assert not set(tr.unit) & set(val.unit)


def test_constant_sensor_dropped_and_scaled():
    df = fake()
    out = Preprocessor().fit(df).transform(df)
    assert "s1" not in out and "s2" in out
    assert abs(out.s2.mean()) < 1e-6


def test_loader(tmp_path):
    df = fake(2, 3)
    for name in ("train", "test"):
        df.to_csv(tmp_path / f"{name}_FD001.txt", sep=" ", header=False, index=False)
    (tmp_path / "RUL_FD001.txt").write_text("10 \n20 \n")
    train, _, rul = load_subset(tmp_path)
    assert train.shape == (6, 26) and rul[2] == 20