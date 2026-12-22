export interface MenuRect {
  top: number;
  bottom: number;
  left: number;
  right: number;
  width: number;
  height: number;
}

export interface MenuSize {
  width: number;
  height: number;
}

export interface ViewportSize {
  width: number;
  height: number;
}

export type FloatingMenuAlign = 'left' | 'right';
export type FloatingMenuPlacement = 'bottom' | 'top';

export interface ComputeFloatingMenuPositionInput {
  triggerRect: MenuRect;
  menuSize: MenuSize;
  viewport: ViewportSize;
  align?: FloatingMenuAlign;
  gap?: number;
  edgePadding?: number;
  topInset?: number;
  bottomInset?: number;
}

export interface FloatingMenuPosition {
  top: number;
  left: number;
  maxHeight: number;
  placement: FloatingMenuPlacement;
  isTriggerVisible: boolean;
}

const DEFAULT_GAP = 6;
const DEFAULT_EDGE_PADDING = 8;
const MIN_PREFERRED_SIDE_HEIGHT = 120;
const MIN_MENU_HEIGHT = 80;

/**
 * Computes fixed viewport coordinates for a portaled floating menu so it:
 * - opens downward by default when there is enough space above bottom obstacles,
 * - flips upward when near the bottom of the screen (e.g. above BottomNav),
 * - clamps inside horizontal/vertical safe viewport edges with a maxHeight scroll fallback.
 */
export function computeFloatingMenuPosition({
  triggerRect,
  menuSize,
  viewport,
  align = 'right',
  gap = DEFAULT_GAP,
  edgePadding = DEFAULT_EDGE_PADDING,
  topInset = 0,
  bottomInset = 0,
}: ComputeFloatingMenuPositionInput): FloatingMenuPosition {
  const safeTop = topInset + edgePadding;
  const safeBottom = Math.max(safeTop, viewport.height - bottomInset - edgePadding);
  const totalSafeHeight = Math.max(0, safeBottom - safeTop);

  const isTriggerVisible =
    triggerRect.bottom > safeTop &&
    triggerRect.top < safeBottom &&
    triggerRect.right > 0 &&
    triggerRect.left < viewport.width;

  const spaceBelow = safeBottom - triggerRect.bottom - gap;
  const spaceAbove = triggerRect.top - safeTop - gap;

  let placement: FloatingMenuPlacement;
  if (menuSize.height <= spaceBelow) {
    placement = 'bottom';
  } else if (menuSize.height <= spaceAbove || spaceAbove > spaceBelow) {
    placement = 'top';
  } else {
    placement = 'bottom';
  }

  const availableSideSpace = placement === 'bottom' ? spaceBelow : spaceAbove;

  let maxHeight: number;
  if (availableSideSpace >= menuSize.height) {
    maxHeight = Math.max(MIN_MENU_HEIGHT, Math.floor(availableSideSpace));
  } else if (availableSideSpace >= MIN_PREFERRED_SIDE_HEIGHT) {
    maxHeight = Math.floor(availableSideSpace);
  } else {
    maxHeight = Math.max(MIN_MENU_HEIGHT, Math.floor(totalSafeHeight));
  }

  const effectiveHeight = Math.min(menuSize.height, maxHeight);
  const rawTop =
    placement === 'bottom'
      ? triggerRect.bottom + gap
      : triggerRect.top - gap - effectiveHeight;

  const maxTop = Math.max(safeTop, safeBottom - effectiveHeight);
  const top = Math.round(Math.min(Math.max(rawTop, safeTop), maxTop));

  const rawLeft =
    align === 'right'
      ? triggerRect.right - menuSize.width
      : triggerRect.left;
  const maxLeft = Math.max(edgePadding, viewport.width - menuSize.width - edgePadding);
  const left = Math.round(Math.min(Math.max(rawLeft, edgePadding), maxLeft));

  return {
    top,
    left,
    maxHeight,
    placement,
    isTriggerVisible,
  };
}

/**
 * Measures the active viewport and fixed bottom navigation obstacle in browser environments.
 */
export function getFloatingViewportMetrics(): {
  viewport: ViewportSize;
  topInset: number;
  bottomInset: number;
} {
  const visualViewport = window.visualViewport;
  const viewportWidth = window.innerWidth;
  const viewportHeight = visualViewport
    ? Math.min(window.innerHeight, visualViewport.offsetTop + visualViewport.height)
    : window.innerHeight;
  const topInset = visualViewport ? Math.max(0, visualViewport.offsetTop) : 0;

  let bottomInset = 0;
  const bottomNav = document.querySelector<HTMLElement>(
    'nav[aria-label="Primary navigation"]'
  );
  if (bottomNav) {
    const navRect = bottomNav.getBoundingClientRect();
    if (navRect.height > 0 && navRect.top < viewportHeight) {
      bottomInset = Math.max(0, viewportHeight - navRect.top);
    }
  }

  return {
    viewport: { width: viewportWidth, height: viewportHeight },
    topInset,
    bottomInset,
  };
}

/**
 * Measures an element's natural unclipped height (accounting for borders) even if maxHeight is active.
 */
export function measureMenuSize(menuEl: HTMLElement): MenuSize {
  const rect = menuEl.getBoundingClientRect();
  const computed = window.getComputedStyle(menuEl);
  const verticalBorder =
    (parseFloat(computed.borderTopWidth) || 0) +
    (parseFloat(computed.borderBottomWidth) || 0);

  return {
    width: rect.width,
    height: Math.max(rect.height, menuEl.scrollHeight + verticalBorder),
  };
}
