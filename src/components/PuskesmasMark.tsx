export function PuskesmasMark({ className = 'w-8 h-8' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="36" height="36" rx="8" fill="#0F766E" />
      <path
        d="M15.5 9.5H20.5V15.5H26.5V20.5H20.5V26.5H15.5V20.5H9.5V15.5H15.5V9.5Z"
        fill="#FFFFFF"
      />
      <path
        d="M5 28.5C9.5 25.5 14 27 18 28.5C22 30 26.5 28 31 25.5"
        stroke="#99F6E4"
        strokeWidth="1.75"
        strokeLinecap="round"
        opacity="0.7"
      />
    </svg>
  );
}
