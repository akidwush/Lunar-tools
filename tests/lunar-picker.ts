import { expect, type Locator } from '@playwright/test';

export async function openLunarPicker(trigger: Locator) {
  await trigger.click();
  const list = trigger.page().locator('.lunar-picker[open]').getByRole('listbox');
  await expect(list).toBeVisible();
  return list;
}

export async function chooseLunarOption(trigger: Locator, option: string | { label: string }) {
  const list = await openLunarPicker(trigger);
  const item = typeof option === 'string'
    ? list.locator('[role=option][data-value=' + JSON.stringify(option) + ']')
    : list.getByRole('option', { name: option.label, exact: true });
  await item.click();
  await expect(list).toBeHidden();
}

export async function lunarOptionLabels(trigger: Locator) {
  const list = await openLunarPicker(trigger);
  const labels = await list.getByRole('option').allTextContents();
  await list.press('Escape');
  await expect(list).toBeHidden();
  return labels;
}
