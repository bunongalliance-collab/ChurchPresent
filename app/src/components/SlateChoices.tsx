import { useEffect, useRef } from "react";
import { SLATE_STYLES, type SlatePassage, type SlateStyle, type SlateType } from "../lib/recorder/intro";
import { drawSlate } from "../lib/recorder/intro-draw";

// The four slate styles as small pictures. Each is drawn by the same code the recording uses, with the current
// type, pastor name, verse and date, so what is shown here is what is recorded.
const W = 384;
const H = 216;

interface Props {
  type: SlateType;
  style: SlateStyle;
  pastor: string;
  passage: SlatePassage | null;
  date: string;
  church: string;
  disabled?: boolean;
  onPick(style: SlateStyle): void;
}

export default function SlateChoices({ type, style, pastor, passage, date, church, disabled, onPick }: Props) {
  return (
    <div className="rc-slate-choices" role="radiogroup" aria-labelledby="rc-intro-style-label">
      {SLATE_STYLES.map((o) => (
        <SlateChoice key={o.id} id={o.id} label={o.label} selected={style === o.id} type={type} pastor={pastor}
          passage={passage} date={date} church={church} disabled={disabled} onPick={onPick} />
      ))}
    </div>
  );
}

function SlateChoice(p: {
  id: SlateStyle; label: string; selected: boolean; type: SlateType; pastor: string; passage: SlatePassage | null; date: string; church: string; disabled?: boolean; onPick(s: SlateStyle): void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);
    drawSlate(ctx, W, H, { style: p.id, type: p.type, passage: p.passage, pastor: p.pastor, date: p.date, church: p.church, alpha: 1, progress: 0, t: 0 });
  }, [p.id, p.type, p.passage, p.pastor, p.date, p.church]);
  return (
    <button type="button" role="radio" aria-checked={p.selected} aria-label={p.label} className="rc-slate-choice" disabled={p.disabled}
      onClick={() => p.onPick(p.id)}>
      <canvas ref={ref} width={W} height={H} className="rc-slate-pic" aria-hidden="true" />
      <span className="rc-slate-name">{p.label}</span>
    </button>
  );
}
