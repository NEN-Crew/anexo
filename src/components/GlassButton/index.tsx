import './styles.css';

interface Props {
  onClick: () => void;
  children: React.ReactNode;
  style?: React.CSSProperties;
}

/**
 * Translucent pill-shaped button with layered glass treatment (backdrop
 * blur, conic-gradient outline, inner highlight sweep, soft drop shadow,
 * 3D tilt on active). Base look lives in GlassButton.css; the call site
 * passes position and font-size via `style`. Size is driven by the
 * button's font-size since the internal layout uses em units, so just
 * setting fontSize scales the whole control proportionally.
 */
export const GlassButton = ({ onClick, children, style }: Props) => {
  return (
    <div className="glass-button-wrap" style={style}>
      <button className="glass-button" onClick={onClick}>
        <span>{children}</span>
      </button>
      <div className="glass-button-shadow"></div>
    </div>
  );
};