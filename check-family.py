from PIL import Image
import io,zxingcpp
import asyncio, os, tempfile, secrets, logging, base64
from pathlib import Path
from aiohttp import web,ClientSession
from aiohomekit.controller.ip.discovery import IpDiscovery
from aiohomekit.controller.ip.controller import IpController
from aiohomekit.characteristic_cache import CharacteristicCacheMemory
from aiohomekit.controller.ip.pairing import IpPairing
from aiohomekit.zeroconf import HomeKitService
logging.disable(logging.CRITICAL)
async def main():
 with tempfile.TemporaryDirectory() as d:
  path=Path(d)
  token=secrets.token_hex(32); (path/'family').mkdir(); (path/'family/access').write_text(token)
  cmds=[]
  async def read(r):return web.json_response({'uptime':10,'muted':False,'mem':{'total':1024}})
  async def send(r):cmds.append(await r.json());return web.json_response({'ok':True})
  app=web.Application();app.router.add_get('/api/stats',read);app.router.add_post('/api/control',send)
  runner=web.AppRunner(app);await runner.setup();await web.UnixSite(runner,str(path/'remote.sock')).start()
  async def start():
   p=await asyncio.create_subprocess_exec('./family-fixture','-test.run=TestFamilyHarness',env={**os.environ,'ALPINE_SIMULATOR':'loopback-only','TESTROOM':d,'TESTBINARY':str(Path('family-test').resolve())},stdout=asyncio.subprocess.PIPE,stderr=asyncio.subprocess.DEVNULL)
   assert b'ready' in await p.stdout.readline()
   return p
  async def api(action,slot=0,label=''):
   async with ClientSession() as s:
    async with s.post('http://127.0.0.1:51908/family',headers={'X-Alpine':token,'Origin':'null'},json={'Action':action,'Slot':slot,'Label':label}) as r:
     assert r.status==200
     return await r.json()
  def ctrl():return IpController(CharacteristicCacheMemory(),None)
  async def connect(i):
   setup=await api('begin')
   assert setup['Slot']==i and base64.b64decode(setup['QR']).startswith(b'\x89PNG')
   code=zxingcpp.read_barcode(Image.open(io.BytesIO(base64.b64decode(setup['QR'])))).text
   assert code.startswith('X-HM://') and len(code)==20
   payload=int(code[7:16],36)
   assert (payload>>31)==31 and ((payload>>27)&15)==2 and (payload&0x7ffffff)==int(setup['Code'].replace('-',''))
   assert code[16:]==(path/('family/p%d/setup'%i)).read_text()
   print("QR decoded with TV category, IP transport, matching setup ID and manual code",flush=True)
   await asyncio.sleep(1.8)
   device=(path/('family/p%d/uuid'%i)).read_text()
   desc=HomeKitService('Living Room LG '+str(i+1),device,'LG',0,1,1,1,31,'1.0','_hap._tcp.local.','127.0.0.1',['127.0.0.1'],51918+i)
   disc=IpDiscovery(ctrl(),desc); finish=await disc.async_start_pairing('tv'); pair=await finish(setup['Code'])
   report=await api('poll',i)
   assert not report['Code'] and report['Slot']==0 and len(report['Devices'])==i+1
   return pair
  async def buttons(p):
   details=await p.list_accessories_and_characteristics()
   def typ(a):return a['type'].split('-')[0].lstrip('0')
   def iid(t):return next(c['iid'] for s in details[0]['services'] for c in s['characteristics'] if typ(c)==t)
   initial=len(cmds)
   for v in [5,5,6,7,4,8,9,11,15,0,1]:
    assert not await p.put_characteristics([(1,iid('E1'),v)])
   for v in [0,1]:assert not await p.put_characteristics([(1,iid('EA'),v)])
   for v in [True,False]:assert not await p.put_characteristics([(1,iid('11A'),v)])
   assert len(cmds)==initial+15
  p=await start()
  try:
   await api('begin');await asyncio.sleep(.5);await api('cancel',1)
   assert not (path/'family/p1').exists();print('cancel passed',flush=True)
   a=await connect(1);await buttons(a);print('first pairing and encrypted writes passed',flush=True)
   b=await connect(2);await buttons(a);await buttons(b);print('second pairing, both working',flush=True)
   assert (await api('rename',2,'Kitchen'))['Devices'][2]['Label']=='Kitchen'
   data=[v.pairing_data.copy() for v in [a,b]]
   for v in (a,b):await v.close()
   p.terminate();await p.wait();p=await start();await asyncio.sleep(2)
   a,b=[IpPairing(ctrl(),v) for v in data]
   await buttons(a);await buttons(b);print('saved identities reconnected after restart',flush=True)
   assert (await api('remove',0))['Message'];await api('remove',1);await buttons(b)
   assert not (path/'family/p1').exists() and (await api('status'))['Devices'][1]['Label']=='Kitchen'
   try: await asyncio.wait_for(asyncio.open_connection('127.0.0.1',51919),2)
   except OSError:pass
   else:raise AssertionError('port still open')
   print('revocation, original protection and other device unaffected, writes',len(cmds),flush=True)
   await b.close()
  finally:
   if p.returncode is None:p.terminate();await p.wait()
   await runner.cleanup()
try:asyncio.run(asyncio.wait_for(main(),60))
except Exception as e:
 import traceback
 print(type(e).__name__,[(Path(i.filename).name,i.lineno) for i in traceback.extract_tb(e.__traceback__)][-9:])
 raise SystemExit(1)
