// Terrain and plant roots use the same lateral section, in course metres.
import grade from '../data/authoring/eureka-grade.json' with {type:'json'};

const lerp = (a,b,t)=>a+(b-a)*t;
const clamp = (v,a,b)=>Math.max(a,Math.min(b,v));

export function profileHeight(row,depth) {
  for(let i=1;i<row.length;i++) {
    const [d,y]=row[i];
    if(depth<=d) {
      const [previous,h]=row[i-1];
      return lerp(h,y,clamp((depth-previous)/(d-previous),0,1));
    }
  }
  return row.at(-1)[1];
}

// Each strip quad is split from the inner vertex of row A to the outer
// vertex of row B. Follow that diagonal when seating a plant between rows.
export function stripHeight(a,b,t,d) {
  let lo=lerp(a[0][0],b[0][0],t), lowY=lerp(a[0][1],b[0][1],t);
  if(d<=lo) return lowY;
  for(let k=1;k<a.length;k++) {
    const hi=lerp(a[k][0],b[k][0],t), highY=lerp(a[k][1],b[k][1],t);
    if(d<=hi) {
      const diag=lerp(a[k-1][0],b[k][0],t), midY=lerp(a[k-1][1],b[k][1],t);
      if(d<=diag && diag>lo) return lerp(lowY,midY,(d-lo)/(diag-lo));
      return hi>diag?lerp(midY,highY,(d-diag)/(hi-diag)):highY;
    }
    lo=hi; lowY=highY;
  }
  return lowY;
}

export function eurekaGrade(course) {
  const p=course.projection, ref=grade.projection;
  if(course.source?.objectId!==grade.courseId || course.source.geometrySha256!==grade.geometrySha256 ||
     course.length!==grade.length || course.origin?.lon!==grade.origin.lon || course.origin?.lat!==grade.origin.lat ||
     p?.metresPerDegreeLon!==ref.metresPerDegreeLon || p.metresPerDegreeLat!==ref.metresPerDegreeLat ||
     !['forwardEN','rightEN'].every(k=>ref[k].every((n,i)=>p[k]?.[i]===n))) return null;

  // One vertical translation fits dry terrain to the existing 2.40 m outer bank.
  // The historical hydro-flat pixel is several metres below many mapped toes.
  const shift=grade.provenance.outerLand36m.median-2.40;
  const depths=[-.65,0,.5,1,...grade.depths,112];
  const runs=[grade.runs.filter(r=>r.side<0),grade.runs.filter(r=>r.side>0)];
  return (s,side,authored)=>{
    const run=runs[side<0?0:1].find(r=>s>=r.start && s<=r.end);
    // Matching row widths keep the terrain triangulation continuous at a lip.
    const row=depths.map(d=>[d,profileHeight(authored,d)]);
    if(!run) return row;
    const step=(run.end-run.start)/run.rows.length;
    const t=clamp((s-run.start)/step-.5,0,run.rows.length-1);
    const a=Math.floor(t), b=Math.ceil(t);
    // Feather into the adjoining unmeasured road or tributary apron.
    const edgeWeight=clamp(Math.min(s-run.start,run.end-s)/(step*.5),0,1);
    for(let k=0;k<grade.depths.length;k++) {
      const point=row[4+k], prior=point[1];
      const height=i=>run.rows[i][k]===null?prior:Math.max(.06,run.rows[i][k]-shift);
      point[1]=lerp(prior,lerp(height(a),height(b),t-a),edgeWeight);
    }
    // The 0..2 m transition is constrained by the GIS waterline and the
    // first dry sample. Sub-pixel shape follows the existing artist's apron.
    const oldToe=profileHeight(authored,2), ratio=row[4][1]/oldToe;
    row[2][1]*=ratio;
    row[3][1]*=ratio;
    return row;
  };
}
