import type { IExhibitInfo } from '@/types';

interface Props {
  exhibitInfo: IExhibitInfo | null;
  open: boolean;
  onClose: () => void;
}

export const InteractionMenu = ({ exhibitInfo, open, onClose }: Props) => {
  return (
    <aside id="interaction-menu" className={open ? 'visible' : ''}>
      {exhibitInfo && (
        <>
          <header className="interaction-menu-header">
            <h2 className="interaction-menu-title">{exhibitInfo.title}</h2>
            <span className="interaction-menu-artist">{exhibitInfo.artist}</span>
          </header>

          {open && exhibitInfo.imageUrl && (
            <img
              className="interaction-menu-image"
              src={exhibitInfo.imageUrl}
              alt={exhibitInfo.title}
            />
          )}

          <dl className="interaction-menu-meta">
            {exhibitInfo.year && (
              <>
                <dt>Year</dt>
                <dd>{exhibitInfo.year}</dd>
              </>
            )}
            {exhibitInfo.origin && (
              <>
                <dt>Origin</dt>
                <dd>{exhibitInfo.origin}</dd>
              </>
            )}
            {exhibitInfo.medium && (
              <>
                <dt>Medium</dt>
                <dd>{exhibitInfo.medium}</dd>
              </>
            )}
            {exhibitInfo.dimensions && (
              <>
                <dt>Dimensions</dt>
                <dd>{exhibitInfo.dimensions}</dd>
              </>
            )}
          </dl>

          <p className="interaction-menu-description">{exhibitInfo.description}</p>

          <button type="button" className="interaction-menu-hint" onClick={onClose}>
            Press E to get back
          </button>
        </>
      )}
    </aside>
  );
};