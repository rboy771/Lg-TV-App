"""Local protocol integration test. Dependencies: aiohomekit and aiohttp."""
import asyncio, os, re, sys, tempfile
from aiohttp import web
from aiohomekit.controller.ip.discovery import IpDiscovery
from aiohomekit.controller.ip.controller import IpController
from aiohomekit.characteristic_cache import CharacteristicCacheMemory
from aiohomekit.zeroconf import HomeKitService

async def test():
    calls = []
    async def stats(req):
        return web.json_response({"uptime":500,"mem":{"total":2048},"muted":False,"volume":27})
    async def control(req):
        cmd = await req.json()
        calls.append((cmd["action"],cmd["value"]))
        return web.json_response({"ok":True})
    app = web.Application()
    app.router.add_get('/api/stats',stats)
    app.router.add_post('/api/control',control)
    runner=web.AppRunner(app)
    await runner.setup()
    await web.TCPSite(runner,'127.0.0.1',18080).start()
    with tempfile.TemporaryDirectory() as state:
        proc=await asyncio.create_subprocess_exec(*sys.argv[1:],'-test.v','-test.run=TestLive',env={**os.environ,'TMPDIR':state,'ROOM_TEST':'1'},stdout=asyncio.subprocess.PIPE,stderr=asyncio.subprocess.STDOUT)
        try:
            while line:=await proc.stdout.readline():
                if line.startswith(b'PAIRTEST '):
                    _,device,pin=line.decode().strip().split()
                    break
                print(line.decode().strip())
            else:
                raise RuntimeError("Test server failed")
            await asyncio.sleep(0.8)
            if proc.returncode is not None: raise RuntimeError("Server exited")
            controller=IpController(CharacteristicCacheMemory(),None)
            desc=HomeKitService('Local Test',device,'LG',0,1,1,1,31,'1.0','_hap._tcp.local.','127.0.0.1',['127.0.0.1'],51919)
            disc=IpDiscovery(controller,desc)
            finish=await disc.async_start_pairing('tv')
            pair=await finish(pin[:3]+'-'+pin[3:5]+'-'+pin[5:])
            print("HomeKit IP pairing OK")
            details=await pair.list_accessories_and_characteristics()
            assert len(details)==1
            services=details[0]['services']
            short=lambda d:d['type'].split('-')[0].lstrip('0')
            tv=next(s for s in services if short(s)=='D8')
            speaker=next(s for s in services if short(s)=='113')
            src=next(s for s in services if short(s)=='D9')
            assert speaker['iid'] in tv['linked'] and src['iid'] in tv['linked']
            def iid(s,t):return next(c['iid'] for c in s['characteristics'] if short(c)==t)
            print("Television, speaker and linked source OK")
            measured=next(c for c in speaker['characteristics'] if c['iid']==1001)
            assert measured['value']==27 and 'pw' not in measured['perms']
            print("Read-only measured volume OK")
            for key in [5,5,6,7,4,8,9,11,15]:
                result=await pair.put_characteristics([(1,iid(tv,'E1'),key)])
                assert not result,result
            for vol in [0,0,1]:
                assert not await pair.put_characteristics([(1,iid(speaker,'EA'),vol)])
            for mute in [True,False]:
                assert not await pair.put_characteristics([(1,iid(speaker,'11A'),mute)])
            print("Received",calls)
            assert calls==[('rcu',k) for k in ['down','down','left','right','up','ok','back']]+[('media','playPause'),('rcu','home'),('volumeStep',1),('volumeStep',1),('volumeStep',-1),('mute',True),('mute',False)]
            print("PASS: 14 encrypted button writes reached mock Glasshouse")
            await pair.close()
        finally:
            if proc.returncode is None:proc.terminate()
            tail=await proc.communicate()
            print(tail[0].decode()[-850:])
            await runner.cleanup()
asyncio.run(asyncio.wait_for(test(),30))
