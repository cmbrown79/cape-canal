// Each draw rewrites a contiguous prefix. Three clears updateRanges on upload;
// retain one descriptor per attribute even when several updates precede a draw.
const prefixes=new WeakMap();
export function uploadPrefix(attribute,items) {
  let range=prefixes.get(attribute);
  if(!range){
    range={start:0,count:0};
    prefixes.set(attribute,range);
  }
  range.count=items*attribute.itemSize;
  attribute.updateRanges[0]=range;
  attribute.needsUpdate=true;
}
