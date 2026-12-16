# 사회자 1 + 학생 N명으로 한 판을 끝까지 돌리며 스크린샷과 콘솔 오류를 모은다.
import sys, asyncio
from playwright.async_api import async_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8787'
N = int(sys.argv[2]) if len(sys.argv) > 2 else 16
OUT = '/tmp/shots'
errors = []

async def main():
    import os; os.makedirs(OUT, exist_ok=True)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        hctx = await b.new_context(viewport={'width': 1366, 'height': 768})
        host = await hctx.new_page()
        host.on('console', lambda m: m.type == 'error' and errors.append('host: ' + m.text))
        host.on('pageerror', lambda e: errors.append('host: ' + str(e)))
        await host.goto(BASE + '/host.html')
        await host.wait_for_selector('.code')
        code = (await host.inner_text('.code')).strip()

        kids = []
        for i in range(N):
            c = await b.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True)
            pg = await c.new_page()
            pg.on('pageerror', lambda e, i=i: errors.append(f'kid{i}: {e}'))
            pg.on('console', lambda m, i=i: m.type == 'error' and errors.append(f'kid{i}: {m.text}'))
            await pg.goto(f'{BASE}/?room={code}')
            if i == 0: await pg.screenshot(path=f'{OUT}/kid-join.png')
            await pg.fill('#name', f'학생{i+1:02d}')
            await pg.click('button[type=submit]')
            kids.append(pg)
        await asyncio.sleep(0.6)
        await host.screenshot(path=f'{OUT}/host-lobby.png')

        await host.click('[data-cmd=start]'); await asyncio.sleep(0.4)
        await kids[0].screenshot(path=f'{OUT}/kid-roles.png')
        # 카드 누르고 있기
        box = await kids[0].locator('#card').bounding_box()
        await kids[0].mouse.move(box['x'] + 20, box['y'] + 20); await kids[0].mouse.down()
        await asyncio.sleep(0.2); await kids[0].screenshot(path=f'{OUT}/kid-reveal.png')
        await kids[0].mouse.up(); await asyncio.sleep(0.2)
        assert not await kids[0].locator('#reveal.on').count(), 'reveal stayed open'

        rnd = 0
        while rnd < 12:
            rnd += 1
            phase = await host.evaluate('v.phase')
            if phase in ('roles', 'result'):
                await host.click('[data-cmd=night]'); await asyncio.sleep(0.4)
                if rnd == 1: await host.screenshot(path=f'{OUT}/host-night.png')
                if rnd == 1:
                    teams = [await pg.evaluate("v.me.team") for pg in kids]
                    mafia = [pg for pg, t in zip(kids, teams) if t == 'mafia']
                    cit = next(pg for pg, t in zip(kids, teams) if t != 'mafia')
                    for i, pg in enumerate(mafia[:2]):
                        await pg.click('#openChat'); await pg.fill('#chatText', f'마피아{i} 작전 메시지'); await pg.click('#chatForm button')
                        await asyncio.sleep(0.2)
                    await asyncio.sleep(0.3)
                    await mafia[0].screenshot(path=f'{OUT}/kid-mafia-chat.png')
                    got = await mafia[0].evaluate("v.chat.map(m=>m.text)")
                    assert any('마피아1' in t for t in got), got
                    await cit.click('#openChat'); await cit.fill('#chatText', '3번 수상함'); await cit.click('#chatForm button'); await asyncio.sleep(0.3)
                    await cit.screenshot(path=f'{OUT}/kid-memo.png')
                    assert '마피아' not in str(await cit.evaluate("JSON.stringify(v.chat)")), 'leak'
                    for pg in mafia[:2] + [cit]: await pg.click('#chatClose')
                for k, pg in enumerate(kids):
                    if await pg.locator('#go').count() == 0: continue
                    groups = pg.locator('.task')
                    for gi in range(await groups.count()):
                        g = groups.nth(gi)
                        btns = g.locator('.names button:not(.skip)')
                        n = await btns.count()
                        if n: await btns.nth((k + gi + rnd) % n).click()
                        else: await g.locator('.skip').click()
                    if k == 1 and rnd == 1: await pg.screenshot(path=f'{OUT}/kid-night.png')
                    await pg.click('#go')
                await asyncio.sleep(0.3)
                await host.click('[data-cmd=morning]'); await asyncio.sleep(0.4)
            phase = await host.evaluate('v.phase')
            if phase == 'day':
                await host.click('[data-cmd=timer]'); await asyncio.sleep(0.4)
                if rnd == 1: await host.screenshot(path=f'{OUT}/host-day.png')
                if rnd == 1:
                    g = kids[4]
                    await g.click('#openGuide'); await asyncio.sleep(0.2)
                    await g.screenshot(path=f'{OUT}/kid-guide.png')
                    assert await g.locator('#guide dt').count() == N, 'guide count'
                    await g.click('#guideClose'); await asyncio.sleep(0.1)
                    await g.click('#openGuide'); await asyncio.sleep(0.1)
                    assert await g.locator('#guide dt').count() == N, 'guide reopen empty'
                    await g.click('#guideClose')
                await host.click('[data-cmd=vote]'); await asyncio.sleep(0.4)
                # 다수가 같은 사람(살아있는 첫 사람)에게 투표
                for k, pg in enumerate(kids):
                    if await pg.locator('#vote').count() == 0: continue
                    btns = pg.locator('[data-vote]:not(.skip)')
                    await btns.nth(0 if k % 3 else min(1, await btns.count() - 1)).click()
                    if k == 2 and rnd == 1: await pg.screenshot(path=f'{OUT}/kid-vote.png')
                    await pg.click('#vote')
                await asyncio.sleep(0.3)
                await host.click('[data-cmd=close]'); await asyncio.sleep(0.4)
                if rnd == 1: await host.screenshot(path=f'{OUT}/host-result.png')
            phase = await host.evaluate('v.phase')
            if phase == 'detective':
                await host.screenshot(path=f'{OUT}/host-detective.png')
                for pg in kids:
                    if await pg.locator('#guessGo').count():
                        await pg.screenshot(path=f'{OUT}/kid-guess.png')
                        await pg.locator('[data-guess]').nth(0).click()
                        await pg.click('#guessGo')
                await asyncio.sleep(0.4)
            if await host.evaluate('v.phase') == 'ended': break
        await asyncio.sleep(0.3)
        print('rounds', rnd, 'phase', await host.evaluate('v.phase'), 'winner', await host.evaluate('v.winner'))
        await host.screenshot(path=f'{OUT}/host-ended.png')
        await kids[3].screenshot(path=f'{OUT}/kid-ended.png')
        # 탈락자 화면
        for pg in kids:
            if await pg.evaluate('v.me && !v.me.alive') : pass
        await b.close()
    print('errors:', errors or 'none')

asyncio.run(main())
