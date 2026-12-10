"""Offline pinned-client static geometry baker (Python 3, standard library only).
Usage: python scripts/bake_client_cosmetic.py model.json output.json
Read docs/COSMETICS_CLIENT_ASSETS.md before importing additional assets.
"""
import json, math, sys
from pathlib import Path
def identity(): return [[int(i==j) for j in range(4)] for i in range(4)]
def mul(a,b): return [[sum(a[i][k]*b[k][j] for k in range(4)) for j in range(4)] for i in range(4)]
def translate(v):
 a=identity()
 for i in range(3):a[i][3]=v[i]
 return a
def transform(pivot,rotation):
 p=[-pivot[0]/16,pivot[1]/16,pivot[2]/16]
 a=identity()
 for axis,deg in [(2,rotation[2]),(1,-rotation[1]),(0,-rotation[0])]:
  r=identity();x,y=[v for v in range(3) if v!=axis];c=math.cos(math.radians(deg));s=math.sin(math.radians(deg))
  # Right-handed X/Y/Z rotation, same Rz*Ry*Rx order as client.
  r[x][x]=r[y][y]=c;r[x][y]=(-s if axis!=1 else s);r[y][x]=(s if axis!=1 else -s)
  a=mul(a,r)
 return mul(mul(translate(p),a),translate([-x for x in p]))
def point(m,v):return [sum(m[i][j]*(v+[1])[j] for j in range(4)) for i in range(3)]
def bake(d):
 if not d.get('model'):
  frames=max(1,d.get('capeAnimation',{}).get('frameCount',1))
  return {'positions':[-.31,.575,0,.31,.575,0,.31,-.575,0,-.31,-.575,0],
          'uv':[0,1,1,1,1,1-1/frames,0,1-1/frames],'indices':[0,1,2,0,2,3]}
 g=d['model']['minecraft:geometry'][0];desc=g.get('description',{});tw=desc.get('texture_width',64);th=desc.get('texture_height',64)
 bones={b['name']:b for b in g.get('bones',[])};poses={};positions=[];uvs=[];indices=[]
 def pose(name,seen=None):
  if name in poses:return poses[name]
  seen=set() if seen is None else seen
  if name in seen:raise ValueError('bone cycle')
  seen.add(name);b=bones[name];parent=pose(b['parent'],seen) if b.get('parent') in bones else identity()
  poses[name]=mul(parent,transform(b.get('pivot',[0,0,0]),b.get('rotation',[0,0,0])));return poses[name]
 def quad(vertices,tex,m):
  start=len(positions)//3
  for v in vertices:positions.extend(point(m,v))
  for u,v in tex:uvs.extend([u/tw,1-v/th])
  indices.extend([start,start+1,start+2,start,start+2,start+3])
 for name,b in bones.items():
  bm=pose(name)
  for cube in b.get('cubes',[]):
   origin=cube.get('origin',[0,0,0]);size=cube.get('size',[1,1,1]);inflate=cube.get('inflate',0)
   x,y,z=[origin[i]-inflate for i in range(3)];sx,sy,sz=[size[i]+2*inflate for i in range(3)]
   x0,x1=-(x+sx)/16,-x/16;y0,y1=y/16,(y+sy)/16;z0,z1=z/16,(z+sz)/16
   if cube.get('mirror'):x0,x1=x1,x0
   m=mul(bm,transform(cube.get('pivot',[0,0,0]),cube.get('rotation',[0,0,0])))
   faces={
    'north':[[x1,y1,z0],[x0,y1,z0],[x0,y0,z0],[x1,y0,z0]],
    'south':[[x0,y1,z1],[x1,y1,z1],[x1,y0,z1],[x0,y0,z1]],
    'east':[[x1,y1,z1],[x1,y1,z0],[x1,y0,z0],[x1,y0,z1]],
    'west':[[x0,y1,z0],[x0,y1,z1],[x0,y0,z1],[x0,y0,z0]],
    'up':[[x0,y1,z0],[x0,y1,z1],[x1,y1,z1],[x1,y1,z0]],
    'down':[[x1,y0,z0],[x1,y0,z1],[x0,y0,z1],[x0,y0,z0]],
   }
   uv=cube.get('uv',[0,0])
   if isinstance(uv,list):
    u,v=uv[:2];w,h,depth=size
    rects={'north':[u+depth,v+depth,w,h],'south':[u+2*depth+w,v+depth,w,h],
     'east':[u+depth+w,v+depth,depth,h],'west':[u,v+depth,depth,h],
     'up':[u+depth,v,w,depth],'down':[u+depth+w,v+depth,w,-depth]}
   else:rects={f:[*r.get('uv',[0,0]),*r.get('uv_size',[0,0])] for f,r in uv.items() if f in faces}
   for f,(u,v,du,dv) in rects.items():
    if cube.get('mirror'):u+=du;du=-du
    if f in ['up','down']:tex=[[u,v],[u,v+dv],[u+du,v+dv],[u+du,v]]
    else:tex=[[u,v],[u+du,v],[u+du,v+dv],[u,v+dv]]
    quad(faces[f],tex,m)
  for mesh in b.get('meshes',[]):
   m=mul(bm,transform(mesh.get('pivot',[0,0,0]),mesh.get('rotation',[0,0,0])))
   for f in mesh.get('faces',[]):
    if len(f.get('vertices',[]))!=4 or len(f.get('uv',[]))!=4:raise ValueError('unsupported mesh face')
    order=[0,1,3,2]
    verts=[mesh['vertices'][f['vertices'][i]] for i in order]
    quad([[-v[0]/16,v[1]/16,v[2]/16] for v in verts],[f['uv'][i] for i in order],m)
 return {'positions':[round(x,7) for x in positions],'uv':[round(x,7) for x in uvs],'indices':indices}

if __name__ == '__main__':
 model=json.loads(Path(sys.argv[1]).read_text())
 Path(sys.argv[2]).write_text(json.dumps(bake(model),separators=(',',':')))
