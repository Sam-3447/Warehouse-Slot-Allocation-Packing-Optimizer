/* An illustrative warehouse, drawn in SVG so it stays crisp at every screen size. */
function Carton({ x = 0, y = 0, color = 'orange', scale = 1, className = '' }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <g className={'lp-carton lp-carton--' + color + ' ' + className}>
        <path className="lp-carton-top" d="M0 0 18-10 38 0 20 11Z" />
        <path className="lp-carton-left" d="M0 0 20 11 20 34 0 23Z" />
        <path className="lp-carton-right" d="M20 11 38 0 38 23 20 34Z" />
        <path d="m9-5 20 11v10l-6-3V9L3-2" fill="currentColor" opacity=".2" />
        <path d="m5 10 8 4v6l-8-4Z" fill="#fff8e9" opacity=".8" />
      </g>
    </g>
  );
}

function Rack({ x, y, label, sparse = false }) {
  return (
    <g transform={`translate(${x} ${y})`} className="lp-rack">
      <path d="m-9 128 119 62 59-33-119-62Z" fill="#152f39" opacity=".08" />
      <path d="M0 0 41-23 154 35 113 59Z" fill="var(--lp-rack-top)" />
      <path d="m113 59 41-24v111l-41 24Z" fill="var(--lp-rack-side)" />
      <path d="m0 0 113 59v111L0 111Z" fill="var(--lp-rack-back)" />
      {[22, 59, 96].map((level) => (
        <g key={level}>
          <path
            d={`M0 ${level} 41 ${level - 23} 154 ${level + 35} 113 ${level + 59}Z`}
            fill="var(--lp-shelf)"
          />
          <path d={`M0 ${level}v5l113 59v-5Z`} fill="var(--lp-rack-rail)" />
          <Carton x={8} y={level - 19} scale={0.77} />
          {!(sparse && level === 59) && <Carton x={44} y={level - 1} scale={0.77} color="sage" />}
          <Carton x={79} y={level + 17} scale={0.77} color={level === 59 ? 'cream' : 'orange'} />
        </g>
      ))}
      {[0, 38, 76, 113].map((post) => (
        <path
          key={post}
          d={`M${post} ${post * 0.522 - 6}v123`}
          stroke="var(--lp-rack-post)"
          strokeWidth="4"
        />
      ))}
      <path d="M154 29v123" stroke="var(--lp-rack-post)" strokeWidth="4" />
      <path
        d="m113 59 41-24m-41 61 41-24m-41 61 41-24"
        stroke="var(--lp-rack-rail)"
        strokeWidth="3"
      />
      <path d="m2 113 110 57" stroke="var(--lp-rack-rail)" strokeWidth="4" />
      <g transform="translate(26 124) skewY(27)">
        <rect width="57" height="14" rx="2" fill="var(--lp-rack-post)" />
        <text x="28" y="10" textAnchor="middle" fill="#fff" fontSize="8" fontFamily="monospace">
          {label}
        </text>
      </g>
    </g>
  );
}

function Forklift() {
  return (
    <g className="lp-forklift">
      <ellipse cx="35" cy="61" rx="46" ry="14" fill="#152f39" opacity=".12" />
      <path d="m-2 27 27-15 37 20-27 16Z" fill="#d9a65c" />
      <path d="m-2 27 37 21v25L-2 52Z" fill="#b6603d" />
      <path d="m35 48 27-16v25L35 73Z" fill="#8f422c" />
      <ellipse cx="7" cy="54" rx="7" ry="10" fill="#183140" transform="rotate(-20 7 54)" />
      <ellipse cx="44" cy="67" rx="7" ry="10" fill="#183140" transform="rotate(-20 44 67)" />
      <ellipse cx="7" cy="54" rx="3" ry="5" fill="#a6b2ad" />
      <ellipse cx="44" cy="67" rx="3" ry="5" fill="#a6b2ad" />
      <path
        d="M14 33V-6m32 55V9m-32-15L46 9 64-1 32-17Z"
        stroke="#263c46"
        strokeWidth="4"
        fill="#617572"
      />
      <path d="m20 9 18 10v21L20 30Z" fill="#c9e3df" opacity=".8" />
      <path
        d="M66 14v52m8-56v52m-8 4 28 15m-20-19 28 15"
        fill="none"
        stroke="#213a45"
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <Carton x={70} y={28} scale={0.75} color="cream" />
      <path d="m0 33 19 10" stroke="#f4d5a2" strokeWidth="3" />
    </g>
  );
}

export default function LandingWarehouse() {
  return (
    <svg
      className="lp-warehouse-svg"
      viewBox="0 0 760 570"
      fill="none"
      role="img"
      aria-label="Illustrative isometric warehouse with storage racks, moving cartons and a forklift"
    >
      <defs>
        <pattern
          id="lp-ground-grid"
          width="40"
          height="40"
          patternUnits="userSpaceOnUse"
          patternTransform="matrix(1 .52 -1 .57 370 15)"
        >
          <path d="M40 0H0V40" stroke="var(--lp-scene-grid)" strokeWidth="1" />
        </pattern>
        <linearGradient
          id="lp-ground-light"
          x1="110"
          y1="180"
          x2="610"
          y2="510"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="var(--lp-plane)" />
          <stop offset="1" stopColor="var(--lp-plane-end)" />
        </linearGradient>
      </defs>
      <path d="m32 324 315-181 375 194-315 182Z" fill="#153241" opacity=".05" />
      <path
        d="m32 298 315-181 375 194-315 182Z"
        fill="url(#lp-ground-light)"
        stroke="var(--lp-scene-line)"
      />
      <path d="m32 298 315-181 375 194-315 182Z" fill="url(#lp-ground-grid)" />
      <path d="m32 298 375 195v12L32 310Z" fill="var(--lp-plane-edge)" />
      <path d="m407 493 315-182v12L407 505Z" fill="var(--lp-plane-side)" />
      <path d="M92 265V139L348-8v126" stroke="var(--lp-scene-line)" strokeWidth="1.5" />
      <path d="m92 139 256-147 296 153v127L348 118Z" fill="var(--lp-wall)" fillOpacity=".7" />
      <path d="M92 139 348-8l296 153M348-8v126" stroke="var(--lp-scene-line)" strokeWidth="1.5" />
      <path d="M116 140v89m50-118v88m50-117v88m50-117v88m50-117v88" stroke="var(--lp-scene-grid)" />
      <path d="m373 18 247 128m-247-99 247 128m-247-99 247 128" stroke="var(--lp-scene-grid)" />
      <path
        className="lp-flow-track"
        d="m104 337 123 64 295-169"
        stroke="var(--lp-route)"
        strokeWidth="3"
        strokeDasharray="7 9"
      />
      <path
        className="lp-flow-track lp-flow-track--out"
        d="m387 275 197 103 81-47"
        stroke="var(--lp-route)"
        strokeWidth="3"
        strokeDasharray="7 9"
      />
      <Rack x={342} y={87} label="RACK C" />
      <Rack x={225} y={154} label="RACK B" sparse />
      <Rack x={108} y={221} label="RACK A" />
      <g transform="translate(490 245)">
        <path d="m0 33 67-38 49 25-67 39Z" fill="var(--lp-shelf)" stroke="var(--lp-scene-line)" />
        <path
          d="m0 33 49 26v24L0 57Zm49 26 67-39v24L49 83Z"
          fill="var(--lp-plane-edge)"
          stroke="var(--lp-scene-line)"
        />
        <Carton x={26} y={8} color="sage" />
        <Carton x={58} y={-10} />
      </g>
      <g transform="translate(90 364)">
        <path d="m0 0 64-37 69 36-64 37Z" fill="var(--lp-conveyor)" stroke="var(--lp-scene-line)" />
        {[13, 27, 41, 55].map((roller) => (
          <path
            key={roller}
            d={`m${roller} ${-roller * 0.57} 69 36`}
            stroke="var(--lp-rack-post)"
            opacity=".3"
          />
        ))}
        <path d="M0 0v24m69 12v24m64-61v24" stroke="var(--lp-rack-post)" strokeWidth="3" />
        <Carton x={19} y={-30} scale={0.9} className="lp-conveyor-carton" />
      </g>
      <g transform="translate(378 367)">
        <Forklift />
      </g>
      <g transform="translate(584 365)">
        <path d="m0 0 48-28 57 30-48 28Z" fill="var(--lp-shelf)" stroke="var(--lp-scene-line)" />
        <path d="m0 0 57 30v8L0 8Zm57 30 48-28v8L57 38Z" fill="var(--lp-rack-post)" />
        <Carton x={16} y={-18} color="cream" />
        <Carton x={47} y={-36} />
      </g>
      <g
        className="lp-scene-labels"
        fontFamily="monospace"
        fontSize="10"
        letterSpacing="1.5"
        fill="var(--lp-muted)"
      >
        <path
          d="m170 437-25 15H68m546-42 35 19h54M506 104l32-19h98"
          stroke="var(--lp-scene-line)"
          fill="none"
        />
        <text x="68" y="470">
          RECEIVING
        </text>
        <text x="635" y="448">
          DISPATCH
        </text>
        <text x="549" y="76">
          STORAGE
        </text>
      </g>
      <g className="lp-scene-beacon" transform="translate(265 212)">
        <circle r="15" fill="var(--lp-sage)" opacity=".12" />
        <circle r="5" fill="var(--lp-sage)" stroke="var(--lp-bg)" strokeWidth="2" />
      </g>
    </svg>
  );
}
