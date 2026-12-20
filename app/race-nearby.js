// Static world positions in metre cells. Index the expanded bounds once,
// then reuse each cell's ordered candidates until a hull crosses a seam.
export function nearbyObjects(objects,margin){
  const cells=new Map(),empty=[];
  const key=(x,s)=>x+65536*s;
  const cell=x=>Math.floor(x/64);
  for(const o of objects){
    const radius=margin+((o.width||0)+(o.length||0))/2;
    for(let i=cell(o.x-radius);i<=cell(o.x+radius);i++)
      for(let j=cell(o.s-radius);j<=cell(o.s+radius);j++){
        const k=key(i,j);
        if(!cells.has(k))cells.set(k,[]);
        cells.get(k).push(o);
      }
  }
  return r=>cells.get(key(cell(r.x),cell(r.s)))??empty;
}
