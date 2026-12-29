// Small one-colour icons for the widgets beside the game.
const Glyph = ({ children, solid }) => (
  <svg className="glyph" viewBox="0 0 24 24" aria-hidden="true" fill={solid ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{children}</svg>
);
export const EyeGlyph = () => <Glyph><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></Glyph>;
export const HeartGlyph = () => <Glyph solid><path d="M12 20.5C5 15.8 2.5 12.2 2.5 8.4A5 5 0 0 1 7.5 3.5c2 0 3.5 1 4.5 2.6 1-1.6 2.5-2.6 4.5-2.6a5 5 0 0 1 5 4.9c0 3.8-2.5 7.4-9.5 12.1Z" /></Glyph>;
export const PopGlyph = () => <Glyph><circle cx="12" cy="12" r="3.5" fill="currentColor" /><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" /></Glyph>;
export const UserGlyph = () => <Glyph><circle cx="9.5" cy="8" r="4" /><path d="M2.5 20.5c.4-4 3-6 7-6s6.6 2 7 6M19 7v6M16 10h6" /></Glyph>;
export const MemberGlyph = () => <Glyph solid><path d="m12 2.8 2.7 5.9 6.4.7-4.8 4.3 1.4 6.3L12 16.8 6.3 20l1.4-6.3-4.8-4.3 6.4-.7Z" /></Glyph>;
export const GiftGlyph = () => <Glyph><path d="M4 11.5h16V20a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1ZM2.8 7.5h18.4v4H2.8ZM12 7.5V21M12 7.5C10.5 3.5 6 2.5 6 5.2c0 1.8 2.5 2.3 6 2.3 3.5 0 6-.5 6-2.3 0-2.7-4.5-1.7-6 2.3Z" /></Glyph>;
export const CrownGlyph = () => <Glyph><path d="M3 7.5 7.5 12 12 5l4.5 7L21 7.5 19.2 18H4.8ZM5 21h14" /></Glyph>;
export const BubbleGlyph = () => <Glyph><path d="M12 3.5c5.5 0 9.5 3.4 9.5 8s-4 8-9.5 8c-1.2 0-2.3-.2-3.4-.5L4 21l1.2-3.9C3.5 15.6 2.5 13.7 2.5 11.5c0-4.6 4-8 9.5-8Z" /></Glyph>;
export const CameraGlyph = () => <Glyph><path d="M3 6.5h11.5a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5H3A1.5 1.5 0 0 1 1.5 16V8A1.5 1.5 0 0 1 3 6.5ZM16 10.5l6-3v9l-6-3" /></Glyph>;
