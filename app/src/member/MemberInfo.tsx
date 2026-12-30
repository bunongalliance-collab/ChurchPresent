import { useEffect, useRef, useState } from "react";
import { toDate } from "../lib/dates";
import { useLang } from "../lib/i18n";
import { formChurch, sendMemberInfo } from "../lib/memberSend";

// The form a church's QR code opens: someone sends their own information, then may add their family. An admin checks it
// on the Members page. Approved plan and sample: the "Member QR code plan" doc and "Member QR code sample" (Dec 29, 2026).
export default function MemberInfo({ code }: { code: string }) {
  const { t, lang, setLang } = useLang();
  const [church, setChurch] = useState<string | null | undefined>();
  const [checking, setChecking] = useState(true);
  const [sent, setSent] = useState("");          // the name just sent; "" shows the form
  const [first, setFirst] = useState("");        // the family's first person
  const [id, setId] = useState(() => crypto.randomUUID());
  const [family] = useState(() => crypto.randomUUID());
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<{ name?: string; birthday?: string; send?: string }>({});
  const done = useRef<HTMLElement>(null);

  async function check() { setChecking(true); setChurch(await formChurch(code)); setChecking(false); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void check(); }, []);
  useEffect(() => { document.title = church ? `${t("Member information")} · ${church}` : t("Member information"); }, [church, t]);
  useEffect(() => { if (sent) { done.current?.focus({ preventScroll: true }); window.scrollTo(0, 0); } }, [sent]);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget, d = new FormData(form);
    const text = (k: string) => String(d.get(k) ?? "").trim();
    const [month, day, year] = [text("month"), text("day"), text("year")];
    const any = month || day || year;
    const birthday = any ? toDate(year ? Number(year) : null, Number(month), Number(day)) : null;
    const wrong = {
      name: text("name") ? undefined : t("Type the name first."),
      birthday: any && !birthday ? t("Choose a month and a day that exist. The year needs four digits, or leave it empty.") : undefined,
    };
    setErrors(wrong);
    if (wrong.name || wrong.birthday) { (form.elements.namedItem(wrong.name ? "name" : month ? "day" : "month") as HTMLElement).focus(); return; }
    setBusy(true);
    const err = await sendMemberInfo(code, { id, name: text("name"), phone: text("phone"), email: text("email"), birthday, address: text("address"), visitor: d.get("status") === "visitor", family });
    setBusy(false);
    if (err) { setErrors({ send: err }); return; }
    setSent(text("name")); setFirst((f) => f || text("name")); setAddress(text("address"));
  }
  function another() {
    setId(crypto.randomUUID()); setErrors({}); setSent("");
    window.scrollTo(0, 0);
    window.setTimeout(() => document.getElementById("mf-name")?.focus());
  }

  const months = Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleDateString(lang === "vi" ? "vi-VN" : "en-US", { month: "long" }).replace(/^t/, "T"));
  // A family member is someone else, so the phone's own name and number are not offered
  const fill = (what: string) => (first ? "off" : what);

  return (
    <div className="nm mf">
      <header className="nm-bar">
        <p className="nm-brand">{church}</p>
        <button type="button" className="nm-lang" onClick={() => setLang(lang === "vi" ? "en" : "vi")} lang={lang === "vi" ? "en" : "vi"}
          aria-label={lang === "vi" ? "English" : "Tiếng Việt"}>{lang === "vi" ? "EN" : "VI"}</button>
      </header>
      <main className="mf-main">
        {!church ? (
          <section className="nm-pray" role="status">
            <h1>{t("Member information")}</h1>
            <p className="nm-pray-lead">{checking ? t("Opening the form…") : church === null ? t("This form isn't open. Ask the church for the new code.") : t("The form didn't open. Check your connection and try again.")}</p>
            {!checking && church === undefined && <div className="nm-actions"><button type="button" className="nm-go" onClick={() => void check()}>{t("Try again")}</button></div>}
          </section>
        ) : sent ? (
          <section className="nm-pray mf-done" ref={done} tabIndex={-1}>
            <div className="nm-pray-thanks" role="status">
              <span className="nm-pray-ok" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5" /></svg></span>
              <h1>{t("Thank you, {name}", { name: sent })}</h1>
              <p>{t("Your information was sent. An admin checks it before it goes in the church's list.")}</p>
              <p className="nm-pray-lead">{t("You can close this page now.")}</p>
              <div className="nm-actions"><button type="button" className="nm-go" onClick={another}>{t("Add someone in my family")}</button></div>
            </div>
          </section>
        ) : (
          <form className="nm-pray" noValidate onSubmit={(e) => void submit(e)}>
            <h1>{first ? t("Add a family member") : t("Your information")}</h1>
            <p className="nm-pray-lead">{first ? t("For a child, the name and birthday are enough. A parent or guardian should send it.") : t("Send it once so the church can reach you. Send it again any time something changes.")}</p>
            <div className="nm-pray-body">
              {first && <p className="nm-pray-to">{t("Same home as {name}", { name: first })}</p>}
              <label className="nm-pray-f"><span>{t("Full name (required)")}</span>
                <input id="mf-name" name="name" maxLength={200} autoComplete={fill("name")} aria-required="true" aria-invalid={!!errors.name} aria-describedby={errors.name ? "mf-name-e" : undefined}
                  onChange={(e) => { if (errors.name && e.target.value.trim()) setErrors((x) => ({ ...x, name: undefined })); }} />
                {errors.name && <small className="mf-err" id="mf-name-e" role="alert">{errors.name}</small>}
              </label>
              <label className="nm-pray-f"><span>{t("Phone")}</span><input name="phone" type="tel" maxLength={40} autoComplete={fill("tel")} /></label>
              <label className="nm-pray-f"><span>{t("Email")}</span><input name="email" type="email" maxLength={200} autoComplete={fill("email")} autoCapitalize="none" /></label>
              <fieldset className="nm-pray-f" aria-describedby={errors.birthday ? "mf-bday-e" : "mf-bday-h"}>
                <legend>{t("Birthday")}</legend>
                <div className="mf-date">
                  <select name="month" aria-label={t("Month")} aria-invalid={!!errors.birthday}><option value="">{t("Month")}</option>{months.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select>
                  <input name="day" inputMode="numeric" maxLength={2} autoComplete="off" aria-label={t("Day")} placeholder={t("Day")} aria-invalid={!!errors.birthday} />
                  <input name="year" inputMode="numeric" maxLength={4} autoComplete="off" aria-label={t("Year")} placeholder={t("Year")} aria-invalid={!!errors.birthday} />
                </div>
                {errors.birthday ? <small className="mf-err" id="mf-bday-e" role="alert">{errors.birthday}</small> : <small id="mf-bday-h">{t("The year is optional.")}</small>}
              </fieldset>
              <label className="nm-pray-f"><span>{t("Address")}</span><textarea name="address" rows={2} maxLength={500} autoComplete={fill("street-address")} defaultValue={address} /></label>
              <fieldset className="nm-pray-f">
                <legend>{first ? t("At this church they are") : t("At this church I am")}</legend>
                <div className="mf-two">
                  <label><input type="radio" name="status" value="member" defaultChecked /><span>{t("A member")}</span></label>
                  <label><input type="radio" name="status" value="visitor" /><span>{t("Visiting")}</span></label>
                </div>
              </fieldset>
              <p className="nm-pray-to">
                <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
                <span>{t("Only the admins and pastors of {church} can read this. Ask them to change or delete it any time.", { church })}</span>
              </p>
              {errors.send && <p className="nm-pray-err" role="alert">{errors.send}</p>}
              <button type="submit" className="nm-pray-send" disabled={busy}>{busy ? t("Sending…") : t("Send to the church")}</button>
            </div>
          </form>
        )}
      </main>
    </div>
  );
}
