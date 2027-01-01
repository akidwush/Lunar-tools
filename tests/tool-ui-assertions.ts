import { expect, type Locator } from '@playwright/test';

export async function expectToolSurface(workspace: Locator, name: string) {
  await expect(workspace.locator('select:visible, input[type=color]:visible, input[type=datetime-local]:visible, video[controls]:visible, audio[controls]:visible'), name).toHaveCount(0);
  const issues = await workspace.evaluate(root => {
    const fills = new Set(['circle', 'panel', 'text', 'divider'].map(token => {
      const probe = document.createElement('span');
      probe.style.color = `var(--launch-${token})`;
      root.appendChild(probe);
      const color = getComputedStyle(probe).color;
      probe.remove();
      return color;
    }));

    const controls = 'button,a[href],input:not([type=hidden]),select,textarea,summary,.tool-file';
    const artwork = 'svg,canvas,iframe,video,.motion-point,.smart-cutout-stage span';
    const issues: string[] = [];
    for (const element of root.querySelectorAll('*')) {
      if (element.closest(artwork) || element.hasAttribute('data-lunar-color-swatch')) continue;
      const bounds = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      if (bounds.width === 0 || bounds.height === 0 || style.visibility !== 'visible' || style.opacity === '0') continue;

      const label = element.getAttribute('aria-label') ?? element.getAttribute('class') ?? '';
      const description = `${element.tagName} ${label}`;
      if ([style.borderTopWidth, style.borderRightWidth, style.borderBottomWidth, style.borderLeftWidth]
        .some(width => parseFloat(width) > 0)) issues.push(`${description}: visible border`);
      if (style.boxShadow !== 'none') issues.push(`${description}: box shadow`);
      if (/linear-gradient|radial-gradient/.test(style.backgroundImage)) issues.push(`${description}: decorative gradient`);
      const purple = [style.color, style.backgroundColor].some(color => {
        const channels = color.match(/^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)$/);
        if (!channels || channels[4] === '0') return false;
        const [, red, green, blue] = channels;
        return Number(red) - Number(green) >= 10 && Number(blue) - Number(green) >= 17;
      });
      if (purple) issues.push(`${description}: purple UI color`);

      if (!element.matches(controls) || element.matches('[data-no-interaction-motion]')) continue;
      if (!element.matches('input[type=range]') && !fills.has(style.backgroundColor)) {
        issues.push(`${description}: fill not from dashboard (${style.backgroundColor})`);
      }
      if (bounds.width < 43.9 || bounds.height < 43.9) issues.push(`${description}: smaller than 44 × 44`);
      if (element.matches('input[type=file]')) issues.push(`${description}: browser file button is visible`);
    }
    return issues;
  });
  expect(issues, name).toEqual([]);
}
