import { describe, expect, it } from 'vitest';
import { computeFloatingMenuPosition } from '../floatingMenuPosition';

describe('computeFloatingMenuPosition', () => {
  const mobileViewport = { width: 390, height: 844 };

  it('opens downward below trigger when there is enough space above BottomNav', () => {
    const pos = computeFloatingMenuPosition({
      triggerRect: {
        top: 200,
        bottom: 232,
        left: 334,
        right: 366,
        width: 32,
        height: 32,
      },
      menuSize: { width: 188, height: 170 },
      viewport: mobileViewport,
      align: 'right',
      bottomInset: 64,
    });

    expect(pos.placement).toBe('bottom');
    expect(pos.top).toBe(238); // 232 + 6 gap
    expect(pos.left).toBe(178); // 366 - 188
    expect(pos.isTriggerVisible).toBe(true);
    expect(pos.top + 170).toBeLessThanOrEqual(844 - 64 - 8);
  });

  it('flips upward when 4th player row is near the bottom of mobile screen above BottomNav', () => {
    // 4th player row sitting near bottom: trigger at y=710..742, BottomNav takes 64px (top=780)
    const pos = computeFloatingMenuPosition({
      triggerRect: {
        top: 710,
        bottom: 742,
        left: 334,
        right: 366,
        width: 32,
        height: 32,
      },
      menuSize: { width: 188, height: 176 },
      viewport: mobileViewport,
      align: 'right',
      bottomInset: 64,
    });

    expect(pos.placement).toBe('top');
    expect(pos.top).toBe(710 - 6 - 176); // 528, cleanly above trigger
    expect(pos.top + 176).toBeLessThan(710);
    expect(pos.left).toBe(178);
    expect(pos.isTriggerVisible).toBe(true);
  });

  it('flips upward and constrains maxHeight on a short landscape viewport when neither side fits fully', () => {
    const landscapeViewport = { width: 844, height: 360 };
    const pos = computeFloatingMenuPosition({
      triggerRect: {
        top: 230,
        bottom: 262,
        left: 780,
        right: 812,
        width: 32,
        height: 32,
      },
      menuSize: { width: 200, height: 240 },
      viewport: landscapeViewport,
      align: 'right',
      bottomInset: 64,
    });

    // Safe region: top=8, bottom=288. spaceBelow=20, spaceAbove=216
    expect(pos.placement).toBe('top');
    expect(pos.maxHeight).toBe(216);
    expect(pos.top).toBe(8);
    expect(pos.top + pos.maxHeight).toBeLessThanOrEqual(230 - 6);
  });

  it('falls back to full safe viewport height when cramped on both sides', () => {
    const tinyViewport = { width: 320, height: 260 };
    const pos = computeFloatingMenuPosition({
      triggerRect: {
        top: 100,
        bottom: 132,
        left: 270,
        right: 302,
        width: 32,
        height: 32,
      },
      menuSize: { width: 188, height: 200 },
      viewport: tinyViewport,
      align: 'right',
      bottomInset: 56,
    });

    // Safe region: top=8, bottom=196 (totalSafeHeight=188). spaceAbove=86, spaceBelow=58
    expect(pos.placement).toBe('top');
    expect(pos.maxHeight).toBe(188);
    expect(pos.top).toBe(8);
    expect(pos.top + Math.min(200, pos.maxHeight)).toBeLessThanOrEqual(196);
  });

  it('clamps left coordinate within viewport edges for left and right alignment', () => {
    // Right-aligned near left edge would otherwise go negative
    const leftClamped = computeFloatingMenuPosition({
      triggerRect: {
        top: 100,
        bottom: 132,
        left: 12,
        right: 44,
        width: 32,
        height: 32,
      },
      menuSize: { width: 200, height: 120 },
      viewport: mobileViewport,
      align: 'right',
    });
    expect(leftClamped.left).toBe(8);

    // Left-aligned near right edge would otherwise overflow right edge
    const rightClamped = computeFloatingMenuPosition({
      triggerRect: {
        top: 100,
        bottom: 132,
        left: 320,
        right: 352,
        width: 32,
        height: 32,
      },
      menuSize: { width: 200, height: 120 },
      viewport: mobileViewport,
      align: 'left',
    });
    expect(rightClamped.left).toBe(390 - 200 - 8);
  });

  it('marks trigger as not visible once scrolled past safe top or below BottomNav', () => {
    const scrolledAbove = computeFloatingMenuPosition({
      triggerRect: {
        top: -40,
        bottom: -8,
        left: 334,
        right: 366,
        width: 32,
        height: 32,
      },
      menuSize: { width: 188, height: 160 },
      viewport: mobileViewport,
      bottomInset: 64,
    });
    expect(scrolledAbove.isTriggerVisible).toBe(false);

    const scrolledBelowNav = computeFloatingMenuPosition({
      triggerRect: {
        top: 780,
        bottom: 812,
        left: 334,
        right: 366,
        width: 32,
        height: 32,
      },
      menuSize: { width: 188, height: 160 },
      viewport: mobileViewport,
      bottomInset: 64,
    });
    expect(scrolledBelowNav.isTriggerVisible).toBe(false);
  });
});
