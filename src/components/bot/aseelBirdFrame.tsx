import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

/**
 * Shared still of the 3D bird, rendered once by the chat header canvas.
 * Message and typing avatars read this one image instead of creating their
 * own WebGL context, and the still survives closing and reopening the chat.
 */
let cachedFrameUrl: string | null = null;

interface BirdFrameState {
  frameUrl: string | null;
  setFrameUrl: (url: string) => void;
}

const BirdFrameContext = createContext<BirdFrameState>({
  frameUrl: null,
  setFrameUrl: () => undefined,
});

export function AseelBirdProvider({ children }: { children: ReactNode }) {
  const [frameUrl, setFrameUrl] = useState<string | null>(() => cachedFrameUrl);
  const value = useMemo(() => {
    if (frameUrl) cachedFrameUrl = frameUrl;
    return { frameUrl, setFrameUrl };
  }, [frameUrl]);
  return <BirdFrameContext.Provider value={value}>{children}</BirdFrameContext.Provider>;
}

export function useAseelBirdFrame(): BirdFrameState {
  return useContext(BirdFrameContext);
}
