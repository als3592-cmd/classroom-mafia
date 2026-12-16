# 검토에서 나온 학생 화면 문제 재현: 지난 방 세션이 새 QR을 덮어씀 / 새 기록 배지 계산
import sys, asyncio
from playwright.async_api import async_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8787'
fails = []

async def host_room(b):
    c = await b.new_context(); pg = await c.new_page()
    await pg.goto(BASE + '/host.html'); await pg.wait_for_selector('.code')
    return pg, (await pg.inner_text('.code')).strip()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        hostA, a = await host_room(b)
        hostB, bcode = await host_room(b)
        kid = await (await b.new_context(viewport={'width': 390, 'height': 844})).new_page()
        await kid.goto(f'{BASE}/?room={a}')
        await kid.fill('#name', '철수'); await kid.click('button[type=submit]')
        await asyncio.sleep(0.4)
        # 다음 수업: 새 QR(방 B)로 들어옴
        await kid.goto(f'{BASE}/?room={bcode}')
        await asyncio.sleep(0.5)
        code = await kid.evaluate('window.v ? v.code : (document.querySelector("#room")||{}).value')
        if code != bcode: fails.append(f'새 QR 방({bcode}) 대신 {code}에 붙음')

        # 새 기록 배지: 지난 게임의 읽은 수가 남아 있어도 새 게임에서 0부터 센다
        await kid.evaluate("localStorage.setItem('mafia.seen', '6')")
        await kid.goto(f'{BASE}/?room={bcode}'); await asyncio.sleep(0.3)
        if await kid.locator('#name').count():
            await kid.fill('#name', '철수'); await kid.click('button[type=submit]')
        for i in range(5):
            c = await (await b.new_context()).new_page()
            await c.goto(f'{BASE}/?room={bcode}'); await c.fill('#name', f'n{i}'); await c.click('button[type=submit]')
        await asyncio.sleep(0.5)
        await hostB.click('[data-cmd=start]'); await asyncio.sleep(0.5)
        seen = await kid.evaluate('seenMsgs'); n = await kid.evaluate('v.msgs.length')
        if seen > n: fails.append(f'읽은 수 {seen}가 기록 수 {n}보다 큼 → 새 기록 배지가 안 뜸')

        # 대기실에서 다른 방으로 나가는 버튼
        await kid.goto(f'{BASE}/?room={a}'); await asyncio.sleep(0.4)
        await b.close()
    print('FAIL' if fails else 'PASS', fails)

asyncio.run(main())
