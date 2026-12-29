"""Match the shipped city directory to GeoNames first-level administrative divisions."""

import json
import sys
import zipfile
from collections import defaultdict
from pathlib import Path

root = Path(sys.argv[1])
admin_file = root / "admin1CodesASCII.txt"
admins = dict(line.split("\t")[:2] for line in admin_file.read_text(encoding="utf8").splitlines())
index = defaultdict(set)
locations = defaultdict(set)

with zipfile.ZipFile(root / "cities15000.zip") as archive:
    for line in archive.read("cities15000.txt").decode().splitlines():
        fields = line.split("\t")
        country = fields[8]
        region = admins.get(country + "." + fields[10])
        place = country, round(float(fields[4]), 2), round(float(fields[5]), 2)
        index[place, fields[1]].add(region)
        locations[place].add(region)


def lookup(row):
    place = row[3], row[4], row[5]
    matches = index.get((place, row[0])) or locations.get(place, set())
    if len(matches) == 1:
        return next(iter(matches)) or ""
    return ""


cities = json.loads(Path("public/cities.json").read_text(encoding="utf8"))
regions = [lookup(row) for row in cities]
names = sorted(set(regions))
ids = {name: i for i, name in enumerate(names)}
print(f"{len(cities)} cities, {regions.count('')} without a region")
data = [names, [ids[name] for name in regions]]
Path("public/regions.json").write_text(json.dumps(data, separators=(",", ":")), encoding="utf8")
