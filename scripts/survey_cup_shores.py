"""Cache public land-use polygons along three charted cup approaches (no personal attributes)."""
from concurrent.futures import ThreadPoolExecutor
import json
import sys
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
SOURCE = 'https://gismapserver.leegov.com/gisserver910/rest/services/Layers/ParcelAddress/MapServer/0/query'
OUT = ROOT/'data/atlas/cup-shores'
IDS = {'four-mile-edge', 'yacht-club', 'bimini-block'}

def query(params,source=SOURCE):
    with urlopen(source+'?'+urlencode(params),timeout=45) as response:
        result=json.load(response)
    if 'error' in result:
        raise ValueError(result['error'])
    return result

def survey(feature):
    properties=feature['properties']
    points=feature['geometry']['coordinates']
    xs,ys=zip(*points)
    extent=[min(xs)-.0013,min(ys)-.0012,max(xs)+.0013,max(ys)+.0012]
    if '--water' in sys.argv:
        service=SOURCE.replace('ParcelAddress','Hydrography')
        hydro=query(dict(f='geojson',where="TYPE='WATER'",geometry=','.join(map(str,extent)),inSR=4326,
            geometryType='esriGeometryEnvelope',spatialRel='esriSpatialRelIntersects',outFields='OBJECTID,NAME,TYPE,WATERTYPE',outSR=4326,
            returnGeometry='true',geometryPrecision=8),service)
        if hydro.get('exceededTransferLimit'):raise ValueError('Incomplete hydrography')
        hydro['source']=service
        dest=OUT/(properties['id']+'-hydro.geojson')
        dest.write_text(json.dumps(hydro,separators=(',',':'))+'\n')
        print(properties['id'],len(hydro['features']),'county water polygons',flush=True)
        return
    object_ids=query(dict(f='json',where='1=1',geometry=','.join(map(str,extent)),inSR=4326,
        geometryType='esriGeometryEnvelope',spatialRel='esriSpatialRelIntersects',returnIdsOnly='true'))['objectIds']
    features=[]
    for i in range(0,len(object_ids),80):
        batch=query(dict(f='geojson',objectIds=','.join(map(str,sorted(object_ids)[i:i+80])),
            outFields='OBJECTID,LANDUSECOD,LANDUSEDES',outSR=4326,returnGeometry='true',geometryPrecision=6))
        features.extend(batch['features'])
    dest=OUT/(properties['id']+'.geojson')
    dest.write_text(json.dumps(dict(type='FeatureCollection',source=SOURCE,bbox=extent,features=features),separators=(',',':'))+'\n')
    print(properties['id'],len(features),'public parcel outlines',flush=True)

if __name__=='__main__':
    OUT.mkdir(parents=True,exist_ok=True)
    lines=[f for name in ['loops','alternatives'] for f in json.loads((ROOT/'data/atlas'/(name+'.geojson')).read_text())['features'] if f['properties']['id'] in IDS]
    with ThreadPoolExecutor(3) as pool:
        list(pool.map(survey,lines))
