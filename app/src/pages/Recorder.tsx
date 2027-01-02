import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import NavBar from "../components/NavBar";
import NotificationBell from "../components/NotificationBell";
import { cleanCode, hideCaption, useFollowPresenter, type FollowMode } from "../lib/recorder/follow";
import { getRemoteCode } from "../lib/remote";
import { startLive, type LiveHandle, type LiveState } from "../lib/recorder/live";
import { relayGet, relaySave, type RelaySettings } from "../lib/recorder/relay";
import { usePosts } from "../lib/recorder/posts";
import { PostBar, PostRows, PostSettings } from "../components/RecordingPosts";
import PostBox from "../components/PostBox";
import StartService from "../components/StartService";
import SundayPanel, { SundaySettings } from "../components/SundayPanel";
import { useSundayAgent } from "../lib/sunday/useSundayAgent";
import { readSunday, today, writeSunday, type SundayPrefs } from "../lib/sunday/prefs";
import { askWrite, keptFolder, mayWrite, type Folder } from "../lib/sunday/folder";
import type { Known } from "../lib/sunday/checks";
import { usePostDraft, type DraftSource } from "../lib/recorder/postDraft";
import { deckService, joinService, postFacts, sameShown, shownNow, timedItems, videoList, type ServiceItem, type ShownAt } from "../lib/recorder/postFacts";
import { readTitle, TITLE_MAX, titledFileName, writeTitle } from "../lib/recorder/title";
import { churchName, useChurch } from "../lib/church";
import { loadMemberNames, useMembersAccess } from "../lib/members";
import { programRefOf, readLocalService, runsOn, sameService, serviceDateLabel, useLiveRow, type ServiceRef } from "../lib/liveService";
import { PROGRAM_DRAFT_KEY } from "../lib/orderLines";
import { captionAt, LowerThird, type Caption } from "../lib/recorder/lowerThird";
import { drawHoldCard, WELCOME_CAMERA_BACKDROP, type HoldKind } from "../lib/recorder/holdCards";
import { welcomeLines, type WelcomeLines } from "../lib/recorder/welcomeText";
import { introFileBase, readIntro, slateDate, slateFrame, writeIntro, type IntroSettings, type SlatePassage } from "../lib/recorder/intro";
import { listProgramChoices, loadServiceForDay, loadSlateSource, loadSourceForDay, type ProgramChoice, type SlateSource } from "../lib/recorder/programSource";
import { drawSlate } from "../lib/recorder/intro-draw";
import SlateChoices from "../components/SlateChoices";
import { overlayState } from "../lib/recorder/overlayState";
import { steadyTrack } from "../lib/recorder/steadySound";
import { makeDuck, type Duck } from "../lib/recorder/audioDuck";
import { captionMarker, manualMarker, markersJson, saveFile, saveText, type Marker } from "../lib/recorder/markers";
import { setLiveGuard } from "../lib/recorder/liveGuard";
import { readSetup, writeSetup } from "../lib/recorder/setup";
import churchLogo from "../assets/church-logo.png?url";
import "./RecorderStudio.css";
import { AUDIO_BPS, cameraMode, canSaveDirect, fileName, gbPerHour, listInputs, openAudio, openSink, openVideo, pickFormat, QUALITIES, qualityOf, startTicker, stopStream, type CameraMode, type Inputs, type Sink } from "../lib/recorder/media";

// Recorder: the camera (a camcorder through a capture card, or a webcam) with the current Program Order item as a
// lower third, recorded to a file on this computer. The lower third follows the presentation: the projector window
// tells every window of this app which slide it is on (the "church-projector" channel), and the Recorder looks up
// which Program Order item that slide belongs to. Run it on the presenting computer, in the same browser.

const NO_AUDIO = "none";
const PREFS_KEY = "recorderInputs";

// The control rail's tabs

// The full-screen cards for the video
const SCREENS: { kind: HoldKind; solid: boolean; label: string }[] = [
  { kind: "logo", solid: false, label: "Logo screen" },
  { kind: "welcome", solid: false, label: "Welcome screen" },
  { kind: "welcome", solid: true, label: "Welcome (full screen)" },
];


interface Prefs { video: string; audio: string; quality: string; fps: number; follow: FollowMode; code: string }
const DEFAULT_PREFS: Prefs = { video: "", audio: "", quality: "highest", fps: 30, follow: "local", code: "" };
function readPrefs(): Prefs {
  try { return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(PREFS_KEY) || "{}") }; } catch { return DEFAULT_PREFS; }
}

const clock = (ms: number) => {
  const s = Math.floor(ms / 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${Math.floor(s / 3600)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}`;
};
const size = (b: number) => (b > 1e9 ? `${(b / 1e9).toFixed(2)} GB` : `${(b / 1e6).toFixed(0)} MB`);

// The Recorder (#recorder) and the Live page (#live) are the same tool. The Live page follows the church's running
// service by default, with no pairing code; the Recorder page keeps the choice it was last set to.
// The choices when Record is pressed. "full" and "simple" are the saved names of the Pastor and Standard slates.
const SLATE_PICKS: { label: string; hint: string; type: IntroSettings["type"] | null }[] = [
  { label: "Pastor", hint: "Verse, date and pastor", type: "full" },
  { label: "Standard", hint: "Church name and date", type: "simple" },
  { label: "No slate", hint: "Starts on the camera", type: null },
];

export default function Recorder({ page = "recorder" }: { page?: "recorder" | "live" } = {}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  // The video element can mount again (a remount, or a new element after a layout change). Each time it mounts it gets the
  // camera that is already open, so the picture never stays black. Setting srcObject again would restart the picture, so only
  // a new element is given the stream.
  const attachVideo = useCallback((el: HTMLVideoElement | null) => {
    videoRef.current = el;
    const s = videoStream.current;
    if (el && s && el.srcObject !== s) { el.srcObject = s; void el.play().catch(() => {}); }
  }, []);
  const videoStream = useRef<MediaStream | null>(null);
  const audioStream = useRef<MediaStream | null>(null);

  const [inputs, setInputs] = useState<Inputs>({ video: [], audio: [] });
  const [videoId, setVideoId] = useState(() => readPrefs().video);
  const [audioId, setAudioId] = useState(() => readPrefs().audio);
  // The sound the level meter listens to (the same stream the recording uses)
  const [meterStream, setMeterStream] = useState<MediaStream | null>(null);
  const barL = useRef<HTMLDivElement>(null);
  const barR = useRef<HTMLDivElement>(null);
  const [camError, setCamError] = useState("");
  const [camTry, setCamTry] = useState(0); // Enable camera asks for the camera again
  const [micError, setMicError] = useState("");
  const [micTry, setMicTry] = useState(0);
  // The Sunday agent (lib/sunday): this computer's settings, and the folder recordings go into
  const [sunday, setSundayState] = useState<SundayPrefs>(readSunday);
  const setSunday = (p: Partial<SundayPrefs>) => setSundayState(writeSunday(p));
  const sundayRef = useRef(sunday); sundayRef.current = sunday;
  const [folder, setFolder] = useState<Folder | null>(null);
  const [folderOk, setFolderOk] = useState(false);
  useEffect(() => { void keptFolder().then(setFolder); }, []);
  useEffect(() => {
    const look = () => void mayWrite(folder).then(setFolderOk);
    look();
    const t = window.setInterval(look, 10_000);   // Chrome can take the permission back
    return () => window.clearInterval(t);
  }, [folder]);
  const heardRef = useRef<number | null>(null);   // when the sound input was last above the room's silence
  const meterCtx = useRef<AudioContext | null>(null);

  // Quality: the recording's frame size, bitrate and frame rate, and what the camera really sends
  const [qualityId, setQualityId] = useState(() => readPrefs().quality);
  const [fps, setFps] = useState(() => (readPrefs().fps === 60 ? 60 : 30));
  const q = qualityOf(qualityId);
  // The picture: 16:9, or 9:16 for a vertical video. The camera is always asked for the 16:9 size.
  const [vertical, setVertical] = useState(false);
  const W = vertical ? q.height : q.width;
  const H = vertical ? q.width : q.height;
  const [mode, setMode] = useState<CameraMode | null>(null);
  const [camFps, setCamFps] = useState(0);  // camera frames arriving per second, measured
  const [drawFps, setDrawFps] = useState(0); // frames drawn per second, measured

  // What the projector window is showing
  // Following the presentation: on this computer, on another one through the presenter's pairing code, or the church's service
  const churchState = useChurch();
  const churchId = churchState.current?.id ?? "";
  const church = churchName(churchState);   // on the video screens and the intro slate
  const followOf = (v: unknown): FollowMode => (v === "code" || v === "church" ? v : "local");
  const [follow, setFollow] = useState<FollowMode>(() => (page === "live" ? "church" : followOf(readPrefs().follow)));
  const [code, setCode] = useState(() => cleanCode(readPrefs().code));
  const { connected, screen, outline, cues, problem, presenter } = useFollowPresenter(follow, code, churchId);
  const liveRow = useLiveRow(page === "live" ? churchId : "").row;
  // The program open in this browser's Program page. Church mode warns when it is not the presenter's service.
  const openProgram = (() => { try { return programRefOf(localStorage.getItem(PROGRAM_DRAFT_KEY)); } catch { return null; } })();
  const mismatch = follow === "church" && connected && presenter && openProgram && !sameService(presenter, openProgram) ? { presenter, openProgram } : null;
  const svcLabel = (r: ServiceRef) => [serviceDateLabel(r.serviceDate) || r.serviceDate, r.title].filter(Boolean).join(" · ");
  const overlayCode = follow === "code" ? code : getRemoteCode();
  const overlayUrl = `${window.location.origin}${import.meta.env.BASE_URL}#lowerthird:${overlayCode}`;
  const [hidden, setHidden] = useState(() => readSetup().hidden);
  // Intro slate (plays at the start of a recording, never on Go live) and Preview Slate (not recorded)
  const [intro, setIntro] = useState<IntroSettings>(() => readIntro());
  const [preview, setPreview] = useState(false);
  // The saved programs (for the Program dropdown) and the verse and pastor of the chosen one
  const [programs, setPrograms] = useState<{ status: "loading" | "ready" | "error"; items: ProgramChoice[] }>({ status: "loading", items: [] });
  const [sourceState, setSourceState] = useState<{ id: string; data: SlateSource | null } | null>(null);
  // The Welcome text typed by the operator (empty = the Program's title)
  const welcomeCustom = ""; // the Welcome text field is gone: the Welcome card always uses the Program
  const source = intro.program && sourceState?.id === intro.program ? sourceState.data : undefined;   // undefined = still loading
  const passage: SlatePassage | null = source ? { reference: source.reference, text: source.text } : null;
  const pastor = source?.pastor ?? "";
  const sourceRef = useRef(source); sourceRef.current = source;
  const daySourceRef = useRef<SlateSource | null>(null);   // the day's own program, when another one (last week's) is still picked
  const recStartRef = useRef<number | null>(null);   // performance.now() when the recording started
  const recChurchRef = useRef("");   // the church name this recording started with (or the first one to load): a later change waits for the next one
  const previewStartRef = useRef(0);
  const duckRef = useRef<Duck | null>(null);   // the microphone gain for this recording (null = microphone unchanged)
  const duckedRef = useRef(false);
  // Markers and poster for this recording (stage 4)
  const markersRef = useRef<Marker[]>([]);
  const [markerCount, setMarkerCount] = useState(0);
  const lastCaptionRef = useRef<{ title: string; subtitle: string } | null>(null);
  const posterRef = useRef<string | null>(null);
  const recBaseRef = useRef("");
  const recStartedRef = useRef<Date | null>(null);
  const slateRef = useRef({ intro, preview, passage, pastor, church, live: false, date: "", recStart: null as number | null, caption: null as { title: string; subtitle: string } | null });
  useEffect(() => { writeIntro(intro); }, [intro]);
  // The program list, once. Today's program, or the next one coming up, is picked when nothing is chosen yet.
  useEffect(() => {
    let alive = true;
    void listProgramChoices().then((items) => {
      if (!alive) return;
      if (!items) { setPrograms({ status: "error", items: [] }); return; }
      setPrograms({ status: "ready", items });
      const today = new Date().toLocaleDateString("en-CA");
      // Today's program, or else the nearest one coming up
      const pick = items.find((p) => p.date === today)
        ?? items.filter((p) => p.date > today).sort((a, b) => a.date.localeCompare(b.date))[0];
      if (pick) setIntro((s) => (s.program ? s : { ...s, program: pick.id }));
    });
    return () => { alive = false; };
  }, []);
  // The chosen program's verse and pastor, read when the choice changes
  useEffect(() => {
    const id = intro.program;
    if (!id) return;
    let alive = true;
    void loadSlateSource(id).then((data) => { if (alive) setSourceState({ id, data }); });
    return () => { alive = false; };
  }, [intro.program]);

  // Recording
  const recRef = useRef<MediaRecorder | null>(null);
  const recEndRef = useRef<number | null>(null);
  const recTitleRef = useRef("");   // the post's title: the sermon title, or the passage, pastor and date
  const recSermonRef = useRef("");  // the sermon title typed for this recording
  const sinkRef = useRef<Sink | null>(null);
  const [rec, setRec] = useState<{ start: number; name: string; direct: boolean; ext: string } | null>(null);
  const [now, setNow] = useState(Date.now());
  const [bytes, setBytes] = useState(0);
  const [saved, setSaved] = useState("");
  const [recError, setRecError] = useState("");
  const [askSlate, setAskSlate] = useState(false);   // Record asks which slate first; one tap starts the recording
  const askedAtRef = useRef(0);
  const justAsked = () => performance.now() - askedAtRef.current < 400;   // the second tap of a double tap on Record is not an answer
  // After Stop: the file is being finished ("saving", for as long as the browser takes), then "Saved" for a few seconds
  const [saving, setSaving] = useState<{ since: number; done: string } | null>(null);
  // The recording just saved, while it can still be posted to Facebook
  const [offer, setOffer] = useState<{ name: string; title: string; seconds: number; file: () => Promise<Blob>; release: () => void; draft: DraftSource } | null>(null);
  const [postErr, setPostErr] = useState("");
  const offerRef = useRef(offer); offerRef.current = offer;
  const dropOffer = () => { offerRef.current?.release(); offerRef.current = null; setOffer(null); setPostErr(""); };
  useEffect(() => () => offerRef.current?.release(), []);
  useEffect(() => {
    if (!saving?.done || offer) return;   // with Post to Facebook on it, the message stays until it is answered
    const t = window.setTimeout(() => setSaving(null), 5000);
    return () => window.clearTimeout(t);
  }, [saving, offer]);

  // Go Live: sends the picture to the church computer's relay, which sends it to Facebook
  const liveRef = useRef<LiveHandle | null>(null);
  const [liveState, setLiveState] = useState<LiveState>({ kind: "idle" });
  const [liveConfirm, setLiveConfirm] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false); // the "How it works" walkthrough
  // The studio shell: the open tab, the page menu, the safe-grid guide (a view only) and the microphone switch
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const [wide, setWide] = useState(() => typeof window !== "undefined" && window.matchMedia("(min-width: 900px)").matches);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 900px)");
    const onChange = () => setWide(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  const [guides, setGuides] = useState(false);
  const [muted, setMuted] = useState(false);
  const mutedRef = useRef(false);
  // The operator's own full-screen cards for the video (Logo or Welcome). Separate from the presenter's screens.
  // The draw loop reads cardRef; the buttons set both.
  const [videoCard, setVideoCard] = useState<HoldKind | null>(null);
  const [cardSolid, setCardSolid] = useState(false);
  // A screen waiting for a yes/no while live or recording
  const [askCard, setAskCard] = useState<{ kind: HoldKind; solid: boolean } | null>(null);
  const cardRef = useRef<{ kind: HoldKind | null; since: number; solid: boolean; church: string; text?: WelcomeLines }>({ kind: null, since: 0, solid: false, church: "" });
  const logoImg = useRef<HTMLImageElement | null>(null);
  useEffect(() => {
    const im = new Image();
    im.onload = () => { logoImg.current = im; };
    im.src = churchLogo;
  }, []);
  // solid: the Welcome card at full opacity (no camera behind it). Otherwise the camera shows through.
  function showCard(kind: HoldKind, solid = false) {
    const on = videoCard === kind && (kind !== "welcome" || cardSolid === solid);
    const next = on ? null : kind;
    setVideoCard(next);
    setCardSolid(solid);
    // The Welcome words are fixed when the card goes on air, so a Program that loads later does not change them
    cardRef.current = { kind: next, since: performance.now(), solid, church, text: next === "welcome" ? welcomeLines(source ? { title: source.title, date: source.date } : null, welcomeCustom, new Date()) : undefined };
  }
  // A screen goes on air at once, except while recording or streaming: then the person is asked first. Take off never asks.
  function requestCard(kind: HoldKind, solid: boolean) {
    const on = videoCard === kind && (kind !== "welcome" || cardSolid === solid);
    if (!on && ((rec && !saving) || liveState.kind === "live" || liveState.kind === "connecting")) { setAskCard({ kind, solid }); return; }
    showCard(kind, solid);
  }
  useEffect(() => () => liveRef.current?.stop(), []);
  // While streaming, moving to another page asks first (LeaveWarning), and closing the tab asks too
  useEffect(() => {
    if (liveState.kind !== "live" && liveState.kind !== "connecting") return;
    setLiveGuard(endLive);
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => { setLiveGuard(null); window.removeEventListener("beforeunload", warn); };
  }, [liveState.kind]);
  const [liveNow, setLiveNow] = useState(Date.now());
  useEffect(() => {
    if (liveState.kind !== "live") return;
    setLiveNow(Date.now());
    const t = window.setInterval(() => setLiveNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [liveState.kind]);

  // Sermon title: names the recording on this computer; not sent to Facebook
  const [title, setTitleState] = useState(readTitle);
  const setTitle = (v: string) => { const t = v.slice(0, TITLE_MAX); setTitleState(t); writeTitle(t); };

  // Going live and the stream key are for signed-in church admins only; the relay checks the same sign-in
  const { session, current } = churchState;
  const token = session?.access_token ?? "";
  const isAdmin = !!session && !!current && current.status === "active" && current.role === "admin";
  // Member names, suggested while typing the custom title (admins and pastors only)
  const seesMembers = useMembersAccess().view;
  const [memberNames, setMemberNames] = useState<string[]>([]);
  useEffect(() => {
    setMemberNames([]);
    if (!seesMembers || !current) return;
    let alive = true;
    void loadMemberNames(current.id).then((names) => { if (alive) setMemberNames(names); });
    return () => { alive = false; };
  }, [seesMembers, current?.id]);
  // Posting recordings: on the computer that runs the helper program, never on a phone
  const [canPostHere] = useState(() => !window.matchMedia("(pointer: coarse)").matches);
  const posts = usePosts(isAdmin && canPostHere, token, churchId, !!rec && !saving);
  const postPage = posts.view?.page ?? null;
  const postPageRef = useRef(postPage); postPageRef.current = postPage;
  // The words of the post: drafted by the AI on this computer as soon as the recording is saved, and read in a box first
  const draft = usePostDraft(posts);
  const drafts = !!posts.view?.writer && posts.view.writer.state !== "off";
  const [postBox, setPostBox] = useState(false);
  const draftedRef = useRef<unknown>(null);
  const { begin: beginDraft, clear: clearDraft } = draft;
  useEffect(() => {
    if (!offer) { draftedRef.current = null; clearDraft(); setPostBox(false); return; }
    if (!drafts || draftedRef.current === offer) return;
    draftedRef.current = offer;
    beginDraft(offer.draft);
  }, [offer, drafts, beginDraft, clearDraft]);
  // Words already there are kept and sent, also when the helper went away for a moment
  const hasWords = draft.state !== "idle";
  const openPost = () => { if (hasWords) setPostBox(true); else void postRecording(); };
  // A recording is for the Page of the church it was made in
  useEffect(() => dropOffer, [churchId]);   // eslint-disable-line react-hooks/exhaustive-deps
  async function postRecording() {
    const o = offer;
    if (!o || posts.sending !== null) return;
    setPostErr(""); setPostBox(false);
    const words = hasWords ? { title: draft.title.trim() || o.title, text: draft.text } : { title: o.title };
    if (draft.state === "writing") draft.stop();
    let file: Blob;
    try { file = await o.file(); } catch { setPostErr("The saved recording could not be opened. Was it moved or renamed?"); return; }
    const no = await posts.send(file, { name: o.name, seconds: o.seconds, ...words });
    if (no) { setPostErr(no); return; }
    if (offerRef.current === o) { dropOffer(); setSaving(null); setSaved(""); }   // the row with the progress takes over
    else o.release();
  }
  const [relay, setRelay] = useState<RelaySettings | null>(null);
  const [relayErr, setRelayErr] = useState("");
  const [keyDraft, setKeyDraft] = useState("");
  const [nameDraft, setNameDraft] = useState("");
  const [pageDraft, setPageDraft] = useState("");
  const [savingRelay, setSavingRelay] = useState(false);
  useEffect(() => {
    if (!isAdmin) { setRelay(null); return; }
    let cancelled = false;
    void relayGet(token, churchId).then((r) => {
      if (cancelled) return;
      if (r.ok) { setRelay(r.value); setPageDraft(r.value.page); setRelayErr(""); }
      else { setRelay(null); setRelayErr(r.message); }
    });
    return () => { cancelled = true; };
  }, [isAdmin, token, churchId]);

  async function saveRelay() {
    setSavingRelay(true);
    const r = await relaySave(token, churchId, { key: keyDraft, name: nameDraft, page: pageDraft });
    setSavingRelay(false);
    if (r.ok) { setRelay(r.value); setKeyDraft(""); setNameDraft(""); setRelayErr(""); }
    else setRelayErr(r.message);
  }

  // Picks the key used for the next go-live, or removes the one in use
  async function changeKey(patch: { select?: string; remove?: string }) {
    setSavingRelay(true);
    const r = await relaySave(token, churchId, patch);
    setSavingRelay(false);
    if (r.ok) { setRelay(r.value); setRelayErr(""); }
    else setRelayErr(r.message);
  }
  const keyInUse = relay?.keys.find((k) => k.selected);

  // The draw loop reads these refs, so it never restarts
  // A short internet drop keeps the last item on screen until updates come back
  // A typed caption (the Custom lower third) replaces the presentation's; it does not need slides or a presenter
  // The typed text and whether it is on screen are kept when leaving the page
  const [custom, setCustom] = useState(() => readSetup().custom);
  const [customOn, setCustomOn] = useState(() => readSetup().customOn);
  // The Program Order item picked from the Lower third list (null = follow the presentation)
  const [ltPick, setLtPick] = useState<number | null>(null);
  // Keep the setup in this browser so it is still there after leaving the page
  useEffect(() => { writeSetup({ custom, hidden, customOn }); }, [custom, hidden, customOn]);
  const customCaption = useMemo<Caption | null>(
    () => (custom.title.trim() ? { title: custom.title.trim(), subtitle: custom.subtitle.trim() } : null),
    [custom],
  );
  // A full-screen card on the video hides the lower third; the presenter's logo and welcome do not
  const caption = hidden || videoCard || preview ? null
    : customOn ? customCaption
    : ltPick !== null && outline?.[ltPick] ? captionAt(outline, outline[ltPick].first)
    : hideCaption(screen) ? null
    : captionAt(outline, screen.index, cues);
  // The service item showing now, noted with its time while recording: the draft of the Facebook post is made from these
  const picked = !hidden && !customOn && ltPick !== null ? outline?.[ltPick]?.first ?? null : null;
  const typed = customOn && !hidden && !videoCard ? customCaption : null;
  const showing = videoCard || (screen.blackout && picked === null) ? null : picked ?? (connected ? screen.index : null);
  const shown = useMemo(() => shownNow({ outline, cues, index: showing, typed }), [outline, cues, showing, typed]);
  const shownRef = useRef<ShownAt[]>([]);
  const shownNowRef = useRef(shown); shownNowRef.current = shown;
  useEffect(() => {
    const at = recStartRef.current, last = shownRef.current[shownRef.current.length - 1];
    if (at !== null && last && !sameShown(last, shown)) shownRef.current.push({ ...shown, sec: (performance.now() - at) / 1000 });
  }, [shown]);
  // Everything presented during the recording, and the day's Program: what the draft is about
  const deck = useMemo(() => (connected ? deckService(outline, cues) : []), [connected, outline, cues]);
  const deckRef = useRef(deck); deckRef.current = deck;
  const presentedRef = useRef<ServiceItem[]>([]);
  const planRef = useRef<ServiceItem[]>([]);
  useEffect(() => { if (recStartRef.current !== null) presentedRef.current = joinService(presentedRef.current, deck); }, [deck]);
  const live = useRef(caption);
  live.current = caption;
  slateRef.current = { intro, preview, passage, pastor, church, live: liveState.kind === "live", date: slateDate(new Date()), recStart: recStartRef.current,
    caption: caption ? { title: caption.title, subtitle: caption.subtitle ?? "" } : null };


  const refreshInputs = useCallback(async () => {
    try { setInputs(await listInputs()); } catch { /* no media devices API */ }
  }, []);

  // Camera: stop the old one first, so a capture card is never held open twice
  useEffect(() => {
    let cancelled = false;
    stopStream(videoStream.current);
    videoStream.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setMode(null);
    // A saved camera that is no longer there falls back to the default camera, and the choice is cleared
    const open = () => openVideo(videoId, q.width, q.height, fps).catch((e: DOMException) => {
      // With the Sunday agent on, a missing camera is reported and tried again, never swapped for another one
      if (sundayRef.current.on || !videoId || (e?.name !== "OverconstrainedError" && e?.name !== "NotFoundError")) throw e;
      setVideoId("");
      return openVideo("", q.width, q.height, fps);
    });
    open().then((s) => {
      if (cancelled) { stopStream(s); return; }
      videoStream.current = s;
      setMode(cameraMode(s));
      setCamError("");
      if (videoRef.current) { videoRef.current.srcObject = s; void videoRef.current.play().catch(() => {}); }
      void refreshInputs(); // names show once permission is given
      s.getVideoTracks()[0]?.addEventListener("ended", () => setCamError("The camera was disconnected. Plug it back in, or choose another camera."));
    }).catch((e: DOMException) => {
      if (cancelled) return;
      setCamError(e?.name === "NotAllowedError" ? "Camera permission was refused. Allow the camera for this site in the address bar, then reload."
        : e?.name === "NotReadableError" ? "This camera is in use by another app or tab. Close it there, then choose the camera again."
        : e?.name === "OverconstrainedError" ? "That camera is no longer connected. Choose another camera." : `The camera could not be opened (${e?.name || "unknown error"}).`);
    });
    return () => { cancelled = true; };
  }, [videoId, q.width, q.height, fps, camTry, refreshInputs]);

  // Count the camera's frames as they arrive (a card can promise 30 fps and send fewer)
  useEffect(() => {
    const v = videoRef.current as (HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number; cancelVideoFrameCallback?: (h: number) => void }) | null;
    if (!v?.requestVideoFrameCallback) return;
    let n = 0;
    let h = 0;
    const onFrame = () => { n++; h = v.requestVideoFrameCallback!(onFrame); };
    h = v.requestVideoFrameCallback(onFrame);
    const t = window.setInterval(() => { setCamFps(n); n = 0; }, 1000);
    return () => { window.clearInterval(t); v.cancelVideoFrameCallback?.(h); };
  }, []);

  // Sound: separate from the camera (capture-card HDMI audio, or a microphone), or none
  useEffect(() => {
    let cancelled = false;
    stopStream(audioStream.current);
    audioStream.current = null;
    setMeterStream(null);
    if (audioId === NO_AUDIO) { setMicError(""); return; }
    openAudio(audioId).then((s) => {
      if (cancelled) { stopStream(s); return; }
      s.getAudioTracks().forEach((t) => { t.enabled = !mutedRef.current; });
      audioStream.current = s;
      setMeterStream(s);
      setMicError("");
    }).catch(() => { if (!cancelled) setMicError("The sound input could not be opened. Choose another one."); });
    return () => { cancelled = true; };
  }, [audioId, micTry]);

  // Mute silences the same sound tracks the recording and the live stream use
  function toggleMute() {
    mutedRef.current = !mutedRef.current;
    setMuted(mutedRef.current);
    audioStream.current?.getAudioTracks().forEach((t) => { t.enabled = !mutedRef.current; });
  }

  // The level meter: left and right channel levels in dB, read about 60 times a second (no re-render)
  useEffect(() => {
    const setBars = (l: number, r: number) => {
      if (barL.current) barL.current.style.width = `${l}%`;
      if (barR.current) barR.current.style.width = `${r}%`;
    };
    if (!meterStream || typeof AudioContext === "undefined") { setBars(0, 0); return; }
    const ctx = new AudioContext();
    void ctx.resume().catch(() => {});
    meterCtx.current = ctx; heardRef.current = null;
    const src = ctx.createMediaStreamSource(meterStream);
    const split = ctx.createChannelSplitter(2);
    src.connect(split);
    const aL = ctx.createAnalyser(); aL.fftSize = 512; split.connect(aL, 0);
    const aR = ctx.createAnalyser(); aR.fftSize = 512; split.connect(aR, 1);
    const bufL = new Float32Array(new ArrayBuffer(aL.fftSize * 4));
    const bufR = new Float32Array(new ArrayBuffer(aR.fftSize * 4));
    const level = (a: AnalyserNode, buf: Float32Array<ArrayBuffer>) => {
      a.getFloatTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += v * v;
      const db = 20 * Math.log10(Math.sqrt(sum / buf.length) || 1e-6);
      return Math.min(100, Math.max(0, ((db + 60) / 60) * 100));
    };
    let raf = 0;
    const tick = () => {
      const l = level(aL, bufL), r = level(aR, bufR);
      if (Math.max(l, r) > 20) heardRef.current = performance.now();   // louder than -48 dB
      setBars(l, r); raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); src.disconnect(); split.disconnect(); meterCtx.current = null; void ctx.close(); setBars(0, 0); };
  }, [meterStream]);

  useEffect(() => {
    try { localStorage.setItem(PREFS_KEY, JSON.stringify({ video: videoId, audio: audioId, quality: qualityId, fps, follow, code })); } catch { /* storage blocked */ }
  }, [videoId, audioId, qualityId, fps, follow, code]);

  // Plugging in or unplugging a camera or capture card updates the lists
  useEffect(() => {
    const md = navigator.mediaDevices;
    if (!md) return;
    md.addEventListener("devicechange", refreshInputs);
    return () => md.removeEventListener("devicechange", refreshInputs);
  }, [refreshInputs]);

  // Leaving the page releases the camera and microphone
  useEffect(() => () => { stopStream(videoStream.current); stopStream(audioStream.current); }, []);

  // H or L shows or hides the lower third (not while typing). Escape closes the pages menu.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setNavOpen(false); return; }
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT")) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^[hl]$/i.test(e.key)) setHidden((v) => !v);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  // Draw the camera and the lower third onto the canvas, 30 times a second
  useEffect(() => {
    const lt = new LowerThird();
    let drawn = 0;
    const count = window.setInterval(() => { setDrawFps(drawn); drawn = 0; }, 1000);
    const stopTicker = startTicker(fps, () => {
      const t = performance.now();
      drawn++;
      // Read the canvas each frame, so a new canvas element is drawn on (the old one may have been removed)
      const ctx = canvasRef.current?.getContext("2d");
      if (!ctx) return;
      // The intro slate (while recording) and the Preview Slate take the whole picture, as in the approved sample
      const sl = slateRef.current;
      const recStart = recStartRef.current;
      const introFrame = sl.intro.on && recStart != null ? slateFrame((t - recStart) / 1000, sl.intro.introSec, sl.intro.fadeSec) : null;
      const st = overlayState({ live: sl.live, recording: recStart != null, introPlaying: !!introFrame?.playing, preview: sl.preview });
      // The microphone is lowered only while the intro plays in the recording (only when Duck is on)
      const ducked = st === "record-intro";
      if (duckRef.current && duckedRef.current !== ducked) { duckRef.current.setDucked(ducked); duckedRef.current = ducked; }
      const sinceRec = recStart == null ? -1 : (t - recStart) / 1000;
      if (recStart != null && st === "none") {
        // Caption markers: each change of the lower third's text while the picture shows (not during the intro)
        const m = captionMarker(lastCaptionRef.current, sl.caption, sinceRec);
        if (m) markersRef.current.push(m);
        lastCaptionRef.current = sl.caption;
        // Poster: a still of the picture a moment after the intro has ended
        if (sl.intro.on && posterRef.current == null && sinceRec >= sl.intro.introSec + 0.3) posterRef.current = ctx.canvas.toDataURL("image/jpeg", 0.9);
      }
      if (st === "record-intro" || st === "preview-slate") {
        const frame = st === "record-intro" ? introFrame!
          : slateFrame(((t - previewStartRef.current) / 1000) % sl.intro.introSec, sl.intro.introSec, sl.intro.fadeSec);
        drawSlate(ctx, W, H, { style: sl.intro.style, type: sl.intro.type, passage: sl.passage, pastor: sl.pastor, date: sl.date, church: st === "record-intro" ? (recChurchRef.current ||= sl.church) : sl.church, alpha: frame.alpha, progress: frame.progress, t: t / 1000 });
        return;
      }
      // The camera picture, filled to the frame and cropped at the edges if the camera is not 16:9
      const drawCamera = () => {
        const v = videoRef.current;
        ctx.fillStyle = "#000";
        ctx.fillRect(0, 0, W, H);
        if (v && v.readyState >= 2 && v.videoWidth) {
          const k = Math.max(W / v.videoWidth, H / v.videoHeight);
          const dw = v.videoWidth * k;
          const dh = v.videoHeight * k;
          ctx.drawImage(v, (W - dw) / 2, (H - dh) / 2, dw, dh);
        }
      };
      const card = cardRef.current;
      if (card.kind) {
        // The operator's card covers the camera. The Welcome card lets the camera show through its background.
        if (card.kind === "welcome" && !card.solid) drawCamera();
        drawHoldCard(ctx, W, H, card.kind, {
          age: t - card.since, now: t, church: (card.church ||= sl.church), logo: logoImg.current, text: card.text,
          backdropAlpha: card.kind === "welcome" && !card.solid ? WELCOME_CAMERA_BACKDROP : 1,
        });
        return;
      }
      drawCamera();
      lt.set(live.current, t);
      // The lower thirds are sized from the height for a 16:9 picture. In 9:16 they get a square at the bottom, so the words fit.
      const ltH = Math.min(W, H);
      ctx.save();
      ctx.translate(0, H - ltH);
      lt.draw(ctx, W, ltH, t);
      ctx.restore();
    });
    return () => { stopTicker(); window.clearInterval(count); };
  }, [W, H, fps]);

  // The timer and file size while recording
  useEffect(() => {
    if (!rec) return;
    const t = window.setInterval(() => setNow(Date.now()), 500);
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => { window.clearInterval(t); window.removeEventListener("beforeunload", warn); };
  }, [rec]);

  // A second click while the save dialog is open must not open a second dialog
  const startingRef = useRef(false);
  async function start(slate: IntroSettings) {
    if (startingRef.current || recRef.current || posts.sending !== null) return;
    startingRef.current = true;
    setAskSlate(false); setSaving(null);
    setIntro(slate);
    dropOffer();
    try { await startRecording(slate); } finally { startingRef.current = false; }
  }
  async function startRecording(slate: IntroSettings) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setRecError(""); setSaved("");
    setPreview(false); // Preview Slate stops when recording starts
    const fmt = pickFormat();
    // Chrome and Edge open a save dialog first; say so here, since it can open behind this window
    if (canSaveDirect() && !(sunday.on && folderOk)) setSaved("Choose where to save the recording in the save window. If you don't see it, check behind this window.");
    // With a passage on the Scripture list the file is named for it: reference, pastor, date
    const base = introFileBase(passage, pastor, new Date());
    // With the Sunday agent on, the recording goes straight into the folder chosen in Settings
    const into = sunday.on && (await askWrite(folder)) ? folder : null;
    if (into) { setFolderOk(true); setSaved(""); }
    const sink = await openSink(base ? `${base}.${fmt.ext}` : titledFileName(fileName(fmt.ext), title), fmt.mime, fmt.ext, into); // the save dialog comes first, straight from the click
    if (!sink) { setSaved("Recording did not start: no save location was chosen."); return; }
    setSaved("");
    const stream = canvas.captureStream(fps);
    // Ducking runs only with an intro and the Duck option on. Otherwise the microphone tracks go in exactly as before.
    const duck = slate.on && slate.duck && audioStream.current ? makeDuck(audioStream.current) : null;
    duckRef.current = duck; duckedRef.current = false;
    // The sound's length is matched to real time, or it slips from the picture in a long recording (lib/recorder/steadySound.ts)
    const sound = await Promise.all((duck ? duck.tracks : audioStream.current?.getAudioTracks() ?? []).map(steadyTrack));
    sound.forEach((s) => stream.addTrack(s.track));
    let mr: MediaRecorder;
    try {
      mr = new MediaRecorder(stream, { ...(fmt.mime ? { mimeType: fmt.mime } : {}), videoBitsPerSecond: q.videoBps, audioBitsPerSecond: AUDIO_BPS });
    } catch {
      sound.forEach((s) => s.close());
      duck?.close(); duckRef.current = null; // release the ducking audio context
      setRecError("This browser cannot record video. Use Chrome or Edge.");
      return;
    }
    sinkRef.current = sink;
    recRef.current = mr;
    setBytes(0);
    mr.ondataavailable = (e) => {
      if (!e.data.size) return;
      setBytes((b) => b + e.data.size);
      sink.write(e.data).catch(() => setRecError("Writing to the file failed (is the drive full?). Stop and start a new recording."));
    };
    mr.onstop = async () => {
      recEndRef.current = performance.now();
      setSaving((s) => s ?? { since: Date.now(), done: "" });   // also when the browser ended the recording by itself
      // Read the markers, poster and name now, before anything else can change them
      const markers = markersRef.current.slice();
      const poster = posterRef.current;
      const base = recBaseRef.current;
      const startedAt = recStartedRef.current ?? new Date();
      stream.getVideoTracks().forEach((t) => t.stop()); // the canvas track only; the camera and sound keep running
      sound.forEach((s) => s.close());
      try {
        await sink.close();
        if (postPageRef.current) {
          const seconds = Math.max(1, Math.round(((recEndRef.current ?? performance.now()) - (recStartRef.current ?? 0)) / 1000));
          const items = timedItems(shownRef.current, seconds);
          setOffer({ name: sink.name, title: recTitleRef.current, seconds, file: sink.file, release: sink.keep(), draft: {
            title: recTitleRef.current, list: videoList(items),
            facts: postFacts({ church: recChurchRef.current || slateRef.current.church, date: slateDate(startedAt), day: startedAt.toLocaleDateString("en-CA"),
              sermon: recSermonRef.current, items, named: shownRef.current.some((s) => s.name), service: joinService(presentedRef.current, planRef.current), program: daySourceRef.current ?? sourceRef.current }),
          } });
        }
        const done = sink.direct ? `Saved as ${sink.name}.` : `${sink.name} was downloaded (check your Downloads folder).`;
        setSaved(done); setSaving((s) => ({ since: s?.since ?? Date.now(), done }));
      } catch { setSaving(null); setRecError("The file could not be finished. Part of the recording may be missing."); }
      recRef.current = null; sinkRef.current = null; recStartRef.current = null;
      // Marker list and poster, saved beside the recording under the same name
      if (markers.length) saveText(`${base}.markers.json`, markersJson(sink.name, startedAt, markers));
      if (poster) saveFile(`${base}.jpg`, poster);
      duckRef.current?.close(); duckRef.current = null;
      setRec(null);
    };
    mr.start(1000); // a piece every second, written to the file as it comes
    setNow(Date.now());
    recChurchRef.current = slateRef.current.church;
    recStartRef.current = performance.now();
    recStartedRef.current = new Date();
    recSermonRef.current = title.trim();
    setSunday({ last: { church: churchId, title: title.trim(), day: today() } });
    const day = recStartedRef.current.toLocaleDateString("en-CA");
    daySourceRef.current = null;
    if (postPageRef.current && sourceRef.current?.date !== day) {
      const mine = recStartedRef.current;
      void loadSourceForDay(day).then((s) => { if (recStartedRef.current === mine) daySourceRef.current = s; }, () => { /* offline: the draft goes without the verse */ });
    }
    presentedRef.current = deckRef.current; planRef.current = [];
    if (postPageRef.current) {
      const mine = recStartedRef.current;
      void loadServiceForDay(day).then((s) => { if (recStartedRef.current === mine) planRef.current = s; }, () => { /* offline: only what was presented */ });
    }
    shownRef.current = [{ ...shownNowRef.current, sec: 0 }];
    recTitleRef.current = title.trim() || (passage?.reference ? [passage.reference, pastor, slateDate(new Date())].filter(Boolean).join(" - ") : "");
    recBaseRef.current = base ?? sink.name.replace(/\.[^.]+$/, "");
    markersRef.current = []; setMarkerCount(0); posterRef.current = null;
    lastCaptionRef.current = live.current ? { title: live.current.title, subtitle: live.current.subtitle ?? "" } : null;
    setRec({ start: Date.now(), name: sink.name, direct: sink.direct, ext: fmt.ext });
  }

  function addMarker() {
    if (recStartRef.current == null) return;
    const sec = (performance.now() - recStartRef.current) / 1000;
    const on = live.current;
    markersRef.current.push(manualMarker(sec, on ? { title: on.title, subtitle: on.subtitle ?? "" } : null));
    setMarkerCount(markersRef.current.length);
  }

  function stop() {
    if (!recRef.current || recRef.current.state === "inactive") return;
    setSaving({ since: Date.now(), done: "" });   // shown at the first tap, before the browser answers
    recRef.current.stop();
  }

  function goLive() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setLiveConfirm(false);
    setPreview(false); // Preview Slate stops when going live
    liveRef.current?.stop();
    liveRef.current = startLive(canvas, audioStream.current?.getAudioTracks() ?? [], fps, q.videoBps,
      { token, church: churchId, keyId: keyInUse?.id }, setLiveState);
  }

  function endLive() {
    liveRef.current?.stop();
    liveRef.current = null;
  }

  // ---------- The Sunday agent ----------
  // The slate keeps last week's program until another is picked: today's takes its place when there is one
  async function slateForToday(on = false) {
    const items = await listProgramChoices();
    if (items) setPrograms({ status: "ready", items });
    const mine = items?.find((p) => p.date === today());
    setIntro((s) => ({ ...s, ...(mine ? { program: mine.id } : {}), ...(on ? { on: true, type: "full" as const } : {}) }));
  }
  const recording = !!rec && !saving;
  const onAir = !!rec || liveState.kind === "live" || liveState.kind === "connecting";
  const stageRef = useRef<HTMLElement>(null);
  const agent = useSundayAgent({ church: isAdmin ? churchId : "", userId: session?.user.id ?? "", admin: isAdmin, busy: onAir,
    stage: () => stageRef.current?.getBoundingClientRect() ?? null,
    onStarted: () => { setFollow("local"); void slateForToday(); } });   // the screen window is on this computer, so no internet is needed to follow it
  // Opened by the helper program (?ready=1) on a computer with the switch on. Reloading the page after the service was
  // ended does not start it again; opening it afresh does.
  const autoRef = useRef(false);
  const { start: getReady } = agent;
  useEffect(() => {
    if (autoRef.current || !canPostHere || !sundayRef.current.on || new URLSearchParams(window.location.search).get("ready") !== "1") return;
    autoRef.current = true;
    const how = (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.type;
    if (how !== "navigate" && sundayRef.current.day === today() && !runsOn(readLocalService(), today())) return;
    getReady();
  }, [canPostHere, getReady]);
  // A camera or sound input that is not there is tried again while getting ready
  useEffect(() => {
    if (!agent.active || onAir || (!camError && !micError)) return;
    const t = window.setInterval(() => { if (camError) setCamTry((n) => n + 1); if (micError) setMicTry((n) => n + 1); }, 5000);
    return () => window.clearInterval(t);
  }, [agent.active, onAir, camError, micError]);

  const label = (d: MediaDeviceInfo, i: number, what: string) => d.label || `${what} ${i + 1}`;
  // Warnings about the picture: the camera sending a smaller size or fewer frames than the recording, or the computer falling behind
  const lowRes = mode && mode.height < q.height;
  const lowFps = mode && mode.fps > 0 && mode.fps < fps - 1;
  const slowCam = camFps > 0 && camFps < fps * 0.8 && !lowFps;
  const slowDraw = !!rec && drawFps > 0 && drawFps < fps * 0.85;
  const canStart = canPostHere && !!session && !!churchId;   // Start service opens windows on the projector: computers only
  const status = problem ? problem
    : videoCard ? `The video shows the ${videoCard === "logo" ? "logo" : "welcome"} screen: lower third hidden.`
    : !connected ? (follow === "code" ? "Connecting to the presenter's computer… (both computers need internet, and the presentation must be showing)"
      : follow === "church" ? (liveRow?.active ? "Waiting for the service's screen window. It must be open on the presenter's computer." : canStart ? "No service running. Pick a program and press Start service." : "No service running. Start one on the Program page.")
      : canStart ? `Waiting for the screen window.${runsOn(readLocalService(), today()) ? "" : " Pick a program and press Start service."}` : "Waiting for the screen window. Start the service on the Program page.")
    : !outline?.length ? "No Program Order in this presentation. Start the service on the Program page."
    : screen.blackout ? "Screen is black: lower third hidden."
    : hidden ? "Lower third hidden (press H to show)." : "Following the presentation.";

  const sourceName = follow === "local" ? "This computer" : follow === "code" ? "Another computer" : "Church's live service";
  const serviceLine = follow !== "church" || problem ? null
    : connected ? <>Following <strong>{liveRow?.title || "the service"}</strong>{liveRow?.serviceDate && serviceDateLabel(liveRow.serviceDate) && <> · {serviceDateLabel(liveRow.serviceDate)}</>}</>
    : liveRow?.active ? <>Service <strong>{liveRow.title}</strong> · waiting for its screen</>
    : null;
  const busy = !!rec || liveState.kind === "live" || liveState.kind === "connecting"; // the picture's shape must not change now
  const streaming = liveState.kind === "live" || liveState.kind === "connecting";
  const cardName = SCREENS.find((c) => c.kind === videoCard && c.solid === cardSolid)?.label ?? "";

  // The next camera in the list (front and back on a phone, or a second capture card)
  function flipCamera() {
    const using = videoStream.current?.getVideoTracks()[0]?.getSettings().deviceId ?? videoId;
    const i = inputs.video.findIndex((d) => d.deviceId === using);
    const next = inputs.video[(i + 1) % inputs.video.length];
    if (next) setVideoId(next.deviceId);
  }

  // A still of the picture as it is now
  function snap() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const base = fileName("x").replace(/\.x$/, "").replace(/^Service/, "Snapshot");
    saveFile(`${base}-${String(new Date().getSeconds()).padStart(2, "0")}.png`, canvas.toDataURL("image/png"));
  }

  // Go live asks first. Without an admin sign-in or a saved key, it opens the tab that says what is missing.
  function askLive() {
    if (!isAdmin || (relay && !relay.keys.length)) {
      setSettingsOpen(true);
      if (isAdmin) window.setTimeout(() => document.getElementById("rc-fbkey")?.focus(), 0);
      return;
    }
    setLiveConfirm(true);
  }



  const slateDay = source?.date || programs.items.find((p) => p.id === intro.program)?.date;   // unknown when offline
  const look = (): Known => ({
    ...agent.state, online: navigator.onLine, signedIn: !!session, admin: isAdmin,
    camera: { error: camError, on: !!mode, frames: camFps, height: mode?.height ?? 0, fps: mode?.fps ?? 0, low: !!lowRes || !!lowFps || slowCam },
    sound: { error: micError, none: audioId === NO_AUDIO, muted, on: !!meterStream, asleep: meterCtx.current?.state === "suspended", heardMs: heardRef.current === null ? null : performance.now() - heardRef.current },
    following: connected && !!outline?.length,
    church: { name: church, other: !!churchId && !!sunday.last?.church && sunday.last.church !== churchId },
    slate: { pick: sunday.on && !intro.on ? "none" : intro.type, reference: passage?.reference ?? "", pastor,
      state: !intro.program ? "empty" : source === undefined ? "loading" : slateDay && slateDay !== today() ? "other" : source ? "ready" : "empty" },
    oldTitle: title.trim() && sunday.last?.title === title.trim() && sunday.last.day !== today() ? title.trim() : "",
    record: !sunday.on ? "off" : folderOk ? "folder" : "ask",
  });

  const finishing = !!rec && !!saving;   // stopped, and the file is not finished yet
  const slateNote = !intro.program
    ? "No program chosen: the slate shows the church name and date."
    : source === undefined ? "Loading the verse…"
    : source ? `Verse on the slate: ${source.reference}${source.pastor ? ` · Pastor: ${source.pastor}` : ""}`
    : "This program has no Today's Verse, or it could not be read: the slate shows the church name and date.";

  const programSelect = (
    <select id="rc-program" value={intro.program} disabled={programs.status === "loading" || !!rec}
      onChange={(e) => setIntro((s) => ({ ...s, program: e.target.value }))}>
      {programs.status === "loading" && <option value="">Loading programs…</option>}
      {programs.status === "error" && <option value="">Programs could not be loaded</option>}
      {programs.status === "ready" && <option value="">None</option>}
      {programs.status === "ready" && programs.items.map((p) => (
        <option key={p.id} value={p.id}>{`${slateDate(new Date(p.date + "T12:00"))}${p.title ? ` · ${p.title}` : ""}`}</option>
      ))}
    </select>
  );

  const messages = (
    <>
      {recError && <div className="rc-msg rc-error" role="alert"><span>{recError}</span><button type="button" className="st-x" aria-label="Close message" onClick={() => setRecError("")}>×</button></div>}
      {liveState.kind === "error" && <div className="rc-msg rc-error" role="alert"><span>{liveState.message}</span><button type="button" className="st-x" aria-label="Close message" onClick={() => setLiveState({ kind: "idle" })}>×</button></div>}
      {liveState.kind === "live" && <div className="rc-msg" role="status"><span>{liveState.page ? `Live on Facebook: ${liveState.page}.` : "Live on Facebook."}</span></div>}
      {liveConfirm && (
        <div className="rc-msg st-confirm" role="status">
          <span>Going live{relay?.page ? ` on ${relay.page}` : " on Facebook"}. Check the picture, then confirm.</span>
          <span className="st-row">
            <button type="button" className="st-btn st-live" onClick={goLive} disabled={!!camError}>Confirm: go live on Facebook</button>
            <button type="button" className="st-btn" onClick={() => setLiveConfirm(false)}>Cancel</button>
          </span>
        </div>
      )}
      <PostRows api={posts} handing={!saving} />
      {saved && !saving && <div className="rc-msg" role="status"><span>{saved}</span>{offer && <button type="button" className="st-btn st-accent rc-post-later" onClick={() => { setSaving({ since: Date.now(), done: saved }); openPost(); }}>Post to Facebook</button>}<button type="button" className="st-x" aria-label="Close message" onClick={() => { setSaved(""); dropOffer(); }}>×</button></div>}
      {mismatch && <div className="rc-msg rc-warn" role="status"><span>Presenter is showing <b>{svcLabel(mismatch.presenter)}</b>; your open program is <b>{svcLabel(mismatch.openProgram)}</b> (lower third still follows presenter).</span></div>}
    </>
  );
  const hasMessages = !!recError || (!!saved && !saving) || !!posts.view?.posts.length || (!saving && (posts.sending !== null || !!posts.sendError)) || !!mismatch || liveConfirm || liveState.kind === "live" || liveState.kind === "error";

  const helpDialog = helpOpen && (
    <div className="rc-help-wrap" onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setHelpOpen(false); } }}>
      <div className="rc-help-scrim" onClick={() => setHelpOpen(false)} />
      <div className="rc-help" role="dialog" aria-modal="true" aria-labelledby="rc-help-h">
        <h2 id="rc-help-h">How it works</h2>
        <h3>Presenter (computer A)</h3>
        <ol>
          <li>Build the slides on the Scripture, Lyric, or Readings page. Tick <b>Read on the lower third</b> on any slide that should be read.</li>
          <li>Click <b>Start service</b> on the <b>Program</b> page, or beside the program on the <b>Live</b> page. The Presenter view and the screen window open. Keep the screen window on the projector.</li>
          <li>Next and Back work once the screen window is open. Its status shows at the top of the Presenter view.</li>
        </ol>
        <h3>Live page (computer B)</h3>
        <ol>
          <li>Open the <b>Live</b> page. Sign in to the church, and choose <b>Church's live service</b> in the Lower third tab. No code is needed.</li>
          <li>The lower third follows the service, including the reference, label, and read flag.</li>
          <li>Add a file name for the recording in the Setup tab, and click <b>Record</b>. The recording is saved on computer B only.</li>
        </ol>
        <h3>Another computer, with no sign-in</h3>
        <ol>
          <li>On computer A, open the <b>Presenter view</b> and note the 8-letter <b>pairing code</b> under Phone remote.</li>
          <li>On computer B, choose <b>Another computer</b> in the Lower third tab and type the code.</li>
        </ol>
        <h3>Things to check on the day</h3>
        <ul>
          <li>Following needs the app's database settings. Without them, the page says it can't follow the service.</li>
          <li>The screen window must keep advancing. If it closes, the lower third stops moving.</li>
          <li>The read flag comes from the deck saved by Start service, so start the service again after ticking a verse.</li>
        </ul>
        <div className="rc-help-actions"><button type="button" className="st-btn st-accent" autoFocus onClick={() => setHelpOpen(false)}>Close</button></div>
      </div>
    </div>
  );


  // Record asks one thing: which slate. A tap on a choice starts the recording; Cancel, Escape or outside does not.
  const slateDialog = askSlate && !rec && (
    <div className="rc-help-wrap rc-ask-slate" onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setAskSlate(false); } }}>
      <div className="rc-help-scrim" onClick={() => { if (!justAsked()) setAskSlate(false); }} />
      <div className="rc-help" role="dialog" aria-modal="true" aria-labelledby="rc-ask-slate-h" tabIndex={-1}>
        <h2 id="rc-ask-slate-h">Start with a slate?</h2>
        <p className="st-hint">Tap one and the recording starts.</p>
        {SLATE_PICKS.map((c) => {
          const last = c.type ? intro.on && intro.type === c.type : !intro.on;
          return (
            <button key={c.label} type="button" className="st-btn rc-slate-pick" autoFocus={last}
              onClick={() => !justAsked() && void start(c.type ? { ...intro, on: true, type: c.type } : { ...intro, on: false })}>
              <strong>{c.label}</strong><span>{c.hint}</span>
            </button>
          );
        })}
        {!passage && <p className="st-hint">{slateNote}</p>}
        <button type="button" className="st-btn" onClick={() => { if (!justAsked()) setAskSlate(false); }}>Cancel</button>
      </div>
    </div>
  );

  const ready = (ok: boolean, name: string) => (
    <span><i className={`st-pf${ok ? " ok" : ""}`} aria-hidden="true" />{name}<span className="sr-only">{ok ? " ready" : " not ready"}</span></span>
  );

  const shell = (
    <main className="studio">
      <header className={`st-top rc-bar${rec ? " recording" : ""}`}>
        <button type="button" className="st-icon" aria-label={navOpen ? "Close pages menu" : "Open pages menu"} aria-expanded={navOpen} onClick={() => setNavOpen((v) => !v)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d={navOpen ? "M6 6l12 12M18 6 6 18" : "M4 7h16M4 12h16M4 17h16"} /></svg>
        </button>
        <h1>{page === "live" ? "Live" : "Recorder"}</h1>
        {!rec && liveState.kind !== "live" && <span className="st-pill"><i aria-hidden="true" />{liveState.kind === "connecting" ? "Connecting" : "Standby"}</span>}
        {liveState.kind === "live" && <span className="st-pill red"><i aria-hidden="true" />LIVE <span role="timer" aria-label="Time live">{clock(liveNow - liveState.since)}</span></span>}
        {rec && !finishing && <span className="st-pill red"><i aria-hidden="true" />REC</span>}
        {finishing && <span className="st-pill"><i aria-hidden="true" />SAVING</span>}
        <span className="st-src">{sourceName}</span>
        <span className="st-timer" aria-label="Recording time">{rec ? clock((finishing ? saving.since : now) - rec.start) : "0:00:00"}{rec && <small> · {size(bytes)}</small>}</span>
        {session && <NotificationBell />}
      </header>
      {navOpen && (
        <div className="st-nav">
          <div className="st-nav-scrim" onClick={() => setNavOpen(false)} />
          <NavBar startOpen />
        </div>
      )}
      {helpDialog}
      {slateDialog}
      {postBox && offer && <PostBox draft={draft} page={postPage?.name ?? "your Page"} busy={posts.sending !== null} onPost={() => void postRecording()}
        onNotNow={() => { setPostBox(false); setSaving(null); }} onClose={() => setPostBox(false)} />}
      {hasMessages && <div className="st-msgs">{messages}</div>}
      <datalist id="rc-member-names">{memberNames.map((n) => <option key={n} value={n} />)}</datalist>

      <section ref={stageRef} className="st-stage rc-monitor" aria-label="Preview">
        <div className="st-view">
          <div className={`st-screen${vertical ? " vertical" : ""}`}>
            <canvas ref={canvasRef} width={W} height={H} className="rc-canvas" />
            <video ref={attachVideo} muted playsInline className="rc-video" />
            <div className="rc-overlay-top">
              <div className="st-preflight" aria-label="Before you start">
                {ready(!!mode && !camError, "Cam")}
                {ready(!!meterStream && !muted, "Mic")}
                {ready(!!keyInUse, "FB key")}
              </div>
              <div className="rc-now" aria-live="polite">
                <span className="st-hint">On screen now</span>
                {videoCard ? <strong>{cardName}</strong>
                  : caption ? <span className="st-cut"><strong>{caption.title}</strong>{caption.subtitle && <span> · {caption.subtitle}</span>}</span>
                  : <strong>Nothing</strong>}
              </div>
            </div>
            {guides && <div className="rc-safe" aria-hidden="true" />}
            {saving && (
              <div className="rc-saving" role="status">
                <strong>{saving.done ? "Recording saved" : "Saving your recording…"}</strong>
                {saving.done ? <>
                  <p>{saving.done}</p>
                  {posts.sending !== null ? <>
                    <PostBar value={Math.round(posts.sending * 100)} label="Handing the video over" />
                    <p>Handing the video over: {Math.round(posts.sending * 100)}%. Keep this page open for a moment.</p>
                  </> : offer ? <>
                    {postErr && <p role="alert">{postErr}</p>}
                    <span className="rc-post-ask">
                      <button type="button" className="st-btn st-accent" onClick={() => { if (postErr) void postRecording(); else openPost(); }}>{postErr ? "Try again" : "Post to Facebook"}</button>
                      <button type="button" className="st-btn" onClick={() => setSaving(null)}>Not now</button>
                    </span>
                    {postPage && <p>{hasWords ? `You can read and change the post before it is public on ${postPage.name}.` : `One tap makes it public on ${postPage.name}.`}</p>}
                  </> : isAdmin && canPostHere && !postPage && <p>{posts.problem ? "To post recordings to Facebook, start the helper program on this computer." : "To post recordings to Facebook, connect your Page in Settings."}</p>}
                </> : <>
                  <span className="rc-saving-bar" aria-hidden="true"><i /></span>
                  <p>Keep this page open. A long video can take a while.</p>
                  <p className="rc-saving-n" aria-live="off">{size(bytes)} · {clock(Math.max(0, now - saving.since))}</p>
                </>}
              </div>
            )}
            {camError && (
              <div className="rc-camoff">
                <p role="alert">{camError}</p>
                <button type="button" className="st-btn st-accent" onClick={() => setCamTry((n) => n + 1)}>Enable camera</button>
              </div>
            )}
          </div>
        </div>
        <div className="st-tools">
          <button type="button" className="st-chip" disabled={!!rec || inputs.video.length < 2} onClick={flipCamera}>Flip cam</button>
          <button type="button" className={`st-chip${muted ? " on" : ""}`} aria-pressed={muted} aria-label={muted ? "Muted. Turn the mic on" : "Mic on. Mute the mic"} disabled={!meterStream} onClick={toggleMute}>{muted ? "Muted" : "Mic on"}</button>
          <button type="button" className={`st-chip${vertical ? " on" : ""}`} aria-pressed={vertical} aria-label={vertical ? "9:16 vertical picture. Change to 16:9" : "16:9 picture. Change to 9:16 vertical"} disabled={busy} onClick={() => setVertical((v) => !v)}>{vertical ? "9:16" : "16:9"}</button>
          <button type="button" className={`st-chip${guides ? " on" : ""}`} aria-pressed={guides} onClick={() => setGuides((v) => !v)}>Safe grid</button>
          <div className="st-meter" role="img" aria-label="Sound level, left and right">
            <div><div ref={barL} /></div>
            <div><div ref={barR} /></div>
          </div>
        </div>
      <section className="st-card" aria-label="Video screens">
        <h2 className="st-label">Video screens</h2>
        <div className="st-grid2">
          {SCREENS.map((c) => {
            const on = videoCard === c.kind && cardSolid === c.solid;
            return <button key={c.label} type="button" className={`st-btn${on ? " st-on" : ""}`} aria-pressed={on} onClick={() => requestCard(c.kind, c.solid)}>{c.label}</button>;
          })}
        </div>
        {askCard && (
          <div className="leave-scrim">
            <div className="leave-warn" role="alertdialog" aria-modal="true" aria-labelledby="rc-ask-title">
              <div className="leave-warn-head">
                <span className="leave-warn-icon" aria-hidden="true">!</span>
                <h2 id="rc-ask-title">Put {SCREENS.find((c) => c.kind === askCard.kind && c.solid === askCard.solid)?.label} on air now?</h2>
              </div>
              <p>{liveState.kind === "live" || liveState.kind === "connecting" ? "The live stream is running. Viewers will see this screen." : "The recording is running. The recording will show this screen."}</p>
              <div className="leave-warn-actions">
                <button type="button" className="leave-warn-btn" autoFocus onClick={() => setAskCard(null)}>Cancel</button>
                <button type="button" className="leave-warn-btn leave-warn-danger" onClick={() => { showCard(askCard.kind, askCard.solid); setAskCard(null); }}>Put on air</button>
              </div>
            </div>
          </div>
        )}
      </section>
      </section>

      <aside className="st-rail rc-left" aria-label="Controls">
        {canPostHere && !recording && <SundayPanel agent={agent} look={look} onSlate={(on) => void slateForToday(on)} onClearTitle={() => setTitle("")} token={token} church={isAdmin ? churchId : ""} ai={drafts && !onAir} />}
        <details className="rc-group" open>
          <summary><span>Program</span></summary>
          <div className="rc-group-body">
        <label htmlFor="rc-program" className="sr-only">Program</label>
        {canStart ? (
          <StartService program={programs.status !== "ready" ? null : programs.items.some((p) => p.id === intro.program) ? intro.program : ""} church={churchId} userId={session!.user.id} onAir={onAir}
            elsewhere={!!liveRow?.active && runsOn(liveRow, today())} stage={() => stageRef.current?.getBoundingClientRect() ?? null}
            onStarted={() => setFollow("local")}>{programSelect}</StartService>
        ) : programSelect}
      <section className="st-card" aria-label="Presentation source">
        <h2 className="st-label">Presentation is on</h2>
        <div className="st-seg">
          <label><input type="radio" name="rc-follow" checked={follow === "local"} onChange={() => setFollow("local")} /><span>This computer</span></label>
          <label><input type="radio" name="rc-follow" checked={follow === "code"} onChange={() => setFollow("code")} /><span>Another computer</span></label>
          <label><input type="radio" name="rc-follow" checked={follow === "church"} onChange={() => setFollow("church")} /><span>Church's live service</span></label>
        </div>
        {follow === "code" && (
          <>
            <label htmlFor="rc-code">Presenter's pairing code</label>
            <input id="rc-code" type="text" inputMode="text" autoComplete="off" spellCheck={false} maxLength={8} placeholder="ABCD2345"
              value={code} onChange={(e) => setCode(cleanCode(e.target.value))} className="rc-code" />
            <p className="st-hint">The presenter finds it in Presenter view → Phone remote. Following only listens: it never changes their slides.</p>
          </>
        )}
        {follow === "church" && !session && <p className="st-hint">Follows the service started on the Program page, with no code. Sign in to the church first.</p>}
        {serviceLine && <p className="st-hint" role="status">{serviceLine}</p>}
        <p className={`rc-follow${connected ? " on" : ""}`} role="status">{status}</p>
      </section>
          </div>
        </details>
        <details className="rc-group" open>
          <summary><span>On screen</span></summary>
          <div className="rc-group-body">
        {page === "live" && !!outline?.length && (
          <section className="st-card rc-film" aria-label="Program">
          <h2 className="sr-only">Program</h2>
          <p className="st-hint">The lower third changes with each slide.</p>
          <div className="rc-film-row">
            {outline.map((item, i) => {
              const on = screen.index >= item.first && screen.index < item.first + item.count;
              return (
                <div key={`${i}-${item.first}`} className={`rc-film-tile${on ? " on" : ""}`} aria-current={on ? "true" : undefined}>
                  <span className="rc-film-k">{on ? "On screen" : `${i + 1}`}</span>
                  <span className="rc-film-t" title={item.title}>{item.title}</span>
                </div>
              );
            })}
          </div>
        </section>
        )}
      <section className={`st-card rc-p-lt${hidden ? " off" : ""}`} aria-label="Lower third">
        <h2 className="st-label">Lower third</h2>
        <div className="st-seg" role="radiogroup" aria-label="What the lower third shows">
          <button type="button" role="radio" aria-checked={!customOn && ltPick === null}
            onClick={() => { setCustomOn(false); setLtPick(null); }}>Follows the service</button>
          <button type="button" role="radio" aria-checked={customOn}
            onClick={() => { setLtPick(null); setCustomOn(true); }}>Custom Lower Third</button>
          <button type="button" role="radio" aria-checked={!customOn && ltPick !== null} disabled={!outline?.length}
            title={outline?.length ? undefined : "The order shows here once the presentation is running"}
            onClick={() => { setCustomOn(false); setLtPick((p) => p ?? 0); }}>Pick from the order</button>
        </div>
        {!customOn && ltPick !== null && (outline ?? []).length > 0 && (
          <div className="rc-pick-list" role="radiogroup" aria-label="Items in the order">
            {(outline ?? []).map((o, i) => (
              <button key={`${o.first}-${i}`} type="button" role="radio" aria-checked={ltPick === i} className="rc-lt-opt"
                onClick={() => { setCustomOn(false); setLtPick(i); }}>
                <strong>{o.item}</strong>{o.detail && <span>{o.detail}</span>}
              </button>
            ))}
          </div>
        )}
      </section>
      <section className="st-card" id="rc-custombar" aria-label="Custom text">
        <h2 className="st-label">Custom text</h2>
        <label htmlFor="rc-custom-title" className="sr-only">Title</label>
        <input id="rc-custom-title" type="text" list="rc-member-names" maxLength={80} placeholder="Title, for example Pastor Nguyen"
          value={custom.title} onChange={(e) => setCustom((c) => ({ ...c, title: e.target.value }))} />
        <label htmlFor="rc-custom-sub" className="sr-only">Subtitle (optional)</label>
        <input id="rc-custom-sub" type="text" maxLength={120} placeholder="Subtitle (optional)"
          value={custom.subtitle} onChange={(e) => setCustom((c) => ({ ...c, subtitle: e.target.value }))} />
        <div className="st-row">
          <button type="button" className={`st-btn st-grow${customOn ? " st-on" : " st-accent"}`} disabled={!customOn && !customCaption} aria-pressed={customOn}
            onClick={() => { const on = !customOn; setLtPick(null); setCustomOn(on); if (on) setHidden(false); }}>Show/Hide Lower Third</button>
          <button type="button" className="st-btn" onClick={() => { setCustom({ title: "", subtitle: "" }); setCustomOn(false); }}>Clear</button>
        </div>
        <p className="st-hint">
          {customOn ? (customCaption ? "On: shows whatever is on the presentation screen." : "Type a title and it shows on the video.")
            : `Off. Type a title, then show it.${memberNames.length ? " Member names are suggested as you type." : ""}`}
        </p>
      </section>
          </div>
        </details>
      </aside>

      <div className="rc-sheet-scrim" hidden={!settingsOpen} onClick={() => setSettingsOpen(false)} />
      <div className="rc-sheet" role="dialog" aria-modal="true" aria-label="Settings" hidden={!settingsOpen}>
        <div className="rc-sheet-head"><h2>Settings</h2><button type="button" className="st-btn" onClick={() => setSettingsOpen(false)}>Close</button></div>
      {canPostHere && <SundaySettings prefs={sunday} onPrefs={(p) => { setSunday(p); if (p.monitor !== undefined) agent.recheck(); }} token={token} church={churchId} isAdmin={isAdmin} open={settingsOpen}
        folder={folder} folderOk={folderOk} onFolder={setFolder} slate={intro.on ? intro.type : "none"} disabled={!!rec}
        onSlate={(v) => setIntro((s) => (v === "none" ? { ...s, on: false } : { ...s, on: true, type: v }))} />}
      <section className="st-card rc-p-intro" aria-label="Intro slate">
        <div className="st-switch-row">
          <div>
            <h2 className="st-title" id="rc-intro-label">Intro slate</h2>
            <p className="st-hint">{sunday.on ? "Record uses the slate chosen under Sunday agent. Never on Go live." : "Record asks which slate to use. Never on Go live."}</p>
          </div>
        </div>
        <p className="st-hint" role="status">{slateNote}</p>
        <label htmlFor="rc-intro-type">Slate</label>
        <select id="rc-intro-type" value={intro.type} disabled={!!rec} onChange={(e) => setIntro((s) => ({ ...s, type: e.target.value === "simple" ? "simple" : "full" }))}>
          <option value="full">Pastor: verse, reference, date and pastor</option>
          <option value="simple">Standard: church name and date</option>
        </select>
        <span className="st-field" id="rc-intro-style-label">Style</span>
        <SlateChoices type={intro.type} style={intro.style} pastor={pastor} passage={passage} date={slateDate(new Date())} church={church}
          disabled={!!rec} onPick={(style) => setIntro((s) => ({ ...s, style }))} />
        <div className="st-grid2">
          <div>
            <label htmlFor="rc-intro-sec">Intro seconds</label>
            <input id="rc-intro-sec" type="number" disabled={!!rec} min={1} max={60} value={intro.introSec}
              onChange={(e) => setIntro((s) => ({ ...s, introSec: Math.min(60, Math.max(1, Number(e.target.value) || 1)) }))} />
          </div>
          <div>
            <label htmlFor="rc-intro-fade">Fade seconds</label>
            <input id="rc-intro-fade" type="number" disabled={!!rec} min={0.2} max={5} step={0.2} value={intro.fadeSec}
              onChange={(e) => setIntro((s) => ({ ...s, fadeSec: Math.min(5, Math.max(0.2, Number(e.target.value) || 0.2)) }))} />
          </div>
        </div>
        <div className="st-switch-row">
          <div>
            <h3 className="st-title" id="rc-intro-duck-label">Lower the mic in the intro</h3>
            <p className="st-hint">The microphone is quieter while the slate plays. Recording only.</p>
          </div>
          <button type="button" role="switch" className="rc-switch" aria-checked={intro.duck} aria-labelledby="rc-intro-duck-label" disabled={!!rec}
            onClick={() => setIntro((s) => ({ ...s, duck: !s.duck }))}><span aria-hidden="true" /></button>
        </div>
        <button type="button" className={`st-btn${preview ? " st-on" : ""}`} aria-pressed={preview} disabled={!!rec}
          onClick={() => { previewStartRef.current = performance.now(); setPreview((v) => !v); }}>
          {preview ? "Stop Preview" : "Preview Slate"}
        </button>
      </section>
      <section className="st-card" aria-label="Facebook live">
        <h2 className="st-label">Facebook live</h2>
        {isAdmin ? (
          <>
            <p className="st-hint"><a href="https://www.facebook.com/live/producer/v2/1556160436331940/stream_setup" target="_blank" rel="noopener noreferrer">Open Live Producer</a></p>
            {relay && relay.keys.length > 0 ? (
              <>
                <label htmlFor="rc-keypick">Key in use for going live</label>
                <select id="rc-keypick" value={keyInUse?.id ?? ""} disabled={savingRelay}
                  onChange={(e) => void changeKey({ select: e.target.value })}>
                  {relay.keys.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
                </select>
                <button type="button" className="st-btn" onClick={() => void changeKey({ remove: keyInUse?.id })}
                  disabled={savingRelay || !keyInUse}>Remove this key</button>
              </>
            ) : (
              <p className="st-hint">No stream key is saved yet.</p>
            )}
            <label htmlFor="rc-keyname">Name for the new key</label>
            <input id="rc-keyname" type="text" maxLength={60} value={nameDraft} placeholder="e.g. Sunday main" onChange={(e) => setNameDraft(e.target.value)} />
            <label htmlFor="rc-fbkey">Add a stream key</label>
            <input id="rc-fbkey" type="password" autoComplete="off" spellCheck={false} value={keyDraft}
              onChange={(e) => setKeyDraft(e.target.value)} placeholder="Paste the persistent stream key" />
            <label htmlFor="rc-fbpage">Facebook Page name</label>
            <input id="rc-fbpage" type="text" value={pageDraft} maxLength={100} onChange={(e) => setPageDraft(e.target.value)} />
            <button type="button" className="st-btn st-accent" onClick={() => void saveRelay()}
              disabled={savingRelay || (!keyDraft && pageDraft === (relay?.page ?? ""))}>
              {savingRelay ? "Saving…" : "Save"}
            </button>
            {relayErr && <p className="st-hint st-warn" role="alert">{relayErr}</p>}
            <p className="st-hint">The key is kept only on this computer, in the relay. It is never shown again.</p>
          </>
        ) : (
          <>
            <p className="st-hint">{session ? "Only this church's admins can go live and save a stream key." : "Sign in as an admin of your church to go live and to save a stream key."}</p>
            {!session && <button type="button" className="st-btn" onClick={() => setNavOpen(true)}>Open the menu to sign in</button>}
          </>
        )}
      </section>
      {canPostHere && <PostSettings api={posts} isAdmin={isAdmin} recording={!!rec} />}
      <section className="st-card" aria-label="Live stream setup">
        <h2 className="st-label">Live stream setup</h2>
        <p className="st-hint">The relay on the church computer sends the picture to Facebook. <a href="/downloads/ChurchLive-Windows-Setup.zip" download>Download the Windows setup (zip: installer and step-by-step guide)</a></p>
      </section>
      <section className="st-card" aria-label="Using OBS instead">
        <h2 className="st-label">Using OBS instead</h2>
        <p className="st-hint">Add a Browser Source in OBS with this address, size 1920 × 1080, above the camera. It shows only the lower third, on a transparent background, and follows the presenter{follow === "code" ? "" : " (through this computer's pairing code, so it needs internet)"}.</p>
        <input type="text" readOnly value={overlayCode.length === 8 ? overlayUrl : "Enter the pairing code first"} aria-label="Lower-third address for OBS" onFocus={(e) => e.currentTarget.select()} />
        <button type="button" className="st-btn" disabled={overlayCode.length !== 8} onClick={() => void navigator.clipboard?.writeText(overlayUrl)}>Copy address</button>
      </section>
      <section className="st-card" aria-label="Camera and sound">
        <h2 className="st-label">Camera and sound</h2>
        <label htmlFor="rc-cam">Camera</label>
        <select id="rc-cam" value={videoId} onChange={(e) => setVideoId(e.target.value)} disabled={!!rec}>
          <option value="">Default camera</option>
          {inputs.video.map((d, i) => <option key={d.deviceId || i} value={d.deviceId}>{label(d, i, "Camera")}</option>)}
        </select>
        <label htmlFor="rc-mic">Sound</label>
        <select id="rc-mic" value={audioId} onChange={(e) => setAudioId(e.target.value)} disabled={!!rec}>
          <option value="">Default microphone</option>
          {inputs.audio.map((d, i) => <option key={d.deviceId || i} value={d.deviceId}>{label(d, i, "Microphone")}</option>)}
          <option value={NO_AUDIO}>No sound</option>
        </select>
        {micError && <p className="st-hint st-warn" role="alert">{micError}</p>}
      </section>
      <section className="st-card" aria-label="Recording">
        <h2 className="st-label">Recording</h2>
        <label htmlFor="rc-title">Recording file name</label>
        <input id="rc-title" type="text" value={title} maxLength={TITLE_MAX} placeholder="e.g. Faith in the storm" onChange={(e) => setTitle(e.target.value)} />
        <p className="st-hint rc-file-name">{introFileBase(passage, pastor, new Date()) ?? titledFileName(fileName("x").replace(/\.x$/, ""), title)}</p>
        <label htmlFor="rc-q">Quality</label>
        <select id="rc-q" value={q.id} onChange={(e) => setQualityId(e.target.value)} disabled={busy}>
          {QUALITIES.map((x) => <option key={x.id} value={x.id}>{x.label} · about {gbPerHour(x).toFixed(1)} GB per hour</option>)}
        </select>
        <label htmlFor="rc-fps">Frame rate</label>
        <select id="rc-fps" value={fps} onChange={(e) => setFps(Number(e.target.value))} disabled={busy}>
          <option value={30}>30 fps</option>
          <option value={60}>60 fps (smoother, needs a 60 fps camera and a fast computer)</option>
        </select>
        <p className="st-hint">{canSaveDirect() ? "Record asks where to save the file, then writes to it every second." : "This browser saves the file to Downloads when you stop. Chrome or Edge can write straight to a folder you choose."}</p>
      </section>
      <section className="st-card" aria-label="Picture details">
        <h2 className="st-label">Picture details</h2>
        <dl className="rc-readout">
          <dt>Camera sends</dt>
          <dd className={lowRes || lowFps ? "warn" : ""}>{mode ? `${mode.width}×${mode.height} · ${mode.fps || "?"} fps` : "—"}</dd>
          <dt>Recording</dt>
          <dd>{W}×{H} · {fps} fps · {q.videoBps / 1e6} Mbps</dd>
          <dt>Frames now</dt>
          <dd className={slowCam || slowDraw ? "warn" : ""}>camera {camFps || "—"} · drawn {drawFps || "—"} per second</dd>
        </dl>
        {lowRes && <p className="st-hint st-warn">The camera sends a smaller picture than the recording, so it will look soft. Set the camcorder's HDMI output to 1080p, use a USB 3 port, or choose 720p.</p>}
        {lowFps && <p className="st-hint st-warn">The camera sends only {mode?.fps} fps. Try a USB 3 port, or choose 30 fps.</p>}
        {slowCam && <p className="st-hint st-warn">Fewer camera frames are arriving than expected. Check the USB cable and port.</p>}
        {slowDraw && <p className="st-hint st-warn" role="alert">This computer is falling behind and the recording will stutter. Close other apps, or choose 720p or 30 fps.</p>}
      </section>
      </div>

      <footer className="st-bar rc-dock">
        <div className="st-preflight">
          {ready(!!mode && !camError, "Cam")}
          {ready(!!meterStream && !muted, "Mic")}
          {ready(!!keyInUse, "FB key")}
        </div>
        <div className="st-actions" role="group" aria-label="Recording controls">
          <button type="button" className={`st-btn${hidden ? "" : " st-on"}`} aria-pressed={!hidden} title="Show or hide the lower third (H or L)" onClick={() => setHidden((v) => !v)}>Lower 3rd</button>
          <button type="button" className="st-btn" onClick={snap}>Snap</button>
          {rec && !finishing && <button type="button" className="st-btn rc-marker" onClick={addMarker} aria-label={`Add marker${markerCount ? ` (${markerCount})` : ""}`}>Marker{markerCount ? ` (${markerCount})` : ""}</button>}
          {finishing
            ? <button type="button" className="st-btn st-rec" disabled><i className="sq" aria-hidden="true" />Saving…</button>
            : rec
            ? <button type="button" className="st-btn st-rec on" onClick={stop} aria-label="Stop recording"><i className="sq" aria-hidden="true" />Stop</button>
            : <button type="button" className="st-btn st-rec" onClick={() => { if (sunday.on) { void start(intro); return; } askedAtRef.current = performance.now(); setAskSlate(true); }} disabled={!!camError} aria-haspopup={sunday.on ? undefined : "dialog"} aria-label="Start recording"><i aria-hidden="true" />Record</button>}
          {streaming
            ? <button type="button" className="st-btn st-live" onClick={endLive}>{liveState.kind === "live" ? "Stop live" : "Connecting…"}</button>
            : <button type="button" className="st-btn st-accent" onClick={askLive} disabled={!!camError || liveConfirm}>Go live</button>}
          <button type="button" className="st-btn" onClick={() => setSettingsOpen(true)} aria-haspopup="dialog">Settings</button>
        </div>
      </footer>
    </main>
  );
  // One element tree at every width. Desktop shows the app's navbar above the studio; phones keep the menu overlay.
  // Returning a different tree on each side of the breakpoint remounted the video and the canvas on every resize, and
  // the camera stream and the draw loop stayed on the old, removed elements: the picture went dark.
  return (
    <div className={wide ? "live-desk" : "live-shell"}>
      {wide && <div className="st-desk-nav"><NavBar /></div>}
      {shell}
    </div>
  );
}
