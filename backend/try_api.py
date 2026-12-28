import json
from urllib.request import Request, urlopen

from aerotwin.data_loader import SENSORS, load_subset

_, test, true_rul = load_subset("ml/data")
engine = test[test.unit == 1]
body = {"readings": [{"cycle": int(r.cycle), "sensors": {s: float(getattr(r, s)) for s in SENSORS}}
                     for r in engine.itertuples()]}
req = Request("http://127.0.0.1:8000/predict", data=json.dumps(body).encode(),
              headers={"Content-Type": "application/json"})
print("predicted:", json.load(urlopen(req)), "actual RUL:", int(true_rul[1]))