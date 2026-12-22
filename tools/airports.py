#!/usr/bin/env python3
"""Writes src/pkjs/airports.js: the ICAO codes of every airport with a TAF, from aviationweather.gov's
station list (https://aviationweather.gov/data/api/ "Cache files"). Run it now and then to refresh them."""
import collections
import gzip
import json
import pathlib
import textwrap
import urllib.request

URL = "https://aviationweather.gov/data/cache/stations.cache.json.gz"
OUT = pathlib.Path(__file__).parent.parent / "src/pkjs/airports.js"

stations = json.loads(gzip.decompress(urllib.request.urlopen(URL, timeout=60).read()))
codes = sorted({s["icaoId"] for s in stations if s.get("icaoId") and "TAF" in (s.get("siteType") or [])})
by_start = collections.defaultdict(str)
for code in codes:
    by_start[code[:2]] += code[2:]
packed = " ".join(start + ends for start, ends in by_start.items())
# A line of the string breaks only where the list has a space, or inside a long run (joined again by +).
lines = textwrap.wrap(packed, 108, drop_whitespace=False)
OUT.write_text(
    "// Written by tools/airports.py: the airports with a TAF (aviationweather.gov's station list), as ICAO codes\n"
    "// packed by their first two letters: \"KBAFBE\" is KBAF and KBBE.\n"
    "var PACKED = " + " +\n  ".join("'" + line + "'" for line in lines) + ";\n\n"
    "var ends = {};\n"
    "PACKED.split(' ').forEach(function (run) { ends[run.substring(0, 2)] = run.substring(2); });\n\n"
    "// Whether an ICAO code is an airport with a TAF.\n"
    "function has(id) {\n"
    "  var list = ends[id.substring(0, 2)] || '';\n"
    "  for (var i = 0; i < list.length; i += 2) if (list.substring(i, i + 2) === id.substring(2)) return true;\n"
    "  return false;\n"
    "}\n\nmodule.exports = { has: has };\n")
print(len(codes), "airports")
