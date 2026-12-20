// [lane metres to the rider's right, ...stations in travel order]. A row
// is one decision. Hold it for every mark or break off for a gate or case.
// The two Slough races share the same water to the entrance of Matlacha.
const slough=[
  // Garden Boulevard, East Gator Circle and the narrowing below Andalusia.
  [15,110],[-14,475,515,555],[-15,931],[14,1530,1570],[-14,2030],
  [15,2550,2590,2630],[-10,3138],[13,3750,3790],[13,4270,4310,4350],
  // Yucca Pens, Weir 9 and the tighter Festival Park frontage.
  [12,5220],[-6,5680,5720],[8,6210],[-5,6650,6690,6730],
  [9,7040],[-5,7600],[10,8260,8300,8340],[8,8860],
  // Rejoin at the bridge approaches, switch sides on the El Dorado reach.
  [-12,9480,9520],[14,9980],[-15,10630],[15,11000,11040],
  [-16,11500],[15,12500,12540],[11,13400,13440,13480],[-10,14240],
  // Commit to the outside of the Spreader doglegs and the Sirenia runout.
  [-17,15150,15190],[16,15950],[-15,16430,16470,16510],
  [17,17100],[16,17720,17760],[14,18340],[-16,19100,19140,19180],
  [16,19870],[-15,20560,20600],[15,21190],[-11,21900],[5,22400]
];

const lines={
  // Fontana and Jasper. Take the right bank after the dock then cross
  // Laurel on the same bearing, outside the central cases.
  'eureka-demo':[
    [11,117],[-10,248,286],[11,430,470],[9,547,587,627],
    // Forest, then Tacoma. Opposite lines at 916 force a choice.
    [-11,852],[-10,916,956],[11,916],[-8,1040,1080],
    [-12,1225],[10,1390,1428],
    // East on Frontier. Leave the approach and receiving water bare.
    [15,1580,1620,1660],[14,1900,1940],[-12,1995,2035,2075],
    [14,2185,2225],[-13,2270],[-10,2340,2380],[12,2340],
    // North on Eureka. Two choices above the first pontoon.
    [-13,2538],[14,2580,2620],[13,2700,2740,2780],[-12,2700],
    [-14,2830],[14,2880,2920],[-12,2970,3010,3050],[-14,3122],
    // Kismet to the original lip, then past the home reach.
    [13,3350,3390],[-13,3455,3495,3535],[14,3650,3690],[-12,3750,3790],
    [-13,4044],[14,4100,4140],[-12,4200,4240,4280],
    [13,4380,4420],[-13,4470,4510],[12,4555],[-13,4624],[14,4698],
    // Montezuma. Choose a wall after touchdown and commit past the float.
    [13,4868],[11,5125,5165],[-10,5125], [11,5236,5276],
    [-11,5332,5372],[11,5405],[-10,5475],[11,5520,5560,5600],[-11,5618]
  ],
  // Keep the street run-up clear. Trade the reed hop for the west bank.
  eureka:[[12,85],[-12,345,385,425],[12,730,770],[-11,946,986],[12,1230,1270,1310]],
  // One northbound single, then cross the return straight to make South entry.
  'eureka-loop':[[9,1166],[8,1162,1134]],
  // Bypass the central ramps along the open sides of the commercial berths.
  mast:[[-9,48],[9,124,154]],
  highlander:[[7,53],[-8,120,157]],
  // Run the narrow Bikini walls in both directions. On open river water
  // leave the buoy-to-buoy line for triples on opposite sides of the turn.
  bikini:[[-10,580,620,660],[4,1070],[-12,1145,1185],[12,1490,1530],
    [4,1870],[12,2200,2240,2280],[-10,2780,2820],[11,3450,3490,3530],
    [-12,3820,3860],[10,4360,4400,4440],[-10,5010,5050]],
  // Reset to centre before the street jumps. Waikiki offers a late double.
  'bimini-block':[[-11,85,125,165],[11,245],[12,880,920],[-12,1635],
    [5,1860],[4,2336,2376,2416],[-10,2770,2810,2850],[5,2950],
    [-9,3180,3220],[6,3410,3450],[-11,3610]],
  // Narrow river gates favour small detours. Follow the outside walls
  // around Primrose's turnaround and then the Ryan Canal return.
  'east-cape-reaches':[[12,65],[-7,287,327,367],[7,835,875],
    [11,1400,1440],[13,1660],[4,2050,2090],[5,2290,2330,2370],
    [11,2610,2650],[12,3030],[-7,3560,3600],[7,3970,4010,4050],
    [6,4870],[12,5190],[6,5480,5520,5560],[7,5750]],
  // Leave space for the Little Canal kink and the Cat Cay turn.
  'four-mile-edge':[[-4,85],[4,247],[-6,449,489,529],[5,710],
    [13,837,877,917],[-8,1260],[5,1380,1420]],
  'gator-endurance':slough,
  // No walls in open Gulf water. Long commitments alternate across the
  // racing line between the Matlacha, San Carlos Bay and Gulf gates.
  'gator-gulf':[...slough,
    [14,23600,23640],[-12,24900,24940,24980],[15,26400,26440],
    [-15,27500,27540,27580],[11,28800,28840],[-12,30200,30240,30280],
    [15,31600,31640,31680],[-15,32900,32940],[13,34500,34540,34580],
    [12,35400,35440],[-15,36900,36940,36980],[13,38400,38440],
    [-15,39700,39740,39780],[14,40700,40740],[-12,41800,41840,41880],
    [13,42900,42940],[-15,44000,44040,44080],[12,45100,45140],
    [-13,46500,46540,46580],[14,47880,47920],[-13,49200,49240,49280],
    [15,50600,50640],[-15,51980,52020,52060],[11,53500,53540],
    [-12,54800,54840,54880]],
  // The marina exit is shared with Tarpon. Harbour turns west instead.
  harbour:[[10,109],[-16,515,555],[17,831],[-13,1420,1460],
    [17,2150,2190,2230],[18,2580],[-16,3070,3110,3150],[17,3510],
    [-13,4010,4050],[13,4500,4540,4580],[-17,5500,5540],
    [16,5940,5980],[11,6330],[12,6820,6860],[-14,6980]],
  'tarpon-approach':[[10,110],[-11,220],[-15,500,540,580],[14,810],[-17,1080,1120]],
  // Mound Key. Hold the starboard bank of the southwest keys. Take the
  // long way around the fork for the double, clear of the exposed roots.
  'kings-approach':[[-8,52],[9,265],[8,389,423],[-7,642,678],
    [8,894,934],[-6,1022],[7,1242],[-8,1311,1351],[7,1547]],
  // Lower Estero bends and the tidal mouths. Rejoin the gate line before
  // each pinch. The closed north gate offers a double after the two routes meet.
  'kings-tide':[[8,78],[-6,257],[9,403,443],[-9,562],[8,665,705,745],
    [-7,928],[8,1020,1060,1100],[7,1295],[-7,1424],[8,1482,1522],
    [-7,1593,1633],[-6,1734],[8,1936,1976,2016],[-9,2168],
    [8,2268,2308,2348],[-8,2420],[7,2531],[-7,2742,2778],
    [8,2930,2970],[-7,3083],[6,3158],[-6,3301],[7,3517],
    [-8,3801],[8,3960,4000],[-8,4204],[8,4328,4368,4408]],
  // Northwest keys and the moonlit approach. Give the hairpin and tide
  // their own water. Stay outside the receiving court for the last triple.
  'kings-watercourt':[[9,108,148,188],[-8,284],[8,352,392,432],
    [-7,499],[8,604],[-8,756,796],[9,881,921],[-8,1048],
    [8,1173,1213],[-8,1280,1320],[7,1406],[8,1630],
    [-8,1783,1823,1863],[7,1972],[-7,2060]],
  // Hold the Spreader bank, then swap sides at Meadowview and Pickering.
  'north-spreader':[[-10,265,305],[15,650,690],[16,1340,1380,1420],
    [-14,1820],[16,2290,2330],[-11,3160,3200],[13,3320,3360,3400]],
  'shamrock-chain':[[-15,115],[-10,344],[14,490,530,570],
    [-16,682],[15,1130,1170,1210],[-16,1360],[-6,1600,1640],[13,1770]],
  // Return to centre for Chiquita and Burnt Store. Exit on the tidal side.
  'weir-run':[[8,45,85],[-4,288],[-12,690,730,770],[15,961],
    [-12,1370,1410,1450],[14,1720],[-15,2040,2080],[-15,2570],
    [15,3040,3080,3120],[-16,3730,3770],[-16,4060],[11,4480,4520,4560],
    [-12,4870,4910],[11,5180,5220],[-12,5520,5560,5600],[10,5910,5950]],
  // One decision either side of the turn from Anchorage into Flamingo.
  'yacht-club':[[13,70],[-12,220,260,300]]
};

// The short-stack surveys use station s instead of atlas path distance.
// Interpolate the centre between the same surveyed transects as the motor.
function station(course,s,returning){
  const rows=course.sections,i=rows.findIndex(row=>row.s>=s);
  const a=rows[i-1],b=rows[i],t=(s-a.s)/(b.s-a.s);
  return {x:((1-t)*(a.left+a.right)+t*(b.left+b.right))/2,s,heading:returning?Math.PI:0};
}

export function courseLines(course,nav){
  const key=course.source?.objectId===2113 && !nav
    ? (course.circuit?'eureka-loop':'eureka') : course.id;
  return (lines[key]??[]).flatMap(([lane,...marks])=>{
    const chain=key+'-'+marks[0]+'-'+lane;
    return marks.map((m,index)=>{
      const {x,s,heading}=nav?nav.sample(m):station(course,m,marks[1]<marks[0]);
      return {id:chain+'-'+index,x:x+lane*Math.cos(heading),s:s-lane*Math.sin(heading),
        heading,m,lane,chain,firstM:marks[0],index};
    });
  });
}
