# /// script
# dependencies = ["shapely==2.1.2"]
# ///
"""Build the Junggye supplement from the pinned Overture GeoJSON extract."""

from collections import Counter
from hashlib import sha256
import json
from math import cos, radians
from pathlib import Path
import sys

from shapely.geometry import LineString, Polygon, box, shape
from shapely.ops import transform, unary_union


REGION = Path(__file__).resolve().parents[1] / "data" / "nowon" / "junggye"
RELEASE = "2026-11-18.0"
EAST_ASIAN_BUILDINGS = "doi:10.5281/zenodo.8174931"


def main(source_path):
    payload = source_path.read_bytes()
    features = json.loads(payload)["features"]
    route = json.loads((REGION / "route.json").read_text())
    terrain = json.loads((REGION / "terrain.json").read_text())
    osm = json.loads((REGION / "raw" / "overpass.json").read_text())["elements"]
    land = json.loads((REGION / "raw" / "land-use.json").read_text())["elements"]
    lat, lon = terrain["center"]
    half = terrain["size"] / 2
    metres_per_lon = 111320 * cos(radians(lat))
    extent = box(-half, -half, half, half)

    def project(lng, latitude):
        return (lng - lon) * metres_per_lon, (lat - latitude) * 111132

    def unproject(ring):
        return [[round(lon + x / metres_per_lon, 8), round(lat - z / 111132, 8)] for x, z in ring]

    mapped = []
    open_space = []
    roads = [LineString([project(lng, latitude) for latitude, lng in route["path"]]).buffer(2)]
    road_radius = {
        "motorway": 6.5, "trunk": 6.5, "primary": 6.5, "secondary": 4,
        "tertiary": 4, "residential": 2.5, "unclassified": 2.5,
        "living_street": 2.5, "service": 1.6,
    }
    for element in [*osm, *land]:
        if element["type"] != "way" or not element.get("geometry"):
            continue
        tags = element.get("tags", {})
        points = [project(point["lon"], point["lat"]) for point in element["geometry"]]
        if len(points) < 2:
            continue
        if tags.get("highway") in road_radius and tags.get("tunnel") not in ("yes", "building_passage"):
            roads.append(LineString(points).buffer(road_radius[tags["highway"]]))
        if len(points) < 4 or points[0] != points[-1]:
            continue
        if tags.get("building") not in (None, "no"):
            mapped.append(Polygon(points).buffer(0))
        if tags.get("leisure") in ("pitch", "playground") or tags.get("natural") == "water":
            open_space.append(Polygon(points).buffer(0))
    blocked_roads = unary_union(roads)
    blocked_space = unary_union(open_space)
    mapped_buildings = unary_union(mapped)

    accepted = []
    footprints = []
    reasons = Counter()
    # Prefer OpenStreetMap additions over an overlapping machine-derived estimate.
    features.sort(key=lambda feature: (
        all(s["dataset"] != "OpenStreetMap" for s in feature["properties"].get("sources", [])),
        str(feature["id"]),
    ))
    for feature in features:
        props = feature["properties"]
        if props.get("is_underground") or not feature.get("geometry"):
            reasons["no_surface_geometry"] += 1
            continue
        footprint = transform(project, shape(feature["geometry"]))
        if footprint.geom_type != "Polygon" or not footprint.is_valid or footprint.area < 16:
            reasons["invalid_or_small"] += 1
            continue
        if not extent.covers(footprint):
            reasons["outside_extent"] += 1
            continue
        if mapped_buildings.intersection(footprint).area > 0.5 or any(
            polygon.intersection(footprint).area > 0.5 for polygon in footprints
        ):
            reasons["existing_building_overlap"] += 1
            continue
        if any(obstacle.intersection(footprint).area > 0.1 for obstacle in [blocked_roads, blocked_space]):
            reasons["road_or_open_space_overlap"] += 1
            continue
        sources = sorted({source["dataset"] for source in props.get("sources", [])})
        if not sources or any(source not in ("OpenStreetMap", EAST_ASIAN_BUILDINGS) for source in sources):
            reasons["unreviewed_attribution"] += 1
            continue
        accepted.append({
            "id": feature["id"],
            "sources": sources,
            "rings": [unproject(footprint.exterior.coords), *[unproject(ring.coords) for ring in footprint.interiors]],
            **{key: props[key] for key in ("class", "height", "num_floors") if props.get(key) is not None},
        })
        footprints.append(footprint)

    result = {
        "release": RELEASE,
        "license": "ODbL-1.0",
        "sourceSha256": sha256(payload).hexdigest(),
        "inputCount": len(features),
        "excluded": dict(sorted(reasons.items())),
        "buildings": accepted,
    }
    (REGION / "buildings-supplement.json").write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"Retained {len(accepted)}/{len(features)} Overture footprints. Excluded: {dict(reasons)}")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
