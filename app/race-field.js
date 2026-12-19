// Pick once per grid. The motor never samples the player's pace or position
// to set the field's speed. Roster bias is fixed for repeatable rematches.
const classes=new Map([[50,.9],[100,1],[150,1.07],[200,1.15]]);
export const fieldClasses=[...classes.keys()];
export const standardClass=100;
export function fieldPace(cc,id){
  const bias={mick:.012,chains:.018,snowbird:-.018,realtor:-.01,euro:.009}[id]??0;
  return (classes.get(cc)??classes.get(standardClass))*(1+bias);
}
