// The drawings on the stream page. Plain shapes that never move, so the game and OBS keep the Mac's power.
const INK = '#0b2e28';

/** A ripe spot, like the "o" in the logo. */
const Spot = ({ x, y, r }) => (
  <g>
    <circle cx={x} cy={y} r={r * 1.55} fill="#f4937f" opacity="0.45" />
    <circle cx={x} cy={y} r={r} fill="#ee7f6c" />
    <circle cx={x - r * 0.08} cy={y - r * 0.12} r={r * 0.56} fill="#ffe9c9" />
    <circle cx={x - r * 0.18} cy={y - r * 0.26} r={r * 0.24} fill="#fff" />
  </g>
);

const Sparkle = ({ x, y, r, fill = '#fff' }) => (
  <path transform={`translate(${x} ${y}) scale(${r / 10})`} fill={fill} d="M0-10C1.6-3 3-1.6 10 0 3 1.6 1.6 3 0 10-1.6 3-3 1.6-10 0-3-1.6-1.6-3 0-10Z" />
);

const Cucumber = ({ x, y, turn = 0 }) => (
  <g transform={`translate(${x} ${y}) rotate(${turn})`}>
    <circle cy="5" r="42" fill="#d98b6b" opacity="0.4" />
    <circle r="42" fill="#5fb865" />
    <circle r="36" fill="#d8f3b8" />
    <circle r="22" fill="#b9e58f" />
    {[0, 60, 120, 180, 240, 300].map((a) => (
      <ellipse key={a} transform={`rotate(${a}) translate(0 -13)`} rx="3.2" ry="6.4" fill="#f4fbdf" />
    ))}
  </g>
);

/** A happy customer with plenty left to pop. */
export function Customer() {
  return (
    <svg className="stage-customer" viewBox="0 0 400 400" aria-hidden="true">
      <circle cx="200" cy="212" r="186" fill="#b8f5e1" />
      {/* shoulders in a robe */}
      <clipPath id="stage-round"><circle cx="200" cy="212" r="186" /></clipPath>
      <g clipPath="url(#stage-round)">
        <path d="M50 420C56 346 122 324 200 324s144 22 150 96Z" fill="#fff" />
        <path d="M150 330 200 392l50-62-16-22h-68Z" fill="#f3b48f" />
        <path d="M134 326 200 400h-26L112 338ZM266 326 200 400h26l62-62Z" fill="#d3c1ff" />
      </g>
      {/* face */}
      <circle cx="84" cy="216" r="25" fill="#f3b48f" />
      <circle cx="316" cy="216" r="25" fill="#f3b48f" />
      <path d="M200 92c80 0 116 50 116 116 0 76-50 134-116 134S84 284 84 208C84 142 120 92 200 92Z" fill="#ffcba8" />
      <ellipse cx="124" cy="262" rx="25" ry="17" fill="#ff9f8c" opacity="0.55" />
      <ellipse cx="276" cy="262" rx="25" ry="17" fill="#ff9f8c" opacity="0.55" />
      <Cucumber x={146} y={202} turn={14} />
      <Cucumber x={254} y={202} turn={-20} />
      {/* nose with blackheads */}
      <path d="M200 214c-15 18-23 30-17 39 8 10 26 10 34 0 6-9-2-21-17-39Z" fill="#f7b48f" />
      {[[193, 238], [205, 233], [200, 246], [210, 246], [189, 249]].map(([x, y]) => <circle key={x + y} cx={x} cy={y} r="2.7" fill={INK} />)}
      <path d="M158 280c20 34 64 34 84 0-24 9-60 9-84 0Z" fill={INK} />
      <path d="M178 298c12 9 32 9 44 0-9-6-35-6-44 0Z" fill="#ff8c84" />
      <Spot x={196} y={140} r={12} />
      <Spot x={112} y={248} r={8} />
      <Spot x={292} y={252} r={11} />
      <Spot x={268} y={300} r={8} />
      <Spot x={136} y={300} r={9} />
      <Spot x={243} y={146} r={6.5} />
      {/* towel */}
      <path d="M78 176C70 84 128 28 204 28s128 60 118 148c-22-42-62-64-122-64S98 134 78 176Z" fill="#d3c1ff" />
      <path d="M150 44c46-46 116-36 128 2 10 32-28 54-72 50-42-4-76-26-56-52Z" fill="#e6dbff" />
      <path d="M170 56c30-22 72-20 84 2M92 142c28-34 66-46 112-46M236 100c30 8 54 24 72 46" fill="none" stroke="#a98fe0" strokeWidth="7" strokeLinecap="round" />
      <Sparkle x={44} y={96} r={20} />
      <Sparkle x={366} y={118} r={15} />
      <Sparkle x={352} y={318} r={11} fill="#fff3cf" />
      <Sparkle x={28} y={292} r={11} fill="#fff3cf" />
    </svg>
  );
}

const Dropper = ({ x, color, dark }) => (
  <g transform={`translate(${x} 0)`}>
    <rect x="17" y="20" width="22" height="34" rx="11" fill={INK} />
    <rect x="12" y="48" width="32" height="16" rx="5" fill="#fff" />
    <rect y="62" width="56" height="92" rx="16" fill={color} />
    <rect y="100" width="56" height="32" fill="#fff" />
    <circle cx="28" cy="116" r="9" fill={dark} />
    <rect x="8" y="72" width="7" height="20" rx="3.5" fill="#fff" opacity="0.7" />
  </g>
);
const Jar = ({ x, color, lid }) => (
  <g transform={`translate(${x} 0)`}>
    <rect y="100" width="92" height="54" rx="18" fill={color} />
    <rect x="-4" y="84" width="100" height="25" rx="11" fill={lid} />
    <rect x="14" y="120" width="64" height="18" rx="9" fill="#fff" opacity="0.85" />
  </g>
);
const Tube = ({ x, color, cap }) => (
  <g transform={`translate(${x} 0)`}>
    <path d="M2 34h58l-7 100H9Z" fill={color} />
    <rect y="26" width="62" height="13" rx="5" fill="#fff" />
    <rect x="12" y="130" width="38" height="24" rx="7" fill={cap} />
    <Spot x={31} y={84} r={12} />
  </g>
);
const Foam = ({ x }) => (
  <g transform={`translate(${x} 0)`} fill="#fff">
    <circle cx="16" cy="140" r="16" />
    <circle cx="42" cy="132" r="22" />
    <circle cx="68" cy="141" r="15" />
    <circle cx="36" cy="126" r="6" fill="#d9f0ff" />
  </g>
);

/** The counter along the bottom. side: which half of the products stands on it. */
export function Counter({ side }) {
  return (
    <svg className="stage-counter" viewBox="0 0 440 190" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
      <path d="M-600 150c60-22 120-22 180 0s120 22 180 0 120-22 180 0 120 22 180 0 120-22 180 0 120 22 180 0 120-22 180 0 120 22 180 0V400H-600Z" fill="#57c4a5" />
      {side === 'left' ? (
        <>
          <Dropper x={52} color="#ffb99f" dark="#ee7f6c" />
          <Jar x={136} color="#ffd76e" lid="#0b2e28" />
          <Foam x={244} />
          <Tube x={340} color="#a9dcff" cap="#0b2e28" />
        </>
      ) : (
        <>
          <Tube x={44} color="#d3c1ff" cap="#0b2e28" />
          <Foam x={118} />
          <Jar x={214} color="#ff9fae" lid="#fff" />
          <Dropper x={336} color="#ffd76e" dark="#e0a92c" />
        </>
      )}
      <path d="M-600 172c60-16 120-16 180 0s120 16 180 0 120-16 180 0 120 16 180 0 120-16 180 0 120 16 180 0 120-16 180 0 120 16 180 0V400H-600Z" fill="#3fae90" />
    </svg>
  );
}

export const CommentIcon = () => (
  <svg viewBox="0 0 60 60" aria-hidden="true">
    <path d="M30 6c15 0 26 9 26 21S45 48 30 48c-3 0-6-.4-9-1.2L9 54l3-12C7 38 4 33 4 27 4 15 15 6 30 6Z" fill="#fff" />
    <Spot x={22} y={27} r={7} />
    <circle cx="41" cy="28" r="4.5" fill={INK} />
  </svg>
);
export const LikeIcon = () => (
  <svg viewBox="0 0 60 60" aria-hidden="true">
    <path d="M30 54C12 42 4 32 4 21 4 12 11 6 18 6c5 0 9 3 12 7 3-4 7-7 12-7 7 0 14 6 14 15 0 11-8 21-26 33Z" fill="#fff" />
    <path d="M30 46C17 37 11 29 11 21c0-5 4-8 7.5-8 5 0 8.5 4 11.5 9 3-5 6.5-9 11.5-9 3.5 0 7.5 3 7.5 8 0 8-6 16-19 25Z" fill="#ee5f6b" />
  </svg>
);
export const GiantIcon = () => (
  <svg viewBox="0 0 60 60" aria-hidden="true">
    <circle cx="30" cy="30" r="27" fill="#fff" />
    <Spot x={30} y={30} r={15} />
  </svg>
);

export const LogoO = () => (
  <svg viewBox="0 0 60 60" aria-hidden="true">
    <circle cx="30" cy="30" r="30" fill="#ffb08f" />
    <Spot x={30} y={30} r={15} />
  </svg>
);
