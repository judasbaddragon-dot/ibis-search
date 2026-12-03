import json, pathlib
for l in (pathlib.Path(__file__).parent / "out" / "reports.jsonl").read_text().splitlines():
    j = json.loads(l)
    if "events" not in j:
        if "echo" in j: print("echo (cabeçalhos que o iframe recebeu):", j)
        continue
    D = [e["d"] for e in j["events"] if isinstance(e["d"], dict)]
    inf = [x["info"] for x in D if isinstance(x.get("info"), dict)]
    print(f'{j["case"]:<90} origem={j["origin"][:16]} '
          f'onStateChange={[x["info"] for x in D if x.get("event") == "onStateChange"]} '
          f'onError={[x["info"] for x in D if x.get("event") == "onError"]} '
          f'tempo_max={max([x["currentTime"] for x in inf if "currentTime" in x], default=None)}')
