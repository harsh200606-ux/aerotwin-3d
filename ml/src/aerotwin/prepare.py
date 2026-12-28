"""Run from the repo root: python -m aerotwin.prepare"""
from pathlib import Path

import joblib
import yaml

from .data_loader import load_subset
from .preprocessing import Preprocessor, add_rul, split_by_engine


def main():
    cfg = yaml.safe_load(Path("config/train.yaml").read_text())
    train, _, _ = load_subset(cfg["data_dir"], cfg["subset"])
    tr, val = split_by_engine(add_rul(train, cfg["rul_cap"]), cfg["val_fraction"], cfg["seed"])
    prep = Preprocessor().fit(tr)
    out = Path("ml/artifacts")
    out.mkdir(parents=True, exist_ok=True)
    joblib.dump(prep, out / "preprocessor.joblib")
    prep.transform(tr).to_csv(out / "train.csv", index=False)
    prep.transform(val).to_csv(out / "val.csv", index=False)
    print(f"train engines: {tr.unit.nunique()}, val engines: {val.unit.nunique()}")
    print(f"sensors kept ({len(prep.features)}): {prep.features}")


if __name__ == "__main__":
    main()