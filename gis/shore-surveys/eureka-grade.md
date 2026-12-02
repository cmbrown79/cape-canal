# Eureka ground elevation · R13

From 2 m to 10 m inland of the city water polygon, the median dry-bank grade rises 18.76% on the west bank (166 sections) and falls 1.29% on the east bank (171 sections). Those intervals begin above the waterline. In particular, the small negative grade describes ground behind the eastern lip. The two crossing photos remain the guide for the reed fringe and canopy.

## Source and registration

Lee County serves a one-metre bare-earth DEM derived from the 2018 Lee County lidar flight by Digital Aerial Solutions. The county credits USGS, describes converting the original metre elevations to US feet, and serves a float band in Florida West State Plane. The original service description is in [eureka-dem-service.json](eureka-dem-service.json). The strip is a north-up nearest-neighbor export in EPSG 3857. Its 1 × 1 projected-metre pixels measure about 0.89 m on the ground here. The GeoTIFF records its extent and pixel-corner convention. The pixel at column 0, row 0 has its centre at (−9123969.5, 3087329.5). [Lee County DEM ImageServer](https://gisimageserver.leegov.com/imageserver/rest/services/LiDAR/DEM2018_1M_feet/ImageServer)

The importer checks the GeoTIFF keys and extent against the 2025 aerial request, inverts pixel centres into Eureka's rotated course frame, and compares six pixels against the county's separate getSamples endpoint. Four channel samples, one paved-approach sample and one dry-bank sample agree within 0.00001 ft. These controls check export decoding and location. They use the same county surface. [Point controls](eureka-dem-controls.json)

| Geographic check | DEM midpoint minus GIS midpoint |
| --- | ---: |
| Road through the west half of the canal, course x = −11 m | −0.125 m |
| Road through the east half, x = +7 m | +2.000 m |
| Shangrila side canal, 13 m west of its mouth centre | +0.125 m |
| Montezuma side canal, 13 m west of its mouth centre | −1.625 m |

Each cut compares the city polygon to a longitudinal DEM scan at 0.25 m intervals. The road check uses terrain at least 3 m above the channel reference on two off-centre cuts. The bare-earth strip includes a low corridor through the middle of the crossing. The mouth check uses elevations within 5 cm of the channel reference. The scan interval oversamples the one-metre DEM. The full ranges, point controls, source hashes and local-frame parameters are in [eureka-grade.json](../../data/authoring/eureka-grade.json).

## Vertical reference and masks

The 150 distinct south and 207 distinct north centre-channel cells have the same median of −1.804461956 US survey feet. Four independent point queries into the same DEM return that finite value. This flat surface is consistent with hydro-flattening. It establishes a repeatable **2018 raster reference**. Present water stage, individual laser returns, water depth and tree height cannot be recovered from it. The importer subtracts the reference and converts US survey feet with the exact factor 1200/3937.

There are 360 bank sections in five continuous runs. The runs split at the street and the two west-bank mouths. Sections are at most 8 m apart. Each section samples 2, 4, 6, 10, 16, 26 and 36 m laterally inland from its own GIS edge. At each depth it takes the median of up to five distinct pixels distributed along the reach. At least three accepted pixels are required. The 2,431 supported depth values are stored in metres above the raster reference. The other 89 depth values are null.

Masks operate at pixel centres. They exclude the main and side canals, the crossing plus a 2 m buffer, land outside mapped residential lots including parcel holes and public rights-of-way, and mapped building footprints. The importer also rejects values within 15 cm of or below the channel reference when sampling land. It rejects off-strip, non-finite, tagged NoData, and out-of-service-range values. This TIFF supplies no explicit NoData tag. Its sampled water controls all returned valid elevations. Building and parcel maps have their own survey dates. Private paving inside a residential parcel can still contribute bare-earth elevation.

At 2,344 interleaved dry pixels excluded from the fit, the median absolute interpolation error was 0.0162 m and the 90th percentile was 0.1312 m against the same DEM. Those numbers describe the profile approximation within this strip. The county's absolute survey error and changes since 2018 remain unquantified.

## Fit to the game

The profiles preserve dry-ground height differences across both banks with one vertical translation. The median 36 m setback is 4.944 m above the historical water cells. The existing outer terrain sits at 2.40 m, so the renderer subtracts 2.544 m from both banks' reference-relative heights. This shared alignment is an art decision. Eight unusually low depth values reach the 6 cm dry-ground floor. Null depth values use the authored profile, with longitudinal interpolation and a short taper into each unmeasured end.

The fixed GIS toe stays at game Y = 0. The first 2 m connect it to the first supported dry height using the authored toe shape. Beyond the final 36 m sample, the ground joins the existing outer terrain. Detailed bank triangles, plant bases, distant canopy bases and the roadside ground use the fitted grade. Dimensions of trees and reeds remain authored. The crossing deck, water geometry, wave function and race simulation keep their own data.

The production CPU mesh check found a 0.019 m 95th-percentile vertical difference and a 0.137 m maximum against the registered supported depth values. All 360 mapped toes sampled at Y = 0 to 0.1 mm reporting precision. In five stretches, the sampled upright reed, oak and palm bases sat 6 cm into the terrain triangles. All 278 sampled roadside brush and tree bases sat 4.3–37.1 cm into their supporting surfaces, including where the roadside mesh crosses the ends of the main banks.

## Reproduction

From the checkout root, rebuild from the saved inputs with Python 3 and Pillow. The CPU audit uses the existing vendored Three.js module.

```sh
python3 -B scripts/shore_grade.py
node scripts/measure-bank-grade.mjs
node scripts/measure-aquatic-shore.mjs
node scripts/verify-race.mjs
```

The DEM stores F32 terrain samples. Only the compact profile JSON enters the game. To repeat the public read-only source requests, run the following from a directory for the comparison copies.

```sh
service='https://gisimageserver.leegov.com/imageserver/rest/services/LiDAR/DEM2018_1M_feet/ImageServer'
curl -fsSG "$service" --data-urlencode 'f=pjson' -o eureka-dem-service.json
curl -fsSG "$service/exportImage" \
  --data-urlencode 'bbox=-9123970,3085650,-9123820,3087330' \
  --data-urlencode 'bboxSR=3857' --data-urlencode 'imageSR=3857' \
  --data-urlencode 'size=150,1680' --data-urlencode 'format=tiff' \
  --data-urlencode 'pixelType=F32' --data-urlencode 'interpolation=RSP_NearestNeighbor' \
  --data-urlencode 'renderingRule={"rasterFunction":"None"}' --data-urlencode 'f=image' \
  -o eureka-dem-2018.tif
curl -fsSG "$service/getSamples" --data-urlencode 'f=pjson' \
  --data-urlencode 'geometryType=esriGeometryMultipoint' \
  --data-urlencode 'geometry={"points":[[-9123904.5,3085766.5],[-9123898.5,3086317.5],[-9123897.5,3086441.5],[-9123890.5,3087116.5],[-9123884.5,3086362.5],[-9123867.5,3086441.5]],"spatialReference":{"wkid":3857}}' \
  --data-urlencode 'returnFirstValueOnly=true' --data-urlencode 'interpolation=RSP_NearestNeighbor' \
  --data-urlencode 'renderingRule={"rasterFunction":"None"}' --data-urlencode 'outFields=Name' \
  -o eureka-dem-controls.json
```
