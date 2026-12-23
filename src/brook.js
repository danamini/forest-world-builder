import * as THREE from 'three'
import { hash, noise, sat } from './noise.js'

// A valley crosses the walk every few hundred metres. Pick the downhill direction
// from the original contours and grade the bed continuously from spring to pool.
let origin, baseHeight, path
const valleys = new Map()
export function watersheds(start, elevation, trail) {
  origin = start - 42
  baseHeight = elevation
  path = trail
  valleys.clear()
}

export function valley(z) {
  if (origin == null) return null
  const index = Math.round((z - origin) / 230)
  if (valleys.has(index)) return valleys.get(index)
  const centre = origin + index * 230
  const x0 = path(centre)
  const slope = baseHeight(x0 - 40, centre) - baseHeight(x0 + 40, centre)
  const direction = slope < 0 ? -1 : 1
  const grade = Math.min(.055, .012 + Math.abs(slope) / 90)
  const level = baseHeight(x0, centre) - .18
  const bend = x => centre + 8 * (noise(x * .035, index, 92) - noise(x0 * .035, index, 92))
  const pool = 13 + 7 * hash(index, 0, 89)
  const fall = -12 - 10 * hash(index, 0, 90)
  const v = { index, centre, x0, direction, pool, fall, bend, section(x) {
    const along = (x - x0) * direction
    const pond = Math.exp(-(((along - pool) / 7) ** 2))
    const scallop = .52*(noise(x*.82,index,94)-.5)+.21*(noise(x*2.4,index,95)-.5)
    const width = (1.32 + noise(x * .16, index, 93) + 5.5 * pond + scallop) * sat((65 - Math.abs(along)) / 8)
    const cascade = sat((fall - along) / 1.25)
    const y = level - grade * (Math.min(along, pool - 9) + Math.max(0, along - pool - 9)) + 1.18 * cascade
    return { x, z: bend(x), y, width, pond, along, cascade }
  } }
  // Keep the ford clear. Pack more exposed stones near the lip of the falls.
  v.rocks = []
  for (let i=0;i<58;i++) {
    const along = i<20 ? fall-2.2+hash(index,i,701)*5.8 : hash(index,i,702)*108-54
    const w = v.section(x0+direction*along)
    const bank = i<14 ? (i%2 ? 1 : -1)*(.69+hash(index,i,703)*.43) : hash(index,i,704)*1.94-.97
    const radius = .13+hash(index,i,705)**2*(i<14?.82:.49)
    const z = w.z+w.width*bank
    if (Math.abs(w.x-path(z))<radius+2 || w.pond>.38) continue
    v.rocks.push({along,z,radius,x:w.x,y:w.y})
  }
  if (valleys.size > 24) valleys.clear()
  valleys.set(index, v)
  return v
}

export function shore(x, z) {
  const v = valley(z)
  if (!v || Math.abs(z - v.centre) > 23 || Math.abs(x - v.x0) >= 65) return null
  const cross = v.section(x)
  cross.bank = Math.abs(z - cross.z) - cross.width
  return cross
}

// Both the bed and the water material use this depth, in metres.
export const waterDepth = (pond, margin) => (.27 + .65 * pond) * sat(margin / 1.3)

export function carve(x, z, ground) {
  const water = shore(x, z)
  if (!water || water.bank > 12) return ground
  const distance = Math.max(0, water.bank)
  const blend = sat(distance / 12)
  const depth = waterDepth(water.pond,-water.bank)
  const mud = (.14+.12*noise(x*.8,z*.8,903)) * distance
  const bed = water.y - depth + Math.min(.6, mud+.085*distance*distance)
  const strength = (1 - blend * blend * (3 - 2 * blend)) * sat((65 - Math.abs(water.along)) / 5)
  return ground + (bed - ground) * strength
}

// Potential flow around submerged cylinders. Both the wave coordinates and
// drifting bubbles sample the same current, with slower water in the lee.
export function currentAt(rocks,along,z) {
  let u=1, v=0, wake=0, drift=0
  for (const rock of rocks) {
    const x=along-rock.along, y=z-rock.z, r=rock.radius
    if (Math.abs(x)>6*r || Math.abs(y)>4*r) continue
    const d2=Math.max(r*r,x*x+y*y)
    const strength=r*r/d2
    u -= strength*(x*x-y*y)/d2
    v -= strength*2*x*y/d2
    drift -= strength*y
    if (x>0) wake=Math.max(wake,(1-x/(6*r))*sat(1-Math.abs(y)/(r+x*.27)))
  }
  return {u:Math.max(.05,u)*(1-.65*wake),v,wake,drift}
}

export function brook(scene,renderer,camera,stone) {
  // Water-worn: broad dents and a flattened top, then fine pitting. Corners at one point share a normal, so no facet shows.
  const boulder = new THREE.IcosahedronGeometry(1,6)
  const vertices=boulder.attributes.position
  for(let i=0;i<vertices.count;i++) {
    const x=vertices.getX(i),y=vertices.getY(i),z=vertices.getZ(i)
    const rough=.86+noise(x*1.6+z*.4+3,y*1.7+z*1.1,745)*.3+(noise(x*4.3+z*2,y*4.1-z*1.7,746)-.5)*.1+(noise(x*11+z*5,y*12-z*6,747)-.5)*.022
    const top=y*rough
    vertices.setXYZ(i,x*rough,top>.5?.5+(top-.5)*.45:top,z*rough)
  }
  for(let i=0;i<vertices.count;i++) boulder.attributes.uv.setXY(i,vertices.getX(i)+vertices.getY(i)*.6,vertices.getZ(i)+vertices.getY(i)*.6)
  boulder.computeVertexNormals()
  const shared=new Map(), normals=boulder.attributes.normal, corner=i=>[vertices.getX(i),vertices.getY(i),vertices.getZ(i)].map(v=>Math.round(v*5e3)).join()
  for(let i=0;i<vertices.count;i++) {
    const n=shared.get(corner(i)) ?? shared.set(corner(i),new THREE.Vector3()).get(corner(i))
    n.x+=normals.getX(i); n.y+=normals.getY(i); n.z+=normals.getZ(i)
  }
  for(let i=0;i<vertices.count;i++) { const n=shared.get(corner(i)); n.normalize(); normals.setXYZ(i,n.x,n.y,n.z) }
  boulder.setAttribute('color',new THREE.BufferAttribute(new Float32Array(vertices.count*3).fill(1),3))
  boulder.setAttribute('reach',new THREE.InstancedBufferAttribute(new Float32Array(58).fill(106),1))
  const rocks = new THREE.InstancedMesh(boulder,stone,58)
  rocks.castShadow=rocks.receiveShadow=true
  rocks.frustumCulled=false
  rocks.layers.enable(1)
  scene.add(rocks)
  const pebble = new THREE.Object3D()
  function scatter(v) {
    rocks.count=v.rocks.length
    v.rocks.forEach(({x,y,z,radius:r},i)=>{
      pebble.position.set(x,y-.23*r,z)
      pebble.scale.set(r*1.13,r*(.84+hash(i,v.index,732)*.54),r)
      pebble.rotation.set(.3*hash(i,4),6*hash(i,5),.38*hash(i,6))
      pebble.updateMatrix()
      rocks.setMatrixAt(i,pebble.matrix)
      rocks.setColorAt(i,new THREE.Color(.64,.72,.57).multiplyScalar(.5+hash(i,7)))
    })
    if (rocks.instanceColor) rocks.instanceColor.needsUpdate=true
    rocks.instanceMatrix.needsUpdate=true
  }
  // A small mirrored view of the canopy, updated less often than the ripples.
  const target = new THREE.WebGLRenderTarget(640,360,{samples:4})
  const eye = new THREE.PerspectiveCamera(), direction = new THREE.Vector3()
  eye.layers.set(1)
  eye.userData.mirror=true
  const mirror = {value:target.texture}, project = {value:new THREE.Matrix4()}
  const reflection = {value:0}, drop = {value:0}
  let nextFrame = 0
  function reflect(pos,t,v,winter) {
    const cross = v.section(pos.x)
    reflection.value = (1-winter)*sat(1-(Math.abs(pos.z-cross.z)-cross.width)/18)*sat((63-Math.abs(cross.along))/6)
    if (!reflection.value || t < nextFrame) return
    nextFrame = t+.12
    eye.position.copy(pos)
    eye.position.y = 2*cross.y-pos.y
    camera.getWorldDirection(direction)
    direction.y *= -1
    eye.lookAt(direction.add(eye.position))
    eye.projectionMatrix.copy(camera.projectionMatrix)
    eye.projectionMatrixInverse.copy(camera.projectionMatrixInverse)
    eye.updateMatrixWorld()
    project.value.multiplyMatrices(eye.projectionMatrix,eye.matrixWorldInverse)
    const previous = renderer.getRenderTarget()
    renderer.setRenderTarget(target)
    renderer.render(scene,eye)
    renderer.setRenderTarget(previous)
  }
  const mist = new THREE.BufferGeometry()
  const spray = new THREE.BufferAttribute(new Float32Array(540*3),3)
  mist.setAttribute('position',spray)
  const drops = new THREE.Points(mist,new THREE.PointsMaterial({color:0xd4f8ff,transparent:true,opacity:.42,depthWrite:false,size:.047}))
  drops.frustumCulled=false
  scene.add(drops)
  function splash(v,t,wet) {
    const foot=v.section(v.x0+v.direction*v.fall)
    for(let i=0;i<spray.count;i++) {
      const phase=(hash(i,0,190)+t*(1.35+hash(i,0,191)))%1
      const spread=(hash(i,0,192)-.5)*2
      const rise=(.06+.34*hash(i,0,193)**3)*(1+wet*.5)
      spray.setXYZ(i,foot.x+v.direction*(phase*.96-.09),foot.y+rise*4*phase*(1-phase),foot.z+spread*foot.width*.94)
    }
    spray.needsUpdate=true
  }
  const bubbles = new THREE.BufferGeometry()
  const foam = new THREE.BufferAttribute(new Float32Array(850*3),3)
  bubbles.setAttribute('position',foam)
  const flecks = new THREE.Points(bubbles,new THREE.PointsMaterial({color:0xd6eeef,size:.031,transparent:true,opacity:.54,depthWrite:false}))
  flecks.frustumCulled=false
  scene.add(flecks)
  let previous = 0
  function advect(v,t,wet) {
    const dt=Math.min(.08,t-previous)
    previous=t
    for (let i=0;i<foam.count;i++) {
      const rock=v.rocks[i%v.rocks.length]
      let along=(foam.getX(i)-v.x0)*v.direction,z=foam.getZ(i)
      const age=hash(i,v.index,786)*3.4+t
      if (current!==v || age%3.4<dt || Math.abs(along-rock.along)>6) {
        along=rock.along-rock.radius*1.55
        z=rock.z+rock.radius*(hash(i,Math.floor(age/3.4),787)*2.2-1.1)
      }
      const flow=currentAt(v.rocks,along,z)
      const rate=dt*(.68+.36*wet+hash(i,2,788)*.36)
      const x=v.x0+along*v.direction
      z+=flow.v*rate+v.bend(x+flow.u*rate*v.direction)-v.bend(x)
      along+=rate*flow.u
      const w=v.section(v.x0+along*v.direction)
      const y=Math.abs(z-w.z)<w.width && (w.cascade===0 || w.cascade===1) ? w.y+.044+.026*flow.wake : w.y-2
      foam.setXYZ(i,w.x,y,z)
    }
    foam.needsUpdate=true
  }
  const rows = 650, cols = 28
  const geometry = new THREE.PlaneGeometry(1, 1, cols, rows)
  const flowField = new THREE.BufferAttribute(new Float32Array(geometry.attributes.position.count*3),3)
  geometry.setAttribute('stream',flowField)
  const margin = new THREE.BufferAttribute(new Float32Array(geometry.attributes.position.count),1)
  geometry.setAttribute('margin',margin)
  const bed = new THREE.BufferAttribute(new Float32Array(geometry.attributes.position.count*3),3)
  geometry.setAttribute('bed',bed)
  const water = new THREE.MeshStandardMaterial({
    color: 0x626342, roughness: .42, metalness: 0, transparent: true, opacity: .78,
    side: THREE.DoubleSide, vertexColors: true, envMapIntensity: .46,
  })
  const sip = {value:new THREE.Vector3(0,0,-10)}
  const time = { value: 0 }, ice = { value: 0 }, rain = { value: 0 }
  water.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { time, ice, rain, mirror, project, reflection, drop, sip })
    shader.vertexShader = 'attribute vec3 bed; varying vec3 bottom; attribute float margin; varying float shoreDepth; attribute vec3 stream; varying vec3 motion; varying vec2 river; varying vec4 reflected; uniform mat4 project;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nriver = uv; bottom=bed; shoreDepth=margin; motion=stream; reflected = project * vec4(position,1.);')
    shader.fragmentShader = 'varying vec3 bottom; varying float shoreDepth; varying vec3 motion; varying vec2 river; varying vec4 reflected; uniform sampler2D mirror; uniform vec3 sip; uniform float time, ice, rain, reflection, drop;\n' + shader.fragmentShader.replace('#include <normal_fragment_maps>', `
      vec2 p = vec2(river.x,river.y+motion.x) * vec2(12., 7.);
      // Fine suspended material hangs in slack water and washes off the banks.
      float still = bottom.y;
      float runoff = (1.-smoothstep(.0,1.6,shoreDepth)) * (.25+.65*rain);
      vec2 q = vec2(river.x-time*mix(.24,.024,still),river.y+motion.x);
      float curl = sin(q.x*1.9 + 1.7*sin(q.y*2.1+q.x*.43));
      float streaks = sin(q.y*8.3+curl*2.1+sin(q.x*2.8+q.y));
      float silt = clamp(.15+.47*bottom.z+.34*rain+runoff+.09*curl+.055*streaks+.22*motion.z,0.,1.);
      float depth = 1.-exp(-bottom.x*(2.5+silt*1.9));
      float film = smoothstep(.61,.92,bottom.z+.08*curl+.08*streaks)*still*(1.-smoothstep(.05,1.6,shoreDepth));
      float churn = motion.z*(.5+.5*sin(p.y*4.+sin(p.x-time*4.)+time*2.));
      p.x += motion.y*.85+churn;
      float wave = sin(p.x - time * (4.+rain*1.3) + sin(p.y * 2.)) + .35 * sin(p.y * 3. + time * 1.6 + p.x * 2.);
      vec2 cell = fract(p * .44) - .5;
      float phase = fract(time * 1.6 + dot(floor(p * .44), vec2(.37, .67)));
      float rings = rain * sin((length(cell) - phase) * 42.) * (1. - phase) * (1. - smoothstep(.25, .5, length(cell)));
      float edge=length(river-sip.xy)-(time-sip.z)*.42;
      rings+=sin(edge*90.)*exp(-abs(edge)*15.)*(1.-smoothstep(.0,1.4,time-sip.z));
      float rippleScale = (1.-.58*still)*(1.-.6*film);
      normal = normalize(normal + rippleScale*(1. - ice) * vec3(.056 * wave, .08 * rings + .035 * sin(p.y + wave), .02 * wave));
      vec3 tannin = mix(vec3(.066,.092,.046),vec3(.174,.099,.033),silt);
      vec3 muddy = mix(vec3(.19,.144,.064),tannin*(1.-.39*still),depth);
      diffuseColor.rgb = mix(muddy,vec3(.145,.172,.044),film);
      diffuseColor.rgb += vec3(.045,.043,.026)*smoothstep(1.,1.35,wave)*(1.-still);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.5,.68,.75) + .03 * sin(p.x * .7 + p.y), ice);
    `).replace('#include <opaque_fragment>',`
      // A clear, broken fringe lets the wet gravel show through at the waterline.
      float fringe = shoreDepth + .046*wave + .035*sin(p.y*3.+p.x*1.5);
      float shallows = smoothstep(-.07,.51,fringe);
      diffuseColor.a *= smoothstep(-.1,.19,fringe)*mix(.31+.26*silt,1.,shallows);
      vec2 coord = reflected.xy / max(.001,reflected.w) * .5 + .5;
      float mask = smoothstep(.0,.09,min(min(coord.x,coord.y),min(1.-coord.x,1.-coord.y)));
      vec3 canopy = texture2D(mirror,coord+rippleScale*vec2(.005*wave,.012*sin(p.y+wave)+.018*rings)).rgb;
      float fresnel=pow(1.-abs(dot(normal,normalize(vViewPosition))),3.);
      float gloss=shallows*mask*reflection*(.046+.32*fresnel)*(1.-.64*film);
      outgoingLight=mix(outgoingLight,canopy*vec3(.84,.67,.42),gloss);
      // Suspended particles scatter light even in the shadow of the canopy.
      vec3 scatter=mix(vec3(.12,.116,.048),vec3(.175,.092,.029),silt);
      outgoingLight += scatter*(.25+.23*still+.16*streaks)*depth*(1.-ice)*min(.8,length(irradiance));
      float fall = river.x-drop;
      float vein = river.y*13. + 2.4*sin(river.y*5.6) + .27*wave;
      float flow = fall*14.-time*11.;
      float streak = .45+.21*sin(vein*3.+sin(flow))+.17*sin(vein*7.+flow*.6)+.14*sin(river.y*116.+flow);
      streak *= .78+.42*sin(vein*.83 + flow*.12);
      float white = .65*churn + smoothstep(-1.55,-.94,fall)*(1.-smoothstep(-.05,.14,fall))*(.09+.86*streak);
      white += (1.-smoothstep(.02,.86,abs(fall-.16))) * smoothstep(-.8,.64,wave+streak);
      outgoingLight += vec3(.55,.72,.77) * white * (1.-ice)*min(1.,.04+length(irradiance));
      #include <opaque_fragment>`)
  }
  const mesh = new THREE.Mesh(geometry, water)
  mesh.frustumCulled = false
  mesh.receiveShadow = true
  scene.add(mesh)
  const colors = new THREE.BufferAttribute(new Float32Array(geometry.attributes.position.count * 3), 3)
  geometry.setAttribute('color', colors)
  // Notched pads at the sheltered end of each pool.
  const pads = new THREE.Mesh(new THREE.BufferGeometry(),new THREE.MeshStandardMaterial({side:THREE.DoubleSide,roughness:.53,color:0x63833e}))
  scene.add(pads)
  function plants(v) {
    const vertices=[]
    for (let i=0;i<56;i++) {
      const x=v.x0+v.direction*(v.pool+3+hash(i,v.index,411)*4)
      const w=v.section(x), z=w.z-w.width*(.55+.35*hash(i,v.index,412))
      const r=.065+.12*hash(i,v.index,413), a=hash(i,v.index,414)*6.28
      for(let j=0;j<13;j++) {
        vertices.push(x,w.y+.046,z)
        for (const k of [j,j+1]) vertices.push(x+r*Math.cos(a+k*.46),w.y+.05+.009*Math.sin(k*1.5),z+r*Math.sin(a+k*.46))
      }
    }
    pads.geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3))
    pads.geometry.computeVertexNormals()
    pads.geometry.computeBoundingSphere()
  }
  // Waterlogged leaves collect in loose rafts against the sheltered banks.
  const litter = new THREE.BufferGeometry()
  const count=340
  const fragments = new THREE.BufferAttribute(new Float32Array(count*12*3),3)
  const tones = new THREE.BufferAttribute(new Float32Array(count*12*3),3)
  litter.setAttribute('position',fragments)
  litter.setAttribute('color',tones)
  const leaves = new THREE.Mesh(litter,new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.73}))
  leaves.frustumCulled=false
  leaves.receiveShadow=true
  scene.add(leaves)
  const rafts=[]
  function driftLeaves(v,t,autumn) {
    if (current!==v || !rafts.length || rafts[0].valley!==v.index) {
      rafts.length=0
      for(let i=0;i<count;i++) {
        const cluster=Math.floor(i/10)
        const random=k=>hash(i,v.index,1020+k)
        const centre=hash(cluster,v.index,1015)
        const along=(cluster%3 ? v.pool+(centre-.5)*13 : centre*78-39)+(random(0)-.5)*1.8
        const w=v.section(v.x0+v.direction*along)
        const side=hash(cluster,v.index,1016)<.5 ? -1 : 1
        const edge=.1+random(1)**2*(.76+1.8*w.pond)+w.pond*(cluster%4===1 ? 3.5 : 0)
        const size=.036+.077*random(2)
        rafts.push({valley:v.index,x:w.x,z:w.z+side*(w.width-edge),y:w.y+.034,
          size:Math.abs(along-v.fall)<2 ? 0 : size,angle:random(3)*6.28,phase:random(4)*12})
        const tone=random(5)**.6
        for(let j=0;j<12;j++) {
          const k=j<6 ? 1 : .59
          tones.setXYZ(i*12+j,k*(.074+.35*tone),k*(.047+.11*tone),k*.017)
        }
      }
      tones.needsUpdate=true
    }
    const n=Math.floor(count*(.62+.38*autumn))
    for(let i=0;i<n;i++) {
      const a=rafts[i],phase=t*.53+a.phase,angle=a.angle+.23*Math.sin(phase)
      const dx=Math.cos(angle)*a.size,dz=Math.sin(angle)*a.size
      const x=a.x+.052*Math.sin(phase),z=a.z+.027*Math.cos(phase)
      let j=i*12
      for(const side of [-1,1]) for(const [u,w] of leafShape) {
        fragments.setXYZ(j++,x+dx*u-dz*w*side,a.y+.012*w+.004*Math.sin(phase+u),z+dz*u+dx*w*side)
      }
    }
    litter.setDrawRange(0,n*12)
    fragments.needsUpdate=true
  }
  const leafShape=[[-1,0],[-.29,.41],[1,0],[1,0],[-.29,.41],[.36,.33]]
  let current, lastDrift=-1
  return (pos, t, winter, wet, ripple, autumn=0) => {
    const v = valley(pos.z)
    rocks.visible = Math.abs(pos.z-v.centre)<90
    if (v!==current && Math.abs(pos.z-v.centre)<105) { scatter(v); nextFrame=0 }
    leaves.visible=winter<.65 && Math.abs(pos.z-v.centre)<34
    if (leaves.visible && (current!==v || t-lastDrift>.05)) {
      driftLeaves(v,t,autumn)
      lastDrift=t
    }
    pads.visible = winter<.6 && Math.abs(pos.z-v.centre)<65
    mesh.visible = Math.abs(pos.z - v.centre) < 105
    drops.visible = winter<.7 && Math.hypot(pos.x-v.x0-v.direction*v.fall,pos.z-v.centre)<38
    if (drops.visible) splash(v,t,wet)
    flecks.visible = winter<.65 && v.rocks.length>0 && Math.abs(pos.z-v.centre)<26
    if (flecks.visible && (v!==current || t-previous>=.03)) advect(v,t,wet)
    if (!mesh.visible) return
    if (ripple) sip.value.set((ripple.x-v.x0)*v.direction,ripple.z,ripple.t)
    drop.value = v.fall
    reflect(pos,t,v,winter)
    time.value = t
    ice.value = winter
    rain.value = wet
    water.opacity = .97 + winter * .02
    if (current === v) return
    current = v
    plants(v)
    const { position, uv } = geometry.attributes
    for (let i = 0; i <= rows; i++) {
      const along = i / rows * 130 - 65
      const cross = v.section(v.x0 + along * v.direction)
      const blend = sat((65-Math.abs(along))/5)
      const level = blend===1 ? cross.y : baseHeight(cross.x,cross.z)*(1-blend)+cross.y*blend
      for (let j = 0; j <= cols; j++) {
        const k = i * (cols + 1) + j, offset = (j / cols * 2 - 1) * v.direction
        const z = cross.z+offset*(cross.width+.14)
        const {drift,u,wake} = currentAt(v.rocks,along,z)
        const lip = Math.sin(cross.cascade*Math.PI)*(.24*noise(z*2,v.index,779)-.08)
        position.setXYZ(k, cross.x, level+.018+lip+.036*wake, z)
        const edge=cross.width-Math.abs(z-cross.z)
        margin.setX(k,edge)
        const deposit=.63*noise(cross.x*.63,z*.82,997)+.37*noise(cross.x*2.8,z*3.1,998)
        bed.setXYZ(k,waterDepth(cross.pond,edge),cross.pond,deposit)
        flowField.setXYZ(k,drift,u,wake)
        uv.setXY(k, along, cross.z + offset * cross.width)
        const foam = Math.abs(along - v.fall) < 1.3 ? 2.3 : .75 + .32 * Math.abs(offset)
        colors.setXYZ(k, foam, foam, foam)
      }
    }
    bed.needsUpdate = margin.needsUpdate = flowField.needsUpdate = position.needsUpdate = colors.needsUpdate = uv.needsUpdate = true
    geometry.computeVertexNormals()
  }
}
