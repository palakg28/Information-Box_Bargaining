/**
 * SealedBoxDiagram — refined enterprise illustration.
 * Two parties feed information into a sealed box (cube + lock).
 * Blue is the main accent, green is the security/approval accent,
 * purple is a subtle secondary glow only.
 */
export function SealedBoxDiagram({ size = 520 }: { size?: number }) {
  // Particle paths (party → box, box → party)
  const aToBox = "M50,185 C100,185 140,180 180,185";
  const bToBox = "M430,185 C380,185 340,180 300,185";
  const boxToA = "M180,160 C140,140 100,150 50,160";
  const boxToB = "M300,160 C340,140 380,150 430,160";

  return (
    <svg
      width="100%"
      height="100%"
      viewBox="0 0 480 360"
      style={{ maxWidth: size, display: "block" }}
      aria-label="Two parties exchanging information through a sealed box"
    >
      <defs>
        {/* Box face gradients — soft, refined */}
        <linearGradient id="boxTop" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#DBEAFE" />
        </linearGradient>
        <linearGradient id="boxFront" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#EFF6FF" />
        </linearGradient>
        <linearGradient id="boxSide" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#DBEAFE" />
          <stop offset="100%" stopColor="#93C5FD" />
        </linearGradient>

        {/* Party node glows */}
        <radialGradient id="partyAGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#2563EB" stopOpacity="0.32" />
          <stop offset="60%" stopColor="#2563EB" stopOpacity="0.12" />
          <stop offset="100%" stopColor="#2563EB" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="partyBGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#2563EB" stopOpacity="0.32" />
          <stop offset="60%" stopColor="#2563EB" stopOpacity="0.12" />
          <stop offset="100%" stopColor="#2563EB" stopOpacity="0" />
        </radialGradient>

        {/* Inner-box glow — subtle blue with a hint of purple */}
        <radialGradient id="boxCore" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#2563EB" stopOpacity="0.20" />
          <stop offset="60%" stopColor="#7C3AED" stopOpacity="0.08" />
          <stop offset="100%" stopColor="#7C3AED" stopOpacity="0" />
        </radialGradient>

        {/* Soft drop shadow under the cube */}
        <filter id="boxShadow" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur in="SourceAlpha" stdDeviation="8" />
          <feOffset dx="0" dy="8" result="offsetblur" />
          <feComponentTransfer>
            <feFuncA type="linear" slope="0.14" />
          </feComponentTransfer>
          <feMerge>
            <feMergeNode />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Floor shadow under the cube */}
      <ellipse cx="240" cy="280" rx="110" ry="14" fill="#0F172A" opacity="0.06" />

      {/* Connection guides — light dashed */}
      <path d={aToBox} stroke="#2563EB" strokeWidth="1.2" strokeDasharray="2 5" opacity="0.30" fill="none" />
      <path d={bToBox} stroke="#2563EB" strokeWidth="1.2" strokeDasharray="2 5" opacity="0.30" fill="none" />

      {/* Party A (left) */}
      <g>
        <circle cx="50" cy="185" r="42" fill="url(#partyAGlow)" />
        <circle cx="50" cy="185" r="18" fill="#FFFFFF" stroke="#2563EB" strokeWidth="2" />
        <circle cx="50" cy="185" r="7" fill="#2563EB">
          <animate attributeName="r" values="7;8;7" dur="2.4s" repeatCount="indefinite" />
          <animate attributeName="opacity" values="1;0.85;1" dur="2.4s" repeatCount="indefinite" />
        </circle>
      </g>

      {/* Sealed cube */}
      <g filter="url(#boxShadow)">
        {/* Top face */}
        <polygon points="180,150 300,150 340,110 220,110" fill="url(#boxTop)" stroke="#93C5FD" strokeWidth="1.4" />
        {/* Front face */}
        <polygon points="180,150 300,150 300,220 180,220" fill="url(#boxFront)" stroke="#93C5FD" strokeWidth="1.4" />
        {/* Right side */}
        <polygon points="300,150 340,110 340,180 300,220" fill="url(#boxSide)" stroke="#93C5FD" strokeWidth="1.4" />

        {/* Inner glow */}
        <ellipse cx="240" cy="185" rx="58" ry="32" fill="url(#boxCore)" />

        {/* Lock — security green to reinforce the trust accent */}
        <g transform="translate(240, 188)">
          <rect x="-10" y="-3" width="20" height="16" rx="3" fill="#FFFFFF" stroke="#059669" strokeWidth="2" />
          <path d="M-7,-3 v-5 a7,7 0 0 1 14,0 v5" stroke="#059669" strokeWidth="2" fill="none" strokeLinecap="round" />
          <circle cx="0" cy="5" r="1.8" fill="#059669" />
        </g>
      </g>

      {/* Party B (right) */}
      <g>
        <circle cx="430" cy="185" r="42" fill="url(#partyBGlow)" />
        <circle cx="430" cy="185" r="18" fill="#FFFFFF" stroke="#2563EB" strokeWidth="2" />
        <circle cx="430" cy="185" r="7" fill="#2563EB">
          <animate attributeName="r" values="7;8;7" dur="2.4s" begin="1.2s" repeatCount="indefinite" />
          <animate attributeName="opacity" values="1;0.85;1" dur="2.4s" begin="1.2s" repeatCount="indefinite" />
        </circle>
      </g>

      {/* Particles flowing INTO the box (blue) */}
      {[0, 1.0, 2.0].map((delay, i) => (
        <circle key={`a-${i}`} r="3.5" fill="#2563EB">
          <animateMotion dur="3s" repeatCount="indefinite" begin={`${delay}s`} path={aToBox} />
          <animate attributeName="opacity" values="0;1;1;0" dur="3s" repeatCount="indefinite" begin={`${delay}s`} />
        </circle>
      ))}
      {[0.5, 1.5, 2.5].map((delay, i) => (
        <circle key={`b-${i}`} r="3.5" fill="#2563EB">
          <animateMotion dur="3s" repeatCount="indefinite" begin={`${delay}s`} path={bToBox} />
          <animate attributeName="opacity" values="0;1;1;0" dur="3s" repeatCount="indefinite" begin={`${delay}s`} />
        </circle>
      ))}

      {/* "Approved" particles flowing back OUT (security green) */}
      {[1.8, 4.5].map((delay, i) => (
        <circle key={`out-a-${i}`} r="3" fill="#059669">
          <animateMotion dur="5s" repeatCount="indefinite" begin={`${delay}s`} path={boxToA} />
          <animate attributeName="opacity" values="0;0.95;0.95;0" dur="5s" repeatCount="indefinite" begin={`${delay}s`} />
        </circle>
      ))}
      {[3.2, 6.0].map((delay, i) => (
        <circle key={`out-b-${i}`} r="3" fill="#059669">
          <animateMotion dur="5s" repeatCount="indefinite" begin={`${delay}s`} path={boxToB} />
          <animate attributeName="opacity" values="0;0.95;0.95;0" dur="5s" repeatCount="indefinite" begin={`${delay}s`} />
        </circle>
      ))}

      {/* Subtle purple secondary glow above the cube — sparingly used */}
      <ellipse cx="280" cy="80" rx="60" ry="12" fill="#7C3AED" opacity="0.06" />

      {/* Floor caption */}
      <text
        x="240"
        y="320"
        textAnchor="middle"
        fontFamily="'JetBrains Mono', ui-monospace, monospace"
        fontSize="10"
        fontWeight="600"
        fill="#64748B"
        letterSpacing="2.5"
      >
        SEALED · BIDIRECTIONAL · AUDIT-GRADE
      </text>
    </svg>
  );
}
