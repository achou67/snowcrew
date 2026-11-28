# Third-party maps and data

| Material | Source and terms | How Snowcrew uses it |
| --- | --- | --- |
| Resort ski runs and lifts | [OpenSkiData](https://www.openskidata.org/), based on [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) and [SkiMap.org](https://skimap.org/). [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). | `ski-pistes.json` is the redistributed machine-readable dataset. Snowcrew filters the runs/lifts dataset to the Nozawa Onsen and Zao Onsen areas and converts it to line geometry for rendering. The same data appears in generated web and Expo assets. |
| Online map tiles and ski geometry | [OpenStreetMap attribution](https://www.openstreetmap.org/copyright), [tile usage policy](https://operations.osmfoundation.org/policies/tiles/), [Overpass API](https://wiki.openstreetmap.org/wiki/Overpass_API). | The web map can request OSM raster tiles. Overpass requests are scoped to a supported resort’s bounding box. |
| Terrain shading | [Geospatial Information Authority of Japan (GSI) shaded relief tiles](https://maps.gsi.go.jp/development/ichiran.html#hillshademap) and [GSI terms of use](https://www.gsi.go.jp/ENGLISH/page_e30286.html). | Snowcrew stitches zoom-14 tiles and converts them to JPEG. This edited imagery is embedded in `ski-terrain.json`, generated web and Expo assets, and `mobile/nozawa-relief.jpg`. 出典：国土地理院「陰影起伏図」を加工して作成。 |
| Official resort trail maps | [Nozawa Onsen Snow Resort](https://nozawaski.com/winter/course/map/) and [Zao Onsen Mountain Resort](https://zaomountainresort.com/gerende/). | The corresponding resort hosts each official poster. The browser loads it from the resort and the native app links to the official site. |

Package dependencies have their own licenses. The provenance of the original resort schematic is described in the [README](README.md).
