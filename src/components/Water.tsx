import { useEffect, useState } from 'react';

export function Water({ scene }: { scene: 'home' | 'quiet' | 'play' }) {
  const [hidden, setHidden] = useState(document.hidden);
  useEffect(() => {
    const update = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);
  return (
    <div aria-hidden="true" className="water" data-scene={scene} data-paused={hidden}>
      {scene !== 'play' && (
        <>
          <span />
          <span />
          <span />
          <span />
          <span />
          <span />
          <div className="sunbeams" />
        </>
      )}
    </div>
  );
}
