import json
from urllib.request import urlopen

runs = [("bias", 0), ("bias", -1), ("bias", -3), ("bias", -6), ("bias", 1), ("dropout", 0)]

for kind, size in runs:
    url = ("http://127.0.0.1:8000/engines/20/fault?cycle=184"
           f"&sensor=s11&kind={kind}&size={size}")
    r = json.load(urlopen(url))
    print(f"{kind:8s} {size}  without {r['clean']:6}  with {r['faulty']:6}  suspect {r['suspect']}")