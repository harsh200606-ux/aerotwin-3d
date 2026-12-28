"""Load NASA C-MAPSS text files."""
from pathlib import Path

import pandas as pd

SETTINGS = [f"setting_{i}" for i in range(1, 4)]
SENSORS = [f"s{i}" for i in range(1, 22)]
COLUMNS = ["unit", "cycle", *SETTINGS, *SENSORS]


def _read(path: Path) -> pd.DataFrame:
    df = pd.read_csv(path, sep=r"\s+", header=None)
    if df.shape[1] != len(COLUMNS):
        raise ValueError(f"{path}: expected {len(COLUMNS)} columns, got {df.shape[1]}")
    df.columns = COLUMNS
    return df


def load_subset(data_dir, subset="FD001"):
    """Return (train, test, test_rul). test_rul is indexed by unit id."""
    d = Path(data_dir)
    train = _read(d / f"train_{subset}.txt")
    test = _read(d / f"test_{subset}.txt")
    rul = pd.read_csv(d / f"RUL_{subset}.txt", sep=r"\s+", header=None)[0]
    units = sorted(test["unit"].unique())
    if len(rul) != len(units):
        raise ValueError("RUL file does not match the number of test engines")
    rul.index = units
    return train, test, rul