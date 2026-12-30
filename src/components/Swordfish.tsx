import { useEffect, useState } from 'react';
import fish from '../assets/swordfish.webp';
import win from '../assets/victory.webp';

export function Swordfish({ pose }: { pose: 'home' | 'win' }) {
  const [dart, setDart] = useState(false);
  const [motion] = useState(() => matchMedia('(prefers-reduced-motion: no-preference)'));
  const [animate, setAnimate] = useState(motion.matches);
  useEffect(() => {
    const update = () => {
      setAnimate(motion.matches);
      setDart(false);
    };
    motion.addEventListener('change', update);
    return () => motion.removeEventListener('change', update);
  }, [motion]);

  if (pose === 'win') return <img className="victory" alt="" src={win} />;
  const image = <img alt="" draggable={false} src={fish} />;
  return animate ? (
    <button
      className="mascot"
      type="button"
      aria-label="Make the swordfish swim"
      data-dart={dart}
      onClick={() => setDart(true)}
      onAnimationEnd={() => setDart(false)}
    >
      {image}
    </button>
  ) : (
    <div className="mascot">{image}</div>
  );
}
