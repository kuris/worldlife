const widths = {
  secondary:12, tertiary:9, residential:5.5, service:3.4, path:1.5, footway:1.8
};

export function crossingSegments(roads) {
  return roads.filter(road=>!road.footpath).flatMap(({points,width}) =>
    points.slice(1).map(([x,z],index) => {
      const [ax,az] = points[index];
      const dx=x-ax,dz=z-az;
      return {ax,az,dx,dz,length:Math.hypot(dx,dz),halfWidth:width/2};
    })
  );
}

export function nearRoadSurface(x,z,segments,margin=0) {
  return segments.some(({ax,az,dx,dz,length,halfWidth})=>{
    if (!length) return false;
    const t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(length*length)));
    return Math.hypot(x-ax-t*dx,z-az-t*dz)<halfWidth+margin;
  });
}

export function splitAtDriveways(points, obstacles, margin) {
  const runs = [];
  let run = [];
  const finish = () => {
    if (run.length>1) runs.push(run);
    run = [];
  };
  for (let i=1;i<points.length;i++) {
    const [x,z]=points[i-1],[endX,endZ]=points[i];
    const dx=endX-x,dz=endZ-z,length=Math.hypot(dx,dz);
    if (!length) continue;
    const steps=Math.ceil(length/.4);
    for(let j=i===1?0:1;j<=steps;j++){
      const px=x+dx*j/steps,pz=z+dz*j/steps;
      const blocked=obstacles.some(road=>{
        // A parallel OSM centerline may duplicate the curated road.
        if(Math.abs(dx*road.dz-dz*road.dx)<length*road.length*.38) return false;
        const t=((px-road.ax)*road.dx+(pz-road.az)*road.dz)/(road.length*road.length);
        if(t < -.3/road.length || t > 1+.3/road.length) return false;
        return Math.abs((px-road.ax)*road.dz-(pz-road.az)*road.dx)/road.length < road.halfWidth+margin;
      });
      if(blocked) finish();
      else run.push([px,pz]);
    }
  }
  finish();
  return runs;
}

export function mappedRoads(elements, project) {
  return elements.flatMap(way => {
    const tags = way.tags;
    const type = tags?.highway;
    if (way.type !== 'way' || !Object.hasOwn(widths,type) || !way.geometry || tags.area === 'yes') return [];
    const points = [];
    for (const {lat,lon} of way.geometry) {
      const point = project(lat,lon);
      const previous = points.at(-1);
      if (!previous || Math.hypot(point[0]-previous[0],point[1]-previous[1])>.05) points.push(point);
    }
    if(points.length<2) return [];
    const footpath = type==='footway' || type==='path';
    const measured = /^\d+(\.\d+)?(?:\s*m)?$/.test(tags.width??'') ? parseFloat(tags.width) : undefined;
    const lanes = Number(tags.lanes);
    const width = measured || (!footpath && lanes>0 ? lanes*3 : widths[type]);
    return [{
      id:way.id,points,footpath,width:Math.max(.8,Math.min(28,width)),
      arterial:type==='secondary'||type==='tertiary'
    }];
  });
}
