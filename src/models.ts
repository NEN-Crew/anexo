export const Model = {
  Buddha: '/models/buddha.glb',
} as const;

export type Model = typeof Model[keyof typeof Model];
