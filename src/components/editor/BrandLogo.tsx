export function BrandLogo({ className = "h-9 w-9" }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient id="brandBgGrad" x1="2" y1="2" x2="30" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1b2430" />
          <stop offset="100%" stopColor="#0d1117" />
        </linearGradient>
        <linearGradient id="brandBorderGrad" x1="2" y1="2" x2="30" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#4ade80" />
          <stop offset="55%" stopColor="#22c55e" />
          <stop offset="100%" stopColor="#2dd4bf" />
        </linearGradient>
        <linearGradient id="brandTopGrass" x1="7" y1="7" x2="23" y2="16" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#86ef5c" />
          <stop offset="100%" stopColor="#4fc232" />
        </linearGradient>
      </defs>

      <rect
        x="1.25"
        y="1.25"
        width="29.5"
        height="29.5"
        rx="7"
        fill="url(#brandBgGrad)"
        stroke="url(#brandBorderGrad)"
        strokeWidth="1.5"
      />

      <circle cx="15" cy="17" r="9.5" fill="#22c55e" fillOpacity="0.12" />

      <polygon points="5.5,12 15,17.2 15,27.2 5.5,22" fill="#8b5a3c" />
      <polygon points="7.5,18.5 9.5,19.6 9.5,21.6 7.5,20.5" fill="#70452b" />
      <polygon points="11.2,21.8 13.2,22.9 13.2,24.8 11.2,23.7" fill="#a26c49" />
      <polygon points="7,21.2 8.6,22.1 8.6,23.6 7,22.7" fill="#5e3822" />
      <polygon
        points="5.5,12 15,17.2 15,20.4 12.6,19.1 12.6,20.3 10.2,19 10.2,17.8 7.8,16.5 7.8,17.7 5.5,16.4"
        fill="#52b834"
      />

      <polygon points="15,17.2 24.5,12 24.5,22 15,27.2" fill="#623e27" />
      <polygon points="17.2,21.5 19.2,20.4 19.2,22.4 17.2,23.5" fill="#4d2f1d" />
      <polygon points="20.8,18.4 22.8,17.3 22.8,19.2 20.8,20.3" fill="#784f34" />
      <polygon points="20,22.1 21.8,21.1 21.8,22.8 20,23.8" fill="#4a2d1b" />
      <polygon
        points="15,17.2 24.5,12 24.5,16.4 22.2,17.7 22.2,16.5 19.8,17.8 19.8,19 17.4,20.3 17.4,19.1 15,20.4"
        fill="#3a8f23"
      />

      <polygon points="15,6.8 24.5,12 15,17.2 5.5,12" fill="url(#brandTopGrass)" />
      <polygon points="15,9.4 17.4,10.7 15,12 12.6,10.7" fill="#a3f77b" fillOpacity="0.6" />
      <polygon points="10.2,10.7 12.6,12 10.2,13.3 7.8,12" fill="#63ce3f" fillOpacity="0.7" />
      <polygon points="15,12 17.4,13.3 15,14.6 12.6,13.3" fill="#38f2d8" fillOpacity="0.9" />

      <polyline points="5.5,12 15,17.2 24.5,12" stroke="#1e293b" strokeOpacity="0.35" strokeWidth="0.7" />
      <line x1="15" y1="17.2" x2="15" y2="27.2" stroke="#090d12" strokeOpacity="0.5" strokeWidth="0.8" />
      <polygon
        points="15,6.8 24.5,12 24.5,22 15,27.2 5.5,22 5.5,12"
        stroke="#0b1017"
        strokeOpacity="0.7"
        strokeWidth="0.9"
        strokeLinejoin="round"
      />

      <g transform="translate(0, -0.5)">
        <polygon
          points="25.6,4.2 27.6,6.2 21.8,12 19.8,10"
          fill="#b77b48"
          stroke="#0b1017"
          strokeWidth="0.7"
          strokeLinejoin="round"
        />
        <polygon
          points="19.8,10 21.8,12 20.5,13.3 18.5,11.3"
          fill="#facc15"
          stroke="#0b1017"
          strokeWidth="0.6"
          strokeLinejoin="round"
        />
        <polygon
          points="18.5,11.3 20.5,13.3 17.3,14.4 16.5,13.6"
          fill="#38f2d8"
          stroke="#0b1017"
          strokeWidth="0.7"
          strokeLinejoin="round"
        />
        <polygon points="18.4,11.8 19.3,12.7 17.6,13.4" fill="#ccfff8" />
      </g>
    </svg>
  );
}
