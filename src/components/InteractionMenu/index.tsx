interface Props {
  onClose: () => void;
}

export const InteractionMenu = ({ onClose }: Props) => {
  return (
    <div id="interaction-menu" onClick={onClose}>
      <span className="interaction-menu-text">Work in Progress.</span>
      <span className="interaction-menu-hint">Press E to get back.</span>
    </div>
  );
};