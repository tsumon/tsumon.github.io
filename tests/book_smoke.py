"""Real browser checks for each separate mechanism in the complete Agent volume."""
import os
from playwright.sync_api import sync_playwright, expect
from browser_smoke import serve

def start(browser,base,mobile=False):
    context=browser.new_context(
        viewport={'width':390,'height':844} if mobile else {'width':1440,'height':900},
        device_scale_factor=1,is_mobile=mobile,has_touch=mobile,reduced_motion='reduce')
    page=context.new_page();page.set_default_timeout(12000);errors=[];outside=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    def route(req):
        if req.request.url.startswith(base+'/'):req.continue_()
        else:outside.append(req.request.url);req.abort()
    page.route('**/*',route)
    page.goto(base+'/agent.html')
    expect(page.locator('.book-chapter')).to_have_count(7)
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
    return page,context,errors,outside

def chapter(page,id):
    a=page.locator('.book-chapter-nav a[href="#'+id+'"]')
    a.click()
    expect(a).to_have_attribute('aria-current','location')
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),id

def click(page,id,n=1):
    for _ in range(n):page.locator('#'+id).click()

def tool_contract(page):
    chapter(page,'tool-contract')
    click(page,'probe-step')
    expect(page.locator('#probe-status')).to_contain_text('校验通过')
    click(page,'probe-step')
    expect(page.locator('#probe-receipt')).to_contain_text('D1')
    expect(page.locator('#probe-receipt')).to_contain_text('D2')
    expect(page.locator('#probe-returned')).to_have_text('0 条')
    click(page,'probe-step')
    expect(page.locator('#probe-returned')).to_have_text('1 条')
    page.locator('#probe-type').select_option('number')
    click(page,'probe-step')
    expect(page.locator('#probe-receipt')).to_contain_text('schema_error')
    expect(page.locator('#probe-status')).to_contain_text('没有运行工具')
    click(page,'probe-step')
    expect(page.locator('#probe-returned')).to_have_text('1 条')
    click(page,'probe-bad-path')
    click(page,'probe-step')
    expect(page.locator('#probe-receipt')).to_contain_text('path_denied')
    page.locator('#probe-tool').select_option('search_docs')
    page.locator('#probe-arg').fill('贡献')
    click(page,'probe-step',2)
    expect(page.locator('#probe-receipt')).to_contain_text('D3')
    expect(page.locator('#probe-receipt')).not_to_contain_text('D1')

def harness(page):
    chapter(page,'harness')
    click(page,'harness-advance')
    expect(page.locator('#harness-approve')).to_be_visible()
    click(page,'harness-approve')
    expect(page.locator('#harness-effects')).to_have_text('1')
    expect(page.locator('#harness-status')).to_contain_text('回执丢失')
    click(page,'harness-resume')
    expect(page.locator('#harness-restored')).to_contain_text('未新增任何执行')
    expect(page.locator('#harness-effects')).to_have_text('1')
    click(page,'harness-advance')
    expect(page.locator('#harness-approve')).to_be_visible()
    click(page,'harness-approve')
    expect(page.locator('#harness-status')).to_contain_text('幂等记录命中')
    click(page,'harness-advance')
    expect(page.locator('#harness-compare-on')).to_have_text('2 次尝试 / 1 份交付')
    page.locator('#harness-idempotency').uncheck()
    click(page,'harness-reset')
    click(page,'harness-advance');click(page,'harness-approve');click(page,'harness-advance');click(page,'harness-approve');click(page,'harness-advance')
    expect(page.locator('#harness-compare-off')).to_have_text('2 次尝试 / 2 份交付')
    page.locator('#harness-budget').focus();page.keyboard.press('Home')
    click(page,'harness-reset');click(page,'harness-advance');click(page,'harness-approve');click(page,'harness-advance')
    expect(page.locator('#harness-status')).to_contain_text('预算耗尽')
    click(page,'harness-reset');click(page,'harness-advance');click(page,'harness-deny');click(page,'harness-advance')
    expect(page.locator('#harness-effects')).to_have_text('0')

def memory(page):
    chapter(page,'memory')
    expect(page.locator('#mem-answer')).to_contain_text('批准人无法确认')
    page.locator('label:has(input[name="mem-strategy"][value="summary"])').click()
    expect(page.locator('#mem-answer')).to_contain_text('由维护者批准')
    page.locator('label:has(input[name="mem-strategy"][value="retrieve"])').click()
    click(page,'mem-new')
    expect(page.locator('#mem-session-label')).to_contain_text('新会话')
    expect(page.locator('#mem-answer')).to_contain_text('由维护者批准')
    click(page,'mem-store-toggle')
    expect(page.locator('#mem-answer')).to_contain_text('批准人无法确认')
    click(page,'mem-restore')
    expect(page.locator('#mem-session-label')).to_contain_text('历史已恢复')
    page.locator('#mem-budget').focus();page.keyboard.press('End')
    pairs=page.locator('#mem-total').inner_text().split('/')
    assert int(pairs[0])<=int(pairs[1]) and int(pairs[1])==220
    page.locator('#mem-budget').focus();page.keyboard.press('Home')
    pairs=page.locator('#mem-total').inner_text().split('/')
    assert int(pairs[0])<=int(pairs[1]) and int(pairs[1])==55

def mcp(page):
    chapter(page,'mcp')
    def until_done():
        for _ in range(18):
            if page.locator('#mcp-step').is_disabled(): return
            click(page,'mcp-step')
        raise AssertionError('MCP did not stop')
    page.locator('#mcp-scenario').select_option('read');until_done()
    expect(page.locator('#mcp-output')).to_contain_text('v1 发布规则')
    expect(page.locator('#mcp-count')).to_contain_text('调用 1')
    expect(page.locator('#mcp-trace')).to_contain_text('notifications/initialized')
    expect(page.locator('#mcp-trace')).to_contain_text('tools/call')
    page.locator('#mcp-scenario').select_option('invalid');until_done()
    expect(page.locator('#mcp-output')).to_contain_text('query 必须是字符串')
    expect(page.locator('#mcp-count')).to_contain_text('调用 0')
    page.locator('#mcp-scenario').select_option('write');until_done()
    expect(page.locator('#mcp-deny')).to_be_visible();click(page,'mcp-deny')
    expect(page.locator('#mcp-count')).to_contain_text('写入 0')
    page.locator('#mcp-scenario').select_option('collision');until_done()
    expect(page.locator('#mcp-choice')).to_be_visible()
    page.locator('#mcp-server').select_option('repo');until_done()
    expect(page.locator('#mcp-output')).to_contain_text('release.yml')
    expect(page.locator('#mcp-count')).to_contain_text('连接 2')

def skills(page):
    chapter(page,'skills')
    expect(page.locator('#skill-current')).to_have_text('81')
    page.locator('[data-skill-id="release"]').click()
    expect(page.locator('#skill-current')).to_have_text('81')
    click(page,'skill-activate')
    expect(page.locator('#skill-current')).to_have_text('199')
    page.locator('[data-resource-focus="release-rules"]').click()
    expect(page.locator('#skill-current')).to_have_text('281')
    click(page,'skill-write')
    expect(page.locator('#skill-writes')).to_have_text('0')
    expect(page.locator('#skill-result')).to_contain_text('拒绝写入')
    page.locator('#skill-write-allow').check()
    click(page,'skill-write')
    expect(page.locator('#skill-writes')).to_have_text('1')
    page.locator('[data-skill-task="1"]').click()
    expect(page.locator('#skill-current')).to_have_text('81')
    expect(page.locator('#skill-write-allow')).not_to_be_checked()

def recap(page):
    chapter(page,'capstone')
    page.locator('[data-layer="memory"]').click()
    expect(page.locator('#recap-feedback')).to_contain_text('更准确的是 工具契约')
    page.locator('[data-layer="contract"]').click()
    expect(page.locator('#recap-progress')).to_contain_text('1 / 6')
    click(page,'recap-next')
    page.locator('[data-layer="decision"]').click()
    expect(page.locator('#recap-progress')).to_contain_text('2 / 6')

def main():
    with serve() as base,sync_playwright() as p:
        kwargs={'headless':True,'args':['--no-sandbox']}
        if exe:=os.environ.get('CHROMIUM_EXECUTABLE'):kwargs['executable_path']=exe
        b=p.chromium.launch(**kwargs)
        for mobile in (False,True):
            page,context,errors,outside=start(b,base,mobile)
            if mobile:
                page.locator('#themeBtn').click()
                expect(page.locator('html')).to_have_attribute('data-theme','dark')
                context.set_offline(True)
            for verify in (tool_contract,harness,memory,mcp,skills,recap):
                verify(page)
                print('PASS',verify.__name__,'mobile' if mobile else 'desktop',flush=True)
            assert not errors and not outside,(errors,outside)
            context.close()
        b.close()
if __name__=='__main__': main()
