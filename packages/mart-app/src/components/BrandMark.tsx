/** Compact CNP Mart mark for sidebar / login. */
export function BrandMark({ size = 36 }: { size?: number }): JSX.Element {
  return (
    <svg
      className="mart-brand-mark"
      width={size}
      height={size}
      viewBox="0 0 128 128"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id="cnpBrandBg" x1="18" y1="10" x2="110" y2="118" gradientUnits="userSpaceOnUse">
          <stop stopColor="#1a3328" />
          <stop offset="1" stopColor="#132019" />
        </linearGradient>
      </defs>
      <rect width="128" height="128" rx="28" fill="url(#cnpBrandBg)" />
      <path
        d="M34 78c8-18 18-28 30-28s22 10 30 28"
        fill="none"
        stroke="#c48a2a"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <path
        d="M64 42c-2 10 4 18 12 22-10 1-18-6-20-16-1-5 1-10 4-14-1 4-1 8 4 8z"
        fill="#d7a84a"
      />
      <text
        x="64"
        y="72"
        textAnchor="middle"
        fontFamily="Segoe UI, Arial, sans-serif"
        fontSize="34"
        fontWeight="750"
        fill="#f4f7f5"
        letterSpacing="1.5"
      >
        CNP
      </text>
      <text
        x="64"
        y="94"
        textAnchor="middle"
        fontFamily="Segoe UI, Arial, sans-serif"
        fontSize="14"
        fontWeight="650"
        fill="#9bc4ae"
        letterSpacing="3.5"
      >
        MART
      </text>
    </svg>
  );
}
