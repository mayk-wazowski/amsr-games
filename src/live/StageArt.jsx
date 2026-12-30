// The small drawings on the stream page.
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
const Icon = ({ children }) => (
  <svg className="stage-icon" viewBox="0 0 60 60" aria-hidden="true">
    {children}
  </svg>
);

export const LogoO = () => (
  <svg viewBox="0 0 60 60" aria-hidden="true">
    <circle cx="30" cy="30" r="30" fill="#ffb08f" />
    <Spot x={30} y={30} r={15} />
  </svg>
);
export const CommentIcon = () => (
  <Icon>
    <path d="M30 6c15 0 26 9 26 21S45 48 30 48c-3 0-6-.4-9-1.2L9 54l3-12C7 38 4 33 4 27 4 15 15 6 30 6Z" fill="#7cc4f3" />
    {[18, 30, 42].map((x) => <circle key={x} cx={x} cy="27" r="4" fill={INK} />)}
  </Icon>
);
export const LikeIcon = () => (
  <Icon>
    <path d="M30 53C12 41 4 31 4 20 4 11 11 6 18 6c5 0 9 3 12 7 3-4 7-7 12-7 7 0 14 5 14 14 0 11-8 21-26 33Z" fill="#ee5f6b" />
  </Icon>
);
/** The three spots viewers can type for, at the sizes they have beside each other on the face. */
export const PimpleIcon = () => (
  <Icon>
    <Spot x={30} y={30} r={11} />
  </Icon>
);
export const BlackheadIcon = () => (
  <Icon>
    <circle cx="30" cy="30" r="14" fill="#f4937f" opacity="0.4" />
    <circle cx="30" cy="30" r="8" fill="#3a2620" />
    <circle cx="27.5" cy="27" r="2" fill="#8d6b5e" />
  </Icon>
);
export const GiantIcon = () => (
  <Icon>
    <Spot x={30} y={30} r={19} />
  </Icon>
);
export const ClockIcon = () => (
  <Icon>
    <circle cx="30" cy="30" r="25" fill="#f3b62e" />
    <circle cx="30" cy="30" r="18" fill="#fff" />
    <path d="M30 19v12l8 5" fill="none" stroke={INK} strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
  </Icon>
);
export const SubIcon = () => (
  <Icon>
    <path d="m30 4 7.6 16.4 18 2.2-13.3 12.3 3.5 17.8L30 43.8 14.2 52.7l3.5-17.8L4.4 22.6l18-2.2Z" fill="#f3b62e" stroke="#f3b62e" strokeWidth="4" strokeLinejoin="round" />
  </Icon>
);
export const GiftIcon = () => (
  <Icon>
    <rect x="8" y="28" width="44" height="28" rx="5" fill="#b092ee" />
    <rect x="4" y="16" width="52" height="15" rx="5" fill="#c9b2fa" />
    <path d="M26 16h8v40h-8ZM30 16C24 2 12 4 14 11c1 4 8 5 16 5 8 0 15-1 16-5 2-7-10-9-16 5Z" fill="#fff" />
  </Icon>
);
/** An eye: how many are watching. */
export const ViewIcon = () => (
  <Icon>
    <path d="M30 12C15 12 6 23 3 30c3 7 12 18 27 18s24-11 27-18c-3-7-12-18-27-18Z" fill="#7cc4f3" />
    <circle cx="30" cy="30" r="11.5" fill="#fff" />
    <circle cx="30" cy="30" r="6.5" fill={INK} />
  </Icon>
);
/** Foam: the face wash. */
export const FoamIcon = () => (
  <Icon>
    {[[22, 36, 15], [40, 38, 13], [32, 20, 12], [48, 21, 6], [12, 17, 5]].map(([x, y, r]) => (
      <g key={x}>
        <circle cx={x} cy={y} r={r} fill="#bfe6f7" />
        <circle cx={x - r * 0.3} cy={y - r * 0.35} r={r * 0.28} fill="#fff" />
      </g>
    ))}
  </Icon>
);
/** Many at once: the pimple party. */
export const PartyIcon = () => (
  <Icon>
    <Spot x={22} y={24} r={10} />
    <Spot x={43} y={38} r={9} />
    <Spot x={19} y={47} r={6} />
    <Spot x={44} y={15} r={5.5} />
  </Icon>
);
/** A few thick hairs: the nose, the brows or the beard. */
export const HairIcon = () => (
  <Icon>
    <ellipse cx="30" cy="47" rx="24" ry="9" fill="#f4937f" opacity="0.6" />
    {['M14 46C12 32 17 22 11 12', 'M23 48c1-15-3-24 2-38', 'M32 48c-1-13 5-22 2-34', 'M41 47c0-12 7-19 6-32', 'M48 45c1-8 5-13 7-22'].map((d) => <path key={d} d={d} fill="none" stroke="#f3efe8" strokeWidth="7" strokeLinecap="round" />)}
    {['M14 46C12 32 17 22 11 12', 'M23 48c1-15-3-24 2-38', 'M32 48c-1-13 5-22 2-34', 'M41 47c0-12 7-19 6-32', 'M48 45c1-8 5-13 7-22'].map((d) => <path key={d} d={d} fill="none" stroke="#3a2620" strokeWidth="4" strokeLinecap="round" />)}
  </Icon>
);
