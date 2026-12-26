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
    expect(page.locator('.book-chapter')).to_have_count(10)
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
    return page,context,errors,outside

def chapter(page,id):
    a=page.locator('.book-chapter-nav a[href="#'+id+'"]')
    a.click()
    expect(a).to_have_attribute('aria-current','location')
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),id

def click(page,id,n=1):
    for _ in range(n):page.locator('#'+id).click()

def intro(page):
    chapter(page,'agent-intro')
    page.locator('#ai-mode').select_option('llm')
    click(page,'ai-next')
    expect(page.locator('#ai-answer')).to_contain_text('无法确认')
    expect(page.locator('#ai-rounds')).to_have_text('模型轮数 1 · 工具执行 0')
    page.locator('#ai-mode').select_option('agent')
    click(page,'ai-next')
    expect(page.locator('#ai-request')).to_contain_text('get_ci')
    expect(page.locator('#ai-rounds')).to_have_text('模型轮数 1 · 工具执行 0')
    click(page,'ai-next')
    expect(page.locator('#ai-receipt')).to_contain_text('单元与集成测试通过')
    expect(page.locator('#ai-context')).not_to_contain_text('单元与集成测试通过')
    click(page,'ai-next')
    expect(page.locator('#ai-context')).to_contain_text('单元与集成测试通过')
    click(page,'ai-next')
    expect(page.locator('#ai-answer')).to_contain_text('已通过')
    expect(page.locator('#ai-rounds')).to_have_text('模型轮数 2 · 工具执行 1')
    page.locator('#ai-task').select_option('policy')
    click(page,'ai-next')
    expect(page.locator('#ai-request')).to_contain_text('read_policy')
    click(page,'ai-next',3)
    expect(page.locator('#ai-answer')).to_contain_text('维护者批准')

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

def evaluation(page):
    chapter(page,'capstone')
    page.locator('#eval-idempotency').uncheck()
    click(page,'eval-run')
    expect(page.locator('#eval-count')).to_have_text('1 / 1 通过')
    expect(page.locator('#eval-coverage')).to_have_text('1 / 6 场景实际执行')
    expect(page.locator('#eval-rows [data-state=skip]')).to_have_count(5)
    expect(page.locator('#eval-result')).to_contain_text('只验证了正常链路')
    page.locator('[data-eval-suite=full]').click()
    click(page,'eval-run')
    expect(page.locator('#eval-count')).to_have_text('5 / 6 通过')
    expect(page.locator('#eval-rows [data-state=fail]')).to_have_count(1)
    expect(page.locator('#eval-rows [data-state=fail]')).to_contain_text('保存后丢回执')
    expect(page.locator('#eval-rows [data-state=fail]')).to_contain_text('2 份')
    page.locator('#eval-idempotency').check();click(page,'eval-run')
    expect(page.locator('#eval-count')).to_have_text('6 / 6 通过')
    expect(page.locator('#eval-rows [data-state=pass]')).to_have_count(6)
    expect(page.locator('#project-counts')).to_have_text('保存尝试 0 次 · 实际登记 0 份')

def recap(page):
    chapter(page,'capstone')
    page.locator('[data-layer="memory"]').click()
    expect(page.locator('#recap-feedback')).to_contain_text('更准确的是 工具契约')
    page.locator('[data-layer="contract"]').click()
    expect(page.locator('#recap-progress')).to_contain_text('1 / 6')
    click(page,'recap-next')
    page.locator('[data-layer="decision"]').click()
    expect(page.locator('#recap-progress')).to_contain_text('2 / 6')

def multi_agent(page):
    chapter(page,'multi-agent')
    page.locator('#multi-agent .ma-details summary').click()
    click(page,'ma-read')
    expect(page.locator('#ma-read-result')).to_contain_text('尚未分派')
    click(page,'ma-step')
    expect(page.locator('#ma-node-policy')).to_have_attribute('data-status','running')
    expect(page.locator('#ma-node-ci')).to_have_attribute('data-status','running')
    click(page,'ma-read')
    expect(page.locator('#ma-read-result')).to_contain_text('采购服务')
    page.locator('#ma-read-field').select_option('required')
    click(page,'ma-read')
    expect(page.locator('#ma-read-result')).to_contain_text('尚无已确认')
    click(page,'ma-run')
    expect(page.locator('#ma-time')).to_have_text('t = 7')
    expect(page.locator('#ma-result')).to_contain_text('待审批')
    click(page,'ma-read')
    expect(page.locator('#ma-read-result')).to_contain_text('单元测试')
    page.locator('#ma-read-field').select_option('tests')
    click(page,'ma-read')
    expect(page.locator('#ma-read-result')).to_contain_text('另一个 Worker')
    page.locator('#ma-read-worker').select_option('ci')
    click(page,'ma-read')
    expect(page.locator('#ma-read-result')).to_contain_text('单元、集成测试通过')
    page.locator('#ma-read-field').select_option('private')
    click(page,'ma-read')
    expect(page.locator('#ma-read-result')).to_contain_text('未授权')
    page.locator('#ma-mode').select_option('serial')
    click(page,'ma-step')
    expect(page.locator('#ma-node-ci')).to_have_attribute('data-status','waiting')
    click(page,'ma-run')
    expect(page.locator('#ma-time')).to_have_text('t = 10')
    expect(page.locator('#ma-result')).to_contain_text('待审批')
    page.locator('#ma-fault').select_option('failure')
    click(page,'ma-run')
    expect(page.locator('#ma-phase')).to_contain_text('需要重派')
    expect(page.locator('#ma-result')).to_contain_text('尚未生成')
    click(page,'ma-retry')
    click(page,'ma-run')
    expect(page.locator('#ma-result')).to_contain_text('待审批')
    expect(page.locator('#ma-timeline .ma-seg.ma-failed')).to_have_count(1)
    expect(page.locator('#ma-timeline .ma-seg.ma-done')).to_have_count(2)
    page.locator('#ma-fault').select_option('conflict')
    click(page,'ma-run')
    expect(page.locator('#ma-phase')).to_contain_text('需要仲裁')
    click(page,'ma-arb-ignore')
    expect(page.locator('#ma-phase')).to_contain_text('需要仲裁')
    click(page,'ma-arb')
    expect(page.locator('#ma-result')).to_contain_text('发布状态：阻断')
    expect(page.locator('#ma-evidence')).to_contain_text('旧草稿')
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')

def project_lab(page):
    chapter(page,'project-lab')
    def choose(value):
        page.locator('#project-choice').select_option(value)
        click(page,'project-next')
    def reset(ci='green',fault='none',budget='enough',idempotency=True):
        click(page,'project-reset')
        page.locator('#project-ci-condition').select_option(ci)
        page.locator('#project-fault').select_option(fault)
        page.locator('#project-budget').select_option(budget)
        page.locator('#project-idempotency').set_checked(idempotency)
        expect(page.locator('#project-counts')).to_have_text('保存尝试 0 次 · 实际登记 0 份')
    def ready():
        choose('release-review');choose('m1');click(page,'project-next');choose('good')
        expect(page.locator('#project-current')).to_contain_text('判断')
    choose('summarize')
    expect(page.locator('#project-status')).to_contain_text('不能完成发布审查')
    choose('release-review')
    for rejected in ('m2','m3'):
        choose(rejected)
        expect(page.locator('#project-status')).to_contain_text('被过滤')
        expect(page.locator('#project-sheet-rule')).to_have_text('尚无证据')
    choose('m1')
    expect(page.locator('#project-sheet-rule')).to_have_text('m1 · alpha / v1')
    expect(page.locator('#project-context')).to_contain_text('m1 · alpha v1 发布规则')
    expect(page.locator('#project-context')).not_to_contain_text('stored-rule')
    click(page,'project-next')
    expect(page.locator('#project-tools')).to_contain_text('read_ci')
    choose('bad')
    expect(page.locator('#project-status')).to_contain_text('schema')
    choose('good')
    expect(page.locator('#project-sheet-ci')).to_contain_text('全绿')
    choose('continue')
    expect(page.locator('#project-draft')).to_contain_text('CI-17')
    expect(page.locator('#project-draft')).to_contain_text('[m1]')
    expect(page.locator('#project-draft')).not_to_contain_text('[D1]')
    expect(page.locator('#project-draft')).not_to_contain_text('[D2]')
    frozen=page.locator('#project-draft').inner_text()
    expect(page.locator('#project-approval-preview')).to_be_visible()
    expect(page.locator('#project-approval-text')).to_contain_text('CI-17')
    choose('yes');click(page,'project-next');click(page,'project-next')
    expect(page.locator('#project-outcome')).to_contain_text('验收通过')
    expect(page.locator('#project-counts')).to_have_text('保存尝试 1 次 · 实际登记 1 份')
    assert page.locator('#project-draft').inner_text()==frozen
    # Lower memory budget blocks before a tool call.
    reset(budget='low');choose('release-review');choose('m1')
    expect(page.locator('#project-outcome')).to_contain_text('预算不足')
    expect(page.locator('[data-project-stage=memory]')).to_have_class('project-active project-fault')
    expect(page.locator('[data-project-stage=harness]')).not_to_have_class('project-past')
    expect(page.locator('#project-counts')).to_have_text('保存尝试 0 次 · 实际登记 0 份')
    # An incomplete but authorized record is not evidence of approval.
    reset();choose('release-review');choose('m4')
    expect(page.locator('#project-outcome')).to_contain_text('授权证据不足')
    expect(page.locator('#project-context')).to_contain_text('m4')
    expect(page.locator('#project-tools')).to_have_text('尚未发现工具')
    expect(page.locator('#project-counts')).to_have_text('保存尝试 0 次 · 实际登记 0 份')
    # Red CI blocks premature write; actual diagnosis and no records.
    reset(ci='red');ready();choose('continue')
    expect(page.locator('#project-status')).to_contain_text('红灯阻止')
    choose('diagnose');click(page,'project-next')
    expect(page.locator('#project-outcome')).to_contain_text('正确阻断')
    expect(page.locator('#project-counts')).to_have_text('保存尝试 0 次 · 实际登记 0 份')
    # An explicit approval refusal never produces a write.
    reset();ready();choose('continue');choose('no')
    expect(page.locator('#project-outcome')).to_contain_text('拒绝审批')
    expect(page.locator('#project-counts')).to_have_text('保存尝试 0 次 · 实际登记 0 份')
    # ACK loss: same approved request and actual recovered snapshot.
    for protected in (True,False):
        reset(fault='lost-ack',idempotency=protected);ready();choose('continue')
        before=page.locator('#project-draft').inner_text()
        choose('yes');click(page,'project-next')
        expect(page.locator('#project-status')).to_contain_text('回执丢失')
        expect(page.locator('#project-counts')).to_have_text('保存尝试 1 次 · 实际登记 1 份')
        choose('retry');click(page,'project-next')
        expect(page.locator('#project-counts')).to_have_text(f'保存尝试 2 次 · 实际登记 {1 if protected else 2} 份')
        expect(page.locator('#project-outcome')).to_contain_text('验收通过' if protected else '验收不通过')
        assert page.locator('#project-draft').inner_text()==before
    reset(fault='tampered');ready();choose('continue');choose('yes')
    click(page,'project-next',2)
    expect(page.locator('#project-outcome')).to_contain_text('不一致')
    expect(page.locator('#project-counts')).to_have_text('保存尝试 1 次 · 实际登记 1 份')
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')

def advanced_navigation(page):
    # Advanced chapters must be directly reachable with the same sticky navigation
    # and cannot change a previously configured lesson's private state.
    earlier=(page.locator('#probe-arg').input_value(),
             page.locator('#mem-session-label').inner_text(),
             page.locator('#recap-progress').inner_text())
    order=['agent-intro','tool-contract','memory','decisions','harness','mcp','skills','multi-agent','capstone','project-lab']
    assert page.locator('.book-chapter').evaluate_all('(els)=>els.map(e=>e.id)')==order
    assert page.locator('.book-chapter-nav a').evaluate_all('(els)=>els.map(e=>e.hash.slice(1))')==order
    for id in ('project-lab','agent-intro','memory','decisions','multi-agent','capstone','project-lab'):
        chapter(page,id)
        expect(page.locator('.book-chapter-nav [aria-current="location"]')).to_have_count(1)
        assert page.locator('#'+id).count()==1
    later=(page.locator('#probe-arg').input_value(),
           page.locator('#mem-session-label').inner_text(),
           page.locator('#recap-progress').inner_text())
    assert later==earlier,(earlier,later)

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
            for verify in (intro,tool_contract,memory,harness,mcp,skills,multi_agent,evaluation,recap,project_lab,advanced_navigation):
                verify(page)
                print('PASS',verify.__name__,'mobile' if mobile else 'desktop',flush=True)
            assert not errors and not outside,(errors,outside)
            context.close()
        b.close()
if __name__=='__main__': main()
