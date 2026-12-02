// Only cells visited by the two wakes are built. Split edges before classifying
// their sides: a single surveyed segment can be buried in water for part of its length.
const cellSize = 4;
function boundaryPieces(edge, neighbors, x, s, wetAt) {
  let lo=0, hi=1;
  for (const [origin,delta,min] of [[edge.x,edge.dx,x],[edge.s,edge.ds,s]]) {
    if (!delta) {
      if (origin<min || origin>min+cellSize) return [];
    } else {
      const a=(min-origin)/delta, b=(min+cellSize-origin)/delta;
      lo=Math.max(lo,Math.min(a,b)); hi=Math.min(hi,Math.max(a,b));
    }
  }
  if (hi<=lo) return [];
  const cuts=[lo,hi], lengthSquared=edge.dx**2+edge.ds**2;
  for (const other of neighbors) {
    if(other===edge)continue;
    const dx=other.x-edge.x, ds=other.s-edge.s;
    const det=edge.dx*other.ds-edge.ds*other.dx;
    if(det!==0) {
      const t=(dx*other.ds-ds*other.dx)/det, u=(dx*edge.ds-ds*edge.dx)/det;
      if(t>lo && t<hi && u>=0 && u<=1)cuts.push(t);
    } else if(dx*edge.ds===ds*edge.dx) {
      const a=(dx*edge.dx+ds*edge.ds)/lengthSquared;
      const b=a+(other.dx*edge.dx+other.ds*edge.ds)/lengthSquared;
      if(a>lo && a<hi)cuts.push(a);
      if(b>lo && b<hi)cuts.push(b);
    }
  }
  cuts.sort((a,b)=>a-b);
  const result=[],epsilon=1e-6/Math.sqrt(lengthSquared);
  for(let i=1;i<cuts.length;i++) {
    const a=cuts[i-1], b=cuts[i]; if(b<=a)continue;
    const t=(a+b)/2, px=edge.x+t*edge.dx, ps=edge.s+t*edge.ds;
    if(!!wetAt(px+epsilon*edge.ds,ps-epsilon*edge.dx) ===
       !!wetAt(px-epsilon*edge.ds,ps+epsilon*edge.dx))continue;
    result.push({x:edge.x+a*edge.dx,s:edge.s+a*edge.ds,dx:(b-a)*edge.dx,ds:(b-a)*edge.ds});
  }
  return result;
}

function crosses(edge,ax,as,bx,bs,cx,cs,sign) {
  let lo=0,hi=1, x=ax,s=as,nx=bx,ns=bs;
  for(let i=0;i<3;i++) {
    const dx=nx-x,ds=ns-s;
    const distance=sign*(dx*(edge.s-s)-ds*(edge.x-x));
    const slope=sign*(dx*edge.ds-ds*edge.dx);
    if(Math.abs(slope)<1e-12){if(distance<=0)return false;}
    else if(slope>0)lo=Math.max(lo,-distance/slope);
    else hi=Math.min(hi,-distance/slope);
    if(hi<=lo)return false;
    x=nx;s=ns;nx=i===0?cx:ax;ns=i===0?cs:as;
  }
  return true;
}

export function createWakeFootprint(wetAt, nearbyEdges, tileSize) {
  const rows=new Map(),open={wet:true},dry={wet:false};
  let lastRow,strip;
  function cell(ix,is) {
    if(lastRow!==is) {
      lastRow=is;strip=rows.get(is);
      if(!strip){strip=new Map();rows.set(is,strip);}
    }
    let value=strip.get(ix);
    if(value)return value;
    const x=ix*cellSize,s=is*cellSize,half=cellSize/2;
    const nearby=nearbyEdges(x+half,s+half).filter(e=>
      Math.max(e.x,e.x+e.dx)>=x && Math.min(e.x,e.x+e.dx)<=x+cellSize &&
      Math.max(e.s,e.s+e.ds)>=s && Math.min(e.s,e.s+e.ds)<=s+cellSize);
    const edges=nearby.flatMap(e=>boundaryPieces(e,nearby,x,s,wetAt));
    value=edges.length?{edges}:wetAt(x+half,s+half)?open:dry;
    strip.set(ix,value);return value;
  }

  function allows(p,a,b,c) {
    const ax=p[a*3],as=-p[a*3+2],bx=p[b*3],bs=-p[b*3+2],cx=p[c*3],cs=-p[c*3+2];
    const start=cell(Math.floor(ax/cellSize),Math.floor(as/cellSize));
    if(start===dry || (start.edges&&!wetAt(ax,as)))return false;
    const x0=Math.floor(Math.min(ax,bx,cx)/cellSize),x1=Math.floor(Math.max(ax,bx,cx)/cellSize);
    const s0=Math.floor(Math.min(as,bs,cs)/cellSize),s1=Math.floor(Math.max(as,bs,cs)/cellSize);
    if(start===open && x0===x1 && s0===s1)return true;
    const sign=Math.sign((bx-ax)*(cs-as)-(bs-as)*(cx-ax));
    if(!sign)return false;
    for(let j=s0;j<=s1;j++)for(let i=x0;i<=x1;i++){
      const section=cell(i,j);
      if(section.edges?.some(e=>crosses(e,ax,as,bx,bs,cx,cs,sign)))return false;
    }
    return true;
  }

  // A conservative disk about one emission. Four index queries cover its
  // bounding square. A buried seam may shrink the disk without leaking foam.
  function clearance(x,s) {
    const radius=tileSize/2;
    if(!wetAt(x,s))return 0;
    let squared=radius*radius;
    for(const east of [x-radius,x+radius])for(const north of [s-radius,s+radius]){
      for(const e of nearbyEdges(east,north)){
        const dx=x-e.x,ds=s-e.s;
        const u=Math.max(0,Math.min(1,(dx*e.dx+ds*e.ds)/(e.dx*e.dx+e.ds*e.ds)));
        squared=Math.min(squared,(dx-u*e.dx)**2+(ds-u*e.ds)**2);
      }
    }
    return Math.sqrt(squared);
  }
  return {allows,clearance};
}
