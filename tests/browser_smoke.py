"""Run deterministic browser regression against a static local site. No model calls."""
import contextlib
import functools
import os
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]

class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

@contextlib.contextmanager
def serve():
    handler = functools.partial(QuietHandler, directory=str(ROOT))
    httpd = ThreadingHTTPServer(('127.0.0.1', 0), handler)
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    try:
        yield f'http://127.0.0.1:{httpd.server_port}'
    finally:
        httpd.shutdown()
        httpd.server_close()
        thread.join()

def step(page):
    page.locator('#labStep').click()

def phase(page):
    return page.locator('#phaseTag').inner_text().lower()

def until(page, expected):
    expected = set(expected)
    for _ in range(40):
        if phase(page) in expected:
            return
        step(page)
    raise AssertionError(f'Unable to reach {expected}, saw {phase(page)}')

def reset(page, scenario='normal', budget='6'):
    page.locator('#scenario').select_option(scenario)
    page.locator('#budget').select_option(budget)
    page.locator('#labReset').click()

def begin(context, base):
    page = context.new_page()
    page_errors = []
    external = []
    page.on('pageerror', lambda e: page_errors.append(str(e)))
    def route(request):
        if request.request.url.startswith(base + '/'):
            request.continue_()
        else:
            external.append(request.request.url)
            request.abort()
    page.route('**/*', route)
    page.goto(base + '/agent.html#lab')
    expect(page.locator('#labStep')).to_be_enabled()
    return page, page_errors, external

def check_layout(page):
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'page horizontal overflow'
    assert page.locator('#labStep').is_visible()
    assert page.locator('#themeBtn').is_visible()

def close_check(context, page_errors, external):
    assert not page_errors, page_errors
    assert not external, external
    context.close()

def check_desktop(browser, base):
    context = browser.new_context(viewport={'width': 1440, 'height': 1000}, reduced_motion='reduce')
    page, errors, external = begin(context, base)
    check_layout(page)
    # Actual keyboard activation on native controls.
    page.locator('#labStep').focus()
    page.keyboard.press('Enter')
    assert phase(page) == 'validate'
    step(page)
    step(page)
    assert phase(page) == 'feedback'
    expect(page.locator('#toolCount')).to_have_text('0')
    step(page)
    expect(page.locator('#toolCount')).to_have_text('1')
    until(page, {'approval'})
    expect(page.locator('#labStep')).to_be_disabled()
    expect(page.locator('#labRun')).to_be_disabled()
    expect(page.locator('#writeCount')).to_have_text('0')
    # Actual page reload while approval is pending.
    with page.expect_navigation():
        page.locator('#labReload').click()
    assert phase(page) == 'approval'
    expect(page.locator('#checkpointStatus')).to_contain_text('已从本标签页的检查点恢复')
    expect(page.locator('#approval')).to_be_visible()
    page.locator('#approve').click()
    step(page)
    assert phase(page) == 'feedback'
    expect(page.locator('#writeCount')).to_have_text('1')
    # Simulated restart at the delicate boundary: writing happened, no tool result yet.
    expect(page.locator('#toolCount')).to_have_text('1')
    with page.expect_navigation():
        page.locator('#labReload').click()
    assert phase(page) == 'feedback'
    expect(page.locator('#writeCount')).to_have_text('1')
    expect(page.locator('#toolCount')).to_have_text('1')
    until(page, {'done'})
    expect(page.locator('#writeCount')).to_have_text('1')
    expect(page.locator('#toolCount')).to_have_text('3')
    expect(page.locator('#workspace')).to_contain_text('回滚版本')
    expect(page.locator('#explanation')).to_contain_text('读回核对')
    # Dark/light preference survives reload and doesn't disturb the completed experiment.
    page.locator('#themeBtn').click()
    expect(page.locator('html')).to_have_attribute('data-theme', 'dark')
    page.reload()
    expect(page.locator('html')).to_have_attribute('data-theme', 'dark')
    expect(page.locator('#writeCount')).to_have_text('1')
    page.locator('#themeBtn').click()
    expect(page.locator('html')).to_have_attribute('data-theme', 'light')
    close_check(context, errors, external)

def check_branches(browser, base):
    context = browser.new_context(viewport={'width': 1024, 'height': 768}, reduced_motion='reduce')
    page, errors, external = begin(context, base)

    reset(page, 'invalid')
    step(page)
    step(page)
    assert phase(page) == 'feedback'
    expect(page.locator('#payload')).to_contain_text('schema_error')
    until(page, {'approval'})
    page.locator('#deny').click()
    until(page, {'blocked'})
    expect(page.locator('#workspace')).to_contain_text('尚不存在')
    expect(page.locator('#writeCount')).to_have_text('0')

    reset(page, 'transient')
    until(page, {'approval'})
    expect(page.locator('#callCount')).to_have_text('3 / 6')
    expect(page.locator('#toolCount')).to_have_text('2')
    page.locator('#approve').click()
    until(page, {'done'})
    expect(page.locator('#callCount')).to_have_text('5 / 6')

    reset(page, 'persistent')
    until(page, {'blocked'})
    expect(page.locator('#callCount')).to_have_text('3 / 6')
    expect(page.locator('#toolCount')).to_have_text('2')
    expect(page.locator('#writeCount')).to_have_text('0')

    reset(page, 'normal', '2')
    until(page, {'approval'})
    page.locator('#approve').click()
    until(page, {'budget'})
    expect(page.locator('#callCount')).to_have_text('2 / 2')
    expect(page.locator('#explanation')).to_contain_text('未完成')
    expect(page.locator('#writeCount')).to_have_text('1')

    reset(page, 'ack-lost')
    until(page, {'approval'})
    page.locator('#approve').click()
    step(page)
    expect(page.locator('#payload')).to_contain_text('ack_lost')
    expect(page.locator('#writeCount')).to_have_text('1')
    with page.expect_navigation():
        page.locator('#labReload').click()
    until(page, {'approval'})
    page.locator('#approve').click()
    until(page, {'done'})
    expect(page.locator('#writeCount')).to_have_text('1')
    expect(page.locator('#attemptCount')).to_have_text('尝试 2 次')

    reset(page)
    page.locator('#labRun').click()
    expect(page.locator('#approval')).to_be_visible(timeout=15000)
    expect(page.locator('#labRun')).to_be_disabled()
    expect(page.locator('#writeCount')).to_have_text('0')
    close_check(context, errors, external)

def check_mobile(browser, base):
    context = browser.new_context(
        viewport={'width': 390, 'height': 844}, device_scale_factor=2,
        is_mobile=True, has_touch=True, reduced_motion='reduce'
    )
    page, errors, external = begin(context, base)
    check_layout(page)
    page.locator('#themeBtn').click()
    expect(page.locator('html')).to_have_attribute('data-theme', 'dark')
    # Load all assets first, then switch off networking. The whole task still runs.
    context.set_offline(True)
    until(page, {'approval'})
    check_layout(page)
    page.locator('#approve').tap()
    until(page, {'done'})
    expect(page.locator('#workspace')).to_contain_text('[D2]')
    check_layout(page)
    context.set_offline(False)
    # Original model page, engineering and math navigation are still available.
    for route, old_id in [('index.html', 'ch10'), ('basics.html', 'ch10'), ('math.html', 'symbols')]:
        page.goto(base + '/' + route + '#' + old_id)
        expect(page.locator('#' + old_id)).to_be_attached()
        new_link = page.locator('.pagelinks a[href="agent.html"]')
        expect(new_link).to_be_attached()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), route + ' overflow'
        if route == 'index.html':
            page.locator('#graphRun').click()
            expect(page.locator('#graphLog')).to_contain_text('返回结果', timeout=10000)
            expect(page.locator('#graphState')).to_contain_text('"attempts": 2')
            page.locator('#graphReset').click()
            expect(page.locator('#graphState')).to_contain_text('"attempts": 0')
        new_link.click()
        expect(page.locator('#labReset')).to_be_enabled()
        assert page.url.endswith('/agent.html')
    close_check(context, errors, external)

def check_direct_file(browser):
    context = browser.new_context(viewport={'width': 1100, 'height': 850}, reduced_motion='reduce')
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto((ROOT / 'agent.html').as_uri())
    expect(page.locator('#labStep')).to_be_enabled()
    until(page, {'approval'})
    page.locator('#approve').click()
    until(page, {'done'})
    expect(page.locator('#writeCount')).to_have_text('1')
    assert not errors, errors
    context.close()

def main():
    with serve() as base, sync_playwright() as playwright:
        kwargs = {'headless': True, 'args': ['--no-sandbox']}
        if executable := os.environ.get('CHROMIUM_EXECUTABLE'):
            kwargs['executable_path'] = executable
        browser = playwright.chromium.launch(**kwargs)
        print('Chromium', browser.version, flush=True)
        for check in (check_desktop, check_branches, check_mobile):
            check(browser, base)
            print('PASS', check.__name__, flush=True)
        check_direct_file(browser)
        print('PASS check_direct_file', flush=True)
        browser.close()

if __name__ == '__main__':
    main()
