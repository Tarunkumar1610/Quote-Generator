import pathlib, re
t = pathlib.Path("js/languages.js").read_text(encoding="utf-8")
ids = re.findall(r'id: "([^"]+)"', t)
print("count", len(ids))
print("dupes", [i for i in ids if ids.count(i) > 1])
