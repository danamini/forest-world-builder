import * as THREE from 'three'
import { hash, sat } from './noise.js'

// One small dynamic batch for ground signs. Sample the same triangles as the soil.
export function traces(scene,state,surface) {
  function batch(lines,capacity,material) {
    const g = new THREE.BufferGeometry()
    const positions = new THREE.BufferAttribute(new Float32Array(capacity*3),3)
    g.setAttribute('position',positions)
    const m = lines ? new THREE.LineSegments(g,material) : new THREE.Mesh(g,material)
    m.frustumCulled = false
    scene.add(m)
    let n=0
    return {
      vertex(x,y,z) { if (n<capacity) positions.setXYZ(n++,x,y,z) },
      flush() {
        g.setDrawRange(0,n)
        positions.clearUpdateRanges()
        if (n) { positions.addUpdateRange(0,n*3); positions.needsUpdate=true }
        n=0
      }, material
    }
  }
  const signs = batch(false,32004,new THREE.MeshBasicMaterial({color:0x22180f,transparent:true,opacity:.58,depthWrite:false,side:THREE.DoubleSide}))
  const silk = batch(true,6000,new THREE.LineBasicMaterial({color:0x969f94,transparent:true,depthWrite:false}))
  const flock = batch(false,1800,new THREE.MeshBasicMaterial({color:0x191c22,side:THREE.DoubleSide}))
  const twigs = batch(true,6400,new THREE.LineBasicMaterial({color:0x392616}))
  const prints=new WeakMap()
  let recording
  function corner(x,y,z) {
    if (recording) recording.push(x,y,z)
    signs.vertex(x,y,z)
  }
  function oval(x,z,yaw,w,h) {
    const sin=Math.sin(yaw), cos=Math.cos(yaw)
    const y=surface(x,z)+.014
    for (let j=0;j<9;j++) {
      corner(x,y,z)
      for (let i=j;i<=j+1;i++) {
        const a=i*Math.PI*2/9, u=w*Math.cos(a), v=h*Math.sin(a)
        const X=x+u*cos+v*sin,Z=z-u*sin+v*cos
        corner(X,surface(X,Z)+.014,Z)
      }
    }
  }
  let next=0, lastFlight=-10, lastTurn=-10
  const birds=[]
  // Neighbour alignment runs at 10 Hz. Integrate flight and wingbeats each frame.
  function murmur(x,z,t,day) {
    const dt=Math.min(.08,t-lastFlight)
    const strength=sat(Math.min(day-.06,.91-day)*7)
    if (t-lastFlight>1 || (birds.length && Math.hypot(birds[0].x-x,birds[0].z-z)>140)) {
      birds.length=0
      const y=surface(x,z)+31
      for(let i=0;i<210;i++) birds.push({
        x:x+hash(i,0,614)*25-15,y:y+hash(i,1,614)*8,z:z-50+hash(i,2,614)*11,
        u:7,v:0,w:0
      })
    }
    lastFlight=t
    if (t-lastTurn>.095) {
      lastTurn=t
      const centreY=surface(x,z)+31
      for (let i=0;i<birds.length;i++) {
        const b=birds[i], a=t*.15+i*.002
        let u=0,v=0,w=0,n=0
        for (const other of birds) {
          if (b===other) continue
          const dx=other.x-b.x,dy=other.y-b.y,dz=other.z-b.z
          const sq=dx*dx+dy*dy+dz*dz
          if(sq>24) continue
          const pull=.08-Math.max(0,1.6-sq)*2
          u+=other.u*.35+dx*pull
          v+=other.v*.35+dy*pull
          w+=other.w*.35+dz*pull
          n++
        }
        const targetX=x+48*Math.sin(a),targetY=centreY+6*Math.sin(3*a),targetZ=z-49*Math.cos(a)
        b.u+=((targetX-b.x)*.18+6*Math.cos(a)+u/(n||1)-b.u)*.24
        b.v+=((targetY-b.y)*.34+v/(n||1)-b.v)*.27
        b.w+=((targetZ-b.z)*.18+6*Math.sin(a)+w/(n||1)-b.w)*.24
      }
    }
    for (const [i,b] of birds.entries()) {
      b.x+=b.u*dt; b.y+=b.v*dt; b.z+=b.w*dt
      const k=strength/Math.max(1,Math.hypot(b.u,b.w)),dx=k*b.u,dz=k*b.w
      for(const side of [-1,1]) {
        flock.vertex(b.x+dx*.1,b.y,b.z+dz*.1)
        flock.vertex(b.x+side*.32*dz,b.y+.17*Math.sin(t*9+i*17)*strength,b.z-side*.32*dx)
        flock.vertex(b.x-dx*.15,b.y-.045*strength,b.z-dz*.15)
      }
    }
  }
  return (x,z,t,day) => {
    if (t>=next) {
      next=t+.24
      const now=Date.now()
      for (const mark of state.tracks) {
        const [X,Z,yaw,kind,stamp]=mark
        if (Math.hypot(X-x,Z-z)>15 || now-stamp>1800000) continue
        const cached=prints.get(mark)
        if (cached) {
          for (let i=0;i<cached.length;i+=3) signs.vertex(cached[i],cached[i+1],cached[i+2])
          continue
        }
        recording=[]
        const boot=kind==='boot', w=boot?.056:.022
        oval(X,Z,yaw,w,boot?.122:.048)
        if (!boot) {
          oval(X+.05*Math.cos(yaw),Z-.05*Math.sin(yaw),yaw,.022,.045)
          if (stamp%37===0) for(let j=0;j<5;j++) oval(X+.13*Math.sin(j*9),Z+.09*Math.cos(j*7),0,.013,.018)
        }
        prints.set(mark,new Float32Array(recording))
        recording=null
      }
      for (const rabbit of state.rabbits) if (!rabbit.lead && Math.hypot(rabbit.x-x,rabbit.z-z)<18) oval(rabbit.x,rabbit.z,rabbit.h*6,.21,.13)
      signs.material.opacity=.39+.26*Math.max(state.damp,state.winter)
      for (const a of state.trees) {
        if (Math.hypot(a.x-x,a.z-z)>14) continue
        if (a.form>=20 && a.s>1 && a.form%2===0) {
          // Recess in the bark, facing the trail.
          const sign=a.x>x?-1:1
          for(let i=0;i<24;i++) {
            signs.vertex(a.x+sign*a.radius,a.y+1.1,a.z)
            for(let j=i;j<=i+1;j++) signs.vertex(a.x+sign*a.radius*.94,a.y+1.1+.49*Math.sin(j*.262),a.z+a.radius*.44*Math.cos(j*.262))
          }
        }
        // Suspend a small, imperfect spiral between two stems. Each pair
        // owns at most one web and keeps its shape as the camera moves.
        const seed = k=>hash(Math.floor(a.x*8),Math.floor(a.z*8),880+k)
        if (a.s<.45 || seed(0)>.4 || day<.08 || state.winter) continue
        const b=state.trees.find(b=>{
          const gap=Math.hypot(a.x-b.x,a.z-b.z)-a.radius-b.radius
          return b.key>a.key && gap>.41 && gap<2.35 && Math.abs(a.y-b.y)<.9
        })
        if (!b) continue
        const height=Math.max(a.y,b.y)+.63+seed(1)*1.16
        const dx=b.x-a.x,dz=b.z-a.z,span=Math.hypot(dx,dz)
        const centre=(a.radius+(span-a.radius-b.radius)*(.32+.36*seed(2)))/span
        const size=Math.min(.095+.14*seed(3),(span-a.radius-b.radius)*.35)
        const spokes=8+Math.floor(seed(4)*7), turns=5+Math.floor(seed(5)*6)
        const point=(i,r)=>{
          const k=i%spokes, angle=(k+seed(k+10)*.42)*Math.PI*2/spokes
          const length=size*r*(.7+.45*seed(k+30))
          const u=centre+Math.cos(angle)*length/span
          const sag=length*Math.sin(angle)*(1+seed(6)*.44)
          return [a.x+dx*u+.18*sag,height+sag-.037*r*r,a.z+dz*u-.25*sag]
        }
        for (let i=0;i<spokes;i++) {
          silk.vertex(...point(i,0))
          silk.vertex(...point(i,1))
          for (let n=1;n<turns;n++) {
            if (seed(64+i*12+n)<.14) continue
            const r=(n+i/spokes)/turns
            silk.vertex(...point(i,r))
            silk.vertex(...point(i+1,r+1/(turns*spokes)))
          }
        }
        for (const [tree,i,dy] of [[a,.4,.32],[a,.62,-.41],[b,.06,.21]]) {
          silk.vertex(...point(Math.round(i*spokes),1))
          silk.vertex(tree.x,height+dy,tree.z)
        }
      }
      const dew=sat(1-Math.abs(day-.62)*2.5)
      silk.material.opacity=day*(.042+.058*state.damp+.09*dew)
      signs.flush()
      silk.flush()
      // Woven cups around the nest sites shared with the small birds.
      for(const bird of state.nests) {
        if (!bird.nest || Math.hypot(bird.x-x,bird.z-z)>22) continue
        if (state.current==='Spring') {
          for (let j=-1;j<=1;j++) {
            const X=bird.nest.x+j*.055, Y=bird.nest.y-.09, Z=bird.nest.z
            twigs.vertex(X,Y,Z)
            twigs.vertex(X,Y+.055+.027*Math.sin(t*6+j),Z+.025)
          }
        }
        for(let i=0;i<58;i++) {
          const a=i*2.4,r=.09+.08*(i/58)
          for(const turn of [a,a+1.3]) twigs.vertex(bird.nest.x+r*Math.sin(turn),bird.nest.y-.16+i*.0016,bird.nest.z+r*Math.cos(turn))
        }
      }
      twigs.flush()
    }
    if (day>.06 && day<.91 && !state.winter && !state.storm) murmur(x,z,t,day)
    flock.flush()
  }
}
