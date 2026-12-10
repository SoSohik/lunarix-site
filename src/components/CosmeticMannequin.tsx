import type { CSSProperties } from 'react'

const U = 6
type Rect = [number, number, number, number]
// Standard Minecraft base-layer cuboid UV: front, back, right, left, top, bottom.
function boxUV(x: number, y: number, w: number, h: number, d: number): Rect[] {
  return [[x+d,y+d,w,h], [x+2*d+w,y+d,w,h], [x,y+d,d,h], [x+d+w,y+d,d,h], [x+d,y,w,d], [x+d+w,y,w,d]]
}
function Cube({ x, y, z = 0, w, h, d, uv, texture, texHeight = 64 }: {
  x: number; y: number; z?: number; w: number; h: number; d: number; uv: Rect[]; texture: string; texHeight?: number
}) {
  const transforms = [
    `translateZ(${d*U/2}px)`, `rotateY(180deg) translateZ(${d*U/2}px)`,
    `rotateY(-90deg) translateZ(${w*U/2}px)`, `rotateY(90deg) translateZ(${w*U/2}px)`,
    `rotateX(90deg) translateZ(${h*U/2}px)`, `rotateX(-90deg) translateZ(${h*U/2}px)`,
  ]
  return <div className="cos-cube" style={{ left: x*U, top: y*U, width: w*U, height: h*U, transform: `translateZ(${z*U}px)` }}>
    {uv.map(([a,b,c,e], i) => <div key={i} className={`cos-face cos-face--${i}`} style={{
      width: c*U, height: e*U, marginLeft: -c*U/2, marginTop: -e*U/2,
      backgroundImage: `url("${texture}")`, backgroundSize: `${64*U}px ${texHeight*U}px`,
      backgroundPosition: `${-a*U}px ${-b*U}px`, transform: transforms[i],
    } as CSSProperties} />)}
  </div>
}
export function CosmeticMannequin({ skin, cape, slim, yaw, zoom }: { skin: string; cape: string | null; slim: boolean; yaw: number; zoom: number }) {
  const arm = slim ? 3 : 4
  return <div className="cos-model" aria-hidden="true" style={{ transform: `scale(${zoom}) rotateX(-8deg) rotateY(${yaw}deg)` }}>
    <Cube x={4} y={0} w={8} h={8} d={8} uv={boxUV(0,0,8,8,8)} texture={skin} />
    <Cube x={4} y={8} w={8} h={12} d={4} uv={boxUV(16,16,8,12,4)} texture={skin} />
    <Cube x={4-arm} y={8} w={arm} h={12} d={4} uv={boxUV(40,16,arm,12,4)} texture={skin} />
    <Cube x={12} y={8} w={arm} h={12} d={4} uv={boxUV(32,48,arm,12,4)} texture={skin} />
    <Cube x={4} y={20} w={4} h={12} d={4} uv={boxUV(0,16,4,12,4)} texture={skin} />
    <Cube x={8} y={20} w={4} h={12} d={4} uv={boxUV(16,48,4,12,4)} texture={skin} />
    {cape && <Cube x={3} y={8} z={-3} w={10} h={16} d={1} uv={boxUV(0,0,10,16,1)} texture={cape} texHeight={32} />}
  </div>
}
