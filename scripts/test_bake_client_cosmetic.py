"""Small deterministic source-format fixtures, not third-party model copies."""
import unittest
from bake_client_cosmetic import bake, transform, point

class StaticGeometry(unittest.TestCase):
 def model(self,bones):
  return {'model':{'minecraft:geometry':[{'description':{'texture_width':64,'texture_height':64},'bones':bones}]}}
 def test_cape_first_frame(self):
  g=bake({'capeAnimation':{'frameCount':5}})
  self.assertEqual(g['indices'],[0,1,2,0,2,3])
  self.assertEqual(g['uv'],[0,1,1,1,1,.8,0,.8])
 def test_cube_and_per_face_uv(self):
  g=bake(self.model([{'name':'root','cubes':[{'origin':[0,0,0],'size':[16,16,16],'uv':{'north':{'uv':[0,0],'uv_size':[16,16]}}}]}]))
  self.assertEqual(len(g['positions']),12)
  self.assertEqual(g['uv'],[0,1,.25,1,.25,.75,0,.75])
  self.assertEqual(g['positions'][:6],[0,1,0,-1,1,0])
 def test_parent_rotation_around_pivot(self):
  m=transform([0,0,0],[0,0,90])
  v=point(m,[1,0,0])
  self.assertAlmostEqual(v[0],0);self.assertAlmostEqual(v[1],1)
  g=bake(self.model([{'name':'parent','rotation':[0,0,90]},
    {'name':'child','parent':'parent','cubes':[{'origin':[0,0,0],'size':[16,16,16]}]}]))
  self.assertEqual(len(g['positions']),72)
  self.assertAlmostEqual(g['positions'][0],-1)
 def test_cycle_rejected(self):
  with self.assertRaisesRegex(ValueError,'cycle'):
   bake(self.model([{'name':'a','parent':'b'},{'name':'b','parent':'a'}]))
 def test_explicit_quad_mesh(self):
  g=bake(self.model([{'name':'root','meshes':[{'vertices':[[0,0,0],[16,0,0],[0,16,0],[16,16,0]],'faces':[{'vertices':[0,1,2,3],'uv':[[0,0],[16,0],[0,16],[16,16]]}]}]}]))
  self.assertEqual(g['positions'],[0,0,0,-1,0,0,-1,1,0,0,1,0])
  self.assertEqual(g['indices'],[0,1,2,0,2,3])
if __name__=='__main__':unittest.main()
