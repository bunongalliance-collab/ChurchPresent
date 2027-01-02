// Starting a service: the deck, the note that this computer runs it, and the church's row. Shared by Start service on
// the Program page and by the Sunday agent, so both start exactly the same service.
import { PROJECTOR_KEY, type ProjDeck } from "../pages/Projector";
import { startLiveRow, writeLocalService, type LocalService } from "./liveService";

const CHANNEL = "church-projector";

// Puts the deck where the screen window and the Presenter view read it, from the first slide
export function saveDeck(deck: ProjDeck) {
  try { localStorage.setItem(PROJECTOR_KEY, JSON.stringify(deck)); sessionStorage.setItem("projectorIndex", "0"); } catch { /* storage blocked */ }
  window.dispatchEvent(new Event("projector-deck"));   // storage events don't reach the window that wrote it
}

// Windows already open read the deck again, without leaving full screen
export function tellDeckChanged() {
  if (typeof BroadcastChannel === "undefined") return;
  const ch = new BroadcastChannel(CHANNEL);
  ch.postMessage({ type: "deck" });
  window.setTimeout(() => ch.close(), 500);
}

// church: null when not signed in to an active church. error: the church's row could not be written.
export async function markStarted(church: string | null, userId: string | null, title: string, date: string): Promise<{ local: LocalService | null; error: string }> {
  const local = church ? { churchId: church, title: title || "Service", serviceDate: date, startedAt: Date.now() } : null;
  writeLocalService(local);
  const error = local && userId ? await startLiveRow(local.churchId, local.title, date, userId, local.startedAt) : "";
  return { local, error };
}
