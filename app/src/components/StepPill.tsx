// The phone carousel's step switcher and its scroll state, shared by the Lyric and Readings pages.
// The pill sits in the navbar's row on phones (the navbar hides it on wide screens); the cards swipe as one carousel.
import { useLayoutEffect, useRef, useState } from "react";

// Side padding of the carousel (index.css: ".lv2-grid" on phones, scroll-padding 12px)
const CAROUSEL_PAD = 12;

// The carousel's scroll state: the step shown, a tap that scrolls to a step, and the scroll that follows the swipe
export function useCarousel() {
  const gridRef = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);
  // A tap on a step scrolls there: the pill moves once to that step, and the scroll events on the way don't move it step by step
  const goTarget = useRef<number | null>(null);
  const goTimer = useRef<number | undefined>(undefined);
  const goStep = (i: number) => {
    const grid = gridRef.current;
    const card = grid?.children[i] as HTMLElement | undefined;
    if (!grid || !card) return;
    setStep(i);
    goTarget.current = i;
    window.clearTimeout(goTimer.current);
    goTimer.current = window.setTimeout(() => { goTarget.current = null; }, 900);
    grid.scrollTo({ left: card.offsetLeft - CAROUSEL_PAD, behavior: "smooth" });
  };
  const onGridScroll = () => {
    const grid = gridRef.current;
    if (!grid) return;
    let nearest = 0;
    let dist = Infinity;
    Array.from(grid.children).forEach((c, i) => {
      const d = Math.abs((c as HTMLElement).offsetLeft - CAROUSEL_PAD - grid.scrollLeft);
      if (d < dist) { dist = d; nearest = i; }
    });
    if (goTarget.current !== null) {
      if (nearest === goTarget.current) { goTarget.current = null; window.clearTimeout(goTimer.current); }
      return;
    }
    setStep(nearest);
  };
  return { gridRef, step, goStep, onGridScroll };
}

// The sliding pill: a highlight behind the active step
export function StepPill({ labels, step, onGo }: { labels: string[]; step: number; onGo: (i: number) => void }) {
  const wrap = useRef<HTMLElement>(null);
  const [glide, setGlide] = useState({ left: 0, width: 0 });
  useLayoutEffect(() => {
    const measure = () => {
      const b = wrap.current?.querySelectorAll("button")[step];
      if (b) setGlide({ left: b.offsetLeft, width: b.offsetWidth });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [step]);
  return (
    <nav className="lv2-steps" ref={wrap} aria-label="Steps">
      <span className="lv2-steps-glider" aria-hidden="true" style={{ width: glide.width, transform: `translateX(${glide.left}px)` }} />
      {labels.map((label, i) => (
        <button key={label} type="button" className={i === step ? "active" : undefined} aria-current={i === step ? "step" : undefined} onClick={() => onGo(i)}>
          <span className="lv2-steps-n" aria-hidden="true">{i + 1}</span>{label}
        </button>
      ))}
    </nav>
  );
}
