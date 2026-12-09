({mode, eased, count}) => {
  trailSelector.value = mode;
  paceToggle.checked = eased;
  changeTrailSettings();
  draw = () => {}; // The separate interactive pass checks rendering.
  finish = () => {state = 'over'};
  start();
  const tick = () => {
    window.testNow = clockStart + (completedTicks+1) * 1000/120 + 0.00001;
    advanceTo(testNow);
  };
  const snapshot = () => ({travelled,runSpeed,groundSample,elevation,grounded,upwardSpeed,stamina,landedAtTick,completedTicks,
    obstacles:obstacles.slice(),nextObstacleIndex,state,charge,spaceDown,now:testNow});
  const restore = s => {
    ({travelled,runSpeed,groundSample,elevation,grounded,upwardSpeed,stamina,landedAtTick,completedTicks,
      nextObstacleIndex,state,charge,spaceDown}=s);
    obstacles=s.obstacles.slice();
    window.testNow=s.now;
  };
  const rows=[];
  // Advance the actual course continuously, spending and recovering stamina on every jump.
  for (let index=0;index<count;index++) {
    const item=courseObstacle(index);
    const holdTicks=({pebble:0,shards:0,cluster:12,spire:18})[item.variant];
    const scanStart = item.position - 0.94*grassPace(item.position)*(1+MAX_GRADE_EFFECT)-15;
    while (travelled < scanStart && state==='running') tick();
    const chances = [];
    while (state==='running' && travelled < item.position+6) {
      if (grounded) chances.push(snapshot());
      for(let i=0;i<3 && state==='running';i++) tick();
    }
    function attempt(s,hold) {
      restore(s);
      beginCharge('Space');
      if(!charge)return false;
      for(let t=0;t<hold && state==='running';t++) tick();
      releaseCharge('Space');
      if (state!=='running' || grounded) return false;
      while(travelled<item.position+36 && state==='running') tick();
      return state==='running';
    }
    function findWindows(hold) {
      const windows = [];
      let group=[];
      for(let i=0;i<chances.length;i++) {
        if(attempt(chances[i],hold)) {
          if(group.length && chances[i].completedTicks-chances[group.at(-1)].completedTicks!==3) {windows.push(group);group=[];}
          group.push(i);
        } else if(group.length) {
          windows.push(group);group=[];
        }
      }
      if(group.length) windows.push(group);
      return windows.sort((a,b)=>b.length-a.length);
    }
    const valid=findWindows(holdTicks)[0];
    if(!valid) throw Error(JSON.stringify({failure:'no timing found',mode,eased,index,item,scanStart,chances:chances.length,near:chances.at(-1)?.stamina}));
    let quickWins=null;
    if(item.variant==='spire') quickWins=Boolean(findWindows(6)[0]);
    const chosen=chances[valid[Math.floor(valid.length/2)]];
    attempt(chosen,holdTicks);
    rows.push({index,kind:item.variant,time:chosen.completedTicks,at:chosen.travelled,
      pos:item.position,surface:surfaceAt(item.position),grade:HillTrail.sample(hillDistance(item.position)).grade,
      windowMs: (valid.length-1)*25, stamina:chosen.stamina, quickWins, speed:chosen.runSpeed
    });
  }
  return rows;
}
