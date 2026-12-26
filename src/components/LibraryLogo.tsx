export function LibraryLogo({ size = 56 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <circle cx="32" cy="32" r="30" fill="#ffffff" stroke="#c8a951" strokeWidth="2.5" />
      <circle cx="32" cy="32" r="25" fill="#123266" stroke="#c8a951" strokeWidth="1" />
      {/* Open book */}
      <path
        d="M17 24C21.5 22 27 22.5 32 25.5C37 22.5 42.5 22 47 24V41C42.5 39 37 39.5 32 42.5C27 39.5 21.5 39 17 41V24Z"
        fill="#f7f4eb"
        stroke="#c8a951"
        strokeWidth="1.5"
      />
      <line x1="32" y1="25.5" x2="32" y2="42.5" stroke="#123266" strokeWidth="1.5" />
      <line x1="20" y1="28.5" x2="29" y2="29.5" stroke="#7d90ad" strokeWidth="1" />
      <line x1="20" y1="32.5" x2="29" y2="33.5" stroke="#7d90ad" strokeWidth="1" />
      <line x1="35" y1="29.5" x2="44" y2="28.5" stroke="#7d90ad" strokeWidth="1" />
      <line x1="35" y1="33.5" x2="44" y2="32.5" stroke="#7d90ad" strokeWidth="1" />
      {/* Torch / flame */}
      <path d="M32 11C34.2 14 35 16.5 33.8 18.8C32.8 20.4 31.2 20.4 30.2 18.8C29 16.5 29.8 14 32 11Z" fill="#e0bd58" />
      <text
        x="32"
        y="51"
        textAnchor="middle"
        fill="#e0bd58"
        fontSize="5.8"
        fontFamily="Georgia, serif"
        fontWeight="bold"
        letterSpacing="0.8"
      >
        EST. 1898
      </text>
    </svg>
  );
}
