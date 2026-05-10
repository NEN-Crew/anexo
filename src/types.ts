export interface IMouseState {
  yaw: number;
  pitch: number;
}

export interface IAABB {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY: number;
  maxY: number;
}

export interface IExhibitInfo {
  title: string;
  artist: string;
  year?: string;
  origin?: string;
  medium?: string;
  dimensions?: string;
  description: string;
  imageUrl?: string;
}

export interface IInteractable {
  exhibitInfo: IExhibitInfo;
  isPlayerNear(playerPosition: { x: number; y: number; z: number }): boolean;
  getAABB(): IAABB;
}
