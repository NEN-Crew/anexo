import type { IExhibitInfo } from '@/types';
import { useIsMobile } from '@/hooks/useIsMobile';
import { ModelPreview } from './ModelPreview';
import "./styles.css";

interface Props {
  exhibitInfo: IExhibitInfo | null;
  open: boolean;
  onClose: () => void;
}

export const InteractionMenu = ({ exhibitInfo, open, onClose }: Props) => {
  const isMobile = useIsMobile();

  return (
    <aside id="interaction-menu" className={open ? 'visible' : ''}>
      {exhibitInfo && (
        <>
          <div className="interaction-menu-info">
            <header className="interaction-menu-header">
              <h2 className="interaction-menu-title">{exhibitInfo.title}</h2>
              <span className="interaction-menu-artist">{exhibitInfo.artist}</span>
            </header>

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
          </div>

          <div className="interaction-menu-preview">
            <ModelPreview exhibitInfo={exhibitInfo} active={open} />
            <span className="interaction-menu-preview-hint">
              {isMobile
                ? <>Drag to rotate &nbsp;·&nbsp; Pinch to zoom</>
                : <>Drag to rotate &nbsp;·&nbsp; Scroll to zoom</>}
            </span>
          </div>
        </>
      )}
    </aside>
  );
};