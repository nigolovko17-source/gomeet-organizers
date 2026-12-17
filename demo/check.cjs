const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { chromium, webkit } = require('playwright');

const origin = new URL(process.argv[2] ?? 'http://127.0.0.1:4988').origin;
const evidence = process.argv[3];
const ticketCode = 'unit-v1:' + 'a'.repeat(32);

async function check(browserType, width) {
  const browser = await browserType.launch();
  try {
    const context = await browser.newContext({
      viewport: { width, height: width < 500 ? 844 : 960 },
      isMobile: width < 500, hasTouch: width < 500, locale: 'ru-RU',
    });
    const failures = [];
    const outbound = [];
    const missing = [];
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin === origin) return route.continue();
      outbound.push(url.href);
      return route.abort();
    });
    context.on('page', opened => {
      opened.on('pageerror', err => failures.push(err.message));
      opened.on('response', response => {
        if (response.status() >= 400) missing.push(response.url());
      });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(25000);
    const button = name => page.getByRole('button', { name, exact: true });
    const words = name => page.locator('#root').getByText(name, { exact: true }).filter({ visible: true });
    const open = async path => {
      const response = await page.goto(origin + path);
      assert.equal(response.status(), 200, path);
    };
    const screenshot = async name => {
      if (evidence) await page.screenshot({ animations:'disabled', path: evidence + '/' + browserType.name() + '-' + width + '-' + name + '.png' });
    };

    await open('/');
    await words('Мои события').waitFor();
    assert.equal(new URL(page.url()).pathname, '/organizer/events');
    await words('Северное сияние').waitFor();
    await page.locator('#root img').first().waitFor();
    await page.waitForFunction(() => Array.from(document.querySelectorAll('#root img')).some(img => img.complete && img.naturalWidth > 0));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    await screenshot('events');
    await button('Демо · учебные данные').click();
    await page.getByRole('dialog').waitFor();
    assert.equal(await page.getByLabel('Код учебного билета').inputValue(), ticketCode);
    await button('Готово').click();
    await page.getByRole('dialog').waitFor({ state: 'hidden' });

    await words('Управлять событием').first().click();
    await words('Моё событие').waitFor();
    await page.getByRole('button', { name: /^Посмотреть афишу/ }).click();
    await words('Музыка и свет в небольшом зале. Начинаем вечером.').waitFor();
    await button('назад').click();
    await button('К моим событиям').click();
    await words('Мои события').waitFor();
    await words('Архив').click();
    await words('Ночной сеанс').waitFor();
    await words('Черновики').click();
    await button('Выбрать сохранённый черновик').click();
    await button('Ночной сеанс').click();
    const title = page.locator('input').filter({ visible: true }).first();
    assert.equal(await title.inputValue(), 'Ночной сеанс');
    await title.fill('Северный зал');
    await button('Закрыть создание').click();
    await page.getByText('Сохранить черновик?', { exact: true }).waitFor();
    await button('Сохранить и выйти').click();
    await words('Мои события').waitFor();
    await words('Черновики').click();
    await button('Выбрать сохранённый черновик').click();
    await button('Северный зал').click();
    assert.equal(await title.inputValue(), 'Северный зал');
    await button('3. Билеты').click();
    await words('Входной').waitFor();
    await words('Балкон').waitFor();
    await screenshot('draft');

    await open('/organizer/summary/');
    await words('Выручка после возвратов').waitFor();
    const tab = name => page.getByRole('tab',{name,exact:true});
    await page.getByText(/370\s*800\s*₽/).first().waitFor();
    await screenshot('summary');
    await page.getByRole('button',{name:/На графике/}).click();
    await page.getByRole('button',{name:/Билеты/}).first().click();
    await words('233').first().waitFor();
    await tab('Аудитория').click();
    await words('Уникальные покупатели').first().waitFor();
    await page.locator('.ring71').waitFor();
    await screenshot('audience');
    await tab('Продвижение').click();
    await words('NIGHT125').waitFor();
    await screenshot('promos');
    await tab('Обзор').click();
    await page.locator('select').first().selectOption({label:'Северное сияние'});
    await page.locator('select').nth(1).selectOption({label:'Всё время'});
    await words('252').first().waitFor();
    await open('/organizer/scan/');
    const count = n=>page.locator('.entryCount b').getByText(String(n),{exact:true}).waitFor();
    await count(178);
    await screenshot('scan');
    await button('Журнал').click();
    await page.locator('.entryRow').first().waitFor();
    await screenshot('journal');
    await button('Показать более ранние отметки').click();
    await page.locator('.entryRow').nth(50).waitFor();
    await button('Сканер').click();
    await button('Ввести код вручную').click();
    await page.getByRole('textbox', { name: 'код билета' }).fill(ticketCode);
    await button('Проверить билет').click();
    await button('Пропустить 1').click();
    await page.getByRole('heading',{name:'Проход подтверждён'}).waitFor();
    await screenshot('entry');
    await button('К журналу входа').click();
    await count(179);
    await button('Сканер').click();
    await button('Ввести код вручную').click();
    await page.getByRole('textbox',{name:'код билета'}).fill(ticketCode);
    await button('Проверить билет').click();
    await page.getByRole('heading',{name:'Повторный проход'}).waitFor();
    await open('/organizer/scan/');
    await count(178);

    const otherTab = await context.newPage();
    await otherTab.goto(origin + '/OrgSummary/');
    await otherTab.getByText('Выручка после возвратов', { exact: true }).waitFor();
    assert.equal(new URL(otherTab.url()).pathname, '/organizer/summary');
    await otherTab.close();
    await button('Проверить билет').waitFor();
    await open('/profile/?demo_version=organizer-review-touchups-20261020');
    await words('Мои события').waitFor();
    assert.equal(new URL(page.url()).pathname, '/organizer/events');
    await words('Черновики').click();
    await button('Выбрать сохранённый черновик').click();
    await button('Ночной сеанс').waitFor();
    assert.deepEqual(outbound, [], 'demo must never contact an external service');
    assert.deepEqual(missing, [], 'every requested static resource must load');
    assert.deepEqual(failures, [], 'uncaught browser errors');
    return { browser: browserType.name(), width, status: 'passed' };
  } catch(error) {
    for(const context of browser.contexts()) for(const p of context.pages()) console.error((await p.locator('body').innerText()).slice(0,850));
    throw error;
  } finally {
    await browser.close();
  }
}

(async () => {
  const results = [];
  for (const [browser, width] of [[chromium, 390], [webkit, 320], [chromium, 1440]]) {
    results.push(await check(browser, width));
  }
  const bytes = JSON.stringify({ origin, results }, null, 2) + '\n';
  if (evidence) await fs.writeFile(evidence + '/browser.json', bytes);
  console.log(bytes);
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
