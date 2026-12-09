// Draw at the game's pixel resolution. Cache each layer of the valley so
// scrolling only requires moving the finished artwork.
const ValleyArt = (() => {
  const height = 208;
  const ground = 174;
  const crouchDrop = 6;
  const ink = "#33343c";

  function surface(width, tall = height) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = tall;
    return canvas;
  }

  function rect(ctx, color, x, y, w, h) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), w, h);
  }

  // Rasterise a polygon in horizontal strips for the stepped pixel-art edges.
  function polygon(ctx, color, points) {
    const top = Math.min(...points.map(point => point[1]));
    const bottom = Math.max(...points.map(point => point[1]));
    ctx.fillStyle = color;
    for (let y = Math.floor(top); y < bottom; y++) {
      const scan = y + 0.5;
      const crossings = [];
      for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const [x1, y1] = points[j];
        const [x2, y2] = points[i];
        if ((y1 > scan) !== (y2 > scan)) {
          crossings.push(x1 + (scan - y1) * (x2 - x1) / (y2 - y1));
        }
      }
      crossings.sort((a, b) => a - b);
      for (let i = 0; i + 1 < crossings.length; i += 2) {
        const left = Math.round(crossings[i]);
        ctx.fillRect(left, y, Math.round(crossings[i + 1]) - left, 1);
      }
    }
  }

  function seeded(seed) {
    return () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }

  function cloud(ctx, x, y, size) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size, size);
    polygon(ctx, "#ffcda2", [[0,9],[8,9],[8,6],[16,6],[16,1],[29,1],[29,3],[34,3],[34,6],[45,6],[45,9],[54,9],[54,12],[0,12]]);
    polygon(ctx, "#fff0c9", [[-5,8],[4,8],[4,5],[12,5],[12,2],[17,2],[17,-1],[27,-1],[27,1],[31,1],[31,4],[38,4],[38,7],[49,7],[49,9],[-5,9]]);
    rect(ctx, "#ffe5b6", -12, 11, 15, 1);
    rect(ctx, "#fff0c9", 39, 12, 19, 1);
    ctx.restore();
  }

  function sky(width) {
    const layer = surface(width), ctx = layer.getContext("2d");
    const gradient = ctx.createLinearGradient(0, 0, 0, ground);
    gradient.addColorStop(0, "#f8b599");
    gradient.addColorStop(.5, "#ffd4a3");
    gradient.addColorStop(1, "#ffe8ac");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
    const sunX = Math.round(width * .81), sunY = 45, radius = 23;
    for (let y = -radius; y <= radius; y++) {
      if (y === 13 || y === 18 || y === 21) continue;
      const half = Math.round(Math.sqrt(radius * radius - y * y));
      rect(ctx, "#fff0ae", sunX - half, sunY + y, half * 2, 1);
    }
    cloud(ctx, width * .1, 27, 1);
    cloud(ctx, width * .37, 55, .6);
    cloud(ctx, width * .75, 66, .85);
    cloud(ctx, width * .95, 22, .65);
    for (const [fraction, y, size] of [[.22,52,.85],[.25,46,.55]]) {
      ctx.save(); ctx.translate(Math.round(width*fraction),y); ctx.scale(size,size);
      polygon(ctx, "#a87d73", [[-10,-4],[-5,-3],[-1,0],[1,0],[4,-3],[7,-3],[9,-2],[5,-1],[2,2],[-1,3],[-2,1],[-6,-1]]);
      rect(ctx, "#a87d73",2,0,3,1);
      ctx.restore();
    }
    return layer;
  }

  function distantRidge(width) {
    const layer = surface(width), ctx = layer.getContext("2d"), rnd = seeded(84);
    const points = [[0,131]];
    let x = 0;
    while (x < width) {
      const span = 28 + rnd() * 25;
      const peak = 95 + rnd() * 25;
      points.push([x + span*.18, peak+15], [x + span*.27, peak+14],
        [x + span*.37, peak+6], [x + span*.48, peak+5], [x + span*.53, peak],
        [x + span*.65, peak], [x + span*.77, peak+11], [x + span, 126 + rnd()*8]);
      x += span;
    }
    polygon(ctx, "#efa78b", [...points,[x,ground],[0,ground]]);
    ctx.save(); ctx.translate(Math.round(width * .66), 0);
    polygon(ctx, "#e29781", [[-76,140],[-48,118],[-35,97],[-19,83],[-11,70],[-4,70],[0,72],[9,70],[13,73],[22,87],[40,105],[61,129],[81,142]]);
    polygon(ctx, "#f5b38d", [[-48,118],[-19,83],[-11,70],[-4,70],[-10,77],[-9,81],[-19,89],[-21,95],[-30,99],[-34,107]]);
    polygon(ctx, "#cb8a83", [[4,73],[10,71],[24,91],[29,93],[32,99],[50,118],[36,111],[29,106],[27,103],[21,100],[20,94],[12,86],[11,81]]);
    polygon(ctx, "#e7a087", [[-35,112],[-21,97],[-17,95],[-11,86],[-13,94],[-18,99],[-19,102],[-27,107],[-30,111]]);
    polygon(ctx, "#d38d7e", [[5,84],[11,92],[12,96],[18,99],[20,106],[28,113],[20,109],[15,102],[10,98]]);
    for (let i = 0; i < 32; i++) {
      const y = 96 + Math.floor(rnd()*36);
      const x = (rnd()-.5)*(y-72)*1.4;
      rect(ctx, i%3 ? "#e7a087" : "#d9907f", x,y,1+Math.floor(rnd()*4),1);
    }
    ctx.restore();
    return layer;
  }

  function mesa(ctx, x, y, width, tall, palette) {
    ctx.save(); ctx.translate(Math.round(x), Math.round(y));
    const p = (color, points) => polygon(ctx, color, points.map(([a,b]) => [Math.round(a*width), Math.round(b*tall)]));
    const [light, face, shade, dark] = palette;
    const silhouette = [[-.18,1],[-.04,.71],[.01,.69],[.04,.49],[.1,.49],[.13,.18],[.18,.14],[.18,.06],[.23,.06],[.23,0],[.72,0],[.72,.04],[.8,.04],[.8,.17],[.84,.19],[.88,.53],[.94,.56],[.98,.79],[1.13,1]];
    p(face, silhouette);
    p(light, [[.13,.18],[.18,.14],[.18,.06],[.23,.06],[.23,0],[.72,0],[.72,.04],[.8,.04],[.8,.09],[.48,.08],[.43,.12],[.27,.12],[.25,.16]]);
    p(shade, [[.49,.1],[.8,.09],[.8,.17],[.84,.19],[.88,.53],[.94,.56],[.98,.79],[1.13,1],[.32,1],[.39,.83],[.4,.62],[.46,.52],[.44,.35]]);
    p(dark, [[.69,.21],[.74,.18],[.75,.37],[.78,.45],[.8,.66],[.84,.77],[.8,.74],[.76,.61],[.72,.6]]);
    p(light, [[.16,.31],[.29,.27],[.28,.34],[.23,.35],[.21,.5],[.16,.56],[.18,.41]]);
    p(shade, [[.33,.2],[.37,.19],[.36,.39],[.31,.45],[.29,.57],[.26,.59],[.29,.39]]);
    p(light, [[.02,.67],[.15,.64],[.19,.61],[.34,.58],[.3,.64],[.12,.69],[.09,.75],[-.01,.8]]);
    p(face, [[.46,.55],[.64,.5],[.75,.52],[.73,.56],[.64,.55],[.47,.61]]);
    p(dark, [[.49,.78],[.61,.75],[.67,.73],[.82,.73],[.85,.77],[.62,.79],[.56,.83],[.46,.84]]);
    const grain=seeded(Math.round(width*tall));
    for(let i=0;i<width*.34;i++) {
      const u=.2+grain()*.57, v=.18+grain()*.62;
      rect(ctx, u<.44 ? light : face, u*width,v*tall,1+Math.floor(grain()*3),1);
    }
    ctx.restore();
  }

  function cliffs(width) {
    const layer = surface(width), ctx = layer.getContext("2d");
    const rose = ["#f3b387","#dc927a","#c57c74","#b37272"];
    const rust = ["#edaa79","#cd856e","#b56e66","#a56765"];
    mesa(ctx, -36, 102, 117, 56, rose);
    mesa(ctx, width * .17, 122, 50, 43, rose);
    mesa(ctx, width * .36, 127, 59, 32, rose);
    mesa(ctx, width * .77, 100, 72, 64, rose);
    mesa(ctx, width * .95, 102, 90, 57, rose);
    const rnd = seeded(219), points = [[0,146]];
    for (let x=0;x<=width;x+=6) points.push([x,144 + 5*Math.sin(x*.06) + rnd()*3]);
    polygon(ctx,"#cf8975",[...points,[width,145],[width,ground],[0,ground]]);
    mesa(ctx, width*.08, 126, 69, 46, rust);
    mesa(ctx, width*.56, 137, 61, 38, rust);
    mesa(ctx, width*.92, 136, 64, 38, rust);
    return layer;
  }

  function cycad(ctx, x, base, size, muted = false) {
    ctx.save(); ctx.translate(Math.round(x),base); ctx.scale(size,size);
    const dark = muted ? "#8a8d73" : "#42635a";
    const mid = muted ? "#9d9879" : "#66816a";
    const light = muted ? "#b3a587" : "#95a57b";
    polygon(ctx, muted ? "#998675" : "#695752", [[-5,0],[-2,-7],[-1,-20],[1,-31],[3,-30],[3,-16],[2,-7],[3,0]]);
    for(let i=0;i<4;i++) rect(ctx, muted ? "#b39779" : "#99836a", -1,-6-i*5,2,2);
    const leaves = [
      [[1,-28],[-7,-36],[-15,-36],[-21,-32],[-26,-25],[-20,-28],[-20,-26],[-16,-30],[-16,-28],[-12,-32],[-9,-32],[-10,-30],[-6,-32]],
      [[1,-28],[-8,-30],[-16,-27],[-21,-21],[-23,-15],[-18,-19],[-17,-18],[-14,-23],[-13,-21],[-10,-25],[-6,-26]],
      [[1,-28],[-3,-36],[-8,-41],[-14,-44],[-16,-43],[-11,-38],[-13,-38],[-7,-34],[-8,-34]],
      [[1,-28],[4,-37],[10,-42],[17,-43],[12,-39],[14,-39],[9,-36],[10,-35],[5,-33]],
      [[1,-28],[11,-35],[20,-34],[26,-30],[30,-23],[23,-27],[23,-25],[18,-30],[18,-28],[13,-31],[10,-30],[8,-31]],
      [[1,-28],[11,-29],[17,-25],[22,-19],[23,-13],[18,-18],[18,-16],[14,-22],[13,-20],[9,-25],[9,-23],[5,-26]],
      [[1,-28],[4,-26],[6,-20],[5,-12],[3,-15],[3,-13],[2,-21],[0,-17],[-1,-21]]
    ];
    leaves.forEach((leaf,i)=>polygon(ctx, i%3===1 ? mid : dark, leaf));
    polygon(ctx, light, [[2,-29],[10,-34],[20,-33],[25,-30],[18,-31],[11,-32]]);
    polygon(ctx, mid, [[-21,-32],[-15,-36],[-7,-36],[1,-29],[-8,-34],[-14,-34]]);
    ctx.restore();
  }

  function agave(ctx, x, y, s, dark, light) {
    ctx.save(); ctx.translate(Math.round(x), y); ctx.scale(s,s);
    polygon(ctx, dark, [[-14,0],[-14,-3],[-21,-13],[-12,-9],[-6,-5],[-11,-21],[-5,-15],[-1,-6],[1,-24],[4,-18],[4,-7],[13,-18],[11,-10],[7,-4],[19,-10],[15,-4],[12,0]]);
    polygon(ctx, light, [[-2,0],[-11,-21],[-5,-15],[0,-2],[1,-24],[3,-18],[2,-3],[13,-18],[6,-3],[17,-9],[9,0]]);
    ctx.restore();
  }

  function scrubland(width) {
    const layer = surface(width), ctx = layer.getContext("2d"), rnd = seeded(598);
    for (let i=0;i<16;i++) {
      const x=rnd()*width;
      cycad(ctx, x, 160, .2+rnd()*.32, true);
    }
    const hills = [[0,153]];
    for (let x=0;x<width;x+=4) hills.push([x,151+Math.sin(x/31)*3+Math.sin(x/9)*2+rnd()*2]);
    polygon(ctx,"#a89d7f",[...hills,[width,153],[width,ground],[0,ground]]);
    const scrub = [[0,162]];
    for(let x=0;x<width;x+=3) scrub.push([x,162+Math.sin(x/27)*3+rnd()*4]);
    polygon(ctx,"#929175",[...scrub,[width,162],[width,ground],[0,ground]]);
    cycad(ctx, width*.035, 173, 1.05);
    cycad(ctx, width*.32, 166, .48, true);
    cycad(ctx, width*.85, 171, .76);
    for(let i=0;i<45;i++) {
      const x = rnd()*width, size = .13 + rnd()*.35;
      agave(ctx,x,ground-1-Math.round(rnd()*5),size,"#77816a","#96a07c");
    }
    agave(ctx, width*.008,ground,.72,"#42695c","#729275");
    agave(ctx, width*.43,ground,.56,"#4c7060","#86a17c");
    agave(ctx, width*.97,ground,.77,"#496b5d","#789377");
    return layer;
  }

  function terrain(kind, w, extraDepth) {
    const h=height-ground+extraDepth;
    const layer=surface(w,h), ctx=layer.getContext("2d"), rnd=seeded(5693);
    rect(ctx,"#af6c59",0,0,w,h);
    rect(ctx,"#664e49",0,0,w,1);
    rect(ctx,"#ffd889",0,1,w,3);
    rect(ctx,"#e4ae6e",0,4,w,3);
    rect(ctx,"#b6785c",0,7,w,2);
    for(let x=0;x<w;x+=4) {
      const depth=2 + Math.floor(rnd()*4);
      rect(ctx,"#d69565",x,7,4,depth);
      rect(ctx,"#c78761",x,8+depth,4,2);
    }
    for (let i=0;i<170;i++) {
      const x=rnd()*w, y=14+rnd()*(h-14);
      rect(ctx, i%3 ? "#c18366" : "#975d54", x,y,1+Math.floor(rnd()*6),rnd()>.8 ? 2:1);
    }
    for(let i=0;i<44;i++) rect(ctx,i%2?"#c48c60":"#ffe3a1",rnd()*w,2+rnd()*5,1+Math.round(rnd()*4),1);
    const fossil = ["  ####  "," ##  ## ","## ## ##","# ## # #","# # ## #","## #### "," ##   # ","  ####  "];
    fossil.forEach((row,y)=>[...row].forEach((p,x)=>{if(p==="#")rect(ctx,"#dfab7f",48+x,16+y,1,1);}));
    polygon(ctx,"#dfab7f",[[188,23],[190,21],[193,22],[199,18],[199,16],[202,15],[203,17],[204,18],[202,20],[200,20],[193,25],[192,27],[189,26]]);
    // The game drapes these texture columns along the course profile.
    if (kind === "grass") {
      rect(ctx,"#547449",0,0,w,9);
      rect(ctx,"#a7c46e",0,0,w,3);
      rect(ctx,"#7fa65c",0,3,w,4);
      for (let x=0; x<w; x+=3) {
        const root = 1 + Math.floor(rnd()*4);
        rect(ctx,"#547449",x,7,3,root);
        if (rnd()<.48) rect(ctx,"#749954",x,4,2,root);
        if (rnd()<.4) rect(ctx,"#d5db88",x,1,2,1);
      }
    } else if (kind === "snow") {
      rect(ctx,"#cfdee4",0,0,w,11);
      rect(ctx,"#fff8e9",0,0,w,5);
      for (let x=0; x<w; x+=4) {
        const drift = Math.round(2 + 2*Math.sin(x/12));
        rect(ctx,"#fff8e9",x,4,4,drift);
        rect(ctx,"#b4c9d4",x,10,4,drift);
        if (rnd()<.3) rect(ctx,"#d9e6e9",x,2,3,1);
      }
    } else if (kind === "ice") {
      rect(ctx,"#5996ad",0,0,w,17);
      rect(ctx,"#99d8de",0,1,w,13);
      rect(ctx,"#e0fcf5",0,0,w,2);
      for (let x=-12; x<w; x+=24) {
        polygon(ctx,"#bde9e8",[[x+9,2],[x+16,2],[x+5,14],[x-2,14]]);
        rect(ctx,"#79b7c7",x+5,14,12,2);
        if (rnd()<.5) polygon(ctx,"#5996ad",[[x+9,16],[x+14,16],[x+10,21]]);
      }
    }
    return layer;
  }

  function scenery(width, tileWidth, extraDepth) {
    const panorama = Math.max(width, 490);
    return {
      sky:sky(width),
      layers: [[distantRidge(panorama),.08,0],[cliffs(panorama),.18,0],[scrubland(panorama),.38,0]],
      tiles: {
        grass: terrain("grass", tileWidth, extraDepth), sand: terrain("sand", tileWidth, extraDepth),
        snow: terrain("snow", tileWidth, extraDepth), ice: terrain("ice", tileWidth, extraDepth)
      }
    };
  }

  function background(ctx, scene, distance) {
    ctx.drawImage(scene.sky,0,0);
    for (const [layer,factor,y] of scene.layers) {
      const shift = Math.floor(distance * factor) % layer.width;
      for(let x=-shift;x<ctx.canvas.width;x+=layer.width) ctx.drawImage(layer,x,y);
    }
  }

  function dinosaur(ctx, x, y, pose, inAir, blink, crouching) {
    ctx.save(); ctx.translate(Math.round(x),Math.round(y));
    const p=(color,points)=>polygon(ctx,color,points);
    const r=(color,x,y,w,h)=>rect(ctx,color,x,y,w,h);
    const dark="#2b4a46", teal="#56b295", light="#84cfa7", shade="#3c917f", cream="#f5d899";
    const stride = pose % 2;
    if (crouching) {
      // A folded back leg with its heel tucked under the lowered hip.
      p(dark, [[17,-9],[21,-8],[25,-5],[23,-3],[20,-2],[22,-2],[23,0],[14,0],[14,-2],[19,-5],[16,-6]]);
      r(shade,17,-3,4,1);
    } else if (inAir || stride) {
      p(dark,[[19,-13],[24,-11],[23,-6],[18,-4],[15,-5],[14,-8],[17,-9]]);
      r(shade,17,-8,5,2);
    } else {
      p(dark,[[20,-14],[25,-12],[26,-9],[25,-6],[27,-3],[30,-3],[31,0],[24,0],[21,-5],[21,-9]]);
      r(shade,23,-5,2,3);
    }
    const bodyOffset = crouching ? crouchDrop : (!inAir && stride ? -1 : 0);
    ctx.translate(0,bodyOffset);
    p(dark,[[0,-23],[3,-22],[8,-18],[13,-17],[18,-20],[23,-21],[27,-22],[28,-27],[30,-29],[32,-32],[40,-32],[43,-30],[44,-26],[48,-25],[50,-23],[50,-19],[48,-17],[40,-17],[37,-14],[34,-9],[30,-7],[24,-6],[18,-7],[14,-10],[9,-11],[4,-15],[1,-18]]);
    p(teal,[[2,-21],[8,-17],[14,-16],[19,-19],[25,-20],[29,-22],[30,-27],[33,-30],[39,-31],[42,-29],[42,-25],[48,-24],[49,-22],[48,-19],[39,-19],[36,-15],[33,-10],[29,-8],[23,-7],[17,-9],[13,-12],[8,-13],[4,-17]]);
    p(shade,[[2,-20],[10,-15],[17,-13],[23,-12],[30,-13],[34,-18],[38,-20],[47,-20],[46,-18],[39,-18],[35,-14],[31,-9],[25,-7],[18,-8],[13,-11],[8,-13]]);
    p(cream,[[21,-11],[28,-11],[33,-14],[37,-19],[42,-20],[48,-20],[47,-18],[39,-18],[35,-13],[32,-9],[28,-8],[24,-8]]);
    p(light,[[10,-17],[14,-17],[19,-20],[25,-20],[29,-23],[32,-27],[34,-27],[31,-22],[26,-18],[20,-18],[16,-16]]);
    p(dark,[[26,-36],[30,-36],[35,-33],[39,-33],[41,-31],[39,-29],[34,-29],[31,-31],[28,-32]]);
    p("#ed8a61",[[28,-35],[30,-35],[35,-32],[39,-32],[40,-31],[38,-30],[34,-30],[31,-32],[29,-32]]);
    r("#ffd193",29,-35,2,1); r("#ffd193",34,-32,4,1);
    r("#fff2cc",37,-28,4,4); r(dark,39,-28,2,3);
    if(blink) r(teal,37,-28,4,3);
    r(dark,46,-24,1,1); r(dark,44,-20,5,1);
    r(shade,19,-18,3,3); r(shade,24,-19,2,3); r(shade,14,-16,2,2);
    p(dark,[[32,-16],[34,-16],[34,-13],[37,-13],[37,-11],[33,-11],[31,-13]]);
    r(light,33,-15,1,2);
    ctx.translate(0,-bodyOffset);
    if (crouching) {
      // Knee forward, ankle back, toes planted. The foot ends at local y=0.
      p(dark, [[21,-9],[26,-8],[31,-6],[32,-4],[28,-2],[33,-2],[34,0],[23,0],[23,-3],[27,-5],[22,-5],[19,-7]]);
      p(teal, [[22,-8],[26,-7],[30,-5],[27,-3],[25,-3],[27,-5],[21,-6]]);
      r(cream,30,-2,2,1);
    } else if(inAir || !stride) {
      p(dark,[[22,-13],[28,-13],[29,-9],[27,-6],[26,-3],[30,-3],[31,0],[23,0],[22,-4],[23,-7],[20,-9]]);
      p(teal,[[22,-12],[27,-12],[28,-10],[26,-7],[24,-5],[25,-2],[23,-2],[23,-7],[21,-9]]);
      r(cream,27,-2,2,1);
    } else {
      // The lowest foot ends at local y=0 in both grounded poses.
      p(dark,[[20,-12],[26,-12],[26,-8],[23,-5],[18,-4],[16,0],[11,0],[11,-4],[14,-4],[15,-7],[20,-8]]);
      p(teal,[[21,-12],[25,-12],[25,-9],[22,-6],[17,-5],[15,-3],[15,-6],[20,-7]]);
    }
    ctx.restore();
  }

  const runnerFrames = new Map();

  function runner(ctx, x, feetY, pose, inAir, blink, crouching, groundY, grade, footOffset) {
    const key = [pose % 2, inAir, blink, crouching].join("/");
    let sprite = runnerFrames.get(key);
    if (!sprite) {
      sprite = surface(51, 38);
      dinosaur(sprite.getContext("2d"), 0, sprite.height, pose, inAir, blink, crouching);
      runnerFrames.set(key, sprite);
    }
    if (inAir) {
      ctx.drawImage(sprite, x, feetY - sprite.height);
      return;
    }
    // Lean the body into the grade. Fit the last few pixels of each planted
    // leg to the actual trail under that column, including at a rounded crest.
    const legHeight = 8, bodyHeight = sprite.height - legHeight;
    const lean = Math.max(-0.35, Math.min(0.35, grade));
    for (let col = 0; col < sprite.width; col++) {
      const kneeY = feetY - legHeight - Math.round(lean * (col - footOffset));
      ctx.drawImage(sprite, col, 0, 1, bodyHeight, x+col, kneeY-bodyHeight, 1, bodyHeight);
      const legPixels = groundY(x+col) - kneeY;
      if (legPixels > 0) ctx.drawImage(sprite, col, bodyHeight, 1, legHeight, x+col, kneeY, 1, legPixels);
    }
  }

  function pennant(ctx, x, y) {
    rect(ctx,"#61493e",x,y-19,2,19);
    polygon(ctx,"#824d43",[[x+2,y-19],[x+14,y-16],[x+2,y-10]]);
    polygon(ctx,"#ffd578",[[x+2,y-18],[x+11,y-16],[x+2,y-12]]);
  }

  function crystal(ctx,x,y,size,lean) {
    ctx.save(); ctx.translate(Math.round(x),Math.round(y));
    const w=Math.round(size*.30), tip=lean;
    polygon(ctx,"#51415d",[[-w,0],[-w-1,-size*.60],[tip,-size],[tip+3,-size],[w+2,-size*.68],[w+2,-2],[w,0]]);
    polygon(ctx,"#ac83bc",[[-w+1,-1],[-w,-size*.58],[tip+1,-size+2],[tip+2,-size+2],[w,-size*.66],[w,-2],[w-1,-1]]);
    polygon(ctx,"#e6c3e0",[[-w,-size*.58],[tip+1,-size+2],[tip,-size*.65],[-w+3,-size*.46],[-w+2,-5]]);
    polygon(ctx,"#785880",[[tip,-size*.64],[w,-size*.66],[w,-2],[1,-1]]);
    rect(ctx,"#fff0d7",tip,-size+4,1,2);
    ctx.restore();
  }

  // Each shard is [offset from the obstacle centre, height, tip lean] in pixels.
  const clusters = {
    pebble: [[-5,5,-2],[0,9,0],[5,5,1]],
    shards: [[-7,7,-2],[0,12,1],[7,7,2]],
    cluster: [[-5,8,-2],[0,21,0],[6,9,2]],
    spire: [[-6,9,-2],[0,34,1],[7,12,3]]
  };

  function obstacle(ctx, x, variant, groundY) {
    const crystals = clusters[variant];
    const left = crystals[0][0] - 4;
    for (let dx = left; dx < crystals.at(-1)[0]+7; dx++) rect(ctx,"rgba(70,55,60,0.25)",x+dx,groundY(x+dx)+1,1,2);
    for(const [offset,h,lean] of crystals) crystal(ctx,x+offset,groundY(x+offset),h,lean);
    rect(ctx,"#816a74",x+left,groundY(x+left)-2,5,2);
    rect(ctx,"#d6aba8",x+left+1,groundY(x+left+1)-3,3,1);
  }

  function icon(element) {
    const kind=element.dataset.icon;
    const grid = {
      play:["11      ","1111    ","111111  ","11111111","111111  ","1111    ","11      "],
      restart:["   1111  "," 11    1 ","11       ","1111     ","11      1"," 1     11","  111111 "],
      cup:[" 11111111 ","1122222211","1122222211"," 11222211 ","  112211  ","    11    ","   1221   ","  111111  "],
      flag:["11        ","11111111  ","112222211 ","1122222211","111111111 ","11        ","11        ","1111      "],
      mountain:["      11     ","     1221    ","  11 12221   "," 1221222221  ","122222332221 ","1332233332221","1111111111111"]
    }[kind];
    const canvas=surface(grid[0].length,grid.length), ctx=canvas.getContext("2d");
    const fills=["",ink,kind==="cup"?"#e7a847":kind==="flag"?"#d87a59":"#d18768","#ad695a"];
    grid.forEach((row,y)=>[...row].forEach((pixel,x)=>{ if(pixel!==" ")rect(ctx,fills[Number(pixel)],x,y,1,1); }));
    const scale=kind==="mountain" || kind==="play" ? 2 : 1.6;
    canvas.style.width=Math.round(canvas.width*scale)+"px";
    canvas.style.height=Math.round(canvas.height*scale)+"px";
    canvas.setAttribute("aria-hidden","true");
    element.append(canvas);
  }
  return {height,ground,crouchDrop,scenery,background,runner,obstacle,pennant,clusters,icon};
})();
