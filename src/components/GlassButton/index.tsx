import './styles.css';

interface Props {
  onClick: () => void;
  children: React.ReactNode;
  style?: React.CSSProperties;
}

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