CRS_CATALOG = [
    {"epsg": 32648, "name": "WGS 84 / UTM zone 48N", "region": "Mongolia", "lon": 106.8522, "lat": 43.0078},
    {"epsg": 32719, "name": "WGS 84 / UTM zone 19S", "region": "Chile / Peru", "lon": -69.07, "lat": -22.3},
    {"epsg": 28350, "name": "GDA94 / MGA zone 50", "region": "Western Australia", "lon": 121.5, "lat": -30.7},
    {"epsg": 26912, "name": "NAD83 / UTM zone 12N", "region": "North America", "lon": -111.0, "lat": 40.5},
    {"epsg": 4326, "name": "WGS 84", "region": "Global", "lon": 106.8522, "lat": 43.0078},
]


def get_crs(epsg: int) -> dict:
    for item in CRS_CATALOG:
        if item["epsg"] == epsg:
            return item
    return CRS_CATALOG[0]
