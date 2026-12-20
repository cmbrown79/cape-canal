# Eureka Run residential survey · Session 12

The [original tile](source.json) covers the main Eureka reach and the two existing mouths. The [south](south/source.json), [cap](cap/source.json), [link](link/source.json) and [north](north/source.json) tiles extend the same public Lee County GIS queries to Fontana, Jasper, Laurel Lake, Forest, Tacoma, Frontier, southern Eureka and western Montezuma. Each receipt records the query bounds, selected fields, imagery size and retrieval date. The orthophotos are from **2025**. The county footprint layer can lag recent construction.

Regenerate from the repository root after building the course.

```sh
python3 scripts/join-shore.py eureka-demo gis/shore-surveys/demo
node scripts/verify-demo-lots.mjs
```

The join rejects truncated queries and contradictory features at tile seams. Deduplication by layer and OBJECTID reduces 2,181 parcel records to 2,081 and 1,195 building records to 1,150. Residential parcel centres within 150 m of the race line enter the survey, along with the outer lake banks and the existing waterfront controls. A building needs a county footprint whose mean vertex position falls inside its parcel. The model uses the projected outline and the parcel storey count. No commercial building is replaced with a residential model.

The [121 original shoreline controls](bank-ties.json) keep measured bank and pier locations stable when the race line moves. New first-row lots share a continuous edge with a municipal water polygon. The longest shared segment supplies the normal for planting and glazing. The full set of shared segments shapes new seawalls around curved corners. Aerial brightness supplies vegetation cover, bank fringe and first-row roof tone. Construction and approximate deck measurements are interpreted from the plates in the join script. A recorded dock alone is insufficient to place one under canopy or on an unbuilt lot.

| Extent | Built | Vacant open | Vacant brush | Construction | Total |
| --- | ---: | ---: | ---: | ---: | ---: |
| Residential corridor | 649 | 436 | 108 | 18 | 1,211 |
| Waterfront subset | 133 | 277 | 54 | 18 | 482 |

The verification independently checks each projected building outline against the source and its containing parcel. The first row includes 135 recorded seawalls, 19 visible docks and 20 matching collision shapes. Each of the 174 additional wall segments follows a parcel edge and separates wet from dry ground on opposite one-metre probes. The curved frontage at the Jasper mouth retains its source outline. Its short chords leave no flat span for the usual waterside glazing.
