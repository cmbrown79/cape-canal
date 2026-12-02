// Fictional race tenant on the compiled Cape Harbour marina promenade.
// x,s is the service berth in navigable salt water. The cabin stands on land.
export const customShop=Object.freeze({
  id:'haji-tattoos',name:'Haji Tattoos',courseId:'harbour',x:3610,s:800,
  stationM:128.75,side:'left',berthRadiusM:28,services:['rider-ink','ski-livery'],
  cabin:{x:3618.8,s:791.8,heading:-.59,width:7.8,depth:4.5}
});

const glyph={
  A:['010','101','111','101','101'],H:['101','101','111','101','101'],I:['111','010','010','010','111'],
  J:['111','001','001','101','010'],K:['101','110','100','110','101'],L:['100','100','100','100','111'],
  N:['1001','1101','1011','1001','1001'],O:['010','101','101','101','010'],R:['110','101','110','101','101'],
  S:['011','100','010','001','110'],T:['111','010','010','010','010'],V:['101','101','101','101','010'],
  Y:['101','101','010','010','010'],E:['111','100','110','100','111']
};
// Raised lettering on the fascia, in the same vertex-colour batch as the cabin.
function sign(m,words,cy,z,pixel,ink,cx=0){
  const letters=[...words].map(ch=>glyph[ch]??['00','00','00','00','00']);
  let x=cx-pixel*(letters.reduce((n,rows)=>n+rows[0].length+1,0)-1)/2;
  for(const rows of letters){
    rows.forEach((bits,j)=>{
      for(const run of bits.matchAll(/1+/g)){
        const x0=x+run.index*pixel,x1=x0+run[0].length*pixel,y=cy+(2-j)*pixel;
        m.face([[x0,y-pixel*.5,z],[x1,y-pixel*.5,z],[x1,y+pixel*.5,z],[x0,y+pixel*.5,z]],ink);
      }
    });
    x+=(rows[0].length+1)*pixel;
  }
}

// A folded enamel box blade hung from the existing waterside corner.
// Its spine is normal to the fascia. The printed return faces a customer
// coming almost straight at the shop; the two long faces serve either bankward approach.
function dockBlade(m){
  const cx=3.65,back=2.54,nose=4.18,mid=(back+nose)/2;
  const low=3.04,high=4.64,iron=0x344646,cream=0xf5e0ad,oxblood=0x8e4234;
  const half=z=>.085+.30*(z-back)/(nose-back);
  m.box(cx,3.74,2.32,.12,2.06,.14,iron);
  for(const y of [2.81,3.36])m.box(cx,y,2.39,.26,.22,.08,iron);
  m.box(cx,4.77,3.27,.10,.12,1.98,iron);
  for(const z of [2.70,4.00])m.box(cx,4.68,z,.08,.14,.085,iron);
  // Knee under the cantilever, above the canopy and clear of the walkway.
  for(const side of [-1,1]){
    const x=cx+side*.042;
    m.face([[x,4.12,2.36],[x,4.22,2.36],[x,4.75,3.07],[x,4.75,2.95]],iron);
  }
  function sidePanel(side){
    // Local left-to-right follows the outside viewer on each side.
    const point=(u,y,offset=0)=>{
      const z=mid-side*u;
      return [cx+side*(half(z)+offset),y,z];
    };
    const band=(y0,y1,color,offset)=>m.face([point(-.82,y0,offset),point(.82,y0,offset),
      point(.82,y1,offset),point(-.82,y1,offset)],color);
    band(low,high,oxblood,0);
    band(low+.12,high-.12,0x293d39,.004);
    const lettering={face:(points,color)=>m.face(points.map(([u,y])=>point(u,y,.010)),color)};
    sign(lettering,'INK',3.70,0,.119,cream);
    // Hollow space around a single drop gives the side a distinct top and bottom.
    m.face([point(0,4.50,.009),point(-.15,4.25,.009),point(.15,4.25,.009)],cream);
    m.face([point(-.15,4.25,.009),point(-.08,4.14,.009),point(.08,4.14,.009),point(.15,4.25,.009)],cream);
  }
  sidePanel(-1);sidePanel(1);
  for(const y of [low,high]){
    m.face([[cx-half(back),y,back],[cx+half(back),y,back],
      [cx+half(nose),y,nose],[cx-half(nose),y,nose]],iron);
  }
  for(const z of [back,nose]){
    const w=half(z);
    m.face([[cx-w,low,z],[cx+w,low,z],[cx+w,high,z],[cx-w,high,z]],z===nose?cream:iron);
  }
  for(const [i,letter] of [...'INK'].entries())sign(m,letter,4.35-i*.51,nose+.008,.095,0x263b38,cx);
}

export function hajiShopGeometry(Model,night){
  const m=new Model(),bone=0xeedcbd,ink=0x263b3b,rose=0xb55e48,tin=0x7a9890;
  const glass=night?0xb48359:0x486b6a;
  const box=(...args)=>m.box(...args);
  const {width:w,depth:d}=customShop.cabin;
  box(0,.10,0,w+.14,.24,d+.12,0x807b6a);
  // Cut the left service bay into the building. Its return walls end at
  // the same facade and its worktop fits beneath the original porch roof.
  box(0,1.55,-.52,w,2.91,d-1.04,0x90a597);
  box(1.54,1.55,1.67,4.72,2.91,.64,0x90a597);
  for(let i=0;i<9;i++){
    box(0,.44+i*.27,-.42,w+.035,.036,d-1.04,0x788f82);
    box(1.54,.44+i*.27,1.98,4.72,.036,.045,0x788f82);
  }
  box(0,3.04,0,w+.38,.18,d+.38,ink);
  // A low standing-seam roof slopes back toward the promenade.
  const roof=[[-4.11,3.18,2.48],[4.11,3.18,2.48],[4.11,3.42,-2.48],[-4.11,3.42,-2.48]];
  m.face(roof,tin);
  for(let i=-5;i<=5;i++)m.face([[i*.73,3.18,2.49],[i*.73+.035,3.21,2.49],
    [i*.73+.035,3.45,-2.49],[i*.73,3.42,-2.49]],bone);
  box(1.54,1.39,1.98,4.64,2.56,.13,ink);
  // Inset door, sidelight, tattoo flash behind the display glass.
  for(const x of [.79,2.38]){
    box(x,1.5,2.085,1.08,1.74,.07,glass);
    box(x,1.53,2.13,.035,1.8,.03,bone);
    box(x,2.27,2.15,1.11,.045,.06,bone);
  }
  box(-.36,1.23,2.13,.91,2.10,.12,tin);
  box(-.36,1.46,2.21,.74,1.33,.06,glass);
  box(-.05,1.14,2.28,.05,.24,.08,bone);
  box(.84,1.71,2.17,.51,.76,.04,bone);
  for(const [x,y,w,h,color] of [[0,.13,.18,.16,rose],[-.09,.13,.11,.09,rose],[.07,.18,.11,.08,rose],[0,-.05,.035,.24,ink],[-.055,-.05,.09,.045,tin]]){
    box(.84+x,1.71+y,2.204,w,h,.027,color);
  }
  // Deep dark reveal, open shutter and a pale, returned counter edge.
  box(-2.34,1.63,1.29,2.94,1.64,.06,0x344440);
  for(const x of [-3.79,-.9])box(x,1.64,1.81,.13,1.72,1.13,0x47635d);
  box(-2.34,2.35,2.06,3.02,.15,1.46,tin);
  box(-2.34,2.25,2.31,2.94,.06,.86,0x514d41);
  box(-2.34,.68,2.16,2.90,.77,.43,rose);
  box(-2.34,1.125,2.17,3.03,.15,1.78,bone);
  box(-2.34,1.052,2.98,3.03,.035,.12,0x654d39);
  box(-2.88,1.215,2.19,1.47,.03,.70,0x344744);
  // A liner on its tray and the stock bottle silhouettes stay life-size.
  box(-2.77,1.254,2.24,.20,.059,.061,ink);
  box(-2.71,1.298,2.23,.082,.066,.061,rose);
  box(-2.9,1.252,2.24,.07,.031,.036,bone);
  for(const [x,h,tint] of [[-1.59,.23,ink],[-1.75,.19,rose],[-1.92,.21,tin]]){
    box(x,1.20+h/2,1.75,.115,h,.12,tint);
    box(x,1.22+h,1.75,.065,.055,.067,bone);
  }
  box(-2.65,1.78,1.36,1.03,.85,.055,bone);
  box(-2.68,1.82,1.41,.48,.31,.05,rose);
  box(-2.80,1.94,1.42,.22,.15,.04,rose);
  box(-2.60,1.96,1.42,.21,.14,.04,rose);
  box(-2.68,1.53,1.42,.045,.29,.04,ink);
  box(-1.71,1.71,1.36,.64,.79,.06,ink);
  for(const [i,tint] of [bone,rose,tin].entries())box(-1.71,1.91-i*.19,1.41,.43,.13,.045,tint);
  box(1.99,.48,2.20,3.63,.40,.21,rose);
  box(0,2.95,2.31,w+.08,1.06,.24,ink);
  box(0,3.49,2.32,w+.09,.075,.28,bone);
  sign(m,'HAJI TATTOOS',3.02,2.441,.145,bone);
  box(0,2.49,2.72,w+.16,.12,.99,tin);
  for(const s of [-1,1]){
    box(s*3.7,1.36,3.08,.13,2.48,.13,bone);
    box(s*3.7,2.11,2.95,.20,.32,.27,night?0xf6cf83:0xa97549);
  }
  box(0,.17,2.58,w+.10,.22,1.60,0x9e8972);
  for(let i=0;i<8;i++)box(0,.286,1.92+i*.18,w,.014,.015,0x6c6359);
  box(-2.33,.73,2.396,1.38,.48,.06,ink);
  sign(m,'INK',.73,2.432,.070,bone,-2.33);
  dockBlade(m);
  return m.geometry();
}
