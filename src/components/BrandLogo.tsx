type BrandLogoSize = 'xs' | 'sm' | 'md' | 'lg';

const SIZE_CLASSES: Record<BrandLogoSize, string> = {
  xs: 'h-6 w-6',
  sm: 'h-9 w-9',
  md: 'h-11 w-11',
  lg: 'h-14 w-14',
};

export function BrandLogo({
  size = 'md',
  className = '',
}: {
  size?: BrandLogoSize;
  className?: string;
}) {
  return (
    <img
      src="./icons/club-logo.png"
      alt="Tennis Weekend club logo"
      className={`${SIZE_CLASSES[size]} shrink-0 rounded-full bg-white object-contain shadow-xs ring-1 ring-slate-200 dark:ring-slate-700 ${className}`}
    />
  );
}
