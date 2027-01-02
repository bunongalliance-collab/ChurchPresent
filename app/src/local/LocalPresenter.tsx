import { useEffect, useRef } from "react";
import { listenSlideInput } from "../lib/slideInput";
import { useRemoteLink } from "../lib/useRemoteLink";
import Presenter from "../pages/Presenter";
import { JoinForm } from "../pages/Remote";

// The presenter on another computer, on the page that the church computer gives: no internet and no sign-in, because
// the slides come from the screen window itself, so they are always the ones on the screen.
export default function LocalPresenter({ code, address }: { code: string; address: string }) {
  const { state, deck, connected, send, failed, late, stale, refused, add } = useRemoteLink(code, "presenter", address);

  const sendRef = useRef(send);
  sendRef.current = send;
  useEffect(() => (deck ? listenSlideInput((cmd) => sendRef.current(cmd)) : undefined), [deck]);

  if (refused && !connected) return <JoinForm refused={refused} />;
  if (!deck || !state) return <div className="projector-message" role="status">{connected ? "Loading the slides…" : "Looking for the screen… Keep its window open on the church computer."}</div>;

  const notice = late ? "That press came too late and was not used. Check the slide, then press again."
    : stale ? "The order has just changed. Look at it, then press again."
    : failed ? "The screen did not answer. Check that its window is open, then press again." : "";
  return (
    <Presenter
      add={add}
      deck={deck}
      state={{ ...state, index: Math.min(state.index, deck.slides.length - 1) }}
      connected={connected}
      send={(cmd, arg) => send(cmd, { index: arg })}
      locked={state.locked}
      onLock={(on) => send("lock", { on })}
      remote={{ code, notice, address }}
    />
  );
}
