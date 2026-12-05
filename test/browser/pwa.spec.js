import { expect, test } from '@playwright/test';

test.use({ viewport:{ width:320, height:720 }, isMobile:true, hasTouch:true });

test('mobile learner can navigate, open a record and reconnect to the live app', async ({ page, context }) => {
  await page.goto('/');
  const home = page.getByRole('heading', { name:/手術予約の現場から.*Ontology を学ぶ/ });
  const nav = page.getByRole('navigation', { name:'主要ナビゲーション' });
  const reflows = () => expect.poll(() => page.evaluate(() =>
    document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(home).toBeVisible();
  await reflows();
  await page.getByRole('link', { name:'導入前の現場を見る' }).tap();
  await expect(page.getByRole('heading', { name:'導入前の現場', exact:true })).toBeVisible();
  await nav.getByRole('button', { name:'メニュー' }).tap();
  await page.getByRole('dialog', { name:'メニュー' }).getByRole('link', { name:/分断されたデータ/ }).tap();
  const sources = page.getByRole('combobox', { name:'元データを選ぶ' });
  await expect(page.getByRole('dialog', { name:'メニュー' })).toBeHidden();
  await expect(page.getByRole('main')).toBeFocused();
  await sources.focus();
  await sources.selectOption('preop');
  await expect(page.getByRole('heading', { name:'Pre-op assessment', exact:true })).toBeVisible();
  await expect(sources).toBeFocused();
  await nav.getByRole('link', { name:'構築', exact:true }).tap();
  const step = page.getByRole('combobox', { name:'構築手順を選ぶ' });
  await expect(step).toHaveValue('0');
  await step.selectOption('1');
  await expect(page).toHaveURL(/model-guide\/build-2$/);
  await reflows();

  await nav.getByRole('link', { name:'業務', exact:true }).tap();
  const tasks = page.getByRole('combobox', { name:'業務を選ぶ' });
  await tasks.selectOption('diary');
  await expect(page.getByRole('table', { name:'午前・午後別の7日間の手術枠' })).toBeVisible();
  await reflows();
  await tasks.selectOption('sessions');
  await page.getByRole('button', { name:'リストID L-001', exact:true }).tap();
  const detail = page.getByRole('complementary', { name:'業務詳細' });
  await expect(detail).toBeFocused();
  await expect(detail.getByRole('heading', { name:/L-001/ })).toBeInViewport();
  await detail.getByRole('button', { name:'一覧に戻る' }).tap();
  await expect(page.getByRole('heading', { name:'手術セッション', exact:true })).toBeInViewport();
  await reflows();

  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name:'インターネット接続を確認してください' })).toBeVisible();
  await context.setOffline(false);
  await page.getByRole('button', { name:'再読み込み' }).tap();
  await expect(page).toHaveURL(/#operations\/sessions\/L-001$/);
  await expect(page.getByRole('heading', { name:'Inpatient Care Coordination' })).toBeVisible();
});
